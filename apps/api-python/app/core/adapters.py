from __future__ import annotations

from typing import Dict, List, Optional
from ..models.schemas import (
    BoardAdapterConfig,
    FieldMappingRule,
    LoginDetectionRules,
    ReadinessDetectionRules,
    SuccessDetectionRules,
)


def _create_common_field_mappings(
    *,
    title_label: str = "Job title",
    description_label: str = "Job description",
    location_label: str = "Job location",
    extra_rules: Optional[List[FieldMappingRule]] = None,
) -> List[FieldMappingRule]:
    rules: List[FieldMappingRule] = [
        FieldMappingRule(
            ats_field="title",
            board_field_id="jobTitle",
            board_field_label=title_label,
            selector=f"label:{title_label}",
            type="text",
            required=True,
        ),
        FieldMappingRule(
            ats_field="companyName",
            board_field_id="companyName",
            board_field_label="Company name",
            selector="label:Company",
            type="text",
            required=True,
        ),
        FieldMappingRule(
            ats_field="employmentType",
            board_field_id="employmentType",
            board_field_label="Employment type",
            selector="label:Employment type",
            type="select",
            required=True,
        ),
        FieldMappingRule(
            ats_field="workMode",
            board_field_id="workMode",
            board_field_label="Work mode",
            selector="label:Work mode",
            type="select",
            required=True,
        ),
        FieldMappingRule(
            ats_field="location",
            board_field_id="location",
            board_field_label=location_label,
            selector=f"label:{location_label}",
            type="typeahead",
            required=True,
            typeahead_option_selector='[role="option"]',
        ),
        FieldMappingRule(
            ats_field="experienceRange",
            board_field_id="experienceRange",
            board_field_label="Experience",
            selector="label:Experience",
            type="select",
            required=True,
            transform="experience_range",
        ),
        FieldMappingRule(
            ats_field="salaryRange",
            board_field_id="salaryRange",
            board_field_label="Salary",
            selector="label:Salary",
            type="text",
            required=True,
            transform="salary_formatted",
        ),
        FieldMappingRule(
            ats_field="skills",
            board_field_id="skills",
            board_field_label="Key skills",
            selector="label:Skills",
            type="text",
            required=True,
            transform="join_comma",
        ),
        FieldMappingRule(
            ats_field="description",
            board_field_id="jobDescription",
            board_field_label=description_label,
            selector='[contenteditable="true"]',
            type="richtext",
            required=True,
            transform="html_paragraphs",
        ),
        FieldMappingRule(
            ats_field="applicationBaseUrl",
            board_field_id="applicationUrl",
            board_field_label="External Apply URL",
            selector="label:Apply URL",
            type="text",
            required=True,
            transform="application_url_with_src",
        ),
    ]
    if extra_rules:
        rules.extend(extra_rules)
    return rules


BOARD_ADAPTERS: Dict[str, BoardAdapterConfig] = {
    "naukri": BoardAdapterConfig(
        board_id="naukri",
        display_name="Naukri Employer Portal",
        short_name="Naukri",
        version="2.0.0",
        enabled=True,
        is_sandbox=False,
        status_label="Operational (PoC)",
        description="Naukri employer job posting form with label-first selectors and remote JSON adapter config.",
        post_url="https://recruit.naukri.com/job-posting",
        allowed_origins=["https://recruit.naukri.com", "https://www.naukri.com"],
        login_detection=LoginDetectionRules(
            unauthenticated_selectors=['input[type="password"]', 'form[action*="login"]'],
            authenticated_selectors=['[contenteditable="true"]', 'input[name*="title" i]'],
            login_url_patterns=["/login", "/nlogin", "signin"],
        ),
        readiness_detection=ReadinessDetectionRules(
            form_root_selector="form",
            required_ready_selectors=['[contenteditable="true"]'],
            timeout_ms=10000,
        ),
        field_mappings=_create_common_field_mappings(
            extra_rules=[
                FieldMappingRule(
                    ats_field="boardDetails.naukriIndustry",
                    board_field_id="naukriIndustry",
                    board_field_label="Industry",
                    selector="label:Industry",
                    type="select",
                    required=False,
                ),
                FieldMappingRule(
                    ats_field="boardDetails.naukriFunctionalArea",
                    board_field_id="naukriFunctionalArea",
                    board_field_label="Functional area",
                    selector="label:Functional area",
                    type="select",
                    required=False,
                ),
            ]
        ),
        success_detection=SuccessDetectionRules(
            confirmation_selector='[data-testid*="success" i], .success-banner',
            published_url_selector='a[href*="naukri.com/job-listings"]',
            published_url_attribute="href",
        ),
        compliance_note="Recruiter signs in directly on Naukri and clicks Post manually. Adapter JSON editable live in MongoDB.",
    ),
    "indeed": BoardAdapterConfig(
        board_id="indeed",
        display_name="Indeed Employer",
        short_name="Indeed",
        version="2.0.0",
        enabled=True,
        is_sandbox=False,
        status_label="Operational (PoC)",
        description="Indeed employer posting flow with compensation, location typeahead, and manual Post review.",
        post_url="https://employers.indeed.com/p/post-job",
        allowed_origins=["https://employers.indeed.com"],
        login_detection=LoginDetectionRules(
            unauthenticated_selectors=['input[type="password"]', '#login-email-input'],
            authenticated_selectors=['form', '[data-testid*="job-title" i]'],
            login_url_patterns=["/auth", "/login", "account/login"],
        ),
        readiness_detection=ReadinessDetectionRules(
            form_root_selector="form",
            required_ready_selectors=["input"],
            timeout_ms=10000,
        ),
        field_mappings=_create_common_field_mappings(),
        success_detection=SuccessDetectionRules(
            confirmation_selector='[data-testid*="confirmation" i]',
            published_url_selector='a[href*="indeed.com/viewjob"]',
            published_url_attribute="href",
        ),
        compliance_note="Recruiter signs in on Indeed and reviews sponsored/free options before clicking Post manually.",
    ),
    "internshala": BoardAdapterConfig(
        board_id="internshala",
        display_name="Internshala Employer",
        short_name="Internshala",
        version="2.0.0",
        enabled=True,
        is_sandbox=False,
        status_label="Operational (PoC)",
        description="Internshala job & internship posting adapter with stipend/duration mapping.",
        post_url="https://internshala.com/employer/post_job",
        allowed_origins=["https://internshala.com"],
        login_detection=LoginDetectionRules(
            unauthenticated_selectors=['#login-form', 'input[type="password"]'],
            authenticated_selectors=["form"],
            login_url_patterns=["/login"],
        ),
        readiness_detection=ReadinessDetectionRules(
            form_root_selector="form",
            required_ready_selectors=["input"],
            timeout_ms=8000,
        ),
        field_mappings=_create_common_field_mappings(
            extra_rules=[
                FieldMappingRule(
                    ats_field="boardDetails.internshalaStipend",
                    board_field_id="internshalaStipend",
                    board_field_label="Stipend / CTC",
                    selector="label:Stipend",
                    type="text",
                    required=False,
                ),
            ]
        ),
        success_detection=SuccessDetectionRules(
            confirmation_selector=".alert-success",
            published_url_selector='a[href*="internshala.com/job/detail"]',
            published_url_attribute="href",
        ),
        compliance_note="Recruiter signs in on Internshala and clicks Post manually.",
    ),
    "unstop": BoardAdapterConfig(
        board_id="unstop",
        display_name="Unstop Opportunities",
        short_name="Unstop",
        version="2.0.0",
        enabled=True,
        is_sandbox=False,
        status_label="Operational (PoC)",
        description="Unstop job & campus opportunity posting adapter with eligibility field support.",
        post_url="https://unstop.com/manage/opportunity/create",
        allowed_origins=["https://unstop.com"],
        login_detection=LoginDetectionRules(
            unauthenticated_selectors=['input[type="password"]'],
            authenticated_selectors=["form"],
            login_url_patterns=["/login", "/auth"],
        ),
        readiness_detection=ReadinessDetectionRules(
            form_root_selector="form",
            required_ready_selectors=["input"],
            timeout_ms=8000,
        ),
        field_mappings=_create_common_field_mappings(
            extra_rules=[
                FieldMappingRule(
                    ats_field="boardDetails.unstopEligibility",
                    board_field_id="unstopEligibility",
                    board_field_label="Eligibility",
                    selector="label:Eligibility",
                    type="text",
                    required=False,
                ),
            ]
        ),
        success_detection=SuccessDetectionRules(
            confirmation_selector='[class*="success" i]',
            published_url_selector='a[href*="unstop.com/jobs"]',
            published_url_attribute="href",
        ),
        compliance_note="Recruiter signs in on Unstop and clicks Post manually.",
    ),
    "hiremee": BoardAdapterConfig(
        board_id="hiremee",
        display_name="HireMee Corporate",
        short_name="HireMee",
        version="2.0.0",
        enabled=True,
        is_sandbox=False,
        status_label="Operational (PoC)",
        description="HireMee corporate requisition posting adapter.",
        post_url="https://hiremee.co.in/",
        allowed_origins=["https://hiremee.co.in", "https://www.hiremee.co.in"],
        login_detection=LoginDetectionRules(
            unauthenticated_selectors=['input[type="password"]'],
            authenticated_selectors=["form"],
            login_url_patterns=["/login"],
        ),
        readiness_detection=ReadinessDetectionRules(
            form_root_selector="form",
            required_ready_selectors=["input"],
            timeout_ms=8000,
        ),
        field_mappings=_create_common_field_mappings(),
        success_detection=SuccessDetectionRules(
            confirmation_selector=".alert-success",
            published_url_selector='a[href*="hiremee.co.in"]',
            published_url_attribute="href",
        ),
        compliance_note="Recruiter signs in on HireMee and clicks Post manually.",
    ),
    "linkedin": BoardAdapterConfig(
        board_id="linkedin",
        display_name="LinkedIn Jobs",
        short_name="LinkedIn",
        version="1.0.0",
        enabled=False,
        is_sandbox=False,
        status_label="Planned (Not Implemented)",
        description="LinkedIn job posting disabled by default pending Apply Connect partner review; explicit-click capture supported.",
        post_url="https://www.linkedin.com/talent/post-a-job",
        allowed_origins=["https://www.linkedin.com"],
        login_detection=LoginDetectionRules(
            unauthenticated_selectors=['input[name="session_password"]'],
            authenticated_selectors=["form"],
            login_url_patterns=["/login", "/uas/login"],
        ),
        readiness_detection=ReadinessDetectionRules(
            form_root_selector="form",
            required_ready_selectors=["input"],
            timeout_ms=10000,
        ),
        field_mappings=_create_common_field_mappings(),
        success_detection=SuccessDetectionRules(
            confirmation_selector='[data-test-job-posted="true"]',
            published_url_selector='a[href*="linkedin.com/jobs/view"]',
            published_url_attribute="href",
        ),
        compliance_note="Disabled by default for posting due to LinkedIn automation restrictions; enable via MongoDB only after review.",
    ),
}


def get_board_adapter(board_id: str) -> Optional[BoardAdapterConfig]:
    return BOARD_ADAPTERS.get(board_id)


def list_board_adapters() -> List[BoardAdapterConfig]:
    return list(BOARD_ADAPTERS.values())
