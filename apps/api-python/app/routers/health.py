from __future__ import annotations

from datetime import datetime, timezone
from fastapi import APIRouter


def create_health_router(storage_driver: str = "json") -> APIRouter:
    router = APIRouter(tags=["health"])

    @router.get("/api/health")
    async def get_health():
        return {
            "ok": True,
            "service": "yourats-api-python",
            "storage": storage_driver,
            "timestamp": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z"),
        }

    return router
