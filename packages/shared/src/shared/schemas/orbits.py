from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field, field_validator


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


class BatchPositionRequest(BaseModel):
    norad_ids: list[int] = Field(min_length=1, max_length=200)
    at: datetime | None = None

    @field_validator("at")
    @classmethod
    def at_must_be_timezone_aware(cls, value: datetime | None) -> datetime | None:
        if value is not None and (value.tzinfo is None or value.utcoffset() is None):
            raise ValueError("at must be timezone-aware")
        return value


class BatchPositionError(BaseModel):
    norad_id: int
    status_code: int
    detail: str


class BatchPositionResponse(BaseModel):
    positions: list[PositionResponse]
    errors: list[BatchPositionError]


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
