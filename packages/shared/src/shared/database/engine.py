from __future__ import annotations

import os
from collections.abc import Generator
from functools import lru_cache
from importlib import import_module
from typing import Any

from sqlalchemy import event
from sqlalchemy.engine import Engine
from sqlmodel import Session, SQLModel, create_engine


@lru_cache(maxsize=1)
def get_engine() -> Engine:
    """Create SQLAlchemy engine from DATABASE_URL env var.

    Defaults to SQLite for local development.
    Uses conservative pool settings for Neon free tier in production.
    """
    database_url = os.getenv("DATABASE_URL", "sqlite:///./orbitguard.db")

    connect_args: dict[str, bool] = {}
    pool_kwargs: dict[str, object] = {}

    if database_url.startswith("sqlite"):
        connect_args["check_same_thread"] = False
    else:
        # PostgreSQL (Neon) — conservative pool for free tier
        pool_kwargs = {"pool_size": 2, "max_overflow": 0, "pool_pre_ping": True}

    engine = create_engine(database_url, connect_args=connect_args, **pool_kwargs)

    # Enable WAL mode for SQLite (better concurrent read/write)
    if database_url.startswith("sqlite"):

        @event.listens_for(engine, "connect")
        def set_sqlite_pragma(dbapi_connection: Any, connection_record: Any) -> None:
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA journal_mode=WAL")
            cursor.close()

    return engine


def create_db_and_tables() -> None:
    """Create all tables defined by SQLModel metadata."""
    import_module("shared.database.models")
    SQLModel.metadata.create_all(get_engine())


def get_session() -> Generator[Session, None, None]:
    """Yield a SQLModel session, closing it after use."""
    with Session(get_engine()) as session:
        yield session
