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
