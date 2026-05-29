from __future__ import annotations

from typing import cast

from shared.database.models import SpaceObject
from shared.schemas.common import PaginatedResponse
from shared.schemas.satellites import SatelliteResponse, SatelliteSummaryResponse
from sqlalchemy import func
from sqlmodel import Session, col, select


def get_satellites(
    session: Session,
    page: int = 1,
    per_page: int = 50,
    object_type: str | None = None,
    orbit_class: str | None = None,
    search: str | None = None,
) -> PaginatedResponse[SatelliteResponse]:
    query = select(SpaceObject)

    if object_type:
        query = query.where(SpaceObject.object_type == object_type)
    if orbit_class:
        query = query.where(SpaceObject.orbit_class == orbit_class)
    if search:
        query = query.where(col(SpaceObject.name).contains(search))

    total = session.exec(select(func.count()).select_from(query.subquery())).one()

    query = query.offset((page - 1) * per_page).limit(per_page)
    objects = session.exec(query).all()

    items = [SatelliteResponse.model_validate(obj) for obj in objects]
    total_pages = (total + per_page - 1) // per_page

    return PaginatedResponse(
        items=items,
        total=total,
        page=page,
        per_page=per_page,
        total_pages=total_pages,
    )


def get_satellite_by_norad_id(session: Session, norad_id: int) -> SpaceObject | None:
    return cast(SpaceObject | None, session.get(SpaceObject, norad_id))


def get_satellite_summary(session: Session) -> SatelliteSummaryResponse:
    total = session.exec(select(func.count()).select_from(SpaceObject)).one()

    by_type: dict[str, int] = {}
    type_rows = session.exec(
        select(SpaceObject.object_type, func.count()).group_by(SpaceObject.object_type)
    ).all()
    for row in type_rows:
        by_type[row[0]] = row[1]

    by_orbit: dict[str, int] = {}
    orbit_rows = session.exec(
        select(SpaceObject.orbit_class, func.count()).group_by(SpaceObject.orbit_class)
    ).all()
    for row in orbit_rows:
        by_orbit[row[0]] = row[1]

    return SatelliteSummaryResponse(
        total_objects=total,
        by_type=by_type,
        by_orbit_class=by_orbit,
    )
