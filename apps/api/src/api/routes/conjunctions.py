from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from shared.schemas.common import PaginatedResponse
from shared.schemas.conjunctions import ConjunctionResponse
from sqlmodel import Session

from api.dependencies import get_db
from api.services.conjunction_service import get_conjunction_by_id, get_conjunctions

router = APIRouter(prefix="/api/v1/conjunctions", tags=["conjunctions"])


@router.get("", response_model=PaginatedResponse[ConjunctionResponse])
def list_conjunctions(
    page: int = Query(1, ge=1),
    per_page: int = Query(50, ge=1, le=200),
    risk_level: str | None = Query(None, description="Comma-separated: HIGH,CRITICAL"),
    norad_id: int | None = Query(None),
    session: Session = Depends(get_db),
) -> PaginatedResponse[ConjunctionResponse]:
    return get_conjunctions(session, page, per_page, risk_level, norad_id)


@router.get("/{conjunction_id}", response_model=ConjunctionResponse)
def get_conjunction(conjunction_id: int, session: Session = Depends(get_db)) -> ConjunctionResponse:
    result = get_conjunction_by_id(session, conjunction_id)
    if result is None:
        raise HTTPException(status_code=404, detail=f"Conjunction {conjunction_id} not found")
    return ConjunctionResponse.model_validate(result)
