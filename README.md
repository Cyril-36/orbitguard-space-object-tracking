# OrbitGuard

Physics-Informed Space Object Tracking & Collision Risk Intelligence System.

## Quick Start

### Prerequisites
- Python 3.11+
- [uv](https://docs.astral.sh/uv/) (Python package manager)
- [pnpm](https://pnpm.io/) (Node package manager)

### Setup

```bash
# Install Python packages (all workspace members) + dev tools
uv sync --all-packages

# Install frontend deps
cd apps/web && pnpm install && cd ../..

# Copy environment config
cp .env.example .env
```

### Run

```bash
# Terminal 1: API server
make dev-api          # uvicorn on http://localhost:8000  (docs at /docs)

# Terminal 2: ETL worker (fetches satellite + weather data)
make dev-worker

# Terminal 3: Frontend
make dev-web          # Vite dev server on http://localhost:3000
```

### Test

```bash
make test             # unit tests
make test-all         # full suite with coverage
uv run pytest -q      # all tests (excludes live/slow markers by default)
uv run pytest -m live # live tests that hit real external APIs (network required)
```

## Architecture

```
apps/
  api/             FastAPI backend (satellite, orbit, conjunction, weather routes)
  worker/          ETL scheduler (CelesTrak TLEs, NOAA space weather)
  web/             React + Vite + TanStack Query skeleton (full UI pending design)
packages/
  orbit_engine/    Pure orbital mechanics — SGP4 propagation, TEME->ITRS->LLA, conjunctions
  data_pipeline/   Data fetching (CelesTrak, NOAA) and transforms
  ml_pipeline/     Risk scoring (rule-based now; XGBoost/LSTM in later phases)
  shared/          SQLModel database models, Pydantic schemas, constants
```

Managed as a **uv workspace**: each package has its own `pyproject.toml`; internal
dependencies are wired with `[tool.uv.sources] = { workspace = true }`. A single
shared virtual environment is created by `uv sync --all-packages`.

## Tech Stack

Python 3.11 · FastAPI · SQLModel · SGP4 · Astropy · APScheduler ·
React 18 · Vite · TypeScript · TailwindCSS · TanStack Query ·
pytest · ruff · pre-commit

## Database

- Dev: SQLite (`sqlite:///./orbitguard.db`, created automatically on API/worker start)
- Prod: PostgreSQL via `DATABASE_URL` (conservative pool settings for serverless tiers)

## Known Limitations (Phase 1)

- **CelesTrak access:** the public CelesTrak API may return HTTP 403 for requests
  from some IPs or without a recognized User-Agent. The live test
  (`pytest -m live`) and the ETL worker depend on outbound access to celestrak.org.
- **Frontend is a skeleton:** only a dashboard stat-card placeholder exists. The full
  UI (3D globe via CesiumJS, charts, conjunction detail) is implemented after the
  design prototype is provided.
- **ML is rule-based:** conjunction risk is scored with a transparent weighted
  heuristic. XGBoost, LSTM residual correction, SHAP, and Monte Carlo come in
  Phases 2-3.

## Project Phases

| Phase | Scope |
|-------|-------|
| 1 (done) | Monorepo, orbit engine, data pipeline, DB, API, rule-based scoring, React skeleton |
| 2 | XGBoost risk classifier, Isolation Forest anomalies, MLflow, SHAP |
| 3 | LSTM residual correction, Monte Carlo, full CesiumJS dashboard |
| 4 | Docker, CI/CD, free-tier deployment |

## License

MIT
