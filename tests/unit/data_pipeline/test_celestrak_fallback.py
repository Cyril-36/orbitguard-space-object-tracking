from unittest.mock import AsyncMock

import httpx
import pytest
from data_pipeline.sources import celestrak
from data_pipeline.sources.celestrak import fetch_active_satellites, load_sample_tles


@pytest.fixture(autouse=True)
def _no_retry_sleep(monkeypatch):
    """Zero out tenacity's exponential backoff so retry-exhausting tests stay fast."""
    monkeypatch.setattr(celestrak.fetch_tle_group.retry, "sleep", AsyncMock())


def test_load_sample_tles_returns_records():
    records = load_sample_tles()
    assert len(records) >= 2
    norad_ids = {r.norad_id for r in records}
    assert 25544 in norad_ids


@pytest.mark.asyncio
async def test_fetch_falls_back_on_403():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(403, text="Forbidden")

    transport = httpx.MockTransport(handler)
    async with httpx.AsyncClient(transport=transport) as client:
        records = await fetch_active_satellites(client)

    assert len(records) >= 2
    assert 25544 in {r.norad_id for r in records}


@pytest.mark.asyncio
async def test_fetch_falls_back_on_network_error():
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("no network")

    transport = httpx.MockTransport(handler)
    async with httpx.AsyncClient(transport=transport) as client:
        records = await fetch_active_satellites(client)

    assert len(records) >= 2
    assert 25544 in {r.norad_id for r in records}


@pytest.mark.asyncio
async def test_fetch_uses_live_when_available():
    """A successful live fetch must NOT be overridden by the bundled fallback."""
    live_tle = (
        "LIVE-ONLY-SAT\n"
        "1 90001U 24001A   08264.51782528  .00001000  00000-0  10000-4 0  0004\n"
        "2 90001  51.6416 247.4627 0006703 130.5360 325.0288 15.72125391000005\n"
    )

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, text=live_tle)

    transport = httpx.MockTransport(handler)
    async with httpx.AsyncClient(transport=transport) as client:
        records = await fetch_active_satellites(client)

    norad_ids = {r.norad_id for r in records}
    assert 90001 in norad_ids  # live data returned
    assert 25544 not in norad_ids  # fallback NOT triggered
