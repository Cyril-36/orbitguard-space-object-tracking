from datetime import UTC

import pytest
from orbit_engine.models import TLERecord
from orbit_engine.tle_parser import parse_tle, parse_tle_file, validate_tle

from tests.conftest import ISS_TLE_LINE1, ISS_TLE_LINE2, ISS_TLE_NAME


class TestValidateTLE:
    def test_valid_iss_tle(self):
        # Canonical Vallado TLE has verified-valid checksums.
        assert validate_tle(ISS_TLE_LINE1, ISS_TLE_LINE2) is True

    def test_invalid_checksum(self):
        # Flip the last checksum digit to something definitely wrong.
        last = ISS_TLE_LINE1[-1]
        wrong = "0" if last != "0" else "1"
        bad_line1 = ISS_TLE_LINE1[:-1] + wrong
        assert validate_tle(bad_line1, ISS_TLE_LINE2) is False

    def test_wrong_line_numbers(self):
        assert validate_tle(ISS_TLE_LINE2, ISS_TLE_LINE1) is False

    def test_wrong_length(self):
        assert validate_tle("too short", ISS_TLE_LINE2) is False

    def test_bad_checksum_char(self):
        # Place a non-digit character (e.g., "A" or space) at the checksum position
        bad_line1 = ISS_TLE_LINE1[:-1] + "A"
        assert validate_tle(bad_line1, ISS_TLE_LINE2) is False


class TestParseTLE:
    def test_parse_iss(self):
        tle = parse_tle(ISS_TLE_NAME, ISS_TLE_LINE1, ISS_TLE_LINE2)
        assert isinstance(tle, TLERecord)
        assert tle.norad_id == 25544
        assert tle.name == "ISS (ZARYA)"
        assert tle.inclination == pytest.approx(51.6416, abs=0.01)
        assert tle.eccentricity == pytest.approx(0.0006703, abs=1e-7)
        assert tle.mean_motion == pytest.approx(15.72125391, abs=0.001)
        assert tle.epoch.tzinfo == UTC
        assert tle.epoch.year == 2008

    def test_parse_extracts_bstar(self):
        # BSTAR field "-11606-4" => -0.11606e-4
        tle = parse_tle(ISS_TLE_NAME, ISS_TLE_LINE1, ISS_TLE_LINE2)
        assert tle.bstar == pytest.approx(-0.11606e-4, rel=1e-3)


class TestParseTLEFile:
    def test_parse_multi_tle_string(self):
        content = f"""{ISS_TLE_NAME}
{ISS_TLE_LINE1}
{ISS_TLE_LINE2}
{ISS_TLE_NAME}
{ISS_TLE_LINE1}
{ISS_TLE_LINE2}
"""
        tles = parse_tle_file(content)
        assert len(tles) == 2
        assert tles[0].norad_id == 25544
        assert tles[1].norad_id == 25544

    def test_parse_empty_string(self):
        tles = parse_tle_file("")
        assert tles == []

    def test_parse_skips_blank_lines(self):
        content = f"""

{ISS_TLE_NAME}
{ISS_TLE_LINE1}
{ISS_TLE_LINE2}

"""
        tles = parse_tle_file(content)
        assert len(tles) == 1
