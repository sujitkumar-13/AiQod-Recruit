from __future__ import annotations

import base64
from pathlib import Path
from typing import Dict, Tuple
from fastapi.testclient import TestClient

from app.core.security import issue_extension_token
from app.main import create_app
from app.storage.json_store import LocalJsonStore


def _setup(tmp_path: Path) -> Tuple[TestClient, Dict[str, str], str, str]:
    client = TestClient(create_app(LocalJsonStore(tmp_path / "store.json")))
    reg = client.post(
        "/api/auth/register",
        json={
            "email": "recruiter@acme.io",
            "password": "Password123!",
            "fullName": "Recruiter",
            "companyName": "Acme Corp",
        },
    )
    headers = {"Authorization": f"Bearer {reg.json()['token']}"}
    job1 = client.post(
        "/api/jobs",
        headers=headers,
        json={
            "code": "REQ-2026-014",
            "title": "Senior Full-Stack Engineer (Platform)",
            "companyName": "Acme Corp",
            "department": "Engineering",
            "location": "Bengaluru",
            "description": "Lead platform engineering and browser extension APIs.",
        },
    ).json()["job"]
    job2 = client.post(
        "/api/jobs",
        headers=headers,
        json={
            "code": "REQ-2026-019",
            "title": "Staff Product Designer",
            "companyName": "Acme Corp",
            "department": "Design",
            "location": "Mumbai",
            "description": "Lead enterprise design systems and hiring UX workflows.",
        },
    ).json()["job"]
    return client, headers, job1["id"], job2["id"]


def test_capture_token_scoping_resume_upload_and_deduplication(tmp_path: Path) -> None:
    client, headers, job1_id, job2_id = _setup(tmp_path)

    posting_tok, _ = issue_extension_token(
        user_email="recruiter@acme.io",
        tenant_id="t1",
        job_id=job1_id,
        board_id="naukri",
        run_id="run-1",
    )
    forbidden = client.post(
        "/api/candidates/capture",
        headers={"Authorization": f"Bearer {posting_tok}"},
        json={"fullName": "Priya Nair", "jobId": job1_id, "sourcePlatform": "naukri"},
    )
    assert forbidden.status_code == 403

    cap_tok_res = client.post("/api/auth/capture-token", headers=headers, json={})
    assert cap_tok_res.status_code == 201
    cap_token = cap_tok_res.json()["token"]

    resume_b64 = base64.b64encode(b"Sample PDF Resume Content").decode("ascii")
    created = client.post(
        "/candidates/capture",
        headers={"Authorization": f"Bearer {cap_token}"},
        json={
            "fullName": "Priya Nair",
            "email": "Priya.Nair@Example.com",
            "phone": "+91-98765-43210",
            "profileUrl": "https://www.naukri.com/profile/priya-nair/",
            "skills": ["TypeScript", "Python"],
            "sourcePlatform": "naukri",
            "jobId": job1_id,
            "stage": "Sourced",
            "resume": {
                "fileName": "../Priya_Resume.pdf",
                "mimeType": "application/pdf",
                "contentBase64": resume_b64,
            },
        },
    )
    assert created.status_code == 201
    assert created.json()["action"] == "created"
    cand_id = created.json()["candidate"]["id"]

    # Resume download requires user auth
    assert client.get(f"/api/candidates/{cand_id}/resume").status_code == 401
    dl = client.get(f"/api/candidates/{cand_id}/resume", headers=headers)
    assert dl.status_code == 200
    assert dl.content == b"Sample PDF Resume Content"

    merged = client.post(
        "/api/candidates/capture",
        headers={"Authorization": f"Bearer {cap_token}"},
        json={
            "fullName": "Priya Nair",
            "email": "priya.nair@example.com",
            "skills": ["FastAPI"],
            "sourcePlatform": "linkedin",
            "jobId": job2_id,
            "stage": "Applied",
        },
    )
    assert merged.status_code == 200
    assert merged.json()["action"] == "updated"
    assert "FastAPI" in merged.json()["candidate"]["skills"]


def test_inbound_email_parsing_and_duplicate_conflict(tmp_path: Path) -> None:
    client, headers, _job1_id, _job2_id = _setup(tmp_path)
    raw_eml = (
        "From: Naukri Alerts <notifications@naukri.com>\n"
        "Subject: New Application for REQ-2026-014 - Senior Full-Stack Engineer (Platform)\n\n"
        "Candidate Name: Kavya Srinivasan\n"
        "Candidate Email: kavya@example.com\n"
        "Phone: +91-98450-11223\n"
        "Skills: Python, Angular, MongoDB\n"
    )
    res = client.post("/api/candidates/import-email", headers=headers, json={"rawEmail": raw_eml})
    assert res.status_code == 201
    assert res.json()["action"] == "created"
    assert res.json()["candidate"]["fullName"] == "Kavya Srinivasan"

    conflict_eml = raw_eml.replace("Kavya Srinivasan", "Kavya S. Different")
    conflict = client.post(
        "/api/candidates/import-email",
        headers=headers,
        json={"rawEmail": conflict_eml},
    )
    assert conflict.status_code == 409
    assert conflict.json()["resolutionRequired"] is True


def test_inbound_email_webhook_tenant_routing_and_secret(tmp_path: Path, monkeypatch) -> None:
    client, headers, job1_id, _job2_id = _setup(tmp_path)
    tenant_id = client.get("/api/auth/me", headers=headers).json()["user"]["tenantId"]
    monkeypatch.setenv("INBOUND_WEBHOOK_SECRET", "top-secret-hook")

    raw_eml = (
        "From: Indeed Apply <alerts@indeed.com>\n"
        "Subject: Application for REQ-2026-014 - Senior Full-Stack Engineer (Platform)\n\n"
        "Candidate Name: Rohan Deshmukh\n"
        "Candidate Email: rohan.deshmukh@example.com\n"
        "Phone: +91-98111-22334\n"
        "Skills: React, Python, MongoDB\n"
    )

    unauth = client.post(
        "/api/webhooks/inbound-email",
        json={"to": f"apply+{tenant_id}@inbound.yourats.com", "rawEmail": raw_eml},
    )
    assert unauth.status_code == 401

    res = client.post(
        "/api/webhooks/inbound-email",
        headers={"X-Webhook-Secret": "top-secret-hook"},
        json={
            "to": f"apply+{tenant_id}@inbound.yourats.com",
            "jobId": job1_id,
            "rawEmail": raw_eml,
        },
    )
    assert res.status_code == 201
    assert res.json()["action"] == "created"
    assert res.json()["candidate"]["tenantId"] == tenant_id
    assert res.json()["candidate"]["fullName"] == "Rohan Deshmukh"
