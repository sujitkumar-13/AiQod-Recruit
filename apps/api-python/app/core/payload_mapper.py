from __future__ import annotations

import html
import re
from typing import Any, Dict, List, Optional
from urllib.parse import parse_qs, quote, urlencode, urlparse, urlunparse

from ..models.schemas import (
    BoardAdapterConfig,
    BoardPayloadResponse,
    FieldMappingRule,
    JobRequisition,
    MissingFieldIssue,
    OptionalFieldGap,
)

CONTROL_CHARS_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
SCRIPT_TAG_RE = re.compile(r"<script\b[^<]*(?:(?!</script>)<[^<]*)*</script>", re.IGNORECASE)


def sanitize_text(value: str) -> str:
    cleaned = CONTROL_CHARS_RE.sub("", value)
    cleaned = SCRIPT_TAG_RE.sub("", cleaned)
    return cleaned.strip()


def build_source_attributed_url(base_url: str, board_id: str) -> str:
    try:
        parsed = urlparse(base_url)
        if not parsed.scheme or not parsed.netloc:
            raise ValueError("Invalid URL")
        params = parse_qs(parsed.query, keep_blank_values=True)
        params["src"] = [board_id]
        new_query = urlencode(params, doseq=True)
        return urlunparse(parsed._replace(query=new_query))
    except Exception:
        sep = "&" if "?" in base_url else "?"
        return f"{base_url}{sep}src={quote(board_id, safe='')}"


def _format_experience_band(min_years: int, max_years: int) -> str:
    if max_years <= 1:
        return "0-1"
    if min_years <= 2 and max_years <= 5:
        return "2-5"
    if min_years <= 5 and max_years <= 8:
        return "5-8"
    if min_years <= 8 and max_years <= 12:
        return "8-12"
    return "12+"


def _read_nested_value(source: Dict[str, Any], path: str) -> Any:
    current: Any = source
    for key in path.split("."):
        if isinstance(current, dict) and key in current:
            current = current[key]
        else:
            return None
    return current


def _transform_field_value(raw_value: Any, rule: FieldMappingRule, board_id: str) -> Optional[str]:
    if raw_value is None:
        return None

    if rule.transform == "join_comma":
        if not isinstance(raw_value, list) or len(raw_value) == 0:
            return None
        items = [sanitize_text(str(v)) for v in raw_value]
        items = [i for i in items if i]
        return ", ".join(items) if items else None

    if rule.transform == "join_bullets":
        if not isinstance(raw_value, list) or len(raw_value) == 0:
            return None
        return "\n".join(f"• {sanitize_text(str(v))}" for v in raw_value)

    if rule.transform == "salary_formatted":
        if not isinstance(raw_value, dict):
            return None
        sal_min = raw_value.get("min")
        sal_max = raw_value.get("max")
        currency = raw_value.get("currency")
        period = raw_value.get("period") or "Annual"
        if not sal_min or not sal_max or not currency:
            return None
        return f"{currency} {int(sal_min):,} – {int(sal_max):,} / {period}"

    if rule.transform == "experience_range":
        if not isinstance(raw_value, dict):
            return None
        min_y = raw_value.get("minYears")
        max_y = raw_value.get("maxYears")
        if min_y is None or max_y is None:
            return None
        return _format_experience_band(int(min_y), int(max_y))

    if rule.transform == "application_url_with_src":
        text = sanitize_text(str(raw_value))
        return build_source_attributed_url(text, board_id) if text else None

    if rule.transform == "html_paragraphs":
        text = sanitize_text(str(raw_value))
        if not text:
            return None
        paragraphs = re.split(r"\n{2,}", text)
        return "".join(f"<p>{html.escape(p.strip(), quote=True)}</p>" for p in paragraphs)

    if isinstance(raw_value, list):
        return sanitize_text(", ".join(str(x) for x in raw_value)) if raw_value else None

    text = sanitize_text(str(raw_value))
    if not text:
        return None
    if rule.option_map and text in rule.option_map:
        return rule.option_map[text]
    return text


def build_board_payload(job: JobRequisition, adapter: BoardAdapterConfig) -> BoardPayloadResponse:
    job_dict = job.model_dump(by_alias=True)
    mapped_values: Dict[str, str] = {}
    missing_required: List[MissingFieldIssue] = []
    optional_gaps: List[OptionalFieldGap] = []

    for rule in adapter.field_mappings:
        raw_val = _read_nested_value(job_dict, rule.ats_field)
        transformed = _transform_field_value(raw_val, rule, adapter.board_id)
        if not transformed and rule.default_value:
            fallback = sanitize_text(rule.default_value)
            transformed = fallback if fallback else None

        if not transformed:
            if rule.required:
                missing_required.append(
                    MissingFieldIssue(
                        board_field_id=rule.board_field_id,
                        board_field_label=rule.board_field_label,
                        ats_field=rule.ats_field,
                        reason=f'Required ATS field "{rule.ats_field}" is empty or incomplete.',
                    )
                )
            else:
                optional_gaps.append(
                    OptionalFieldGap(
                        board_field_id=rule.board_field_id,
                        board_field_label=rule.board_field_label,
                        ats_field=rule.ats_field,
                    )
                )
            continue

        mapped_values[rule.board_field_id] = transformed

    return BoardPayloadResponse(
        job_id=job.id,
        job_title=job.title,
        board_id=adapter.board_id,
        adapter_version=adapter.version,
        application_url=build_source_attributed_url(job.application_base_url, adapter.board_id),
        mapped_values=mapped_values,
        missing_required_fields=missing_required,
        optional_gaps=optional_gaps,
        is_valid_for_launch=adapter.enabled and len(missing_required) == 0,
    )
