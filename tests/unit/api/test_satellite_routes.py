import pytest
from api.dependencies import get_db
from api.main import app
from fastapi.testclient import TestClient
from shared.constants import ObjectType, OrbitClass
from shared.database.models import SpaceObject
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
def client(db_session: Session):
    def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


@pytest.fixture
def seeded_db(db_session: Session):
    iss = SpaceObject(
        norad_id=25544,
        name="ISS (ZARYA)",
        object_type=ObjectType.PAYLOAD,
        orbit_class=OrbitClass.LEO,
        country="US",
    )
    starlink = SpaceObject(
        norad_id=44713,
        name="STARLINK-1007",
        object_type=ObjectType.PAYLOAD,
        orbit_class=OrbitClass.LEO,
        country="US",
    )
    db_session.add_all([iss, starlink])
    db_session.commit()
    return db_session


class TestListSatellites:
    def test_empty_db(self, client):
        response = client.get("/api/v1/satellites")
        assert response.status_code == 200
        data = response.json()
        assert data["total"] == 0
        assert data["items"] == []

    def test_with_data(self, client, seeded_db):
        response = client.get("/api/v1/satellites")
        assert response.status_code == 200
        data = response.json()
        assert data["total"] == 2

    def test_search_filter(self, client, seeded_db):
        response = client.get("/api/v1/satellites?search=ISS")
        data = response.json()
        assert data["total"] == 1
        assert data["items"][0]["name"] == "ISS (ZARYA)"


class TestGetSatellite:
    def test_found(self, client, seeded_db):
        response = client.get("/api/v1/satellites/25544")
        assert response.status_code == 200
        assert response.json()["name"] == "ISS (ZARYA)"

    def test_not_found(self, client):
        response = client.get("/api/v1/satellites/99999")
        assert response.status_code == 404


class TestSummary:
    def test_summary(self, client, seeded_db):
        response = client.get("/api/v1/satellites/summary")
        assert response.status_code == 200
        data = response.json()
        assert data["total_objects"] == 2
        assert data["by_type"]["PAYLOAD"] == 2
        assert data["by_orbit_class"]["LEO"] == 2
