from __future__ import annotations

import os
from collections.abc import Generator
from functools import lru_cache

from sqlalchemy import event
from sqlmodel import Session, SQLModel, create_engine


@lru_cache(maxsize=1)
def get_engine():
    """Create SQLAlchemy engine from DATABASE_URL env var.

    Defaults to SQLite for local development.
    Uses conservative pool settings for Neon free tier in production.
    """
    database_url = os.getenv("DATABASE_URL", "sqlite:///./orbitguard.db")

    connect_args = {}
    pool_kwargs = {}

    if database_url.startswith("sqlite"):
        connect_args["check_same_thread"] = False
    else:
        # PostgreSQL (Neon) — conservative pool for free tier
        pool_kwargs = {"pool_size": 2, "max_overflow": 0, "pool_pre_ping": True}

    engine = create_engine(database_url, connect_args=connect_args, **pool_kwargs)

    # Enable WAL mode for SQLite (better concurrent read/write)
    if database_url.startswith("sqlite"):

        @event.listens_for(engine, "connect")
        def set_sqlite_pragma(dbapi_connection, connection_record):
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA journal_mode=WAL")
            cursor.close()

    return engine


def create_db_and_tables() -> None:
    """Create all tables defined by SQLModel metadata."""
    SQLModel.metadata.create_all(get_engine())


def get_session() -> Generator[Session, None, None]:
    """Yield a SQLModel session, closing it after use."""
    with Session(get_engine()) as session:
        yield session
