from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from shared.database.engine import create_db_and_tables

from api.config import settings
from api.routes.conjunctions import router as conjunctions_router
from api.routes.health import router as health_router
from api.routes.orbits import router as orbits_router
from api.routes.satellites import router as satellites_router
from api.routes.weather import router as weather_router


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    create_db_and_tables()
    yield


app = FastAPI(
    title="OrbitGuard API",
    description="Space Object Tracking & Collision Risk Intelligence",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health_router)
app.include_router(satellites_router)
app.include_router(orbits_router)
app.include_router(conjunctions_router)
app.include_router(weather_router)
