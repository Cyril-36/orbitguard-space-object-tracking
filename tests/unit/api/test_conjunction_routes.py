from datetime import UTC, datetime

import pytest
from api.dependencies import get_db
from api.main import app
from fastapi.testclient import TestClient
from shared.constants import RiskLevel
from shared.database.models import ConjunctionDB
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine


@pytest.fixture
def db_session():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    SQLModel.metadata.create_all(engine)
    with Session(engine) as session:
        yield session


@pytest.fixture
def client(db_session):
    def override():
        yield db_session

    app.dependency_overrides[get_db] = override
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


@pytest.fixture
def seeded_db(db_session):
    from shared.constants import ObjectType, OrbitClass
    from shared.database.models import SpaceObject

    obj_p = SpaceObject(
        norad_id=25544,
        name="ISS (ZARYA)",
        object_type=ObjectType.PAYLOAD,
        orbit_class=OrbitClass.LEO,
    )
    obj_s = SpaceObject(
        norad_id=99999,
        name="TEST DEBRIS",
        object_type=ObjectType.DEBRIS,
        orbit_class=OrbitClass.LEO,
    )
    conj = ConjunctionDB(
        primary_norad_id=25544,
        secondary_norad_id=99999,
        tca=datetime(2024, 1, 2, 14, 30, tzinfo=UTC),
        miss_distance_km=2.5,
        relative_velocity_km_s=14.2,
        risk_score=0.82,
        risk_level=RiskLevel.CRITICAL,
    )
    db_session.add_all([obj_p, obj_s, conj])
    db_session.commit()
    return db_session


class TestListConjunctions:
    def test_empty(self, client):
        response = client.get("/api/v1/conjunctions")
        assert response.status_code == 200
        assert response.json()["total"] == 0

    def test_with_data(self, client, seeded_db):
        response = client.get("/api/v1/conjunctions")
        assert response.status_code == 200
        assert response.json()["total"] == 1
        item = response.json()["items"][0]
        assert item["primary_name"] == "ISS (ZARYA)"
        assert item["secondary_name"] == "TEST DEBRIS"

    def test_filter_by_risk(self, client, seeded_db):
        response = client.get("/api/v1/conjunctions?risk_level=LOW")
        assert response.json()["total"] == 0

        response = client.get("/api/v1/conjunctions?risk_level=CRITICAL")
        assert response.json()["total"] == 1


class TestGetConjunction:
    def test_found(self, client, seeded_db):
        response = client.get("/api/v1/conjunctions/1")
        assert response.status_code == 200
        assert response.json()["risk_level"] == "CRITICAL"
        assert response.json()["primary_name"] == "ISS (ZARYA)"
        assert response.json()["secondary_name"] == "TEST DEBRIS"

    def test_not_found(self, client):
        response = client.get("/api/v1/conjunctions/999")
        assert response.status_code == 404
