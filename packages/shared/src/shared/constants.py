from __future__ import annotations

from enum import Enum


class ObjectType(str, Enum):
    PAYLOAD = "PAYLOAD"
    ROCKET_BODY = "ROCKET_BODY"
    DEBRIS = "DEBRIS"
    UNKNOWN = "UNKNOWN"


class OrbitClass(str, Enum):
    LEO = "LEO"  # Low Earth Orbit (< 2000 km)
    MEO = "MEO"  # Medium Earth Orbit (2000 - 35786 km)
    GEO = "GEO"  # Geostationary (~ 35786 km)
    HEO = "HEO"  # Highly Elliptical Orbit
    SSO = "SSO"  # Sun-Synchronous Orbit


class RiskLevel(str, Enum):
    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"
    CRITICAL = "CRITICAL"


class PredictionType(str, Enum):
    POSITION = "POSITION"
    RISK_SCORE = "RISK_SCORE"
    ANOMALY = "ANOMALY"


# Physical constants
EARTH_RADIUS_KM = 6378.137
MU_EARTH_KM3_S2 = 398600.4418

# Orbit class altitude boundaries (km)
LEO_MAX_ALT_KM = 2000.0
GEO_ALT_KM = 35786.0
GEO_TOLERANCE_KM = 200.0


def classify_orbit(altitude_km: float, eccentricity: float, inclination_deg: float) -> OrbitClass:
    """Classify orbit regime from orbital parameters."""
    if eccentricity > 0.25:
        return OrbitClass.HEO
    if abs(altitude_km - GEO_ALT_KM) < GEO_TOLERANCE_KM:
        return OrbitClass.GEO
    if altitude_km < LEO_MAX_ALT_KM:
        if 96.0 < inclination_deg < 100.0:
            return OrbitClass.SSO
        return OrbitClass.LEO
    return OrbitClass.MEO
