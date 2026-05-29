from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from shared.schemas.common import PaginatedResponse
from shared.schemas.satellites import SatelliteResponse, SatelliteSummaryResponse
from sqlmodel import Session

from api.dependencies import get_db
from api.services.satellite_service import (
    get_satellite_by_norad_id,
    get_satellite_summary,
    get_satellites,
)

router = APIRouter(prefix="/api/v1/satellites", tags=["satellites"])


@router.get("/summary", response_model=SatelliteSummaryResponse)
def summary(session: Session = Depends(get_db)) -> SatelliteSummaryResponse:
    return get_satellite_summary(session)


@router.get("", response_model=PaginatedResponse[SatelliteResponse])
def list_satellites(
    page: int = Query(1, ge=1),
    per_page: int = Query(50, ge=1, le=200),
    object_type: str | None = Query(None),
    orbit_class: str | None = Query(None),
    search: str | None = Query(None),
    session: Session = Depends(get_db),
) -> PaginatedResponse[SatelliteResponse]:
    return get_satellites(session, page, per_page, object_type, orbit_class, search)


@router.get("/{norad_id}", response_model=SatelliteResponse)
def get_satellite(norad_id: int, session: Session = Depends(get_db)) -> SatelliteResponse:
    obj = get_satellite_by_norad_id(session, norad_id)
    if obj is None:
        raise HTTPException(status_code=404, detail=f"Satellite {norad_id} not found")
    return SatelliteResponse.model_validate(obj)
