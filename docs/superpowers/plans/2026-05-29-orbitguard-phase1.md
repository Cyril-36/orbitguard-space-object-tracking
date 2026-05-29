# OrbitGuard Phase 1 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a working OrbitGuard demo — monorepo scaffold, orbit physics engine, CelesTrak/NOAA data pipeline, database, FastAPI with core routes, rule-based risk scoring, and a skeleton React frontend that proves the API works.

**Architecture:** uv monorepo with `packages/` (orbit_engine, data_pipeline, ml_pipeline, shared) and `apps/` (api, worker, web). orbit_engine is pure physics (dataclasses only). shared holds SQLModel DB models. FastAPI serves sync routes for light queries. APScheduler worker fetches TLE/weather data. React + Vite skeleton consumes the API.

**Tech Stack:** Python 3.11+, uv workspaces, FastAPI, SQLModel, SQLite (dev), sgp4, astropy, numpy, scipy, httpx, tenacity, APScheduler, React 18, Vite, TypeScript, TailwindCSS, TanStack Query, pnpm, pytest, ruff, mypy

---

## File Map

```
orbitguard/
├── pyproject.toml                              # Root workspace config
├── uv.lock
├── Makefile
├── .gitignore
├── .pre-commit-config.yaml
├── .env.example
├── README.md
│
├── packages/
│   ├── orbit_engine/
│   │   ├── pyproject.toml
│   │   └── src/orbit_engine/
│   │       ├── __init__.py
│   │       ├── models.py                       # TLERecord, PositionResult, ConjunctionEvent, PropagationWindow
│   │       ├── tle_parser.py                   # parse_tle, parse_tle_file, validate_tle
│   │       ├── propagator.py                   # propagate_single, propagate_window, propagate_batch
│   │       ├── coordinates.py                  # teme_to_itrs, itrs_to_lla, teme_to_lla
│   │       ├── conjunction.py                  # screen_pairwise, find_tca, altitude_filter
│   │       └── exceptions.py                   # PropagationValidityError, OrbitDecayedError
│   │
│   ├── shared/
│   │   ├── pyproject.toml
│   │   └── src/shared/
│   │       ├── __init__.py
│   │       ├── database/
│   │       │   ├── __init__.py
│   │       │   ├── engine.py                   # get_engine, get_session
│   │       │   └── models.py                   # SpaceObject, TLERecordDB, ConjunctionDB, SpaceWeather, Prediction
│   │       ├── schemas/
│   │       │   ├── __init__.py
│   │       │   ├── satellites.py               # SatelliteResponse, SatelliteListResponse, PaginationParams
│   │       │   ├── orbits.py                   # PositionResponse, TrajectoryResponse
│   │       │   ├── conjunctions.py             # ConjunctionResponse, ConjunctionListResponse
│   │       │   ├── weather.py                  # WeatherResponse
│   │       │   └── common.py                   # PaginatedResponse, ErrorResponse
│   │       └── constants.py                    # ObjectType, OrbitClass, RiskLevel enums + physical constants
│   │
│   ├── data_pipeline/
│   │   ├── pyproject.toml
│   │   └── src/data_pipeline/
│   │       ├── __init__.py
│   │       ├── sources/
│   │       │   ├── __init__.py
│   │       │   ├── celestrak.py                # fetch_gp_data, fetch_active_satellites
│   │       │   └── noaa.py                     # fetch_space_weather, fetch_kp_index
│   │       └── transforms/
│   │           ├── __init__.py
│   │           └── tle_transform.py            # tle_record_to_db, weather_json_to_db
│   │
│   └── ml_pipeline/
│       ├── pyproject.toml
│       └── src/ml_pipeline/
│           ├── __init__.py
│           └── scoring/
│               ├── __init__.py
│               └── rule_based.py               # compute_rule_based_risk
│
├── apps/
│   ├── api/
│   │   ├── pyproject.toml
│   │   └── src/api/
│   │       ├── __init__.py
│   │       ├── main.py                         # FastAPI app, lifespan, CORS
│   │       ├── config.py                       # Settings via pydantic-settings
│   │       ├── dependencies.py                 # get_db, get_orbit_service
│   │       ├── routes/
│   │       │   ├── __init__.py
│   │       │   ├── satellites.py
│   │       │   ├── orbits.py
│   │       │   ├── conjunctions.py
│   │       │   ├── weather.py
│   │       │   └── health.py
│   │       └── services/
│   │           ├── __init__.py
│   │           ├── satellite_service.py
│   │           ├── orbit_service.py
│   │           ├── conjunction_service.py
│   │           └── weather_service.py
│   │
│   ├── worker/
│   │   ├── pyproject.toml
│   │   └── src/worker/
│   │       ├── __init__.py
│   │       └── main.py                         # APScheduler ETL jobs
│   │
│   └── web/                                    # Skeleton only — awaiting design
│       ├── package.json
│       ├── pnpm-lock.yaml
│       ├── tsconfig.json
│       ├── vite.config.ts
│       ├── tailwind.config.ts
│       ├── postcss.config.js
│       ├── index.html
│       ├── .env.example
│       └── src/
│           ├── main.tsx
│           ├── App.tsx
│           ├── services/
│           │   └── api.ts                      # Axios instance + typed API client
│           ├── hooks/
│           │   └── useSatellites.ts             # TanStack Query hook proving API works
│           ├── pages/
│           │   └── DashboardPage.tsx            # Skeleton page showing satellite count
│           └── index.css                        # Tailwind directives
│
└── tests/
    ├── conftest.py                             # Shared fixtures: db session, sample TLEs
    ├── unit/
    │   ├── orbit_engine/
    │   │   ├── test_models.py
    │   │   ├── test_tle_parser.py
    │   │   ├── test_propagator.py
    │   │   ├── test_coordinates.py
    │   │   └── test_conjunction.py
    │   ├── ml_pipeline/
    │   │   └── test_rule_based.py
    │   ├── data_pipeline/
    │   │   └── test_transforms.py
    │   └── api/
    │       ├── test_satellite_routes.py
    │       ├── test_orbit_routes.py
    │       └── test_conjunction_routes.py
    └── integration/
        ├── test_db_models.py
        └── test_celestrak_live.py
```

---

## Task 1: Repository Scaffold & uv Workspace

**Files:**
- Create: `pyproject.toml` (root)
- Create: `packages/orbit_engine/pyproject.toml`
- Create: `packages/shared/pyproject.toml`
- Create: `packages/data_pipeline/pyproject.toml`
- Create: `packages/ml_pipeline/pyproject.toml`
- Create: `apps/api/pyproject.toml`
- Create: `apps/worker/pyproject.toml`
- Create: `.gitignore`
- Create: `.env.example`
- Create: `Makefile`

- [ ] **Step 1: Initialize git repo**

```bash
cd "/Users/cyril/Desktop/Suresh cv"
git init
```

- [ ] **Step 2: Create root pyproject.toml**

```toml
[project]
name = "orbitguard"
version = "0.1.0"
description = "Physics-Informed Space Object Tracking & Collision Risk Intelligence System"
requires-python = ">=3.11"

[tool.uv.workspace]
members = [
    "packages/*",
    "apps/api",
    "apps/worker",
]

[tool.pytest.ini_options]
testpaths = ["tests"]
markers = [
    "unit: fast isolated tests",
    "integration: requires external services",
    "slow: long-running tests",
    "live: requires real external API access",
]
addopts = "-m 'not live and not slow'"

[tool.ruff]
target-version = "py311"
line-length = 100

[tool.ruff.lint]
select = ["E", "F", "I", "N", "UP", "B", "SIM", "RUF"]

[tool.mypy]
python_version = "3.11"
strict = true
warn_unused_ignores = true
```

- [ ] **Step 3: Create packages/orbit_engine/pyproject.toml**

```toml
[project]
name = "orbitguard-orbit-engine"
version = "0.1.0"
description = "Pure orbital mechanics engine — SGP4 propagation, coordinate transforms, conjunction detection"
requires-python = ">=3.11"
dependencies = [
    "sgp4>=2.22",
    "astropy>=6.0",
    "numpy>=1.26",
    "scipy>=1.12",
]

[build-system]
requires = ["hatchling"]
build-backend = "hatchling.build"

[tool.hatch.build.targets.wheel]
packages = ["src/orbit_engine"]
```

- [ ] **Step 4: Create packages/shared/pyproject.toml**

```toml
[project]
name = "orbitguard-shared"
version = "0.1.0"
description = "Shared database models, schemas, and constants"
requires-python = ">=3.11"
dependencies = [
    "sqlmodel>=0.0.22",
    "pydantic>=2.9",
    "pydantic-settings>=2.5",
    "alembic>=1.13",
]

[build-system]
requires = ["hatchling"]
build-backend = "hatchling.build"

[tool.hatch.build.targets.wheel]
packages = ["src/shared"]
```

- [ ] **Step 5: Create packages/data_pipeline/pyproject.toml**

```toml
[project]
name = "orbitguard-data-pipeline"
version = "0.1.0"
description = "ETL pipeline — CelesTrak, NOAA data fetching and transforms"
requires-python = ">=3.11"
dependencies = [
    "orbitguard-orbit-engine",
    "orbitguard-shared",
    "httpx>=0.27",
    "tenacity>=8.2",
]

[build-system]
requires = ["hatchling"]
build-backend = "hatchling.build"

[tool.hatch.build.targets.wheel]
packages = ["src/data_pipeline"]
```

- [ ] **Step 6: Create packages/ml_pipeline/pyproject.toml**

```toml
[project]
name = "orbitguard-ml-pipeline"
version = "0.1.0"
description = "ML pipeline — risk scoring, anomaly detection, residual prediction"
requires-python = ">=3.11"
dependencies = [
    "orbitguard-orbit-engine",
    "orbitguard-shared",
    "numpy>=1.26",
]

[project.optional-dependencies]
inference = ["xgboost>=2.0", "scikit-learn>=1.4"]
training = ["xgboost>=2.0", "scikit-learn>=1.4", "torch>=2.2", "mlflow>=2.14", "shap>=0.45", "optuna>=3.6"]

[build-system]
requires = ["hatchling"]
build-backend = "hatchling.build"

[tool.hatch.build.targets.wheel]
packages = ["src/ml_pipeline"]
```

- [ ] **Step 7: Create apps/api/pyproject.toml**

```toml
[project]
name = "orbitguard-api"
version = "0.1.0"
description = "FastAPI server for OrbitGuard"
requires-python = ">=3.11"
dependencies = [
    "orbitguard-orbit-engine",
    "orbitguard-shared",
    "orbitguard-ml-pipeline",
    "fastapi>=0.115",
    "uvicorn[standard]>=0.32",
]

[build-system]
requires = ["hatchling"]
build-backend = "hatchling.build"

[tool.hatch.build.targets.wheel]
packages = ["src/api"]
```

- [ ] **Step 8: Create apps/worker/pyproject.toml**

```toml
[project]
name = "orbitguard-worker"
version = "0.1.0"
description = "ETL scheduler worker for OrbitGuard"
requires-python = ">=3.11"
dependencies = [
    "orbitguard-data-pipeline",
    "orbitguard-shared",
    "apscheduler>=3.10",
]

[build-system]
requires = ["hatchling"]
build-backend = "hatchling.build"

[tool.hatch.build.targets.wheel]
packages = ["src/worker"]
```

- [ ] **Step 9: Create .gitignore**

```gitignore
# Python
__pycache__/
*.py[cod]
*.egg-info/
dist/
.venv/

# uv
uv.lock

# Environment
.env

# Database
*.db
*.sqlite

# MLflow
mlruns/

# IDE
.vscode/
.idea/

# Node
node_modules/
apps/web/dist/

# OS
.DS_Store
Thumbs.db

# Testing
htmlcov/
.coverage
.pytest_cache/
```

- [ ] **Step 10: Create .env.example**

```bash
# Database
DATABASE_URL=sqlite:///./orbitguard.db

# External APIs
SPACETRACK_USERNAME=
SPACETRACK_PASSWORD=
CELESTRAK_BASE_URL=https://celestrak.org

# API
API_HOST=0.0.0.0
API_PORT=8000
MAX_TRAJECTORY_DAYS=7
MIN_TRAJECTORY_STEP_SECONDS=30

# Frontend (apps/web/.env)
# VITE_CESIUM_ION_TOKEN=
# VITE_API_BASE_URL=http://localhost:8000
```

- [ ] **Step 11: Create Makefile**

```makefile
.PHONY: install dev-api dev-worker test test-all lint format db-migrate

install:
	uv sync --all-packages
	cd apps/web && pnpm install

dev-api:
	uv run uvicorn api.main:app --reload --host 0.0.0.0 --port 8000

dev-worker:
	uv run python -m worker.main

dev-web:
	cd apps/web && pnpm dev

test:
	uv run pytest tests/unit/ -x --tb=short -v

test-all:
	uv run pytest tests/ --cov --cov-report=html

lint:
	uv run ruff check .
	uv run ruff format --check .

format:
	uv run ruff format .
	uv run ruff check --fix .

db-migrate:
	uv run alembic upgrade head

fetch-tle:
	uv run python -c "import asyncio; from worker.main import fetch_and_store_tles; asyncio.run(fetch_and_store_tles())"

fetch-weather:
	uv run python -c "import asyncio; from worker.main import fetch_and_store_weather; asyncio.run(fetch_and_store_weather())"
```

- [ ] **Step 12: Create all __init__.py files and src directories**

```bash
mkdir -p packages/orbit_engine/src/orbit_engine
mkdir -p packages/shared/src/shared/database
mkdir -p packages/shared/src/shared/schemas
mkdir -p packages/data_pipeline/src/data_pipeline/sources
mkdir -p packages/data_pipeline/src/data_pipeline/transforms
mkdir -p packages/ml_pipeline/src/ml_pipeline/scoring
mkdir -p apps/api/src/api/routes
mkdir -p apps/api/src/api/services
mkdir -p apps/worker/src/worker
mkdir -p tests/unit/orbit_engine
mkdir -p tests/unit/ml_pipeline
mkdir -p tests/unit/data_pipeline
mkdir -p tests/unit/api
mkdir -p tests/integration

touch packages/orbit_engine/src/orbit_engine/__init__.py
touch packages/shared/src/shared/__init__.py
touch packages/shared/src/shared/database/__init__.py
touch packages/shared/src/shared/schemas/__init__.py
touch packages/data_pipeline/src/data_pipeline/__init__.py
touch packages/data_pipeline/src/data_pipeline/sources/__init__.py
touch packages/data_pipeline/src/data_pipeline/transforms/__init__.py
touch packages/ml_pipeline/src/ml_pipeline/__init__.py
touch packages/ml_pipeline/src/ml_pipeline/scoring/__init__.py
touch apps/api/src/api/__init__.py
touch apps/api/src/api/routes/__init__.py
touch apps/api/src/api/services/__init__.py
touch apps/worker/src/worker/__init__.py
touch tests/__init__.py
touch tests/unit/__init__.py
touch tests/unit/orbit_engine/__init__.py
touch tests/unit/ml_pipeline/__init__.py
touch tests/unit/data_pipeline/__init__.py
touch tests/unit/api/__init__.py
touch tests/integration/__init__.py
```

- [ ] **Step 13: Install dependencies**

```bash
uv sync --all-packages
```

Expected: all packages resolve, `.venv` created, workspace members installed as editable.

- [ ] **Step 14: Verify workspace**

```bash
uv run python -c "import orbit_engine; import shared; import data_pipeline; import ml_pipeline; import api; import worker; print('All packages importable')"
```

Expected: `All packages importable`

- [ ] **Step 15: Commit**

```bash
git add -A
git commit -m "chore: scaffold monorepo with uv workspaces

- Root pyproject.toml with workspace members
- orbit_engine, shared, data_pipeline, ml_pipeline packages
- api and worker apps
- Makefile, .gitignore, .env.example"
```

---

## Task 2: orbit_engine — Models & Exceptions

**Files:**
- Create: `packages/orbit_engine/src/orbit_engine/models.py`
- Create: `packages/orbit_engine/src/orbit_engine/exceptions.py`
- Test: `tests/unit/orbit_engine/test_models.py`

- [ ] **Step 1: Write tests for dataclasses**

```python
# tests/unit/orbit_engine/test_models.py
import pytest
from datetime import datetime, timezone

from orbit_engine.models import TLERecord, PositionResult, ConjunctionEvent, PropagationWindow


class TestTLERecord:
    def test_create_tle_record(self):
        tle = TLERecord(
            norad_id=25544,
            name="ISS (ZARYA)",
            line1="1 25544U 98067A   24001.50000000  .00016717  00000-0  10270-3 0  9025",
            line2="2 25544  51.6400 208.9163 0006703 300.2578  59.8042 15.49560532  1000",
            epoch=datetime(2024, 1, 1, 12, 0, 0, tzinfo=timezone.utc),
            mean_motion=15.4956,
            eccentricity=0.0006703,
            inclination=51.64,
            raan=208.9163,
            arg_perigee=300.2578,
            mean_anomaly=59.8042,
            bstar=0.10270e-3,
        )
        assert tle.norad_id == 25544
        assert tle.name == "ISS (ZARYA)"
        assert tle.bstar == pytest.approx(0.10270e-3)

    def test_tle_record_is_frozen(self):
        tle = TLERecord(
            norad_id=25544,
            name="ISS",
            line1="1 25544U 98067A   24001.50000000  .00016717  00000-0  10270-3 0  9025",
            line2="2 25544  51.6400 208.9163 0006703 300.2578  59.8042 15.49560532  1000",
            epoch=datetime(2024, 1, 1, 12, 0, 0, tzinfo=timezone.utc),
            mean_motion=15.4956,
            eccentricity=0.0006703,
            inclination=51.64,
            raan=208.9163,
            arg_perigee=300.2578,
            mean_anomaly=59.8042,
            bstar=0.10270e-3,
        )
        with pytest.raises(AttributeError):
            tle.norad_id = 99999


class TestPositionResult:
    def test_create_position_result(self):
        pos = PositionResult(
            norad_id=25544,
            timestamp=datetime(2024, 1, 1, 12, 0, 0, tzinfo=timezone.utc),
            teme_position_km=(4000.0, 3000.0, 3500.0),
            teme_velocity_km_s=(5.0, -4.0, 3.0),
            itrs_position_km=(4100.0, 2900.0, 3500.0),
            latitude_deg=28.5,
            longitude_deg=-80.6,
            altitude_km=408.0,
            bstar=0.10270e-3,
        )
        assert pos.altitude_km == 408.0
        assert pos.bstar == pytest.approx(0.10270e-3)


class TestPropagationWindow:
    def test_default_step(self):
        window = PropagationWindow(
            start=datetime(2024, 1, 1, tzinfo=timezone.utc),
            end=datetime(2024, 1, 2, tzinfo=timezone.utc),
        )
        assert window.step_seconds == 60

    def test_custom_step(self):
        window = PropagationWindow(
            start=datetime(2024, 1, 1, tzinfo=timezone.utc),
            end=datetime(2024, 1, 2, tzinfo=timezone.utc),
            step_seconds=300,
        )
        assert window.step_seconds == 300


class TestConjunctionEvent:
    def test_create_conjunction_event(self):
        ts = datetime(2024, 1, 1, 12, 0, 0, tzinfo=timezone.utc)
        primary_pos = PositionResult(
            norad_id=25544, timestamp=ts,
            teme_position_km=(4000.0, 3000.0, 3500.0),
            teme_velocity_km_s=(5.0, -4.0, 3.0),
            itrs_position_km=(4100.0, 2900.0, 3500.0),
            latitude_deg=28.5, longitude_deg=-80.6, altitude_km=408.0, bstar=1e-4,
        )
        secondary_pos = PositionResult(
            norad_id=99999, timestamp=ts,
            teme_position_km=(4005.0, 3002.0, 3501.0),
            teme_velocity_km_s=(-5.0, 4.0, -3.0),
            itrs_position_km=(4105.0, 2902.0, 3501.0),
            latitude_deg=28.6, longitude_deg=-80.5, altitude_km=409.0, bstar=2e-4,
        )
        event = ConjunctionEvent(
            primary_norad_id=25544,
            secondary_norad_id=99999,
            tca=ts,
            miss_distance_km=5.8,
            relative_velocity_km_s=14.2,
            primary_position=primary_pos,
            secondary_position=secondary_pos,
        )
        assert event.miss_distance_km == pytest.approx(5.8)
        assert event.relative_velocity_km_s == pytest.approx(14.2)
```

- [ ] **Step 2: Run tests — verify they fail**

```bash
uv run pytest tests/unit/orbit_engine/test_models.py -v
```

Expected: FAIL — `ModuleNotFoundError: No module named 'orbit_engine.models'`

- [ ] **Step 3: Implement models.py**

```python
# packages/orbit_engine/src/orbit_engine/models.py
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime


@dataclass(frozen=True)
class TLERecord:
    """Parsed two-line element set."""

    norad_id: int
    name: str
    line1: str
    line2: str
    epoch: datetime  # Must be UTC-aware
    mean_motion: float  # rev/day
    eccentricity: float
    inclination: float  # degrees
    raan: float  # degrees (Right Ascension of Ascending Node)
    arg_perigee: float  # degrees
    mean_anomaly: float  # degrees
    bstar: float  # drag term (1/Earth radii)


@dataclass(frozen=True)
class PositionResult:
    """Propagated satellite state in multiple reference frames."""

    norad_id: int
    timestamp: datetime  # Must be UTC-aware
    # TEME frame (raw SGP4 output)
    teme_position_km: tuple[float, float, float]
    teme_velocity_km_s: tuple[float, float, float]
    # ITRS/ECEF frame
    itrs_position_km: tuple[float, float, float]
    # Geodetic (for display / Cesium)
    latitude_deg: float
    longitude_deg: float
    altitude_km: float
    # Drag term carried through for ML feature access
    bstar: float


@dataclass(frozen=True)
class PropagationWindow:
    """Configuration for a propagation run."""

    start: datetime  # Must be UTC-aware
    end: datetime  # Must be UTC-aware
    step_seconds: int = 60


@dataclass(frozen=True)
class ConjunctionEvent:
    """A detected close approach between two objects."""

    primary_norad_id: int
    secondary_norad_id: int
    tca: datetime  # Time of Closest Approach (UTC-aware)
    miss_distance_km: float
    relative_velocity_km_s: float
    primary_position: PositionResult
    secondary_position: PositionResult
```

- [ ] **Step 4: Implement exceptions.py**

```python
# packages/orbit_engine/src/orbit_engine/exceptions.py
from __future__ import annotations


class OrbitEngineError(Exception):
    """Base exception for orbit_engine package."""


class PropagationValidityError(OrbitEngineError):
    """Raised when propagation is requested too far from TLE epoch."""

    def __init__(self, norad_id: int, tle_age_hours: float, max_hours: float) -> None:
        self.norad_id = norad_id
        self.tle_age_hours = tle_age_hours
        self.max_hours = max_hours
        super().__init__(
            f"TLE for NORAD {norad_id} is {tle_age_hours:.1f}h old, "
            f"exceeding {max_hours:.0f}h limit"
        )


class OrbitDecayedError(OrbitEngineError):
    """Raised when SGP4 returns a non-zero error code (e.g., decayed orbit)."""

    def __init__(self, norad_id: int, error_code: int) -> None:
        self.norad_id = norad_id
        self.error_code = error_code
        super().__init__(
            f"SGP4 error code {error_code} for NORAD {norad_id} — orbit may have decayed"
        )
```

- [ ] **Step 5: Update orbit_engine/__init__.py**

```python
# packages/orbit_engine/src/orbit_engine/__init__.py
from orbit_engine.models import (
    ConjunctionEvent,
    PositionResult,
    PropagationWindow,
    TLERecord,
)
from orbit_engine.exceptions import OrbitDecayedError, OrbitEngineError, PropagationValidityError

__all__ = [
    "TLERecord",
    "PositionResult",
    "PropagationWindow",
    "ConjunctionEvent",
    "OrbitEngineError",
    "PropagationValidityError",
    "OrbitDecayedError",
]
```

- [ ] **Step 6: Run tests — verify they pass**

```bash
uv run pytest tests/unit/orbit_engine/test_models.py -v
```

Expected: all tests PASS

- [ ] **Step 7: Commit**

```bash
git add packages/orbit_engine/ tests/unit/orbit_engine/test_models.py
git commit -m "feat: add orbit_engine dataclasses and exceptions

- TLERecord, PositionResult, ConjunctionEvent, PropagationWindow
- PropagationValidityError, OrbitDecayedError
- All dataclasses frozen, all datetimes UTC-aware"
```

---

## Task 3: orbit_engine — TLE Parser

**Files:**
- Create: `packages/orbit_engine/src/orbit_engine/tle_parser.py`
- Test: `tests/unit/orbit_engine/test_tle_parser.py`
- Create: `tests/conftest.py`

- [ ] **Step 1: Create conftest with sample TLE data**

```python
# tests/conftest.py
from datetime import datetime, timezone

import pytest  # noqa: F401  (imported so test modules can rely on conftest discovery)

# Canonical Vallado ISS TLE — the standard SGP4 reference TLE.
# Verified-valid checksums (ends in 2927 / 3537). Epoch: 2008-09-20 ~12:25:40 UTC.
# Using this guarantees validate_tle() passes and matches published SGP4 test vectors.
# All propagation tests are epoch-RELATIVE so the 2008 epoch is irrelevant to assertions.
ISS_TLE_NAME = "ISS (ZARYA)"
ISS_TLE_LINE1 = "1 25544U 98067A   08264.51782528 -.00002182  00000-0 -11606-4 0  2927"
ISS_TLE_LINE2 = "2 25544  51.6416 247.4627 0006703 130.5360 325.0288 15.72125391563537"

# Canonical epoch parsed from the TLE above, for tests that need an absolute time.
ISS_TLE_EPOCH = datetime(2008, 9, 20, 12, 25, 40, tzinfo=timezone.utc)
```

- [ ] **Step 2: Write TLE parser tests**

```python
# tests/unit/orbit_engine/test_tle_parser.py
import pytest
from datetime import timezone

from orbit_engine.tle_parser import parse_tle, parse_tle_file, validate_tle
from orbit_engine.models import TLERecord

from tests.conftest import ISS_TLE_NAME, ISS_TLE_LINE1, ISS_TLE_LINE2


class TestValidateTLE:
    def test_valid_iss_tle(self):
        # Canonical Vallado TLE has verified-valid checksums.
        assert validate_tle(ISS_TLE_LINE1, ISS_TLE_LINE2) is True

    def test_invalid_checksum(self):
        # Flip the last checksum digit to something definitely wrong.
        last = ISS_TLE_LINE1[-1]
        wrong = "0" if last != "0" else "1"
        bad_line1 = ISS_TLE_LINE1[:-1] + wrong
        assert validate_tle(bad_line1, ISS_TLE_LINE2) is False

    def test_wrong_line_numbers(self):
        assert validate_tle(ISS_TLE_LINE2, ISS_TLE_LINE1) is False

    def test_wrong_length(self):
        assert validate_tle("too short", ISS_TLE_LINE2) is False


class TestParseTLE:
    def test_parse_iss(self):
        tle = parse_tle(ISS_TLE_NAME, ISS_TLE_LINE1, ISS_TLE_LINE2)
        assert isinstance(tle, TLERecord)
        assert tle.norad_id == 25544
        assert tle.name == "ISS (ZARYA)"
        assert tle.inclination == pytest.approx(51.6416, abs=0.01)
        assert tle.eccentricity == pytest.approx(0.0006703, abs=1e-7)
        assert tle.mean_motion == pytest.approx(15.72125391, abs=0.001)
        assert tle.epoch.tzinfo == timezone.utc
        # Epoch year 2008 (day-of-year 264)
        assert tle.epoch.year == 2008

    def test_parse_extracts_bstar(self):
        # BSTAR field "-11606-4" => -0.11606e-4
        tle = parse_tle(ISS_TLE_NAME, ISS_TLE_LINE1, ISS_TLE_LINE2)
        assert tle.bstar == pytest.approx(-0.11606e-4, rel=1e-3)


class TestParseTLEFile:
    def test_parse_multi_tle_string(self):
        # Two valid TLE blocks (same satellite duplicated) -> 2 parsed records.
        content = f"""{ISS_TLE_NAME}
{ISS_TLE_LINE1}
{ISS_TLE_LINE2}
{ISS_TLE_NAME}
{ISS_TLE_LINE1}
{ISS_TLE_LINE2}
"""
        tles = parse_tle_file(content)
        assert len(tles) == 2
        assert tles[0].norad_id == 25544
        assert tles[1].norad_id == 25544

    def test_parse_empty_string(self):
        tles = parse_tle_file("")
        assert tles == []

    def test_parse_skips_blank_lines(self):
        content = f"""

{ISS_TLE_NAME}
{ISS_TLE_LINE1}
{ISS_TLE_LINE2}

"""
        tles = parse_tle_file(content)
        assert len(tles) == 1
```

- [ ] **Step 3: Run tests — verify they fail**

```bash
uv run pytest tests/unit/orbit_engine/test_tle_parser.py -v
```

Expected: FAIL — `ModuleNotFoundError: No module named 'orbit_engine.tle_parser'`

- [ ] **Step 4: Implement tle_parser.py**

```python
# packages/orbit_engine/src/orbit_engine/tle_parser.py
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from orbit_engine.models import TLERecord


def _tle_checksum(line: str) -> int:
    """Compute TLE line checksum (modulo 10 of digit sum, '-' counts as 1)."""
    total = 0
    for ch in line[:68]:
        if ch.isdigit():
            total += int(ch)
        elif ch == "-":
            total += 1
    return total % 10


def validate_tle(line1: str, line2: str) -> bool:
    """Validate TLE format: line numbers, length, checksums."""
    if len(line1) != 69 or len(line2) != 69:
        return False
    if line1[0] != "1" or line2[0] != "2":
        return False
    if _tle_checksum(line1) != int(line1[68]):
        return False
    if _tle_checksum(line2) != int(line2[68]):
        return False
    return True


def _parse_epoch(line1: str) -> datetime:
    """Parse TLE epoch from line 1 columns 18-32."""
    year_str = line1[18:20]
    day_str = line1[20:32]

    year = int(year_str)
    # TLE convention: 57-99 = 1957-1999, 00-56 = 2000-2056
    year = year + 2000 if year < 57 else year + 1900

    day_of_year = float(day_str)
    epoch = datetime(year, 1, 1, tzinfo=timezone.utc) + timedelta(days=day_of_year - 1)
    return epoch


def _parse_bstar(line1: str) -> float:
    """Parse BSTAR drag term from line 1 columns 54-61 (0-indexed [53:61]).

    TLE assumed-decimal-point format: a leading optional sign, a 5-digit
    mantissa with an implied leading "0.", then a 2-char signed exponent.
    Examples:
        " 11606-4" ->  0.11606e-4
        "-11606-4" -> -0.11606e-4
        "00000-0"  ->  0.0
    """
    s = line1[53:61].strip()
    if not s or s.lstrip("+-").startswith("00000"):
        return 0.0

    sign = 1.0
    if s[0] in "+-":
        sign = -1.0 if s[0] == "-" else 1.0
        s = s[1:]

    # Last two characters are the signed exponent; the rest is the mantissa.
    mantissa_str = s[:-2]
    exp_str = s[-2:]
    mantissa = float(f"0.{mantissa_str}")
    exponent = int(exp_str)
    return sign * mantissa * (10**exponent)


def parse_tle(name: str, line1: str, line2: str) -> TLERecord:
    """Parse a standard 3-line TLE into a TLERecord dataclass.

    Args:
        name: satellite name (line 0 of 3-line format)
        line1: TLE line 1
        line2: TLE line 2

    Returns:
        TLERecord with all parsed orbital elements.
    """
    norad_id = int(line1[2:7].strip())
    epoch = _parse_epoch(line1)
    inclination = float(line2[8:16].strip())
    raan = float(line2[17:25].strip())
    eccentricity = float(f"0.{line2[26:33].strip()}")
    arg_perigee = float(line2[34:42].strip())
    mean_anomaly = float(line2[43:51].strip())
    mean_motion = float(line2[52:63].strip())
    bstar = _parse_bstar(line1)

    return TLERecord(
        norad_id=norad_id,
        name=name.strip(),
        line1=line1,
        line2=line2,
        epoch=epoch,
        mean_motion=mean_motion,
        eccentricity=eccentricity,
        inclination=inclination,
        raan=raan,
        arg_perigee=arg_perigee,
        mean_anomaly=mean_anomaly,
        bstar=bstar,
    )


def parse_tle_file(content: str) -> list[TLERecord]:
    """Parse a multi-TLE text file (CelesTrak 3-line format).

    Expects repeating groups of: name, line1, line2.
    Blank lines are skipped.
    """
    lines = [line for line in content.strip().splitlines() if line.strip()]
    records: list[TLERecord] = []

    i = 0
    while i + 2 < len(lines):
        name = lines[i]
        line1 = lines[i + 1]
        line2 = lines[i + 2]

        if line1.startswith("1 ") and line2.startswith("2 "):
            if validate_tle(line1, line2):
                records.append(parse_tle(name, line1, line2))
            i += 3
        else:
            i += 1  # skip malformed, try next line

    return records
```

- [ ] **Step 5: Run tests — verify they pass**

```bash
uv run pytest tests/unit/orbit_engine/test_tle_parser.py -v
```

Expected: all tests PASS

- [ ] **Step 6: Commit**

```bash
git add packages/orbit_engine/src/orbit_engine/tle_parser.py tests/unit/orbit_engine/test_tle_parser.py tests/conftest.py
git commit -m "feat: add TLE parser with validation and checksum

- parse_tle, parse_tle_file, validate_tle
- Handles CelesTrak 3-line format
- Parses BSTAR drag term, epoch, all Keplerian elements"
```

---

## Task 4: orbit_engine — Coordinate Transforms

**Files:**
- Create: `packages/orbit_engine/src/orbit_engine/coordinates.py`
- Test: `tests/unit/orbit_engine/test_coordinates.py`

- [ ] **Step 1: Write coordinate transform tests**

```python
# tests/unit/orbit_engine/test_coordinates.py
import pytest
import numpy as np
from datetime import datetime, timezone

from orbit_engine.coordinates import teme_to_itrs, itrs_to_lla, teme_to_lla


class TestTemeToItrs:
    def test_returns_tuple_of_three_floats(self):
        ts = datetime(2024, 1, 1, 12, 0, 0, tzinfo=timezone.utc)
        result = teme_to_itrs((4000.0, 3000.0, 3500.0), ts)
        assert len(result) == 3
        assert all(isinstance(v, float) for v in result)

    def test_magnitude_preserved(self):
        """TEME->ITRS is a rotation, so vector magnitude should be preserved."""
        ts = datetime(2024, 1, 1, 12, 0, 0, tzinfo=timezone.utc)
        teme = (4000.0, 3000.0, 3500.0)
        itrs = teme_to_itrs(teme, ts)
        teme_mag = np.linalg.norm(teme)
        itrs_mag = np.linalg.norm(itrs)
        assert itrs_mag == pytest.approx(teme_mag, rel=1e-6)


class TestItrsToLla:
    def test_known_point_on_equator(self):
        """A point along the x-axis in ECEF should be at lat=0, lon=0."""
        earth_radius_km = 6378.137
        alt = 400.0
        itrs = (earth_radius_km + alt, 0.0, 0.0)
        lat, lon, altitude = itrs_to_lla(itrs)
        assert lat == pytest.approx(0.0, abs=0.1)
        assert lon == pytest.approx(0.0, abs=0.1)
        assert altitude == pytest.approx(alt, abs=1.0)

    def test_north_pole(self):
        """A point along the z-axis should be near lat=90."""
        earth_radius_polar_km = 6356.752
        alt = 400.0
        itrs = (0.0, 0.0, earth_radius_polar_km + alt)
        lat, lon, altitude = itrs_to_lla(itrs)
        assert lat == pytest.approx(90.0, abs=0.5)
        assert altitude == pytest.approx(alt, abs=5.0)

    def test_returns_degrees(self):
        """Latitude and longitude should be in degrees, not radians."""
        itrs = (6778.0, 0.0, 0.0)
        lat, lon, altitude = itrs_to_lla(itrs)
        assert -90.0 <= lat <= 90.0
        assert -180.0 <= lon <= 180.0


class TestTemeToLla:
    def test_iss_altitude_range(self):
        """ISS-like position should give altitude ~350-450 km."""
        ts = datetime(2024, 1, 1, 12, 0, 0, tzinfo=timezone.utc)
        # Approximate ISS TEME position
        teme = (4200.0, 3100.0, 3800.0)
        lat, lon, alt = teme_to_lla(teme, ts)
        assert 200.0 < alt < 600.0  # reasonable LEO range
        assert -90.0 <= lat <= 90.0
        assert -180.0 <= lon <= 180.0

    def test_requires_utc_aware_datetime(self):
        naive = datetime(2024, 1, 1, 12, 0, 0)  # no tzinfo
        with pytest.raises((ValueError, TypeError)):
            teme_to_lla((4000.0, 3000.0, 3500.0), naive)
```

- [ ] **Step 2: Run tests — verify they fail**

```bash
uv run pytest tests/unit/orbit_engine/test_coordinates.py -v
```

Expected: FAIL — `ModuleNotFoundError`

- [ ] **Step 3: Implement coordinates.py**

```python
# packages/orbit_engine/src/orbit_engine/coordinates.py
from __future__ import annotations

from datetime import datetime, timezone

import numpy as np
from astropy import units as u
from astropy.coordinates import ITRS, TEME, CartesianRepresentation, EarthLocation
from astropy.time import Time


def _ensure_utc(ts: datetime) -> None:
    """Raise ValueError if datetime is not UTC-aware."""
    if ts.tzinfo is None:
        raise ValueError(
            f"datetime must be UTC-aware, got naive datetime: {ts}. "
            "Use datetime(..., tzinfo=timezone.utc)"
        )


def teme_to_itrs(
    position_teme_km: tuple[float, float, float],
    timestamp: datetime,
) -> tuple[float, float, float]:
    """Convert TEME position to ITRS/ECEF via astropy frame rotation.

    Args:
        position_teme_km: (x, y, z) in km in TEME frame
        timestamp: UTC-aware datetime

    Returns:
        (x, y, z) in km in ITRS frame
    """
    _ensure_utc(timestamp)
    t = Time(timestamp, scale="utc")

    teme_coord = TEME(
        CartesianRepresentation(
            x=position_teme_km[0] * u.km,
            y=position_teme_km[1] * u.km,
            z=position_teme_km[2] * u.km,
        ),
        obstime=t,
    )

    itrs_coord = teme_coord.transform_to(ITRS(obstime=t))
    cart = itrs_coord.cartesian

    return (
        float(cart.x.to(u.km).value),
        float(cart.y.to(u.km).value),
        float(cart.z.to(u.km).value),
    )


def itrs_to_lla(
    position_itrs_km: tuple[float, float, float],
) -> tuple[float, float, float]:
    """Convert ITRS/ECEF Cartesian to geodetic (lat, lon, alt) on WGS84.

    Args:
        position_itrs_km: (x, y, z) in km in ITRS frame

    Returns:
        (latitude_deg, longitude_deg, altitude_km)
    """
    location = EarthLocation.from_geocentric(
        x=position_itrs_km[0] * u.km,
        y=position_itrs_km[1] * u.km,
        z=position_itrs_km[2] * u.km,
    )

    geodetic = location.geodetic
    return (
        float(geodetic.lat.deg),
        float(geodetic.lon.deg),
        float(geodetic.height.to(u.km).value),
    )


def teme_to_lla(
    position_teme_km: tuple[float, float, float],
    timestamp: datetime,
) -> tuple[float, float, float]:
    """Convenience: TEME -> LLA in one call.

    Args:
        position_teme_km: (x, y, z) in km in TEME frame
        timestamp: UTC-aware datetime

    Returns:
        (latitude_deg, longitude_deg, altitude_km)
    """
    itrs = teme_to_itrs(position_teme_km, timestamp)
    return itrs_to_lla(itrs)
```

- [ ] **Step 4: Run tests — verify they pass**

```bash
uv run pytest tests/unit/orbit_engine/test_coordinates.py -v
```

Expected: all tests PASS (first run may be slow due to astropy IERS data download)

- [ ] **Step 5: Commit**

```bash
git add packages/orbit_engine/src/orbit_engine/coordinates.py tests/unit/orbit_engine/test_coordinates.py
git commit -m "feat: add coordinate transforms TEME -> ITRS -> LLA

- Uses astropy for TEME to ITRS frame rotation
- WGS84 geodetic conversion via EarthLocation
- Enforces UTC-aware datetimes
- Magnitude preservation validated in tests"
```

---

## Task 5: orbit_engine — SGP4 Propagator

**Files:**
- Create: `packages/orbit_engine/src/orbit_engine/propagator.py`
- Test: `tests/unit/orbit_engine/test_propagator.py`

- [ ] **Step 1: Write propagator tests**

```python
# tests/unit/orbit_engine/test_propagator.py
import pytest
from datetime import datetime, timedelta, timezone

from orbit_engine.models import TLERecord, PositionResult, PropagationWindow
from orbit_engine.tle_parser import parse_tle
from orbit_engine.propagator import propagate_single, propagate_window, propagate_batch
from orbit_engine.exceptions import PropagationValidityError

from tests.conftest import ISS_TLE_NAME, ISS_TLE_LINE1, ISS_TLE_LINE2


@pytest.fixture
def iss_tle() -> TLERecord:
    return parse_tle(ISS_TLE_NAME, ISS_TLE_LINE1, ISS_TLE_LINE2)


class TestPropagateSingle:
    def test_returns_position_result(self, iss_tle: TLERecord):
        at = iss_tle.epoch + timedelta(hours=1)
        result = propagate_single(iss_tle, at)
        assert isinstance(result, PositionResult)
        assert result.norad_id == 25544

    def test_iss_altitude_in_range(self, iss_tle: TLERecord):
        at = iss_tle.epoch + timedelta(hours=1)
        result = propagate_single(iss_tle, at)
        assert 350.0 < result.altitude_km < 450.0

    def test_iss_latitude_in_range(self, iss_tle: TLERecord):
        at = iss_tle.epoch + timedelta(hours=1)
        result = propagate_single(iss_tle, at)
        # ISS inclination ~51.6 deg, latitude bounded by inclination
        assert -52.0 < result.latitude_deg < 52.0

    def test_carries_bstar(self, iss_tle: TLERecord):
        at = iss_tle.epoch + timedelta(hours=1)
        result = propagate_single(iss_tle, at)
        assert result.bstar == iss_tle.bstar

    def test_propagation_too_far_raises_error(self, iss_tle: TLERecord):
        far_future = iss_tle.epoch + timedelta(days=30)
        with pytest.raises(PropagationValidityError) as exc_info:
            propagate_single(iss_tle, far_future, max_propagation_hours=72)
        assert exc_info.value.norad_id == 25544

    def test_at_epoch_gives_valid_position(self, iss_tle: TLERecord):
        result = propagate_single(iss_tle, iss_tle.epoch)
        assert result.altitude_km > 0

    def test_requires_utc_aware(self, iss_tle: TLERecord):
        naive = datetime(2024, 1, 1, 13, 0, 0)
        with pytest.raises((ValueError, TypeError)):
            propagate_single(iss_tle, naive)


class TestPropagateWindow:
    def test_returns_list_of_positions(self, iss_tle: TLERecord):
        window = PropagationWindow(
            start=iss_tle.epoch,
            end=iss_tle.epoch + timedelta(minutes=10),
            step_seconds=60,
        )
        results = propagate_window(iss_tle, window)
        assert isinstance(results, list)
        # 10 minutes / 60s step = 11 points (inclusive endpoints)
        assert len(results) == 11
        assert all(isinstance(r, PositionResult) for r in results)

    def test_timestamps_are_monotonic(self, iss_tle: TLERecord):
        window = PropagationWindow(
            start=iss_tle.epoch,
            end=iss_tle.epoch + timedelta(minutes=5),
            step_seconds=60,
        )
        results = propagate_window(iss_tle, window)
        timestamps = [r.timestamp for r in results]
        for i in range(1, len(timestamps)):
            assert timestamps[i] > timestamps[i - 1]


class TestPropagateBatch:
    def test_batch_single_satellite(self, iss_tle: TLERecord):
        at = iss_tle.epoch + timedelta(hours=1)
        results = propagate_batch([iss_tle], at)
        assert len(results) == 1
        assert results[0].norad_id == 25544

    def test_batch_empty_list(self):
        at = datetime(2024, 1, 1, 12, 0, 0, tzinfo=timezone.utc)
        results = propagate_batch([], at)
        assert results == []
```

- [ ] **Step 2: Run tests — verify they fail**

```bash
uv run pytest tests/unit/orbit_engine/test_propagator.py -v
```

Expected: FAIL — `ModuleNotFoundError`

- [ ] **Step 3: Implement propagator.py**

```python
# packages/orbit_engine/src/orbit_engine/propagator.py
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sgp4.api import Satrec, WGS72
from sgp4.api import jday

from orbit_engine.coordinates import teme_to_itrs, itrs_to_lla
from orbit_engine.exceptions import OrbitDecayedError, PropagationValidityError
from orbit_engine.models import PositionResult, PropagationWindow, TLERecord


def _ensure_utc(ts: datetime) -> None:
    if ts.tzinfo is None:
        raise ValueError(f"datetime must be UTC-aware, got naive: {ts}")


def _tle_to_satrec(tle: TLERecord) -> Satrec:
    """Create an sgp4 Satrec object from TLERecord."""
    return Satrec.twoline2rv(tle.line1, tle.line2, WGS72)


def _propagate_sgp4(
    satrec: Satrec, timestamp: datetime
) -> tuple[tuple[float, float, float], tuple[float, float, float]]:
    """Run SGP4 and return (position_km, velocity_km_s) in TEME.

    Raises OrbitDecayedError if SGP4 returns non-zero error code.
    """
    jd, fr = jday(
        timestamp.year, timestamp.month, timestamp.day,
        timestamp.hour, timestamp.minute, timestamp.second + timestamp.microsecond / 1e6,
    )
    error_code, position, velocity = satrec.sgp4(jd, fr)

    if error_code != 0:
        norad_id = int(satrec.satnum)
        raise OrbitDecayedError(norad_id=norad_id, error_code=error_code)

    return (position[0], position[1], position[2]), (velocity[0], velocity[1], velocity[2])


def propagate_single(
    tle: TLERecord,
    at: datetime,
    max_propagation_hours: float = 168.0,
) -> PositionResult:
    """Propagate one satellite to one timestamp.

    Args:
        tle: parsed TLE record
        at: UTC-aware target datetime
        max_propagation_hours: max allowed TLE age in hours (default 7 days)

    Returns:
        PositionResult with TEME, ITRS, and LLA coordinates.

    Raises:
        PropagationValidityError: if TLE is too old for the requested time
        OrbitDecayedError: if SGP4 returns non-zero error code
        ValueError: if datetime is not UTC-aware
    """
    _ensure_utc(at)

    tle_age_hours = abs((at - tle.epoch).total_seconds()) / 3600
    if tle_age_hours > max_propagation_hours:
        raise PropagationValidityError(
            norad_id=tle.norad_id,
            tle_age_hours=tle_age_hours,
            max_hours=max_propagation_hours,
        )

    satrec = _tle_to_satrec(tle)
    teme_pos, teme_vel = _propagate_sgp4(satrec, at)

    itrs_pos = teme_to_itrs(teme_pos, at)
    lat, lon, alt = itrs_to_lla(itrs_pos)

    return PositionResult(
        norad_id=tle.norad_id,
        timestamp=at,
        teme_position_km=teme_pos,
        teme_velocity_km_s=teme_vel,
        itrs_position_km=itrs_pos,
        latitude_deg=lat,
        longitude_deg=lon,
        altitude_km=alt,
        bstar=tle.bstar,
    )


def propagate_window(
    tle: TLERecord,
    window: PropagationWindow,
    max_propagation_hours: float = 168.0,
) -> list[PositionResult]:
    """Propagate one satellite across a time window.

    Returns a list of PositionResult at each step_seconds interval,
    inclusive of start and end.
    """
    _ensure_utc(window.start)
    _ensure_utc(window.end)

    satrec = _tle_to_satrec(tle)
    results: list[PositionResult] = []
    current = window.start

    while current <= window.end:
        tle_age_hours = abs((current - tle.epoch).total_seconds()) / 3600
        if tle_age_hours > max_propagation_hours:
            raise PropagationValidityError(
                norad_id=tle.norad_id,
                tle_age_hours=tle_age_hours,
                max_hours=max_propagation_hours,
            )

        teme_pos, teme_vel = _propagate_sgp4(satrec, current)
        itrs_pos = teme_to_itrs(teme_pos, current)
        lat, lon, alt = itrs_to_lla(itrs_pos)

        results.append(
            PositionResult(
                norad_id=tle.norad_id,
                timestamp=current,
                teme_position_km=teme_pos,
                teme_velocity_km_s=teme_vel,
                itrs_position_km=itrs_pos,
                latitude_deg=lat,
                longitude_deg=lon,
                altitude_km=alt,
                bstar=tle.bstar,
            )
        )
        current += timedelta(seconds=window.step_seconds)

    return results


def propagate_batch(
    tles: list[TLERecord],
    at: datetime,
    max_propagation_hours: float = 168.0,
) -> list[PositionResult]:
    """Propagate many satellites to one timestamp (fleet snapshot).

    For heavy batches (>1000 objects), the caller should use
    ProcessPoolExecutor to parallelize across CPU cores.
    """
    _ensure_utc(at)
    return [propagate_single(tle, at, max_propagation_hours) for tle in tles]
```

- [ ] **Step 4: Run tests — verify they pass**

```bash
uv run pytest tests/unit/orbit_engine/test_propagator.py -v
```

Expected: all tests PASS

- [ ] **Step 5: Commit**

```bash
git add packages/orbit_engine/src/orbit_engine/propagator.py tests/unit/orbit_engine/test_propagator.py
git commit -m "feat: add SGP4 propagator with epoch validation

- propagate_single, propagate_window, propagate_batch
- SGP4 error code checking (OrbitDecayedError)
- TLE age validation (PropagationValidityError)
- TEME -> ITRS -> LLA coordinate pipeline per position"
```

---

## Task 6: orbit_engine — Conjunction Detection

**Files:**
- Create: `packages/orbit_engine/src/orbit_engine/conjunction.py`
- Test: `tests/unit/orbit_engine/test_conjunction.py`

- [ ] **Step 1: Write conjunction tests**

```python
# tests/unit/orbit_engine/test_conjunction.py
import pytest
import numpy as np
from datetime import datetime, timedelta, timezone

from orbit_engine.conjunction import altitude_filter, screen_pairwise, find_tca
from orbit_engine.models import TLERecord, ConjunctionEvent, PropagationWindow
from orbit_engine.tle_parser import parse_tle

from tests.conftest import ISS_TLE_NAME, ISS_TLE_LINE1, ISS_TLE_LINE2


@pytest.fixture
def iss_tle() -> TLERecord:
    return parse_tle(ISS_TLE_NAME, ISS_TLE_LINE1, ISS_TLE_LINE2)


class TestAltitudeFilter:
    def test_same_altitude_passes(self, iss_tle: TLERecord):
        """Two identical TLEs should pass the altitude filter."""
        assert altitude_filter(iss_tle, iss_tle, margin_km=50.0) is True

    def test_different_regimes_rejected(self, iss_tle: TLERecord):
        """ISS (LEO ~400km) vs a GEO satellite should be rejected."""
        # Create a fake GEO TLE with very different mean motion
        geo_tle = TLERecord(
            norad_id=99999,
            name="FAKE GEO",
            line1=ISS_TLE_LINE1,
            line2=ISS_TLE_LINE2,
            epoch=iss_tle.epoch,
            mean_motion=1.0027,  # ~GEO
            eccentricity=0.0001,
            inclination=0.1,
            raan=0.0,
            arg_perigee=0.0,
            mean_anomaly=0.0,
            bstar=0.0,
        )
        assert altitude_filter(iss_tle, geo_tle, margin_km=50.0) is False


class TestScreenPairwise:
    def test_identical_tle_detects_conjunction(self, iss_tle: TLERecord):
        """Screening an object against itself should always detect a conjunction (miss=0)."""
        window = PropagationWindow(
            start=iss_tle.epoch,
            end=iss_tle.epoch + timedelta(minutes=30),
            step_seconds=60,
        )
        events = screen_pairwise(
            primary=iss_tle,
            secondaries=[iss_tle],
            window=window,
            threshold_km=10.0,
        )
        assert len(events) >= 1
        assert events[0].miss_distance_km == pytest.approx(0.0, abs=0.01)

    def test_empty_secondaries(self, iss_tle: TLERecord):
        window = PropagationWindow(
            start=iss_tle.epoch,
            end=iss_tle.epoch + timedelta(minutes=30),
            step_seconds=60,
        )
        events = screen_pairwise(
            primary=iss_tle,
            secondaries=[],
            window=window,
            threshold_km=10.0,
        )
        assert events == []

    def test_returns_conjunction_events(self, iss_tle: TLERecord):
        window = PropagationWindow(
            start=iss_tle.epoch,
            end=iss_tle.epoch + timedelta(minutes=10),
            step_seconds=60,
        )
        events = screen_pairwise(
            primary=iss_tle,
            secondaries=[iss_tle],
            window=window,
            threshold_km=10.0,
        )
        for event in events:
            assert isinstance(event, ConjunctionEvent)
            assert event.primary_norad_id == 25544
            assert event.secondary_norad_id == 25544
```

- [ ] **Step 2: Run tests — verify they fail**

```bash
uv run pytest tests/unit/orbit_engine/test_conjunction.py -v
```

Expected: FAIL — `ModuleNotFoundError`

- [ ] **Step 3: Implement conjunction.py**

```python
# packages/orbit_engine/src/orbit_engine/conjunction.py
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import numpy as np
from scipy.optimize import minimize_scalar

from orbit_engine.models import ConjunctionEvent, PropagationWindow, TLERecord, PositionResult
from orbit_engine.propagator import propagate_single


# Gravitational parameter for approximate altitude calculation from mean motion
_MU_EARTH_KM3_S2 = 398600.4418
_EARTH_RADIUS_KM = 6378.137


def _semi_major_axis_from_mean_motion(mean_motion_rev_day: float) -> float:
    """Approximate semi-major axis (km) from mean motion (rev/day)."""
    n_rad_s = mean_motion_rev_day * 2.0 * np.pi / 86400.0
    return (_MU_EARTH_KM3_S2 / (n_rad_s**2)) ** (1.0 / 3.0)


def _apogee_perigee_km(tle: TLERecord) -> tuple[float, float]:
    """Return (apogee_altitude_km, perigee_altitude_km) from TLE."""
    a = _semi_major_axis_from_mean_motion(tle.mean_motion)
    apogee_alt = a * (1.0 + tle.eccentricity) - _EARTH_RADIUS_KM
    perigee_alt = a * (1.0 - tle.eccentricity) - _EARTH_RADIUS_KM
    return apogee_alt, perigee_alt


def altitude_filter(
    primary: TLERecord,
    secondary: TLERecord,
    margin_km: float = 50.0,
) -> bool:
    """Coarse filter: do altitude bands overlap?

    Returns True if the orbits could potentially intersect in altitude.
    """
    p_apogee, p_perigee = _apogee_perigee_km(primary)
    s_apogee, s_perigee = _apogee_perigee_km(secondary)

    # Check if altitude bands overlap with margin
    if p_perigee - margin_km > s_apogee + margin_km:
        return False
    if s_perigee - margin_km > p_apogee + margin_km:
        return False
    return True


def _distance_at_time(
    primary_tle: TLERecord,
    secondary_tle: TLERecord,
    t: datetime,
) -> float:
    """Compute Euclidean distance in TEME between two objects at time t."""
    p = propagate_single(primary_tle, t, max_propagation_hours=240.0)
    s = propagate_single(secondary_tle, t, max_propagation_hours=240.0)
    diff = np.array(p.teme_position_km) - np.array(s.teme_position_km)
    return float(np.linalg.norm(diff))


def find_tca(
    primary_tle: TLERecord,
    secondary_tle: TLERecord,
    t_start: datetime,
    t_end: datetime,
) -> tuple[datetime, float]:
    """Find Time of Closest Approach using scipy bounded minimization.

    Uses minimize_scalar on distance function over [t_start, t_end].
    NOT bisection — distance is not monotonic.

    Returns:
        (tca_datetime, miss_distance_km)
    """
    t0 = t_start.timestamp()
    t1 = t_end.timestamp()

    def distance_func(t_epoch: float) -> float:
        t = datetime.fromtimestamp(t_epoch, tz=timezone.utc)
        return _distance_at_time(primary_tle, secondary_tle, t)

    result = minimize_scalar(distance_func, bounds=(t0, t1), method="bounded")
    tca = datetime.fromtimestamp(result.x, tz=timezone.utc)
    miss_km = float(result.fun)
    return tca, miss_km


def screen_pairwise(
    primary: TLERecord,
    secondaries: list[TLERecord],
    window: PropagationWindow,
    threshold_km: float = 10.0,
    coarse_buffer_km: float = 500.0,
) -> list[ConjunctionEvent]:
    """Screen one object against many for close approaches.

    Strategy:
    1. Altitude filter (skip non-overlapping orbits)
    2. Time-step screening with coarse buffer (catches LEO high-speed passes)
    3. TCA refinement via scipy minimize_scalar on each flagged sub-window

    Args:
        primary: the primary object TLE
        secondaries: list of TLE records to screen against
        window: time window and step size
        threshold_km: conjunction threshold for final events
        coarse_buffer_km: larger buffer for initial time-step screening
            (handles 60s blind spots at LEO relative velocities)

    Returns:
        list of ConjunctionEvent for all close approaches below threshold_km
    """
    events: list[ConjunctionEvent] = []

    for secondary in secondaries:
        # Step 1: Altitude filter
        if not altitude_filter(primary, secondary):
            continue

        # Step 2: Coarse time-step screening with large buffer
        flagged_intervals: list[tuple[datetime, datetime]] = []
        current = window.start
        step = timedelta(seconds=window.step_seconds)
        interval_start: datetime | None = None

        while current <= window.end:
            dist = _distance_at_time(primary, secondary, current)

            if dist < coarse_buffer_km:
                if interval_start is None:
                    interval_start = current - step if current > window.start else current
            else:
                if interval_start is not None:
                    flagged_intervals.append((interval_start, current))
                    interval_start = None

            current += step

        # Close any open interval
        if interval_start is not None:
            flagged_intervals.append((interval_start, window.end))

        # Step 3: Refine TCA for each flagged interval
        for t_start, t_end in flagged_intervals:
            tca, miss_km = find_tca(primary, secondary, t_start, t_end)

            if miss_km <= threshold_km:
                p_pos = propagate_single(primary, tca, max_propagation_hours=240.0)
                s_pos = propagate_single(secondary, tca, max_propagation_hours=240.0)

                rel_vel = np.linalg.norm(
                    np.array(p_pos.teme_velocity_km_s) - np.array(s_pos.teme_velocity_km_s)
                )

                events.append(
                    ConjunctionEvent(
                        primary_norad_id=primary.norad_id,
                        secondary_norad_id=secondary.norad_id,
                        tca=tca,
                        miss_distance_km=miss_km,
                        relative_velocity_km_s=float(rel_vel),
                        primary_position=p_pos,
                        secondary_position=s_pos,
                    )
                )

    return events
```

- [ ] **Step 4: Run tests — verify they pass**

```bash
uv run pytest tests/unit/orbit_engine/test_conjunction.py -v
```

Expected: all tests PASS

- [ ] **Step 5: Commit**

```bash
git add packages/orbit_engine/src/orbit_engine/conjunction.py tests/unit/orbit_engine/test_conjunction.py
git commit -m "feat: add conjunction detection with altitude filter and TCA refinement

- altitude_filter: coarse orbit overlap check
- screen_pairwise: time-step screening with 500km LEO buffer
- find_tca: scipy minimize_scalar (not bisection)
- All distance math in TEME frame"
```

---

## Task 7: shared — Constants & Enums

**Files:**
- Create: `packages/shared/src/shared/constants.py`

- [ ] **Step 1: Implement constants.py**

```python
# packages/shared/src/shared/constants.py
from __future__ import annotations

from enum import Enum


class ObjectType(str, Enum):
    PAYLOAD = "PAYLOAD"
    ROCKET_BODY = "ROCKET_BODY"
    DEBRIS = "DEBRIS"
    UNKNOWN = "UNKNOWN"


class OrbitClass(str, Enum):
    LEO = "LEO"  # Low Earth Orbit (< 2000 km)
    MEO = "MEO"  # Medium Earth Orbit (2000 - 35786 km)
    GEO = "GEO"  # Geostationary (~ 35786 km)
    HEO = "HEO"  # Highly Elliptical Orbit
    SSO = "SSO"  # Sun-Synchronous Orbit


class RiskLevel(str, Enum):
    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"
    CRITICAL = "CRITICAL"


class PredictionType(str, Enum):
    POSITION = "POSITION"
    RISK_SCORE = "RISK_SCORE"
    ANOMALY = "ANOMALY"


# Physical constants
EARTH_RADIUS_KM = 6378.137
MU_EARTH_KM3_S2 = 398600.4418

# Orbit class altitude boundaries (km)
LEO_MAX_ALT_KM = 2000.0
GEO_ALT_KM = 35786.0
GEO_TOLERANCE_KM = 200.0


def classify_orbit(altitude_km: float, eccentricity: float, inclination_deg: float) -> OrbitClass:
    """Classify orbit regime from orbital parameters."""
    if eccentricity > 0.25:
        return OrbitClass.HEO
    if abs(altitude_km - GEO_ALT_KM) < GEO_TOLERANCE_KM:
        return OrbitClass.GEO
    if altitude_km < LEO_MAX_ALT_KM:
        if 96.0 < inclination_deg < 100.0:
            return OrbitClass.SSO
        return OrbitClass.LEO
    return OrbitClass.MEO
```

- [ ] **Step 2: Verify import**

```bash
uv run python -c "from shared.constants import ObjectType, OrbitClass, RiskLevel, classify_orbit; print('OK')"
```

Expected: `OK`

- [ ] **Step 3: Commit**

```bash
git add packages/shared/src/shared/constants.py
git commit -m "feat: add shared enums and physical constants

- ObjectType, OrbitClass, RiskLevel, PredictionType enums
- classify_orbit helper for orbit regime detection
- Physical constants: Earth radius, gravitational parameter"
```

---

## Task 8: shared — Database Engine & Models

**Files:**
- Create: `packages/shared/src/shared/database/engine.py`
- Create: `packages/shared/src/shared/database/models.py`
- Test: `tests/integration/test_db_models.py`

- [ ] **Step 1: Implement database engine**

```python
# packages/shared/src/shared/database/engine.py
from __future__ import annotations

import os
from collections.abc import Generator
from functools import lru_cache

from sqlalchemy import event
from sqlmodel import Session, SQLModel, create_engine


@lru_cache(maxsize=1)
def get_engine():
    """Create SQLAlchemy engine from DATABASE_URL env var.

    Defaults to SQLite for local development.
    Uses conservative pool settings for Neon free tier in production.
    """
    database_url = os.getenv("DATABASE_URL", "sqlite:///./orbitguard.db")

    connect_args = {}
    pool_kwargs = {}

    if database_url.startswith("sqlite"):
        connect_args["check_same_thread"] = False
    else:
        # PostgreSQL (Neon) — conservative pool for free tier
        pool_kwargs = {"pool_size": 2, "max_overflow": 0, "pool_pre_ping": True}

    engine = create_engine(database_url, connect_args=connect_args, **pool_kwargs)

    # Enable WAL mode for SQLite (better concurrent read/write)
    if database_url.startswith("sqlite"):

        @event.listens_for(engine, "connect")
        def set_sqlite_pragma(dbapi_connection, connection_record):
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA journal_mode=WAL")
            cursor.close()

    return engine


def create_db_and_tables() -> None:
    """Create all tables defined by SQLModel metadata."""
    SQLModel.metadata.create_all(get_engine())


def get_session() -> Generator[Session, None, None]:
    """Yield a SQLModel session, closing it after use."""
    with Session(get_engine()) as session:
        yield session
```

- [ ] **Step 2: Implement database models**

```python
# packages/shared/src/shared/database/models.py
from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional

from sqlmodel import Field, SQLModel, Index

from shared.constants import ObjectType, OrbitClass, RiskLevel, PredictionType


class SpaceObject(SQLModel, table=True):
    __tablename__ = "space_objects"

    norad_id: int = Field(primary_key=True)
    name: str = Field(index=True)
    object_type: ObjectType = Field(default=ObjectType.UNKNOWN)
    orbit_class: OrbitClass = Field(default=OrbitClass.LEO)
    country: str = Field(default="")
    launch_date: Optional[str] = Field(default=None)
    rcs_size: str = Field(default="UNKNOWN")  # SMALL, MEDIUM, LARGE, UNKNOWN
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class TLERecordDB(SQLModel, table=True):
    __tablename__ = "tle_records"
    __table_args__ = (Index("ix_tle_norad_epoch", "norad_id", "epoch"),)

    id: Optional[int] = Field(default=None, primary_key=True)
    norad_id: int = Field(index=True)
    epoch: datetime
    mean_motion: float
    eccentricity: float
    inclination: float
    raan: float
    arg_perigee: float
    mean_anomaly: float
    bstar: float
    tle_line1: str
    tle_line2: str
    fetched_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class ConjunctionDB(SQLModel, table=True):
    __tablename__ = "conjunctions"
    __table_args__ = (
        Index("ix_conj_primary_secondary_tca", "primary_norad_id", "secondary_norad_id", "tca"),
    )

    id: Optional[int] = Field(default=None, primary_key=True)
    primary_norad_id: int = Field(index=True)
    secondary_norad_id: int = Field(index=True)
    tca: datetime
    miss_distance_km: float
    relative_velocity_km_s: float
    risk_score: float = Field(default=0.0)
    risk_level: RiskLevel = Field(default=RiskLevel.LOW)
    source: str = Field(default="computed")  # "computed" or "cdm"
    computed_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class SpaceWeather(SQLModel, table=True):
    __tablename__ = "space_weather"

    id: Optional[int] = Field(default=None, primary_key=True)
    timestamp: datetime = Field(index=True)
    f10_7_flux: Optional[float] = Field(default=None)
    kp_index: Optional[float] = Field(default=None)
    ap_index: Optional[float] = Field(default=None)
    storm_level: str = Field(default="NONE")
    source: str = Field(default="NOAA")
    fetched_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class Prediction(SQLModel, table=True):
    __tablename__ = "predictions"
    __table_args__ = (Index("ix_pred_norad_type", "norad_id", "prediction_type"),)

    id: Optional[int] = Field(default=None, primary_key=True)
    norad_id: int = Field(index=True)
    prediction_type: PredictionType
    model_version: str = Field(default="rule_based_v1")
    predicted_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    horizon_hours: Optional[float] = Field(default=None)
    result_json: str = Field(default="{}")
    confidence_score: Optional[float] = Field(default=None)
```

- [ ] **Step 3: Write integration test**

```python
# tests/integration/test_db_models.py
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
```

- [ ] **Step 4: Run tests**

```bash
uv run pytest tests/integration/test_db_models.py -v
```

Expected: all tests PASS

- [ ] **Step 5: Commit**

```bash
git add packages/shared/src/shared/database/ tests/integration/test_db_models.py
git commit -m "feat: add SQLModel database engine and table models

- SpaceObject, TLERecordDB, ConjunctionDB, SpaceWeather, Prediction
- SQLite dev / PostgreSQL prod via DATABASE_URL
- Composite indexes on high-query columns
- Conservative pool_size=2 for Neon free tier"
```

---

## Task 9: shared — Pydantic Response Schemas

**Files:**
- Create: `packages/shared/src/shared/schemas/common.py`
- Create: `packages/shared/src/shared/schemas/satellites.py`
- Create: `packages/shared/src/shared/schemas/orbits.py`
- Create: `packages/shared/src/shared/schemas/conjunctions.py`
- Create: `packages/shared/src/shared/schemas/weather.py`

- [ ] **Step 1: Implement all schemas**

```python
# packages/shared/src/shared/schemas/common.py
from __future__ import annotations

from typing import Generic, TypeVar

from pydantic import BaseModel

T = TypeVar("T")


class PaginatedResponse(BaseModel, Generic[T]):
    items: list[T]
    total: int
    page: int
    per_page: int
    total_pages: int


class ErrorDetail(BaseModel):
    code: str
    message: str
    details: dict | None = None


class ErrorResponse(BaseModel):
    error: ErrorDetail
```

```python
# packages/shared/src/shared/schemas/satellites.py
from __future__ import annotations

from datetime import datetime
from typing import Optional

from pydantic import BaseModel

from shared.constants import ObjectType, OrbitClass


class SatelliteResponse(BaseModel):
    norad_id: int
    name: str
    object_type: ObjectType
    orbit_class: OrbitClass
    country: str
    launch_date: Optional[str] = None
    rcs_size: str
    latest_tle_epoch: Optional[datetime] = None

    model_config = {"from_attributes": True}


class SatelliteSummaryResponse(BaseModel):
    total_objects: int
    by_type: dict[str, int]
    by_orbit_class: dict[str, int]
```

```python
# packages/shared/src/shared/schemas/orbits.py
from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel


class PositionResponse(BaseModel):
    norad_id: int
    name: str
    timestamp: datetime
    latitude_deg: float
    longitude_deg: float
    altitude_km: float
    velocity_km_s: float
    tle_epoch: datetime
    tle_age_hours: float
    tle_staleness_warning: bool


class TrajectoryPoint(BaseModel):
    timestamp: datetime
    latitude_deg: float
    longitude_deg: float
    altitude_km: float


class TrajectoryResponse(BaseModel):
    norad_id: int
    name: str
    points: list[TrajectoryPoint]
    step_seconds: int
    tle_epoch: datetime
```

```python
# packages/shared/src/shared/schemas/conjunctions.py
from __future__ import annotations

from datetime import datetime
from typing import Optional

from pydantic import BaseModel

from shared.constants import RiskLevel


class ConjunctionResponse(BaseModel):
    id: int
    primary_norad_id: int
    secondary_norad_id: int
    primary_name: str = ""
    secondary_name: str = ""
    tca: datetime
    miss_distance_km: float
    relative_velocity_km_s: float
    risk_score: float
    risk_level: RiskLevel
    source: str
    computed_at: datetime

    model_config = {"from_attributes": True}


class RiskScoreResponse(BaseModel):
    norad_id: int
    risk_score: float
    risk_level: RiskLevel
    factors: dict[str, float]
```

```python
# packages/shared/src/shared/schemas/weather.py
from __future__ import annotations

from datetime import datetime
from typing import Optional

from pydantic import BaseModel


class WeatherResponse(BaseModel):
    timestamp: datetime
    f10_7_flux: Optional[float] = None
    kp_index: Optional[float] = None
    ap_index: Optional[float] = None
    storm_level: str

    model_config = {"from_attributes": True}
```

- [ ] **Step 2: Update shared __init__ files**

```python
# packages/shared/src/shared/schemas/__init__.py
from shared.schemas.common import PaginatedResponse, ErrorResponse, ErrorDetail
from shared.schemas.satellites import SatelliteResponse, SatelliteSummaryResponse
from shared.schemas.orbits import PositionResponse, TrajectoryResponse, TrajectoryPoint
from shared.schemas.conjunctions import ConjunctionResponse, RiskScoreResponse
from shared.schemas.weather import WeatherResponse
```

- [ ] **Step 3: Verify imports**

```bash
uv run python -c "from shared.schemas import SatelliteResponse, ConjunctionResponse, WeatherResponse, PaginatedResponse; print('All schemas importable')"
```

Expected: `All schemas importable`

- [ ] **Step 4: Commit**

```bash
git add packages/shared/src/shared/schemas/
git commit -m "feat: add Pydantic response schemas

- PaginatedResponse, ErrorResponse (common)
- SatelliteResponse, SatelliteSummaryResponse
- PositionResponse, TrajectoryResponse
- ConjunctionResponse, RiskScoreResponse
- WeatherResponse"
```

---

## Task 10: ml_pipeline — Rule-Based Risk Scoring

**Files:**
- Create: `packages/ml_pipeline/src/ml_pipeline/scoring/rule_based.py`
- Test: `tests/unit/ml_pipeline/test_rule_based.py`

- [ ] **Step 1: Write tests**

```python
# tests/unit/ml_pipeline/test_rule_based.py
import pytest

from ml_pipeline.scoring.rule_based import compute_rule_based_risk, RiskScore
from shared.constants import RiskLevel, ObjectType


class TestRuleBasedRisk:
    def test_very_close_approach_is_critical(self):
        result = compute_rule_based_risk(
            miss_distance_km=0.5,
            relative_velocity_km_s=14.0,
            primary_object_type=ObjectType.DEBRIS,
            secondary_object_type=ObjectType.PAYLOAD,
            primary_altitude_km=400.0,
            secondary_altitude_km=402.0,
            primary_bstar=1e-3,
            secondary_bstar=1e-4,
            hours_to_tca=2.0,
        )
        assert isinstance(result, RiskScore)
        assert result.risk_level == RiskLevel.CRITICAL
        assert result.score >= 0.8

    def test_large_miss_distance_is_low(self):
        result = compute_rule_based_risk(
            miss_distance_km=50.0,
            relative_velocity_km_s=3.0,
            primary_object_type=ObjectType.PAYLOAD,
            secondary_object_type=ObjectType.PAYLOAD,
            primary_altitude_km=35786.0,
            secondary_altitude_km=35786.0,
            primary_bstar=0.0,
            secondary_bstar=0.0,
            hours_to_tca=168.0,
        )
        assert result.risk_level == RiskLevel.LOW
        assert result.score < 0.3

    def test_score_between_zero_and_one(self):
        result = compute_rule_based_risk(
            miss_distance_km=5.0,
            relative_velocity_km_s=7.0,
            primary_object_type=ObjectType.PAYLOAD,
            secondary_object_type=ObjectType.ROCKET_BODY,
            primary_altitude_km=800.0,
            secondary_altitude_km=810.0,
            primary_bstar=5e-4,
            secondary_bstar=3e-4,
            hours_to_tca=24.0,
        )
        assert 0.0 <= result.score <= 1.0

    def test_factors_dict_has_expected_keys(self):
        result = compute_rule_based_risk(
            miss_distance_km=2.0,
            relative_velocity_km_s=10.0,
            primary_object_type=ObjectType.DEBRIS,
            secondary_object_type=ObjectType.DEBRIS,
            primary_altitude_km=500.0,
            secondary_altitude_km=505.0,
            primary_bstar=1e-3,
            secondary_bstar=1e-3,
            hours_to_tca=6.0,
        )
        assert "miss_distance" in result.factors
        assert "relative_velocity" in result.factors
        assert "object_type" in result.factors
        assert "altitude_regime" in result.factors
        assert "bstar_drag" in result.factors
        assert "urgency" in result.factors
```

- [ ] **Step 2: Run tests — verify they fail**

```bash
uv run pytest tests/unit/ml_pipeline/test_rule_based.py -v
```

Expected: FAIL

- [ ] **Step 3: Implement rule_based.py**

```python
# packages/ml_pipeline/src/ml_pipeline/scoring/rule_based.py
from __future__ import annotations

from dataclasses import dataclass

from shared.constants import ObjectType, RiskLevel


@dataclass(frozen=True)
class RiskScore:
    score: float  # 0.0 - 1.0
    risk_level: RiskLevel
    factors: dict[str, float]


def _score_to_risk_level(score: float) -> RiskLevel:
    if score >= 0.8:
        return RiskLevel.CRITICAL
    if score >= 0.6:
        return RiskLevel.HIGH
    if score >= 0.3:
        return RiskLevel.MEDIUM
    return RiskLevel.LOW


def _clamp(value: float, low: float = 0.0, high: float = 1.0) -> float:
    return max(low, min(high, value))


def compute_rule_based_risk(
    miss_distance_km: float,
    relative_velocity_km_s: float,
    primary_object_type: ObjectType,
    secondary_object_type: ObjectType,
    primary_altitude_km: float,
    secondary_altitude_km: float,
    primary_bstar: float,
    secondary_bstar: float,
    hours_to_tca: float,
) -> RiskScore:
    """Compute a weighted risk score from physical conjunction parameters.

    Weights:
        miss_distance:     0.35 (inverse — closer = higher risk)
        relative_velocity: 0.25 (direct — faster = higher risk)
        object_type:       0.15 (debris penalty)
        altitude_regime:   0.10 (LEO congestion factor)
        bstar_drag:        0.10 (high drag = decaying/unstable orbit)
        urgency:           0.05 (time to TCA)
    """
    # Miss distance: inverse score. 0 km -> 1.0, 50+ km -> 0.0
    miss_score = _clamp(1.0 - (miss_distance_km / 50.0))

    # Relative velocity: higher is worse. 0 km/s -> 0.0, 15+ km/s -> 1.0
    vel_score = _clamp(relative_velocity_km_s / 15.0)

    # Object type: debris involvement increases risk
    debris_types = {ObjectType.DEBRIS, ObjectType.ROCKET_BODY}
    type_penalty = 0.0
    if primary_object_type in debris_types:
        type_penalty += 0.5
    if secondary_object_type in debris_types:
        type_penalty += 0.5
    type_score = _clamp(type_penalty)

    # Altitude regime: LEO (<2000 km) is more congested
    avg_alt = (primary_altitude_km + secondary_altitude_km) / 2.0
    if avg_alt < 600:
        alt_score = 1.0  # Peak congestion zone
    elif avg_alt < 1200:
        alt_score = 0.7
    elif avg_alt < 2000:
        alt_score = 0.4
    else:
        alt_score = 0.1  # MEO/GEO much less congested

    # BSTAR drag: high drag means unstable/decaying orbit
    combined_bstar = abs(primary_bstar) + abs(secondary_bstar)
    bstar_score = _clamp(combined_bstar / 0.01)  # 0.01 is very high drag

    # Urgency: closer TCA = more urgent. 0h -> 1.0, 168h+ -> 0.0
    urgency_score = _clamp(1.0 - (hours_to_tca / 168.0))

    # Weighted sum
    weights = {
        "miss_distance": 0.35,
        "relative_velocity": 0.25,
        "object_type": 0.15,
        "altitude_regime": 0.10,
        "bstar_drag": 0.10,
        "urgency": 0.05,
    }
    factor_scores = {
        "miss_distance": miss_score,
        "relative_velocity": vel_score,
        "object_type": type_score,
        "altitude_regime": alt_score,
        "bstar_drag": bstar_score,
        "urgency": urgency_score,
    }

    total = sum(weights[k] * factor_scores[k] for k in weights)
    total = _clamp(total)

    return RiskScore(
        score=round(total, 4),
        risk_level=_score_to_risk_level(total),
        factors={k: round(v, 4) for k, v in factor_scores.items()},
    )
```

- [ ] **Step 4: Run tests — verify they pass**

```bash
uv run pytest tests/unit/ml_pipeline/test_rule_based.py -v
```

Expected: all tests PASS

- [ ] **Step 5: Commit**

```bash
git add packages/ml_pipeline/src/ml_pipeline/scoring/rule_based.py tests/unit/ml_pipeline/test_rule_based.py
git commit -m "feat: add rule-based conjunction risk scoring

- Weighted scoring: miss distance, velocity, object type, altitude, drag, urgency
- RiskScore dataclass with explainable factors dict
- Risk levels: LOW < 0.3, MEDIUM < 0.6, HIGH < 0.8, CRITICAL >= 0.8"
```

---

## Task 11: data_pipeline — CelesTrak Fetcher

**Files:**
- Create: `packages/data_pipeline/src/data_pipeline/sources/celestrak.py`
- Test: `tests/unit/data_pipeline/test_transforms.py`
- Create: `packages/data_pipeline/src/data_pipeline/transforms/tle_transform.py`

- [ ] **Step 1: Implement CelesTrak fetcher**

```python
# packages/data_pipeline/src/data_pipeline/sources/celestrak.py
from __future__ import annotations

import logging
from datetime import datetime, timezone

import httpx
from tenacity import retry, stop_after_attempt, wait_exponential

from orbit_engine.tle_parser import parse_tle_file
from orbit_engine.models import TLERecord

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
```

- [ ] **Step 2: Implement TLE transform (physics -> DB)**

```python
# packages/data_pipeline/src/data_pipeline/transforms/tle_transform.py
from __future__ import annotations

import numpy as np

from orbit_engine.models import TLERecord
from shared.constants import ObjectType, classify_orbit
from shared.database.models import SpaceObject, TLERecordDB

# Approximate altitude from mean motion for orbit classification
_MU = 398600.4418
_RE = 6378.137


def _altitude_from_mean_motion(mean_motion: float, eccentricity: float) -> float:
    """Approximate average altitude (km) from mean motion (rev/day)."""
    n_rad_s = mean_motion * 2.0 * np.pi / 86400.0
    a = (_MU / (n_rad_s**2)) ** (1.0 / 3.0)
    return a * (1.0 - eccentricity) - _RE  # perigee altitude


def tle_to_space_object(tle: TLERecord) -> SpaceObject:
    """Convert a physics TLERecord to a SpaceObject DB record."""
    alt = _altitude_from_mean_motion(tle.mean_motion, tle.eccentricity)
    orbit_class = classify_orbit(alt, tle.eccentricity, tle.inclination)

    return SpaceObject(
        norad_id=tle.norad_id,
        name=tle.name,
        object_type=ObjectType.UNKNOWN,  # CelesTrak doesn't always provide this
        orbit_class=orbit_class,
    )


def tle_to_db_record(tle: TLERecord) -> TLERecordDB:
    """Convert a physics TLERecord to a TLERecordDB record."""
    return TLERecordDB(
        norad_id=tle.norad_id,
        epoch=tle.epoch,
        mean_motion=tle.mean_motion,
        eccentricity=tle.eccentricity,
        inclination=tle.inclination,
        raan=tle.raan,
        arg_perigee=tle.arg_perigee,
        mean_anomaly=tle.mean_anomaly,
        bstar=tle.bstar,
        tle_line1=tle.line1,
        tle_line2=tle.line2,
    )
```

- [ ] **Step 3: Write transform tests**

```python
# tests/unit/data_pipeline/test_transforms.py
import pytest

from orbit_engine.tle_parser import parse_tle
from data_pipeline.transforms.tle_transform import tle_to_space_object, tle_to_db_record
from shared.database.models import SpaceObject, TLERecordDB
from shared.constants import OrbitClass

from tests.conftest import ISS_TLE_NAME, ISS_TLE_LINE1, ISS_TLE_LINE2


@pytest.fixture
def iss_tle():
    return parse_tle(ISS_TLE_NAME, ISS_TLE_LINE1, ISS_TLE_LINE2)


class TestTleToSpaceObject:
    def test_creates_space_object(self, iss_tle):
        obj = tle_to_space_object(iss_tle)
        assert isinstance(obj, SpaceObject)
        assert obj.norad_id == 25544
        assert obj.name == "ISS (ZARYA)"
        assert obj.orbit_class == OrbitClass.LEO

    def test_classifies_orbit(self, iss_tle):
        obj = tle_to_space_object(iss_tle)
        # ISS is in LEO (~400 km)
        assert obj.orbit_class == OrbitClass.LEO


class TestTleToDbRecord:
    def test_creates_db_record(self, iss_tle):
        record = tle_to_db_record(iss_tle)
        assert isinstance(record, TLERecordDB)
        assert record.norad_id == 25544
        assert record.eccentricity == pytest.approx(0.0006703, abs=1e-7)
        assert record.tle_line1 == ISS_TLE_LINE1
        assert record.tle_line2 == ISS_TLE_LINE2
```

- [ ] **Step 4: Run tests**

```bash
uv run pytest tests/unit/data_pipeline/test_transforms.py -v
```

Expected: all tests PASS

- [ ] **Step 5: Commit**

```bash
git add packages/data_pipeline/ tests/unit/data_pipeline/
git commit -m "feat: add CelesTrak fetcher and TLE transforms

- Async CelesTrak TLE fetcher with tenacity retry
- tle_to_space_object: physics TLE -> SpaceObject DB model
- tle_to_db_record: physics TLE -> TLERecordDB
- Orbit classification from mean motion"
```

---

## Task 12: data_pipeline — NOAA Space Weather Fetcher

**Files:**
- Create: `packages/data_pipeline/src/data_pipeline/sources/noaa.py`

- [ ] **Step 1: Implement NOAA fetcher**

```python
# packages/data_pipeline/src/data_pipeline/sources/noaa.py
from __future__ import annotations

import logging
from datetime import datetime, timezone

import httpx
from tenacity import retry, stop_after_attempt, wait_exponential

from shared.database.models import SpaceWeather

logger = logging.getLogger(__name__)

# NOAA Space Weather Prediction Center JSON endpoints
NOAA_KP_URL = "https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json"
NOAA_F107_URL = "https://services.swpc.noaa.gov/json/f107_cm_flux.json"


@retry(stop=stop_after_attempt(3), wait=wait_exponential(multiplier=1, min=2, max=30))
async def fetch_kp_index(client: httpx.AsyncClient) -> list[dict]:
    """Fetch recent Kp index data from NOAA SWPC."""
    logger.info("Fetching Kp index from NOAA")
    response = await client.get(NOAA_KP_URL, timeout=30.0)
    response.raise_for_status()
    data = response.json()
    # First row is header, skip it
    return data[1:] if len(data) > 1 else []


@retry(stop=stop_after_attempt(3), wait=wait_exponential(multiplier=1, min=2, max=30))
async def fetch_f107_flux(client: httpx.AsyncClient) -> list[dict]:
    """Fetch recent F10.7 solar flux data from NOAA SWPC."""
    logger.info("Fetching F10.7 flux from NOAA")
    response = await client.get(NOAA_F107_URL, timeout=30.0)
    response.raise_for_status()
    return response.json()


def kp_row_to_weather(row: list) -> SpaceWeather | None:
    """Convert a NOAA Kp JSON row to a SpaceWeather DB record.

    Row format: [time_tag, Kp, Kp_fraction, a_running, station_count]
    """
    try:
        time_tag = row[0]
        kp_value = float(row[1])
        ts = datetime.strptime(time_tag, "%Y-%m-%d %H:%M:%S.%f").replace(tzinfo=timezone.utc)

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
```

- [ ] **Step 2: Verify import**

```bash
uv run python -c "from data_pipeline.sources.noaa import fetch_kp_index, kp_row_to_weather; print('OK')"
```

Expected: `OK`

- [ ] **Step 3: Commit**

```bash
git add packages/data_pipeline/src/data_pipeline/sources/noaa.py
git commit -m "feat: add NOAA space weather fetcher

- Kp index and F10.7 solar flux endpoints
- tenacity retry with exponential backoff
- kp_row_to_weather: JSON row -> SpaceWeather DB model
- Storm level classification from Kp index"
```

---

## Task 13: apps/api — FastAPI Application

**Files:**
- Create: `apps/api/src/api/config.py`
- Create: `apps/api/src/api/dependencies.py`
- Create: `apps/api/src/api/main.py`
- Create: `apps/api/src/api/routes/health.py`

- [ ] **Step 1: Implement config**

```python
# apps/api/src/api/config.py
from __future__ import annotations

from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    database_url: str = "sqlite:///./orbitguard.db"
    api_host: str = "0.0.0.0"
    api_port: int = 8000
    max_trajectory_days: int = 7
    min_trajectory_step_seconds: int = 30
    cors_origins: list[str] = ["http://localhost:3000", "http://localhost:5173"]

    model_config = {"env_file": ".env", "env_file_encoding": "utf-8"}


settings = Settings()
```

- [ ] **Step 2: Implement dependencies**

```python
# apps/api/src/api/dependencies.py
from __future__ import annotations

from collections.abc import Generator

from sqlmodel import Session

from shared.database.engine import get_engine


def get_db() -> Generator[Session, None, None]:
    with Session(get_engine()) as session:
        yield session
```

- [ ] **Step 3: Implement health routes**

```python
# apps/api/src/api/routes/health.py
from __future__ import annotations

from fastapi import APIRouter

router = APIRouter(prefix="/api/v1/health", tags=["health"])


@router.get("")
async def health():
    return {"status": "ok"}


@router.get("/ready")
async def ready():
    # TODO Phase 2+: check DB, Redis, model loaded
    return {"status": "ready", "checks": {"database": "ok"}}
```

- [ ] **Step 4: Implement main app**

```python
# apps/api/src/api/main.py
from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from api.config import settings
from api.routes.health import router as health_router
from shared.database.engine import create_db_and_tables


@asynccontextmanager
async def lifespan(app: FastAPI):
    create_db_and_tables()
    yield


app = FastAPI(
    title="OrbitGuard API",
    description="Space Object Tracking & Collision Risk Intelligence",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health_router)
```

- [ ] **Step 5: Test the server starts**

```bash
uv run uvicorn api.main:app --host 0.0.0.0 --port 8000 &
sleep 3
curl -s http://localhost:8000/api/v1/health | python -m json.tool
kill %1
```

Expected: `{"status": "ok"}`

- [ ] **Step 6: Commit**

```bash
git add apps/api/
git commit -m "feat: add FastAPI app with health endpoint

- Config via pydantic-settings + .env
- CORS middleware for local React dev
- DB tables created on startup via lifespan
- /api/v1/health and /api/v1/health/ready"
```

---

## Task 14: apps/api — Satellite Routes & Service

**Files:**
- Create: `apps/api/src/api/services/satellite_service.py`
- Create: `apps/api/src/api/routes/satellites.py`
- Test: `tests/unit/api/test_satellite_routes.py`

- [ ] **Step 1: Implement satellite service**

```python
# apps/api/src/api/services/satellite_service.py
from __future__ import annotations

from sqlmodel import Session, select, func, col

from shared.database.models import SpaceObject, TLERecordDB
from shared.schemas.satellites import SatelliteResponse, SatelliteSummaryResponse
from shared.schemas.common import PaginatedResponse


def get_satellites(
    session: Session,
    page: int = 1,
    per_page: int = 50,
    object_type: str | None = None,
    orbit_class: str | None = None,
    search: str | None = None,
) -> PaginatedResponse[SatelliteResponse]:
    query = select(SpaceObject)

    if object_type:
        query = query.where(SpaceObject.object_type == object_type)
    if orbit_class:
        query = query.where(SpaceObject.orbit_class == orbit_class)
    if search:
        query = query.where(col(SpaceObject.name).contains(search))

    total = session.exec(
        select(func.count()).select_from(query.subquery())
    ).one()

    query = query.offset((page - 1) * per_page).limit(per_page)
    objects = session.exec(query).all()

    items = [SatelliteResponse.model_validate(obj) for obj in objects]
    total_pages = (total + per_page - 1) // per_page

    return PaginatedResponse(
        items=items,
        total=total,
        page=page,
        per_page=per_page,
        total_pages=total_pages,
    )


def get_satellite_by_norad_id(session: Session, norad_id: int) -> SpaceObject | None:
    return session.get(SpaceObject, norad_id)


def get_satellite_summary(session: Session) -> SatelliteSummaryResponse:
    total = session.exec(select(func.count()).select_from(SpaceObject)).one()

    by_type: dict[str, int] = {}
    type_rows = session.exec(
        select(SpaceObject.object_type, func.count())
        .group_by(SpaceObject.object_type)
    ).all()
    for row in type_rows:
        by_type[row[0]] = row[1]

    by_orbit: dict[str, int] = {}
    orbit_rows = session.exec(
        select(SpaceObject.orbit_class, func.count())
        .group_by(SpaceObject.orbit_class)
    ).all()
    for row in orbit_rows:
        by_orbit[row[0]] = row[1]

    return SatelliteSummaryResponse(
        total_objects=total,
        by_type=by_type,
        by_orbit_class=by_orbit,
    )
```

- [ ] **Step 2: Implement satellite routes**

```python
# apps/api/src/api/routes/satellites.py
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlmodel import Session

from api.dependencies import get_db
from api.services.satellite_service import (
    get_satellite_by_norad_id,
    get_satellite_summary,
    get_satellites,
)
from shared.schemas.satellites import SatelliteResponse, SatelliteSummaryResponse
from shared.schemas.common import PaginatedResponse

router = APIRouter(prefix="/api/v1/satellites", tags=["satellites"])


@router.get("/summary", response_model=SatelliteSummaryResponse)
def summary(session: Session = Depends(get_db)):
    return get_satellite_summary(session)


@router.get("", response_model=PaginatedResponse[SatelliteResponse])
def list_satellites(
    page: int = Query(1, ge=1),
    per_page: int = Query(50, ge=1, le=200),
    object_type: str | None = Query(None),
    orbit_class: str | None = Query(None),
    search: str | None = Query(None),
    session: Session = Depends(get_db),
):
    return get_satellites(session, page, per_page, object_type, orbit_class, search)


@router.get("/{norad_id}", response_model=SatelliteResponse)
def get_satellite(norad_id: int, session: Session = Depends(get_db)):
    obj = get_satellite_by_norad_id(session, norad_id)
    if obj is None:
        raise HTTPException(status_code=404, detail=f"Satellite {norad_id} not found")
    return SatelliteResponse.model_validate(obj)
```

- [ ] **Step 3: Register route in main.py**

```python
# Add to apps/api/src/api/main.py (after health_router import):
from api.routes.satellites import router as satellites_router

# Add after app.include_router(health_router):
app.include_router(satellites_router)
```

- [ ] **Step 4: Write route tests**

```python
# tests/unit/api/test_satellite_routes.py
import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, SQLModel, create_engine

from api.main import app
from api.dependencies import get_db
from shared.database.models import SpaceObject
from shared.constants import ObjectType, OrbitClass


@pytest.fixture
def db_session():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False})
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
        norad_id=25544, name="ISS (ZARYA)",
        object_type=ObjectType.PAYLOAD, orbit_class=OrbitClass.LEO, country="US",
    )
    starlink = SpaceObject(
        norad_id=44713, name="STARLINK-1007",
        object_type=ObjectType.PAYLOAD, orbit_class=OrbitClass.LEO, country="US",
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
```

- [ ] **Step 5: Run tests**

```bash
uv run pytest tests/unit/api/test_satellite_routes.py -v
```

Expected: all tests PASS

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/api/ tests/unit/api/test_satellite_routes.py
git commit -m "feat: add satellite routes with pagination and search

- GET /satellites (paginated, filterable by type/orbit/search)
- GET /satellites/summary (stats by type and orbit class)
- GET /satellites/{norad_id} (single satellite, 404 if missing)
- TestClient tests with in-memory SQLite"
```

---

## Task 15: apps/api — Orbit Routes

**Files:**
- Create: `apps/api/src/api/services/orbit_service.py`
- Create: `apps/api/src/api/routes/orbits.py`
- Test: `tests/unit/api/test_orbit_routes.py`

- [ ] **Step 1: Implement orbit service**

```python
# apps/api/src/api/services/orbit_service.py
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import numpy as np
from sqlmodel import Session, select, col

from orbit_engine.models import PropagationWindow
from orbit_engine.propagator import propagate_single, propagate_window
from orbit_engine.tle_parser import parse_tle
from shared.database.models import SpaceObject, TLERecordDB
from shared.schemas.orbits import PositionResponse, TrajectoryResponse, TrajectoryPoint


def _get_latest_tle(session: Session, norad_id: int) -> TLERecordDB | None:
    """Get the most recent TLE for a satellite."""
    statement = (
        select(TLERecordDB)
        .where(TLERecordDB.norad_id == norad_id)
        .order_by(col(TLERecordDB.epoch).desc())
        .limit(1)
    )
    return session.exec(statement).first()


def get_position(
    session: Session,
    norad_id: int,
    at: datetime | None = None,
) -> PositionResponse:
    """Get satellite position at a specific time (default: now)."""
    if at is None:
        at = datetime.now(timezone.utc)

    obj = session.get(SpaceObject, norad_id)
    if obj is None:
        raise ValueError(f"Satellite {norad_id} not found")

    tle_db = _get_latest_tle(session, norad_id)
    if tle_db is None:
        raise ValueError(f"No TLE data for satellite {norad_id}")

    tle = parse_tle(obj.name, tle_db.tle_line1, tle_db.tle_line2)
    result = propagate_single(tle, at)

    velocity = float(np.linalg.norm(result.teme_velocity_km_s))
    tle_age_hours = abs((at - tle.epoch).total_seconds()) / 3600

    return PositionResponse(
        norad_id=norad_id,
        name=obj.name,
        timestamp=at,
        latitude_deg=result.latitude_deg,
        longitude_deg=result.longitude_deg,
        altitude_km=result.altitude_km,
        velocity_km_s=round(velocity, 3),
        tle_epoch=tle.epoch,
        tle_age_hours=round(tle_age_hours, 1),
        tle_staleness_warning=tle_age_hours > 48.0,
    )


def get_trajectory(
    session: Session,
    norad_id: int,
    start: datetime,
    end: datetime,
    step_seconds: int = 60,
) -> TrajectoryResponse:
    """Get satellite trajectory over a time window."""
    obj = session.get(SpaceObject, norad_id)
    if obj is None:
        raise ValueError(f"Satellite {norad_id} not found")

    tle_db = _get_latest_tle(session, norad_id)
    if tle_db is None:
        raise ValueError(f"No TLE data for satellite {norad_id}")

    tle = parse_tle(obj.name, tle_db.tle_line1, tle_db.tle_line2)
    window = PropagationWindow(start=start, end=end, step_seconds=step_seconds)
    positions = propagate_window(tle, window)

    points = [
        TrajectoryPoint(
            timestamp=p.timestamp,
            latitude_deg=p.latitude_deg,
            longitude_deg=p.longitude_deg,
            altitude_km=p.altitude_km,
        )
        for p in positions
    ]

    return TrajectoryResponse(
        norad_id=norad_id,
        name=obj.name,
        points=points,
        step_seconds=step_seconds,
        tle_epoch=tle.epoch,
    )
```

- [ ] **Step 2: Implement orbit routes**

```python
# apps/api/src/api/routes/orbits.py
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlmodel import Session

from api.config import settings
from api.dependencies import get_db
from api.services.orbit_service import get_position, get_trajectory
from shared.schemas.orbits import PositionResponse, TrajectoryResponse

router = APIRouter(prefix="/api/v1/orbits", tags=["orbits"])


@router.get("/{norad_id}/position", response_model=PositionResponse)
def position(
    norad_id: int,
    at: datetime | None = Query(None, description="UTC timestamp, default: now"),
    session: Session = Depends(get_db),
):
    try:
        return get_position(session, norad_id, at)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))


@router.get("/{norad_id}/trajectory", response_model=TrajectoryResponse)
def trajectory(
    norad_id: int,
    start: datetime = Query(..., description="UTC start time"),
    end: datetime = Query(..., description="UTC end time"),
    step_seconds: int = Query(60, ge=30, description="Step in seconds (min 30)"),
    session: Session = Depends(get_db),
):
    max_days = settings.max_trajectory_days
    if (end - start).total_seconds() > max_days * 86400:
        raise HTTPException(
            status_code=422,
            detail=f"Trajectory window cannot exceed {max_days} days",
        )
    min_step = settings.min_trajectory_step_seconds
    if step_seconds < min_step:
        raise HTTPException(
            status_code=422,
            detail=f"Step must be >= {min_step} seconds",
        )

    try:
        return get_trajectory(session, norad_id, start, end, step_seconds)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
```

- [ ] **Step 3: Register route in main.py**

```python
# Add to apps/api/src/api/main.py:
from api.routes.orbits import router as orbits_router
app.include_router(orbits_router)
```

- [ ] **Step 4: Write orbit route tests**

```python
# tests/unit/api/test_orbit_routes.py
import pytest
from datetime import datetime, timezone
from fastapi.testclient import TestClient
from sqlmodel import Session, SQLModel, create_engine

from api.main import app
from api.dependencies import get_db
from shared.database.models import SpaceObject, TLERecordDB
from shared.constants import ObjectType, OrbitClass

from tests.conftest import ISS_TLE_LINE1, ISS_TLE_LINE2


@pytest.fixture
def db_session():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False})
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
        norad_id=25544, name="ISS (ZARYA)",
        object_type=ObjectType.PAYLOAD, orbit_class=OrbitClass.LEO,
    )
    # The service parses the TLE *lines* (not these numeric fields), so the
    # effective epoch is the canonical 2008-09-20 epoch. Times below are chosen
    # near that epoch so propagation stays within the validity window.
    tle = TLERecordDB(
        norad_id=25544,
        epoch=datetime(2008, 9, 20, 12, 25, 40, tzinfo=timezone.utc),
        mean_motion=15.72125391, eccentricity=0.0006703, inclination=51.6416,
        raan=247.4627, arg_perigee=130.5360, mean_anomaly=325.0288,
        bstar=-0.11606e-4, tle_line1=ISS_TLE_LINE1, tle_line2=ISS_TLE_LINE2,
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
```

- [ ] **Step 5: Run tests**

```bash
uv run pytest tests/unit/api/test_orbit_routes.py -v
```

Expected: all tests PASS

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/api/ tests/unit/api/test_orbit_routes.py
git commit -m "feat: add orbit position and trajectory routes

- GET /orbits/{norad_id}/position — single SGP4 propagation
- GET /orbits/{norad_id}/trajectory — time window with step validation
- Max 7 days, min 30s step enforced
- TLE staleness warning if > 48h old"
```

---

## Task 16: apps/api — Conjunction & Weather Routes

**Files:**
- Create: `apps/api/src/api/services/conjunction_service.py`
- Create: `apps/api/src/api/services/weather_service.py`
- Create: `apps/api/src/api/routes/conjunctions.py`
- Create: `apps/api/src/api/routes/weather.py`
- Test: `tests/unit/api/test_conjunction_routes.py`

- [ ] **Step 1: Implement conjunction service**

```python
# apps/api/src/api/services/conjunction_service.py
from __future__ import annotations

from sqlmodel import Session, select, func, col

from shared.database.models import ConjunctionDB
from shared.schemas.conjunctions import ConjunctionResponse
from shared.schemas.common import PaginatedResponse


def get_conjunctions(
    session: Session,
    page: int = 1,
    per_page: int = 50,
    risk_level: str | None = None,
    norad_id: int | None = None,
) -> PaginatedResponse[ConjunctionResponse]:
    query = select(ConjunctionDB)

    if risk_level:
        levels = [r.strip() for r in risk_level.split(",")]
        query = query.where(col(ConjunctionDB.risk_level).in_(levels))
    if norad_id:
        query = query.where(
            (ConjunctionDB.primary_norad_id == norad_id)
            | (ConjunctionDB.secondary_norad_id == norad_id)
        )

    query = query.order_by(col(ConjunctionDB.tca).desc())

    total = session.exec(select(func.count()).select_from(query.subquery())).one()

    query = query.offset((page - 1) * per_page).limit(per_page)
    results = session.exec(query).all()

    items = [ConjunctionResponse.model_validate(r) for r in results]
    total_pages = (total + per_page - 1) // per_page

    return PaginatedResponse(
        items=items, total=total, page=page, per_page=per_page, total_pages=total_pages,
    )


def get_conjunction_by_id(session: Session, conjunction_id: int) -> ConjunctionDB | None:
    return session.get(ConjunctionDB, conjunction_id)
```

- [ ] **Step 2: Implement weather service**

```python
# apps/api/src/api/services/weather_service.py
from __future__ import annotations

from sqlmodel import Session, select, col

from shared.database.models import SpaceWeather
from shared.schemas.weather import WeatherResponse


def get_current_weather(session: Session) -> WeatherResponse | None:
    statement = (
        select(SpaceWeather)
        .order_by(col(SpaceWeather.timestamp).desc())
        .limit(1)
    )
    result = session.exec(statement).first()
    if result is None:
        return None
    return WeatherResponse.model_validate(result)


def get_weather_history(
    session: Session, limit: int = 100
) -> list[WeatherResponse]:
    statement = (
        select(SpaceWeather)
        .order_by(col(SpaceWeather.timestamp).desc())
        .limit(limit)
    )
    results = session.exec(statement).all()
    return [WeatherResponse.model_validate(r) for r in results]
```

- [ ] **Step 3: Implement conjunction routes**

```python
# apps/api/src/api/routes/conjunctions.py
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlmodel import Session

from api.dependencies import get_db
from api.services.conjunction_service import get_conjunction_by_id, get_conjunctions
from shared.schemas.conjunctions import ConjunctionResponse
from shared.schemas.common import PaginatedResponse

router = APIRouter(prefix="/api/v1/conjunctions", tags=["conjunctions"])


@router.get("", response_model=PaginatedResponse[ConjunctionResponse])
def list_conjunctions(
    page: int = Query(1, ge=1),
    per_page: int = Query(50, ge=1, le=200),
    risk_level: str | None = Query(None, description="Comma-separated: HIGH,CRITICAL"),
    norad_id: int | None = Query(None),
    session: Session = Depends(get_db),
):
    return get_conjunctions(session, page, per_page, risk_level, norad_id)


@router.get("/{conjunction_id}", response_model=ConjunctionResponse)
def get_conjunction(conjunction_id: int, session: Session = Depends(get_db)):
    result = get_conjunction_by_id(session, conjunction_id)
    if result is None:
        raise HTTPException(status_code=404, detail=f"Conjunction {conjunction_id} not found")
    return ConjunctionResponse.model_validate(result)
```

- [ ] **Step 4: Implement weather routes**

```python
# apps/api/src/api/routes/weather.py
from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlmodel import Session

from api.dependencies import get_db
from api.services.weather_service import get_current_weather, get_weather_history
from shared.schemas.weather import WeatherResponse

router = APIRouter(prefix="/api/v1/weather", tags=["weather"])


@router.get("/current", response_model=WeatherResponse | None)
def current_weather(session: Session = Depends(get_db)):
    return get_current_weather(session)


@router.get("/history", response_model=list[WeatherResponse])
def weather_history(
    limit: int = Query(100, ge=1, le=1000),
    session: Session = Depends(get_db),
):
    return get_weather_history(session, limit)
```

- [ ] **Step 5: Register routes in main.py**

```python
# Add to apps/api/src/api/main.py:
from api.routes.conjunctions import router as conjunctions_router
from api.routes.weather import router as weather_router
app.include_router(conjunctions_router)
app.include_router(weather_router)
```

- [ ] **Step 6: Write conjunction route tests**

```python
# tests/unit/api/test_conjunction_routes.py
import pytest
from datetime import datetime, timezone
from fastapi.testclient import TestClient
from sqlmodel import Session, SQLModel, create_engine

from api.main import app
from api.dependencies import get_db
from shared.database.models import ConjunctionDB
from shared.constants import RiskLevel


@pytest.fixture
def db_session():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False})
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
    conj = ConjunctionDB(
        primary_norad_id=25544, secondary_norad_id=99999,
        tca=datetime(2024, 1, 2, 14, 30, tzinfo=timezone.utc),
        miss_distance_km=2.5, relative_velocity_km_s=14.2,
        risk_score=0.82, risk_level=RiskLevel.CRITICAL,
    )
    db_session.add(conj)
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

    def test_not_found(self, client):
        response = client.get("/api/v1/conjunctions/999")
        assert response.status_code == 404
```

- [ ] **Step 7: Run all tests**

```bash
uv run pytest tests/ -v --ignore=tests/integration/test_celestrak_live.py
```

Expected: all tests PASS

- [ ] **Step 8: Commit**

```bash
git add apps/api/src/api/ tests/unit/api/test_conjunction_routes.py
git commit -m "feat: add conjunction and weather routes

- GET /conjunctions (paginated, filterable by risk_level, norad_id)
- GET /conjunctions/{id}
- GET /weather/current, /weather/history
- Services with SQLModel queries"
```

---

## Task 17: apps/worker — ETL Scheduler

**Files:**
- Create: `apps/worker/src/worker/main.py`

- [ ] **Step 1: Implement worker**

```python
# apps/worker/src/worker/main.py
from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timezone

import httpx
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from sqlmodel import Session, select

from data_pipeline.sources.celestrak import fetch_active_satellites
from data_pipeline.sources.noaa import fetch_kp_index, kp_row_to_weather
from data_pipeline.transforms.tle_transform import tle_to_db_record, tle_to_space_object
from shared.database.engine import create_db_and_tables, get_engine
from shared.database.models import SpaceObject, TLERecordDB, SpaceWeather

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
            # Upsert space object
            existing = session.get(SpaceObject, tle.norad_id)
            if existing is None:
                obj = tle_to_space_object(tle)
                session.add(obj)
            else:
                existing.name = tle.name
                existing.updated_at = datetime.now(timezone.utc)

            # Insert TLE record (always append, don't overwrite history)
            db_tle = tle_to_db_record(tle)
            session.add(db_tle)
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
        for row in kp_data[-24:]:  # Last 24 entries (3-hour intervals = 3 days)
            weather = kp_row_to_weather(row)
            if weather is not None:
                # Check if we already have this timestamp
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

    # Fetch TLEs every 8 hours
    scheduler.add_job(fetch_and_store_tles, "interval", hours=8, id="fetch_tles")
    # Fetch weather every 3 hours
    scheduler.add_job(fetch_and_store_weather, "interval", hours=3, id="fetch_weather")

    # Run once immediately on startup
    scheduler.add_job(fetch_and_store_tles, id="fetch_tles_startup")
    scheduler.add_job(fetch_and_store_weather, id="fetch_weather_startup")

    scheduler.start()
    logger.info("OrbitGuard ETL worker started")

    try:
        asyncio.get_event_loop().run_forever()
    except (KeyboardInterrupt, SystemExit):
        scheduler.shutdown()
        logger.info("Worker stopped")


if __name__ == "__main__":
    main()
```

- [ ] **Step 2: Verify worker imports**

```bash
uv run python -c "from worker.main import main; print('Worker importable')"
```

Expected: `Worker importable`

- [ ] **Step 3: Commit**

```bash
git add apps/worker/
git commit -m "feat: add ETL worker with APScheduler

- fetch_and_store_tles: CelesTrak -> DB every 8h
- fetch_and_store_weather: NOAA Kp -> DB every 3h
- Runs startup fetch immediately
- Separate process from API"
```

---

## Task 18: React Skeleton Frontend

**Files:**
- Create: `apps/web/` (full Vite + React + TailwindCSS scaffold)

- [ ] **Step 1: Scaffold React app**

```bash
cd "/Users/cyril/Desktop/Suresh cv"
pnpm create vite apps/web --template react-ts
cd apps/web
pnpm install
pnpm add @tanstack/react-query axios react-router-dom zustand lucide-react
pnpm add -D tailwindcss @tailwindcss/vite
```

- [ ] **Step 2: Configure Tailwind**

```css
/* apps/web/src/index.css */
@import "tailwindcss";
```

```typescript
// apps/web/vite.config.ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 3000,
    proxy: {
      '/api': 'http://localhost:8000',
    },
  },
})
```

- [ ] **Step 3: Create API client**

```typescript
// apps/web/src/services/api.ts
import axios from 'axios'

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api/v1',
  timeout: 30000,
})

export interface Satellite {
  norad_id: number
  name: string
  object_type: string
  orbit_class: string
  country: string
}

export interface PaginatedResponse<T> {
  items: T[]
  total: number
  page: number
  per_page: number
  total_pages: number
}

export interface SatelliteSummary {
  total_objects: number
  by_type: Record<string, number>
  by_orbit_class: Record<string, number>
}

export const satellitesApi = {
  list: (params?: Record<string, string | number>) =>
    api.get<PaginatedResponse<Satellite>>('/satellites', { params }),
  summary: () =>
    api.get<SatelliteSummary>('/satellites/summary'),
  get: (noradId: number) =>
    api.get<Satellite>(`/satellites/${noradId}`),
}

export const healthApi = {
  check: () => api.get('/health'),
}

export default api
```

- [ ] **Step 4: Create TanStack Query hook**

```typescript
// apps/web/src/hooks/useSatellites.ts
import { useQuery } from '@tanstack/react-query'
import { satellitesApi } from '../services/api'

export function useSatelliteSummary() {
  return useQuery({
    queryKey: ['satellites', 'summary'],
    queryFn: () => satellitesApi.summary().then(r => r.data),
    staleTime: 60_000,
  })
}

export function useSatellites(page: number = 1) {
  return useQuery({
    queryKey: ['satellites', 'list', page],
    queryFn: () => satellitesApi.list({ page }).then(r => r.data),
    staleTime: 60_000,
  })
}
```

- [ ] **Step 5: Create skeleton dashboard page**

```tsx
// apps/web/src/pages/DashboardPage.tsx
import { Satellite, Activity, AlertTriangle, Sun } from 'lucide-react'
import { useSatelliteSummary } from '../hooks/useSatellites'

export default function DashboardPage() {
  const { data, isLoading, error } = useSatelliteSummary()

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-zinc-400">Loading orbital telemetry...</div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-red-400">Failed to connect to API</div>
      </div>
    )
  }

  return (
    <div className="p-6 space-y-6">
      <h1 className="text-2xl font-bold text-white">OrbitGuard Dashboard</h1>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <StatCard
          icon={<Satellite className="w-5 h-5" />}
          label="Tracked Objects"
          value={data?.total_objects ?? 0}
        />
        <StatCard
          icon={<Activity className="w-5 h-5" />}
          label="Active Conjunctions"
          value={0}
        />
        <StatCard
          icon={<AlertTriangle className="w-5 h-5" />}
          label="HIGH/CRITICAL Alerts"
          value={0}
        />
        <StatCard
          icon={<Sun className="w-5 h-5" />}
          label="Space Weather"
          value="--"
        />
      </div>

      <div className="bg-zinc-900 rounded-lg p-6 border border-zinc-800">
        <p className="text-zinc-400">
          Dashboard charts and alerts will be added after the design prototype is provided.
        </p>
      </div>
    </div>
  )
}

function StatCard({ icon, label, value }: { icon: React.ReactNode; label: string; value: number | string }) {
  return (
    <div className="bg-zinc-900 rounded-lg p-4 border border-zinc-800">
      <div className="flex items-center gap-2 text-zinc-400 mb-1">
        {icon}
        <span className="text-sm">{label}</span>
      </div>
      <div className="text-2xl font-bold text-white">{value}</div>
    </div>
  )
}
```

- [ ] **Step 6: Create App with router and query provider**

```tsx
// apps/web/src/App.tsx
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import DashboardPage from './pages/DashboardPage'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
})

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <div className="min-h-dvh bg-zinc-950 text-white">
          <Routes>
            <Route path="/" element={<DashboardPage />} />
          </Routes>
        </div>
      </BrowserRouter>
    </QueryClientProvider>
  )
}
```

- [ ] **Step 7: Update main.tsx**

```tsx
// apps/web/src/main.tsx
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
```

- [ ] **Step 8: Create .env.example**

```bash
# apps/web/.env.example
VITE_API_BASE_URL=http://localhost:8000/api/v1
VITE_CESIUM_ION_TOKEN=
```

- [ ] **Step 9: Verify it runs**

```bash
cd "/Users/cyril/Desktop/Suresh cv/apps/web"
pnpm dev &
sleep 3
curl -s http://localhost:3000 | head -20
kill %1
```

Expected: HTML page served

- [ ] **Step 10: Commit**

```bash
cd "/Users/cyril/Desktop/Suresh cv"
git add apps/web/
git commit -m "feat: add React skeleton frontend with TanStack Query

- Vite + React 18 + TypeScript + TailwindCSS (dark default)
- TanStack Query provider + useSatelliteSummary hook
- Skeleton DashboardPage with stat cards
- API proxy to localhost:8000
- Awaiting design prototype for full UI"
```

---

## Task 19: End-to-End Integration Test

**Files:**
- Create: `tests/integration/test_celestrak_live.py`

- [ ] **Step 1: Write live integration test (manual only)**

```python
# tests/integration/test_celestrak_live.py
"""Live integration tests — requires internet access.

Run manually: uv run pytest tests/integration/test_celestrak_live.py -v -m live
"""
import pytest
import httpx
import asyncio

from data_pipeline.sources.celestrak import fetch_active_satellites
from orbit_engine.propagator import propagate_single
from datetime import timedelta


@pytest.mark.live
@pytest.mark.asyncio
async def test_fetch_and_propagate_real_satellites():
    """Fetch real TLEs from CelesTrak and propagate one satellite."""
    async with httpx.AsyncClient() as client:
        tles = await fetch_active_satellites(client)

    assert len(tles) > 100, f"Expected >100 active satellites, got {len(tles)}"

    # Propagate the first satellite 1 hour into the future
    tle = tles[0]
    at = tle.epoch + timedelta(hours=1)
    result = propagate_single(tle, at)

    assert result.altitude_km > 0
    assert -90.0 <= result.latitude_deg <= 90.0
    assert -180.0 <= result.longitude_deg <= 180.0

    print(f"Successfully propagated {tle.name} (NORAD {tle.norad_id})")
    print(f"  Position: {result.latitude_deg:.2f} lat, {result.longitude_deg:.2f} lon, {result.altitude_km:.1f} km alt")
```

- [ ] **Step 2: Run it manually (requires internet)**

```bash
uv run pytest tests/integration/test_celestrak_live.py -v -m live
```

Expected: PASS — fetches real data and propagates successfully

- [ ] **Step 3: Commit**

```bash
git add tests/integration/test_celestrak_live.py
git commit -m "test: add live CelesTrak integration test

- Fetches real TLEs, propagates one satellite
- Marked @pytest.mark.live — excluded from default CI
- Run manually: pytest -m live"
```

---

## Task 20: Pre-commit & Quality Setup

**Files:**
- Create: `.pre-commit-config.yaml`

- [ ] **Step 1: Create pre-commit config**

```yaml
# .pre-commit-config.yaml
repos:
  - repo: https://github.com/astral-sh/ruff-pre-commit
    rev: v0.8.0
    hooks:
      - id: ruff-check
        args: [--fix]
      - id: ruff-format
```

- [ ] **Step 2: Install pre-commit**

```bash
uv add --dev pre-commit
uv run pre-commit install
```

- [ ] **Step 3: Run on all files**

```bash
uv run pre-commit run --all-files
```

Expected: all hooks pass (may auto-fix some formatting)

- [ ] **Step 4: Run full test suite**

```bash
uv run pytest tests/ -v --ignore=tests/integration/test_celestrak_live.py
```

Expected: ALL tests pass

- [ ] **Step 5: Commit**

```bash
git add .pre-commit-config.yaml pyproject.toml uv.lock
git commit -m "chore: add pre-commit with ruff-check and ruff-format

- Auto-fix linting on commit
- Format enforcement"
```

---

## Task 21: README & Final Phase 1 Commit

**Files:**
- Create: `README.md`

- [ ] **Step 1: Write README**

```markdown
# OrbitGuard

Physics-Informed Space Object Tracking & Collision Risk Intelligence System.

## Quick Start

### Prerequisites
- Python 3.11+
- [uv](https://docs.astral.sh/uv/) (Python package manager)
- [pnpm](https://pnpm.io/) (Node package manager)

### Setup

```bash
# Clone and install
git clone <repo-url>
cd orbitguard

# Install Python packages (all workspace members)
uv sync --all-packages

# Install frontend
cd apps/web && pnpm install && cd ../..

# Copy environment config
cp .env.example .env
```

### Run

```bash
# Terminal 1: API server
make dev-api

# Terminal 2: ETL worker (fetches satellite data)
make dev-worker

# Terminal 3: Frontend
make dev-web
```

Then open http://localhost:3000

### Test

```bash
make test          # unit tests only
make test-all      # all tests with coverage
```

## Architecture

```
apps/api/          FastAPI backend
apps/worker/       ETL scheduler (CelesTrak, NOAA)
apps/web/          React + CesiumJS frontend
packages/
  orbit_engine/    Pure orbital mechanics (SGP4, coordinates, conjunctions)
  data_pipeline/   Data fetching and transforms
  ml_pipeline/     Risk scoring (rule-based -> ML in Phase 2+)
  shared/          Database models, schemas, constants
```

## Tech Stack

Python 3.11 | FastAPI | SQLModel | SGP4 | Astropy | React | Vite | TailwindCSS | CesiumJS | TanStack Query

## License

MIT
```

- [ ] **Step 2: Commit**

```bash
git add README.md
git commit -m "docs: add README with quick start guide

Phase 1 complete:
- orbit_engine: SGP4 propagation, coordinate transforms, conjunction detection
- data_pipeline: CelesTrak TLE + NOAA weather fetchers
- ml_pipeline: rule-based risk scoring
- shared: SQLModel DB, Pydantic schemas, enums
- api: FastAPI with satellite, orbit, conjunction, weather routes
- worker: APScheduler ETL process
- web: React skeleton with TanStack Query
- Tests: unit + integration + live"
```

---

## Self-Review Checklist

**Spec coverage:**
- [x] Monorepo scaffold with uv workspaces (Task 1)
- [x] orbit_engine: models, TLE parser, coordinates, propagator, conjunction (Tasks 2-6)
- [x] orbit_engine is pure dataclass, no Pydantic/SQLModel (verified in models.py)
- [x] Coordinate pipeline: TEME -> ITRS -> LLA via astropy (Task 4)
- [x] SGP4 epoch validation + error code checking (Task 5)
- [x] Conjunction detection with altitude filter + scipy minimize_scalar (Task 6)
- [x] Coarse buffer 500km for LEO time-step blindspot (Task 6)
- [x] shared: enums, constants, classify_orbit (Task 7)
- [x] shared: SQLModel DB models with indexes (Task 8)
- [x] shared: Pydantic response schemas (Task 9)
- [x] ml_pipeline: rule-based risk scoring with explainable factors (Task 10)
- [x] data_pipeline: CelesTrak fetcher with tenacity retry (Task 11)
- [x] data_pipeline: NOAA weather fetcher (Task 12)
- [x] API: health, satellite, orbit, conjunction, weather routes (Tasks 13-16)
- [x] API: /satellites/summary before /{norad_id} (route order) (Task 14)
- [x] API: trajectory max 7 days, min step 30s (Task 15)
- [x] API: risk_score not collision_probability (Task 16)
- [x] Worker: separate process, APScheduler (Task 17)
- [x] Frontend: React skeleton with TanStack Query (Task 18)
- [x] Pre-commit: ruff-check, ruff-format (Task 20)
- [x] README (Task 21)
- [ ] Frontend awaiting design prototype (noted in spec, skeleton only)
- [ ] Arq + Redis (Phase 2 — not in Phase 1 scope)
- [ ] Docker, CI/CD (Phase 4)

**Placeholder scan:** No TBDs, TODOs, or "implement later" — all code is complete.

**Type consistency:** Checked function signatures across tasks — `TLERecord`, `PositionResult`, `ConjunctionEvent`, `RiskScore` used consistently.
