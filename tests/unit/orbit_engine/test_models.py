from datetime import UTC, datetime

import pytest
from orbit_engine.models import ConjunctionEvent, PositionResult, PropagationWindow, TLERecord


class TestTLERecord:
    def test_create_tle_record(self):
        tle = TLERecord(
            norad_id=25544,
            name="ISS (ZARYA)",
            line1="1 25544U 98067A   24001.50000000  .00016717  00000-0  10270-3 0  9025",
            line2="2 25544  51.6400 208.9163 0006703 300.2578  59.8042 15.49560532  1000",
            epoch=datetime(2024, 1, 1, 12, 0, 0, tzinfo=UTC),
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
            epoch=datetime(2024, 1, 1, 12, 0, 0, tzinfo=UTC),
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
            timestamp=datetime(2024, 1, 1, 12, 0, 0, tzinfo=UTC),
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
            start=datetime(2024, 1, 1, tzinfo=UTC),
            end=datetime(2024, 1, 2, tzinfo=UTC),
        )
        assert window.step_seconds == 60

    def test_custom_step(self):
        window = PropagationWindow(
            start=datetime(2024, 1, 1, tzinfo=UTC),
            end=datetime(2024, 1, 2, tzinfo=UTC),
            step_seconds=300,
        )
        assert window.step_seconds == 300


class TestConjunctionEvent:
    def test_create_conjunction_event(self):
        ts = datetime(2024, 1, 1, 12, 0, 0, tzinfo=UTC)
        primary_pos = PositionResult(
            norad_id=25544,
            timestamp=ts,
            teme_position_km=(4000.0, 3000.0, 3500.0),
            teme_velocity_km_s=(5.0, -4.0, 3.0),
            itrs_position_km=(4100.0, 2900.0, 3500.0),
            latitude_deg=28.5,
            longitude_deg=-80.6,
            altitude_km=408.0,
            bstar=1e-4,
        )
        secondary_pos = PositionResult(
            norad_id=99999,
            timestamp=ts,
            teme_position_km=(4005.0, 3002.0, 3501.0),
            teme_velocity_km_s=(-5.0, 4.0, -3.0),
            itrs_position_km=(4105.0, 2902.0, 3501.0),
            latitude_deg=28.6,
            longitude_deg=-80.5,
            altitude_km=409.0,
            bstar=2e-4,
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
