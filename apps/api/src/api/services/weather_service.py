from __future__ import annotations

from sqlmodel import Session, col, select

from shared.database.models import SpaceWeather
from shared.schemas.weather import WeatherResponse


def get_current_weather(session: Session) -> WeatherResponse | None:
    statement = (
        select(SpaceWeather)
        .order_by(col(SpaceWeather.timestamp).desc())
        .limit(1)
    )
    result = session.exec(statement).first()
    if result is None:
        return None
    return WeatherResponse.model_validate(result)


def get_weather_history(
    session: Session, limit: int = 100
) -> list[WeatherResponse]:
    statement = (
        select(SpaceWeather)
        .order_by(col(SpaceWeather.timestamp).desc())
        .limit(limit)
    )
    results = session.exec(statement).all()
    return [WeatherResponse.model_validate(r) for r in results]
