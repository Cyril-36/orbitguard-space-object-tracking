from __future__ import annotations

from typing import Any

from shared.database.models import ConjunctionDB, SpaceObject
from shared.schemas.common import PaginatedResponse
from shared.schemas.conjunctions import ConjunctionResponse
from sqlalchemy import func
from sqlalchemy.orm import aliased
from sqlmodel import Session, col, select


def get_conjunctions(
    session: Session,
    page: int = 1,
    per_page: int = 50,
    risk_level: str | None = None,
    norad_id: int | None = None,
) -> PaginatedResponse[ConjunctionResponse]:
    primary_so = aliased(SpaceObject, name="primary_so")
    secondary_so = aliased(SpaceObject, name="secondary_so")

    query = (
        select(  # type: ignore[call-overload]
            ConjunctionDB.id,
            ConjunctionDB.primary_norad_id,
            ConjunctionDB.secondary_norad_id,
            func.coalesce(primary_so.name, "").label("primary_name"),
            func.coalesce(secondary_so.name, "").label("secondary_name"),
            ConjunctionDB.tca,
            ConjunctionDB.miss_distance_km,
            ConjunctionDB.relative_velocity_km_s,
            ConjunctionDB.risk_score,
            ConjunctionDB.risk_level,
            ConjunctionDB.source,
            ConjunctionDB.computed_at,
        )
        .join(
            primary_so,
            ConjunctionDB.primary_norad_id == primary_so.norad_id,
            isouter=True,
        )
        .join(
            secondary_so,
            ConjunctionDB.secondary_norad_id == secondary_so.norad_id,
            isouter=True,
        )
    )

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


def get_conjunction_by_id(session: Session, conjunction_id: int) -> Any | None:
    primary_so = aliased(SpaceObject, name="primary_so")
    secondary_so = aliased(SpaceObject, name="secondary_so")

    query = (
        select(  # type: ignore[call-overload]
            ConjunctionDB.id,
            ConjunctionDB.primary_norad_id,
            ConjunctionDB.secondary_norad_id,
            func.coalesce(primary_so.name, "").label("primary_name"),
            func.coalesce(secondary_so.name, "").label("secondary_name"),
            ConjunctionDB.tca,
            ConjunctionDB.miss_distance_km,
            ConjunctionDB.relative_velocity_km_s,
            ConjunctionDB.risk_score,
            ConjunctionDB.risk_level,
            ConjunctionDB.source,
            ConjunctionDB.computed_at,
        )
        .join(
            primary_so,
            ConjunctionDB.primary_norad_id == primary_so.norad_id,
            isouter=True,
        )
        .join(
            secondary_so,
            ConjunctionDB.secondary_norad_id == secondary_so.norad_id,
            isouter=True,
        )
        .where(ConjunctionDB.id == conjunction_id)
    )

    return session.exec(query).first()
