from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel


class WeatherResponse(BaseModel):
    timestamp: datetime
    f10_7_flux: float | None = None
    kp_index: float | None = None
    ap_index: float | None = None
    storm_level: str

    model_config = {"from_attributes": True}
