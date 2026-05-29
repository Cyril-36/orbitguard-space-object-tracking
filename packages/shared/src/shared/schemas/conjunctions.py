from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel

from shared.constants import RiskLevel


class ConjunctionResponse(BaseModel):
    id: int
    primary_norad_id: int
    secondary_norad_id: int
    primary_name: str = ""
    secondary_name: str = ""
    tca: datetime
    miss_distance_km: float
    relative_velocity_km_s: float
    risk_score: float
    risk_level: RiskLevel
    source: str
    computed_at: datetime

    model_config = {"from_attributes": True}


class RiskScoreResponse(BaseModel):
    norad_id: int
    risk_score: float
    risk_level: RiskLevel
    factors: dict[str, float]
