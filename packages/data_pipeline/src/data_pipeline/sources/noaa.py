from __future__ import annotations

import logging
from datetime import UTC, datetime
from typing import cast

import httpx
from shared.database.models import SpaceWeather
from tenacity import retry, stop_after_attempt, wait_exponential

logger = logging.getLogger(__name__)

# NOAA Space Weather Prediction Center JSON endpoints
NOAA_KP_URL = "https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json"
NOAA_F107_URL = "https://services.swpc.noaa.gov/json/f107_cm_flux.json"

JsonScalar = str | int | float | bool | None
KpScalar = str | int | float | None
KpRow = list[KpScalar]
F107Row = dict[str, JsonScalar]


@retry(stop=stop_after_attempt(3), wait=wait_exponential(multiplier=1, min=2, max=30))
async def fetch_kp_index(client: httpx.AsyncClient) -> list[KpRow]:
    """Fetch recent Kp index data from NOAA SWPC."""
    logger.info("Fetching Kp index from NOAA")
    response = await client.get(NOAA_KP_URL, timeout=30.0)
    response.raise_for_status()
    data = cast(list[KpRow], response.json())
    # First row is header, skip it
    return data[1:] if len(data) > 1 else []


@retry(stop=stop_after_attempt(3), wait=wait_exponential(multiplier=1, min=2, max=30))
async def fetch_f107_flux(client: httpx.AsyncClient) -> list[F107Row]:
    """Fetch recent F10.7 solar flux data from NOAA SWPC."""
    logger.info("Fetching F10.7 flux from NOAA")
    response = await client.get(NOAA_F107_URL, timeout=30.0)
    response.raise_for_status()
    return cast(list[F107Row], response.json())


def kp_row_to_weather(row: KpRow) -> SpaceWeather | None:
    """Convert a NOAA Kp JSON row to a SpaceWeather DB record.

    Row format: [time_tag, Kp, Kp_fraction, a_running, station_count]
    """
    try:
        time_tag = row[0]
        if not isinstance(time_tag, str):
            raise ValueError(f"Expected string time_tag, got {type(time_tag).__name__}")
        kp_raw = row[1]
        if kp_raw is None:
            raise ValueError("Missing Kp value")
        kp_value = float(kp_raw)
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
