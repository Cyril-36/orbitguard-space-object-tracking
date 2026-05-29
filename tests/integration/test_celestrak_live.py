"""Live integration tests — requires internet access.

Run manually: uv run pytest tests/integration/test_celestrak_live.py -v -m live
"""

from datetime import timedelta

import httpx
import pytest
from data_pipeline.sources.celestrak import fetch_active_satellites
from orbit_engine.propagator import propagate_single


@pytest.mark.live
async def test_fetch_and_propagate_real_satellites():
    """Fetch real TLEs from CelesTrak and propagate one satellite."""
    async with httpx.AsyncClient() as client:
        tles = await fetch_active_satellites(client)

    assert len(tles) > 100, f"Expected >100 active satellites, got {len(tles)}"

    # Propagate the first satellite 1 hour into the future
    tle = tles[0]
    at = tle.epoch + timedelta(hours=1)
    result = propagate_single(tle, at)

    assert result.altitude_km > 0
    assert -90.0 <= result.latitude_deg <= 90.0
    assert -180.0 <= result.longitude_deg <= 180.0

    print(f"Successfully propagated {tle.name} (NORAD {tle.norad_id})")
    lat = result.latitude_deg
    lon = result.longitude_deg
    alt = result.altitude_km
    print(f"  Position: {lat:.2f} lat, {lon:.2f} lon, {alt:.1f} km alt")
