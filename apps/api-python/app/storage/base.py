from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Any, Dict, List, Optional

from ..models.schemas import (
    BoardSessionStatus,
    CandidateRecord,
    CandidateResumeMeta,
    EmailImportLog,
    FillTelemetryEvent,
    JobRequisition,
    PostingRun,
    ResumeUploadPayload,
)


class AtsStore(ABC):
    @abstractmethod
    async def list_jobs(self) -> List[JobRequisition]: ...

    @abstractmethod
    async def get_job(self, job_id: str) -> Optional[JobRequisition]: ...

    @abstractmethod
    async def update_job(self, job_id: str, patch: Dict[str, Any]) -> Optional[JobRequisition]: ...

    @abstractmethod
    async def list_board_sessions(self) -> Dict[str, BoardSessionStatus]: ...

    @abstractmethod
    async def upsert_board_session(self, session: BoardSessionStatus) -> BoardSessionStatus: ...

    @abstractmethod
    async def list_posting_runs(
        self,
        *,
        job_id: Optional[str] = None,
        board_id: Optional[str] = None,
        status: Optional[str] = None,
        q: Optional[str] = None,
    ) -> List[PostingRun]: ...

    @abstractmethod
    async def get_posting_run(self, run_id: str) -> Optional[PostingRun]: ...

    @abstractmethod
    async def upsert_posting_run(self, run: PostingRun) -> PostingRun: ...

    @abstractmethod
    async def record_telemetry(self, event: FillTelemetryEvent) -> FillTelemetryEvent: ...

    @abstractmethod
    async def list_telemetry(self) -> List[FillTelemetryEvent]: ...

    @abstractmethod
    async def save_resume_file(self, upload: ResumeUploadPayload) -> CandidateResumeMeta: ...

    @abstractmethod
    async def read_resume_file(self, meta: CandidateResumeMeta) -> Optional[bytes]: ...

    @abstractmethod
    async def list_candidates(
        self,
        *,
        job_id: Optional[str] = None,
        stage: Optional[str] = None,
        source: Optional[str] = None,
        q: Optional[str] = None,
    ) -> List[CandidateRecord]: ...

    @abstractmethod
    async def get_candidate(self, candidate_id: str) -> Optional[CandidateRecord]: ...

    @abstractmethod
    async def upsert_candidate(self, candidate: CandidateRecord) -> CandidateRecord: ...

    @abstractmethod
    async def list_email_imports(self) -> List[EmailImportLog]: ...

    @abstractmethod
    async def record_email_import(self, log: EmailImportLog) -> EmailImportLog: ...
