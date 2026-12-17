from __future__ import annotations

from datetime import datetime, timezone
import hmac
import os
import re
from typing import Any, Dict, List, Literal, Optional, Tuple
import uuid
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from fastapi.responses import JSONResponse

from ..core.duplicate import detect_candidate_duplicate, normalize_email
from ..core.email_parser import parse_application_email
from ..core.payload_mapper import sanitize_text
from ..core.security import (
    ExtensionTokenClaims,
    UserSessionClaims,
    contains_forbidden_credential_keys,
    is_safe_http_url,
    require_capture_bearer,
    require_user_bearer,
)
from ..models.schemas import (
    CANDIDATE_STAGES,
    CandidateActivityNote,
    CandidateApplicationLink,
    CandidateRecord,
    CandidateResumeMeta,
    CandidateSourcePlatform,
    CandidateStage,
    DuplicateCheckResult,
    EmailImportLog,
    JobRequisition,
    ResumeUploadPayload,
    VALID_SOURCE_PLATFORMS,
    to_api_dict,
)
from ..storage.base import AtsStore


def create_candidates_router(store: AtsStore) -> APIRouter:
    router = APIRouter(tags=["candidates"])

    async def _save_candidate_with_duplicate_resolution(
        *,
        tenant_id: str,
        full_name: str,
        email: Optional[str],
        phone: Optional[str],
        profile_url: Optional[str],
        current_title: Optional[str],
        experience_summary: Optional[str],
        skills: List[str],
        source_platform: CandidateSourcePlatform,
        job: JobRequisition,
        stage: CandidateStage,
        resume_upload: Optional[ResumeUploadPayload],
        resolution: Literal["auto", "merge", "create_new"],
        target_candidate_id: Optional[str],
        note_action: Literal["captured", "email_imported"],
        note_summary_prefix: str,
    ) -> Tuple[bool, int, Dict[str, Any]]:
        existing_candidates = await store.list_candidates(tenant_id=tenant_id)
        duplicate: DuplicateCheckResult = detect_candidate_duplicate(
            full_name=full_name,
            email=email,
            phone=phone,
            profile_url=profile_url,
            existing_candidates=existing_candidates,
        )

        if duplicate.status == "conflict" and resolution == "auto":
            return (
                False,
                409,
                {
                    "error": duplicate.reason or "Duplicate candidate conflict requires manual confirmation.",
                    "duplicate": to_api_dict(duplicate),
                },
            )

        resume_meta: Optional[CandidateResumeMeta] = None
        if resume_upload is not None:
            try:
                resume_meta = await store.save_resume_file(resume_upload)
            except ValueError as exc:
                return (False, 400, {"error": str(exc)})

        now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")
        should_merge = resolution == "merge" or (
            duplicate.status == "exact_match" and resolution == "auto"
        )

        if should_merge and duplicate.matches:
            target_id = target_candidate_id or duplicate.matches[0].candidate_id
            matched = next(
                (c for c in existing_candidates if c.id == target_id),
                next(
                    (c for c in existing_candidates if c.id == duplicate.matches[0].candidate_id),
                    None,
                ),
            )
            if matched is not None:
                merged_skills = list(dict.fromkeys([*matched.skills, *skills]))
                next_apps = list(matched.applications)
                existing_idx = next(
                    (i for i, a in enumerate(next_apps) if a.job_id == job.id),
                    None,
                )
                if existing_idx is None:
                    next_apps.insert(
                        0,
                        CandidateApplicationLink(
                            job_id=job.id,
                            job_code=job.code,
                            job_title=job.title,
                            stage=stage,
                            source_platform=source_platform,
                            captured_at=now_iso,
                            updated_at=now_iso,
                        ),
                    )
                else:
                    prev = next_apps[existing_idx]
                    next_apps[existing_idx] = CandidateApplicationLink(
                        job_id=prev.job_id,
                        job_code=prev.job_code,
                        job_title=prev.job_title,
                        stage=stage,
                        source_platform=prev.source_platform,
                        captured_at=prev.captured_at,
                        updated_at=now_iso,
                    )

                updated_candidate = CandidateRecord(
                    id=matched.id,
                    tenant_id=matched.tenant_id,
                    full_name=matched.full_name or full_name,
                    email=matched.email if matched.email is not None else email,
                    phone=matched.phone if matched.phone is not None else phone,
                    profile_url=matched.profile_url if matched.profile_url is not None else profile_url,
                    current_title=current_title or matched.current_title,
                    experience_summary=experience_summary or matched.experience_summary,
                    skills=merged_skills,
                    source_platform=matched.source_platform,
                    resume=resume_meta or matched.resume,
                    applications=next_apps,
                    notes=[
                        CandidateActivityNote(
                            id=f"note-{uuid.uuid4().hex[:8]}",
                            action="merged",
                            summary=f"{note_summary_prefix} merged into existing profile for {job.code} ({stage}).",
                            timestamp=now_iso,
                        ),
                        *matched.notes,
                    ],
                    created_at=matched.created_at,
                    updated_at=now_iso,
                )
                await store.upsert_candidate(updated_candidate)
                return (
                    True,
                    200,
                    {
                        "action": "updated",
                        "candidate": updated_candidate,
                        "duplicate": duplicate,
                    },
                )

        new_candidate = CandidateRecord(
            id=f"cand-{uuid.uuid4().hex[:8]}",
            tenant_id=tenant_id,
            full_name=full_name,
            email=email,
            phone=phone,
            profile_url=profile_url,
            current_title=current_title,
            experience_summary=experience_summary,
            skills=skills,
            source_platform=source_platform,
            resume=resume_meta,
            applications=[
                CandidateApplicationLink(
                    job_id=job.id,
                    job_code=job.code,
                    job_title=job.title,
                    stage=stage,
                    source_platform=source_platform,
                    captured_at=now_iso,
                    updated_at=now_iso,
                )
            ],
            notes=[
                CandidateActivityNote(
                    id=f"note-{uuid.uuid4().hex[:8]}",
                    action=note_action,
                    summary=f"{note_summary_prefix} added to {job.code} ({stage}).",
                    timestamp=now_iso,
                )
            ],
            created_at=now_iso,
            updated_at=now_iso,
        )
        await store.upsert_candidate(new_candidate)
        return (
            True,
            201,
            {
                "action": "created",
                "candidate": new_candidate,
                "duplicate": duplicate,
            },
        )

    @router.get("/api/candidates")
    async def list_candidates(
        user: UserSessionClaims = Depends(require_user_bearer),
        job_id: Optional[str] = Query(default=None, alias="jobId"),
        stage: Optional[str] = Query(default=None),
        source: Optional[str] = Query(default=None),
        q: Optional[str] = Query(default=None),
    ):
        candidates = await store.list_candidates(
            tenant_id=user.tenant_id,
            job_id=job_id,
            stage=stage,
            source=source,
            q=q,
        )
        return {"candidates": [to_api_dict(c) for c in candidates]}

    @router.post("/api/candidates/check-duplicate")
    async def check_duplicate(
        request: Request,
        user: UserSessionClaims = Depends(require_user_bearer),
    ):
        body = await request.json()
        if not isinstance(body, dict):
            raise HTTPException(status_code=400, detail="Request body must be a JSON object.")

        existing = await store.list_candidates(tenant_id=user.tenant_id)
        result = detect_candidate_duplicate(
            full_name=body.get("fullName") if isinstance(body.get("fullName"), str) else None,
            email=body.get("email") if isinstance(body.get("email"), str) else None,
            phone=body.get("phone") if isinstance(body.get("phone"), str) else None,
            profile_url=body.get("profileUrl") if isinstance(body.get("profileUrl"), str) else None,
            existing_candidates=existing,
        )
        return to_api_dict(result)

    async def _handle_candidate_capture(
        request: Request,
        claims: ExtensionTokenClaims,
    ) -> JSONResponse:
        body = await request.json()
        if not isinstance(body, dict):
            raise HTTPException(status_code=400, detail="Request body must be a JSON object.")

        if contains_forbidden_credential_keys(body):
            raise HTTPException(
                status_code=400,
                detail="Credentials or cookies cannot be submitted to candidate capture.",
            )

        raw_name = body.get("fullName")
        full_name = sanitize_text(raw_name) if isinstance(raw_name, str) else ""
        if len(full_name) < 2:
            raise HTTPException(
                status_code=400,
                detail="Candidate full name is required (at least 2 characters).",
            )

        email: Optional[str] = None
        raw_email = body.get("email")
        if isinstance(raw_email, str) and raw_email.strip():
            normalized = normalize_email(raw_email)
            if not normalized:
                raise HTTPException(status_code=400, detail="Candidate email address is invalid.")
            email = normalized

        raw_phone = body.get("phone")
        phone = sanitize_text(raw_phone) if isinstance(raw_phone, str) and raw_phone.strip() else None

        profile_url: Optional[str] = None
        raw_url = body.get("profileUrl")
        if isinstance(raw_url, str) and raw_url.strip():
            cleaned_url = raw_url.strip()
            if not is_safe_http_url(cleaned_url):
                raise HTTPException(
                    status_code=400,
                    detail="Profile URL must start with http:// or https://.",
                )
            profile_url = cleaned_url

        raw_job_id = body.get("jobId")
        job_id = raw_job_id.strip() if isinstance(raw_job_id, str) else ""
        if not job_id:
            raise HTTPException(status_code=400, detail="Target jobId is required.")

        job = await store.get_job(job_id, tenant_id=claims.tenant_id)
        if not job:
            raise HTTPException(status_code=404, detail="Selected job requisition was not found.")

        raw_stage = body.get("stage")
        stage = raw_stage.strip() if isinstance(raw_stage, str) else "Sourced"
        if stage not in CANDIDATE_STAGES:
            raise HTTPException(status_code=400, detail="Invalid candidate pipeline stage.")

        raw_source = body.get("sourcePlatform")
        source_platform = raw_source.strip().lower() if isinstance(raw_source, str) else "manual"
        if source_platform not in VALID_SOURCE_PLATFORMS:
            raise HTTPException(status_code=400, detail="Unsupported candidate source platform.")

        raw_title = body.get("currentTitle")
        current_title = (
            sanitize_text(raw_title) if isinstance(raw_title, str) and raw_title.strip() else None
        )
        raw_exp = body.get("experienceSummary")
        experience_summary = (
            sanitize_text(raw_exp) if isinstance(raw_exp, str) and raw_exp.strip() else None
        )

        skills: List[str] = []
        raw_skills = body.get("skills")
        if isinstance(raw_skills, list):
            skills = list(dict.fromkeys(s for s in (sanitize_text(str(x)) for x in raw_skills) if s))
        elif isinstance(raw_skills, str) and raw_skills.strip():
            skills = list(
                dict.fromkeys(s for s in (sanitize_text(x) for x in raw_skills.split(",")) if s)
            )

        resume_upload: Optional[ResumeUploadPayload] = None
        raw_resume = body.get("resume")
        if "resume" in body and raw_resume is not None:
            if (
                not isinstance(raw_resume, dict)
                or not isinstance(raw_resume.get("fileName"), str)
                or not isinstance(raw_resume.get("contentBase64"), str)
            ):
                raise HTTPException(
                    status_code=400,
                    detail="Resume payload must contain fileName, mimeType, and contentBase64.",
                )
            mime_val = raw_resume.get("mimeType")
            resume_upload = ResumeUploadPayload(
                file_name=raw_resume["fileName"],
                mime_type=mime_val if isinstance(mime_val, str) else "application/octet-stream",
                content_base64=raw_resume["contentBase64"],
            )

        raw_res = body.get("resolution")
        resolution = raw_res.strip() if isinstance(raw_res, str) else "auto"
        if resolution not in ("auto", "merge", "create_new"):
            raise HTTPException(status_code=400, detail="Invalid duplicate resolution option.")

        ok, status_code, data = await _save_candidate_with_duplicate_resolution(
            tenant_id=claims.tenant_id,
            full_name=full_name,
            email=email,
            phone=phone,
            profile_url=profile_url,
            current_title=current_title,
            experience_summary=experience_summary,
            skills=skills,
            source_platform=source_platform,  # type: ignore[arg-type]
            job=job,
            stage=stage,  # type: ignore[arg-type]
            resume_upload=resume_upload,
            resolution=resolution,  # type: ignore[arg-type]
            target_candidate_id=(
                body.get("targetCandidateId")
                if isinstance(body.get("targetCandidateId"), str)
                else None
            ),
            note_action="captured",
            note_summary_prefix=f"Captured from {source_platform}",
        )

        if not ok:
            return JSONResponse(
                status_code=status_code,
                content={
                    "error": data["error"],
                    "duplicate": data.get("duplicate"),
                    "resolutionRequired": status_code == 409,
                },
            )

        return JSONResponse(
            status_code=status_code,
            content={
                "action": data["action"],
                "candidate": to_api_dict(data["candidate"]),
                "duplicate": to_api_dict(data["duplicate"]),
            },
        )

    @router.post("/api/candidates/capture")
    async def capture_candidate_api(
        request: Request,
        claims: ExtensionTokenClaims = Depends(require_capture_bearer),
    ):
        return await _handle_candidate_capture(request, claims)

    @router.post("/candidates/capture")
    async def capture_candidate_alias(
        request: Request,
        claims: ExtensionTokenClaims = Depends(require_capture_bearer),
    ):
        return await _handle_candidate_capture(request, claims)

    @router.get("/api/candidates/email-imports")
    async def list_email_imports(user: UserSessionClaims = Depends(require_user_bearer)):
        logs = await store.list_email_imports(tenant_id=user.tenant_id)
        return {"logs": [to_api_dict(item) for item in logs]}

    @router.post("/api/candidates/import-email")
    async def import_candidate_email(
        request: Request,
        user: UserSessionClaims = Depends(require_user_bearer),
    ):
        body = await request.json()
        return await _process_inbound_email_payload(body, tenant_id=user.tenant_id)

    @router.post("/api/webhooks/inbound-email")
    async def inbound_email_webhook(request: Request):
        expected_secret = os.getenv("INBOUND_WEBHOOK_SECRET", "").strip()
        if expected_secret:
            provided = request.headers.get("x-webhook-secret", "").strip()
            if not provided or not hmac.compare_digest(provided, expected_secret):
                raise HTTPException(status_code=401, detail="Invalid inbound email webhook secret.")

        body = await request.json()
        if not isinstance(body, dict):
            raise HTTPException(status_code=400, detail="Request body must be a JSON object.")

        tenant_id = body.get("tenantId")
        if not isinstance(tenant_id, str) or not tenant_id.strip():
            recipient = str(body.get("to") or body.get("recipient") or "")
            match = re.search(r"apply\+([a-z0-9-]+)@", recipient, re.IGNORECASE)
            tenant_id = match.group(1) if match else ""
        if not tenant_id:
            raise HTTPException(
                status_code=400,
                detail="Unable to resolve tenantId from webhook payload or recipient address.",
            )
        return await _process_inbound_email_payload(body, tenant_id=tenant_id.strip())

    async def _process_inbound_email_payload(body: Any, *, tenant_id: str) -> JSONResponse:
        if not isinstance(body, dict):
            raise HTTPException(status_code=400, detail="Request body must be a JSON object.")

        if contains_forbidden_credential_keys(body):
            raise HTTPException(
                status_code=400,
                detail="Email credentials cannot be submitted to inbound parser.",
            )

        jobs = await store.list_jobs(tenant_id=tenant_id)
        raw_att = body.get("attachment")
        attachment_obj = (
            ResumeUploadPayload(
                file_name=str(raw_att.get("fileName") or "resume.pdf"),
                mime_type=str(raw_att.get("mimeType") or "application/pdf"),
                content_base64=str(raw_att.get("contentBase64") or ""),
            )
            if isinstance(raw_att, dict)
            else None
        )

        parsed = parse_application_email(
            raw_email=body.get("rawEmail") if isinstance(body.get("rawEmail"), str) else None,
            sender=body.get("from") if isinstance(body.get("from"), str) else None,
            subject=body.get("subject") if isinstance(body.get("subject"), str) else None,
            text_body=body.get("textBody") if isinstance(body.get("textBody"), str) else None,
            html_body=body.get("htmlBody") if isinstance(body.get("htmlBody"), str) else None,
            attachment=attachment_obj,
            jobs=jobs,
        )

        raw_job_id = body.get("jobId")
        target_job_id = (
            raw_job_id.strip()
            if isinstance(raw_job_id, str) and raw_job_id.strip()
            else parsed.matched_job_id
        )
        job = (
            await store.get_job(target_job_id, tenant_id=tenant_id)
            if target_job_id
            else None
        )
        now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")

        if not job:
            log = EmailImportLog(
                id=f"eml-{uuid.uuid4().hex[:8]}",
                tenant_id=tenant_id,
                sender_email=parsed.sender_email,
                subject=parsed.subject,
                matched_job_id=None,
                matched_job_title=None,
                candidate_id=None,
                outcome="failed",
                attachment_name=parsed.attachment.file_name if parsed.attachment else None,
                imported_at=now_iso,
                message="Could not match email to an open ATS job requisition. Select a target job manually.",
            )
            await store.record_email_import(log)
            return JSONResponse(
                status_code=422,
                content={
                    "error": log.message,
                    "parsed": to_api_dict(parsed),
                    "log": to_api_dict(log),
                },
            )

        override_name = body.get("overrideFullName")
        candidate_name = (
            sanitize_text(override_name)
            if isinstance(override_name, str) and sanitize_text(override_name)
            else sanitize_text(parsed.full_name)
        )

        if len(candidate_name) < 2:
            log = EmailImportLog(
                id=f"eml-{uuid.uuid4().hex[:8]}",
                tenant_id=tenant_id,
                sender_email=parsed.sender_email,
                subject=parsed.subject,
                matched_job_id=job.id,
                matched_job_title=job.title,
                candidate_id=None,
                outcome="failed",
                attachment_name=parsed.attachment.file_name if parsed.attachment else None,
                imported_at=now_iso,
                message="Could not extract candidate name from email content.",
            )
            await store.record_email_import(log)
            return JSONResponse(
                status_code=422,
                content={
                    "error": log.message,
                    "parsed": to_api_dict(parsed),
                    "log": to_api_dict(log),
                },
            )

        raw_stage = body.get("stage")
        stage: CandidateStage = (
            raw_stage if isinstance(raw_stage, str) and raw_stage in CANDIDATE_STAGES else "Applied"
        )  # type: ignore[assignment]

        raw_res = body.get("resolution")
        resolution = (
            raw_res.strip()
            if isinstance(raw_res, str) and raw_res.strip() in ("auto", "merge", "create_new")
            else "auto"
        )

        src_platform: CandidateSourcePlatform = (
            "email" if parsed.source_platform == "manual" else parsed.source_platform
        )

        ok, status_code, data = await _save_candidate_with_duplicate_resolution(
            tenant_id=tenant_id,
            full_name=candidate_name,
            email=normalize_email(parsed.email),
            phone=sanitize_text(parsed.phone) if parsed.phone else None,
            profile_url=parsed.profile_url if parsed.profile_url and is_safe_http_url(parsed.profile_url) else None,
            current_title=sanitize_text(parsed.current_title) if parsed.current_title else None,
            experience_summary=sanitize_text(parsed.experience_summary) if parsed.experience_summary else None,
            skills=parsed.skills,
            source_platform=src_platform,
            job=job,
            stage=stage,
            resume_upload=parsed.attachment,
            resolution=resolution,  # type: ignore[arg-type]
            target_candidate_id=None,
            note_action="email_imported",
            note_summary_prefix=f"Imported via email ({parsed.subject})",
        )

        if not ok:
            dup_dict = data.get("duplicate")
            matches = dup_dict.get("matches", []) if isinstance(dup_dict, dict) else []
            first_cand_id = matches[0].get("candidateId") if matches else None
            log = EmailImportLog(
                id=f"eml-{uuid.uuid4().hex[:8]}",
                tenant_id=tenant_id,
                sender_email=parsed.sender_email,
                subject=parsed.subject,
                matched_job_id=job.id,
                matched_job_title=job.title,
                candidate_id=first_cand_id,
                outcome="conflict" if status_code == 409 else "failed",
                attachment_name=parsed.attachment.file_name if parsed.attachment else None,
                imported_at=now_iso,
                message=data["error"],
            )
            await store.record_email_import(log)
            return JSONResponse(
                status_code=status_code,
                content={
                    "error": log.message,
                    "parsed": to_api_dict(parsed),
                    "duplicate": dup_dict,
                    "resolutionRequired": status_code == 409,
                    "log": to_api_dict(log),
                },
            )

        saved_cand: CandidateRecord = data["candidate"]
        action: Literal["created", "updated"] = data["action"]
        log = EmailImportLog(
            id=f"eml-{uuid.uuid4().hex[:8]}",
            tenant_id=tenant_id,
            sender_email=parsed.sender_email,
            subject=parsed.subject,
            matched_job_id=job.id,
            matched_job_title=job.title,
            candidate_id=saved_cand.id,
            outcome=action,
            attachment_name=parsed.attachment.file_name if parsed.attachment else None,
            imported_at=now_iso,
            message=(
                f'{"Merged into existing" if action == "updated" else "Created new"} '
                f'candidate "{saved_cand.full_name}" under {job.code}.'
            ),
        )
        await store.record_email_import(log)
        return JSONResponse(
            status_code=status_code,
            content={
                "action": action,
                "parsed": to_api_dict(parsed),
                "candidate": to_api_dict(saved_cand),
                "duplicate": to_api_dict(data["duplicate"]),
                "log": to_api_dict(log),
            },
        )

    @router.patch("/api/candidates/{candidate_id}")
    async def patch_candidate(
        candidate_id: str,
        request: Request,
        user: UserSessionClaims = Depends(require_user_bearer),
    ):
        existing = await store.get_candidate(candidate_id, tenant_id=user.tenant_id)
        if not existing:
            raise HTTPException(status_code=404, detail="Candidate record not found.")

        body = await request.json()
        if not isinstance(body, dict):
            raise HTTPException(status_code=400, detail="Request body must be a JSON object.")

        now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")
        next_cand = existing.model_copy(deep=True)
        next_cand.updated_at = now_iso

        if isinstance(body.get("fullName"), str) and sanitize_text(body["fullName"]):
            next_cand.full_name = sanitize_text(body["fullName"])
        if "currentTitle" in body:
            ct = body["currentTitle"]
            next_cand.current_title = sanitize_text(ct) if isinstance(ct, str) and ct.strip() else None
        if "experienceSummary" in body:
            es = body["experienceSummary"]
            next_cand.experience_summary = sanitize_text(es) if isinstance(es, str) and es.strip() else None

        if "stage" in body and body["stage"] is not None:
            stage = str(body["stage"]).strip()
            if stage not in CANDIDATE_STAGES:
                raise HTTPException(status_code=400, detail="Invalid candidate stage value.")
            raw_job_id = body.get("jobId")
            target_job_id = (
                raw_job_id.strip()
                if isinstance(raw_job_id, str) and raw_job_id.strip()
                else (existing.applications[0].job_id if existing.applications else None)
            )
            if target_job_id:
                updated_apps: List[CandidateApplicationLink] = []
                matched_code = target_job_id
                for app_link in next_cand.applications:
                    if app_link.job_id == target_job_id:
                        matched_code = app_link.job_code
                        updated_apps.append(
                            CandidateApplicationLink(
                                job_id=app_link.job_id,
                                job_code=app_link.job_code,
                                job_title=app_link.job_title,
                                stage=stage,  # type: ignore[arg-type]
                                source_platform=app_link.source_platform,
                                captured_at=app_link.captured_at,
                                updated_at=now_iso,
                            )
                        )
                    else:
                        updated_apps.append(app_link)
                next_cand.applications = updated_apps
                next_cand.notes.insert(
                    0,
                    CandidateActivityNote(
                        id=f"note-{uuid.uuid4().hex[:8]}",
                        action="stage_changed",
                        summary=f"Stage moved to {stage} for {matched_code}.",
                        timestamp=now_iso,
                    ),
                )

        await store.upsert_candidate(next_cand)
        return {"candidate": to_api_dict(next_cand)}

    @router.get("/api/candidates/{candidate_id}/resume")
    async def download_resume(
        candidate_id: str,
        user: UserSessionClaims = Depends(require_user_bearer),
    ):
        candidate = await store.get_candidate(candidate_id, tenant_id=user.tenant_id)
        if not candidate or not candidate.resume:
            raise HTTPException(status_code=404, detail="Candidate resume not found.")

        data = await store.read_resume_file(candidate.resume)
        if data is None:
            raise HTTPException(status_code=404, detail="Stored resume file could not be read.")

        safe_name = candidate.resume.file_name.replace('"', "_").replace("\r", "_").replace("\n", "_")
        return Response(
            content=data,
            media_type=candidate.resume.mime_type or "application/octet-stream",
            headers={
                "Content-Disposition": f'attachment; filename="{safe_name}"',
                "X-Content-Type-Options": "nosniff",
            },
        )

    return router
