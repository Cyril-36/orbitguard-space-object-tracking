# OrbitGuard — Session Handoff & Roadmap

**Read this first.** It tells a fresh session exactly where the project stands and how to
continue. Everything below is self-contained — you do not need any prior chat context.

Repo: `/Users/cyril/Desktop/Suresh cv` · git branch `main` (local, no remote yet).

---

## How to resume (workflow)

This project is built with the **superpowers** skills:
- `superpowers:writing-plans` — turn a spec section into a detailed, TDD, bite-sized plan at `docs/superpowers/plans/`.
- `superpowers:subagent-driven-development` — execute a plan task-by-task with a fresh subagent per task + review. **Use this to implement.**

Model guidance for subagents: trivial/verbatim files → Haiku; integration/multi-file → Sonnet; design/review → most capable.

Key conventions already established (keep them):
- **uv workspace.** Run Python via `uv run`. Tests: `uv run pytest -q` (excludes `live`/`slow` by default). pytest lives in the root `dev` dependency group — `uv run pytest` MUST use the workspace venv (`.venv/bin/pytest`), not a global one.
- **orbit_engine is pure** — no Pydantic / SQLModel / shared imports. Dataclasses only.
- Imports: `func` and `Index` come from **sqlalchemy**, not sqlmodel. In-memory SQLite tests need `poolclass=StaticPool`.
- TLE test fixture is the **canonical Vallado ISS TLE** (epoch 2008-09-20); all propagation tests are epoch-relative.
- Use `risk_score`, never `collision_probability`.
- Frontend lives in `apps/web` (Vite + React 18 + TS + Tailwind v4); verify with `pnpm build` (strict TS).
- Conventional commits; commit per task; `.env`/`mlruns/`/`node_modules/`/`*.db*` are gitignored.

Reference docs:
- Full design spec (all phases): `docs/superpowers/specs/2026-05-29-orbitguard-design.md`
- Phase 1 implementation plan (done): `docs/superpowers/plans/2026-05-29-orbitguard-phase1.md`

---

## Current state (DONE)

**Phase 1 backend — complete, 63 tests passing, ruff clean.**
- `packages/orbit_engine` — TLE parser, SGP4 propagator (epoch validation + error codes), TEME→ITRS→LLA (astropy), conjunction detection (altitude filter + scipy `minimize_scalar` TCA refinement). 38 tests.
- `packages/shared` — SQLModel engine (SQLite dev / Postgres prod), models (SpaceObject, TLERecordDB, ConjunctionDB, SpaceWeather, Prediction) with indexes, Pydantic response schemas, enums/constants.
- `packages/ml_pipeline` — `scoring/rule_based.py` (weighted risk score + explainable factors).
- `packages/data_pipeline` — CelesTrak fetcher (tenacity retry), NOAA space-weather fetcher, TLE→DB transforms.
- `apps/api` — FastAPI: `/api/v1/health[/ready]`, `/satellites[/summary,/{id}]`, `/orbits/{id}/position|trajectory`, `/conjunctions[/{id}]`, `/weather/current|history`.
- `apps/worker` — APScheduler ETL (fetch TLEs 8h, weather 3h), dedup by (norad_id, epoch).

**Frontend design — fully ported & building.** `apps/web` is the "scientific mission-control" console:
- 5 themes, design tokens + component CSS, app shell (nav/header/global-search/space-weather chip/toasts/Tweaks panel), state-based nav.
- Screens: Dashboard, Satellites (+detail), Conjunctions (+detail w/ explainability + sensitivity), Settings.
- Canvas 3D globe hero (`components/Globe.tsx` + `screens/GlobeScreen.tsx`) with glass overlay panels + time scrubber.
- Offline dark boot loader (`components/BootLoader.tsx`, d3-geo + world-atlas).
- **All screens currently render MOCK data** from `src/lib/mockData.ts` (so it's a complete offline demo). Data access is isolated there for easy swap.

Run locally:
```bash
# backend
uv sync --all-packages
make dev-api        # http://localhost:8000/docs
make dev-worker     # ETL (note: CelesTrak may 403 some IPs/user-agents — see caveat below)
# frontend
cd apps/web && pnpm install && pnpm dev   # http://localhost:3000
```

---

## Workstream 0 — Phase 1 hardening (reach 9/10)

An external review rated Phase 1 ~8.2/10. These gaps are **verified against the repo** and are
the cheapest path to 9/10. Do these first; several unblock Workstreams A–D.

1. **Enforce + fix mypy strict.** `[tool.mypy] strict=true` exists but nothing runs it
   (`make lint` and pre-commit only run ruff). `uv run mypy packages apps tests` currently
   reports ~137 errors (mostly missing test annotations + a `sqlmodel` stub/venv-resolution
   gap). Fix: ensure mypy runs in the workspace venv (add `mypy` to the root `dev` group),
   add per-test type annotations (or scope mypy to `packages apps` and relax `tests`), resolve
   the sqlmodel import (it ships `py.typed`; confirm it's installed in the env mypy uses).
   Then add mypy to `make lint` and the pre-commit hooks so it stays green.
2. **Scheduled conjunction job (wire the scorer end-to-end).** The worker only fetches TLEs +
   weather; nothing populates `ConjunctionDB`. Add `compute_and_store_conjunctions` to
   `apps/worker/src/worker/main.py`: load recent catalog TLEs, run `orbit_engine.screen_pairwise`
   over a sensible candidate set, score each event with `ml_pipeline.scoring.rule_based.compute_rule_based_risk`,
   and upsert into `ConjunctionDB` (dedup by primary/secondary/tca). Schedule it (e.g. every 12h)
   after a TLE fetch. This makes `/conjunctions` return real data and connects the rule-based scorer.
3. **`screen_pairwise` self-comparison guard.** In `packages/orbit_engine/src/orbit_engine/conjunction.py`,
   skip pairs where `secondary.norad_id == primary.norad_id`. NOTE: the unit test
   `test_identical_tle_detects_conjunction` currently relies on self-screening (miss≈0) — update it
   to screen two *distinct* objects, or add an explicit `allow_self=False` param and keep a dedicated
   test for the degenerate case.
4. **CelesTrak fallback / offline seed.** CelesTrak may HTTP 403 some IPs/user-agents. Bundle a
   small sample `*.tle` file in `data_pipeline` and have the fetcher fall back to it on
   403/network error. This also gives Workstream A an offline `make seed`.
5. **Frontend status (correct the record).** The design is fully ported (not a skeleton). Remaining
   frontend gaps are: (a) wire live API — Workstream A; (b) optional CesiumJS globe swap — Workstream A optional.
6. **Docker + CI** — Workstream D (also raises the production-readiness score).

---

## Workstream A — Wire the frontend to the live API

**Goal:** screens read real data from the FastAPI backend, falling back to mock data when the
DB is empty or the API is unreachable (so the demo never breaks).

What exists: `apps/web/src/services/api.ts` (axios client) + `src/hooks/useSatellites.ts` (TanStack Query). The backend endpoints listed above are live. `lib/mockData.ts` is the single data seam.

Suggested steps (have a session write a plan, then execute):
1. Add a small seed script/endpoint or `make seed` that inserts a few hundred SpaceObjects + TLEs (from a bundled sample TLE file, since live CelesTrak may 403) and computes a handful of conjunctions, so the API returns non-empty data offline.
2. Expand `services/api.ts` typed methods to cover: summary, satellites (paginated/filter/search), satellite detail, conjunctions (filter), conjunction detail, weather current/history, orbit position/trajectory (+ CZML later).
3. Add TanStack Query hooks per resource with `staleTime`/`refetchInterval`; wire Dashboard, Satellites, Conjunctions, Settings to them. Keep `mockData` as the typed fallback: if a query errors or returns empty, render mock so the UI stays populated. Map API enum casing (PAYLOAD/LEO) to the design's labels.
4. Loading skeletons + error states are already designed (`primitives.tsx`) — use them.
5. Verify `pnpm build` + manual check against a running API.

Backend gaps this surfaces (small, add as needed): per-object risk/anomaly endpoints, a CZML endpoint for the globe, and a job/screening endpoint (currently the "Run screening" button is a simulated toast).

**Optional follow-ups in this workstream:** swap the canvas globe for CesiumJS/Resium (spec §6/§8); add `/orbits/czml` batch endpoint; add a real async job queue (Arq + Redis) for screening (spec §4.3/§7).

---

## Workstream B — Phase 2 (Core ML)

Source of truth: **spec §6 "Phase 2" + §7**. Generate a plan with `writing-plans`, then execute with `subagent-driven-development`.

Scope:
- **XGBoost risk classifier** — reframed as a SURROGATE for the rule-based score (or regression on miss distance). NOT collision truth. Use `sample_weight` (not `scale_pos_weight`); NO SMOTE; time/object-aware validation (train earlier windows, validate later; group-split by object pair).
- **Feature engineering** — orbital + time + metadata + physically-meaningful space-weather features (`f10_7*bstar`, `altitude*f10_7`, `kp_index*hours_since_tle_epoch`).
- **Isolation Forest** anomaly detection on consecutive-TLE orbital-element deltas; `contamination` configurable.
- **MLflow** local tracking (`mlruns/`), model aliases `production`/`staging`; model-info + (later) hot-reload in the API.
- **ml_pipeline split**: `inference` (light, API uses) vs `training` (heavy). API installs `ml_pipeline[inference]`.
- **Metrics**: macro-F1, per-class recall, PR-AUC, Brier/calibration (XGBoost); precision@k (anomaly).
- Wire API: `/satellites/{id}/risk`, `/satellites/{id}/anomaly`, replace/augment rule-based scores in `conjunctions`.

Dependencies to add to `ml_pipeline` extras: `xgboost`, `scikit-learn` (inference); `+ mlflow`, `shap`, `optuna` (training).

---

## Workstream C — Phase 3 (Advanced ML + full dashboard)

Source of truth: **spec §6 "Phase 3"**.

Scope:
- **LSTM residual correction** of SGP4 error. CRITICAL details: handle irregular TLE epochs (resample to 6h or pass Δt as a feature); predict in **RTN frame** (radial/along-track/cross-track), not raw TEME; target = "residual vs future TLE-derived state". Progression: persistence baseline → XGBoost residual regressor → LSTM. Metrics: RMSE/MAE by horizon (6/12/24/48h, 7d) per RTN axis.
- **Monte Carlo sensitivity analysis** — perturb the Cartesian state vector (propagate TLE→Cartesian FIRST, then perturb), NOT raw TLE elements. Label as "sensitivity analysis", NOT collision probability. Heavy → run in a worker; persist arrays to DB, reference id only in cache.
- **SHAP** explainability for the risk model → feeds the conjunction-detail "risk drivers" chart.
- **Model drift monitoring** — KS test on feature distributions, F10.7-range checks, catalog churn; log as MLflow "data drift" metrics.
- Wire the dashboard's explainability + sensitivity views to real model output (replace the mock `factorsFor`/`sensitivity`).

---

## Workstream D — Phase 4 (DevOps / deploy), when ready

Spec §9. Docker Compose (api/worker/compute/redis/db/mlflow), health checks, pinned images, GitHub Actions CI (lint→test→build→e2e; live tests `@pytest.mark.live` nightly only), free-tier "demo mode" deploy (Vercel/Cloudflare Pages + one Render web service + Neon + Upstash; worker/compute local or manual). Cold-start loading UX already exists (the boot loader).

---

## Caveats to remember
- **CelesTrak 403**: the public API may reject some IPs/user-agents. Don't treat the live test failing as a code bug; bundle a sample TLE file for offline seeding/demo.
- **astropy IERS**: first coordinate transform may fetch IERS data; for Docker/CI, bundle `finals2000A.all` and set `astropy.utils.iers.conf.auto_download = False` (see spec §5.3).
- Frontend strict TS (`noUnusedLocals` etc.) — builds must stay clean.
