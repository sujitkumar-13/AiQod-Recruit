from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
import uuid
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from ..core.adapters import get_board_adapter
from ..core.payload_mapper import build_board_payload, sanitize_text
from ..core.security import (
    UserSessionClaims,
    is_safe_http_url,
    require_user_bearer,
    verify_extension_token,
    verify_user_token,
)
from ..models.schemas import (
    ExperienceRange,
    JobRequisition,
    RecruiterContact,
    SalaryRange,
    to_api_dict,
)
from ..storage.base import AtsStore
from ..storage.helpers import now_iso


def _parse_string_list(raw: Any, field_name: str) -> List[str]:
    if isinstance(raw, list):
        return [s for s in (sanitize_text(str(item)) for item in raw) if s]
    if isinstance(raw, str):
        return [s for s in (sanitize_text(part) for part in raw.split(",")) if s]
    raise HTTPException(status_code=400, detail=f"{field_name} must be an array of strings.")


def _parse_salary_range(sal: Any) -> Optional[SalaryRange]:
    if sal is None:
        return None
    if not isinstance(sal, dict):
        raise HTTPException(status_code=400, detail="salaryRange must be an object or null.")
    try:
        sal_min = float(sal.get("min"))  # type: ignore[arg-type]
        sal_max = float(sal.get("max"))  # type: ignore[arg-type]
    except Exception as exc:
        raise HTTPException(
            status_code=400,
            detail="Salary range requires positive numbers with maximum >= minimum.",
        ) from exc
    if sal_min <= 0 or sal_max < sal_min:
        raise HTTPException(
            status_code=400,
            detail="Salary range requires positive numbers with maximum >= minimum.",
        )
    currency = sanitize_text(str(sal.get("currency") or "INR")) or "INR"
    period = "Monthly" if sal.get("period") == "Monthly" else "Annual"
    return SalaryRange(min=int(sal_min), max=int(sal_max), currency=currency, period=period)


def _parse_experience_range(exp: Any) -> ExperienceRange:
    if not isinstance(exp, dict):
        raise HTTPException(status_code=400, detail="experienceRange must be an object.")
    try:
        min_y = int(exp.get("minYears", 0))
        max_y = int(exp.get("maxYears", min_y))
    except Exception as exc:
        raise HTTPException(status_code=400, detail="experienceRange requires valid integer years.") from exc
    if min_y < 0 or max_y < min_y:
        raise HTTPException(status_code=400, detail="experienceRange requires 0 <= minYears <= maxYears.")
    return ExperienceRange(min_years=min_y, max_years=max_y)


def create_jobs_router(store: AtsStore) -> APIRouter:
    router = APIRouter(tags=["jobs"])

    @router.get("/api/jobs")
    async def list_jobs(user: UserSessionClaims = Depends(require_user_bearer)):
        jobs = await store.list_jobs(tenant_id=user.tenant_id)
        return {"jobs": [to_api_dict(j) for j in jobs]}

    @router.post("/api/jobs", status_code=201)
    async def create_job(
        request: Request,
        user: UserSessionClaims = Depends(require_user_bearer),
    ):
        body = await request.json()
        if not isinstance(body, dict):
            raise HTTPException(status_code=400, detail="Request body must be a JSON object.")

        title = sanitize_text(str(body.get("title") or ""))
        if len(title) < 2:
            raise HTTPException(status_code=400, detail="Job title is required.")

        company_name = sanitize_text(str(body.get("companyName") or user.company_name or ""))
        if not company_name:
            raise HTTPException(status_code=400, detail="Company name is required.")

        department = sanitize_text(str(body.get("department") or "Engineering")) or "General"
        employment_type = body.get("employmentType") or "Full-time"
        if employment_type not in ("Full-time", "Part-time", "Contract", "Internship"):
            raise HTTPException(status_code=400, detail="Invalid employmentType value.")

        work_mode = body.get("workMode") or "Hybrid"
        if work_mode not in ("Onsite", "Hybrid", "Remote"):
            raise HTTPException(status_code=400, detail="workMode must be Onsite, Hybrid, or Remote.")

        location = sanitize_text(str(body.get("location") or ""))
        description = sanitize_text(str(body.get("description") or ""))
        if len(description) < 10:
            raise HTTPException(
                status_code=400,
                detail="Job description is required (at least 10 characters).",
            )

        salary_range = _parse_salary_range(body.get("salaryRange"))
        exp_raw = body.get("experienceRange")
        experience_range = (
            _parse_experience_range(exp_raw)
            if exp_raw is not None
            else ExperienceRange(min_years=0, max_years=3)
        )

        skills = _parse_string_list(body.get("skills", []), "skills")
        qualifications = _parse_string_list(body.get("qualifications", []), "qualifications")
        responsibilities = _parse_string_list(body.get("responsibilities", []), "responsibilities")
        benefits = _parse_string_list(body.get("benefits", []), "benefits")

        job_id = f"job-{uuid.uuid4().hex[:8]}"
        year = datetime.now(timezone.utc).year
        raw_code = body.get("code")
        code = (
            sanitize_text(raw_code).upper()
            if isinstance(raw_code, str) and sanitize_text(raw_code)
            else f"REQ-{year}-{uuid.uuid4().hex[:4].upper()}"
        )

        raw_apply_url = sanitize_text(str(body.get("applicationBaseUrl") or ""))
        if raw_apply_url and not is_safe_http_url(raw_apply_url):
            raise HTTPException(status_code=400, detail="applicationBaseUrl must be a valid http/https URL.")
        application_base_url = raw_apply_url or f"https://careers.yourats.com/{user.tenant_id}/jobs/{job_id}"

        raw_contact = body.get("recruiterContact")
        if isinstance(raw_contact, dict):
            recruiter_contact = RecruiterContact(
                name=sanitize_text(str(raw_contact.get("name") or user.full_name)) or user.full_name,
                email=sanitize_text(str(raw_contact.get("email") or user.email)) or user.email,
                phone=sanitize_text(str(raw_contact["phone"])) if raw_contact.get("phone") else None,
            )
        else:
            recruiter_contact = RecruiterContact(name=user.full_name, email=user.email)

        raw_board_details = body.get("boardDetails")
        board_details: Optional[Dict[str, str]] = None
        if isinstance(raw_board_details, dict):
            board_details = {
                sanitize_text(str(k)): sanitize_text(str(v))
                for k, v in raw_board_details.items()
                if sanitize_text(str(k)) and sanitize_text(str(v))
            }

        status = body.get("status") or "Open"
        if status not in ("Open", "Draft", "Paused", "Closed"):
            raise HTTPException(status_code=400, detail="Invalid job status value.")

        ts = now_iso()
        job = JobRequisition(
            id=job_id,
            tenant_id=user.tenant_id,
            code=code,
            title=title,
            company_name=company_name,
            department=department,
            employment_type=employment_type,
            work_mode=work_mode,
            location=location,
            salary_range=salary_range,
            experience_range=experience_range,
            skills=skills,
            qualifications=qualifications,
            responsibilities=responsibilities,
            benefits=benefits,
            description=description,
            application_base_url=application_base_url,
            recruiter_contact=recruiter_contact,
            board_details=board_details,
            status=status,
            created_at=ts,
            updated_at=ts,
        )
        created = await store.create_job(job)
        return {"job": to_api_dict(created)}

    @router.get("/api/jobs/{job_id}")
    async def get_job(job_id: str, user: UserSessionClaims = Depends(require_user_bearer)):
        job = await store.get_job(job_id, tenant_id=user.tenant_id)
        if not job:
            raise HTTPException(status_code=404, detail="Job requisition not found.")
        return {"job": to_api_dict(job)}

    @router.patch("/api/jobs/{job_id}")
    async def patch_job(
        job_id: str,
        request: Request,
        user: UserSessionClaims = Depends(require_user_bearer),
    ):
        existing = await store.get_job(job_id, tenant_id=user.tenant_id)
        if not existing:
            raise HTTPException(status_code=404, detail="Job requisition not found.")

        body = await request.json()
        if not isinstance(body, dict):
            raise HTTPException(status_code=400, detail="Request body must be a JSON object.")

        patch: Dict[str, Any] = {}

        if "title" in body:
            if not isinstance(body["title"], str) or not sanitize_text(body["title"]):
                raise HTTPException(status_code=400, detail="Job title must be a non-empty string.")
            patch["title"] = sanitize_text(body["title"])

        if "companyName" in body:
            if not isinstance(body["companyName"], str) or not sanitize_text(body["companyName"]):
                raise HTTPException(status_code=400, detail="companyName must be a non-empty string.")
            patch["companyName"] = sanitize_text(body["companyName"])

        if "department" in body:
            if not isinstance(body["department"], str) or not sanitize_text(body["department"]):
                raise HTTPException(status_code=400, detail="department must be a non-empty string.")
            patch["department"] = sanitize_text(body["department"])

        if "location" in body:
            if not isinstance(body["location"], str):
                raise HTTPException(status_code=400, detail="Location must be a string.")
            patch["location"] = sanitize_text(body["location"])

        if "description" in body:
            if not isinstance(body["description"], str) or not sanitize_text(body["description"]):
                raise HTTPException(status_code=400, detail="Job description must be a non-empty string.")
            patch["description"] = sanitize_text(body["description"])

        if "workMode" in body:
            if body["workMode"] not in ("Onsite", "Hybrid", "Remote"):
                raise HTTPException(status_code=400, detail="workMode must be Onsite, Hybrid, or Remote.")
            patch["workMode"] = body["workMode"]

        if "employmentType" in body:
            if body["employmentType"] not in ("Full-time", "Part-time", "Contract", "Internship"):
                raise HTTPException(status_code=400, detail="Invalid employmentType value.")
            patch["employmentType"] = body["employmentType"]

        if "status" in body:
            if body["status"] not in ("Open", "Draft", "Paused", "Closed"):
                raise HTTPException(status_code=400, detail="Invalid job status value.")
            patch["status"] = body["status"]

        for list_field in ("skills", "qualifications", "responsibilities", "benefits"):
            if list_field in body:
                patch[list_field] = _parse_string_list(body[list_field], list_field)

        if "salaryRange" in body:
            sal = _parse_salary_range(body["salaryRange"])
            patch["salaryRange"] = sal.model_dump(by_alias=True) if sal else None

        if "experienceRange" in body:
            exp = _parse_experience_range(body["experienceRange"])
            patch["experienceRange"] = exp.model_dump(by_alias=True)

        if "applicationBaseUrl" in body:
            url_val = sanitize_text(str(body["applicationBaseUrl"] or ""))
            if not url_val or not is_safe_http_url(url_val):
                raise HTTPException(status_code=400, detail="applicationBaseUrl must be a valid http/https URL.")
            patch["applicationBaseUrl"] = url_val

        if "boardDetails" in body:
            bd = body["boardDetails"]
            if bd is None:
                patch["boardDetails"] = None
            elif isinstance(bd, dict):
                patch["boardDetails"] = {
                    sanitize_text(str(k)): sanitize_text(str(v))
                    for k, v in bd.items()
                    if sanitize_text(str(k)) and sanitize_text(str(v))
                }
            else:
                raise HTTPException(status_code=400, detail="boardDetails must be an object or null.")

        updated = await store.update_job(job_id, patch, tenant_id=user.tenant_id)
        assert updated is not None
        return {"job": to_api_dict(updated)}

    @router.delete("/api/jobs/{job_id}")
    async def delete_job(job_id: str, user: UserSessionClaims = Depends(require_user_bearer)):
        deleted = await store.delete_job(job_id, tenant_id=user.tenant_id)
        if not deleted:
            raise HTTPException(status_code=404, detail="Job requisition not found.")
        return {"ok": True, "deletedJobId": job_id}

    @router.get("/api/jobs/{job_id}/board-payload")
    async def get_board_payload(
        job_id: str,
        request: Request,
        board: str = Query(default=""),
    ):
        board_id = board.strip()
        if not board_id:
            raise HTTPException(status_code=400, detail='Query parameter "board" is required.')

        auth_header = request.headers.get("authorization")
        if not auth_header or not auth_header.startswith("Bearer "):
            raise HTTPException(status_code=401, detail="Authentication required.")
        token = auth_header[len("Bearer "):].strip()

        tenant_id: Optional[str] = None
        u_ok, u_claims, _u_err = verify_user_token(token)
        if u_ok and u_claims is not None:
            tenant_id = u_claims.tenant_id
        else:
            e_ok, e_claims, e_err = verify_extension_token(token)
            if not e_ok or e_claims is None:
                raise HTTPException(status_code=401, detail=e_err or "Invalid token.")
            if e_claims.job_id != job_id or e_claims.board_id != board_id:
                raise HTTPException(
                    status_code=403,
                    detail="Extension token scope does not match requested job or board.",
                )
            tenant_id = e_claims.tenant_id

        job = await store.get_job(job_id, tenant_id=tenant_id)
        if not job:
            raise HTTPException(status_code=404, detail="Job requisition not found.")

        adapter = get_board_adapter(board_id)
        if not adapter:
            raise HTTPException(status_code=404, detail=f'Board adapter "{board_id}" was not found.')

        return to_api_dict(build_board_payload(job, adapter))

    return router
