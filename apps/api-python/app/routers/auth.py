from __future__ import annotations

from datetime import datetime, timezone
import uuid
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse

from ..core.adapters import get_board_adapter
from ..core.payload_mapper import build_board_payload, sanitize_text
from ..core.security import issue_capture_token, issue_extension_token
from ..models.schemas import PostingRun, to_api_dict
from ..storage.base import AtsStore

TERMINAL_STATUSES = {"published", "failed"}
DUPLICATE_RUN_WINDOW_SEC = 15 * 60


def _parse_iso_ts(value: str) -> float:
    cleaned = value.replace("Z", "+00:00")
    return datetime.fromisoformat(cleaned).timestamp()


def create_auth_router(store: AtsStore) -> APIRouter:
    router = APIRouter(tags=["auth"])

    @router.post("/api/auth/extension-token", status_code=201)
    async def create_extension_token(request: Request):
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

        job = await store.get_job(job_id)
        if not job:
            raise HTTPException(status_code=404, detail="Job requisition not found.")

        adapter = get_board_adapter(board_id)
        if not adapter:
            raise HTTPException(status_code=404, detail="Board adapter not found.")
        if not adapter.enabled:
            raise HTTPException(
                status_code=400,
                detail=f"{adapter.display_name} is not enabled for automated posting yet ({adapter.status_label}).",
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
            existing_runs = await store.list_posting_runs(job_id=job.id, board_id=adapter.board_id)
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
        now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")

        initial_run = PostingRun(
            run_id=run_id,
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
            created_at=now_iso,
            updated_at=now_iso,
        )
        await store.upsert_posting_run(initial_run)

        token, expires_at = issue_extension_token(
            user_email=job.recruiter_contact.email or "recruiter@talonbridge.io",
            tenant_id="tenant-aetheris",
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
    async def create_capture_token(request: Request):
        raw_bytes = await request.body()
        body = {}
        if raw_bytes.strip():
            body = await request.json()
            if not isinstance(body, dict):
                raise HTTPException(status_code=400, detail="Request body must be a JSON object.")

        raw_email = body.get("recruiterEmail")
        email = (
            sanitize_text(raw_email)
            if isinstance(raw_email, str) and raw_email.strip()
            else "recruiter@aetheris.example.com"
        )
        token, expires_at = issue_capture_token(
            user_email=email,
            tenant_id="tenant-aetheris",
        )
        return {
            "token": token,
            "expiresAt": expires_at,
            "purpose": "candidate_capture",
        }

    return router
