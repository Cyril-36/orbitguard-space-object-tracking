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
