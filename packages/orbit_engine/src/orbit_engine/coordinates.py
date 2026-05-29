from __future__ import annotations

from datetime import datetime

from astropy import units as u
from astropy.coordinates import ITRS, TEME, CartesianRepresentation, EarthLocation
from astropy.time import Time


def _ensure_utc(ts: datetime) -> None:
    """Raise ValueError if datetime is not UTC-aware."""
    if ts.tzinfo is None:
        raise ValueError(
            f"datetime must be UTC-aware, got naive datetime: {ts}. "
            "Use datetime(..., tzinfo=timezone.utc)"
        )


def teme_to_itrs(
    position_teme_km: tuple[float, float, float],
    timestamp: datetime,
) -> tuple[float, float, float]:
    """Convert TEME position to ITRS/ECEF via astropy frame rotation.

    Args:
        position_teme_km: (x, y, z) in km in TEME frame
        timestamp: UTC-aware datetime

    Returns:
        (x, y, z) in km in ITRS frame
    """
    _ensure_utc(timestamp)
    t = Time(timestamp, scale="utc")

    teme_coord = TEME(
        CartesianRepresentation(
            x=position_teme_km[0] * u.km,
            y=position_teme_km[1] * u.km,
            z=position_teme_km[2] * u.km,
        ),
        obstime=t,
    )

    itrs_coord = teme_coord.transform_to(ITRS(obstime=t))
    cart = itrs_coord.cartesian

    return (
        float(cart.x.to(u.km).value),
        float(cart.y.to(u.km).value),
        float(cart.z.to(u.km).value),
    )


def itrs_to_lla(
    position_itrs_km: tuple[float, float, float],
) -> tuple[float, float, float]:
    """Convert ITRS/ECEF Cartesian to geodetic (lat, lon, alt) on WGS84.

    Args:
        position_itrs_km: (x, y, z) in km in ITRS frame

    Returns:
        (latitude_deg, longitude_deg, altitude_km)
    """
    location = EarthLocation.from_geocentric(
        x=position_itrs_km[0] * u.km,
        y=position_itrs_km[1] * u.km,
        z=position_itrs_km[2] * u.km,
    )

    geodetic = location.geodetic
    return (
        float(geodetic.lat.deg),
        float(geodetic.lon.deg),
        float(geodetic.height.to(u.km).value),
    )


def teme_to_lla(
    position_teme_km: tuple[float, float, float],
    timestamp: datetime,
) -> tuple[float, float, float]:
    """Convenience: TEME -> LLA in one call.

    Args:
        position_teme_km: (x, y, z) in km in TEME frame
        timestamp: UTC-aware datetime

    Returns:
        (latitude_deg, longitude_deg, altitude_km)
    """
    itrs = teme_to_itrs(position_teme_km, timestamp)
    return itrs_to_lla(itrs)
