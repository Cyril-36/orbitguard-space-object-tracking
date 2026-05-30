from __future__ import annotations

from datetime import UTC, datetime
from typing import cast

import numpy as np
from orbit_engine.exceptions import PropagationValidityError
from orbit_engine.models import PropagationWindow
from orbit_engine.propagator import propagate_single, propagate_window
from orbit_engine.tle_parser import parse_tle
from shared.database.models import SpaceObject, TLERecordDB
from shared.schemas.orbits import (
    BatchPositionError,
    BatchPositionResponse,
    PositionResponse,
    TrajectoryPoint,
    TrajectoryResponse,
)
from sqlmodel import Session, col, select


def _get_latest_tle(session: Session, norad_id: int) -> TLERecordDB | None:
    """Get the most recent TLE for a satellite."""
    statement = (
        select(TLERecordDB)
        .where(TLERecordDB.norad_id == norad_id)
        .order_by(col(TLERecordDB.epoch).desc())
        .limit(1)
    )
    return session.exec(statement).first()


def get_position(
    session: Session,
    norad_id: int,
    at: datetime | None = None,
) -> PositionResponse:
    """Get satellite position at a specific time (default: now)."""
    if at is None:
        at = datetime.now(UTC)

    obj = cast(SpaceObject | None, session.get(SpaceObject, norad_id))
    if obj is None:
        raise ValueError(f"Satellite {norad_id} not found")

    tle_db = _get_latest_tle(session, norad_id)
    if tle_db is None:
        raise ValueError(f"No TLE data for satellite {norad_id}")

    tle = parse_tle(obj.name, tle_db.tle_line1, tle_db.tle_line2)
    result = propagate_single(tle, at)

    velocity = float(np.linalg.norm(result.teme_velocity_km_s))
    tle_age_hours = abs((at - tle.epoch).total_seconds()) / 3600

    return PositionResponse(
        norad_id=norad_id,
        name=obj.name,
        timestamp=at,
        latitude_deg=result.latitude_deg,
        longitude_deg=result.longitude_deg,
        altitude_km=result.altitude_km,
        velocity_km_s=round(velocity, 3),
        tle_epoch=tle.epoch,
        tle_age_hours=round(tle_age_hours, 1),
        tle_staleness_warning=tle_age_hours > 48.0,
    )


def get_batch_positions(
    session: Session,
    norad_ids: list[int],
    at: datetime | None = None,
) -> BatchPositionResponse:
    """Get positions for many objects, returning per-object errors instead of failing the batch."""
    positions: list[PositionResponse] = []
    errors: list[BatchPositionError] = []

    for norad_id in dict.fromkeys(norad_ids):
        try:
            positions.append(get_position(session, norad_id, at))
        except PropagationValidityError as exc:
            errors.append(BatchPositionError(norad_id=norad_id, status_code=422, detail=str(exc)))
        except ValueError as exc:
            errors.append(BatchPositionError(norad_id=norad_id, status_code=404, detail=str(exc)))

    return BatchPositionResponse(positions=positions, errors=errors)


def get_trajectory(
    session: Session,
    norad_id: int,
    start: datetime,
    end: datetime,
    step_seconds: int = 60,
) -> TrajectoryResponse:
    """Get satellite trajectory over a time window."""
    obj = cast(SpaceObject | None, session.get(SpaceObject, norad_id))
    if obj is None:
        raise ValueError(f"Satellite {norad_id} not found")

    tle_db = _get_latest_tle(session, norad_id)
    if tle_db is None:
        raise ValueError(f"No TLE data for satellite {norad_id}")

    tle = parse_tle(obj.name, tle_db.tle_line1, tle_db.tle_line2)
    window = PropagationWindow(start=start, end=end, step_seconds=step_seconds)
    positions = propagate_window(tle, window)

    points = [
        TrajectoryPoint(
            timestamp=p.timestamp,
            latitude_deg=p.latitude_deg,
            longitude_deg=p.longitude_deg,
            altitude_km=p.altitude_km,
        )
        for p in positions
    ]

    return TrajectoryResponse(
        norad_id=norad_id,
        name=obj.name,
        points=points,
        step_seconds=step_seconds,
        tle_epoch=tle.epoch,
    )
