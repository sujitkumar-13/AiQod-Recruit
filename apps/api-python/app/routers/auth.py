from __future__ import annotations

from datetime import datetime, timezone
import uuid
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse

from ..core.adapters import get_board_adapter
from ..core.duplicate import normalize_email
from ..core.payload_mapper import build_board_payload, sanitize_text
from ..core.security import (
    UserSessionClaims,
    hash_password,
    issue_capture_token,
    issue_extension_token,
    issue_user_token,
    require_user_bearer,
    verify_password,
)
from ..models.schemas import PostingRun, UserAccount, UserPublic, to_api_dict
from ..storage.base import AtsStore
from ..storage.helpers import now_iso

TERMINAL_STATUSES = {"published", "failed"}
DUPLICATE_RUN_WINDOW_SEC = 15 * 60


def _parse_iso_ts(value: str) -> float:
    cleaned = value.replace("Z", "+00:00")
    return datetime.fromisoformat(cleaned).timestamp()


def _to_public_user(user: UserAccount) -> UserPublic:
    return UserPublic(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        company_name=user.company_name,
        tenant_id=user.tenant_id,
        created_at=user.created_at,
    )


def create_auth_router(store: AtsStore) -> APIRouter:
    router = APIRouter(tags=["auth"])

    @router.post("/api/auth/register", status_code=201)
    async def register_user(request: Request):
        body = await request.json()
        if not isinstance(body, dict):
            raise HTTPException(status_code=400, detail="Request body must be a JSON object.")

        raw_email = body.get("email")
        email = normalize_email(raw_email) if isinstance(raw_email, str) else None
        if not email:
            raise HTTPException(status_code=400, detail="A valid email address is required.")

        raw_password = body.get("password")
        if not isinstance(raw_password, str) or len(raw_password) < 8:
            raise HTTPException(
                status_code=400,
                detail="Password must be at least 8 characters long.",
            )

        raw_name = body.get("fullName")
        full_name = sanitize_text(raw_name) if isinstance(raw_name, str) else ""
        if len(full_name) < 2:
            raise HTTPException(status_code=400, detail="Full name is required.")

        raw_company = body.get("companyName")
        company_name = sanitize_text(raw_company) if isinstance(raw_company, str) else ""
        if len(company_name) < 2:
            raise HTTPException(status_code=400, detail="Company name is required.")

        user = UserAccount(
            id=f"usr-{uuid.uuid4().hex[:10]}",
            email=email,
            full_name=full_name,
            company_name=company_name,
            tenant_id=f"tenant-{uuid.uuid4().hex[:8]}",
            password_hash=hash_password(raw_password),
            created_at=now_iso(),
        )
        try:
            created = await store.create_user(user)
        except ValueError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc

        token, expires_at = issue_user_token(
            user_id=created.id,
            email=created.email,
            tenant_id=created.tenant_id,
            full_name=created.full_name,
            company_name=created.company_name,
        )
        return {
            "token": token,
            "expiresAt": expires_at,
            "user": to_api_dict(_to_public_user(created)),
        }

    @router.post("/api/auth/login")
    async def login_user(request: Request):
        body = await request.json()
        if not isinstance(body, dict):
            raise HTTPException(status_code=400, detail="Request body must be a JSON object.")

        raw_email = body.get("email")
        email = normalize_email(raw_email) if isinstance(raw_email, str) else None
        raw_password = body.get("password")
        if not email or not isinstance(raw_password, str) or not raw_password:
            raise HTTPException(status_code=400, detail="Email and password are required.")

        user = await store.get_user_by_email(email)
        if not user or not verify_password(raw_password, user.password_hash):
            raise HTTPException(status_code=401, detail="Invalid email or password.")

        token, expires_at = issue_user_token(
            user_id=user.id,
            email=user.email,
            tenant_id=user.tenant_id,
            full_name=user.full_name,
            company_name=user.company_name,
        )
        return {
            "token": token,
            "expiresAt": expires_at,
            "user": to_api_dict(_to_public_user(user)),
        }

    @router.get("/api/auth/me")
    async def get_current_user(claims: UserSessionClaims = Depends(require_user_bearer)):
        user = await store.get_user_by_id(claims.user_id)
        if not user:
            raise HTTPException(status_code=401, detail="User account no longer exists.")
        return {"user": to_api_dict(_to_public_user(user))}

    @router.post("/api/auth/extension-token", status_code=201)
    async def create_extension_token(
        request: Request,
        user_claims: UserSessionClaims = Depends(require_user_bearer),
    ):
        body = await request.json()
        if not isinstance(body, dict):
            raise HTTPException(status_code=400, detail="Request body must be a JSON object.")

        raw_job_id = body.get("jobId")
        raw_board_id = body.get("boardId")
        allow_duplicate = body.get("allowDuplicate") is True

        if (
            not isinstance(raw_job_id, str)
            or not raw_job_id.strip()
            or not isinstance(raw_board_id, str)
            or not raw_board_id.strip()
        ):
            raise HTTPException(
                status_code=400,
                detail="Both jobId and boardId strings are required to issue a session token.",
            )

        job_id = raw_job_id.strip()
        board_id = raw_board_id.strip()

        job = await store.get_job(job_id, tenant_id=user_claims.tenant_id)
        if not job:
            raise HTTPException(status_code=404, detail="Job requisition not found.")

        adapter = get_board_adapter(board_id)
        if not adapter:
            raise HTTPException(status_code=404, detail="Board adapter not found.")
        if not adapter.enabled:
            raise HTTPException(
                status_code=400,
                detail=f"{adapter.display_name} is not enabled for automated posting yet ({adapter.statusLabel if hasattr(adapter, 'statusLabel') else adapter.status_label}).",
            )

        payload = build_board_payload(job, adapter)
        if not payload.is_valid_for_launch:
            return JSONResponse(
                status_code=422,
                content={
                    "error": "Job requisition is missing required fields for this job board.",
                    "missingRequiredFields": [to_api_dict(i) for i in payload.missing_required_fields],
                },
            )

        if not allow_duplicate:
            existing_runs = await store.list_posting_runs(
                tenant_id=user_claims.tenant_id,
                job_id=job.id,
                board_id=adapter.board_id,
            )
            now_ts = datetime.now(timezone.utc).timestamp()
            active_run = next(
                (
                    r
                    for r in existing_runs
                    if r.status not in TERMINAL_STATUSES
                    and (now_ts - _parse_iso_ts(r.updated_at)) < DUPLICATE_RUN_WINDOW_SEC
                ),
                None,
            )
            if active_run:
                return JSONResponse(
                    status_code=409,
                    content={
                        "error": f"An active posting run ({active_run.run_id}) is already in progress for {adapter.short_name}.",
                        "existingRun": to_api_dict(active_run),
                    },
                )

        run_id = f"run-{uuid.uuid4().hex[:8]}"
        ts = now_iso()

        initial_run = PostingRun(
            run_id=run_id,
            tenant_id=user_claims.tenant_id,
            job_id=job.id,
            job_title=job.title,
            board_id=adapter.board_id,
            board_name=adapter.display_name,
            adapter_version=adapter.version,
            status="not_started",
            filled_fields=[],
            unfilled_fields=[],
            published_url=None,
            error_message=None,
            created_at=ts,
            updated_at=ts,
        )
        await store.upsert_posting_run(initial_run)

        token, expires_at = issue_extension_token(
            user_email=user_claims.email,
            tenant_id=user_claims.tenant_id,
            job_id=job.id,
            board_id=adapter.board_id,
            run_id=run_id,
        )

        return {
            "token": token,
            "expiresAt": expires_at,
            "run": to_api_dict(initial_run),
        }

    @router.post("/api/auth/capture-token", status_code=201)
    async def create_capture_token(
        request: Request,
        user_claims: UserSessionClaims = Depends(require_user_bearer),
    ):
        raw_bytes = await request.body()
        if raw_bytes.strip():
            body = await request.json()
            if not isinstance(body, dict):
                raise HTTPException(status_code=400, detail="Request body must be a JSON object.")

        token, expires_at = issue_capture_token(
            user_email=user_claims.email,
            tenant_id=user_claims.tenant_id,
        )
        return {
            "token": token,
            "expiresAt": expires_at,
            "purpose": "candidate_capture",
        }

    return router
