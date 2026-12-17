from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Any, Dict, List, Optional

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


class AtsStore(ABC):
    @abstractmethod
    async def create_user(self, user: UserAccount) -> UserAccount: ...

    @abstractmethod
    async def get_user_by_email(self, email: str) -> Optional[UserAccount]: ...

    @abstractmethod
    async def get_user_by_id(self, user_id: str) -> Optional[UserAccount]: ...

    @abstractmethod
    async def list_jobs(self, *, tenant_id: str) -> List[JobRequisition]: ...

    @abstractmethod
    async def get_job(self, job_id: str, *, tenant_id: str) -> Optional[JobRequisition]: ...

    @abstractmethod
    async def create_job(self, job: JobRequisition) -> JobRequisition: ...

    @abstractmethod
    async def update_job(
        self, job_id: str, patch: Dict[str, Any], *, tenant_id: str
    ) -> Optional[JobRequisition]: ...

    @abstractmethod
    async def delete_job(self, job_id: str, *, tenant_id: str) -> bool: ...

    @abstractmethod
    async def list_adapters(self) -> List[BoardAdapterConfig]: ...

    @abstractmethod
    async def get_adapter(self, board_id: str) -> Optional[BoardAdapterConfig]: ...

    @abstractmethod
    async def upsert_adapter(self, adapter: BoardAdapterConfig) -> BoardAdapterConfig: ...

    @abstractmethod
    async def list_board_sessions(self, *, tenant_id: str) -> Dict[str, BoardSessionStatus]: ...

    @abstractmethod
    async def upsert_board_session(self, session: BoardSessionStatus) -> BoardSessionStatus: ...

    @abstractmethod
    async def list_posting_runs(
        self,
        *,
        tenant_id: str,
        job_id: Optional[str] = None,
        board_id: Optional[str] = None,
        status: Optional[str] = None,
        q: Optional[str] = None,
    ) -> List[PostingRun]: ...

    @abstractmethod
    async def get_posting_run(self, run_id: str, *, tenant_id: str) -> Optional[PostingRun]: ...

    @abstractmethod
    async def upsert_posting_run(self, run: PostingRun) -> PostingRun: ...

    @abstractmethod
    async def record_telemetry(self, event: FillTelemetryEvent) -> FillTelemetryEvent: ...

    @abstractmethod
    async def list_telemetry(self, *, tenant_id: str) -> List[FillTelemetryEvent]: ...

    @abstractmethod
    async def save_resume_file(self, upload: ResumeUploadPayload) -> CandidateResumeMeta: ...

    @abstractmethod
    async def read_resume_file(self, meta: CandidateResumeMeta) -> Optional[bytes]: ...

    @abstractmethod
    async def list_candidates(
        self,
        *,
        tenant_id: str,
        job_id: Optional[str] = None,
        stage: Optional[str] = None,
        source: Optional[str] = None,
        q: Optional[str] = None,
    ) -> List[CandidateRecord]: ...

    @abstractmethod
    async def get_candidate(
        self, candidate_id: str, *, tenant_id: str
    ) -> Optional[CandidateRecord]: ...

    @abstractmethod
    async def upsert_candidate(self, candidate: CandidateRecord) -> CandidateRecord: ...

    @abstractmethod
    async def list_email_imports(self, *, tenant_id: str) -> List[EmailImportLog]: ...

    @abstractmethod
    async def record_email_import(self, log: EmailImportLog) -> EmailImportLog: ...
