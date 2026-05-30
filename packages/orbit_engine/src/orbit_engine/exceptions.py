from __future__ import annotations


class OrbitEngineError(Exception):
    """Base exception for orbit_engine package."""


class PropagationValidityError(OrbitEngineError):
    """Raised when propagation is requested too far from TLE epoch."""

    def __init__(self, norad_id: int, tle_age_hours: float, max_hours: float) -> None:
        self.norad_id = norad_id
        self.tle_age_hours = tle_age_hours
        self.max_hours = max_hours
        super().__init__(
            f"TLE for NORAD {norad_id} is {tle_age_hours:.1f}h old, "
            f"exceeding {max_hours:.0f}h limit"
        )


class OrbitDecayedError(OrbitEngineError):
    """Raised when SGP4 returns a non-zero error code (e.g., decayed orbit)."""

    def __init__(self, norad_id: int, error_code: int) -> None:
        self.norad_id = norad_id
        self.error_code = error_code
        super().__init__(
            f"SGP4 error code {error_code} for NORAD {norad_id} — orbit may have decayed"
        )


class NaiveDatetimeError(ValueError):
    """Raised when a timezone-naive datetime is passed to a timezone-aware interface."""
