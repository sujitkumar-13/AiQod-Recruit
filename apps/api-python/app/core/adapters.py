from __future__ import annotations

from typing import Dict, List, Optional
from ..models.schemas import (
    BoardAdapterConfig,
    FieldMappingRule,
    LoginDetectionRules,
    ReadinessDetectionRules,
    SuccessDetectionRules,
)


def _create_sandbox_field_mappings(
    include_benefits: bool = True,
    include_qualifications: bool = True,
    include_recruiter_email: bool = True,
    title_label: str = "Job Title / Designation",
) -> List[FieldMappingRule]:
    rules: List[FieldMappingRule] = [
        FieldMappingRule(
            ats_field="title",
            board_field_id="jobTitle",
            board_field_label=title_label,
            selector="#nb-job-title",
            type="text",
            required=True,
        ),
        FieldMappingRule(
            ats_field="companyName",
            board_field_id="companyName",
            board_field_label="Hiring Company Name",
            selector="#nb-company-name",
            type="text",
            required=True,
        ),
        FieldMappingRule(
            ats_field="employmentType",
            board_field_id="employmentType",
            board_field_label="Employment Type",
            selector="#nb-employment-type",
            type="select",
            required=True,
            option_map={
                "Full-time": "full_time",
                "Part-time": "part_time",
                "Contract": "contract",
                "Internship": "internship",
            },
        ),
        FieldMappingRule(
            ats_field="workMode",
            board_field_id="workMode",
            board_field_label="Work Mode",
            selector="#nb-work-mode",
            type="select",
            required=True,
            option_map={
                "Onsite": "onsite",
                "Hybrid": "hybrid",
                "Remote": "remote",
            },
        ),
        FieldMappingRule(
            ats_field="location",
            board_field_id="location",
            board_field_label="Job Location (Typeahead)",
            selector="#nb-location-typeahead",
            type="typeahead",
            required=True,
            typeahead_option_selector="[data-location-option]",
        ),
        FieldMappingRule(
            ats_field="experienceRange",
            board_field_id="experienceRange",
            board_field_label="Experience Band",
            selector="#nb-experience-band",
            type="select",
            required=True,
            transform="experience_range",
        ),
        FieldMappingRule(
            ats_field="salaryRange",
            board_field_id="salaryRange",
            board_field_label="Compensation Range",
            selector="#nb-salary-range",
            type="text",
            required=True,
            transform="salary_formatted",
        ),
        FieldMappingRule(
            ats_field="skills",
            board_field_id="skills",
            board_field_label="Key Skills",
            selector="#nb-skills-input",
            type="text",
            required=True,
            transform="join_comma",
        ),
        FieldMappingRule(
            ats_field="description",
            board_field_id="jobDescription",
            board_field_label="Role Overview (Rich Text)",
            selector="#nb-description-editor",
            type="richtext",
            required=True,
            transform="html_paragraphs",
        ),
        FieldMappingRule(
            ats_field="responsibilities",
            board_field_id="responsibilities",
            board_field_label="Key Responsibilities",
            selector="#nb-responsibilities",
            type="textarea",
            required=False,
            transform="join_bullets",
        ),
        FieldMappingRule(
            ats_field="applicationBaseUrl",
            board_field_id="applicationUrl",
            board_field_label="ATS Application URL (with Source Attribution)",
            selector="#nb-application-url",
            type="text",
            required=True,
            transform="application_url_with_src",
        ),
    ]

    if include_qualifications:
        rules.append(
            FieldMappingRule(
                ats_field="qualifications",
                board_field_id="qualifications",
                board_field_label="Qualifications & Education",
                selector="#nb-qualifications",
                type="textarea",
                required=False,
                transform="join_bullets",
            )
        )

    if include_benefits:
        rules.append(
            FieldMappingRule(
                ats_field="benefits",
                board_field_id="benefits",
                board_field_label="Perks & Benefits",
                selector="#nb-benefits",
                type="textarea",
                required=False,
                transform="join_comma",
            )
        )

    if include_recruiter_email:
        rules.append(
            FieldMappingRule(
                ats_field="recruiterContact.email",
                board_field_id="recruiterEmail",
                board_field_label="Recruiter Contact Email",
                selector="#nb-recruiter-email",
                type="text",
                required=False,
            )
        )

    return rules


def _build_sandbox_board(
    board_id: str,
    display_name: str,
    short_name: str,
    version: str,
    description: str,
    status_label: str = "Operational (Sandbox)",
    **field_options: object,
) -> BoardAdapterConfig:
    return BoardAdapterConfig(
        board_id=board_id,
        display_name=display_name,
        short_name=short_name,
        version=version,
        enabled=True,
        is_sandbox=True,
        status_label=status_label,  # type: ignore[arg-type]
        description=description,
        post_url=f"/mock-board/{board_id}",
        allowed_origins=[
            "http://localhost:3000",
            "http://127.0.0.1:3000",
            "http://localhost:4200",
            "http://127.0.0.1:4200",
            "http://localhost:8000",
            "http://127.0.0.1:8000",
        ],
        login_detection=LoginDetectionRules(
            unauthenticated_selectors=['[data-board-login-form="true"]', "#naukri-login-email"],
            authenticated_selectors=['[data-board-authenticated="true"]', "#naukri-post-job-form"],
            login_url_patterns=["/login", "signin"],
        ),
        readiness_detection=ReadinessDetectionRules(
            form_root_selector="#naukri-post-job-form",
            required_ready_selectors=["#nb-job-title", "#nb-skills-input", "#nb-responsibilities"],
            timeout_ms=6000,
        ),
        field_mappings=_create_sandbox_field_mappings(**field_options),  # type: ignore[arg-type]
        success_detection=SuccessDetectionRules(
            confirmation_selector='[data-board-published="true"]',
            published_url_selector="[data-published-job-url]",
            published_url_attribute="data-published-job-url",
        ),
        compliance_note=(
            "Authorized controlled sandbox environment. Sign in first in Board Adapters, "
            "then queue posting; final Publish click remains manual."
        ),
    )


BOARD_ADAPTERS: Dict[str, BoardAdapterConfig] = {
    "naukri-sandbox": _build_sandbox_board(
        board_id="naukri-sandbox",
        display_name="Naukri Employer Portal (Sandbox PoC)",
        short_name="Naukri",
        version="1.2.0",
        status_label="Operational (PoC)",
        description=(
            "Controlled Naukri-style employer posting portal supporting dynamic sections, "
            "typeahead location, rich-text description, and manual publish verification."
        ),
    ),
    "indeed-sandbox": _build_sandbox_board(
        board_id="indeed-sandbox",
        display_name="Indeed Employer (Sandbox)",
        short_name="Indeed",
        version="1.0.0",
        description=(
            "Controlled Indeed-style employer sandbox for testing login-first session verification, "
            "compensation formatting, and sequential multi-board publishing."
        ),
        title_label="Job Title",
        include_recruiter_email=False,
    ),
    "linkedin-sandbox": _build_sandbox_board(
        board_id="linkedin-sandbox",
        display_name="LinkedIn Jobs (Sandbox)",
        short_name="LinkedIn",
        version="1.0.0",
        description=(
            "Controlled LinkedIn-style recruiter sandbox for testing pre-authenticated sessions "
            "and manual review without touching live LinkedIn production."
        ),
        title_label="Job Title",
        include_benefits=False,
    ),
    "internshala-sandbox": _build_sandbox_board(
        board_id="internshala-sandbox",
        display_name="Internshala Employer (Sandbox)",
        short_name="Internshala",
        version="1.0.0",
        description=(
            "Controlled Internshala-style sandbox supporting internships and early-career "
            "full-time requisitions with skills and stipend/CTC mapping."
        ),
    ),
    "unstop-sandbox": _build_sandbox_board(
        board_id="unstop-sandbox",
        display_name="Unstop Opportunities (Sandbox)",
        short_name="Unstop",
        version="1.0.0",
        description=(
            "Controlled Unstop-style campus and hiring challenge portal sandbox for testing "
            "multi-board queue execution."
        ),
        include_qualifications=False,
    ),
    "hiremee-sandbox": _build_sandbox_board(
        board_id="hiremee-sandbox",
        display_name="HireMee Corporate (Sandbox)",
        short_name="HireMee",
        version="1.0.0",
        description=(
            "Controlled HireMee-style corporate job posting sandbox with full skill, experience, "
            "and source-attributed ATS URL mapping."
        ),
    ),
    "indeed": BoardAdapterConfig(
        board_id="indeed",
        display_name="Indeed Employer (Live)",
        short_name="Indeed Live",
        version="0.0.0",
        enabled=False,
        is_sandbox=False,
        status_label="Planned (Not Implemented)",
        description="Live external Indeed employer target disabled pending official partner API authorization.",
        post_url="https://employers.indeed.com/p/post-job",
        allowed_origins=[],
        login_detection=LoginDetectionRules(
            unauthenticated_selectors=[],
            authenticated_selectors=[],
            login_url_patterns=[],
        ),
        readiness_detection=ReadinessDetectionRules(
            form_root_selector="",
            required_ready_selectors=[],
            timeout_ms=5000,
        ),
        field_mappings=[],
        success_detection=SuccessDetectionRules(
            confirmation_selector="",
            published_url_selector="",
        ),
        compliance_note="Disabled for live domain. Use Indeed Employer (Sandbox) for safe testing.",
    ),
    "linkedin": BoardAdapterConfig(
        board_id="linkedin",
        display_name="LinkedIn Jobs (Live)",
        short_name="LinkedIn Live",
        version="0.0.0",
        enabled=False,
        is_sandbox=False,
        status_label="Planned (Not Implemented)",
        description="Live LinkedIn production domain disabled; requires official partner API approval.",
        post_url="https://www.linkedin.com/talent/post-a-job",
        allowed_origins=[],
        login_detection=LoginDetectionRules(
            unauthenticated_selectors=[],
            authenticated_selectors=[],
            login_url_patterns=[],
        ),
        readiness_detection=ReadinessDetectionRules(
            form_root_selector="",
            required_ready_selectors=[],
            timeout_ms=5000,
        ),
        field_mappings=[],
        success_detection=SuccessDetectionRules(
            confirmation_selector="",
            published_url_selector="",
        ),
        compliance_note="Disabled. LinkedIn terms prohibit unauthorized automation on live production pages.",
    ),
}


def get_board_adapter(board_id: str) -> Optional[BoardAdapterConfig]:
    return BOARD_ADAPTERS.get(board_id)


def list_board_adapters() -> List[BoardAdapterConfig]:
    return list(BOARD_ADAPTERS.values())
