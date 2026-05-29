from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime


@dataclass(frozen=True)
class TLERecord:
    """Parsed two-line element set."""

    norad_id: int
    name: str
    line1: str
    line2: str
    epoch: datetime  # Must be UTC-aware
    mean_motion: float  # rev/day
    eccentricity: float
    inclination: float  # degrees
    raan: float  # degrees (Right Ascension of Ascending Node)
    arg_perigee: float  # degrees
    mean_anomaly: float  # degrees
    bstar: float  # drag term (1/Earth radii)


@dataclass(frozen=True)
class PositionResult:
    """Propagated satellite state in multiple reference frames."""

    norad_id: int
    timestamp: datetime  # Must be UTC-aware
    # TEME frame (raw SGP4 output)
    teme_position_km: tuple[float, float, float]
    teme_velocity_km_s: tuple[float, float, float]
    # ITRS/ECEF frame
    itrs_position_km: tuple[float, float, float]
    # Geodetic (for display / Cesium)
    latitude_deg: float
    longitude_deg: float
    altitude_km: float
    # Drag term carried through for ML feature access
    bstar: float


@dataclass(frozen=True)
class PropagationWindow:
    """Configuration for a propagation run."""

    start: datetime  # Must be UTC-aware
    end: datetime  # Must be UTC-aware
    step_seconds: int = 60


@dataclass(frozen=True)
class ConjunctionEvent:
    """A detected close approach between two objects."""

    primary_norad_id: int
    secondary_norad_id: int
    tca: datetime  # Time of Closest Approach (UTC-aware)
    miss_distance_km: float
    relative_velocity_km_s: float
    primary_position: PositionResult
    secondary_position: PositionResult
