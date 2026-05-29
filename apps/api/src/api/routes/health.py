from __future__ import annotations

from fastapi import APIRouter

router = APIRouter(prefix="/api/v1/health", tags=["health"])


@router.get("")
async def health():
    return {"status": "ok"}


@router.get("/ready")
async def ready():
    # Phase 2+: check DB, Redis, model loaded
    return {"status": "ready", "checks": {"database": "ok"}}
