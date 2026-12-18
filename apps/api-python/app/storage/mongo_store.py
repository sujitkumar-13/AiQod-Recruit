from __future__ import annotations

import asyncio
from pathlib import Path
import re
from typing import Any, Dict, List, Optional

from motor.motor_asyncio import AsyncIOMotorClient

from ..core.adapters import list_board_adapters
from ..models.schemas import (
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
    now_iso,
    read_resume_from_disk,
    save_resume_to_disk,
)


def _strip_mongo_id(doc: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    if doc is None:
        return None
    cleaned = dict(doc)
    cleaned.pop("_id", None)
    return cleaned


class MongoAtsStore(AtsStore):
    """Multi-tenant async MongoDB store powered by Motor (zero dummy seed data)."""

    def __init__(
        self,
        mongodb_uri: str,
        db_name: str,
        resume_dir: Path,
        client: Optional[Any] = None,
    ) -> None:
        self.mongodb_uri = mongodb_uri.strip()
        self.db_name = db_name.strip() or "yourats"
        self.resume_dir = resume_dir.resolve()
        self._client = client or AsyncIOMotorClient(self.mongodb_uri, serverSelectionTimeoutMS=5000)
        self._db = self._client[self.db_name]
        self._init_lock = asyncio.Lock()
        self._initialized = False

        self.users_col = self._db["users"]
        self.adapters_col = self._db["board_adapters"]
        self.jobs_col = self._db["jobs"]
        self.sessions_col = self._db["board_sessions"]
        self.runs_col = self._db["posting_runs"]
        self.telemetry_col = self._db["fill_telemetry"]
        self.candidates_col = self._db["candidates"]
        self.email_imports_col = self._db["email_imports"]

    async def close(self) -> None:
        close_fn = getattr(self._client, "close", None)
        if callable(close_fn):
            close_fn()

    async def _drop_legacy_index_if_present(self, col: Any, index_name: str) -> None:
        drop_fn = getattr(col, "drop_index", None)
        if not callable(drop_fn):
            return
        try:
            await drop_fn(index_name)
        except Exception:
            pass

    async def ensure_ready(self) -> None:
        if self._initialized:
            return
        async with self._init_lock:
            if self._initialized:
                return

            # Migrate single-tenant unique indexes from prototype if present
            await self._drop_legacy_index_if_present(self.sessions_col, "boardId_1")
            await self._drop_legacy_index_if_present(self.candidates_col, "email_1")
            await self._drop_legacy_index_if_present(self.candidates_col, "profileUrl_1")

            await self.users_col.create_index("id", unique=True)
            await self.users_col.create_index("email", unique=True)

            await self.adapters_col.create_index("boardId", unique=True)
            for retired_board_id in ("indeed", "hiremee"):
                await self.adapters_col.delete_one({"boardId": retired_board_id})
            for default_adapter in list_board_adapters():
                existing_adapter = await self.adapters_col.find_one(
                    {"boardId": default_adapter.board_id}, {"_id": 0}
                )
                if existing_adapter is None:
                    await self.adapters_col.update_one(
                        {"boardId": default_adapter.board_id},
                        {"$setOnInsert": default_adapter.model_dump(by_alias=True)},
                        upsert=True,
                    )
                else:
                    stored_ver = tuple(
                        int(p) if p.isdigit() else 0
                        for p in str(existing_adapter.get("version") or "0.0.0").split(".")
                    )
                    default_ver = tuple(
                        int(p) if p.isdigit() else 0
                        for p in str(default_adapter.version).split(".")
                    )
                    if stored_ver < default_ver:
                        await self.adapters_col.replace_one(
                            {"boardId": default_adapter.board_id},
                            default_adapter.model_dump(by_alias=True),
                            upsert=True,
                        )

            await self.jobs_col.create_index("id", unique=True)
            await self.jobs_col.create_index([("tenantId", 1), ("updatedAt", -1)])

            await self.sessions_col.create_index(
                [("tenantId", 1), ("boardId", 1)],
                unique=True,
            )

            await self.runs_col.create_index("runId", unique=True)
            await self.runs_col.create_index([("tenantId", 1), ("jobId", 1), ("boardId", 1)])

            await self.telemetry_col.create_index("id", unique=True)
            await self.telemetry_col.create_index([("tenantId", 1), ("boardId", 1), ("timestamp", -1)])

            await self.candidates_col.create_index("id", unique=True)
            await self.candidates_col.create_index([("tenantId", 1), ("phone", 1)])
            await self.candidates_col.create_index(
                [("tenantId", 1), ("email", 1)],
                unique=True,
                partialFilterExpression={"email": {"$type": "string"}},
            )
            await self.candidates_col.create_index(
                [("tenantId", 1), ("profileUrl", 1)],
                unique=True,
                partialFilterExpression={"profileUrl": {"$type": "string"}},
            )

            await self.email_imports_col.create_index("id", unique=True)
            await self.email_imports_col.create_index([("tenantId", 1), ("importedAt", -1)])

            self._initialized = True

    async def create_user(self, user: UserAccount) -> UserAccount:
        await self.ensure_ready()
        existing = await self.get_user_by_email(user.email)
        if existing is not None:
            raise ValueError("An account with this email already exists.")
        await self.users_col.insert_one(user.model_dump(by_alias=True))
        return user

    async def get_user_by_email(self, email: str) -> Optional[UserAccount]:
        await self.ensure_ready()
        doc = await self.users_col.find_one({"email": email.strip().lower()}, {"_id": 0})
        return UserAccount.model_validate(doc) if doc else None

    async def get_user_by_id(self, user_id: str) -> Optional[UserAccount]:
        await self.ensure_ready()
        doc = await self.users_col.find_one({"id": user_id}, {"_id": 0})
        return UserAccount.model_validate(doc) if doc else None

    async def list_jobs(self, *, tenant_id: str) -> List[JobRequisition]:
        await self.ensure_ready()
        docs = (
            await self.jobs_col.find({"tenantId": tenant_id}, {"_id": 0})
            .sort("updatedAt", -1)
            .to_list(length=500)
        )
        return [JobRequisition.model_validate(d) for d in docs]

    async def get_job(self, job_id: str, *, tenant_id: str) -> Optional[JobRequisition]:
        await self.ensure_ready()
        doc = await self.jobs_col.find_one({"id": job_id, "tenantId": tenant_id}, {"_id": 0})
        return JobRequisition.model_validate(doc) if doc else None

    async def create_job(self, job: JobRequisition) -> JobRequisition:
        await self.ensure_ready()
        await self.jobs_col.insert_one(job.model_dump(by_alias=True))
        return job

    async def update_job(
        self, job_id: str, patch: Dict[str, Any], *, tenant_id: str
    ) -> Optional[JobRequisition]:
        await self.ensure_ready()
        existing = await self.get_job(job_id, tenant_id=tenant_id)
        if not existing:
            return None
        merged = existing.model_dump(by_alias=True)
        merged.update(patch)
        merged["id"] = existing.id
        merged["tenantId"] = existing.tenant_id
        merged["code"] = existing.code
        merged["updatedAt"] = now_iso()
        updated = JobRequisition.model_validate(merged)
        await self.jobs_col.replace_one(
            {"id": job_id, "tenantId": tenant_id},
            updated.model_dump(by_alias=True),
            upsert=True,
        )
        return updated

    async def delete_job(self, job_id: str, *, tenant_id: str) -> bool:
        await self.ensure_ready()
        res = await self.jobs_col.delete_one({"id": job_id, "tenantId": tenant_id})
        return bool(getattr(res, "deleted_count", 0) > 0)

    async def list_adapters(self) -> List[BoardAdapterConfig]:
        await self.ensure_ready()
        docs = await self.adapters_col.find({}, {"_id": 0}).to_list(length=100)
        return [BoardAdapterConfig.model_validate(d) for d in docs]

    async def get_adapter(self, board_id: str) -> Optional[BoardAdapterConfig]:
        await self.ensure_ready()
        doc = await self.adapters_col.find_one({"boardId": board_id}, {"_id": 0})
        return BoardAdapterConfig.model_validate(doc) if doc else None

    async def upsert_adapter(self, adapter: BoardAdapterConfig) -> BoardAdapterConfig:
        await self.ensure_ready()
        await self.adapters_col.replace_one(
            {"boardId": adapter.board_id},
            adapter.model_dump(by_alias=True),
            upsert=True,
        )
        return adapter

    async def list_board_sessions(self, *, tenant_id: str) -> Dict[str, BoardSessionStatus]:
        await self.ensure_ready()
        docs = await self.sessions_col.find({"tenantId": tenant_id}, {"_id": 0}).to_list(length=100)
        sessions = build_default_board_sessions(tenant_id)
        for doc in docs:
            session = BoardSessionStatus.model_validate(doc)
            sessions[session.board_id] = session
        return sessions

    async def upsert_board_session(self, session: BoardSessionStatus) -> BoardSessionStatus:
        await self.ensure_ready()
        await self.sessions_col.replace_one(
            {"tenantId": session.tenant_id, "boardId": session.board_id},
            session.model_dump(by_alias=True),
            upsert=True,
        )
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
        await self.ensure_ready()
        query: Dict[str, Any] = {"tenantId": tenant_id}
        if job_id:
            query["jobId"] = job_id
        if board_id:
            query["boardId"] = board_id
        if status and status != "all":
            query["status"] = status
        if q and q.strip():
            escaped = re.escape(q.strip())
            query["$or"] = [
                {"jobTitle": {"$regex": escaped, "$options": "i"}},
                {"boardName": {"$regex": escaped, "$options": "i"}},
                {"errorMessage": {"$regex": escaped, "$options": "i"}},
            ]
        docs = await self.runs_col.find(query, {"_id": 0}).sort("updatedAt", -1).to_list(length=500)
        return [PostingRun.model_validate(d) for d in docs]

    async def get_posting_run(self, run_id: str, *, tenant_id: str) -> Optional[PostingRun]:
        await self.ensure_ready()
        doc = await self.runs_col.find_one({"runId": run_id, "tenantId": tenant_id}, {"_id": 0})
        return PostingRun.model_validate(doc) if doc else None

    async def upsert_posting_run(self, run: PostingRun) -> PostingRun:
        await self.ensure_ready()
        await self.runs_col.replace_one(
            {"runId": run.run_id},
            run.model_dump(by_alias=True),
            upsert=True,
        )
        return run

    async def record_telemetry(self, event: FillTelemetryEvent) -> FillTelemetryEvent:
        await self.ensure_ready()
        await self.telemetry_col.insert_one(event.model_dump(by_alias=True))
        return event

    async def list_telemetry(self, *, tenant_id: str) -> List[FillTelemetryEvent]:
        await self.ensure_ready()
        docs = (
            await self.telemetry_col.find({"tenantId": tenant_id}, {"_id": 0})
            .sort("timestamp", -1)
            .to_list(length=500)
        )
        return [FillTelemetryEvent.model_validate(d) for d in docs]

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
        await self.ensure_ready()
        query: Dict[str, Any] = {"tenantId": tenant_id}
        if job_id and job_id != "all":
            query["applications.jobId"] = job_id
        if stage and stage != "all":
            query["applications.stage"] = stage
        if source and source != "all":
            query["sourcePlatform"] = source
        if q and q.strip():
            escaped = re.escape(q.strip())
            query["$or"] = [
                {"fullName": {"$regex": escaped, "$options": "i"}},
                {"email": {"$regex": escaped, "$options": "i"}},
                {"currentTitle": {"$regex": escaped, "$options": "i"}},
                {"skills": {"$regex": escaped, "$options": "i"}},
            ]
        docs = (
            await self.candidates_col.find(query, {"_id": 0})
            .sort("updatedAt", -1)
            .to_list(length=500)
        )
        return [CandidateRecord.model_validate(_strip_mongo_id(d)) for d in docs]

    async def get_candidate(
        self, candidate_id: str, *, tenant_id: str
    ) -> Optional[CandidateRecord]:
        await self.ensure_ready()
        doc = await self.candidates_col.find_one(
            {"id": candidate_id, "tenantId": tenant_id}, {"_id": 0}
        )
        return CandidateRecord.model_validate(doc) if doc else None

    async def upsert_candidate(self, candidate: CandidateRecord) -> CandidateRecord:
        await self.ensure_ready()
        await self.candidates_col.replace_one(
            {"id": candidate.id},
            candidate.model_dump(by_alias=True),
            upsert=True,
        )
        return candidate

    async def list_email_imports(self, *, tenant_id: str) -> List[EmailImportLog]:
        await self.ensure_ready()
        docs = (
            await self.email_imports_col.find({"tenantId": tenant_id}, {"_id": 0})
            .sort("importedAt", -1)
            .to_list(length=200)
        )
        return [EmailImportLog.model_validate(d) for d in docs]

    async def record_email_import(self, log: EmailImportLog) -> EmailImportLog:
        await self.ensure_ready()
        await self.email_imports_col.insert_one(log.model_dump(by_alias=True))
        return log
