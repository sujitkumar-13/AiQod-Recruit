from __future__ import annotations

import asyncio
import base64
from datetime import datetime, timezone
import json
from pathlib import Path
import re
from typing import Any, Dict, List, Optional
import uuid

from ..models.schemas import (
    AtsDatabaseState,
    BoardSessionStatus,
    CandidateRecord,
    CandidateResumeMeta,
    EmailImportLog,
    ExperienceRange,
    FillTelemetryEvent,
    JobRequisition,
    PostingRun,
    RecruiterContact,
    ResumeUploadPayload,
    SalaryRange,
    UnfilledFieldReport,
)
from .base import AtsStore

MAX_RESUME_BYTES = 5 * 1024 * 1024
ALLOWED_RESUME_EXTENSIONS: Dict[str, str] = {
    "application/pdf": "pdf",
    "application/msword": "doc",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
    "text/plain": "txt",
}


def _now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")


def _resolve_resume_extension(file_name: str, mime_type: str) -> Optional[str]:
    norm_mime = mime_type.strip().lower()
    if norm_mime in ALLOWED_RESUME_EXTENSIONS:
        return ALLOWED_RESUME_EXTENSIONS[norm_mime]
    ext = Path(file_name).suffix.lower().lstrip(".")
    if ext in ("pdf", "doc", "docx", "txt"):
        return ext
    return None


def build_default_board_sessions() -> Dict[str, BoardSessionStatus]:
    return {
        "naukri-sandbox": BoardSessionStatus(
            board_id="naukri-sandbox",
            is_authenticated=True,
            account_label="recruiter@aetheris.example.com",
            verified_at="2026-12-16T09:00:00.000Z",
            mode="sandbox",
        ),
        "indeed-sandbox": BoardSessionStatus(board_id="indeed-sandbox", is_authenticated=False, mode="sandbox"),
        "linkedin-sandbox": BoardSessionStatus(board_id="linkedin-sandbox", is_authenticated=False, mode="sandbox"),
        "internshala-sandbox": BoardSessionStatus(board_id="internshala-sandbox", is_authenticated=False, mode="sandbox"),
        "unstop-sandbox": BoardSessionStatus(board_id="unstop-sandbox", is_authenticated=False, mode="sandbox"),
        "hiremee-sandbox": BoardSessionStatus(board_id="hiremee-sandbox", is_authenticated=False, mode="sandbox"),
    }


def build_default_seed_data() -> AtsDatabaseState:
    return AtsDatabaseState(
        jobs=[
            JobRequisition(
                id="job-101",
                code="REQ-2026-014",
                title="Senior Full-Stack Engineer (Platform)",
                company_name="Aetheris Cloud Systems",
                department="Core Platform Engineering",
                employment_type="Full-time",
                work_mode="Hybrid",
                location="Bengaluru, Karnataka",
                salary_range=SalaryRange(min=2800000, max=4200000, currency="INR", period="Annual"),
                experience_range=ExperienceRange(min_years=5, max_years=8),
                skills=["TypeScript", "Angular", "React", "Node.js", "PostgreSQL", "REST APIs"],
                qualifications=[
                    "B.E. / B.Tech or equivalent practical software engineering background",
                    "5+ years designing production web platforms and APIs",
                ],
                responsibilities=[
                    "Architect and ship multi-tenant workflow services in Python and TypeScript",
                    "Lead frontend architecture reviews and mentor engineers across squads",
                    "Maintain strong security, observability, and API reliability guarantees",
                ],
                benefits=["Health & Dental Cover", "Hybrid Work Stipend", "Learning Budget", "Flexible Hours"],
                description=(
                    "We are hiring a Senior Full-Stack Engineer to lead core hiring workflow automation services.\n\n"
                    "You will collaborate closely with product, security, and platform teams to deliver reliable enterprise integrations."
                ),
                application_base_url="https://careers.aetheris.example.com/jobs/101",
                recruiter_contact=RecruiterContact(
                    name="Ananya Deshmukh",
                    email="ananya.d@aetheris.example.com",
                    phone="+91-80-4100-9210",
                ),
                status="Open",
                created_at="2026-12-08T09:30:00.000Z",
                updated_at="2026-12-15T14:20:00.000Z",
            ),
            JobRequisition(
                id="job-102",
                code="REQ-2026-019",
                title="Staff Product Designer (Enterprise Systems)",
                company_name="Aetheris Cloud Systems",
                department="Product Design",
                employment_type="Full-time",
                work_mode="Remote",
                location="Mumbai, Maharashtra",
                salary_range=SalaryRange(min=3200000, max=4600000, currency="INR", period="Annual"),
                experience_range=ExperienceRange(min_years=8, max_years=12),
                skills=["Design Systems", "Figma", "Information Architecture", "Accessibility", "Prototyping"],
                qualifications=[
                    "Proven track record leading B2B SaaS workflows and design systems",
                    "Deep understanding of WCAG AA accessibility and dense enterprise UI patterns",
                ],
                responsibilities=[
                    "Define end-to-end UX architecture for talent acquisition and workflow tools",
                    "Partner with frontend engineering to enforce component and token standards",
                ],
                benefits=["Remote Home-Office Setup", "Medical Insurance", "Annual Sabbatical"],
                description=(
                    "Shape the next generation of enterprise hiring interfaces with crisp information hierarchy "
                    "and zero-friction recruiter workflows."
                ),
                application_base_url="https://careers.aetheris.example.com/jobs/102",
                recruiter_contact=RecruiterContact(
                    name="Rohan Kulkarni",
                    email="rohan.k@aetheris.example.com",
                ),
                status="Open",
                created_at="2026-12-10T11:15:00.000Z",
                updated_at="2026-12-14T16:45:00.000Z",
            ),
            JobRequisition(
                id="job-103",
                code="REQ-2026-023",
                title="Lead Data Platform Engineer",
                company_name="Aetheris Cloud Systems",
                department="Data Infrastructure",
                employment_type="Full-time",
                work_mode="Onsite",
                location="",
                salary_range=None,
                experience_range=ExperienceRange(min_years=5, max_years=8),
                skills=["Python", "Apache Spark", "Kafka", "Snowflake"],
                qualifications=["5+ years building distributed event pipelines"],
                responsibilities=["Scale real-time telemetry ingestion and analytical storage layers"],
                benefits=["Comprehensive Health Plan", "Relocation Support"],
                description="Lead our real-time analytical data infrastructure powering enterprise reporting across customer tenants.",
                application_base_url="https://careers.aetheris.example.com/jobs/103",
                recruiter_contact=RecruiterContact(
                    name="Ananya Deshmukh",
                    email="ananya.d@aetheris.example.com",
                ),
                status="Draft",
                created_at="2026-12-12T08:00:00.000Z",
                updated_at="2026-12-16T10:10:00.000Z",
            ),
        ],
        posting_runs=[
            PostingRun(
                run_id="run-seed-001",
                job_id="job-102",
                job_title="Staff Product Designer (Enterprise Systems)",
                board_id="naukri-sandbox",
                board_name="Naukri Employer Portal (Sandbox PoC)",
                adapter_version="1.2.0",
                status="published",
                filled_fields=[
                    "jobTitle",
                    "companyName",
                    "employmentType",
                    "workMode",
                    "location",
                    "experienceRange",
                    "salaryRange",
                    "skills",
                    "jobDescription",
                    "responsibilities",
                    "qualifications",
                    "benefits",
                    "applicationUrl",
                    "recruiterEmail",
                ],
                unfilled_fields=[],
                published_url="/mock-board/naukri-sandbox?publishedJobId=NAUKRI-704192",
                error_message=None,
                created_at="2026-12-14T17:10:00.000Z",
                updated_at="2026-12-14T17:14:22.000Z",
            ),
            PostingRun(
                run_id="run-seed-002",
                job_id="job-101",
                job_title="Senior Full-Stack Engineer (Platform)",
                board_id="naukri-sandbox",
                board_name="Naukri Employer Portal (Sandbox PoC)",
                adapter_version="1.2.0",
                status="failed",
                filled_fields=["jobTitle", "companyName"],
                unfilled_fields=[
                    UnfilledFieldReport(
                        board_field_id="skills",
                        label="Key Skills",
                        reason="Timed out waiting for dynamic form section before employer session expired.",
                        required=True,
                    )
                ],
                published_url=None,
                error_message="Employer session expired mid-run; re-authenticate and retry.",
                created_at="2026-12-15T11:05:00.000Z",
                updated_at="2026-12-15T11:06:18.000Z",
            ),
        ],
        telemetry=[],
        board_sessions=build_default_board_sessions(),
        candidates=[],
        email_imports=[],
    )


class LocalJsonStore(AtsStore):
    def __init__(self, file_path: Path) -> None:
        self.file_path = file_path.resolve()
        self.resume_dir = (self.file_path.parent / "resumes").resolve()
        self._lock = asyncio.Lock()

    def _load_sync(self) -> AtsDatabaseState:
        if not self.file_path.exists():
            seed = build_default_seed_data()
            self._save_sync(seed)
            return seed
        raw = json.loads(self.file_path.read_text(encoding="utf-8"))
        state = AtsDatabaseState.model_validate(raw)
        defaults = build_default_board_sessions()
        for board_id, default_session in defaults.items():
            state.board_sessions.setdefault(board_id, default_session)
        return state

    def _save_sync(self, state: AtsDatabaseState) -> None:
        self.file_path.parent.mkdir(parents=True, exist_ok=True)
        tmp_path = self.file_path.with_suffix(".tmp")
        tmp_path.write_text(
            json.dumps(state.model_dump(by_alias=True), indent=2),
            encoding="utf-8",
        )
        tmp_path.replace(self.file_path)

    async def list_jobs(self) -> List[JobRequisition]:
        async with self._lock:
            return self._load_sync().jobs

    async def get_job(self, job_id: str) -> Optional[JobRequisition]:
        async with self._lock:
            return next((j for j in self._load_sync().jobs if j.id == job_id), None)

    async def update_job(self, job_id: str, patch: Dict[str, Any]) -> Optional[JobRequisition]:
        async with self._lock:
            state = self._load_sync()
            for idx, job in enumerate(state.jobs):
                if job.id == job_id:
                    merged = job.model_dump(by_alias=True)
                    merged.update(patch)
                    merged["id"] = job.id
                    merged["code"] = job.code
                    merged["updatedAt"] = _now_iso()
                    updated = JobRequisition.model_validate(merged)
                    state.jobs[idx] = updated
                    self._save_sync(state)
                    return updated
            return None

    async def list_board_sessions(self) -> Dict[str, BoardSessionStatus]:
        async with self._lock:
            return self._load_sync().board_sessions

    async def upsert_board_session(self, session: BoardSessionStatus) -> BoardSessionStatus:
        async with self._lock:
            state = self._load_sync()
            state.board_sessions[session.board_id] = session
            self._save_sync(state)
            return session

    async def list_posting_runs(
        self,
        *,
        job_id: Optional[str] = None,
        board_id: Optional[str] = None,
        status: Optional[str] = None,
        q: Optional[str] = None,
    ) -> List[PostingRun]:
        async with self._lock:
            runs = list(self._load_sync().posting_runs)
        if job_id:
            runs = [r for r in runs if r.job_id == job_id]
        if board_id:
            runs = [r for r in runs if r.board_id == board_id]
        if status and status != "all":
            runs = [r for r in runs if r.status == status]
        if q:
            needle = q.strip().lower()
            runs = [
                r
                for r in runs
                if needle in r.job_title.lower()
                or needle in r.board_name.lower()
                or needle in (r.error_message or "").lower()
            ]
        return sorted(runs, key=lambda r: r.updated_at, reverse=True)

    async def get_posting_run(self, run_id: str) -> Optional[PostingRun]:
        async with self._lock:
            return next((r for r in self._load_sync().posting_runs if r.run_id == run_id), None)

    async def upsert_posting_run(self, run: PostingRun) -> PostingRun:
        async with self._lock:
            state = self._load_sync()
            idx = next((i for i, r in enumerate(state.posting_runs) if r.run_id == run.run_id), None)
            if idx is None:
                state.posting_runs.insert(0, run)
            else:
                state.posting_runs[idx] = run
            self._save_sync(state)
            return run

    async def record_telemetry(self, event: FillTelemetryEvent) -> FillTelemetryEvent:
        async with self._lock:
            state = self._load_sync()
            state.telemetry.insert(0, event)
            state.telemetry = state.telemetry[:500]
            self._save_sync(state)
            return event

    async def list_telemetry(self) -> List[FillTelemetryEvent]:
        async with self._lock:
            return self._load_sync().telemetry

    async def save_resume_file(self, upload: ResumeUploadPayload) -> CandidateResumeMeta:
        ext = _resolve_resume_extension(upload.file_name, upload.mime_type)
        if not ext:
            raise ValueError("Unsupported resume format. Allowed types: PDF, DOC, DOCX, TXT.")

        clean_b64 = re.sub(r"^data:[^;]+;base64,", "", upload.content_base64, flags=re.IGNORECASE)
        clean_b64 = re.sub(r"\s+", "", clean_b64)
        if not clean_b64 or not re.match(r"^[A-Za-z0-9+/=]+$", clean_b64):
            raise ValueError("Invalid base64 resume file content.")

        try:
            raw_bytes = base64.b64decode(clean_b64, validate=True)
        except Exception as exc:
            raise ValueError("Invalid base64 resume file content.") from exc

        if len(raw_bytes) == 0:
            raise ValueError("Uploaded resume file is empty.")
        if len(raw_bytes) > MAX_RESUME_BYTES:
            raise ValueError("Resume file exceeds the 5 MB upload limit.")

        base_name = Path(upload.file_name or f"resume.{ext}").name
        safe_display_name = re.sub(r"[^a-zA-Z0-9._ -]", "_", base_name)[:120] or f"resume.{ext}"
        file_id = f"res-{uuid.uuid4()}"
        target_path = (self.resume_dir / f"{file_id}.{ext}").resolve()
        if self.resume_dir not in target_path.parents:
            raise ValueError("Blocked invalid resume storage path.")

        self.resume_dir.mkdir(parents=True, exist_ok=True)
        target_path.write_bytes(raw_bytes)

        return CandidateResumeMeta(
            file_id=file_id,
            file_name=safe_display_name,
            mime_type=upload.mime_type or ("application/pdf" if ext == "pdf" else "application/octet-stream"),
            size_bytes=len(raw_bytes),
            uploaded_at=_now_iso(),
        )

    async def read_resume_file(self, meta: CandidateResumeMeta) -> Optional[bytes]:
        if not re.match(r"^res-[a-z0-9-]+$", meta.file_id, re.IGNORECASE):
            return None
        ext = _resolve_resume_extension(meta.file_name, meta.mime_type) or "pdf"
        target_path = (self.resume_dir / f"{meta.file_id}.{ext}").resolve()
        if self.resume_dir not in target_path.parents or not target_path.exists():
            return None
        return target_path.read_bytes()

    async def list_candidates(
        self,
        *,
        job_id: Optional[str] = None,
        stage: Optional[str] = None,
        source: Optional[str] = None,
        q: Optional[str] = None,
    ) -> List[CandidateRecord]:
        async with self._lock:
            items = list(self._load_sync().candidates)
        if job_id and job_id != "all":
            items = [c for c in items if any(a.job_id == job_id for a in c.applications)]
        if stage and stage != "all":
            items = [c for c in items if any(a.stage == stage for a in c.applications)]
        if source and source != "all":
            items = [c for c in items if c.source_platform == source]
        if q:
            needle = q.strip().lower()
            items = [
                c
                for c in items
                if needle in c.full_name.lower()
                or needle in (c.email or "").lower()
                or needle in (c.current_title or "").lower()
                or any(needle in s.lower() for s in c.skills)
            ]
        return sorted(items, key=lambda c: c.updated_at, reverse=True)

    async def get_candidate(self, candidate_id: str) -> Optional[CandidateRecord]:
        async with self._lock:
            return next((c for c in self._load_sync().candidates if c.id == candidate_id), None)

    async def upsert_candidate(self, candidate: CandidateRecord) -> CandidateRecord:
        async with self._lock:
            state = self._load_sync()
            idx = next((i for i, c in enumerate(state.candidates) if c.id == candidate.id), None)
            if idx is None:
                state.candidates.insert(0, candidate)
            else:
                state.candidates[idx] = candidate
            self._save_sync(state)
            return candidate

    async def list_email_imports(self) -> List[EmailImportLog]:
        async with self._lock:
            logs = list(self._load_sync().email_imports)
        return sorted(logs, key=lambda item: item.imported_at, reverse=True)

    async def record_email_import(self, log: EmailImportLog) -> EmailImportLog:
        async with self._lock:
            state = self._load_sync()
            state.email_imports.insert(0, log)
            state.email_imports = state.email_imports[:200]
            self._save_sync(state)
            return log
