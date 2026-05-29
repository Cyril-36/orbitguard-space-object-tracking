# OrbitGuard Workstream 0 — Phase 1 Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Raise the Phase 1 OrbitGuard backend from ~8.2/10 to ~9/10 by closing four verified gaps: a `screen_pairwise` self-comparison guard, an offline CelesTrak fallback, a scheduled conjunction-screening job that wires the rule-based scorer into the worker, and an enforced mypy-strict lint gate.

**Architecture:** Pure-physics `orbit_engine` stays dataclass-only. The worker (`apps/worker`) gains a CPU-bound `compute_and_store_conjunctions` job that loads the newest TLE per object from the DB, screens distinct pairs, scores each event with `ml_pipeline.scoring.rule_based`, and upserts `ConjunctionDB` rows with dedup. `data_pipeline` ships a bundled, checksum-valid sample TLE file used as a fallback when CelesTrak returns 403 / a network error, which also doubles as an offline seed. mypy is scoped to `packages apps` and added to both `make lint` and pre-commit.

**Tech Stack:** Python 3.11, uv workspace, SQLModel + SQLAlchemy (SQLite dev), pytest (`uv run pytest -q`), APScheduler, tenacity/httpx, mypy strict, ruff.

---

## Conventions (from `docs/HANDOFF.md` — keep these)

- Run everything through the workspace venv: `uv run pytest -q`, `uv run mypy ...`. Never a global tool.
- `orbit_engine` is pure: dataclasses only, **no** Pydantic/SQLModel/shared imports.
- `func` and `Index` come from **sqlalchemy**, not sqlmodel; in-memory SQLite tests use `poolclass=StaticPool`.
- The canonical test TLE is the Vallado ISS TLE (epoch 2008-09-20) in `tests/conftest.py`; all propagation tests are epoch-relative.
- Use `risk_score`, never `collision_probability`.
- Conventional commits; **one commit per task**.
- Default pytest selection excludes `live`/`slow` (`addopts = "-m 'not live and not slow'"`).

## File Structure (what this plan touches)

- `packages/orbit_engine/src/orbit_engine/conjunction.py` — add `allow_self` param + self-skip guard (Task 1).
- `tests/unit/orbit_engine/test_conjunction.py` — update self-screening tests, add distinct-pair test (Task 1).
- `packages/data_pipeline/src/data_pipeline/data/sample_active.tle` — NEW bundled fallback catalog (Task 2).
- `packages/data_pipeline/src/data_pipeline/sources/celestrak.py` — add `load_sample_tles()` + fallback wiring (Task 2).
- `packages/data_pipeline/pyproject.toml` — ensure the `data/` dir ships in the wheel (Task 2).
- `tests/unit/data_pipeline/test_celestrak_fallback.py` — NEW (Task 2).
- `packages/data_pipeline/src/data_pipeline/transforms/tle_transform.py` — add `db_record_to_tle` (Task 3).
- `apps/worker/src/worker/main.py` — add `compute_and_store_conjunctions` + helpers + schedule (Task 3).
- `apps/worker/pyproject.toml` — add `orbitguard-ml-pipeline` + `orbitguard-orbit-engine` deps (Task 3).
- `tests/unit/worker/__init__.py`, `tests/unit/worker/test_conjunction_job.py` — NEW (Task 3).
- `Makefile` — add `compute-conjunctions`, `seed`, and mypy to `lint` (Tasks 3, 4).
- `pyproject.toml` — mypy module overrides + `mypy` in `dev` group (Task 4).
- `.pre-commit-config.yaml` — add local mypy hook (Task 4).

---

## Task 1: `screen_pairwise` self-comparison guard

**Files:**
- Modify: `packages/orbit_engine/src/orbit_engine/conjunction.py:86-110`
- Test: `tests/unit/orbit_engine/test_conjunction.py:40-87`

- [ ] **Step 1: Update the existing self-screening tests and add a distinct-pair test**

In `tests/unit/orbit_engine/test_conjunction.py`, add `dataclasses` import at the top (after the `from datetime import timedelta` line):

```python
import dataclasses
```

Replace the entire `class TestScreenPairwise:` block (lines 40-87) with:

```python
class TestScreenPairwise:
    def test_self_screen_skipped_by_default(self, iss_tle: TLERecord):
        """By default an object must not be screened against itself."""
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
        assert events == []

    def test_self_screen_allowed_with_flag(self, iss_tle: TLERecord):
        """The degenerate self-comparison still works when explicitly allowed."""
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
            allow_self=True,
        )
        assert len(events) >= 1
        assert events[0].miss_distance_km == pytest.approx(0.0, abs=0.01)

    def test_distinct_objects_detect_conjunction(self, iss_tle: TLERecord):
        """Two distinct objects on the same orbit detect a conjunction (miss=0)."""
        clone = dataclasses.replace(iss_tle, norad_id=99001, name="ISS CLONE")
        window = PropagationWindow(
            start=iss_tle.epoch,
            end=iss_tle.epoch + timedelta(minutes=30),
            step_seconds=60,
        )
        events = screen_pairwise(
            primary=iss_tle,
            secondaries=[clone],
            window=window,
            threshold_km=10.0,
        )
        assert len(events) >= 1
        assert events[0].primary_norad_id == 25544
        assert events[0].secondary_norad_id == 99001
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
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `uv run pytest tests/unit/orbit_engine/test_conjunction.py::TestScreenPairwise -q`
Expected: FAIL — `test_self_screen_skipped_by_default` fails (an event is still returned because no guard exists yet) and `test_self_screen_allowed_with_flag` errors with `TypeError: screen_pairwise() got an unexpected keyword argument 'allow_self'`.

- [ ] **Step 3: Add the `allow_self` parameter and guard**

In `packages/orbit_engine/src/orbit_engine/conjunction.py`, change the `screen_pairwise` signature (line 86) to add the new keyword:

```python
def screen_pairwise(
    primary: TLERecord,
    secondaries: list[TLERecord],
    window: PropagationWindow,
    threshold_km: float = 10.0,
    coarse_buffer_km: float = 500.0,
    allow_self: bool = False,
) -> list[ConjunctionEvent]:
```

Then, as the **first** statement inside `for secondary in secondaries:` (immediately before the `# Step 1: Altitude filter` comment), insert:

```python
        # Skip self-comparison unless explicitly requested
        if not allow_self and secondary.norad_id == primary.norad_id:
            continue

```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `uv run pytest tests/unit/orbit_engine/test_conjunction.py -q`
Expected: PASS (all tests in the file, including `TestAltitudeFilter`).

- [ ] **Step 5: Run the full suite to confirm no regressions**

Run: `uv run pytest -q`
Expected: PASS (previously 63 tests; count may shift slightly with the new test — net should be ≥ 63).

- [ ] **Step 6: Commit**

```bash
git add packages/orbit_engine/src/orbit_engine/conjunction.py tests/unit/orbit_engine/test_conjunction.py
git commit -m "feat(orbit_engine): skip self-comparison in screen_pairwise"
```

---

## Task 2: CelesTrak offline fallback + bundled sample TLE catalog

**Files:**
- Create: `packages/data_pipeline/src/data_pipeline/data/sample_active.tle`
- Create: `packages/data_pipeline/src/data_pipeline/data/__init__.py`
- Modify: `packages/data_pipeline/src/data_pipeline/sources/celestrak.py`
- Modify: `packages/data_pipeline/pyproject.toml`
- Test: `tests/unit/data_pipeline/test_celestrak_fallback.py`
- Test dir: `tests/unit/data_pipeline/__init__.py` (create if missing)

- [ ] **Step 1: Generate the bundled sample TLE file (checksum-valid by construction)**

The sample file must pass `validate_tle` (69-char lines, correct check digit). Rather than hand-write check digits, generate them. Create a throwaway generator and run it once:

Create `packages/data_pipeline/src/data_pipeline/data/__init__.py` as an empty file:

```python
```

Write `/tmp/gen_sample_tle.py` with this content (plausible distinct LEO objects sharing one epoch so the offline seed screens cleanly):

```python
from pathlib import Path

from orbit_engine.tle_parser import _tle_checksum, validate_tle

# (name, line1 first 68 chars, line2 first 68 chars) — check digit appended below.
# Shared epoch 08264.51782528 (matches the canonical test epoch) keeps every
# object inside the propagator's 240h window for offline screening.
RAW = [
    (
        "ISS (ZARYA)",
        "1 25544U 98067A   08264.51782528 -.00002182  00000-0 -11606-4 0  292",
        "2 25544  51.6416 247.4627 0006703 130.5360 325.0288 15.7212539156353",
    ),
    (
        "ORBITGUARD-SAMPLE-A",
        "1 90001U 24001A   08264.51782528  .00001000  00000-0  10000-4 0  000",
        "2 90001  51.6416 247.4627 0006703 130.5360 325.0288 15.7212539100000",
    ),
    (
        "ORBITGUARD-SAMPLE-B",
        "1 90002U 24002A   08264.51782528  .00001000  00000-0  20000-4 0  000",
        "2 90002  53.0000 100.0000 0010000  90.0000 270.0000 15.5000000000000",
    ),
    (
        "ORBITGUARD-SAMPLE-C",
        "1 90003U 24003A   08264.51782528  .00001000  00000-0  15000-4 0  000",
        "2 90003  97.4000 200.0000 0008000  45.0000 315.0000 14.9000000000000",
    ),
    (
        "ORBITGUARD-SAMPLE-D",
        "1 90004U 24004A   08264.51782528  .00001000  00000-0  18000-4 0  000",
        "2 90004  82.0000  30.0000 0005000 120.0000 240.0000 15.2000000000000",
    ),
]


def with_checksum(line68: str) -> str:
    assert len(line68) == 68, (len(line68), line68)
    return line68 + str(_tle_checksum(line68))


def main() -> None:
    out_lines: list[str] = []
    for name, l1, l2 in RAW:
        full1 = with_checksum(l1)
        full2 = with_checksum(l2)
        assert validate_tle(full1, full2), name
        out_lines += [name, full1, full2]
    target = Path("packages/data_pipeline/src/data_pipeline/data/sample_active.tle")
    target.write_text("\n".join(out_lines) + "\n")
    print(f"wrote {target} with {len(RAW)} objects")


if __name__ == "__main__":
    main()
```

Run it from the repo root:

Run: `uv run python /tmp/gen_sample_tle.py`
Expected: `wrote packages/data_pipeline/src/data_pipeline/data/sample_active.tle with 5 objects` and **no AssertionError** (every line validates).

- [ ] **Step 2: Verify the bundled file parses**

Run:
```bash
uv run python -c "from pathlib import Path; from orbit_engine.tle_parser import parse_tle_file; p=Path('packages/data_pipeline/src/data_pipeline/data/sample_active.tle'); recs=parse_tle_file(p.read_text()); print(len(recs), [r.norad_id for r in recs])"
```
Expected: `5 [25544, 90001, 90002, 90003, 90004]`. If fewer than 5, a check digit was wrong — re-run Step 1 (the generator computes them, so this should not happen).

- [ ] **Step 3: Write the failing fallback test**

Create `tests/unit/data_pipeline/__init__.py` if it does not exist (empty file):

```python
```

Create `tests/unit/data_pipeline/test_celestrak_fallback.py`:

```python
import httpx
import pytest
from data_pipeline.sources.celestrak import fetch_active_satellites, load_sample_tles


def test_load_sample_tles_returns_records():
    records = load_sample_tles()
    assert len(records) >= 2
    norad_ids = {r.norad_id for r in records}
    assert 25544 in norad_ids


@pytest.mark.asyncio
async def test_fetch_falls_back_on_403():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(403, text="Forbidden")

    transport = httpx.MockTransport(handler)
    async with httpx.AsyncClient(transport=transport) as client:
        records = await fetch_active_satellites(client)

    # Live fetch 403s on every retry -> fallback to the bundled sample.
    assert len(records) >= 2
    assert 25544 in {r.norad_id for r in records}


@pytest.mark.asyncio
async def test_fetch_falls_back_on_network_error():
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("no network")

    transport = httpx.MockTransport(handler)
    async with httpx.AsyncClient(transport=transport) as client:
        records = await fetch_active_satellites(client)

    assert len(records) >= 2
```

- [ ] **Step 4: Run the test to verify it fails**

Run: `uv run pytest tests/unit/data_pipeline/test_celestrak_fallback.py -q`
Expected: FAIL with `ImportError: cannot import name 'load_sample_tles'`.

- [ ] **Step 5: Implement `load_sample_tles` + fallback in `celestrak.py`**

Replace the entire contents of `packages/data_pipeline/src/data_pipeline/sources/celestrak.py` with:

```python
from __future__ import annotations

import logging
from importlib import resources

import httpx
from orbit_engine.models import TLERecord
from orbit_engine.tle_parser import parse_tle_file
from tenacity import retry, stop_after_attempt, wait_exponential

logger = logging.getLogger(__name__)

CELESTRAK_GP_URL = "https://celestrak.org/NORAD/elements/gp.php"

# CelesTrak catalog groups for MVP
CATALOG_GROUPS = [
    "active",  # All active satellites
    "stations",  # Space stations
    "last-30-days",  # Recently launched
]


def load_sample_tles() -> list[TLERecord]:
    """Load the bundled offline sample catalog.

    Used as a fallback when CelesTrak is unreachable (e.g. HTTP 403) and as an
    offline seed source. Ships inside the package at data/sample_active.tle.
    """
    text = resources.files("data_pipeline").joinpath("data/sample_active.tle").read_text()
    records = parse_tle_file(text)
    logger.info(f"Loaded {len(records)} TLEs from bundled sample catalog")
    return records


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

    Creates its own client if none provided. Falls back to the bundled sample
    catalog on HTTP error (e.g. 403) or network failure so the system works offline.
    """
    should_close = client is None
    if client is None:
        client = httpx.AsyncClient()

    try:
        return await fetch_tle_group("active", client)
    except (httpx.HTTPError, OSError, RetryError) as exc:
        logger.warning(f"CelesTrak fetch failed ({exc!r}); falling back to bundled sample")
        return load_sample_tles()
    finally:
        if should_close:
            await client.aclose()
```

Add `RetryError` to the tenacity import line:

```python
from tenacity import RetryError, retry, stop_after_attempt, wait_exponential
```

Note: `fetch_tle_group` is wrapped by `@retry(stop=stop_after_attempt(3))`. After the retries are exhausted, tenacity re-raises the final error wrapped in `tenacity.RetryError` (not the original `httpx.HTTPStatusError`/`ConnectError`), so the fallback **must** catch `RetryError`. `httpx.HTTPError`/`OSError` are kept for the (rare) non-retried path.

- [ ] **Step 6: Ensure the data file ships in the wheel**

In `packages/data_pipeline/pyproject.toml`, the `[tool.hatch.build.targets.wheel]` section already declares `packages = ["src/data_pipeline"]`, which includes the new `data/` subpackage. Add an explicit force-include so the `.tle` data file is guaranteed packaged. Append this section to the file:

```toml
[tool.hatch.build.targets.wheel.force-include]
"src/data_pipeline/data/sample_active.tle" = "data_pipeline/data/sample_active.tle"
```

- [ ] **Step 7: Run the fallback tests to verify they pass**

Run: `uv run pytest tests/unit/data_pipeline/test_celestrak_fallback.py -q`
Expected: PASS (3 tests).

- [ ] **Step 8: Run the full suite**

Run: `uv run pytest -q`
Expected: PASS (no regressions; the existing `tests/integration/test_celestrak_live.py` is marked `live` and remains excluded by default).

- [ ] **Step 9: Commit**

```bash
git add packages/data_pipeline/src/data_pipeline/data packages/data_pipeline/src/data_pipeline/sources/celestrak.py packages/data_pipeline/pyproject.toml tests/unit/data_pipeline
git commit -m "feat(data_pipeline): bundle sample TLE catalog + CelesTrak offline fallback"
```

---

## Task 3: Scheduled conjunction job (wire the rule-based scorer end-to-end)

**Files:**
- Modify: `packages/data_pipeline/src/data_pipeline/transforms/tle_transform.py` (add `db_record_to_tle`)
- Modify: `apps/worker/src/worker/main.py`
- Modify: `apps/worker/pyproject.toml` (add ml_pipeline + orbit_engine deps)
- Modify: `Makefile` (add `compute-conjunctions` + `seed` targets)
- Test: `tests/unit/worker/test_conjunction_job.py`
- Test dir: `tests/unit/worker/__init__.py`

- [ ] **Step 1: Add `orbit_engine` + `ml_pipeline` to the worker dependencies**

In `apps/worker/pyproject.toml`, change the `dependencies` list and add the two workspace sources. Replace:

```toml
dependencies = [
    "orbitguard-data-pipeline",
    "orbitguard-shared",
    "apscheduler>=3.10",
]

[tool.uv.sources]
orbitguard-data-pipeline = { workspace = true }
orbitguard-shared = { workspace = true }
```

with:

```toml
dependencies = [
    "orbitguard-data-pipeline",
    "orbitguard-orbit-engine",
    "orbitguard-ml-pipeline",
    "orbitguard-shared",
    "apscheduler>=3.10",
]

[tool.uv.sources]
orbitguard-data-pipeline = { workspace = true }
orbitguard-orbit-engine = { workspace = true }
orbitguard-ml-pipeline = { workspace = true }
orbitguard-shared = { workspace = true }
```

Then re-sync so the worker venv resolves the new deps:

Run: `uv sync --all-packages`
Expected: resolves without error.

- [ ] **Step 2: Add `db_record_to_tle` to the transforms (failing test first)**

Add to `tests/unit/data_pipeline` a quick round-trip assertion. Append this test to a new file `tests/unit/data_pipeline/test_tle_transform_roundtrip.py`:

```python
from datetime import UTC, datetime

from data_pipeline.transforms.tle_transform import db_record_to_tle
from shared.database.models import TLERecordDB

from tests.conftest import ISS_TLE_LINE1, ISS_TLE_LINE2


def test_db_record_to_tle_roundtrip():
    db = TLERecordDB(
        norad_id=25544,
        epoch=datetime(2008, 9, 20, 12, 25, 40, tzinfo=UTC),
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
    tle = db_record_to_tle(db)
    assert tle.norad_id == 25544
    assert tle.line1 == ISS_TLE_LINE1
    assert tle.mean_motion == 15.72125391
    assert tle.bstar == -1.1606e-5
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `uv run pytest tests/unit/data_pipeline/test_tle_transform_roundtrip.py -q`
Expected: FAIL with `ImportError: cannot import name 'db_record_to_tle'`.

- [ ] **Step 4: Implement `db_record_to_tle`**

Append to `packages/data_pipeline/src/data_pipeline/transforms/tle_transform.py` (and add `TLERecordDB` is already imported there):

```python
def db_record_to_tle(record: TLERecordDB) -> TLERecord:
    """Convert a stored TLERecordDB back into a pure-physics TLERecord."""
    return TLERecord(
        norad_id=record.norad_id,
        name="",
        line1=record.tle_line1,
        line2=record.tle_line2,
        epoch=record.epoch,
        mean_motion=record.mean_motion,
        eccentricity=record.eccentricity,
        inclination=record.inclination,
        raan=record.raan,
        arg_perigee=record.arg_perigee,
        mean_anomaly=record.mean_anomaly,
        bstar=record.bstar,
    )
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `uv run pytest tests/unit/data_pipeline/test_tle_transform_roundtrip.py -q`
Expected: PASS.

- [ ] **Step 6: Write the failing conjunction-job test**

Create `tests/unit/worker/__init__.py` (empty file):

```python
```

Create `tests/unit/worker/test_conjunction_job.py`:

```python
from datetime import UTC, datetime, timedelta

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
    # Two distinct objects sharing the ISS orbit -> guaranteed close approach (miss~0).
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
    assert row.risk_score > 0.0  # scorer actually ran
    assert row.source == "computed"


def test_dedup_on_second_run():
    engine = _make_engine()
    _seed_two_objects(engine)

    kwargs = dict(
        engine=engine,
        window_hours=0.5,
        reference_time=ISS_TLE_EPOCH + timedelta(hours=1),
    )
    first = compute_and_store_conjunctions(**kwargs)
    second = compute_and_store_conjunctions(**kwargs)

    assert first >= 1
    assert second == 0  # already stored -> deduped
    with Session(engine) as session:
        rows = session.exec(select(ConjunctionDB)).all()
    assert len(rows) == first


def test_skips_when_fewer_than_two_objects():
    engine = _make_engine()
    stored = compute_and_store_conjunctions(engine=engine)
    assert stored == 0
```

- [ ] **Step 7: Run the test to verify it fails**

Run: `uv run pytest tests/unit/worker/test_conjunction_job.py -q`
Expected: FAIL with `ImportError: cannot import name 'compute_and_store_conjunctions'`.

- [ ] **Step 8: Implement the conjunction job in the worker**

In `apps/worker/src/worker/main.py`, update the imports block (lines 1-14). Replace it with:

```python
from __future__ import annotations

import asyncio
import logging
from datetime import UTC, datetime, timedelta

import httpx
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from data_pipeline.sources.celestrak import fetch_active_satellites
from data_pipeline.sources.noaa import fetch_kp_index, kp_row_to_weather
from data_pipeline.transforms.tle_transform import (
    db_record_to_tle,
    tle_to_db_record,
    tle_to_space_object,
)
from ml_pipeline.scoring.rule_based import compute_rule_based_risk
from orbit_engine.conjunction import screen_pairwise
from orbit_engine.models import ConjunctionEvent, PropagationWindow, TLERecord
from shared.constants import ObjectType
from shared.database.engine import create_db_and_tables, get_engine
from shared.database.models import ConjunctionDB, SpaceObject, SpaceWeather, TLERecordDB
from sqlalchemy.engine import Engine
from sqlmodel import Session, col, select
```

Then insert the following block **after** `fetch_and_store_weather` (i.e. after line 73's function, before `def main()`):

```python
def _load_candidate_tles(session: Session, limit: int) -> list[TLERecord]:
    """Return the newest TLE per object, up to `limit` objects (freshest first)."""
    rows = session.exec(select(TLERecordDB).order_by(col(TLERecordDB.epoch).desc())).all()
    seen: set[int] = set()
    out: list[TLERecord] = []
    for row in rows:
        if row.norad_id in seen:
            continue
        seen.add(row.norad_id)
        out.append(db_record_to_tle(row))
        if len(out) >= limit:
            break
    return out


def _object_type(session: Session, norad_id: int) -> ObjectType:
    obj = session.get(SpaceObject, norad_id)
    return obj.object_type if obj is not None else ObjectType.UNKNOWN


def _conjunction_exists(
    session: Session,
    event: ConjunctionEvent,
    tolerance_seconds: float = 60.0,
) -> bool:
    """Dedup by (primary, secondary) with a TCA tolerance window."""
    rows = session.exec(
        select(ConjunctionDB)
        .where(ConjunctionDB.primary_norad_id == event.primary_norad_id)
        .where(ConjunctionDB.secondary_norad_id == event.secondary_norad_id)
    ).all()
    event_tca = event.tca.replace(tzinfo=None)
    for row in rows:
        row_tca = row.tca.replace(tzinfo=None) if row.tca.tzinfo else row.tca
        if abs((row_tca - event_tca).total_seconds()) <= tolerance_seconds:
            return True
    return False


def compute_and_store_conjunctions(
    *,
    engine: Engine | None = None,
    candidate_limit: int = 80,
    window_hours: float = 24.0,
    threshold_km: float = 10.0,
    reference_time: datetime | None = None,
) -> int:
    """Screen recent catalog TLEs pairwise, score each event, and upsert ConjunctionDB.

    Returns the number of newly stored conjunctions.
    """
    logger.info("Starting conjunction screening job")
    engine = engine or get_engine()
    now = reference_time or datetime.now(UTC)

    with Session(engine) as session:
        tles = _load_candidate_tles(session, candidate_limit)
        if len(tles) < 2:
            logger.info("Fewer than 2 catalog objects available; skipping screening")
            return 0

        newest_epoch = max(t.epoch for t in tles)
        window = PropagationWindow(
            start=newest_epoch,
            end=newest_epoch + timedelta(hours=window_hours),
            step_seconds=300,
        )

        stored = 0
        for i, primary in enumerate(tles):
            secondaries = tles[i + 1 :]
            if not secondaries:
                continue
            try:
                events = screen_pairwise(
                    primary, secondaries, window, threshold_km=threshold_km
                )
            except Exception as exc:  # propagation can fail on stale/bad TLEs
                logger.warning(f"Screening failed for {primary.norad_id}: {exc!r}")
                continue

            for event in events:
                if _conjunction_exists(session, event):
                    continue
                hours_to_tca = (event.tca - now).total_seconds() / 3600.0
                score = compute_rule_based_risk(
                    miss_distance_km=event.miss_distance_km,
                    relative_velocity_km_s=event.relative_velocity_km_s,
                    primary_object_type=_object_type(session, event.primary_norad_id),
                    secondary_object_type=_object_type(session, event.secondary_norad_id),
                    primary_altitude_km=event.primary_position.altitude_km,
                    secondary_altitude_km=event.secondary_position.altitude_km,
                    primary_bstar=event.primary_position.bstar,
                    secondary_bstar=event.secondary_position.bstar,
                    hours_to_tca=hours_to_tca,
                )
                session.add(
                    ConjunctionDB(
                        primary_norad_id=event.primary_norad_id,
                        secondary_norad_id=event.secondary_norad_id,
                        tca=event.tca,
                        miss_distance_km=event.miss_distance_km,
                        relative_velocity_km_s=event.relative_velocity_km_s,
                        risk_score=score.score,
                        risk_level=score.risk_level,
                        source="computed",
                    )
                )
                stored += 1

        session.commit()
        logger.info(f"Stored {stored} new conjunctions")
        return stored
```

Finally, schedule it. In `main()`, after the existing `scheduler.add_job(fetch_and_store_weather, "interval", hours=3, id="fetch_weather")` line, add:

```python
    scheduler.add_job(
        compute_and_store_conjunctions, "interval", hours=12, id="compute_conjunctions"
    )
```

- [ ] **Step 9: Run the conjunction-job tests to verify they pass**

Run: `uv run pytest tests/unit/worker/test_conjunction_job.py -q`
Expected: PASS (3 tests). The risk score is non-zero because the velocity/altitude/urgency factors are all positive for a miss≈0 ISS-orbit pair.

- [ ] **Step 10: Add `seed` and `compute-conjunctions` Make targets**

In `Makefile`, add to the `.PHONY` line: `seed compute-conjunctions`. Then append these targets at the end of the file:

```makefile
compute-conjunctions:
	uv run python -c "from worker.main import compute_and_store_conjunctions; print('stored', compute_and_store_conjunctions())"

seed:
	uv run python -c "import asyncio; from worker.main import fetch_and_store_tles; asyncio.run(fetch_and_store_tles())"
	uv run python -c "from worker.main import compute_and_store_conjunctions; print('stored', compute_and_store_conjunctions())"
```

(`fetch_and_store_tles` already falls back to the bundled sample catalog from Task 2 when CelesTrak 403s, so `make seed` works fully offline.)

- [ ] **Step 11: Run the full suite**

Run: `uv run pytest -q`
Expected: PASS (no regressions).

- [ ] **Step 12: Commit**

```bash
git add apps/worker/src/worker/main.py apps/worker/pyproject.toml packages/data_pipeline/src/data_pipeline/transforms/tle_transform.py tests/unit/worker tests/unit/data_pipeline/test_tle_transform_roundtrip.py Makefile
git commit -m "feat(worker): scheduled conjunction screening wired to rule-based scorer"
```

---

## Task 4: Enforce + fix mypy strict in the lint gate

**Files:**
- Modify: `pyproject.toml` (`dev` group + mypy module overrides)
- Modify: `Makefile` (add mypy to `lint`)
- Modify: `.pre-commit-config.yaml` (add local mypy hook)

**Strategy:** Scope mypy to production code (`packages apps`) — per HANDOFF the bulk of the ~137 errors are missing per-test annotations. Tests are exercised by pytest, not type-checked in the gate. Third-party libs without stubs (apscheduler, scipy, sgp4, astropy, xgboost, etc.) are silenced via per-module `ignore_missing_imports`. Then fix whatever genuine errors remain in `packages apps` until clean.

- [ ] **Step 1: Add `mypy` to the dev dependency group**

In `pyproject.toml`, change the `[dependency-groups] dev` list to include mypy:

```toml
[dependency-groups]
dev = [
    "pytest>=8.0",
    "pytest-cov>=5.0",
    "pytest-asyncio>=0.23",
    "pre-commit>=4.6.0",
    "mypy>=1.10",
]
```

Then sync:

Run: `uv sync --all-packages`
Expected: resolves; `uv run mypy --version` prints a version ≥ 1.10.

- [ ] **Step 2: Add mypy module overrides for un-stubbed third-party libraries**

In `pyproject.toml`, the `[tool.mypy]` block currently is:

```toml
[tool.mypy]
python_version = "3.11"
strict = true
warn_unused_ignores = true
```

Append immediately after it:

```toml
[[tool.mypy.overrides]]
module = [
    "apscheduler.*",
    "scipy.*",
    "sgp4.*",
    "astropy.*",
    "xgboost.*",
    "sklearn.*",
    "mlflow.*",
    "shap.*",
]
ignore_missing_imports = true
```

- [ ] **Step 3: Run mypy on production code to see the real error set**

Run: `uv run mypy packages apps`
Expected: a list of errors (or none). Record the count. These are the genuine production-code errors to fix in the next step. Common categories to expect and how to fix them:
- *"Function is missing a return type annotation"* (e.g. `get_engine` in `packages/shared/src/shared/database/engine.py`) → add the return type. For `get_engine` add `-> Engine` and `from sqlalchemy.engine import Engine`; for the inner pragma listener add `-> None` params/return as needed (or add `# type: ignore[no-untyped-def]` only if the SQLAlchemy event decorator fights the annotation).
- *"Returning Any from function declared to return X"* → add an explicit cast or annotate the intermediate variable.
- *Untyped decorator / `Field(...)` defaults on SQLModel* → SQLModel ships `py.typed`; if a `Field(primary_key=True)` assignment trips `assignment` errors, that's expected SQLModel behavior — keep models as-is and, if needed, add `# type: ignore[call-overload]` narrowly on the offending `Field(...)` line.

- [ ] **Step 4: Fix production-code errors until mypy is clean**

Iterate: fix the highest-signal errors first (missing return annotations, missing param types in `apps`/`packages`), re-run `uv run mypy packages apps`, repeat. Prefer real annotations over `# type: ignore`; when an ignore is unavoidable for a third-party-typing limitation, make it specific (`# type: ignore[code]`) so `warn_unused_ignores` keeps it honest.

Run (repeat until clean): `uv run mypy packages apps`
Expected (final): `Success: no issues found in N source files`.

- [ ] **Step 5: Add mypy to `make lint`**

In `Makefile`, change the `lint` target from:

```makefile
lint:
	uv run ruff check .
	uv run ruff format --check .
```

to:

```makefile
lint:
	uv run ruff check .
	uv run ruff format --check .
	uv run mypy packages apps
```

Run: `make lint`
Expected: ruff passes and mypy reports `Success: no issues found`.

- [ ] **Step 6: Add a local mypy pre-commit hook**

In `.pre-commit-config.yaml`, append a local hook so mypy runs in the workspace venv (not an isolated pre-commit env, which would not have the workspace packages installed):

```yaml
  - repo: local
    hooks:
      - id: mypy
        name: mypy (strict, packages + apps)
        entry: uv run mypy packages apps
        language: system
        pass_filenames: false
        always_run: true
```

- [ ] **Step 7: Verify the hook runs**

Run: `uv run pre-commit run mypy --all-files`
Expected: `Passed`.

- [ ] **Step 8: Run the full test suite one final time**

Run: `uv run pytest -q`
Expected: PASS (all tests).

- [ ] **Step 9: Commit**

```bash
git add pyproject.toml Makefile .pre-commit-config.yaml packages apps
git commit -m "chore: enforce mypy strict in lint gate and pre-commit"
```

---

## Self-Review

**Spec coverage (HANDOFF Workstream 0):**
1. Enforce + fix mypy strict, add to lint gate + pre-commit → **Task 4** ✓ (scoped to `packages apps`; tests relaxed per HANDOFF's stated option; `mypy` added to `dev` group so it runs in the workspace venv; module overrides resolve the un-stubbed-import noise).
2. Scheduled conjunction job wiring the scorer → **Task 3** ✓ (`compute_and_store_conjunctions`: loads newest TLE per object, `screen_pairwise`, `compute_rule_based_risk`, upsert `ConjunctionDB` with dedup, scheduled every 12h).
3. `screen_pairwise` self-comparison guard + update dependent test → **Task 1** ✓ (`allow_self=False` default with guard; degenerate test kept via `allow_self=True`; new distinct-pair test added).
4. CelesTrak offline fallback / seed → **Task 2** ✓ (bundled checksum-valid `sample_active.tle`, `load_sample_tles`, fallback on `httpx.HTTPError`/`OSError`; `make seed` works offline).
5. Frontend status / 6. Docker+CI → out of scope for Workstream 0 (Workstreams A / D), correctly not planned here.

**Placeholder scan:** No "TBD"/"add error handling"/"similar to" — every code step shows full code. The only intentionally open-ended step is Task 4 Step 4 (fix mypy errors) which is a verification loop with concrete fix recipes per error category, because the exact production-code error list cannot be enumerated without running mypy in the executing environment.

**Type consistency:** `screen_pairwise(..., allow_self=False)` is defined in Task 1 and called without `allow_self` (default) in Task 3 — consistent. `db_record_to_tle` defined Task 3 Step 4, used Task 3 Step 8 import — consistent. `compute_and_store_conjunctions(*, engine, candidate_limit, window_hours, threshold_km, reference_time)` signature matches every test call in Task 3 Step 6. `load_sample_tles()` defined Task 2 Step 5, imported in Task 2 Step 3 test and used by `fetch_active_satellites` fallback — consistent. `ConjunctionDB` fields (`primary_norad_id`, `secondary_norad_id`, `tca`, `miss_distance_km`, `relative_velocity_km_s`, `risk_score`, `risk_level`, `source`) match the model in `packages/shared/src/shared/database/models.py`.
