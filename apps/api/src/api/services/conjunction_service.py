from __future__ import annotations

from typing import cast

from shared.database.models import ConjunctionDB
from shared.schemas.common import PaginatedResponse
from shared.schemas.conjunctions import ConjunctionResponse
from sqlalchemy import func
from sqlmodel import Session, col, select


def get_conjunctions(
    session: Session,
    page: int = 1,
    per_page: int = 50,
    risk_level: str | None = None,
    norad_id: int | None = None,
) -> PaginatedResponse[ConjunctionResponse]:
    query = select(ConjunctionDB)

    if risk_level:
        levels = [r.strip() for r in risk_level.split(",")]
        query = query.where(col(ConjunctionDB.risk_level).in_(levels))
    if norad_id:
        query = query.where(
            (ConjunctionDB.primary_norad_id == norad_id)
            | (ConjunctionDB.secondary_norad_id == norad_id)
        )

    query = query.order_by(col(ConjunctionDB.tca).desc())

    total = session.exec(select(func.count()).select_from(query.subquery())).one()

    query = query.offset((page - 1) * per_page).limit(per_page)
    results = session.exec(query).all()

    items = [ConjunctionResponse.model_validate(r) for r in results]
    total_pages = (total + per_page - 1) // per_page

    return PaginatedResponse(
        items=items,
        total=total,
        page=page,
        per_page=per_page,
        total_pages=total_pages,
    )


def get_conjunction_by_id(session: Session, conjunction_id: int) -> ConjunctionDB | None:
    return cast(ConjunctionDB | None, session.get(ConjunctionDB, conjunction_id))
