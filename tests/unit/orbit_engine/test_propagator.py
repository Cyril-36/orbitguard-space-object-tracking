from datetime import UTC, datetime, timedelta

import pytest
from orbit_engine.exceptions import PropagationValidityError
from orbit_engine.models import PositionResult, PropagationWindow, TLERecord
from orbit_engine.propagator import propagate_batch, propagate_single, propagate_window
from orbit_engine.tle_parser import parse_tle

from tests.conftest import ISS_TLE_LINE1, ISS_TLE_LINE2, ISS_TLE_NAME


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

    def test_timezone_normalization_equivalence(self, iss_tle: TLERecord):
        from datetime import timezone

        at_utc = iss_tle.epoch + timedelta(hours=1)
        # Convert to EST timezone (UTC-5)
        est = timezone(timedelta(hours=-5))
        at_est = at_utc.astimezone(est)

        result_utc = propagate_single(iss_tle, at_utc)
        result_est = propagate_single(iss_tle, at_est)

        # Check coordinates and timestamp representation (normalized to UTC)
        assert result_utc.teme_position_km == result_est.teme_position_km
        assert result_utc.latitude_deg == result_est.latitude_deg
        assert result_utc.longitude_deg == result_est.longitude_deg
        assert result_utc.altitude_km == result_est.altitude_km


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
        at = datetime(2024, 1, 1, 12, 0, 0, tzinfo=UTC)
        results = propagate_batch([], at)
        assert results == []


def test_make_position_result():
    from orbit_engine.propagator import _make_position_result

    ts = datetime(2026, 5, 30, 12, 0, 0, tzinfo=UTC)
    result = _make_position_result(
        norad_id=12345,
        timestamp=ts,
        teme_pos=(1000.0, 2000.0, 3000.0),
        teme_vel=(1.0, 2.0, 3.0),
        bstar=0.0001,
    )
    assert isinstance(result, PositionResult)
    assert result.norad_id == 12345
    assert result.timestamp == ts
    assert result.teme_position_km == (1000.0, 2000.0, 3000.0)
    assert result.teme_velocity_km_s == (1.0, 2.0, 3.0)
    assert result.bstar == 0.0001
    assert result.itrs_position_km is not None
    assert result.latitude_deg is not None
    assert result.longitude_deg is not None
    assert result.altitude_km is not None
