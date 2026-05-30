from api.config import Settings


def test_settings_defaults():
    settings = Settings()
    assert settings.api_host == "127.0.0.1"
