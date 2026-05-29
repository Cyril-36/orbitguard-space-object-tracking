from __future__ import annotations

from datetime import datetime
from typing import Optional

from pydantic import BaseModel

from shared.constants import ObjectType, OrbitClass


class SatelliteResponse(BaseModel):
    norad_id: int
    name: str
    object_type: ObjectType
    orbit_class: OrbitClass
    country: str
    launch_date: Optional[str] = None
    rcs_size: str
    latest_tle_epoch: Optional[datetime] = None

    model_config = {"from_attributes": True}


class SatelliteSummaryResponse(BaseModel):
    total_objects: int
    by_type: dict[str, int]
    by_orbit_class: dict[str, int]
