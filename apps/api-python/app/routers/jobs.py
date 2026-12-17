from __future__ import annotations

from typing import Any, Dict
from fastapi import APIRouter, HTTPException, Query, Request

from ..core.adapters import get_board_adapter
from ..core.payload_mapper import build_board_payload, sanitize_text
from ..core.security import verify_extension_token
from ..models.schemas import to_api_dict
from ..storage.base import AtsStore


def create_jobs_router(store: AtsStore) -> APIRouter:
    router = APIRouter(tags=["jobs"])

    @router.get("/api/jobs")
    async def list_jobs():
        jobs = await store.list_jobs()
        return {"jobs": [to_api_dict(j) for j in jobs]}

    @router.get("/api/jobs/{job_id}")
    async def get_job(job_id: str):
        job = await store.get_job(job_id)
        if not job:
            raise HTTPException(status_code=404, detail="Job requisition not found.")
        return {"job": to_api_dict(job)}

    @router.patch("/api/jobs/{job_id}")
    async def patch_job(job_id: str, request: Request):
        existing = await store.get_job(job_id)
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

        if "skills" in body:
            if not isinstance(body["skills"], list):
                raise HTTPException(status_code=400, detail="skills must be an array of strings.")
            patch["skills"] = [s for s in (sanitize_text(str(item)) for item in body["skills"]) if s]

        if "salaryRange" in body:
            sal = body["salaryRange"]
            if sal is None:
                patch["salaryRange"] = None
            elif isinstance(sal, dict):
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
                patch["salaryRange"] = {
                    "min": int(sal_min),
                    "max": int(sal_max),
                    "currency": currency,
                    "period": period,
                }
            else:
                raise HTTPException(status_code=400, detail="salaryRange must be an object or null.")

        updated = await store.update_job(job_id, patch)
        assert updated is not None
        return {"job": to_api_dict(updated)}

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
        if auth_header is not None:
            if not auth_header.startswith("Bearer "):
                raise HTTPException(status_code=401, detail="Invalid Authorization header format.")
            valid, claims, error = verify_extension_token(auth_header[len("Bearer "):].strip())
            if not valid or claims is None:
                raise HTTPException(status_code=401, detail=error or "Invalid token.")
            if claims.job_id != job_id or claims.board_id != board_id:
                raise HTTPException(
                    status_code=403,
                    detail="Extension token scope does not match requested job or board.",
                )

        job = await store.get_job(job_id)
        if not job:
            raise HTTPException(status_code=404, detail="Job requisition not found.")

        adapter = get_board_adapter(board_id)
        if not adapter:
            raise HTTPException(status_code=404, detail=f'Board adapter "{board_id}" was not found.')

        return to_api_dict(build_board_payload(job, adapter))

    return router
