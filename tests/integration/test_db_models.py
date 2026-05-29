import pytest
from datetime import datetime, timezone

from sqlmodel import Session, SQLModel, create_engine

from shared.database.models import SpaceObject, TLERecordDB, ConjunctionDB, SpaceWeather
from shared.constants import ObjectType, OrbitClass, RiskLevel


@pytest.fixture
def db_session():
    """Create an in-memory SQLite database for testing."""
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False})
    SQLModel.metadata.create_all(engine)
    with Session(engine) as session:
        yield session


class TestSpaceObject:
    def test_create_and_read(self, db_session: Session):
        obj = SpaceObject(
            norad_id=25544,
            name="ISS (ZARYA)",
            object_type=ObjectType.PAYLOAD,
            orbit_class=OrbitClass.LEO,
            country="US",
        )
        db_session.add(obj)
        db_session.commit()

        result = db_session.get(SpaceObject, 25544)
        assert result is not None
        assert result.name == "ISS (ZARYA)"
        assert result.object_type == ObjectType.PAYLOAD


class TestTLERecordDB:
    def test_create_tle_record(self, db_session: Session):
        tle = TLERecordDB(
            norad_id=25544,
            epoch=datetime(2024, 1, 1, 12, 0, 0, tzinfo=timezone.utc),
            mean_motion=15.4956,
            eccentricity=0.0006703,
            inclination=51.64,
            raan=208.9163,
            arg_perigee=300.2578,
            mean_anomaly=59.8042,
            bstar=0.10270e-3,
            tle_line1="1 25544U ...",
            tle_line2="2 25544 ...",
        )
        db_session.add(tle)
        db_session.commit()

        assert tle.id is not None
        assert tle.id > 0


class TestConjunctionDB:
    def test_create_conjunction(self, db_session: Session):
        conj = ConjunctionDB(
            primary_norad_id=25544,
            secondary_norad_id=99999,
            tca=datetime(2024, 1, 2, 14, 30, 0, tzinfo=timezone.utc),
            miss_distance_km=2.5,
            relative_velocity_km_s=14.2,
            risk_score=0.82,
            risk_level=RiskLevel.CRITICAL,
        )
        db_session.add(conj)
        db_session.commit()

        assert conj.id is not None
        assert conj.risk_level == RiskLevel.CRITICAL
