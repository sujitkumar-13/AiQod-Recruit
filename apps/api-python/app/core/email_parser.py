from __future__ import annotations

import base64
from email import policy
from email.parser import Parser
import re
from typing import List, Optional, Tuple

from ..models.schemas import (
    CandidateSourcePlatform,
    JobRequisition,
    ParsedApplicationEmail,
    ResumeUploadPayload,
)

KNOWN_SKILL_KEYWORDS = [
    "TypeScript",
    "JavaScript",
    "React",
    "Angular",
    "Node.js",
    "Python",
    "PostgreSQL",
    "MongoDB",
    "FastAPI",
    "REST APIs",
    "Kafka",
    "Spark",
    "Snowflake",
    "Figma",
    "Design Systems",
    "Accessibility",
    "AWS",
    "Docker",
]


def _strip_html_tags(html_text: str) -> str:
    text = re.sub(r"<br\s*/?>", "\n", html_text, flags=re.IGNORECASE)
    text = re.sub(r"</(p|div|li|tr)>", "\n", text, flags=re.IGNORECASE)
    text = re.sub(r"<[^>]+>", " ", text)
    text = text.replace("&nbsp;", " ").replace("&amp;", "&")
    text = re.sub(r"[ \t]+", " ", text)
    return text.strip()


def _parse_raw_eml(raw_email: str) -> Tuple[str, str, str, Optional[ResumeUploadPayload]]:
    msg = Parser(policy=policy.default).parsestr(raw_email)
    from_hdr = str(msg.get("From") or "").strip()
    subject_hdr = str(msg.get("Subject") or "").strip()
    collected_text: List[str] = []
    attachment: Optional[ResumeUploadPayload] = None

    if msg.is_multipart():
        for part in msg.walk():
            if part.is_multipart():
                continue
            content_type = (part.get_content_type() or "text/plain").lower()
            disposition = (part.get_content_disposition() or "").lower()
            filename = part.get_filename()

            if (disposition == "attachment" or (filename and not content_type.startswith("text/"))) and filename and not attachment:
                payload_bytes = part.get_payload(decode=True)
                if payload_bytes is None:
                    raw_str = str(part.get_payload() or "")
                    payload_bytes = raw_str.encode("utf-8")
                attachment = ResumeUploadPayload(
                    file_name=filename.strip(),
                    mime_type=content_type,
                    content_base64=base64.b64encode(payload_bytes).decode("ascii"),
                )
            elif content_type == "text/plain":
                payload_bytes = part.get_payload(decode=True)
                if payload_bytes is not None:
                    collected_text.append(payload_bytes.decode(part.get_content_charset() or "utf-8", errors="replace"))
                else:
                    collected_text.append(str(part.get_payload() or ""))
            elif content_type == "text/html":
                payload_bytes = part.get_payload(decode=True)
                raw_html = (
                    payload_bytes.decode(part.get_content_charset() or "utf-8", errors="replace")
                    if payload_bytes is not None
                    else str(part.get_payload() or "")
                )
                collected_text.append(_strip_html_tags(raw_html))
    else:
        payload_bytes = msg.get_payload(decode=True)
        raw_body = (
            payload_bytes.decode(msg.get_content_charset() or "utf-8", errors="replace")
            if payload_bytes is not None
            else str(msg.get_payload() or "")
        )
        if re.search(r"<html|<body|<p>", raw_body, re.IGNORECASE):
            collected_text.append(_strip_html_tags(raw_body))
        else:
            collected_text.append(raw_body)

    return from_hdr, subject_hdr, "\n".join(collected_text).strip(), attachment


def _extract_labeled_value(text: str, labels: List[str]) -> str:
    for label in labels:
        match = re.search(rf"^\s*{re.escape(label)}\s*[:\-]\s*(.+)$", text, flags=re.IGNORECASE | re.MULTILINE)
        if match and match.group(1).strip():
            return match.group(1).strip()
    return ""


def _extract_email_address(text: str) -> str:
    match = re.search(r"[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}", text)
    return match.group(0).lower() if match else ""


def _detect_source_board(sender: str, subject: str, body: str) -> CandidateSourcePlatform:
    combined = f"{sender} {subject} {body}".lower()
    if "naukri" in combined:
        return "naukri"
    if "linkedin" in combined:
        return "linkedin"
    if "indeed" in combined:
        return "indeed"
    if "internshala" in combined:
        return "internshala"
    if "unstop" in combined:
        return "unstop"
    return "email"


def match_job_for_email(
    subject: str,
    body: str,
    jobs: List[JobRequisition],
) -> Tuple[Optional[JobRequisition], Optional[str]]:
    combined = f"{subject}\n{body}".lower()

    for job in jobs:
        if job.code and job.code.lower() in combined:
            return job, f"Matched requisition code {job.code}"

    for job in jobs:
        if job.id.lower() in combined:
            return job, f"Matched job ID {job.id}"

    for job in jobs:
        base_title = re.sub(r"\s*\([^)]*\)", "", job.title).strip().lower()
        if job.title.lower() in combined:
            return job, f'Matched exact job title "{job.title}"'
        if len(base_title) >= 8 and base_title in combined:
            return job, f'Matched role title "{base_title}"'

    return None, None


def parse_application_email(
    *,
    raw_email: Optional[str] = None,
    sender: Optional[str] = None,
    subject: Optional[str] = None,
    text_body: Optional[str] = None,
    html_body: Optional[str] = None,
    attachment: Optional[ResumeUploadPayload] = None,
    jobs: List[JobRequisition],
) -> ParsedApplicationEmail:
    eml_from = eml_subject = eml_body = ""
    eml_attachment: Optional[ResumeUploadPayload] = None
    if raw_email and raw_email.strip():
        eml_from, eml_subject, eml_body, eml_attachment = _parse_raw_eml(raw_email)

    final_from = (sender if sender is not None else eml_from).strip()
    final_subject = (subject if subject is not None else eml_subject).strip()
    final_body = (
        text_body
        or (_strip_html_tags(html_body) if html_body else "")
        or eml_body
        or ""
    ).strip()
    combined = f"{final_subject}\n{final_body}"

    labeled_name = _extract_labeled_value(final_body, ["Candidate Name", "Applicant Name", "Full Name", "Name"])
    name_from_sender = final_from.split("<")[0].replace('"', "").replace("'", "").strip() if "<" in final_from else ""
    subj_name_match = re.search(
        r"(?:Application(?:\s+from)?|Candidate)\s*[:\-]\s*([A-Za-z][A-Za-z .'-]{2,50})",
        final_subject,
        flags=re.IGNORECASE,
    )
    name_from_subject = subj_name_match.group(1).strip() if subj_name_match else ""
    valid_sender_name = (
        name_from_sender
        if name_from_sender and not re.search(r"naukri|linkedin|indeed|internshala|unstop|no-?reply", name_from_sender, re.I)
        else ""
    )
    full_name = labeled_name or name_from_subject or valid_sender_name

    labeled_email = _extract_labeled_value(final_body, ["Candidate Email", "Applicant Email", "Email"])
    sender_email_addr = _extract_email_address(final_from)
    body_email = _extract_email_address(final_body)
    is_automated_sender = bool(re.search(r"no-?reply|notifications?|alerts?|jobs@", sender_email_addr, re.I))
    email_addr = (
        _extract_email_address(labeled_email)
        or body_email
        or (sender_email_addr if not is_automated_sender else "")
    )

    labeled_phone = _extract_labeled_value(final_body, ["Phone", "Mobile", "Contact Number", "Tel"])
    phone_match = re.search(r"(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3,5}\)?[\s.-]?)?\d{3,5}[\s.-]?\d{4,6}", final_body)
    phone = labeled_phone or (phone_match.group(0).strip() if phone_match else "")

    labeled_url = _extract_labeled_value(final_body, ["Profile URL", "LinkedIn", "Profile"])
    url_match = re.search(r"https?://[^\s<>()\"]+", combined, re.IGNORECASE)
    if re.match(r"^https?://", labeled_url, re.IGNORECASE):
        profile_url = labeled_url
    elif url_match:
        profile_url = url_match.group(0).rstrip(".,;)")
    else:
        profile_url = ""

    current_title = _extract_labeled_value(final_body, ["Current Role", "Current Title", "Designation", "Role"])
    experience_summary = _extract_labeled_value(final_body, ["Experience", "Total Experience", "Work Experience"])

    skills_line = _extract_labeled_value(final_body, ["Skills", "Key Skills", "Tech Stack"])
    if skills_line:
        skills = [s.strip() for s in re.split(r"[,;|]", skills_line) if s.strip()]
    else:
        skills = [
            kw for kw in KNOWN_SKILL_KEYWORDS
            if re.search(rf"\b{re.escape(kw)}\b", final_body, flags=re.IGNORECASE)
        ]

    matched_job, match_reason = match_job_for_email(final_subject, final_body, jobs)
    source_platform = _detect_source_board(final_from, final_subject, final_body)

    return ParsedApplicationEmail(
        sender_email=sender_email_addr or final_from or "unknown@inbound.local",
        subject=final_subject or "Inbound Candidate Application",
        full_name=full_name,
        email=email_addr,
        phone=phone,
        profile_url=profile_url,
        current_title=current_title,
        experience_summary=experience_summary,
        skills=skills,
        source_platform=source_platform,
        matched_job_id=matched_job.id if matched_job else None,
        matched_job_title=matched_job.title if matched_job else None,
        match_reason=match_reason,
        attachment=attachment or eml_attachment,
    )
