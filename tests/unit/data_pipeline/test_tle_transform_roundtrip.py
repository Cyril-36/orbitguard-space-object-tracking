from datetime import UTC, datetime

from data_pipeline.transforms.tle_transform import db_record_to_tle
from shared.database.models import TLERecordDB

from tests.conftest import ISS_TLE_LINE1, ISS_TLE_LINE2


def test_db_record_to_tle_roundtrip():
    db = TLERecordDB(
        norad_id=25544,
        epoch=datetime(2008, 9, 20, 12, 25, 40, tzinfo=UTC),
        mean_motion=15.72125391,
        eccentricity=0.0006703,
        inclination=51.6416,
        raan=247.4627,
        arg_perigee=130.536,
        mean_anomaly=325.0288,
        bstar=-1.1606e-5,
        tle_line1=ISS_TLE_LINE1,
        tle_line2=ISS_TLE_LINE2,
    )

    tle = db_record_to_tle(db)

    assert tle.norad_id == 25544
    assert tle.line1 == ISS_TLE_LINE1
    assert tle.mean_motion == 15.72125391
    assert tle.bstar == -1.1606e-5
