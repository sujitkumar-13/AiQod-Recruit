from __future__ import annotations

import re
from typing import List, Literal, Optional
from urllib.parse import urlparse

from ..models.schemas import CandidateRecord, DuplicateCheckResult, DuplicateMatchDetail

EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


def normalize_email(email: Optional[str]) -> Optional[str]:
    cleaned = (email or "").strip().lower()
    if not cleaned or not EMAIL_RE.match(cleaned):
        return None
    return cleaned


def normalize_phone(phone: Optional[str]) -> Optional[str]:
    digits = re.sub(r"\D", "", phone or "")
    if len(digits) < 7:
        return None
    if len(digits) > 10:
        return digits[-10:]
    return digits


def normalize_profile_url(url: Optional[str]) -> Optional[str]:
    raw = (url or "").strip()
    if not raw:
        return None
    try:
        parsed = urlparse(raw)
        if parsed.scheme not in ("http", "https") or not parsed.netloc:
            return None
        host = parsed.netloc.lower()
        if host.startswith("www."):
            host = host[4:]
        pathname = parsed.path.rstrip("/").lower()
        return f"{host}{pathname}"
    except Exception:
        return None


def _normalize_name(name: Optional[str]) -> str:
    return re.sub(r"\s+", " ", (name or "").strip().lower())


def detect_candidate_duplicate(
    full_name: Optional[str],
    email: Optional[str],
    phone: Optional[str],
    profile_url: Optional[str],
    existing_candidates: List[CandidateRecord],
) -> DuplicateCheckResult:
    norm_email = normalize_email(email)
    norm_phone = normalize_phone(phone)
    norm_url = normalize_profile_url(profile_url)
    norm_incoming_name = _normalize_name(full_name)

    if not norm_email and not norm_phone and not norm_url:
        return DuplicateCheckResult(status="none", matches=[], reason=None)

    matched_details: List[DuplicateMatchDetail] = []
    matched_records: List[CandidateRecord] = []

    for existing in existing_candidates:
        matched_on: List[Literal["email", "phone", "profileUrl"]] = []
        existing_email = normalize_email(existing.email)
        existing_phone = normalize_phone(existing.phone)
        existing_url = normalize_profile_url(existing.profile_url)

        if norm_email and existing_email and norm_email == existing_email:
            matched_on.append("email")
        if norm_phone and existing_phone and norm_phone == existing_phone:
            matched_on.append("phone")
        if norm_url and existing_url and norm_url == existing_url:
            matched_on.append("profileUrl")

        if matched_on:
            matched_records.append(existing)
            matched_details.append(
                DuplicateMatchDetail(
                    candidate_id=existing.id,
                    full_name=existing.full_name,
                    email=existing.email,
                    phone=existing.phone,
                    profile_url=existing.profile_url,
                    current_title=existing.current_title,
                    matched_on=matched_on,
                )
            )

    if not matched_details:
        return DuplicateCheckResult(status="none", matches=[], reason=None)

    if len(matched_details) > 1:
        return DuplicateCheckResult(
            status="conflict",
            matches=matched_details,
            reason=(
                "Candidate identifiers match multiple existing records. "
                "Review conflicts before merging or creating a new record."
            ),
        )

    target = matched_records[0]
    detail = matched_details[0]
    conflicts: List[str] = []

    existing_email = normalize_email(target.email)
    existing_phone = normalize_phone(target.phone)
    existing_name = _normalize_name(target.full_name)

    if norm_email and existing_email and norm_email != existing_email:
        conflicts.append(f"email differs ({target.email} vs {email})")
    if norm_phone and existing_phone and norm_phone != existing_phone:
        conflicts.append(f"phone differs ({target.phone} vs {phone})")
    if norm_incoming_name and existing_name and norm_incoming_name != existing_name:
        conflicts.append(f'name differs ("{target.full_name}" vs "{full_name}")')

    if conflicts:
        return DuplicateCheckResult(
            status="conflict",
            matches=matched_details,
            reason=(
                f"Matched existing candidate ({', '.join(detail.matched_on)}) "
                f"but {'; '.join(conflicts)}."
            ),
        )

    return DuplicateCheckResult(
        status="exact_match",
        matches=matched_details,
        reason=f'Matched existing candidate "{target.full_name}" on {", ".join(detail.matched_on)}.',
    )
