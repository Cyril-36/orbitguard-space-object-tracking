# OrbitGuard Phase 2 Core ML Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement Workstream B with a non-leaky XGBoost miss-distance regressor, Isolation Forest TLE anomaly detection, MLflow tracking metadata, SHAP-compatible explanations, and FastAPI endpoints for satellite risk, satellite anomaly, and conjunction explanations.

**Architecture:** Keep `orbit_engine` pure and untouched unless a physics-only helper is required. Put reusable feature builders under `packages/ml_pipeline/src/ml_pipeline/features`, heavy training under `packages/ml_pipeline/src/ml_pipeline/training`, API-safe inference under `packages/ml_pipeline/src/ml_pipeline/inference`, and explanation helpers under `packages/ml_pipeline/src/ml_pipeline/explainability`. API routes import only service/inference code; they never import training code.

**Tech Stack:** Python 3.11, SQLModel, FastAPI, scikit-learn, XGBoost, MLflow, SHAP, numpy, pytest, ruff, mypy. Use `risk_score`, never `collision_probability`. The XGBoost model predicts miss distance from non-leaky orbital/context features; it does not predict real collision probability.

---

## Critical Plan Corrections

- [ ] Use **XGBoost regression on `miss_distance_km`**, not classification against `ConjunctionDB.risk_level`.
- [ ] Exclude direct rule-score inputs from the model feature set: no `miss_distance_km`, no `relative_velocity_km_s`, no `hours_to_tca`, and no `closing_speed_ratio`.
- [ ] Keep rule-based scoring as the risk aggregation layer. For conjunctions, combine the model's predicted miss distance with known context and clearly mark the result as `source="xgboost_miss_distance_regressor"` when used.
- [ ] Define `GET /api/v1/satellites/{norad_id}/risk` as an **aggregate over stored conjunctions** for that satellite, not a pairwise model call on a lone object.
- [ ] Add a strict feature-order contract: training writes `feature_names`, inference asserts the saved order matches `PAIR_CONTEXT_FEATURE_NAMES`, and tests fail on drift.
- [ ] Evaluate Isolation Forest with synthetic injected maneuver detection and score separation, not `precision@k` against nonexistent ground-truth anomaly labels.

---

## Guardrails

- [ ] Do not claim real collision probability. Responses must use `risk_score`, `risk_level`, `source`, and `model_version`.
- [ ] Do not use SMOTE. It can create physically impossible orbital combinations.
- [ ] Use time-aware and object-pair-aware validation in training utilities.
- [ ] Keep API inference lightweight. No MLflow training, model fitting, or heavy SHAP computation inside request handlers.
- [ ] Make missing model artifacts graceful: return a documented fallback response rather than failing the demo.
- [ ] Keep `orbit_engine` pure: no SQLModel, no Pydantic, no `shared` imports.

---

## File Map

- Create: `packages/shared/src/shared/schemas/ml.py` - response schemas for ML endpoints.
- Modify: `packages/shared/src/shared/schemas/__init__.py` - export ML schemas.
- Create: `packages/ml_pipeline/src/ml_pipeline/features/risk_features.py` - non-leaky pair-context features and vectorization.
- Create: `packages/ml_pipeline/src/ml_pipeline/features/anomaly_features.py` - consecutive TLE delta features.
- Create: `packages/ml_pipeline/src/ml_pipeline/training/datasets.py` - DB-to-training-row builders and deterministic fixture rows.
- Create: `packages/ml_pipeline/src/ml_pipeline/training/risk_model.py` - XGBoost miss-distance regression training.
- Create: `packages/ml_pipeline/src/ml_pipeline/training/anomaly_model.py` - Isolation Forest training.
- Create: `packages/ml_pipeline/src/ml_pipeline/inference/risk.py` - artifact loading, feature-order assertion, miss-distance inference, risk aggregation helpers.
- Create: `packages/ml_pipeline/src/ml_pipeline/inference/anomaly.py` - anomaly model inference and fallback.
- Create: `packages/ml_pipeline/src/ml_pipeline/explainability/risk_explanations.py` - SHAP or fallback explanations.
- Create: `packages/ml_pipeline/src/ml_pipeline/cli.py` - local training commands.
- Modify: `apps/api/src/api/routes/satellites.py` - add risk and anomaly endpoints.
- Modify: `apps/api/src/api/routes/conjunctions.py` - add explanation endpoint.
- Create: `apps/api/src/api/services/ml_service.py` - DB orchestration for ML endpoints.
- Modify: `README.md`, `docs/HANDOFF.md`, `Makefile` - commands and honest Phase 2 docs.
- Add tests under `tests/unit/ml_pipeline`, `tests/unit/shared`, and `tests/unit/api`.

---

## Task 1 - Add shared ML response schemas

**Files:**
- Create: `packages/shared/src/shared/schemas/ml.py`
- Modify: `packages/shared/src/shared/schemas/__init__.py`
- Test: `tests/unit/shared/test_ml_schemas.py`

- [ ] **Step 1: Write schema tests**

```python
from __future__ import annotations

from datetime import UTC, datetime

from shared.constants import RiskLevel
from shared.schemas.ml import (
    ConjunctionExplanationResponse,
    FeatureContribution,
    SatelliteAnomalyResponse,
    SatelliteRiskResponse,
)


def test_satellite_risk_schema_serializes_aggregate_fields() -> None:
    response = SatelliteRiskResponse(
        norad_id=25544,
        risk_score=0.71,
        risk_level=RiskLevel.HIGH,
        source="aggregate_recent_conjunctions",
        model_version="rule_based_v1",
        generated_at=datetime(2026, 5, 30, tzinfo=UTC),
        aggregation="max_recent_conjunction_risk",
        representative_conjunction_id=12,
        top_factors=[
            FeatureContribution(
                feature="miss_distance_km",
                value=2.1,
                contribution=0.35,
                direction="increases",
            )
        ],
    )

    payload = response.model_dump(mode="json")

    assert payload["norad_id"] == 25544
    assert payload["risk_level"] == "HIGH"
    assert payload["aggregation"] == "max_recent_conjunction_risk"
    assert payload["representative_conjunction_id"] == 12


def test_satellite_anomaly_schema_serializes_deltas() -> None:
    response = SatelliteAnomalyResponse(
        norad_id=25544,
        anomaly_score=-0.42,
        is_anomaly=True,
        source="isolation_forest",
        model_version="iforest_v1",
        generated_at=datetime(2026, 5, 30, tzinfo=UTC),
        latest_feature_deltas={"mean_motion_delta": 0.12},
    )

    assert response.model_dump(mode="json")["latest_feature_deltas"]["mean_motion_delta"] == 0.12


def test_conjunction_explanation_schema_serializes_contributions() -> None:
    response = ConjunctionExplanationResponse(
        conjunction_id=7,
        risk_score=0.54,
        risk_level=RiskLevel.MEDIUM,
        source="rule_based_fallback",
        model_version="rule_based_v1",
        predicted_miss_distance_km=None,
        contributions=[
            FeatureContribution(
                feature="relative_velocity_km_s",
                value=13.7,
                contribution=0.21,
                direction="increases",
            )
        ],
    )

    assert response.contributions[0].direction == "increases"
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```bash
uv run pytest tests/unit/shared/test_ml_schemas.py -q
```

Expected: fail because `shared.schemas.ml` does not exist.

- [ ] **Step 3: Add schemas**

```python
from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field

from shared.constants import RiskLevel


class FeatureContribution(BaseModel):
    feature: str
    value: float | str | None = None
    contribution: float
    direction: str = Field(pattern="^(increases|decreases|neutral)$")


class SatelliteRiskResponse(BaseModel):
    norad_id: int
    risk_score: float = Field(ge=0.0, le=1.0)
    risk_level: RiskLevel
    source: str
    model_version: str
    generated_at: datetime
    aggregation: str
    representative_conjunction_id: int | None = None
    predicted_miss_distance_km: float | None = Field(default=None, ge=0.0)
    top_factors: list[FeatureContribution] = Field(default_factory=list)
    fallback_reason: str | None = None


class SatelliteAnomalyResponse(BaseModel):
    norad_id: int
    anomaly_score: float
    is_anomaly: bool
    source: str
    model_version: str
    generated_at: datetime
    latest_feature_deltas: dict[str, float] = Field(default_factory=dict)
    fallback_reason: str | None = None


class ConjunctionExplanationResponse(BaseModel):
    conjunction_id: int
    risk_score: float = Field(ge=0.0, le=1.0)
    risk_level: RiskLevel
    source: str
    model_version: str
    predicted_miss_distance_km: float | None = Field(default=None, ge=0.0)
    base_value: float | None = None
    contributions: list[FeatureContribution] = Field(default_factory=list)
    fallback_reason: str | None = None
```

Add exports:

```python
from shared.schemas.ml import ConjunctionExplanationResponse as ConjunctionExplanationResponse
from shared.schemas.ml import FeatureContribution as FeatureContribution
from shared.schemas.ml import SatelliteAnomalyResponse as SatelliteAnomalyResponse
from shared.schemas.ml import SatelliteRiskResponse as SatelliteRiskResponse
```

- [ ] **Step 4: Verify**

Run:

```bash
uv run pytest tests/unit/shared/test_ml_schemas.py -q
uv run mypy packages/shared
```

Expected: pass.

---

## Task 2 - Build non-leaky risk feature engineering

**Files:**
- Create: `packages/ml_pipeline/src/ml_pipeline/features/risk_features.py`
- Test: `tests/unit/ml_pipeline/test_risk_features.py`

- [ ] **Step 1: Write feature tests**

```python
from __future__ import annotations

import pytest

from shared.constants import ObjectType, OrbitClass
from ml_pipeline.features.risk_features import (
    PAIR_CONTEXT_FEATURE_NAMES,
    PairContextInput,
    build_pair_context_features,
    vectorize_feature_map,
)


def test_pair_context_features_exclude_direct_rule_inputs() -> None:
    forbidden = {"miss_distance_km", "relative_velocity_km_s", "hours_to_tca", "closing_speed_ratio"}

    assert forbidden.isdisjoint(PAIR_CONTEXT_FEATURE_NAMES)


def test_build_pair_context_features_contains_space_weather_interactions() -> None:
    payload = PairContextInput(
        primary_altitude_km=420.0,
        secondary_altitude_km=435.0,
        primary_eccentricity=0.0004,
        secondary_eccentricity=0.0012,
        primary_inclination_deg=51.6,
        secondary_inclination_deg=53.0,
        primary_bstar=0.0002,
        secondary_bstar=0.0004,
        primary_tle_age_hours=3.0,
        secondary_tle_age_hours=8.0,
        primary_object_type=ObjectType.PAYLOAD,
        secondary_object_type=ObjectType.DEBRIS,
        primary_orbit_class=OrbitClass.LEO,
        secondary_orbit_class=OrbitClass.LEO,
        primary_rcs_size="LARGE",
        secondary_rcs_size="SMALL",
        kp_index=4.0,
        f10_7_flux=160.0,
    )

    features = build_pair_context_features(payload)

    assert features["f10_7_x_primary_bstar"] == pytest.approx(0.032)
    assert features["kp_x_secondary_tle_age_hours"] == pytest.approx(32.0)
    assert features["same_orbit_class"] == 1.0
    assert features["combined_bstar"] == pytest.approx(0.0006)


def test_vectorize_feature_map_uses_contract_order() -> None:
    features = {name: float(index) for index, name in enumerate(PAIR_CONTEXT_FEATURE_NAMES)}

    vector = vectorize_feature_map(features, PAIR_CONTEXT_FEATURE_NAMES)

    assert vector[0] == 0.0
    assert vector[-1] == float(len(PAIR_CONTEXT_FEATURE_NAMES) - 1)


def test_vectorize_feature_map_rejects_missing_feature() -> None:
    features = {name: 1.0 for name in PAIR_CONTEXT_FEATURE_NAMES}
    features.pop(PAIR_CONTEXT_FEATURE_NAMES[0])

    with pytest.raises(KeyError):
        vectorize_feature_map(features, PAIR_CONTEXT_FEATURE_NAMES)
```

- [ ] **Step 2: Run test to verify it fails**

```bash
uv run pytest tests/unit/ml_pipeline/test_risk_features.py -q
```

Expected: fail because the module does not exist.

- [ ] **Step 3: Add implementation**

```python
from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray
from shared.constants import ObjectType, OrbitClass


PAIR_CONTEXT_FEATURE_NAMES = (
    "primary_altitude_km",
    "secondary_altitude_km",
    "altitude_difference_km",
    "primary_eccentricity",
    "secondary_eccentricity",
    "primary_inclination_deg",
    "secondary_inclination_deg",
    "primary_bstar",
    "secondary_bstar",
    "combined_bstar",
    "primary_tle_age_hours",
    "secondary_tle_age_hours",
    "tle_staleness_max_hours",
    "kp_index",
    "f10_7_flux",
    "f10_7_x_primary_bstar",
    "f10_7_x_secondary_bstar",
    "altitude_x_f10_7",
    "kp_x_primary_tle_age_hours",
    "kp_x_secondary_tle_age_hours",
    "same_orbit_class",
    "primary_object_type_code",
    "secondary_object_type_code",
    "primary_orbit_class_code",
    "secondary_orbit_class_code",
    "primary_rcs_size_code",
    "secondary_rcs_size_code",
)


@dataclass(frozen=True)
class PairContextInput:
    primary_altitude_km: float
    secondary_altitude_km: float
    primary_eccentricity: float
    secondary_eccentricity: float
    primary_inclination_deg: float
    secondary_inclination_deg: float
    primary_bstar: float
    secondary_bstar: float
    primary_tle_age_hours: float
    secondary_tle_age_hours: float
    primary_object_type: ObjectType
    secondary_object_type: ObjectType
    primary_orbit_class: OrbitClass
    secondary_orbit_class: OrbitClass
    primary_rcs_size: str = "UNKNOWN"
    secondary_rcs_size: str = "UNKNOWN"
    kp_index: float | None = None
    f10_7_flux: float | None = None


def build_pair_context_features(payload: PairContextInput) -> dict[str, float]:
    kp = payload.kp_index or 0.0
    f107 = payload.f10_7_flux or 0.0
    altitude_difference = abs(payload.primary_altitude_km - payload.secondary_altitude_km)
    average_altitude = (payload.primary_altitude_km + payload.secondary_altitude_km) / 2.0
    combined_bstar = abs(payload.primary_bstar) + abs(payload.secondary_bstar)

    return {
        "primary_altitude_km": payload.primary_altitude_km,
        "secondary_altitude_km": payload.secondary_altitude_km,
        "altitude_difference_km": altitude_difference,
        "primary_eccentricity": payload.primary_eccentricity,
        "secondary_eccentricity": payload.secondary_eccentricity,
        "primary_inclination_deg": payload.primary_inclination_deg,
        "secondary_inclination_deg": payload.secondary_inclination_deg,
        "primary_bstar": payload.primary_bstar,
        "secondary_bstar": payload.secondary_bstar,
        "combined_bstar": combined_bstar,
        "primary_tle_age_hours": payload.primary_tle_age_hours,
        "secondary_tle_age_hours": payload.secondary_tle_age_hours,
        "tle_staleness_max_hours": max(payload.primary_tle_age_hours, payload.secondary_tle_age_hours),
        "kp_index": kp,
        "f10_7_flux": f107,
        "f10_7_x_primary_bstar": f107 * payload.primary_bstar,
        "f10_7_x_secondary_bstar": f107 * payload.secondary_bstar,
        "altitude_x_f10_7": average_altitude * f107,
        "kp_x_primary_tle_age_hours": kp * payload.primary_tle_age_hours,
        "kp_x_secondary_tle_age_hours": kp * payload.secondary_tle_age_hours,
        "same_orbit_class": float(payload.primary_orbit_class == payload.secondary_orbit_class),
        "primary_object_type_code": _object_type_code(payload.primary_object_type),
        "secondary_object_type_code": _object_type_code(payload.secondary_object_type),
        "primary_orbit_class_code": _orbit_class_code(payload.primary_orbit_class),
        "secondary_orbit_class_code": _orbit_class_code(payload.secondary_orbit_class),
        "primary_rcs_size_code": _rcs_code(payload.primary_rcs_size),
        "secondary_rcs_size_code": _rcs_code(payload.secondary_rcs_size),
    }


def vectorize_feature_map(
    features: dict[str, float],
    feature_names: tuple[str, ...] = PAIR_CONTEXT_FEATURE_NAMES,
) -> NDArray[np.float64]:
    return np.array([features[name] for name in feature_names], dtype=np.float64)


def assert_feature_order(bundle_feature_names: tuple[str, ...]) -> None:
    if bundle_feature_names != PAIR_CONTEXT_FEATURE_NAMES:
        raise ValueError("Model feature order does not match PAIR_CONTEXT_FEATURE_NAMES")


def _object_type_code(value: ObjectType) -> float:
    return float(
        {
            ObjectType.PAYLOAD: 0,
            ObjectType.ROCKET_BODY: 1,
            ObjectType.DEBRIS: 2,
            ObjectType.UNKNOWN: 3,
        }[value]
    )


def _orbit_class_code(value: OrbitClass) -> float:
    return float(
        {
            OrbitClass.LEO: 0,
            OrbitClass.MEO: 1,
            OrbitClass.GEO: 2,
            OrbitClass.HEO: 3,
            OrbitClass.SSO: 4,
        }[value]
    )


def _rcs_code(value: str) -> float:
    return float({"SMALL": 0, "MEDIUM": 1, "LARGE": 2, "UNKNOWN": 3}.get(value.upper(), 3))
```

- [ ] **Step 4: Verify**

```bash
uv run pytest tests/unit/ml_pipeline/test_risk_features.py -q
uv run mypy packages/ml_pipeline
```

Expected: pass.

---

## Task 3 - Build anomaly feature engineering

**Files:**
- Create: `packages/ml_pipeline/src/ml_pipeline/features/anomaly_features.py`
- Test: `tests/unit/ml_pipeline/test_anomaly_features.py`

- [ ] **Step 1: Write anomaly feature tests**

```python
from __future__ import annotations

from datetime import UTC, datetime, timedelta

from ml_pipeline.features.anomaly_features import (
    ANOMALY_FEATURE_NAMES,
    TLEDeltaInput,
    build_tle_delta_features,
    build_tle_delta_sequence,
)


def _tle(epoch: datetime, mean_motion: float, eccentricity: float, bstar: float) -> TLEDeltaInput:
    return TLEDeltaInput(
        epoch=epoch,
        mean_motion=mean_motion,
        eccentricity=eccentricity,
        inclination=51.6,
        raan=20.0,
        arg_perigee=30.0,
        mean_anomaly=40.0,
        bstar=bstar,
    )


def test_build_tle_delta_features() -> None:
    earlier = _tle(datetime(2026, 5, 30, tzinfo=UTC), 15.49, 0.0004, 0.0002)
    later = _tle(earlier.epoch + timedelta(hours=6), 15.51, 0.0007, 0.0009)

    features = build_tle_delta_features(earlier, later)

    assert set(features) == set(ANOMALY_FEATURE_NAMES)
    assert features["hours_between_tles"] == 6.0
    assert features["mean_motion_delta"] == 0.02
    assert features["abs_bstar_delta"] == 0.0007


def test_build_tle_delta_sequence_pairs_consecutive_records() -> None:
    start = datetime(2026, 5, 30, tzinfo=UTC)
    rows = [
        _tle(start, 15.49, 0.0004, 0.0002),
        _tle(start + timedelta(hours=6), 15.50, 0.0005, 0.0003),
        _tle(start + timedelta(hours=12), 15.70, 0.0040, 0.0050),
    ]

    sequence = build_tle_delta_sequence(rows)

    assert len(sequence) == 2
    assert sequence[-1]["abs_mean_motion_delta"] > sequence[0]["abs_mean_motion_delta"]
```

- [ ] **Step 2: Run test to verify it fails**

```bash
uv run pytest tests/unit/ml_pipeline/test_anomaly_features.py -q
```

Expected: fail because the module does not exist.

- [ ] **Step 3: Add implementation**

```python
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime


ANOMALY_FEATURE_NAMES = (
    "hours_between_tles",
    "mean_motion_delta",
    "eccentricity_delta",
    "inclination_delta_deg",
    "raan_delta_deg",
    "arg_perigee_delta_deg",
    "mean_anomaly_delta_deg",
    "bstar_delta",
    "abs_mean_motion_delta",
    "abs_eccentricity_delta",
    "abs_inclination_delta_deg",
    "abs_bstar_delta",
)


@dataclass(frozen=True)
class TLEDeltaInput:
    epoch: datetime
    mean_motion: float
    eccentricity: float
    inclination: float
    raan: float
    arg_perigee: float
    mean_anomaly: float
    bstar: float


def build_tle_delta_features(earlier: TLEDeltaInput, later: TLEDeltaInput) -> dict[str, float]:
    hours = (later.epoch - earlier.epoch).total_seconds() / 3600.0
    mean_motion_delta = later.mean_motion - earlier.mean_motion
    eccentricity_delta = later.eccentricity - earlier.eccentricity
    inclination_delta = later.inclination - earlier.inclination
    bstar_delta = later.bstar - earlier.bstar

    return {
        "hours_between_tles": hours,
        "mean_motion_delta": mean_motion_delta,
        "eccentricity_delta": eccentricity_delta,
        "inclination_delta_deg": inclination_delta,
        "raan_delta_deg": later.raan - earlier.raan,
        "arg_perigee_delta_deg": later.arg_perigee - earlier.arg_perigee,
        "mean_anomaly_delta_deg": later.mean_anomaly - earlier.mean_anomaly,
        "bstar_delta": bstar_delta,
        "abs_mean_motion_delta": abs(mean_motion_delta),
        "abs_eccentricity_delta": abs(eccentricity_delta),
        "abs_inclination_delta_deg": abs(inclination_delta),
        "abs_bstar_delta": abs(bstar_delta),
    }


def build_tle_delta_sequence(records: list[TLEDeltaInput]) -> list[dict[str, float]]:
    ordered = sorted(records, key=lambda row: row.epoch)
    return [build_tle_delta_features(left, right) for left, right in zip(ordered, ordered[1:])]
```

- [ ] **Step 4: Verify**

```bash
uv run pytest tests/unit/ml_pipeline/test_anomaly_features.py -q
```

Expected: pass.

---

## Task 4 - Build dataset rows and feature-order contract

**Files:**
- Create: `packages/ml_pipeline/src/ml_pipeline/training/datasets.py`
- Test: `tests/unit/ml_pipeline/test_training_datasets.py`

- [ ] **Step 1: Write dataset tests**

```python
from __future__ import annotations

from datetime import UTC, datetime

from shared.constants import ObjectType, OrbitClass
from ml_pipeline.features.risk_features import PAIR_CONTEXT_FEATURE_NAMES
from ml_pipeline.training.datasets import RiskRegressionRow, materialize_risk_matrix


def test_materialize_risk_matrix_uses_feature_order_contract() -> None:
    row = RiskRegressionRow(
        features={name: float(index) for index, name in enumerate(PAIR_CONTEXT_FEATURE_NAMES)},
        target_miss_distance_km=12.5,
        pair_key="25544:90001",
        tca=datetime(2026, 5, 30, tzinfo=UTC),
    )

    matrix, target, metadata = materialize_risk_matrix([row])

    assert matrix.shape == (1, len(PAIR_CONTEXT_FEATURE_NAMES))
    assert matrix[0, 0] == 0.0
    assert target[0] == 12.5
    assert metadata[0].pair_key == "25544:90001"


def test_fixture_rows_are_varied_enough_for_non_degenerate_split() -> None:
    from ml_pipeline.training.datasets import build_fixture_risk_rows

    rows = build_fixture_risk_rows()

    assert len(rows) >= 24
    assert len({row.pair_key for row in rows}) >= 6
    assert len({row.target_miss_distance_km for row in rows}) >= 6
```

- [ ] **Step 2: Run test to verify it fails**

```bash
uv run pytest tests/unit/ml_pipeline/test_training_datasets.py -q
```

Expected: fail because `training.datasets` does not exist.

- [ ] **Step 3: Add dataset dataclasses and materializer**

```python
from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Sequence

import numpy as np
from numpy.typing import NDArray
from shared.constants import ObjectType, OrbitClass

from ml_pipeline.features.risk_features import (
    PAIR_CONTEXT_FEATURE_NAMES,
    PairContextInput,
    build_pair_context_features,
    vectorize_feature_map,
)


@dataclass(frozen=True)
class RiskRegressionRow:
    features: dict[str, float]
    target_miss_distance_km: float
    pair_key: str
    tca: datetime


@dataclass(frozen=True)
class RiskRowMetadata:
    pair_key: str
    tca: datetime


def materialize_risk_matrix(
    rows: Sequence[RiskRegressionRow],
) -> tuple[NDArray[np.float64], NDArray[np.float64], list[RiskRowMetadata]]:
    matrix = np.vstack([vectorize_feature_map(row.features, PAIR_CONTEXT_FEATURE_NAMES) for row in rows])
    target = np.array([row.target_miss_distance_km for row in rows], dtype=np.float64)
    metadata = [RiskRowMetadata(pair_key=row.pair_key, tca=row.tca) for row in rows]
    return matrix, target, metadata


def build_fixture_risk_rows() -> list[RiskRegressionRow]:
    base = datetime(2026, 5, 30, tzinfo=UTC)
    rows: list[RiskRegressionRow] = []
    for pair_index in range(6):
        for sample_index in range(4):
            payload = PairContextInput(
                primary_altitude_km=410.0 + pair_index * 35.0,
                secondary_altitude_km=430.0 + sample_index * 22.0,
                primary_eccentricity=0.0004 + pair_index * 0.0001,
                secondary_eccentricity=0.0006 + sample_index * 0.0002,
                primary_inclination_deg=51.0 + pair_index,
                secondary_inclination_deg=52.0 + sample_index,
                primary_bstar=0.0001 + pair_index * 0.00005,
                secondary_bstar=0.0002 + sample_index * 0.00008,
                primary_tle_age_hours=2.0 + sample_index,
                secondary_tle_age_hours=3.0 + pair_index,
                primary_object_type=ObjectType.PAYLOAD,
                secondary_object_type=ObjectType.DEBRIS if pair_index % 2 else ObjectType.ROCKET_BODY,
                primary_orbit_class=OrbitClass.LEO,
                secondary_orbit_class=OrbitClass.LEO,
                primary_rcs_size="LARGE",
                secondary_rcs_size="SMALL",
                kp_index=2.0 + sample_index,
                f10_7_flux=120.0 + pair_index * 8.0,
            )
            target = max(0.5, 45.0 - pair_index * 5.0 - sample_index * 2.0)
            rows.append(
                RiskRegressionRow(
                    features=build_pair_context_features(payload),
                    target_miss_distance_km=target,
                    pair_key=f"{25544 + pair_index}:{90000 + pair_index}",
                    tca=base + timedelta(hours=sample_index + pair_index * 12),
                )
            )
    return rows
```

- [ ] **Step 4: Add DB builders after the pure tests pass**

Implement `build_risk_rows_from_db(session: Session) -> list[RiskRegressionRow]` by joining:

- `ConjunctionDB` as the target source (`miss_distance_km` only).
- `SpaceObject` aliases for primary and secondary metadata.
- latest `TLERecordDB` before `ConjunctionDB.tca` for each object.
- nearest `SpaceWeather` within a six-hour window, defaulting `kp_index=0.0` and `f10_7_flux=0.0` when unavailable.

The builder must compute altitude from available TLE/orbit metadata conservatively. If no reliable altitude helper exists yet, use `orbit_class`-level altitude defaults only in training fixture/local mode and mark the missing metadata in a `missing_fields` list.

- [ ] **Step 5: Verify**

```bash
uv run pytest tests/unit/ml_pipeline/test_training_datasets.py -q
uv run mypy packages/ml_pipeline
```

Expected: pass.

---

## Task 5 - Train and package XGBoost miss-distance regressor

**Files:**
- Create: `packages/ml_pipeline/src/ml_pipeline/training/risk_model.py`
- Test: `tests/unit/ml_pipeline/test_risk_training.py`

- [ ] **Step 1: Write training tests**

```python
from __future__ import annotations

import json

from ml_pipeline.features.risk_features import PAIR_CONTEXT_FEATURE_NAMES
from ml_pipeline.training.datasets import build_fixture_risk_rows
from ml_pipeline.training.risk_model import train_miss_distance_regressor


def test_train_miss_distance_regressor_writes_feature_order_contract(tmp_path) -> None:
    rows = build_fixture_risk_rows()

    result = train_miss_distance_regressor(rows, tmp_path)

    metadata = json.loads((result.artifact_dir / "metadata.json").read_text())
    assert tuple(metadata["feature_names"]) == PAIR_CONTEXT_FEATURE_NAMES
    assert result.metrics["mae_km"] >= 0.0
    assert (result.artifact_dir / "model.json").exists()


def test_training_result_records_non_leaky_target() -> None:
    rows = build_fixture_risk_rows()

    result = train_miss_distance_regressor(rows, tmp_path=None)

    assert result.target_name == "miss_distance_km"
    assert "macro_f1" not in result.metrics
```

- [ ] **Step 2: Run test to verify it fails**

```bash
uv run pytest tests/unit/ml_pipeline/test_risk_training.py -q
```

Expected: fail because the training module does not exist.

- [ ] **Step 3: Add implementation**

```python
from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Sequence
from uuid import uuid4

import numpy as np
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from xgboost import XGBRegressor

from ml_pipeline.features.risk_features import PAIR_CONTEXT_FEATURE_NAMES
from ml_pipeline.training.datasets import RiskRegressionRow, materialize_risk_matrix


@dataclass(frozen=True)
class RiskRegressionTrainingResult:
    model_version: str
    artifact_dir: Path
    feature_names: tuple[str, ...]
    target_name: str
    metrics: dict[str, float]


def train_miss_distance_regressor(
    rows: Sequence[RiskRegressionRow],
    artifact_dir: Path | None,
) -> RiskRegressionTrainingResult:
    if len(rows) < 8:
        raise ValueError("At least 8 risk rows are required for a non-degenerate train/validation split")

    matrix, target, metadata = materialize_risk_matrix(rows)
    train_idx, valid_idx = _time_group_split(metadata)
    model = XGBRegressor(
        objective="reg:squarederror",
        max_depth=4,
        learning_rate=0.08,
        n_estimators=120,
        subsample=0.9,
        colsample_bytree=0.9,
        random_state=42,
    )
    y_train = np.log1p(target[train_idx])
    model.fit(matrix[train_idx], y_train)
    predictions = np.expm1(model.predict(matrix[valid_idx]))
    metrics = {
        "mae_km": float(mean_absolute_error(target[valid_idx], predictions)),
        "rmse_km": float(mean_squared_error(target[valid_idx], predictions, squared=False)),
        "r2": float(r2_score(target[valid_idx], predictions)),
    }
    version = f"xgb_miss_distance_{uuid4().hex[:8]}"
    target_dir = artifact_dir or Path("artifacts/models/risk") / version
    target_dir.mkdir(parents=True, exist_ok=True)
    model.save_model(target_dir / "model.json")
    (target_dir / "metadata.json").write_text(
        json.dumps(
            {
                "model_version": version,
                "feature_names": list(PAIR_CONTEXT_FEATURE_NAMES),
                "target_name": "miss_distance_km",
                "metrics": metrics,
            },
            indent=2,
            sort_keys=True,
        )
    )
    return RiskRegressionTrainingResult(
        model_version=version,
        artifact_dir=target_dir,
        feature_names=PAIR_CONTEXT_FEATURE_NAMES,
        target_name="miss_distance_km",
        metrics=metrics,
    )
```

- [ ] **Step 4: Add MLflow logging**

Add optional MLflow logging around training:

```python
def _log_mlflow_run(metrics: dict[str, float], metadata: dict[str, object], artifact_dir: Path) -> None:
    try:
        import mlflow
    except ImportError:
        return

    mlflow.set_experiment("orbitguard-miss-distance-regressor")
    with mlflow.start_run():
        mlflow.log_params({"target": metadata["target_name"], "feature_count": len(metadata["feature_names"])})
        mlflow.log_metrics(metrics)
        mlflow.log_artifacts(str(artifact_dir))
```

Document that registry aliases are deferred; Phase 2 writes local artifacts and MLflow runs.

- [ ] **Step 5: Verify**

```bash
uv run pytest tests/unit/ml_pipeline/test_risk_training.py -q
```

Expected: pass.

---

## Task 6 - Add risk inference and satellite aggregation

**Files:**
- Create: `packages/ml_pipeline/src/ml_pipeline/inference/risk.py`
- Test: `tests/unit/ml_pipeline/test_risk_inference.py`

- [ ] **Step 1: Write inference tests**

```python
from __future__ import annotations

import json

import pytest

from shared.constants import RiskLevel
from ml_pipeline.features.risk_features import PAIR_CONTEXT_FEATURE_NAMES
from ml_pipeline.inference.risk import (
    RiskModelBundle,
    aggregate_satellite_risk,
    assert_bundle_feature_order,
    risk_score_from_predicted_miss_distance,
)


def test_assert_bundle_feature_order_rejects_drift() -> None:
    with pytest.raises(ValueError):
        assert_bundle_feature_order(tuple(reversed(PAIR_CONTEXT_FEATURE_NAMES)))


def test_risk_score_from_predicted_miss_distance_uses_rule_based_mapping() -> None:
    result = risk_score_from_predicted_miss_distance(
        predicted_miss_distance_km=2.0,
        relative_velocity_km_s=14.0,
        primary_altitude_km=430.0,
        secondary_altitude_km=435.0,
        primary_bstar=0.0002,
        secondary_bstar=0.0003,
        hours_to_tca=4.0,
    )

    assert result.score > 0.5
    assert result.risk_level in {RiskLevel.MEDIUM, RiskLevel.HIGH, RiskLevel.CRITICAL}


def test_aggregate_satellite_risk_uses_max_recent_conjunction() -> None:
    result = aggregate_satellite_risk(
        norad_id=25544,
        conjunctions=[
            {"id": 1, "risk_score": 0.2, "risk_level": RiskLevel.LOW},
            {"id": 2, "risk_score": 0.8, "risk_level": RiskLevel.CRITICAL},
        ],
    )

    assert result.risk_score == 0.8
    assert result.representative_conjunction_id == 2
    assert result.aggregation == "max_recent_conjunction_risk"
```

- [ ] **Step 2: Run test to verify it fails**

```bash
uv run pytest tests/unit/ml_pipeline/test_risk_inference.py -q
```

Expected: fail because `inference.risk` does not exist.

- [ ] **Step 3: Add implementation**

```python
from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from shared.constants import ObjectType, RiskLevel
from shared.schemas.ml import SatelliteRiskResponse
from xgboost import XGBRegressor

from ml_pipeline.features.risk_features import PAIR_CONTEXT_FEATURE_NAMES, vectorize_feature_map
from ml_pipeline.scoring.rule_based import RiskScore, compute_rule_based_risk


@dataclass(frozen=True)
class RiskModelBundle:
    model: XGBRegressor
    model_version: str
    feature_names: tuple[str, ...]


def assert_bundle_feature_order(feature_names: tuple[str, ...]) -> None:
    if feature_names != PAIR_CONTEXT_FEATURE_NAMES:
        raise ValueError("Model feature_names do not match PAIR_CONTEXT_FEATURE_NAMES")


def load_risk_model_bundle(artifact_dir: Path) -> RiskModelBundle | None:
    model_path = artifact_dir / "model.json"
    metadata_path = artifact_dir / "metadata.json"
    if not model_path.exists() or not metadata_path.exists():
        return None
    metadata = json.loads(metadata_path.read_text())
    feature_names = tuple(metadata["feature_names"])
    assert_bundle_feature_order(feature_names)
    model = XGBRegressor()
    model.load_model(model_path)
    return RiskModelBundle(
        model=model,
        model_version=str(metadata["model_version"]),
        feature_names=feature_names,
    )


def predict_miss_distance_km(bundle: RiskModelBundle, features: dict[str, float]) -> float:
    vector = vectorize_feature_map(features, bundle.feature_names).reshape(1, -1)
    return max(0.0, float(bundle.model.predict(vector)[0]))


def risk_score_from_predicted_miss_distance(
    predicted_miss_distance_km: float,
    relative_velocity_km_s: float,
    primary_altitude_km: float,
    secondary_altitude_km: float,
    primary_bstar: float,
    secondary_bstar: float,
    hours_to_tca: float,
    primary_object_type: ObjectType = ObjectType.UNKNOWN,
    secondary_object_type: ObjectType = ObjectType.UNKNOWN,
) -> RiskScore:
    return compute_rule_based_risk(
        miss_distance_km=predicted_miss_distance_km,
        relative_velocity_km_s=relative_velocity_km_s,
        primary_object_type=primary_object_type,
        secondary_object_type=secondary_object_type,
        primary_altitude_km=primary_altitude_km,
        secondary_altitude_km=secondary_altitude_km,
        primary_bstar=primary_bstar,
        secondary_bstar=secondary_bstar,
        hours_to_tca=hours_to_tca,
    )


def aggregate_satellite_risk(norad_id: int, conjunctions: list[dict[str, Any]]) -> SatelliteRiskResponse:
    generated_at = datetime.now(UTC)
    if not conjunctions:
        return SatelliteRiskResponse(
            norad_id=norad_id,
            risk_score=0.0,
            risk_level=RiskLevel.LOW,
            source="no_recent_conjunctions",
            model_version="none",
            generated_at=generated_at,
            aggregation="max_recent_conjunction_risk",
            fallback_reason="No stored conjunctions are available for this satellite.",
        )

    highest = max(conjunctions, key=lambda row: float(row["risk_score"]))
    return SatelliteRiskResponse(
        norad_id=norad_id,
        risk_score=float(highest["risk_score"]),
        risk_level=RiskLevel(str(highest["risk_level"])),
        source="aggregate_recent_conjunctions",
        model_version=str(highest.get("model_version", "rule_based_v1")),
        generated_at=generated_at,
        aggregation="max_recent_conjunction_risk",
        representative_conjunction_id=int(highest["id"]) if highest.get("id") is not None else None,
    )
```

- [ ] **Step 4: Verify**

```bash
uv run pytest tests/unit/ml_pipeline/test_risk_inference.py -q
uv run mypy packages/ml_pipeline
```

Expected: pass.

---

## Task 7 - Train and package Isolation Forest anomaly detection

**Files:**
- Create: `packages/ml_pipeline/src/ml_pipeline/training/anomaly_model.py`
- Test: `tests/unit/ml_pipeline/test_anomaly_training.py`

- [ ] **Step 1: Write anomaly training tests**

```python
from __future__ import annotations

from ml_pipeline.training.anomaly_model import (
    build_fixture_anomaly_rows,
    train_isolation_forest,
)


def test_train_isolation_forest_detects_injected_maneuver(tmp_path) -> None:
    rows, injected_indices = build_fixture_anomaly_rows()

    result = train_isolation_forest(rows, tmp_path, contamination=0.05)

    assert result.metrics["injected_detection_rate"] > 0.0
    assert result.metrics["mean_injected_anomaly_score"] < result.metrics["mean_baseline_anomaly_score"]
    assert (result.artifact_dir / "model.joblib").exists()
    assert injected_indices
```

- [ ] **Step 2: Run test to verify it fails**

```bash
uv run pytest tests/unit/ml_pipeline/test_anomaly_training.py -q
```

Expected: fail because the training module does not exist.

- [ ] **Step 3: Add implementation**

Use `sklearn.ensemble.IsolationForest`, `joblib.dump`, and metadata JSON. Do not report `precision@k`; report:

- `injected_detection_rate`
- `mean_injected_anomaly_score`
- `mean_baseline_anomaly_score`
- `contamination`

- [ ] **Step 4: Verify**

```bash
uv run pytest tests/unit/ml_pipeline/test_anomaly_training.py -q
```

Expected: pass.

---

## Task 8 - Add lightweight anomaly inference service

**Files:**
- Create: `packages/ml_pipeline/src/ml_pipeline/inference/anomaly.py`
- Test: `tests/unit/ml_pipeline/test_anomaly_inference.py`

- [ ] **Step 1: Write inference tests**

```python
from __future__ import annotations

from datetime import UTC, datetime

from shared.schemas.ml import SatelliteAnomalyResponse
from ml_pipeline.inference.anomaly import fallback_anomaly_response


def test_fallback_anomaly_response_is_explicit() -> None:
    response = fallback_anomaly_response(
        norad_id=25544,
        reason="Need at least two TLE records.",
        generated_at=datetime(2026, 5, 30, tzinfo=UTC),
    )

    assert isinstance(response, SatelliteAnomalyResponse)
    assert response.source == "insufficient_tle_history"
    assert response.is_anomaly is False
    assert response.fallback_reason == "Need at least two TLE records."
```

- [ ] **Step 2: Run test to verify it fails**

```bash
uv run pytest tests/unit/ml_pipeline/test_anomaly_inference.py -q
```

Expected: fail because the inference module does not exist.

- [ ] **Step 3: Add implementation**

Implement:

- `load_anomaly_model_bundle(artifact_dir: Path) -> AnomalyModelBundle | None`
- `score_latest_delta(bundle, latest_features) -> tuple[float, bool]`
- `fallback_anomaly_response(...) -> SatelliteAnomalyResponse`

Use `source="isolation_forest"` when the model is used and `source="insufficient_tle_history"` or `source="model_unavailable"` for fallbacks.

- [ ] **Step 4: Verify**

```bash
uv run pytest tests/unit/ml_pipeline/test_anomaly_inference.py -q
uv run mypy packages/ml_pipeline
```

Expected: pass.

---

## Task 9 - Add explanation service for conjunction details

**Files:**
- Create: `packages/ml_pipeline/src/ml_pipeline/explainability/risk_explanations.py`
- Test: `tests/unit/ml_pipeline/test_risk_explanations.py`

- [ ] **Step 1: Write explanation tests**

```python
from __future__ import annotations

from shared.constants import ObjectType, RiskLevel
from ml_pipeline.explainability.risk_explanations import rule_based_explanation


def test_rule_based_explanation_returns_ranked_contributions() -> None:
    response = rule_based_explanation(
        conjunction_id=7,
        risk_score=0.62,
        risk_level=RiskLevel.HIGH,
        factors={"miss_distance": 0.9, "relative_velocity": 0.8, "urgency": 0.2},
    )

    assert response.source == "rule_based_fallback"
    assert response.contributions[0].contribution >= response.contributions[-1].contribution
```

- [ ] **Step 2: Run test to verify it fails**

```bash
uv run pytest tests/unit/ml_pipeline/test_risk_explanations.py -q
```

Expected: fail because the explainability module does not exist.

- [ ] **Step 3: Add implementation**

Implement a three-level explanation path:

1. SHAP values when SHAP and a loaded XGBoost bundle are available.
2. XGBoost feature importance when SHAP is unavailable.
3. Rule-based factor contributions when no model artifact is available.

Every response must include `source` and `fallback_reason` when not using SHAP.

- [ ] **Step 4: Verify**

```bash
uv run pytest tests/unit/ml_pipeline/test_risk_explanations.py -q
```

Expected: pass.

---

## Task 10 - Wire API endpoints

**Files:**
- Create: `apps/api/src/api/services/ml_service.py`
- Modify: `apps/api/src/api/routes/satellites.py`
- Modify: `apps/api/src/api/routes/conjunctions.py`
- Test: `tests/unit/api/test_satellite_ml_routes.py`
- Test: `tests/unit/api/test_conjunction_explanation_route.py`

- [ ] **Step 1: Write API tests**

Add tests for:

- `/api/v1/satellites/{norad_id}/risk` returns max stored conjunction risk for that satellite.
- `/api/v1/satellites/{norad_id}/risk` returns LOW fallback if satellite exists but has no conjunctions.
- `/api/v1/satellites/{norad_id}/risk` returns 404 if satellite does not exist.
- `/api/v1/satellites/{norad_id}/anomaly` returns fallback if fewer than two TLEs exist.
- `/api/v1/conjunctions/{conjunction_id}/explanation` returns rule-based contributions when no model artifact exists.
- `/api/v1/conjunctions/{conjunction_id}/explanation` returns 404 if conjunction does not exist.

- [ ] **Step 2: Run tests to verify they fail**

```bash
uv run pytest tests/unit/api/test_satellite_ml_routes.py tests/unit/api/test_conjunction_explanation_route.py -q
```

Expected: fail because routes do not exist.

- [ ] **Step 3: Add service functions**

Implement:

- `get_satellite_risk_response(session: Session, norad_id: int) -> SatelliteRiskResponse | None`
- `get_satellite_anomaly_response(session: Session, norad_id: int) -> SatelliteAnomalyResponse | None`
- `get_conjunction_explanation_response(session: Session, conjunction_id: int) -> ConjunctionExplanationResponse | None`

The satellite risk service must query stored conjunction rows where `primary_norad_id == norad_id` or `secondary_norad_id == norad_id`, then call `aggregate_satellite_risk`.

- [ ] **Step 4: Add routes**

```python
@router.get("/{norad_id}/risk", response_model=SatelliteRiskResponse)
def get_satellite_risk(norad_id: int, session: Session = Depends(get_db)) -> SatelliteRiskResponse:
    result = get_satellite_risk_response(session, norad_id)
    if result is None:
        raise HTTPException(status_code=404, detail=f"Satellite {norad_id} not found")
    return result


@router.get("/{norad_id}/anomaly", response_model=SatelliteAnomalyResponse)
def get_satellite_anomaly(norad_id: int, session: Session = Depends(get_db)) -> SatelliteAnomalyResponse:
    result = get_satellite_anomaly_response(session, norad_id)
    if result is None:
        raise HTTPException(status_code=404, detail=f"Satellite {norad_id} not found")
    return result
```

For conjunctions:

```python
@router.get("/{conjunction_id}/explanation", response_model=ConjunctionExplanationResponse)
def get_conjunction_explanation(
    conjunction_id: int,
    session: Session = Depends(get_db),
) -> ConjunctionExplanationResponse:
    result = get_conjunction_explanation_response(session, conjunction_id)
    if result is None:
        raise HTTPException(status_code=404, detail=f"Conjunction {conjunction_id} not found")
    return result
```

- [ ] **Step 5: Verify**

```bash
uv run pytest tests/unit/api/test_satellite_ml_routes.py tests/unit/api/test_conjunction_explanation_route.py -q
```

Expected: pass.

---

## Task 11 - Add CLI training entrypoints

**Files:**
- Create: `packages/ml_pipeline/src/ml_pipeline/cli.py`
- Modify: `Makefile`
- Test: CLI help commands

- [ ] **Step 1: Add CLI**

Commands:

```bash
uv run python -m ml_pipeline.cli train-risk --database-url sqlite:///orbitguard.db --artifact-dir artifacts/models/risk
uv run python -m ml_pipeline.cli train-anomaly --database-url sqlite:///orbitguard.db --artifact-dir artifacts/models/anomaly --contamination 0.05
```

- [ ] **Step 2: Add Makefile targets**

```makefile
train-risk:
	uv run python -m ml_pipeline.cli train-risk --database-url $(DATABASE_URL) --artifact-dir artifacts/models/risk

train-anomaly:
	uv run python -m ml_pipeline.cli train-anomaly --database-url $(DATABASE_URL) --artifact-dir artifacts/models/anomaly --contamination 0.05

train-ml: train-risk train-anomaly
```

- [ ] **Step 3: Verify**

```bash
uv run python -m ml_pipeline.cli --help
uv run python -m ml_pipeline.cli train-risk --help
uv run python -m ml_pipeline.cli train-anomaly --help
```

Expected: commands print help and exit 0.

---

## Task 12 - Document Phase 2 behavior

**Files:**
- Modify: `README.md`
- Modify: `docs/HANDOFF.md`

- [ ] Add this note:

```md
Phase 2 ML note: the XGBoost model predicts miss distance from orbital,
metadata, and space-weather context features. It intentionally does not train
on the rule-based score's direct inputs, and it is not an operational collision
probability model. Satellite risk is an aggregate over stored conjunctions for
that object.
```

- [ ] Document local artifacts:

```md
- Risk model artifacts: `artifacts/models/risk/<model_version>/`
- Anomaly model artifacts: `artifacts/models/anomaly/<model_version>/`
- MLflow local runs: `mlruns/`
```

- [ ] Document deviation from the full spec:

```md
Phase 2 stores local model artifacts and MLflow runs. Model registry aliases and
hot-reload are deferred to the deployment/MLOps phase.
```

---

## Task 13 - Full verification and commit

- [ ] Run focused backend tests:

```bash
uv run pytest tests/unit/ml_pipeline tests/unit/api/test_satellite_ml_routes.py tests/unit/api/test_conjunction_explanation_route.py -q
```

- [ ] Run full backend tests:

```bash
uv run pytest -q
```

- [ ] Run lint/type/security:

```bash
make lint
uv run bandit -r apps packages -q
```

- [ ] Check frontend only if frontend files changed:

```bash
cd apps/web && pnpm test && pnpm lint && pnpm build
```

- [ ] Commit:

```bash
git status
git add packages/ml_pipeline packages/shared apps/api tests README.md docs Makefile pyproject.toml uv.lock
git commit -m "feat(ml): add phase 2 risk and anomaly inference"
```

---

## Execution Order

1. Schemas.
2. Non-leaky risk feature builder and feature-order tests.
3. Anomaly feature builder.
4. Dataset rows and matrix materialization.
5. XGBoost miss-distance training.
6. Risk inference and satellite aggregation.
7. Isolation Forest training.
8. Anomaly inference.
9. Explanation service.
10. API services/routes.
11. CLI and docs.
12. Full verification and commit.

This corrected plan avoids the two blockers in the first version: label leakage and undefined per-object pairwise features.
