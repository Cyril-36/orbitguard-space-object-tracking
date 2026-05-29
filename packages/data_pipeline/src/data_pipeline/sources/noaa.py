from __future__ import annotations

import logging
from datetime import UTC, datetime

import httpx
from shared.database.models import SpaceWeather
from tenacity import retry, stop_after_attempt, wait_exponential

logger = logging.getLogger(__name__)

# NOAA Space Weather Prediction Center JSON endpoints
NOAA_KP_URL = "https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json"
NOAA_F107_URL = "https://services.swpc.noaa.gov/json/f107_cm_flux.json"


@retry(stop=stop_after_attempt(3), wait=wait_exponential(multiplier=1, min=2, max=30))
async def fetch_kp_index(client: httpx.AsyncClient) -> list[dict]:
    """Fetch recent Kp index data from NOAA SWPC."""
    logger.info("Fetching Kp index from NOAA")
    response = await client.get(NOAA_KP_URL, timeout=30.0)
    response.raise_for_status()
    data = response.json()
    # First row is header, skip it
    return data[1:] if len(data) > 1 else []


@retry(stop=stop_after_attempt(3), wait=wait_exponential(multiplier=1, min=2, max=30))
async def fetch_f107_flux(client: httpx.AsyncClient) -> list[dict]:
    """Fetch recent F10.7 solar flux data from NOAA SWPC."""
    logger.info("Fetching F10.7 flux from NOAA")
    response = await client.get(NOAA_F107_URL, timeout=30.0)
    response.raise_for_status()
    return response.json()


def kp_row_to_weather(row: list) -> SpaceWeather | None:
    """Convert a NOAA Kp JSON row to a SpaceWeather DB record.

    Row format: [time_tag, Kp, Kp_fraction, a_running, station_count]
    """
    try:
        time_tag = row[0]
        kp_value = float(row[1])
        ts = None
        for fmt in ("%Y-%m-%d %H:%M:%S.%f", "%Y-%m-%d %H:%M:%S"):
            try:
                ts = datetime.strptime(time_tag, fmt).replace(tzinfo=UTC)
                break
            except ValueError:
                continue
        if ts is None:
            raise ValueError(f"Unrecognized time_tag format: {time_tag}")

        storm_level = "NONE"
        if kp_value >= 8:
            storm_level = "SEVERE"
        elif kp_value >= 6:
            storm_level = "STRONG"
        elif kp_value >= 5:
            storm_level = "MODERATE"
        elif kp_value >= 4:
            storm_level = "MINOR"

        return SpaceWeather(
            timestamp=ts,
            kp_index=kp_value,
            storm_level=storm_level,
            source="NOAA",
        )
    except (IndexError, ValueError, TypeError) as e:
        logger.warning(f"Failed to parse Kp row: {row}, error: {e}")
        return None
