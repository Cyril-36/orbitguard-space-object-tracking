from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import Index
from sqlmodel import Field, SQLModel

from shared.constants import ObjectType, OrbitClass, PredictionType, RiskLevel


class SpaceObject(SQLModel, table=True):
    __tablename__ = "space_objects"

    norad_id: int = Field(primary_key=True)
    name: str = Field(index=True)
    object_type: ObjectType = Field(default=ObjectType.UNKNOWN)
    orbit_class: OrbitClass = Field(default=OrbitClass.LEO)
    country: str = Field(default="")
    launch_date: Optional[str] = Field(default=None)
    rcs_size: str = Field(default="UNKNOWN")  # SMALL, MEDIUM, LARGE, UNKNOWN
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class TLERecordDB(SQLModel, table=True):
    __tablename__ = "tle_records"
    __table_args__ = (Index("ix_tle_norad_epoch", "norad_id", "epoch"),)

    id: Optional[int] = Field(default=None, primary_key=True)
    norad_id: int = Field(index=True)
    epoch: datetime
    mean_motion: float
    eccentricity: float
    inclination: float
    raan: float
    arg_perigee: float
    mean_anomaly: float
    bstar: float
    tle_line1: str
    tle_line2: str
    fetched_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class ConjunctionDB(SQLModel, table=True):
    __tablename__ = "conjunctions"
    __table_args__ = (
        Index("ix_conj_primary_secondary_tca", "primary_norad_id", "secondary_norad_id", "tca"),
    )

    id: Optional[int] = Field(default=None, primary_key=True)
    primary_norad_id: int = Field(index=True)
    secondary_norad_id: int = Field(index=True)
    tca: datetime
    miss_distance_km: float
    relative_velocity_km_s: float
    risk_score: float = Field(default=0.0)
    risk_level: RiskLevel = Field(default=RiskLevel.LOW)
    source: str = Field(default="computed")  # "computed" or "cdm"
    computed_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class SpaceWeather(SQLModel, table=True):
    __tablename__ = "space_weather"

    id: Optional[int] = Field(default=None, primary_key=True)
    timestamp: datetime = Field(index=True)
    f10_7_flux: Optional[float] = Field(default=None)
    kp_index: Optional[float] = Field(default=None)
    ap_index: Optional[float] = Field(default=None)
    storm_level: str = Field(default="NONE")
    source: str = Field(default="NOAA")
    fetched_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class Prediction(SQLModel, table=True):
    __tablename__ = "predictions"
    __table_args__ = (Index("ix_pred_norad_type", "norad_id", "prediction_type"),)

    id: Optional[int] = Field(default=None, primary_key=True)
    norad_id: int = Field(index=True)
    prediction_type: PredictionType
    model_version: str = Field(default="rule_based_v1")
    predicted_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    horizon_hours: Optional[float] = Field(default=None)
    result_json: str = Field(default="{}")
    confidence_score: Optional[float] = Field(default=None)
