from datetime import UTC, datetime

import pytest
from shared.database.models import SpaceWeather
from sqlmodel import Session, select
from worker.main import fetch_and_store_weather

from tests.unit.worker.test_conjunction_job import _make_engine


@pytest.mark.asyncio
async def test_fetch_and_store_weather_populates_f107(monkeypatch):
    engine = _make_engine()
    monkeypatch.setattr("worker.main.get_engine", lambda: engine)

    # Mock NOAA fetches to return sample data with matching timestamps
    async def mock_fetch_kp(client):
        return [["2026-05-30 12:00:00.000", "4.67", "fraction", "a_running", "10"]]

    async def mock_fetch_f107(client):
        return [{"time_tag": "2026-05-30T12:00:00", "frequency": 2800, "flux": 155.0}]

    monkeypatch.setattr("worker.main.fetch_kp_index", mock_fetch_kp)
    monkeypatch.setattr("worker.main.fetch_f107_flux", mock_fetch_f107)

    await fetch_and_store_weather()

    with Session(engine) as session:
        records = session.exec(select(SpaceWeather)).all()

    assert len(records) == 1
    assert records[0].kp_index == 4.67
    assert records[0].f10_7_flux == 155.0
    assert records[0].timestamp.replace(tzinfo=UTC) == datetime(2026, 5, 30, 12, 0, 0, tzinfo=UTC)
