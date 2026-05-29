from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel


class PositionResponse(BaseModel):
    norad_id: int
    name: str
    timestamp: datetime
    latitude_deg: float
    longitude_deg: float
    altitude_km: float
    velocity_km_s: float
    tle_epoch: datetime
    tle_age_hours: float
    tle_staleness_warning: bool


class TrajectoryPoint(BaseModel):
    timestamp: datetime
    latitude_deg: float
    longitude_deg: float
    altitude_km: float


class TrajectoryResponse(BaseModel):
    norad_id: int
    name: str
    points: list[TrajectoryPoint]
    step_seconds: int
    tle_epoch: datetime
