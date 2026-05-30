from __future__ import annotations

import asyncio
import logging
import os
from datetime import UTC, datetime, timedelta
from typing import cast

import httpx
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from data_pipeline.sources.celestrak import fetch_active_satellites
from data_pipeline.sources.noaa import fetch_f107_flux, fetch_kp_index, kp_row_to_weather
from data_pipeline.transforms.tle_transform import (
    db_record_to_tle,
    tle_to_db_record,
    tle_to_space_object,
)
from ml_pipeline.scoring.rule_based import compute_rule_based_risk
from orbit_engine.conjunction import screen_pairwise
from orbit_engine.models import ConjunctionEvent, PropagationWindow, TLERecord
from shared.constants import ObjectType
from shared.database.engine import create_db_and_tables, get_engine
from shared.database.models import ConjunctionDB, SpaceObject, SpaceWeather, TLERecordDB
from sqlalchemy import and_, func, or_
from sqlalchemy.engine import Engine
from sqlmodel import Session, col, select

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
        f107_data = await fetch_f107_flux(client)

    f107_map = {}
    for entry in f107_data:
        try:
            tag = entry.get("time_tag")
            flux_val = entry.get("flux")
            if tag and flux_val is not None:
                ts = datetime.strptime(str(tag).split(".")[0], "%Y-%m-%dT%H:%M:%S").replace(
                    tzinfo=UTC
                )
                f107_map[ts] = float(flux_val)
        except Exception as e:
            logger.warning(f"Failed to parse F10.7 entry: {entry}, error: {e}")

    with Session(engine) as session:
        stored = 0
        for row in kp_data[-24:]:  # Last 24 entries (3-hour intervals)
            weather = kp_row_to_weather(row)
            if weather is not None:
                match_flux = None
                best_diff = timedelta(hours=6)
                for f_ts, flux in f107_map.items():
                    diff = abs(weather.timestamp - f_ts)
                    if diff < best_diff:
                        match_flux = flux
                        best_diff = diff
                weather.f10_7_flux = match_flux

                existing = session.exec(
                    select(SpaceWeather).where(SpaceWeather.timestamp == weather.timestamp)
                ).first()
                if existing is None:
                    session.add(weather)
                    stored += 1
                else:
                    if existing.f10_7_flux is None and weather.f10_7_flux is not None:
                        existing.f10_7_flux = weather.f10_7_flux

        session.commit()
        logger.info(f"Stored {stored} new weather records")


def _load_candidate_tles(session: Session, limit: int) -> list[TLERecord]:
    """Return the newest TLE per object, up to limit objects, freshest first."""
    ranked = select(
        col(TLERecordDB.id).label("id"),
        func.row_number()
        .over(
            partition_by=col(TLERecordDB.norad_id),
            order_by=(col(TLERecordDB.epoch).desc(), col(TLERecordDB.id).desc()),
        )
        .label("rank"),
    ).subquery()
    rows = cast(
        list[TLERecordDB],
        session.exec(
            select(TLERecordDB)
            .join(ranked, col(TLERecordDB.id) == ranked.c.id)
            .where(ranked.c.rank == 1)
            .order_by(col(TLERecordDB.epoch).desc(), col(TLERecordDB.norad_id).asc())
            .limit(limit)
        ).all(),
    )
    return [db_record_to_tle(row) for row in rows]


def _object_type(session: Session, norad_id: int) -> ObjectType:
    obj = cast(SpaceObject | None, session.get(SpaceObject, norad_id))
    return obj.object_type if obj is not None else ObjectType.UNKNOWN


def _conjunction_exists(
    session: Session,
    event: ConjunctionEvent,
    tolerance_seconds: float = 60.0,
) -> bool:
    # NOTE: SQLite does not store timezone information in timestamp columns, so we normalize
    # TCA to a naive UTC datetime to ensure correct database index scans and range comparisons.
    # TODO (Workstream D): Enforce timezone-normalized UTC writes or migrate to timezone-aware
    # columns when moving to PostgreSQL.
    event_tca = event.tca.replace(tzinfo=None) if event.tca.tzinfo else event.tca
    tca_min = event_tca - timedelta(seconds=tolerance_seconds)
    tca_max = event_tca + timedelta(seconds=tolerance_seconds)

    record = session.exec(
        select(ConjunctionDB)
        .where(
            or_(
                and_(
                    col(ConjunctionDB.primary_norad_id) == event.primary_norad_id,
                    col(ConjunctionDB.secondary_norad_id) == event.secondary_norad_id,
                ),
                and_(
                    col(ConjunctionDB.primary_norad_id) == event.secondary_norad_id,
                    col(ConjunctionDB.secondary_norad_id) == event.primary_norad_id,
                ),
            )
        )
        .where(ConjunctionDB.tca >= tca_min)
        .where(ConjunctionDB.tca <= tca_max)
    ).first()

    return record is not None


def compute_and_store_conjunctions(
    *,
    engine: Engine | None = None,
    candidate_limit: int = 80,
    window_hours: float = 24.0,
    threshold_km: float = 10.0,
    reference_time: datetime | None = None,
    step_seconds: int | None = None,
) -> int:
    """Screen recent catalog TLEs, score events, and store new conjunctions."""
    logger.info("Starting conjunction screening job")
    engine = engine or get_engine()
    now = reference_time or datetime.now(UTC)

    if step_seconds is None:
        step_seconds = int(os.getenv("ORBITGUARD_SCREENING_STEP", "60"))

    with Session(engine) as session:
        tles = _load_candidate_tles(session, candidate_limit)
        if len(tles) < 2:
            logger.info("Fewer than 2 catalog objects available; skipping screening")
            return 0

        newest_epoch = max(tle.epoch for tle in tles)
        window = PropagationWindow(
            start=newest_epoch,
            end=newest_epoch + timedelta(hours=window_hours),
            step_seconds=step_seconds,
        )

        stored = 0
        for i, primary in enumerate(tles):
            secondaries = tles[i + 1 :]
            if not secondaries:
                continue

            try:
                events = screen_pairwise(
                    primary=primary,
                    secondaries=secondaries,
                    window=window,
                    threshold_km=threshold_km,
                )
            except Exception:
                logger.exception("Screening failed for %s", primary.norad_id)
                continue

            for event in events:
                if _conjunction_exists(session, event):
                    continue

                hours_to_tca = (event.tca - now).total_seconds() / 3600.0
                score = compute_rule_based_risk(
                    miss_distance_km=event.miss_distance_km,
                    relative_velocity_km_s=event.relative_velocity_km_s,
                    primary_object_type=_object_type(session, event.primary_norad_id),
                    secondary_object_type=_object_type(session, event.secondary_norad_id),
                    primary_altitude_km=event.primary_position.altitude_km,
                    secondary_altitude_km=event.secondary_position.altitude_km,
                    primary_bstar=event.primary_position.bstar,
                    secondary_bstar=event.secondary_position.bstar,
                    hours_to_tca=hours_to_tca,
                )
                session.add(
                    ConjunctionDB(
                        primary_norad_id=min(
                            event.primary_norad_id,
                            event.secondary_norad_id,
                        ),
                        secondary_norad_id=max(
                            event.primary_norad_id,
                            event.secondary_norad_id,
                        ),
                        tca=event.tca,
                        miss_distance_km=event.miss_distance_km,
                        relative_velocity_km_s=event.relative_velocity_km_s,
                        risk_score=score.score,
                        risk_level=score.risk_level,
                        source="computed",
                    )
                )
                stored += 1

        session.commit()
        logger.info("Stored %s new conjunctions", stored)
        return stored


def _build_scheduler(event_loop: asyncio.AbstractEventLoop) -> AsyncIOScheduler:
    """Build the worker scheduler on the loop that will run it."""
    scheduler = AsyncIOScheduler(event_loop=event_loop)

    scheduler.add_job(fetch_and_store_tles, "interval", hours=8, id="fetch_tles")
    scheduler.add_job(fetch_and_store_weather, "interval", hours=3, id="fetch_weather")

    async def compute_conjunctions_job() -> None:
        await asyncio.to_thread(compute_and_store_conjunctions)

    scheduler.add_job(
        compute_conjunctions_job,
        "interval",
        hours=12,
        id="compute_conjunctions",
    )

    # Run once immediately on startup
    scheduler.add_job(fetch_and_store_tles, id="fetch_tles_startup")
    scheduler.add_job(fetch_and_store_weather, id="fetch_weather_startup")

    return scheduler


def main() -> None:
    """Run the ETL scheduler."""
    create_db_and_tables()

    loop = asyncio.new_event_loop()
    asyncio.set_event_loop(loop)
    scheduler = _build_scheduler(loop)
    scheduler.start()
    logger.info("OrbitGuard ETL worker started")

    try:
        loop.run_forever()
    except (KeyboardInterrupt, SystemExit):
        logger.info("Worker stopped")
    finally:
        scheduler.shutdown(wait=False)
        loop.close()


if __name__ == "__main__":
    main()
