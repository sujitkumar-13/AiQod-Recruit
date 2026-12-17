from __future__ import annotations

import base64
from datetime import datetime, timezone
from pathlib import Path
import re
from typing import Dict, Optional
import uuid

from ..models.schemas import (
    AtsDatabaseState,
    BoardSessionStatus,
    CandidateResumeMeta,
    ResumeUploadPayload,
)

MAX_RESUME_BYTES = 5 * 1024 * 1024
ALLOWED_RESUME_EXTENSIONS: Dict[str, str] = {
    "application/pdf": "pdf",
    "application/msword": "doc",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
    "text/plain": "txt",
}


def now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")


def resolve_resume_extension(file_name: str, mime_type: str) -> Optional[str]:
    norm_mime = mime_type.strip().lower()
    if norm_mime in ALLOWED_RESUME_EXTENSIONS:
        return ALLOWED_RESUME_EXTENSIONS[norm_mime]
    ext = Path(file_name).suffix.lower().lstrip(".")
    if ext in ("pdf", "doc", "docx", "txt"):
        return ext
    return None


def save_resume_to_disk(resume_dir: Path, upload: ResumeUploadPayload) -> CandidateResumeMeta:
    resolved_dir = resume_dir.resolve()
    ext = resolve_resume_extension(upload.file_name, upload.mime_type)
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
    target_path = (resolved_dir / f"{file_id}.{ext}").resolve()
    if resolved_dir not in target_path.parents:
        raise ValueError("Blocked invalid resume storage path.")

    resolved_dir.mkdir(parents=True, exist_ok=True)
    target_path.write_bytes(raw_bytes)

    return CandidateResumeMeta(
        file_id=file_id,
        file_name=safe_display_name,
        mime_type=upload.mime_type or ("application/pdf" if ext == "pdf" else "application/octet-stream"),
        size_bytes=len(raw_bytes),
        uploaded_at=now_iso(),
    )


def read_resume_from_disk(resume_dir: Path, meta: CandidateResumeMeta) -> Optional[bytes]:
    resolved_dir = resume_dir.resolve()
    if not re.match(r"^res-[a-z0-9-]+$", meta.file_id, re.IGNORECASE):
        return None
    ext = resolve_resume_extension(meta.file_name, meta.mime_type) or "pdf"
    target_path = (resolved_dir / f"{meta.file_id}.{ext}").resolve()
    if resolved_dir not in target_path.parents or not target_path.exists():
        return None
    return target_path.read_bytes()


def build_default_board_sessions(tenant_id: str = "tenant-default") -> Dict[str, BoardSessionStatus]:
    board_ids = [
        "naukri-sandbox",
        "indeed-sandbox",
        "linkedin-sandbox",
        "internshala-sandbox",
        "unstop-sandbox",
        "hiremee-sandbox",
    ]
    return {
        board_id: BoardSessionStatus(
            board_id=board_id,
            tenant_id=tenant_id,
            is_authenticated=False,
            account_label=None,
            verified_at=None,
            mode="extension",
        )
        for board_id in board_ids
    }


def build_default_seed_data() -> AtsDatabaseState:
    return AtsDatabaseState(
        users=[],
        jobs=[],
        posting_runs=[],
        telemetry=[],
        board_sessions={},
        candidates=[],
        email_imports=[],
    )
