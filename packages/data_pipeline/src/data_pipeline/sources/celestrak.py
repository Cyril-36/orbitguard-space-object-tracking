from __future__ import annotations

import logging

import httpx
from tenacity import retry, stop_after_attempt, wait_exponential

from orbit_engine.models import TLERecord
from orbit_engine.tle_parser import parse_tle_file

logger = logging.getLogger(__name__)

CELESTRAK_GP_URL = "https://celestrak.org/NORAD/elements/gp.php"

# CelesTrak catalog groups for MVP
CATALOG_GROUPS = [
    "active",       # All active satellites
    "stations",     # Space stations
    "last-30-days", # Recently launched
]


@retry(stop=stop_after_attempt(3), wait=wait_exponential(multiplier=1, min=2, max=30))
async def fetch_tle_group(group: str, client: httpx.AsyncClient) -> list[TLERecord]:
    """Fetch TLE data for a CelesTrak catalog group.

    Args:
        group: CelesTrak group name (e.g., "active", "stations")
        client: httpx async client

    Returns:
        List of parsed TLERecord objects.
    """
    url = f"{CELESTRAK_GP_URL}?GROUP={group}&FORMAT=tle"
    logger.info(f"Fetching TLEs from CelesTrak: {group}")

    response = await client.get(url, timeout=60.0)
    response.raise_for_status()

    records = parse_tle_file(response.text)
    logger.info(f"Parsed {len(records)} TLEs from group '{group}'")
    return records


async def fetch_active_satellites(client: httpx.AsyncClient | None = None) -> list[TLERecord]:
    """Fetch all active satellite TLEs from CelesTrak.

    Creates its own client if none provided.
    """
    should_close = client is None
    if client is None:
        client = httpx.AsyncClient()

    try:
        return await fetch_tle_group("active", client)
    finally:
        if should_close:
            await client.aclose()
