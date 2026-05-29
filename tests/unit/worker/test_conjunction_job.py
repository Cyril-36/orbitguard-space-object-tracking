from datetime import timedelta

from shared.database.models import ConjunctionDB, SpaceObject, TLERecordDB
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine, select
from worker.main import compute_and_store_conjunctions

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


def test_skips_when_fewer_than_two_objects():
    engine = _make_engine()

    stored = compute_and_store_conjunctions(engine=engine)

    assert stored == 0
