from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

WorkMode = Literal["Onsite", "Hybrid", "Remote"]
EmploymentType = Literal["Full-time", "Part-time", "Contract", "Internship"]
PostingStatus = Literal[
    "not_started",
    "connecting",
    "opening_board",
    "waiting_for_login",
    "filling_details",
    "ready_for_review",
    "requires_manual_action",
    "published",
    "failed",
]
FieldType = Literal["text", "textarea", "select", "typeahead", "richtext", "choice"]
FieldTransform = Literal[
    "join_comma",
    "join_bullets",
    "salary_formatted",
    "experience_range",
    "application_url_with_src",
    "html_paragraphs",
]
CandidateStage = Literal[
    "Sourced",
    "Applied",
    "Screening",
    "Interview",
    "Offer",
    "Hired",
    "Rejected",
]
CandidateSourcePlatform = Literal[
    "naukri",
    "linkedin",
    "indeed",
    "internshala",
    "unstop",
    "email",
    "manual",
]

CANDIDATE_STAGES: List[CandidateStage] = [
    "Sourced",
    "Applied",
    "Screening",
    "Interview",
    "Offer",
    "Hired",
    "Rejected",
]

VALID_POSTING_STATUSES = {
    "not_started",
    "connecting",
    "opening_board",
    "waiting_for_login",
    "filling_details",
    "ready_for_review",
    "requires_manual_action",
    "published",
    "failed",
}

VALID_SOURCE_PLATFORMS = {
    "naukri",
    "linkedin",
    "indeed",
    "internshala",
    "unstop",
    "email",
    "manual",
}


class CamelModel(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
    )


class SalaryRange(CamelModel):
    min: int
    max: int
    currency: str = "INR"
    period: Literal["Annual", "Monthly"] = "Annual"


class ExperienceRange(CamelModel):
    min_years: int
    max_years: int


class RecruiterContact(CamelModel):
    name: str
    email: str
    phone: Optional[str] = None


class UserAccount(CamelModel):
    id: str
    email: str
    full_name: str
    company_name: str
    tenant_id: str
    password_hash: str
    created_at: str


class UserPublic(CamelModel):
    id: str
    email: str
    full_name: str
    company_name: str
    tenant_id: str
    created_at: str


class JobRequisition(CamelModel):
    id: str
    tenant_id: str = "tenant-default"
    code: str
    title: str
    company_name: str
    department: str
    employment_type: EmploymentType
    work_mode: WorkMode
    location: str
    salary_range: Optional[SalaryRange] = None
    experience_range: ExperienceRange
    skills: List[str]
    qualifications: List[str]
    responsibilities: List[str]
    benefits: List[str]
    description: str
    application_base_url: str
    recruiter_contact: RecruiterContact
    board_details: Optional[Dict[str, str]] = None
    status: Literal["Open", "Draft", "Paused", "Closed"]
    created_at: str
    updated_at: str


class FieldMappingRule(CamelModel):
    ats_field: str
    board_field_id: str
    board_field_label: str
    selector: str
    type: FieldType
    required: bool
    default_value: Optional[str] = None
    transform: Optional[FieldTransform] = None
    option_map: Optional[Dict[str, str]] = None
    typeahead_option_selector: Optional[str] = None


class LoginDetectionRules(CamelModel):
    unauthenticated_selectors: List[str]
    authenticated_selectors: List[str]
    login_url_patterns: List[str]


class ReadinessDetectionRules(CamelModel):
    form_root_selector: str
    required_ready_selectors: List[str]
    timeout_ms: int


class SuccessDetectionRules(CamelModel):
    confirmation_selector: str
    published_url_selector: str
    published_url_attribute: Optional[str] = None


class BoardAdapterConfig(CamelModel):
    board_id: str
    display_name: str
    short_name: str
    version: str
    enabled: bool
    is_sandbox: bool
    status_label: Literal["Operational (Sandbox)", "Operational (PoC)", "Planned (Not Implemented)"]
    description: str
    post_url: str
    allowed_origins: List[str]
    login_detection: LoginDetectionRules
    readiness_detection: ReadinessDetectionRules
    field_mappings: List[FieldMappingRule]
    success_detection: SuccessDetectionRules
    compliance_note: str


class BoardSessionStatus(CamelModel):
    board_id: str
    tenant_id: str = "tenant-default"
    is_authenticated: bool
    account_label: Optional[str] = None
    verified_at: Optional[str] = None
    mode: Literal["sandbox", "extension"] = "extension"


class MissingFieldIssue(CamelModel):
    board_field_id: str
    board_field_label: str
    ats_field: str
    reason: str


class OptionalFieldGap(CamelModel):
    board_field_id: str
    board_field_label: str
    ats_field: str


class BoardPayloadResponse(CamelModel):
    job_id: str
    job_title: str
    board_id: str
    adapter_version: str
    application_url: str
    mapped_values: Dict[str, str]
    missing_required_fields: List[MissingFieldIssue]
    optional_gaps: List[OptionalFieldGap]
    is_valid_for_launch: bool


class UnfilledFieldReport(CamelModel):
    board_field_id: str
    label: str
    reason: str
    required: bool


class PostingRun(CamelModel):
    run_id: str
    tenant_id: str = "tenant-default"
    job_id: str
    job_title: str
    board_id: str
    board_name: str
    adapter_version: str
    status: PostingStatus
    filled_fields: List[str] = Field(default_factory=list)
    unfilled_fields: List[UnfilledFieldReport] = Field(default_factory=list)
    published_url: Optional[str] = None
    error_message: Optional[str] = None
    created_at: str
    updated_at: str


class FailedFieldTelemetry(CamelModel):
    board_field_id: str
    reason: str


class FillTelemetryEvent(CamelModel):
    id: str
    tenant_id: str = "tenant-default"
    run_id: str
    job_id: str
    board_id: str
    adapter_version: str
    total_fields: int
    filled_count: int
    failed_fields: List[FailedFieldTelemetry] = Field(default_factory=list)
    duration_ms: int
    timestamp: str


class CandidateResumeMeta(CamelModel):
    file_id: str
    file_name: str
    mime_type: str
    size_bytes: int
    uploaded_at: str


class ResumeUploadPayload(CamelModel):
    file_name: str
    mime_type: str = "application/octet-stream"
    content_base64: str


class CandidateApplicationLink(CamelModel):
    job_id: str
    job_code: str
    job_title: str
    stage: CandidateStage
    source_platform: CandidateSourcePlatform
    captured_at: str
    updated_at: str


class CandidateActivityNote(CamelModel):
    id: str
    action: Literal["captured", "merged", "stage_changed", "email_imported", "updated"]
    summary: str
    timestamp: str


class CandidateRecord(CamelModel):
    id: str
    tenant_id: str = "tenant-default"
    full_name: str
    email: Optional[str] = None
    phone: Optional[str] = None
    profile_url: Optional[str] = None
    current_title: Optional[str] = None
    experience_summary: Optional[str] = None
    skills: List[str] = Field(default_factory=list)
    source_platform: CandidateSourcePlatform
    resume: Optional[CandidateResumeMeta] = None
    applications: List[CandidateApplicationLink] = Field(default_factory=list)
    notes: List[CandidateActivityNote] = Field(default_factory=list)
    created_at: str
    updated_at: str


class DuplicateMatchDetail(CamelModel):
    candidate_id: str
    full_name: str
    email: Optional[str] = None
    phone: Optional[str] = None
    profile_url: Optional[str] = None
    current_title: Optional[str] = None
    matched_on: List[Literal["email", "phone", "profileUrl"]]


class DuplicateCheckResult(CamelModel):
    status: Literal["none", "exact_match", "conflict"]
    matches: List[DuplicateMatchDetail] = Field(default_factory=list)
    reason: Optional[str] = None


class EmailImportLog(CamelModel):
    id: str
    tenant_id: str = "tenant-default"
    sender_email: str
    subject: str
    matched_job_id: Optional[str] = None
    matched_job_title: Optional[str] = None
    candidate_id: Optional[str] = None
    outcome: Literal["created", "updated", "conflict", "failed"]
    attachment_name: Optional[str] = None
    imported_at: str
    message: str


class ParsedApplicationEmail(CamelModel):
    sender_email: str
    subject: str
    full_name: str
    email: str
    phone: str
    profile_url: str
    current_title: str
    experience_summary: str
    skills: List[str] = Field(default_factory=list)
    source_platform: CandidateSourcePlatform
    matched_job_id: Optional[str] = None
    matched_job_title: Optional[str] = None
    match_reason: Optional[str] = None
    attachment: Optional[ResumeUploadPayload] = None


class AtsDatabaseState(CamelModel):
    users: List[UserAccount] = Field(default_factory=list)
    adapters: Dict[str, BoardAdapterConfig] = Field(default_factory=dict)
    jobs: List[JobRequisition] = Field(default_factory=list)
    posting_runs: List[PostingRun] = Field(default_factory=list)
    telemetry: List[FillTelemetryEvent] = Field(default_factory=list)
    board_sessions: Dict[str, BoardSessionStatus] = Field(default_factory=dict)
    candidates: List[CandidateRecord] = Field(default_factory=list)
    email_imports: List[EmailImportLog] = Field(default_factory=list)


def to_api_dict(model: BaseModel) -> Dict[str, Any]:
    return model.model_dump(by_alias=True)
