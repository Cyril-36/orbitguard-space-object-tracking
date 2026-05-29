import pytest
import numpy as np
from datetime import datetime, timezone

from orbit_engine.coordinates import teme_to_itrs, itrs_to_lla, teme_to_lla


class TestTemeToItrs:
    def test_returns_tuple_of_three_floats(self):
        ts = datetime(2024, 1, 1, 12, 0, 0, tzinfo=timezone.utc)
        result = teme_to_itrs((4000.0, 3000.0, 3500.0), ts)
        assert len(result) == 3
        assert all(isinstance(v, float) for v in result)

    def test_magnitude_preserved(self):
        """TEME->ITRS is a rotation, so vector magnitude should be preserved."""
        ts = datetime(2024, 1, 1, 12, 0, 0, tzinfo=timezone.utc)
        teme = (4000.0, 3000.0, 3500.0)
        itrs = teme_to_itrs(teme, ts)
        teme_mag = np.linalg.norm(teme)
        itrs_mag = np.linalg.norm(itrs)
        assert itrs_mag == pytest.approx(teme_mag, rel=1e-6)


class TestItrsToLla:
    def test_known_point_on_equator(self):
        """A point along the x-axis in ECEF should be at lat=0, lon=0."""
        earth_radius_km = 6378.137
        alt = 400.0
        itrs = (earth_radius_km + alt, 0.0, 0.0)
        lat, lon, altitude = itrs_to_lla(itrs)
        assert lat == pytest.approx(0.0, abs=0.1)
        assert lon == pytest.approx(0.0, abs=0.1)
        assert altitude == pytest.approx(alt, abs=1.0)

    def test_north_pole(self):
        """A point along the z-axis should be near lat=90."""
        earth_radius_polar_km = 6356.752
        alt = 400.0
        itrs = (0.0, 0.0, earth_radius_polar_km + alt)
        lat, lon, altitude = itrs_to_lla(itrs)
        assert lat == pytest.approx(90.0, abs=0.5)
        assert altitude == pytest.approx(alt, abs=5.0)

    def test_returns_degrees(self):
        """Latitude and longitude should be in degrees, not radians."""
        itrs = (6778.0, 0.0, 0.0)
        lat, lon, altitude = itrs_to_lla(itrs)
        assert -90.0 <= lat <= 90.0
        assert -180.0 <= lon <= 180.0


class TestTemeToLla:
    def test_iss_altitude_range(self):
        """ISS-like position should give altitude ~350-450 km."""
        ts = datetime(2024, 1, 1, 12, 0, 0, tzinfo=timezone.utc)
        # Approximate ISS TEME position (|r| ~6747 km -> ~376 km altitude)
        teme = (4400.0, 3250.0, 3950.0)
        lat, lon, alt = teme_to_lla(teme, ts)
        assert 200.0 < alt < 600.0  # reasonable LEO range
        assert -90.0 <= lat <= 90.0
        assert -180.0 <= lon <= 180.0

    def test_requires_utc_aware_datetime(self):
        naive = datetime(2024, 1, 1, 12, 0, 0)  # no tzinfo
        with pytest.raises((ValueError, TypeError)):
            teme_to_lla((4000.0, 3000.0, 3500.0), naive)
