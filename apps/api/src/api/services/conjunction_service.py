from __future__ import annotations

from typing import Any

from shared.database.models import ConjunctionDB, SpaceObject
from shared.schemas.common import PaginatedResponse
from shared.schemas.conjunctions import ConjunctionResponse
from sqlalchemy import func
from sqlalchemy.orm import aliased
from sqlmodel import Session, col, select


def _conjunction_with_names_statement(
    primary_so: Any,
    secondary_so: Any,
) -> Any:
    return (
        select(
            ConjunctionDB,
            func.coalesce(primary_so.name, "").label("primary_name"),
            func.coalesce(secondary_so.name, "").label("secondary_name"),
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


def _to_conjunction_response(
    conj: ConjunctionDB, primary_name: str, secondary_name: str
) -> ConjunctionResponse:
    return ConjunctionResponse(
        id=conj.id,  # type: ignore[arg-type]
        primary_norad_id=conj.primary_norad_id,
        secondary_norad_id=conj.secondary_norad_id,
        primary_name=primary_name,
        secondary_name=secondary_name,
        tca=conj.tca,
        miss_distance_km=conj.miss_distance_km,
        relative_velocity_km_s=conj.relative_velocity_km_s,
        risk_score=conj.risk_score,
        risk_level=conj.risk_level,
        source=conj.source,
        computed_at=conj.computed_at,
    )


def get_conjunctions(
    session: Session,
    page: int = 1,
    per_page: int = 50,
    risk_level: str | None = None,
    norad_id: int | None = None,
) -> PaginatedResponse[ConjunctionResponse]:
    primary_so = aliased(SpaceObject, name="primary_so")
    secondary_so = aliased(SpaceObject, name="secondary_so")

    query = _conjunction_with_names_statement(primary_so, secondary_so)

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

    items = [_to_conjunction_response(conj, p_name, s_name) for conj, p_name, s_name in results]
    total_pages = (total + per_page - 1) // per_page

    return PaginatedResponse(
        items=items,
        total=total,
        page=page,
        per_page=per_page,
        total_pages=total_pages,
    )


def get_conjunction_by_id(session: Session, conjunction_id: int) -> ConjunctionResponse | None:
    primary_so = aliased(SpaceObject, name="primary_so")
    secondary_so = aliased(SpaceObject, name="secondary_so")

    query = _conjunction_with_names_statement(primary_so, secondary_so).where(
        ConjunctionDB.id == conjunction_id
    )

    row = session.exec(query).first()
    if row is None:
        return None
    conj, primary_name, secondary_name = row
    return _to_conjunction_response(conj, primary_name, secondary_name)
