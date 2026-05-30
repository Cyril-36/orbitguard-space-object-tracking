from __future__ import annotations

from datetime import UTC, datetime, timedelta

from sgp4.api import WGS72, Satrec, jday

from orbit_engine.coordinates import itrs_to_lla, teme_to_itrs
from orbit_engine.exceptions import NaiveDatetimeError, OrbitDecayedError, PropagationValidityError
from orbit_engine.models import PositionResult, PropagationWindow, TLERecord


def _normalize_utc(ts: datetime) -> datetime:
    """Ensure datetime is timezone-aware and normalize it to UTC."""
    if ts.tzinfo is None:
        raise NaiveDatetimeError(f"datetime must be UTC-aware, got naive: {ts}")
    return ts.astimezone(UTC)


def _tle_to_satrec(tle: TLERecord) -> Satrec:
    """Create an sgp4 Satrec object from TLERecord."""
    return Satrec.twoline2rv(tle.line1, tle.line2, WGS72)


def _propagate_sgp4(
    satrec: Satrec, timestamp: datetime
) -> tuple[tuple[float, float, float], tuple[float, float, float]]:
    """Run SGP4 and return (position_km, velocity_km_s) in TEME.

    Raises OrbitDecayedError if SGP4 returns non-zero error code.
    """
    # Assumes timestamp is already UTC (normalized)
    jd, fr = jday(
        timestamp.year,
        timestamp.month,
        timestamp.day,
        timestamp.hour,
        timestamp.minute,
        timestamp.second + timestamp.microsecond / 1e6,
    )
    error_code, position, velocity = satrec.sgp4(jd, fr)

    if error_code != 0:
        norad_id = int(satrec.satnum)
        raise OrbitDecayedError(norad_id=norad_id, error_code=error_code)

    return (position[0], position[1], position[2]), (velocity[0], velocity[1], velocity[2])


def propagate_teme(
    tle: TLERecord,
    at: datetime,
    max_propagation_hours: float = 168.0,
) -> tuple[tuple[float, float, float], tuple[float, float, float]]:
    """Propagate one satellite to one timestamp and return TEME vectors.

    Returns:
        ((x, y, z) in km, (vx, vy, vz) in km/s)
    """
    at = _normalize_utc(at)

    tle_age_hours = abs((at - tle.epoch).total_seconds()) / 3600
    if tle_age_hours > max_propagation_hours:
        raise PropagationValidityError(
            norad_id=tle.norad_id,
            tle_age_hours=tle_age_hours,
            max_hours=max_propagation_hours,
        )

    satrec = _tle_to_satrec(tle)
    return _propagate_sgp4(satrec, at)


def _make_position_result(
    norad_id: int,
    timestamp: datetime,
    teme_pos: tuple[float, float, float],
    teme_vel: tuple[float, float, float],
    bstar: float,
) -> PositionResult:
    """Helper to construct a PositionResult with coordinate transforms."""
    itrs_pos = teme_to_itrs(teme_pos, timestamp)
    lat, lon, alt = itrs_to_lla(itrs_pos)
    return PositionResult(
        norad_id=norad_id,
        timestamp=timestamp,
        teme_position_km=teme_pos,
        teme_velocity_km_s=teme_vel,
        itrs_position_km=itrs_pos,
        latitude_deg=lat,
        longitude_deg=lon,
        altitude_km=alt,
        bstar=bstar,
    )


def propagate_single(
    tle: TLERecord,
    at: datetime,
    max_propagation_hours: float = 168.0,
) -> PositionResult:
    """Propagate one satellite to one timestamp.

    Raises:
        PropagationValidityError: if TLE is too old for the requested time
        OrbitDecayedError: if SGP4 returns non-zero error code
        ValueError: if datetime is not UTC-aware
    """
    at = _normalize_utc(at)

    tle_age_hours = abs((at - tle.epoch).total_seconds()) / 3600
    if tle_age_hours > max_propagation_hours:
        raise PropagationValidityError(
            norad_id=tle.norad_id,
            tle_age_hours=tle_age_hours,
            max_hours=max_propagation_hours,
        )

    satrec = _tle_to_satrec(tle)
    teme_pos, teme_vel = _propagate_sgp4(satrec, at)

    return _make_position_result(
        norad_id=tle.norad_id,
        timestamp=at,
        teme_pos=teme_pos,
        teme_vel=teme_vel,
        bstar=tle.bstar,
    )


def propagate_window(
    tle: TLERecord,
    window: PropagationWindow,
    max_propagation_hours: float = 168.0,
) -> list[PositionResult]:
    """Propagate one satellite across a time window (inclusive of start and end)."""
    start = _normalize_utc(window.start)
    end = _normalize_utc(window.end)

    satrec = _tle_to_satrec(tle)
    results: list[PositionResult] = []
    current = start

    while current <= end:
        tle_age_hours = abs((current - tle.epoch).total_seconds()) / 3600
        if tle_age_hours > max_propagation_hours:
            raise PropagationValidityError(
                norad_id=tle.norad_id,
                tle_age_hours=tle_age_hours,
                max_hours=max_propagation_hours,
            )

        teme_pos, teme_vel = _propagate_sgp4(satrec, current)

        results.append(
            _make_position_result(
                norad_id=tle.norad_id,
                timestamp=current,
                teme_pos=teme_pos,
                teme_vel=teme_vel,
                bstar=tle.bstar,
            )
        )
        current += timedelta(seconds=window.step_seconds)

    return results


def propagate_batch(
    tles: list[TLERecord],
    at: datetime,
    max_propagation_hours: float = 168.0,
) -> list[PositionResult]:
    """Propagate many satellites to one timestamp (fleet snapshot).

    For heavy batches (>1000 objects), the caller should use
    ProcessPoolExecutor to parallelize across CPU cores.
    """
    at = _normalize_utc(at)
    return [propagate_single(tle, at, max_propagation_hours) for tle in tles]
