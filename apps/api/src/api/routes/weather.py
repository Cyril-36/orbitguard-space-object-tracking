from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from shared.schemas.weather import WeatherResponse
from sqlmodel import Session

from api.dependencies import get_db
from api.services.weather_service import get_current_weather, get_weather_history

router = APIRouter(prefix="/api/v1/weather", tags=["weather"])


@router.get("/current", response_model=WeatherResponse | None)
def current_weather(session: Session = Depends(get_db)) -> WeatherResponse | None:
    return get_current_weather(session)


@router.get("/history", response_model=list[WeatherResponse])
def weather_history(
    limit: int = Query(100, ge=1, le=1000),
    session: Session = Depends(get_db),
) -> list[WeatherResponse]:
    return get_weather_history(session, limit)
