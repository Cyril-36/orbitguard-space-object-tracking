from datetime import timedelta

from shared.database.models import ConjunctionDB, SpaceObject, TLERecordDB
from sqlalchemy import event
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine, select
from worker.main import _build_scheduler, _load_candidate_tles, compute_and_store_conjunctions

from tests.conftest import ISS_TLE_EPOCH, ISS_TLE_LINE1, ISS_TLE_LINE2


def _make_engine():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    SQLModel.metadata.create_all(engine)
    return engine


def _seed_two_objects(engine) -> None:
    # Two distinct objects sharing the ISS orbit guarantee a close approach.
    with Session(engine) as session:
        for norad_id, name in [(25544, "ISS (ZARYA)"), (99001, "ISS CLONE")]:
            session.add(SpaceObject(norad_id=norad_id, name=name))
            session.add(
                TLERecordDB(
                    norad_id=norad_id,
                    epoch=ISS_TLE_EPOCH,
                    mean_motion=15.72125391,
                    eccentricity=0.0006703,
                    inclination=51.6416,
                    raan=247.4627,
                    arg_perigee=130.536,
                    mean_anomaly=325.0288,
                    bstar=-1.1606e-5,
                    tle_line1=ISS_TLE_LINE1,
                    tle_line2=ISS_TLE_LINE2,
                )
            )
        session.commit()


def test_computes_and_stores_a_scored_conjunction():
    engine = _make_engine()
    _seed_two_objects(engine)

    stored = compute_and_store_conjunctions(
        engine=engine,
        window_hours=0.5,
        reference_time=ISS_TLE_EPOCH + timedelta(hours=1),
    )

    assert stored >= 1
    with Session(engine) as session:
        rows = session.exec(select(ConjunctionDB)).all()
    assert len(rows) >= 1
    row = rows[0]
    assert {row.primary_norad_id, row.secondary_norad_id} == {25544, 99001}
    assert row.miss_distance_km < 10.0
    assert 0.0 <= row.risk_score <= 1.0
    assert row.risk_score > 0.0
    assert row.source == "computed"


def test_dedup_on_second_run():
    engine = _make_engine()
    _seed_two_objects(engine)

    kwargs = {
        "engine": engine,
        "window_hours": 0.5,
        "reference_time": ISS_TLE_EPOCH + timedelta(hours=1),
    }
    first = compute_and_store_conjunctions(**kwargs)
    second = compute_and_store_conjunctions(**kwargs)

    assert first >= 1
    assert second == 0
    with Session(engine) as session:
        rows = session.exec(select(ConjunctionDB)).all()
    assert len(rows) == first


def test_dedup_matches_reversed_existing_pair():
    engine = _make_engine()
    _seed_two_objects(engine)

    first = compute_and_store_conjunctions(
        engine=engine,
        window_hours=0.5,
        reference_time=ISS_TLE_EPOCH + timedelta(hours=1),
    )
    assert first >= 1

    with Session(engine) as session:
        existing = session.exec(select(ConjunctionDB)).first()
        assert existing is not None
        existing_tca = existing.tca
        existing_miss_distance = existing.miss_distance_km
        existing_velocity = existing.relative_velocity_km_s
        session.delete(existing)
        session.commit()
        session.add(
            ConjunctionDB(
                primary_norad_id=99001,
                secondary_norad_id=25544,
                tca=existing_tca,
                miss_distance_km=existing_miss_distance,
                relative_velocity_km_s=existing_velocity,
                risk_score=0.5,
                source="computed",
            )
        )
        session.commit()

    stored = compute_and_store_conjunctions(
        engine=engine,
        window_hours=0.5,
        reference_time=ISS_TLE_EPOCH + timedelta(hours=1),
    )

    assert stored == 0
    with Session(engine) as session:
        rows = session.exec(select(ConjunctionDB)).all()
    assert len(rows) == 1


def test_load_candidate_tles_pushes_limit_to_database():
    engine = _make_engine()
    _seed_two_objects(engine)
    seen_statements: list[str] = []

    @event.listens_for(engine, "before_cursor_execute")
    def _capture_sql(_conn, _cursor, statement, _parameters, _context, _executemany):
        seen_statements.append(statement)

    with Session(engine) as session:
        tles = _load_candidate_tles(session, limit=1)

    assert len(tles) == 1
    assert any("LIMIT" in statement.upper() for statement in seen_statements)


def test_scheduler_is_bound_to_supplied_event_loop():
    import asyncio

    loop = asyncio.new_event_loop()
    try:
        scheduler = _build_scheduler(loop)
        assert scheduler._eventloop is loop
    finally:
        loop.close()


def test_skips_when_fewer_than_two_objects():
    engine = _make_engine()

    stored = compute_and_store_conjunctions(engine=engine)

    assert stored == 0


def test_worker_uses_default_60s_step_seconds(monkeypatch):
    engine = _make_engine()
    _seed_two_objects(engine)

    captured_window = None

    import worker.main

    original_screen = worker.main.screen_pairwise

    def spy_screen_pairwise(primary, secondaries, window, **kwargs):
        nonlocal captured_window
        captured_window = window
        return original_screen(primary, secondaries, window, **kwargs)

    monkeypatch.setattr(worker.main, "screen_pairwise", spy_screen_pairwise)

    compute_and_store_conjunctions(
        engine=engine,
        window_hours=0.5,
        reference_time=ISS_TLE_EPOCH + timedelta(hours=1),
    )

    assert captured_window is not None
    assert captured_window.step_seconds == 60
