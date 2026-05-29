from __future__ import annotations

import numpy as np
from orbit_engine.models import TLERecord
from shared.constants import EARTH_RADIUS_KM as _RE
from shared.constants import MU_EARTH_KM3_S2 as _MU
from shared.constants import ObjectType, classify_orbit
from shared.database.models import SpaceObject, TLERecordDB


def _altitude_from_mean_motion(mean_motion: float, eccentricity: float) -> float:
    """Approximate average altitude (km) from mean motion (rev/day)."""
    n_rad_s = mean_motion * 2.0 * np.pi / 86400.0
    a = (_MU / (n_rad_s**2)) ** (1.0 / 3.0)
    return a * (1.0 - eccentricity) - _RE  # perigee altitude


def tle_to_space_object(tle: TLERecord) -> SpaceObject:
    """Convert a physics TLERecord to a SpaceObject DB record."""
    alt = _altitude_from_mean_motion(tle.mean_motion, tle.eccentricity)
    orbit_class = classify_orbit(alt, tle.eccentricity, tle.inclination)

    return SpaceObject(
        norad_id=tle.norad_id,
        name=tle.name,
        object_type=ObjectType.UNKNOWN,  # CelesTrak doesn't always provide this
        orbit_class=orbit_class,
    )


def tle_to_db_record(tle: TLERecord) -> TLERecordDB:
    """Convert a physics TLERecord to a TLERecordDB record."""
    return TLERecordDB(
        norad_id=tle.norad_id,
        epoch=tle.epoch,
        mean_motion=tle.mean_motion,
        eccentricity=tle.eccentricity,
        inclination=tle.inclination,
        raan=tle.raan,
        arg_perigee=tle.arg_perigee,
        mean_anomaly=tle.mean_anomaly,
        bstar=tle.bstar,
        tle_line1=tle.line1,
        tle_line2=tle.line2,
    )
