from __future__ import annotations

from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query
from orbit_engine.exceptions import PropagationValidityError
from shared.schemas.orbits import (
    BatchPositionRequest,
    BatchPositionResponse,
    PositionResponse,
    TrajectoryResponse,
)
from sqlmodel import Session

from api.config import settings
from api.dependencies import get_db
from api.services.orbit_service import get_batch_positions, get_position, get_trajectory

router = APIRouter(prefix="/api/v1/orbits", tags=["orbits"])


@router.post("/positions", response_model=BatchPositionResponse)
def batch_positions(
    payload: BatchPositionRequest,
    session: Session = Depends(get_db),
) -> BatchPositionResponse:
    return get_batch_positions(session, payload.norad_ids, payload.at)


@router.get("/{norad_id}/position", response_model=PositionResponse)
def position(
    norad_id: int,
    at: datetime | None = Query(None, description="UTC timestamp, default: now"),
    session: Session = Depends(get_db),
) -> PositionResponse:
    try:
        return get_position(session, norad_id, at)
    except PropagationValidityError as e:
        raise HTTPException(status_code=422, detail=str(e)) from e
    except ValueError as e:
        if "must be UTC-aware" in str(e):
            raise HTTPException(status_code=422, detail=str(e)) from e
        raise HTTPException(status_code=404, detail=str(e)) from e


@router.get("/{norad_id}/trajectory", response_model=TrajectoryResponse)
def trajectory(
    norad_id: int,
    start: datetime = Query(..., description="UTC start time"),
    end: datetime = Query(..., description="UTC end time"),
    step_seconds: int = Query(60, ge=30, description="Step in seconds (min 30)"),
    session: Session = Depends(get_db),
) -> TrajectoryResponse:
    max_days = settings.max_trajectory_days
    if (end - start).total_seconds() > max_days * 86400:
        raise HTTPException(
            status_code=422,
            detail=f"Trajectory window cannot exceed {max_days} days",
        )
    min_step = settings.min_trajectory_step_seconds
    if step_seconds < min_step:
        raise HTTPException(
            status_code=422,
            detail=f"Step must be >= {min_step} seconds",
        )

    try:
        return get_trajectory(session, norad_id, start, end, step_seconds)
    except PropagationValidityError as e:
        raise HTTPException(status_code=422, detail=str(e)) from e
    except ValueError as e:
        if "must be UTC-aware" in str(e):
            raise HTTPException(status_code=422, detail=str(e)) from e
        raise HTTPException(status_code=404, detail=str(e)) from e
