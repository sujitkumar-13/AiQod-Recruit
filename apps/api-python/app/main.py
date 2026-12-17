from __future__ import annotations

import json
from typing import Optional
from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from .config import load_settings
from .routers.adapters import create_adapters_router
from .routers.auth import create_auth_router
from .routers.candidates import create_candidates_router
from .routers.health import router as health_router
from .routers.jobs import create_jobs_router
from .routers.posting import create_posting_router
from .storage.base import AtsStore
from .storage.json_store import LocalJsonStore


def create_app(store: Optional[AtsStore] = None) -> FastAPI:
    settings = load_settings()
    active_store = store or LocalJsonStore(settings.data_file_path)

    app = FastAPI(title="YourATS Python API", version="1.0.0")

    @app.middleware("http")
    async def add_security_headers(request: Request, call_next):
        try:
            response = await call_next(request)
        except json.JSONDecodeError:
            return JSONResponse(status_code=400, content={"error": "Malformed JSON request body."})
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        return response

    @app.exception_handler(HTTPException)
    async def http_exception_handler(_request: Request, exc: HTTPException):
        if isinstance(exc.detail, dict):
            return JSONResponse(status_code=exc.status_code, content=exc.detail)
        return JSONResponse(status_code=exc.status_code, content={"error": str(exc.detail)})

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(_request: Request, _exc: RequestValidationError):
        return JSONResponse(status_code=400, content={"error": "Invalid request payload."})

    app.include_router(health_router)
    app.include_router(create_jobs_router(active_store))
    app.include_router(create_adapters_router(active_store))
    app.include_router(create_auth_router(active_store))
    app.include_router(create_posting_router(active_store))
    app.include_router(create_candidates_router(active_store))

    if settings.env == "production" and settings.angular_dist_dir.exists():
        app.mount("/", StaticFiles(directory=str(settings.angular_dist_dir), html=True), name="spa")

    return app


app = create_app()
