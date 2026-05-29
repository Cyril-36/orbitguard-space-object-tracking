from __future__ import annotations

import asyncio
import logging
from datetime import UTC, datetime

import httpx
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from data_pipeline.sources.celestrak import fetch_active_satellites
from data_pipeline.sources.noaa import fetch_kp_index, kp_row_to_weather
from data_pipeline.transforms.tle_transform import tle_to_db_record, tle_to_space_object
from shared.database.engine import create_db_and_tables, get_engine
from shared.database.models import SpaceObject, SpaceWeather, TLERecordDB
from sqlmodel import Session, select

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")
logger = logging.getLogger("orbitguard.worker")


async def fetch_and_store_tles() -> None:
    """Fetch TLEs from CelesTrak and store in database."""
    logger.info("Starting TLE fetch job")
    engine = get_engine()

    async with httpx.AsyncClient() as client:
        tles = await fetch_active_satellites(client)

    with Session(engine) as session:
        stored = 0
        for tle in tles:
            existing = session.get(SpaceObject, tle.norad_id)
            if existing is None:
                obj = tle_to_space_object(tle)
                session.add(obj)
            else:
                existing.name = tle.name
                existing.updated_at = datetime.now(UTC)

            existing_tle = session.exec(
                select(TLERecordDB)
                .where(TLERecordDB.norad_id == tle.norad_id)
                .where(TLERecordDB.epoch == tle.epoch)
            ).first()
            if existing_tle is None:
                session.add(tle_to_db_record(tle))
                stored += 1

        session.commit()
        logger.info(f"Stored {stored} TLE records")


async def fetch_and_store_weather() -> None:
    """Fetch space weather from NOAA and store in database."""
    logger.info("Starting weather fetch job")
    engine = get_engine()

    async with httpx.AsyncClient() as client:
        kp_data = await fetch_kp_index(client)

    with Session(engine) as session:
        stored = 0
        for row in kp_data[-24:]:  # Last 24 entries (3-hour intervals)
            weather = kp_row_to_weather(row)
            if weather is not None:
                existing = session.exec(
                    select(SpaceWeather).where(SpaceWeather.timestamp == weather.timestamp)
                ).first()
                if existing is None:
                    session.add(weather)
                    stored += 1

        session.commit()
        logger.info(f"Stored {stored} new weather records")


def main() -> None:
    """Run the ETL scheduler."""
    create_db_and_tables()

    scheduler = AsyncIOScheduler()

    scheduler.add_job(fetch_and_store_tles, "interval", hours=8, id="fetch_tles")
    scheduler.add_job(fetch_and_store_weather, "interval", hours=3, id="fetch_weather")

    # Run once immediately on startup
    scheduler.add_job(fetch_and_store_tles, id="fetch_tles_startup")
    scheduler.add_job(fetch_and_store_weather, id="fetch_weather_startup")

    scheduler.start()
    logger.info("OrbitGuard ETL worker started")

    loop = asyncio.new_event_loop()
    asyncio.set_event_loop(loop)
    try:
        loop.run_forever()
    except (KeyboardInterrupt, SystemExit):
        scheduler.shutdown()
        logger.info("Worker stopped")


if __name__ == "__main__":
    main()
