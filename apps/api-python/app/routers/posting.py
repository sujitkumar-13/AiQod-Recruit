from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, Optional
import uuid
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from ..core.payload_mapper import sanitize_text
from ..core.security import (
    ExtensionTokenClaims,
    UserSessionClaims,
    is_safe_published_url,
    require_extension_bearer,
    require_user_bearer,
)
from ..models.schemas import (
    FailedFieldTelemetry,
    FillTelemetryEvent,
    PostingRun,
    UnfilledFieldReport,
    VALID_POSTING_STATUSES,
    to_api_dict,
)
from ..storage.base import AtsStore


def create_posting_router(store: AtsStore) -> APIRouter:
    router = APIRouter(tags=["posting"])

    @router.get("/api/posting-runs")
    async def list_runs(
        user: UserSessionClaims = Depends(require_user_bearer),
        job_id: Optional[str] = Query(default=None, alias="jobId"),
        board_id: Optional[str] = Query(default=None, alias="boardId"),
        status: Optional[str] = Query(default=None),
        q: Optional[str] = Query(default=None),
    ):
        runs = await store.list_posting_runs(
            tenant_id=user.tenant_id,
            job_id=job_id,
            board_id=board_id,
            status=status,
            q=q,
        )
        return {"runs": [to_api_dict(r) for r in runs]}

    @router.post("/api/jobs/{job_id}/board-status")
    async def update_board_status(
        job_id: str,
        request: Request,
        claims: ExtensionTokenClaims = Depends(require_extension_bearer),
    ):
        if claims.job_id != job_id:
            raise HTTPException(status_code=403, detail="Token jobId mismatch.")

        body = await request.json()
        if not isinstance(body, dict):
            raise HTTPException(status_code=400, detail="Request body must be a JSON object.")

        board_id = body.get("boardId") or claims.board_id
        if board_id != claims.board_id:
            raise HTTPException(status_code=403, detail="Token boardId mismatch.")

        run_id = body.get("runId") or claims.run_id
        if run_id != claims.run_id:
            raise HTTPException(status_code=403, detail="Token runId mismatch.")

        status_val = body.get("status")
        if not isinstance(status_val, str) or status_val not in VALID_POSTING_STATUSES:
            raise HTTPException(status_code=400, detail="Invalid posting status value.")

        published_url_raw = body.get("publishedUrl")
        if "publishedUrl" in body and published_url_raw is not None:
            if not isinstance(published_url_raw, str) or not is_safe_published_url(published_url_raw):
                raise HTTPException(
                    status_code=400,
                    detail="Published URL must use http, https, or sandbox route.",
                )

        job = await store.get_job(job_id, tenant_id=claims.tenant_id)
        adapter = await store.get_adapter(str(board_id))
        if not job or not adapter:
            raise HTTPException(status_code=404, detail="Job or board adapter not found.")

        existing = await store.get_posting_run(str(run_id), tenant_id=claims.tenant_id)
        if existing and existing.status == "published" and status_val != "published":
            raise HTTPException(
                status_code=409,
                detail="Cannot revert an already published run back to an earlier stage.",
            )

        now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")

        raw_adapter_ver = body.get("adapterVersion")
        adapter_version = (
            sanitize_text(raw_adapter_ver)
            if isinstance(raw_adapter_ver, str) and raw_adapter_ver.strip()
            else adapter.version
        )

        raw_filled = body.get("filledFields")
        filled_fields = (
            [sanitize_text(str(f)) for f in raw_filled]
            if isinstance(raw_filled, list)
            else (existing.filled_fields if existing else [])
        )

        raw_unfilled = body.get("unfilledFields")
        if isinstance(raw_unfilled, list):
            unfilled_fields = [
                UnfilledFieldReport(
                    board_field_id=sanitize_text(str(u.get("boardFieldId", ""))),
                    label=sanitize_text(str(u.get("label", ""))),
                    reason=sanitize_text(str(u.get("reason", ""))),
                    required=bool(u.get("required", False)),
                )
                for u in raw_unfilled
                if isinstance(u, dict)
            ]
        else:
            unfilled_fields = existing.unfilled_fields if existing else []

        if "publishedUrl" in body:
            published_url = sanitize_text(published_url_raw) if published_url_raw else None
        else:
            published_url = existing.published_url if existing else None

        if "errorMessage" in body:
            err_msg = body.get("errorMessage")
            error_message = sanitize_text(str(err_msg)) if err_msg else None
        else:
            error_message = existing.error_message if existing else None

        updated_run = PostingRun(
            run_id=str(run_id),
            tenant_id=claims.tenant_id,
            job_id=job.id,
            job_title=job.title,
            board_id=adapter.board_id,
            board_name=adapter.display_name,
            adapter_version=adapter_version,
            status=status_val,  # type: ignore[arg-type]
            filled_fields=filled_fields,
            unfilled_fields=unfilled_fields,
            published_url=published_url,
            error_message=error_message,
            created_at=existing.created_at if existing else now_iso,
            updated_at=now_iso,
        )
        await store.upsert_posting_run(updated_run)
        return {"run": to_api_dict(updated_run)}

    @router.post("/api/telemetry/fill-run", status_code=201)
    async def record_fill_telemetry(
        request: Request,
        claims: ExtensionTokenClaims = Depends(require_extension_bearer),
    ):
        body = await request.json()
        if not isinstance(body, dict):
            raise HTTPException(status_code=400, detail="Request body must be a JSON object.")

        board_id = body.get("boardId") or claims.board_id
        if board_id != claims.board_id:
            raise HTTPException(status_code=403, detail="Token boardId mismatch.")

        run_id = body.get("runId") or claims.run_id
        if run_id != claims.run_id:
            raise HTTPException(status_code=403, detail="Token runId mismatch.")

        def safe_count(val: object) -> int:
            try:
                num = int(float(val))  # type: ignore[arg-type]
                return num if num >= 0 else 0
            except Exception:
                return 0

        raw_failed = body.get("failedFields")
        failed_fields = (
            [
                FailedFieldTelemetry(
                    board_field_id=sanitize_text(str(f.get("boardFieldId", ""))),
                    reason=sanitize_text(str(f.get("reason", ""))),
                )
                for f in raw_failed
                if isinstance(f, dict)
            ]
            if isinstance(raw_failed, list)
            else []
        )

        event = FillTelemetryEvent(
            id=f"tel-{uuid.uuid4().hex[:8]}",
            tenant_id=claims.tenant_id,
            run_id=str(run_id),
            job_id=claims.job_id,
            board_id=str(board_id),
            adapter_version=sanitize_text(str(body.get("adapterVersion") or "1.0.0")),
            total_fields=safe_count(body.get("totalFields")),
            filled_count=safe_count(body.get("filledCount")),
            failed_fields=failed_fields,
            duration_ms=safe_count(body.get("durationMs")),
            timestamp=datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z"),
        )
        await store.record_telemetry(event)
        return {"event": to_api_dict(event)}

    @router.get("/api/telemetry/fill-run")
    async def list_telemetry(user: UserSessionClaims = Depends(require_user_bearer)):
        events = await store.list_telemetry(tenant_id=user.tenant_id)
        return {"events": [to_api_dict(e) for e in events]}

    @router.get("/api/telemetry/alerts")
    async def list_telemetry_alerts(user: UserSessionClaims = Depends(require_user_bearer)):
        events = await store.list_telemetry(tenant_id=user.tenant_id)
        grouped: Dict[str, Dict[str, Any]] = {}
        for ev in events:
            bucket = grouped.setdefault(
                ev.board_id,
                {
                    "boardId": ev.board_id,
                    "adapterVersion": ev.adapter_version,
                    "runs": 0,
                    "totalFields": 0,
                    "filledFields": 0,
                    "failedEvents": 0,
                },
            )
            bucket["runs"] += 1
            bucket["totalFields"] += ev.total_fields
            bucket["filledFields"] += ev.filled_count
            if ev.failed_fields:
                bucket["failedEvents"] += 1

        alerts = []
        for board_id, stats in grouped.items():
            total = max(1, stats["totalFields"])
            failure_rate = round((total - stats["filledFields"]) / total, 3)
            alerts.append(
                {
                    "boardId": board_id,
                    "adapterVersion": stats["adapterVersion"],
                    "runs": stats["runs"],
                    "failureRate": failure_rate,
                    "needsAttention": failure_rate >= 0.2,
                }
            )
        return {"alerts": alerts}

    return router
