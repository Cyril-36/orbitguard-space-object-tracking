from datetime import UTC, datetime

import pytest
from api.dependencies import get_db
from api.main import app
from fastapi.testclient import TestClient
from shared.constants import ObjectType, OrbitClass
from shared.database.models import SpaceObject, TLERecordDB
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine

from tests.conftest import ISS_TLE_LINE1, ISS_TLE_LINE2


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
    obj = SpaceObject(
        norad_id=25544,
        name="ISS (ZARYA)",
        object_type=ObjectType.PAYLOAD,
        orbit_class=OrbitClass.LEO,
    )
    # The service parses the TLE *lines* (not these numeric fields), so the
    # effective epoch is the canonical 2008-09-20 epoch. Times below are chosen
    # near that epoch so propagation stays within the validity window.
    tle = TLERecordDB(
        norad_id=25544,
        epoch=datetime(2008, 9, 20, 12, 25, 40, tzinfo=UTC),
        mean_motion=15.72125391,
        eccentricity=0.0006703,
        inclination=51.6416,
        raan=247.4627,
        arg_perigee=130.5360,
        mean_anomaly=325.0288,
        bstar=-0.11606e-4,
        tle_line1=ISS_TLE_LINE1,
        tle_line2=ISS_TLE_LINE2,
    )
    db_session.add_all([obj, tle])
    db_session.commit()
    return db_session


class TestPosition:
    def test_position_at_epoch(self, client, seeded_db):
        response = client.get(
            "/api/v1/orbits/25544/position",
            params={"at": "2008-09-20T13:00:00Z"},
        )
        assert response.status_code == 200
        data = response.json()
        assert data["norad_id"] == 25544
        assert 350 < data["altitude_km"] < 450
        assert -52 < data["latitude_deg"] < 52

    def test_satellite_not_found(self, client):
        response = client.get("/api/v1/orbits/99999/position")
        assert response.status_code == 404

    def test_naive_datetime_returns_422(self, client, seeded_db):
        # Passing a naive datetime string (without Z or offset)
        response = client.get(
            "/api/v1/orbits/25544/position",
            params={"at": "2008-09-20T13:00:00"},
        )
        assert response.status_code == 422
        assert "must be UTC-aware" in response.json()["detail"]


class TestBatchPositions:
    def test_batch_positions_returns_positions_and_per_object_errors(self, client, seeded_db):
        response = client.post(
            "/api/v1/orbits/positions",
            json={
                "norad_ids": [25544, 99999],
                "at": "2008-09-20T13:00:00Z",
            },
        )

        assert response.status_code == 200
        data = response.json()
        assert [row["norad_id"] for row in data["positions"]] == [25544]
        assert data["positions"][0]["name"] == "ISS (ZARYA)"
        assert 350 < data["positions"][0]["altitude_km"] < 450
        assert data["errors"] == [
            {
                "norad_id": 99999,
                "status_code": 404,
                "detail": "Satellite 99999 not found",
            }
        ]

    def test_batch_positions_reports_stale_tle_errors_per_object(self, client, seeded_db):
        response = client.post(
            "/api/v1/orbits/positions",
            json={
                "norad_ids": [25544],
                "at": "2026-05-30T07:00:00Z",
            },
        )

        assert response.status_code == 200
        data = response.json()
        assert data["positions"] == []
        assert data["errors"][0]["norad_id"] == 25544
        assert data["errors"][0]["status_code"] == 422
        assert "exceeding 168h limit" in data["errors"][0]["detail"]


class TestTrajectory:
    def test_trajectory_returns_points(self, client, seeded_db):
        response = client.get(
            "/api/v1/orbits/25544/trajectory",
            params={
                "start": "2008-09-20T12:30:00Z",
                "end": "2008-09-20T12:40:00Z",
                "step_seconds": 60,
            },
        )
        assert response.status_code == 200
        data = response.json()
        assert len(data["points"]) == 11  # inclusive endpoints

    def test_trajectory_max_window(self, client, seeded_db):
        response = client.get(
            "/api/v1/orbits/25544/trajectory",
            params={
                "start": "2024-01-01T00:00:00Z",
                "end": "2024-01-15T00:00:00Z",  # 14 days > 7 day limit
                "step_seconds": 60,
            },
        )
        assert response.status_code == 422

    def test_naive_datetime_returns_422_trajectory(self, client, seeded_db):
        response = client.get(
            "/api/v1/orbits/25544/trajectory",
            params={
                "start": "2008-09-20T12:30:00",
                "end": "2008-09-20T12:40:00Z",
                "step_seconds": 60,
            },
        )
        assert response.status_code == 422
        assert "must be UTC-aware" in response.json()["detail"]
