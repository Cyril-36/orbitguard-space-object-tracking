import httpx
import pytest
from data_pipeline.sources.celestrak import fetch_active_satellites, load_sample_tles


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
