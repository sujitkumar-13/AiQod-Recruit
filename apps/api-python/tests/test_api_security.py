from __future__ import annotations

import base64
from pathlib import Path
from fastapi.testclient import TestClient

from app.core.security import issue_extension_token, verify_extension_token
from app.main import create_app
from app.storage.json_store import LocalJsonStore


def _make_client(tmp_path: Path) -> TestClient:
    store = LocalJsonStore(tmp_path / "store.json")
    app = create_app(store)
    return TestClient(app)


def test_health_and_token_tampering(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json()["service"] == "yourats-api-python"

    token, _ = issue_extension_token(
        user_email="recruiter@aetheris.example.com",
        tenant_id="tenant-1",
        job_id="job-101",
        board_id="naukri-sandbox",
        run_id="run-1",
        ttl_seconds=120,
    )
    ok, claims, err = verify_extension_token(token)
    assert ok is True
    assert err is None
    assert claims is not None
    assert claims.job_id == "job-101"

    tampered = token[:-4] + "ABCD"
    ok2, _, _ = verify_extension_token(tampered)
    assert ok2 is False


def test_rejects_incomplete_job_and_disabled_board(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    # job-103 has empty location and null salaryRange
    res = client.post(
        "/api/auth/extension-token",
        json={"jobId": "job-103", "boardId": "naukri-sandbox"},
    )
    assert res.status_code == 422
    assert len(res.json()["missingRequiredFields"]) > 0

    res2 = client.post(
        "/api/auth/extension-token",
        json={"jobId": "job-101", "boardId": "linkedin"},
    )
    assert res2.status_code == 400


def test_posting_status_telemetry_and_immutability(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    issued = client.post(
        "/api/auth/extension-token",
        json={"jobId": "job-101", "boardId": "naukri-sandbox"},
    )
    assert issued.status_code == 201
    token = issued.json()["token"]
    run_id = issued.json()["run"]["runId"]

    # Duplicate active run blocked with 409
    dup = client.post(
        "/api/auth/extension-token",
        json={"jobId": "job-101", "boardId": "naukri-sandbox"},
    )
    assert dup.status_code == 409

    # Missing bearer blocked
    unauth = client.post(
        "/api/jobs/job-101/board-status",
        json={"runId": run_id, "boardId": "naukri-sandbox", "status": "ready_for_review"},
    )
    assert unauth.status_code == 401

    # Valid bearer updates status to published
    pub = client.post(
        "/api/jobs/job-101/board-status",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "runId": run_id,
            "boardId": "naukri-sandbox",
            "status": "published",
            "publishedUrl": "/mock-board/naukri-sandbox?publishedJobId=NAUKRI-999",
        },
    )
    assert pub.status_code == 200
    assert pub.json()["run"]["status"] == "published"

    # Cannot revert published back to earlier stage
    revert = client.post(
        "/api/jobs/job-101/board-status",
        headers={"Authorization": f"Bearer {token}"},
        json={"runId": run_id, "boardId": "naukri-sandbox", "status": "filling_details"},
    )
    assert revert.status_code == 409

    # Telemetry
    tel = client.post(
        "/api/telemetry/fill-run",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "runId": run_id,
            "boardId": "naukri-sandbox",
            "adapterVersion": "1.2.0",
            "totalFields": 14,
            "filledCount": 13,
            "failedFields": [{"boardFieldId": "benefits", "reason": "optional"}],
            "durationMs": 420,
        },
    )
    assert tel.status_code == 201


def test_board_sessions_credential_policy_and_job_patch(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    bad = client.post(
        "/api/board-sessions/naukri-sandbox",
        json={"isAuthenticated": True, "password": "secret"},
    )
    assert bad.status_code == 400

    malformed = client.patch(
        "/api/jobs/job-101",
        content="{not-valid-json",
        headers={"Content-Type": "application/json"},
    )
    assert malformed.status_code == 400

    patched = client.patch(
        "/api/jobs/job-103",
        json={
            "location": "Pune, Maharashtra",
            "salaryRange": {"min": 2400000, "max": 3600000, "currency": "INR", "period": "Annual"},
        },
    )
    assert patched.status_code == 200
    assert patched.json()["job"]["location"] == "Pune, Maharashtra"
