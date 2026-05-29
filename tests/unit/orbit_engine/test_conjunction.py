import pytest
import numpy as np
from datetime import datetime, timedelta, timezone

from orbit_engine.conjunction import altitude_filter, screen_pairwise, find_tca
from orbit_engine.models import TLERecord, ConjunctionEvent, PropagationWindow
from orbit_engine.tle_parser import parse_tle

from tests.conftest import ISS_TLE_NAME, ISS_TLE_LINE1, ISS_TLE_LINE2


@pytest.fixture
def iss_tle() -> TLERecord:
    return parse_tle(ISS_TLE_NAME, ISS_TLE_LINE1, ISS_TLE_LINE2)


class TestAltitudeFilter:
    def test_same_altitude_passes(self, iss_tle: TLERecord):
        """Two identical TLEs should pass the altitude filter."""
        assert altitude_filter(iss_tle, iss_tle, margin_km=50.0) is True

    def test_different_regimes_rejected(self, iss_tle: TLERecord):
        """ISS (LEO ~400km) vs a GEO satellite should be rejected."""
        geo_tle = TLERecord(
            norad_id=99999,
            name="FAKE GEO",
            line1=ISS_TLE_LINE1,
            line2=ISS_TLE_LINE2,
            epoch=iss_tle.epoch,
            mean_motion=1.0027,  # ~GEO
            eccentricity=0.0001,
            inclination=0.1,
            raan=0.0,
            arg_perigee=0.0,
            mean_anomaly=0.0,
            bstar=0.0,
        )
        assert altitude_filter(iss_tle, geo_tle, margin_km=50.0) is False


class TestScreenPairwise:
    def test_identical_tle_detects_conjunction(self, iss_tle: TLERecord):
        """Screening an object against itself should always detect a conjunction (miss=0)."""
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
        assert len(events) >= 1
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

    def test_returns_conjunction_events(self, iss_tle: TLERecord):
        window = PropagationWindow(
            start=iss_tle.epoch,
            end=iss_tle.epoch + timedelta(minutes=10),
            step_seconds=60,
        )
        events = screen_pairwise(
            primary=iss_tle,
            secondaries=[iss_tle],
            window=window,
            threshold_km=10.0,
        )
        for event in events:
            assert isinstance(event, ConjunctionEvent)
            assert event.primary_norad_id == 25544
            assert event.secondary_norad_id == 25544
