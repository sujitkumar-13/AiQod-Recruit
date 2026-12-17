from __future__ import annotations

from contextlib import asynccontextmanager
import json
from typing import Optional
from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from .config import load_settings
from .routers.adapters import create_adapters_router
from .routers.auth import create_auth_router
from .routers.candidates import create_candidates_router
from .routers.health import create_health_router
from .routers.jobs import create_jobs_router
from .routers.posting import create_posting_router
from .storage.base import AtsStore
from .storage.json_store import LocalJsonStore
from .storage.mongo_store import MongoAtsStore


def create_app(store: Optional[AtsStore] = None) -> FastAPI:
    settings = load_settings()

    if store is not None:
        active_store = store
    elif settings.store_driver == "mongo":
        if not settings.mongodb_uri:
            raise RuntimeError("MONGODB_URI must be configured in .env when STORE_DRIVER=mongo.")
        active_store = MongoAtsStore(
            mongodb_uri=settings.mongodb_uri,
            db_name=settings.mongodb_db_name,
            resume_dir=settings.data_file_path.parent / "resumes",
        )
    else:
        active_store = LocalJsonStore(settings.data_file_path)

    storage_driver = "mongodb" if isinstance(active_store, MongoAtsStore) else "json"

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        if isinstance(active_store, MongoAtsStore):
            await active_store.ensure_ready()
        try:
            yield
        finally:
            if isinstance(active_store, MongoAtsStore):
                await active_store.close()

    app = FastAPI(title="YourATS Python API", version="1.0.0", lifespan=lifespan)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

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

    app.include_router(create_health_router(storage_driver))
    app.include_router(create_jobs_router(active_store))
    app.include_router(create_adapters_router(active_store))
    app.include_router(create_auth_router(active_store))
    app.include_router(create_posting_router(active_store))
    app.include_router(create_candidates_router(active_store))

    if settings.env == "production" and settings.angular_dist_dir.exists():
        app.mount("/", StaticFiles(directory=str(settings.angular_dist_dir), html=True), name="spa")

    return app


app = create_app()
