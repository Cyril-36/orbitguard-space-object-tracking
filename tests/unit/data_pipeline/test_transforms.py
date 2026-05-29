import pytest

from orbit_engine.tle_parser import parse_tle
from data_pipeline.transforms.tle_transform import tle_to_space_object, tle_to_db_record
from shared.database.models import SpaceObject, TLERecordDB
from shared.constants import OrbitClass

from tests.conftest import ISS_TLE_NAME, ISS_TLE_LINE1, ISS_TLE_LINE2


@pytest.fixture
def iss_tle():
    return parse_tle(ISS_TLE_NAME, ISS_TLE_LINE1, ISS_TLE_LINE2)


class TestTleToSpaceObject:
    def test_creates_space_object(self, iss_tle):
        obj = tle_to_space_object(iss_tle)
        assert isinstance(obj, SpaceObject)
        assert obj.norad_id == 25544
        assert obj.name == "ISS (ZARYA)"
        assert obj.orbit_class == OrbitClass.LEO

    def test_classifies_orbit(self, iss_tle):
        obj = tle_to_space_object(iss_tle)
        # ISS is in LEO (~400 km)
        assert obj.orbit_class == OrbitClass.LEO


class TestTleToDbRecord:
    def test_creates_db_record(self, iss_tle):
        record = tle_to_db_record(iss_tle)
        assert isinstance(record, TLERecordDB)
        assert record.norad_id == 25544
        assert record.eccentricity == pytest.approx(0.0006703, abs=1e-7)
        assert record.tle_line1 == ISS_TLE_LINE1
        assert record.tle_line2 == ISS_TLE_LINE2
