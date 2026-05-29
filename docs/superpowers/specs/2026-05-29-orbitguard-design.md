# OrbitGuard: Physics-Informed Space Object Tracking & Collision Risk Intelligence System

**Date:** 2026-05-29
**Status:** Approved for Implementation
**Author:** Suresh + Claude

---

## 1. Project Overview

OrbitGuard is a professional-grade system that tracks space objects (satellites, debris, rocket bodies), predicts orbital trajectories using SGP4 physics corrected by ML, detects conjunction (close approach) events, and scores collision risk — all presented through an interactive 3D globe dashboard.

**Goals:**
- Portfolio centerpiece for ML + systems engineering roles
- Deep learning through building (not just consuming tutorials)
- Deployable demo with a shareable link

**Non-goals:**
- Production space situational awareness (no real operational use)
- Real-time collision avoidance (no maneuver planning)

---

## 2. Architecture: Modular Monorepo

```
orbitguard/
├── apps/
│   ├── api/              # FastAPI server
│   ├── web/              # React + Vite + Resium
│   └── worker/           # Standalone ETL scheduler + Arq compute worker
├── packages/
│   ├── orbit_engine/     # Pure physics (SGP4, conjunction, coordinates)
│   ├── data_pipeline/    # ETL sources, transforms
│   ├── ml_pipeline/      # Models, training, inference
│   └── shared/           # SQLModel, schemas, constants
├── tests/
│   ├── unit/
│   ├── integration/
│   └── e2e/
├── docker/
├── docs/
├── .github/workflows/
├── pyproject.toml        # Root: uv workspace declaration
├── docker-compose.yml    # At root for docker compose up
├── Makefile
└── README.md
```

**Module dependency rules:**
- `orbit_engine` is PURE: plain `@dataclass`, no Pydantic, no SQLModel, no `shared` imports. Dependencies: `sgp4`, `astropy`, `numpy` only.
- `shared` holds DB models (SQLModel), Pydantic schemas, constants.
- `data_pipeline`, `ml_pipeline`, `apps/api` all depend on `orbit_engine` + `shared`.
- `ml_pipeline` split into `inference` (lightweight, used by API) and `training` (heavy, used by compute worker only).

**uv workspace:** Each sub-package has its own `pyproject.toml`. Root declares workspace members. Imports: `from orbit_engine.propagator import ...`, `from shared.database.models import ...`.

---

## 3. Tech Stack

| Layer | Technology |
|-------|-----------|
| Language | Python 3.11+ (backend), TypeScript strict (frontend) |
| Backend API | FastAPI + Uvicorn |
| Frontend | React 18 + Vite + TailwindCSS (dark default) |
| 3D Globe | CesiumJS via Resium |
| Database | SQLite (dev) / PostgreSQL (prod) via SQLModel + Alembic |
| Orbital Mechanics | `sgp4`, `astropy`, `skyfield` |
| ML/DL | scikit-learn, XGBoost, PyTorch (LSTM) — phased |
| Explainability | SHAP, sensitivity-based Monte Carlo |
| Experiment Tracking | MLflow (local `mlruns/`, DB-backed for prod) |
| Job Queue | Arq + Redis |
| Data Pipeline | APScheduler, httpx (async), tenacity (retries) |
| Server State | TanStack Query v5 |
| UI State | Zustand (selected satellite, filters, playback, panels only) |
| Charts | Recharts (dashboard), Plotly.js only if scientific 3D needed |
| Icons | lucide-react |
| Testing | Pytest + pytest-cov (backend), Vitest (frontend), Playwright (E2E) |
| Quality | ruff, mypy/pyright, pre-commit, ESLint + Prettier |
| Containerization | Docker + Docker Compose |
| CI/CD | GitHub Actions |
| Package Managers | uv (Python), pnpm (frontend) |

---

## 4. Data Architecture

### 4.1 Data Sources

| Source | What | Frequency | Auth |
|--------|------|-----------|------|
| CelesTrak GP | Current TLE/GP data (~30k objects) | Every 8h | No |
| Space-Track API | Historical TLEs, decay predictions, CDMs | On demand | Yes (free) |
| NOAA SWPC | Solar flux (F10.7), Kp index, geomagnetic storms | Every 3h | No |
| UCS Satellite DB | Satellite metadata (operator, purpose, launch) | Static CSV | No |

**MVP order:** CelesTrak + NOAA first. Space-Track second (needs account + rate-limit handling). NASA NEO is a future extension only.

### 4.2 Database Schema

**Tables:** `space_objects`, `tle_records`, `conjunctions`, `space_weather`, `predictions`

**Key enums:**
- `object_type`: PAYLOAD, ROCKET_BODY, DEBRIS, UNKNOWN
- `orbit_class`: LEO, MEO, GEO, HEO, SSO
- `risk_level`: LOW, MEDIUM, HIGH, CRITICAL
- `prediction_type`: POSITION, RISK_SCORE, ANOMALY

**Required indexes:**
- `space_objects.norad_id`
- `tle_records.norad_id + epoch`
- `conjunctions.primary_norad_id + secondary_norad_id + tca`
- `predictions.norad_id + prediction_type`

### 4.3 Data Flow

```
WORKER (APScheduler — ETL only)
  CelesTrak / Space-Track / NOAA --> Fetchers --> Transforms --> DB
                                                                |
                    ┌───────────────────────────────────────────┤
                    |                                           |
              FastAPI API                              COMPUTE WORKER
              (light queries)                          (Arq + Redis)
              - single sat position (def route)        - fleet SGP4
              - TLE lookup                             - Monte Carlo
              - recent conjunctions                    - LSTM batch
              - enqueue heavy jobs -----> Redis -----> - conjunction screening
              - read job results <------ Redis <------ - ML training
                    |
                    | JSON
                    v
              React + Resium (TanStack Query)
```

**API route classification:**
- Light sync (`def` routes): single satellite position, TLE lookup, DB reads
- Light compute (`def` routes): single SGP4 propagation (<50ms)
- Heavy compute (Arq job): fleet screening, Monte Carlo, LSTM inference, ML training
- Job lifecycle: `POST` returns `job_id` + `202 Accepted`, client polls `GET /jobs/{job_id}`

**Arq configuration:**
- `max_jobs=1` per compute container, scale horizontally (`docker compose up --scale compute=2`)
- `ProcessPoolExecutor` inside jobs for embarrassingly parallel work (Monte Carlo)
- Redis TTL: 24h on job results
- Heavy payloads written to DB, only reference ID in Redis
- Jobs receive IDs, not large data — worker fetches from DB
- Per-job `_timeout` for training jobs (up to 3600s)
- Worker checks Redis cancellation flag periodically for graceful cancel

**ETL Worker:**
- Separate process from API (`python -m worker.main`)
- Retry logic via `tenacity` for external API calls
- Jobs: `fetch_celestrak_tle` (8h), `fetch_space_weather` (3h), `compute_conjunctions` (12h, enqueues to Arq), `cleanup_old_records` (daily, prune >90 days)

**DB connection pooling (Neon prod):**
```python
engine = create_engine(DATABASE_URL, pool_size=2, max_overflow=0, pool_pre_ping=True)
```

---

## 5. Orbit Engine (Pure Physics)

### 5.1 Module Boundary

- Pure Python `@dataclass` (frozen=True) — no Pydantic, no SQLModel, no shared imports
- Dependencies: `sgp4`, `astropy`, `numpy` only
- Input: TLE strings, timestamps, config params
- Output: dataclass results
- Consuming layers convert physics outputs to DB records

### 5.2 Core Dataclasses

- `TLERecord`: parsed TLE fields including `bstar` drag term
- `PositionResult`: TEME position/velocity + ITRS position + LLA (lat/lon/alt) + `bstar` in metadata for ML
- `ConjunctionEvent`: primary/secondary objects, TCA, miss distance, relative velocity
- `PropagationWindow`: start, end, step_seconds

### 5.3 Coordinate Pipeline

```
SGP4 --> TEME (raw output frame)
  --> astropy: TEME -> ITRS rotation (requires IERS Earth orientation data)
    --> WGS84 geodetic conversion
      --> LLA (what Cesium needs)
```

**Critical notes:**
- TEME, not generic "ECI" — scientific precision matters
- All `datetime` must be UTC-aware, internally use `astropy.time.Time`
- IERS data: bundle `finals2000A.all` in Docker, set `astropy.utils.iers.conf.auto_download = False`
- Consider `skyfield` as lighter alternative for transforms (bundles own ephemeris)

### 5.4 Propagator

- `propagate_single(tle, at)`: one satellite, one timestamp
- `propagate_window(tle, window)`: one satellite across time window
- `propagate_batch(tles, at)`: fleet snapshot (CPU-bound, use `ProcessPoolExecutor` in Arq jobs)
- **SGP4 epoch validity:** validate `|timestamp - tle.epoch| < max_propagation_hours` (48-72h LEO, longer GEO). Raise `PropagationValidityError` if exceeded.
- **SGP4 error codes:** check `error_code != 0` after every propagation. Handle decayed orbits.
- **Performance:** use numpy `(n,3)` arrays internally for batch propagation, convert to dataclasses at API boundary only. Do not overstate performance — "benchmark required."

### 5.5 Conjunction Detection

**Screening strategy (coarse to fine):**

1. **Altitude band filter:** compare apogee/perigee. Non-overlapping orbits skipped (~90% eliminated).
2. **Spatial grid binning:** hash objects into RAAN x mean anomaly bins. Only compare same/adjacent bins. Drops pairs by 1-2 orders of magnitude more.
3. **Time-step screening (60s steps):** propagate remaining pairs. **Critical LEO fix:** at 14-15 km/s relative velocity, 60s = 900km gap. Check distance derivative sign change within each interval OR use 200-500km coarse buffer. Detect ALL timesteps below threshold per pair (multiple conjunctions possible).
4. **TCA refinement:** use `scipy.optimize.minimize_scalar(..., method="bounded")` on distance function for each contiguous sub-window. NOT bisection (distance is not monotonic).

**Frame consistency:** all distance math in TEME Cartesian (`np.linalg.norm`). Convert to ITRS/LLA for display only.

**Output:** `list[ConjunctionEvent]` — multiple events per pair allowed.

**Wording:** output `conjunction_risk_score`, NOT `collision_probability` (no covariance data).

### 5.6 Testing

- Vallado SGP4 test vectors for unit tests (`@pytest.mark.unit`)
- Heavens-Above / NASA Horizons as `@pytest.mark.integration` only
- Known conjunction events from Space-Track CDM archive
- Astropy coordinate transforms as reference
- IERS offline config for deterministic CI tests

---

## 6. ML Pipeline (Phased)

### Phase 1: Rule-Based Risk Scoring (No ML)

Ships first. Gives the dashboard meaningful data before any model is trained.

**Weighted scoring factors:**
- `miss_distance_km` (inverse, weight 0.35)
- `relative_velocity_km_s` (direct, weight 0.25)
- `object_types` (DEBRIS penalty, weight 0.15)
- `altitude_regime` (LEO congestion, weight 0.10)
- `bstar_drag` (high drag = decaying, weight 0.10)
- `time_to_tca` (urgency, weight 0.05)

**Risk levels:** LOW (0-0.3), MEDIUM (0.3-0.6), HIGH (0.6-0.8), CRITICAL (0.8-1.0)

### Phase 2: XGBoost Risk Classifier + Isolation Forest

**XGBoost — reframed problem (critical):**
- NOT predicting actual collision (zero positive examples in public data)
- Training as **surrogate model** that predicts rule-based risk level from features available before conjunction is computed
- Alternative: **regression on miss distance** directly
- Target: operational threat classification — "will this alert persist as high-risk when better tracking arrives?"
- Use `sample_weight` (not `scale_pos_weight`) for multi-class `multi:softprob`
- NO SMOTE — creates physically impossible orbital combinations. Use class weights, stratified sampling, threshold tuning, per-class metrics
- **Time/object-aware validation:** train on earlier windows, validate on later. Group split by object pair.

**Feature engineering:**
- Orbital: miss_distance, relative_velocity, altitudes, eccentricities, inclinations, bstars, regime match
- Time: hours_to_tca, TLE ages (staleness = uncertainty)
- Metadata: object types (encoded), RCS sizes (encoded)
- Space weather (physically meaningful derived features):
  - `f10_7 * bstar` (actual drag perturbation proxy)
  - `altitude * f10_7` (LEO more sensitive)
  - `kp_index * hours_since_tle_epoch` (storm impact grows with propagation time)
- Derived: closing_speed_ratio, altitude_difference, combined_bstar, tle_staleness_max

**Isolation Forest anomaly detection:**
- Features: time-series of orbital element deltas between consecutive TLEs
- `contamination` parameter: configurable, default 0.05, not hardcoded
- Detects: satellite maneuvers, unexpected drag, TLE fitting residual spikes

**Metrics:**
- XGBoost: macro F1, per-class recall, PR-AUC, calibration/Brier score
- Anomaly: precision@k, reviewed anomaly examples

### Phase 3: LSTM Residual Correction + SHAP + Monte Carlo

**LSTM residual predictor:**
- SGP4 accuracy degrades over time. LSTM predicts the error (residual) to correct it.
- `corrected_position = sgp4_position + lstm_predicted_residual`
- **Irregular TLE epochs (critical):** TLEs are NOT uniform. Resample to standard 6h intervals, OR pass elapsed dt as explicit input feature. Never assume uniform time steps.
- **Residual frame:** predict in RTN (Radial, Transverse, Normal), NOT raw TEME Cartesian. Along-track error dominates — consider single-output first.
- **Target wording:** "residual relative to future TLE-derived state estimates" — not "actual observed position"
- **Progression:** baseline persistence model -> XGBoost residual regressor -> LSTM/Transformer as upgrade
- **Metrics:** RMSE/MAE by horizon (6h, 12h, 24h, 48h, 7d), per RTN axis

**SHAP explainability:**
- SHAP waterfall for each conjunction: which features drive the risk prediction
- Global feature importance across all predictions
- Dashboard: sorted horizontal diverging bar chart (red = increases risk, blue = decreases)

**Monte Carlo uncertainty analysis:**
- **Caveat (critical):** this is **sensitivity-based Monte Carlo** (perturbing within TLE precision bounds), NOT formal covariance propagation. Without covariance matrices, this is uncertainty sensitivity analysis, not rigorous UQ.
- **TLE perturbation trap:** propagate TLE to Cartesian state vector FIRST, then perturb position/velocity, then propagate forward. Never perturb raw TLE/Brouwer mean elements directly.
- Heavy compute: runs in Arq compute worker
- Result arrays written to DB, only reference ID in Redis
- Metrics: distribution summaries, sensitivity to sigma assumptions

**Model drift monitoring:**
- Track feature distribution drift (KS test vs training set)
- Trigger retraining when F10.7 exceeds training range
- Track catalog churn (new launches, decayed objects)
- Log as MLflow "data drift" metrics

### ml_pipeline package split

```
ml_pipeline/
  inference/      # Lightweight — loaded by API
  training/       # Heavy (PyTorch, MLflow, SHAP) — compute worker only
  features/       # Shared by both
  explainability/ # Phase 3 — compute worker
  scoring/        # Phase 1 rule-based (no deps)
```

**pyproject.toml extras:**
- `ml_pipeline[inference]`: xgboost, scikit-learn, numpy
- `ml_pipeline[training]`: + torch, mlflow, shap, optuna

**MLflow:** local `mlruns/` for dev. Model aliases: `production`/`staging`. DB-backed server for shared/prod use.

---

## 7. API Design

### 7.1 Route Table

**Satellites:**
| Method | Path | Type |
|--------|------|------|
| GET | `/api/v1/satellites` | sync — paginated, filterable |
| GET | `/api/v1/satellites/summary` | sync — catalog stats |
| GET | `/api/v1/satellites/{norad_id}` | sync — details + latest TLE |
| GET | `/api/v1/satellites/{norad_id}/tle-history` | sync — paginated |
| GET | `/api/v1/satellites/{norad_id}/risk` | sync — latest risk score |
| GET | `/api/v1/satellites/{norad_id}/anomaly` | sync — anomaly score + history |

**Orbits:**
| Method | Path | Type |
|--------|------|------|
| GET | `/api/v1/orbits/{norad_id}/position` | sync — single SGP4 |
| GET | `/api/v1/orbits/{norad_id}/trajectory` | sync — max 7 days, min step 30s |
| GET | `/api/v1/orbits/{norad_id}/czml` | sync — single satellite CZML |
| POST | `/api/v1/orbits/czml` | Arq job — batch CZML, returns URL to static .czml |
| POST | `/api/v1/orbits/batch-position` | Arq job — fleet snapshot, returns `[[norad_id,lat,lon,alt],...]` |

**Conjunctions:**
| Method | Path | Type |
|--------|------|------|
| GET | `/api/v1/conjunctions` | sync — paginated, filterable |
| GET | `/api/v1/conjunctions/{id}` | sync — full details |
| GET | `/api/v1/conjunctions/{id}/explanation` | sync — SHAP values |
| GET | `/api/v1/conjunctions/{id}/monte-carlo` | sync — stored MC results |
| POST | `/api/v1/conjunctions/screen` | Arq job — 202 Accepted |
| POST | `/api/v1/conjunctions/{id}/monte-carlo` | Arq job — 202 Accepted |

**Jobs:**
| Method | Path | Type |
|--------|------|------|
| GET | `/api/v1/jobs` | async — list recent |
| GET | `/api/v1/jobs/{job_id}` | async — status + progress |
| POST | `/api/v1/jobs/{job_id}/cancel` | async — returns cancel_requested, 409 if running |

**Weather:**
| Method | Path | Type |
|--------|------|------|
| GET | `/api/v1/weather/current` | sync |
| GET | `/api/v1/weather/history` | sync |

**Health:**
| Method | Path | Type |
|--------|------|------|
| GET | `/api/v1/health` | async — liveness |
| GET | `/api/v1/health/ready` | async — DB + Redis + model check |

### 7.2 Response Conventions

- All responses use Pydantic schemas
- Use `risk_score` everywhere — never `collision_probability` without CDM covariance
- Status codes: 200 (success), 202 (job accepted), 404 (not found), 409 (conflict), 422 (validation)
- Consistent error format: `{ "error": { "code": "...", "message": "...", "details": {...} } }`
- Pagination: `{ "items": [...], "total": N, "page": N, "per_page": N, "total_pages": N }`
- Cache headers: `Cache-Control: max-age=3600` on catalog, `ETag` on TLE history

### 7.3 Model Hot-Reload

Background thread in `model_registry.py` checks MLflow every 5 minutes for new `production` alias. Swaps in-memory model atomically. Optional `POST /api/v1/admin/models/reload`.

---

## 8. Frontend Requirements

**Awaiting design/prototype from user.** Code will not be written until the design is provided.

Full requirements documented in 12 categories (FR-1 through FR-12):
- FR-1: General (React 18, Vite, TS strict, TanStack Query, Zustand, dark default)
- FR-2: Layout (fixed sidebar + header, collapsible, lucide-react icons)
- FR-3: Dashboard (stat cards, risk donut, alerts list, timeline chart)
- FR-4: Globe (full-bleed CesiumJS, PointPrimitiveCollection for fleet, LoD rendering, time slider, CZML batch, WebGL fallback)
- FR-5: Satellites (paginated table, filters, search)
- FR-6: Satellite Detail (position, risk, anomaly, TLE history, "view on globe")
- FR-7: Conjunctions (paginated table, "run screening" button, job toast)
- FR-8: Conjunction Detail (SHAP bar chart, Monte Carlo histogram, "sensitivity-based analysis" label)
- FR-9: Settings (data source status, model info, globe defaults, theme)
- FR-10: Global UX (toast notifications, query invalidation on job complete, error boundaries, UTC timestamps, risk color scheme)
- FR-11: Performance (30+ FPS at 2000 objects, flat array fleet data, CZML downsampling, code splitting, async Cesium load)
- FR-12: Quality (ESLint, Prettier, TS strict, Vitest for hooks/utils, Playwright for E2E)

**Key CesiumJS decisions:**
- Fleet view: `PointPrimitiveCollection` via `useEffect` (bypass React reconciliation)
- Selected satellite only: `<Entity>` + `<PathGraphics>`
- Time slider: CZML loaded once, Cesium interpolates client-side, zero per-frame API calls
- Cesium Ion token via `VITE_CESIUM_ION_TOKEN`
- WebGL context loss: fallback to 2D map + warning toast

---

## 9. DevOps, Testing & Deployment

### 9.1 Docker Compose

Services: `api`, `worker`, `compute` (scalable), `redis`, `db` (production profile), `mlflow` (optional profile), `web` (dev profile).

**Health checks required:**
```yaml
db:
  healthcheck:
    test: ["CMD-SHELL", "pg_isready -U orbitguard"]
redis:
  healthcheck:
    test: ["CMD", "redis-cli", "ping"]
```

API/Worker use `depends_on: db: condition: service_healthy`.

**Compose profiles:** `dev` profile uses SQLite (no db dependency). `production` profile uses PostgreSQL. API should NOT hard-depend on `db` unless production profile is active.

**Scaling:** `docker compose up --scale compute=2` (not `deploy.replicas`).

**Pin all images** to specific versions/digests. No `:latest` tags.

**MLflow:** custom Dockerfile (`pip install mlflow`), not `ghcr.io/mlflow/mlflow:latest` (does not exist).

### 9.2 Dockerfile Best Practices

- Multi-stage builds (build + runtime)
- uv workspace cache optimization: copy `pyproject.toml` + `uv.lock` first, install deps, then copy source
- Bundle IERS `finals2000A.all` in all Python images
- Non-root user in all containers
- `.dockerignore`: `mlruns/`, `node_modules/`, `.git/`, `__pycache__/`

### 9.3 Testing

**Markers:** `@pytest.mark.unit`, `@pytest.mark.integration`, `@pytest.mark.slow`

**Live API tests (CelesTrak/Space-Track):** `@pytest.mark.live` — manual or nightly only, never in default CI.

**Coverage:**
| Module | Target |
|--------|--------|
| orbit_engine | 90%+ |
| ml_pipeline | 80%+ |
| data_pipeline | 75%+ |
| api | 80%+ |
| frontend (hooks, utils, services) | 50%+ (Cesium excluded from Vitest, tested via Playwright E2E) |

**Database migrations:** `alembic upgrade head` runs as startup command or init container before API starts.

### 9.4 CI/CD (GitHub Actions)

Jobs: `lint` -> `test-backend` -> `test-frontend` -> `build-docker` + `e2e` (merged into single job to reuse images).

**Wait for services** before E2E: health-check loop before Playwright runs.

**Arq queue naming:** `arq:queue:compute`, `arq:queue:default` — documented now for future worker types.

### 9.5 Deployment (Demo Mode — Free Tier)

| Service | Platform | Notes |
|---------|----------|-------|
| Frontend | Vercel or Cloudflare Pages | Static hosting, free tier has caps |
| API | Render.com (1 free web service) | Sleeps after 15min inactivity |
| Database | Neon.tech | 0.5GB storage, 100 CU-hours/month |
| Redis | Upstash | 500K commands/month |
| Worker/Compute | Disabled in demo, local-only, or manual trigger | Free tier cannot sustain multiple always-on services |

**Cold start UX:** React shows domain-themed loading spinner: "Waking up orbital telemetry gateway... This may take a minute on free-tier hosting."

**Paid/pro mode:** separate `api`, `worker`, `compute` services on Railway.app or Render paid tier.

### 9.6 Quality Tools

Pre-commit: `ruff-check`, `ruff-format`, `mypy`, `pytest` unit tests.

### 9.7 Git Workflow

- `main` (production) <- `develop` (integration) <- `feat/`, `fix/`, `refactor/`, `docs/`, `test/`
- Conventional commits

---

## 10. Implementation Phases

| Phase | Focus | ML Included |
|-------|-------|-------------|
| 1 | orbit_engine + data_pipeline + shared (DB) + basic API + skeleton frontend | None — rule-based scoring only |
| 2 | XGBoost risk classifier + Isolation Forest + MLflow + SHAP | Core ML |
| 3 | LSTM residual correction + Monte Carlo + full dashboard | Advanced ML |
| 4 | Docker + CI/CD + deployment + documentation | DevOps |

**Phase 1 is the working demo.** Everything after Phase 1 adds depth, not breadth.
