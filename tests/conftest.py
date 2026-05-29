# tests/conftest.py
from datetime import datetime, timezone

import pytest  # noqa: F401  (imported so test modules can rely on conftest discovery)

# Canonical Vallado ISS TLE — the standard SGP4 reference TLE.
# Verified-valid checksums (ends in 2927 / 3537). Epoch: 2008-09-20 ~12:25:40 UTC.
# Using this guarantees validate_tle() passes and matches published SGP4 test vectors.
# All propagation tests are epoch-RELATIVE so the 2008 epoch is irrelevant to assertions.
ISS_TLE_NAME = "ISS (ZARYA)"
ISS_TLE_LINE1 = "1 25544U 98067A   08264.51782528 -.00002182  00000-0 -11606-4 0  2927"
ISS_TLE_LINE2 = "2 25544  51.6416 247.4627 0006703 130.5360 325.0288 15.72125391563537"

# Canonical epoch parsed from the TLE above, for tests that need an absolute time.
ISS_TLE_EPOCH = datetime(2008, 9, 20, 12, 25, 40, tzinfo=timezone.utc)
