from datetime import UTC, datetime

from data_pipeline.sources.noaa import kp_row_to_weather
from shared.database.models import SpaceWeather


def test_kp_row_to_weather_parses_valid_row():
    row = ["2026-05-30 13:00:00.000", "4.67", "fraction", "a_running", "10"]
    weather = kp_row_to_weather(row)

    assert isinstance(weather, SpaceWeather)
    assert weather.timestamp == datetime(2026, 5, 30, 13, 0, 0, tzinfo=UTC)
    assert weather.kp_index == 4.67
    assert weather.storm_level == "MINOR"
    assert weather.source == "NOAA"


def test_kp_row_to_weather_handles_bad_formats():
    assert kp_row_to_weather([]) is None
    assert kp_row_to_weather(["bad_time", "3.0"]) is None
    assert kp_row_to_weather(["2026-05-30 13:00:00", "not_a_float"]) is None
