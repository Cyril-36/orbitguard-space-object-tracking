from __future__ import annotations

from datetime import datetime
from typing import Optional

from pydantic import BaseModel


class WeatherResponse(BaseModel):
    timestamp: datetime
    f10_7_flux: Optional[float] = None
    kp_index: Optional[float] = None
    ap_index: Optional[float] = None
    storm_level: str

    model_config = {"from_attributes": True}
