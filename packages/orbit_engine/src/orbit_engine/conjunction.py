from __future__ import annotations

from datetime import UTC, datetime, timedelta
from math import dist, pi, pow

from scipy.optimize import minimize_scalar

from orbit_engine.exceptions import OrbitDecayedError, PropagationValidityError
from orbit_engine.models import ConjunctionEvent, PropagationWindow, TLERecord
from orbit_engine.propagator import propagate_single, propagate_teme

# Gravitational parameter for approximate altitude calculation from mean motion
_MU_EARTH_KM3_S2 = 398600.4418
_EARTH_RADIUS_KM = 6378.137


def _semi_major_axis_from_mean_motion(mean_motion_rev_day: float) -> float:
    """Approximate semi-major axis (km) from mean motion (rev/day)."""
    n_rad_s = mean_motion_rev_day * 2.0 * pi / 86400.0
    return pow(_MU_EARTH_KM3_S2 / (n_rad_s**2), 1.0 / 3.0)


def _apogee_perigee_km(tle: TLERecord) -> tuple[float, float]:
    """Return (apogee_altitude_km, perigee_altitude_km) from TLE."""
    a = _semi_major_axis_from_mean_motion(tle.mean_motion)
    apogee_alt = a * (1.0 + tle.eccentricity) - _EARTH_RADIUS_KM
    perigee_alt = a * (1.0 - tle.eccentricity) - _EARTH_RADIUS_KM
    return apogee_alt, perigee_alt


def altitude_filter(
    primary: TLERecord,
    secondary: TLERecord,
    margin_km: float = 50.0,
) -> bool:
    """Coarse filter: do altitude bands overlap?

    Returns True if the orbits could potentially intersect in altitude.
    """
    p_apogee, p_perigee = _apogee_perigee_km(primary)
    s_apogee, s_perigee = _apogee_perigee_km(secondary)

    if p_perigee - margin_km > s_apogee + margin_km:
        return False
    return not s_perigee - margin_km > p_apogee + margin_km


def _distance_at_time(
    primary_tle: TLERecord,
    secondary_tle: TLERecord,
    t: datetime,
) -> float:
    """Compute Euclidean distance in TEME between two objects at time t."""
    pos_p, _ = propagate_teme(primary_tle, t, max_propagation_hours=240.0)
    pos_s, _ = propagate_teme(secondary_tle, t, max_propagation_hours=240.0)
    return dist(pos_p, pos_s)


def find_tca(
    primary_tle: TLERecord,
    secondary_tle: TLERecord,
    t_start: datetime,
    t_end: datetime,
) -> tuple[datetime, float]:
    """Find Time of Closest Approach using scipy bounded minimization.

    Uses minimize_scalar on distance over [t_start, t_end].
    NOT bisection — distance is not monotonic.

    Returns:
        (tca_datetime, miss_distance_km)
    """
    t0 = t_start.timestamp()
    t1 = t_end.timestamp()

    def distance_func(t_epoch: float) -> float:
        t = datetime.fromtimestamp(t_epoch, tz=UTC)
        return _distance_at_time(primary_tle, secondary_tle, t)

    result = minimize_scalar(distance_func, bounds=(t0, t1), method="bounded")
    tca = datetime.fromtimestamp(result.x, tz=UTC)
    miss_km = float(result.fun)
    return tca, miss_km


def screen_pairwise(
    primary: TLERecord,
    secondaries: list[TLERecord],
    window: PropagationWindow,
    threshold_km: float = 10.0,
    coarse_buffer_km: float = 500.0,
    allow_self: bool = False,
) -> list[ConjunctionEvent]:
    """Screen one object against many for close approaches.

    Strategy:
    1. Altitude filter (skip non-overlapping orbits)
    2. Time-step screening with coarse buffer (catches LEO high-speed passes)
    3. TCA refinement via scipy minimize_scalar on each flagged sub-window

    Returns:
        list of ConjunctionEvent for all close approaches below threshold_km

    Limitation: if two objects remain within coarse_buffer_km continuously across
    multiple orbital passes in the window, those passes merge into one interval and
    only the global-minimum TCA is reported (secondary close approaches are missed).
    Phase 2 should use multi-start/grid refinement per pass.
    """
    events: list[ConjunctionEvent] = []

    for secondary in secondaries:
        # Skip self-comparison unless explicitly requested
        if not allow_self and secondary.norad_id == primary.norad_id:
            continue

        # Step 1: Altitude filter
        if not altitude_filter(primary, secondary):
            continue

        try:
            # Step 2: Coarse time-step screening with large buffer
            flagged_intervals: list[tuple[datetime, datetime]] = []
            current = window.start
            step = timedelta(seconds=window.step_seconds)
            interval_start: datetime | None = None

            while current <= window.end:
                distance_km = _distance_at_time(primary, secondary, current)

                if distance_km < coarse_buffer_km:
                    if interval_start is None:
                        interval_start = current - step if current > window.start else current
                else:
                    if interval_start is not None:
                        flagged_intervals.append((interval_start, current))
                        interval_start = None

                current += step

            # Close any open interval
            if interval_start is not None:
                flagged_intervals.append((interval_start, window.end))

            # Step 3: Refine TCA for each flagged interval
            for t_start, t_end in flagged_intervals:
                tca, miss_km = find_tca(primary, secondary, t_start, t_end)

                if miss_km <= threshold_km:
                    p_pos = propagate_single(primary, tca, max_propagation_hours=240.0)
                    s_pos = propagate_single(secondary, tca, max_propagation_hours=240.0)

                    rel_vel = dist(p_pos.teme_velocity_km_s, s_pos.teme_velocity_km_s)

                    events.append(
                        ConjunctionEvent(
                            primary_norad_id=primary.norad_id,
                            secondary_norad_id=secondary.norad_id,
                            tca=tca,
                            miss_distance_km=miss_km,
                            relative_velocity_km_s=rel_vel,
                            primary_position=p_pos,
                            secondary_position=s_pos,
                        )
                    )
        except (OrbitDecayedError, PropagationValidityError) as exc:
            import logging

            logging.getLogger("orbitguard.conjunction").warning(
                f"Skipping secondary satellite {secondary.norad_id} during screening: {exc}"
            )
            continue

    return events
