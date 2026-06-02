# OrbitGuard

Physics-informed space object tracking, conjunction screening, and risk intelligence system built with Python, FastAPI, orbital mechanics, data pipelines, and a React dashboard.

OrbitGuard is a portfolio project designed to show end-to-end analytical engineering: real space data ingestion, physics-based orbit propagation, close-approach detection, transparent risk scoring, API design, frontend data visualization, and a realistic ML roadmap.

> Important: this is an educational and portfolio system, not an operational collision-avoidance product.

## Project Snapshot

| Area | Status |
| --- | --- |
| Monorepo architecture | Complete |
| TLE ingestion from CelesTrak | Complete, with offline fallback |
| NOAA space-weather ingestion | Complete |
| SGP4 orbit propagation | Complete |
| TEME -> ITRS -> latitude/longitude/altitude transforms | Complete |
| Pairwise conjunction screening | Complete |
| Rule-based conjunction risk scoring | Complete |
| FastAPI backend | Complete |
| React dashboard wired to live API | Complete, with mock fallback |
| Batch orbit position endpoint | Complete |
| Phase 2 ML plan | Complete and corrected |
| XGBoost/Isolation Forest implementation | In progress / next workstream |
| Docker/CI/CD/deployment | Planned |

## Why This Project Matters

Modern satellite operations depend on monitoring thousands of active satellites and debris objects. OrbitGuard demonstrates how an analyst or data engineer can combine:

- live external data ingestion
- time-series and orbital data processing
- physics-informed analytics
- risk scoring and alert prioritization
- API-backed dashboarding
- ML planning with leakage-aware evaluation

For analyst roles, the project highlights practical skills in data cleaning, feature engineering, model framing, data validation, visualization, and explaining limitations honestly.

## What Has Been Built

### 1. Physics Core: `packages/orbit_engine`

Implemented:

- TLE parsing and validation
- SGP4 propagation
- UTC-aware datetime handling
- TEME position and velocity propagation
- TEME -> ITRS -> LLA coordinate conversion
- pairwise conjunction screening
- close-approach/TCA refinement
- self-comparison guard
- stale/invalid propagation handling

The orbit engine is intentionally pure: no database models, no Pydantic schemas, and no API dependencies.

### 2. Data Pipeline: `packages/data_pipeline`

Implemented:

- CelesTrak satellite TLE fetcher
- bundled offline sample TLE fallback for demos
- NOAA Kp index fetcher
- NOAA F10.7 solar flux ingestion
- retry behavior for external APIs
- transforms from source data into database rows

This means the app can still run locally even if CelesTrak blocks a request or the network is unavailable.

### 3. Shared Database Layer: `packages/shared`

Implemented SQLModel tables for:

- `SpaceObject`
- `TLERecordDB`
- `ConjunctionDB`
- `SpaceWeather`
- `Prediction`

Also includes shared enums, constants, and Pydantic response schemas.

### 4. Risk Scoring: `packages/ml_pipeline`

Currently implemented:

- transparent rule-based risk scoring
- weighted risk factors:
  - miss distance
  - relative velocity
  - object type
  - altitude regime
  - BSTAR drag proxy
  - urgency/time to TCA

The current system uses `risk_score`, not `collision_probability`, because public TLE data does not include the covariance data needed for real collision probability.

### 5. Backend API: `apps/api`

Implemented FastAPI routes:

- `GET /api/v1/health`
- `GET /api/v1/health/ready`
- `GET /api/v1/satellites`
- `GET /api/v1/satellites/summary`
- `GET /api/v1/satellites/{norad_id}`
- `GET /api/v1/orbits/{norad_id}/position`
- `GET /api/v1/orbits/{norad_id}/trajectory`
- `POST /api/v1/orbits/positions`
- `GET /api/v1/conjunctions`
- `GET /api/v1/conjunctions/{id}`
- `GET /api/v1/weather/current`
- `GET /api/v1/weather/history`

The batch position endpoint avoids many parallel frontend requests and returns valid positions plus per-object errors for missing, stale, or invalid TLEs.

### 6. Worker Scheduler: `apps/worker`

Implemented:

- scheduled TLE fetch
- scheduled weather fetch
- scheduled conjunction computation
- rule-based scoring wired into stored conjunction rows
- duplicate conjunction prevention
- non-blocking worker scheduling for heavier computation

### 7. Frontend Dashboard: `apps/web`

Implemented:

- React + Vite + TypeScript dashboard
- TanStack Query data hooks
- live API adapter
- graceful mock fallback
- dashboard metrics
- satellite list/detail views
- conjunction list/detail views
- space-weather display
- 3D-style globe screen using the current frontend stack

The UI uses live API data when available. If the API is offline or empty, it falls back to mock data so the demo remains presentable.

## What Is Being Implemented Next

The next workstream is Phase 2 Core ML.

The initial Phase 2 idea was an XGBoost classifier for risk level. That was corrected because training directly on the same inputs used by the rule-based scorer would create label leakage and meaningless near-perfect metrics.

The corrected Phase 2 plan is:

1. Train an XGBoost regressor to predict `miss_distance_km` from non-leaky orbital, metadata, and space-weather context features.
2. Keep rule-based scoring as the transparent risk aggregation layer.
3. Define satellite-level risk as an aggregate over that satellite's stored conjunctions.
4. Add an Isolation Forest model for unusual TLE/orbital-element changes.
5. Add model artifact metadata and MLflow local tracking.
6. Add SHAP-compatible explanations with graceful fallbacks.
7. Add API endpoints:
   - `GET /api/v1/satellites/{norad_id}/risk`
   - `GET /api/v1/satellites/{norad_id}/anomaly`
   - `GET /api/v1/conjunctions/{id}/explanation`

The detailed implementation plan is in:

```text
docs/superpowers/plans/2026-05-30-orbitguard-phase2-core-ml.md
```

## Expected Output

When running the full local demo, the expected output is:

- a live FastAPI backend at `http://localhost:8000`
- interactive API docs at `http://localhost:8000/docs`
- a React dashboard at `http://localhost:3000`
- satellite catalog records loaded from live or bundled TLE data
- current or fallback space-weather records
- computed close-approach/conjunction rows
- risk levels such as `LOW`, `MEDIUM`, `HIGH`, and `CRITICAL`
- batch orbit position responses for visible satellites
- frontend views that continue working even when live APIs fail

Example batch position request:

```http
POST /api/v1/orbits/positions
Content-Type: application/json

{
  "norad_ids": [25544, 90001, 90002],
  "at": "2026-05-30T07:00:00Z"
}
```

Expected response shape:

```json
{
  "positions": [
    {
      "norad_id": 25544,
      "timestamp": "2026-05-30T07:00:00Z",
      "latitude_deg": 12.34,
      "longitude_deg": 77.59,
      "altitude_km": 420.5
    }
  ],
  "errors": [
    {
      "norad_id": 90001,
      "status_code": 404,
      "detail": "No TLE found"
    }
  ]
}
```

## Architecture

```text
apps/
  api/             FastAPI backend
  worker/          APScheduler ETL and conjunction jobs
  web/             React dashboard

packages/
  orbit_engine/    Pure orbital mechanics
  data_pipeline/   CelesTrak and NOAA ingestion
  ml_pipeline/     Rule-based scoring now, ML models next
  shared/          Database models, schemas, constants

docs/
  HANDOFF.md       Project status and roadmap
  superpowers/     Specs and implementation plans
```

## Data Sources

| Source | Used For |
| --- | --- |
| CelesTrak | Satellite TLE / GP orbital data |
| Bundled sample TLE file | Offline local demo fallback |
| NOAA SWPC | Kp geomagnetic index and F10.7 solar flux |

Future optional sources:

- Space-Track for deeper historical TLE data
- CDM-style data if available for more realistic conjunction analysis

## Tech Stack

### Backend and Data

- Python 3.11+
- FastAPI
- SQLModel
- SQLite for local development
- PostgreSQL-ready database configuration
- APScheduler
- httpx
- tenacity
- pytest
- ruff
- mypy

### Orbital Mechanics

- sgp4
- astropy
- scipy
- numpy

### Frontend

- React 19
- Vite
- TypeScript
- Tailwind CSS
- TanStack Query
- Axios
- Zustand
- lucide-react

### ML Roadmap

- scikit-learn
- XGBoost
- Isolation Forest
- MLflow
- SHAP

## Quick Start

### Prerequisites

- Python 3.11+
- uv
- pnpm

### Install

```bash
uv sync --all-packages
cd apps/web && pnpm install && cd ../..
cp .env.example .env
```

### Run Local Demo

```bash
# Create tables, load TLE data, compute conjunctions
make seed

# Terminal 1: API
make dev-api

# Terminal 2: worker
make dev-worker

# Terminal 3: frontend
make dev-web
```

Local URLs:

- API docs: `http://localhost:8000/docs`
- Frontend: `http://localhost:3000`

## Verification

Common checks:

```bash
make test
uv run pytest -q
make lint
uv run bandit -r apps packages -q
cd apps/web && pnpm test && pnpm lint && pnpm build
```

Recent quality gates before this repository export:

- backend unit tests passing
- mypy strict enabled in the lint gate
- ruff clean
- frontend Vitest/ESLint/build passing after API wiring
- Bandit security scan clean after config hardening

## Analyst Skills Demonstrated

- data ingestion from external APIs
- offline fallback design
- data validation and transformation
- feature framing for ML without leakage
- time-series/orbital-data reasoning
- risk scoring and prioritization
- API-backed dashboarding
- explainable outputs
- testing and quality gates
- documentation and project handoff writing

## Current Limitations

- Public TLE data is not enough to calculate true collision probability.
- The current risk score is a transparent heuristic, not an operational safety metric.
- The CesiumJS globe is planned, but the current frontend uses the existing React visualization stack.
- Phase 2 ML is planned and specified, but not yet fully implemented.
- Docker, CI/CD, and hosted deployment are planned for a later phase.

## Roadmap

| Phase | Scope | Status |
| --- | --- | --- |
| Phase 1 | Orbit engine, ETL, DB, API, worker, rule-based scoring, dashboard | Done |
| Phase 1 hardening | mypy, fallback seed data, scheduled conjunction job, frontend live API wiring | Done |
| Phase 2 | XGBoost miss-distance regression, Isolation Forest, MLflow, SHAP explanations | In progress |
| Phase 3 | LSTM residual correction, Monte Carlo sensitivity, CesiumJS dashboard | Planned |
| Phase 4 | Docker, CI/CD, deployment | Planned |

## Repository Notes

This repository is intended as a public portfolio project. It is written to be honest about what is implemented today and what is planned next. The goal is to show practical analytical engineering, not to overstate operational space-safety capabilities.
