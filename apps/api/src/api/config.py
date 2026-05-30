from __future__ import annotations

from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    database_url: str = "sqlite:///./orbitguard.db"
    api_host: str = "127.0.0.1"
    api_port: int = 8000
    max_trajectory_days: int = 7
    min_trajectory_step_seconds: int = 30
    cors_origins: list[str] = ["http://localhost:3000", "http://localhost:5173"]

    model_config = {"env_file": ".env", "env_file_encoding": "utf-8", "extra": "ignore"}


settings = Settings()
