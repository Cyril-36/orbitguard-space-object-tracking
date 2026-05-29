from __future__ import annotations

from collections.abc import Generator

from shared.database.engine import get_engine
from sqlmodel import Session


def get_db() -> Generator[Session, None, None]:
    with Session(get_engine()) as session:
        yield session
