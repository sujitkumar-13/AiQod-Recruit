from __future__ import annotations

import asyncio
import json
from pathlib import Path
from typing import Any, Dict, List, Optional

from ..core.adapters import list_board_adapters
from ..models.schemas import (
    AtsDatabaseState,
    BoardAdapterConfig,
    BoardSessionStatus,
    CandidateRecord,
    CandidateResumeMeta,
    EmailImportLog,
    FillTelemetryEvent,
    JobRequisition,
    PostingRun,
    ResumeUploadPayload,
    UserAccount,
)
from .base import AtsStore
from .helpers import (
    build_default_board_sessions,
    build_default_seed_data,
    now_iso,
    read_resume_from_disk,
    save_resume_to_disk,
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
        return AtsDatabaseState.model_validate(raw)

    def _save_sync(self, state: AtsDatabaseState) -> None:
        self.file_path.parent.mkdir(parents=True, exist_ok=True)
        tmp_path = self.file_path.with_suffix(".tmp")
        tmp_path.write_text(
            json.dumps(state.model_dump(by_alias=True), indent=2),
            encoding="utf-8",
        )
        tmp_path.replace(self.file_path)

    async def create_user(self, user: UserAccount) -> UserAccount:
        async with self._lock:
            state = self._load_sync()
            if any(u.email.lower() == user.email.lower() for u in state.users):
                raise ValueError("An account with this email already exists.")
            state.users.append(user)
            self._save_sync(state)
            return user

    async def get_user_by_email(self, email: str) -> Optional[UserAccount]:
        norm = email.strip().lower()
        async with self._lock:
            return next((u for u in self._load_sync().users if u.email.lower() == norm), None)

    async def get_user_by_id(self, user_id: str) -> Optional[UserAccount]:
        async with self._lock:
            return next((u for u in self._load_sync().users if u.id == user_id), None)

    async def list_jobs(self, *, tenant_id: str) -> List[JobRequisition]:
        async with self._lock:
            jobs = [j for j in self._load_sync().jobs if j.tenant_id == tenant_id]
        return sorted(jobs, key=lambda j: j.updated_at, reverse=True)

    async def get_job(self, job_id: str, *, tenant_id: str) -> Optional[JobRequisition]:
        async with self._lock:
            return next(
                (j for j in self._load_sync().jobs if j.id == job_id and j.tenant_id == tenant_id),
                None,
            )

    async def create_job(self, job: JobRequisition) -> JobRequisition:
        async with self._lock:
            state = self._load_sync()
            state.jobs.insert(0, job)
            self._save_sync(state)
            return job

    async def update_job(
        self, job_id: str, patch: Dict[str, Any], *, tenant_id: str
    ) -> Optional[JobRequisition]:
        async with self._lock:
            state = self._load_sync()
            for idx, job in enumerate(state.jobs):
                if job.id == job_id and job.tenant_id == tenant_id:
                    merged = job.model_dump(by_alias=True)
                    merged.update(patch)
                    merged["id"] = job.id
                    merged["tenantId"] = job.tenant_id
                    merged["code"] = job.code
                    merged["updatedAt"] = now_iso()
                    updated = JobRequisition.model_validate(merged)
                    state.jobs[idx] = updated
                    self._save_sync(state)
                    return updated
            return None

    async def delete_job(self, job_id: str, *, tenant_id: str) -> bool:
        async with self._lock:
            state = self._load_sync()
            before = len(state.jobs)
            state.jobs = [
                j for j in state.jobs if not (j.id == job_id and j.tenant_id == tenant_id)
            ]
            if len(state.jobs) == before:
                return False
            self._save_sync(state)
            return True

    async def list_adapters(self) -> List[BoardAdapterConfig]:
        async with self._lock:
            stored = dict(self._load_sync().adapters)
        merged: Dict[str, BoardAdapterConfig] = {
            a.board_id: a for a in list_board_adapters()
        }
        merged.update(stored)
        return list(merged.values())

    async def get_adapter(self, board_id: str) -> Optional[BoardAdapterConfig]:
        adapters = await self.list_adapters()
        return next((a for a in adapters if a.board_id == board_id), None)

    async def upsert_adapter(self, adapter: BoardAdapterConfig) -> BoardAdapterConfig:
        async with self._lock:
            state = self._load_sync()
            state.adapters[adapter.board_id] = adapter
            self._save_sync(state)
            return adapter

    async def list_board_sessions(self, *, tenant_id: str) -> Dict[str, BoardSessionStatus]:
        async with self._lock:
            raw_sessions = self._load_sync().board_sessions
        defaults = build_default_board_sessions(tenant_id)
        for key, session in raw_sessions.items():
            if session.tenant_id == tenant_id:
                defaults[session.board_id] = session
        return defaults

    async def upsert_board_session(self, session: BoardSessionStatus) -> BoardSessionStatus:
        async with self._lock:
            state = self._load_sync()
            composite_key = f"{session.tenant_id}:{session.board_id}"
            state.board_sessions[composite_key] = session
            self._save_sync(state)
            return session

    async def list_posting_runs(
        self,
        *,
        tenant_id: str,
        job_id: Optional[str] = None,
        board_id: Optional[str] = None,
        status: Optional[str] = None,
        q: Optional[str] = None,
    ) -> List[PostingRun]:
        async with self._lock:
            runs = [r for r in self._load_sync().posting_runs if r.tenant_id == tenant_id]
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

    async def get_posting_run(self, run_id: str, *, tenant_id: str) -> Optional[PostingRun]:
        async with self._lock:
            return next(
                (
                    r
                    for r in self._load_sync().posting_runs
                    if r.run_id == run_id and r.tenant_id == tenant_id
                ),
                None,
            )

    async def upsert_posting_run(self, run: PostingRun) -> PostingRun:
        async with self._lock:
            state = self._load_sync()
            idx = next(
                (
                    i
                    for i, r in enumerate(state.posting_runs)
                    if r.run_id == run.run_id and r.tenant_id == run.tenant_id
                ),
                None,
            )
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

    async def list_telemetry(self, *, tenant_id: str) -> List[FillTelemetryEvent]:
        async with self._lock:
            return [t for t in self._load_sync().telemetry if t.tenant_id == tenant_id]

    async def save_resume_file(self, upload: ResumeUploadPayload) -> CandidateResumeMeta:
        return save_resume_to_disk(self.resume_dir, upload)

    async def read_resume_file(self, meta: CandidateResumeMeta) -> Optional[bytes]:
        return read_resume_from_disk(self.resume_dir, meta)

    async def list_candidates(
        self,
        *,
        tenant_id: str,
        job_id: Optional[str] = None,
        stage: Optional[str] = None,
        source: Optional[str] = None,
        q: Optional[str] = None,
    ) -> List[CandidateRecord]:
        async with self._lock:
            items = [c for c in self._load_sync().candidates if c.tenant_id == tenant_id]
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

    async def get_candidate(
        self, candidate_id: str, *, tenant_id: str
    ) -> Optional[CandidateRecord]:
        async with self._lock:
            return next(
                (
                    c
                    for c in self._load_sync().candidates
                    if c.id == candidate_id and c.tenant_id == tenant_id
                ),
                None,
            )

    async def upsert_candidate(self, candidate: CandidateRecord) -> CandidateRecord:
        async with self._lock:
            state = self._load_sync()
            idx = next(
                (
                    i
                    for i, c in enumerate(state.candidates)
                    if c.id == candidate.id and c.tenant_id == candidate.tenant_id
                ),
                None,
            )
            if idx is None:
                state.candidates.insert(0, candidate)
            else:
                state.candidates[idx] = candidate
            self._save_sync(state)
            return candidate

    async def list_email_imports(self, *, tenant_id: str) -> List[EmailImportLog]:
        async with self._lock:
            logs = [item for item in self._load_sync().email_imports if item.tenant_id == tenant_id]
        return sorted(logs, key=lambda item: item.imported_at, reverse=True)

    async def record_email_import(self, log: EmailImportLog) -> EmailImportLog:
        async with self._lock:
            state = self._load_sync()
            state.email_imports.insert(0, log)
            state.email_imports = state.email_imports[:200]
            self._save_sync(state)
            return log
