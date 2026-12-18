from __future__ import annotations

from pathlib import Path
from typing import Any, Dict, Tuple
from fastapi.testclient import TestClient

from app.core.security import issue_extension_token, verify_extension_token
from app.main import create_app
from app.storage.json_store import LocalJsonStore


def _make_authed_client(
    tmp_path: Path,
    email: str = "ananya@acme.example.com",
    company: str = "Acme Systems",
) -> Tuple[TestClient, Dict[str, str], str]:
    store = LocalJsonStore(tmp_path / "store.json")
    client = TestClient(create_app(store))
    reg = client.post(
        "/api/auth/register",
        json={
            "email": email,
            "password": "Password123!",
            "fullName": "Ananya Deshmukh",
            "companyName": company,
        },
    )
    assert reg.status_code == 201
    token = reg.json()["token"]
    tenant_id = reg.json()["user"]["tenantId"]
    return client, {"Authorization": f"Bearer {token}"}, tenant_id


def _create_sample_job(
    client: TestClient,
    headers: Dict[str, str],
    *,
    location: str = "Bengaluru, Karnataka",
    salary_range: Any = None,
) -> Dict[str, Any]:
    if salary_range == "default":
        salary_range = {"min": 2400000, "max": 3600000, "currency": "INR", "period": "Annual"}
    res = client.post(
        "/api/jobs",
        headers=headers,
        json={
            "title": "Senior Backend Engineer",
            "companyName": "Acme Systems",
            "department": "Engineering",
            "employmentType": "Full-time",
            "workMode": "Hybrid",
            "location": location,
            "salaryRange": salary_range,
            "experienceRange": {"minYears": 5, "maxYears": 8},
            "skills": ["Python", "FastAPI", "MongoDB"],
            "description": "Build and scale distributed backend services for our hiring platform.",
        },
    )
    assert res.status_code == 201
    return res.json()["job"]


def test_auth_register_login_and_tenant_isolation(tmp_path: Path) -> None:
    client, headers_a, _tenant_a = _make_authed_client(tmp_path, "alice@alpha.io", "Alpha Corp")
    job_a = _create_sample_job(client, headers_a, salary_range="default")

    # Login works with valid password and rejects invalid password
    bad_login = client.post(
        "/api/auth/login",
        json={"email": "alice@alpha.io", "password": "wrongpassword"},
    )
    assert bad_login.status_code == 401

    good_login = client.post(
        "/api/auth/login",
        json={"email": "alice@alpha.io", "password": "Password123!"},
    )
    assert good_login.status_code == 200
    assert good_login.json()["user"]["email"] == "alice@alpha.io"

    # Second tenant cannot see or delete Tenant A's job
    reg_b = client.post(
        "/api/auth/register",
        json={
            "email": "bob@beta.io",
            "password": "Password123!",
            "fullName": "Bob",
            "companyName": "Beta Corp",
        },
    )
    headers_b = {"Authorization": f"Bearer {reg_b.json()['token']}"}
    assert client.get("/api/jobs", headers=headers_b).json()["jobs"] == []
    assert client.get(f"/api/jobs/{job_a['id']}", headers=headers_b).status_code == 404
    assert client.delete(f"/api/jobs/{job_a['id']}", headers=headers_b).status_code == 404

    # Tenant A can delete its own job
    assert client.delete(f"/api/jobs/{job_a['id']}", headers=headers_a).status_code == 200
    assert client.get("/api/jobs", headers=headers_a).json()["jobs"] == []


def test_health_and_token_tampering(tmp_path: Path) -> None:
    client, _, _ = _make_authed_client(tmp_path)
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json()["service"] == "yourats-api-python"

    token, _ = issue_extension_token(
        user_email="ananya@acme.example.com",
        tenant_id="tenant-1",
        job_id="job-1",
        board_id="naukri-sandbox",
        run_id="run-1",
        ttl_seconds=120,
    )
    ok, claims, err = verify_extension_token(token)
    assert ok is True
    assert err is None
    assert claims is not None
    assert claims.job_id == "job-1"

    tampered = token[:-4] + "ABCD"
    ok2, _, _ = verify_extension_token(tampered)
    assert ok2 is False


def test_rejects_incomplete_job_and_disabled_board(tmp_path: Path) -> None:
    client, headers, _ = _make_authed_client(tmp_path)
    incomplete_job = _create_sample_job(client, headers, location="", salary_range=None)

    res = client.post(
        "/api/auth/extension-token",
        headers=headers,
        json={"jobId": incomplete_job["id"], "boardId": "naukri"},
    )
    assert res.status_code == 422
    assert len(res.json()["missingRequiredFields"]) > 0

    complete_job = _create_sample_job(client, headers, salary_range="default")
    missing_board = client.post(
        "/api/auth/extension-token",
        headers=headers,
        json={"jobId": complete_job["id"], "boardId": "indeed"},
    )
    assert missing_board.status_code == 404

    disable_res = client.put(
        "/api/adapters/wellfound",
        headers=headers,
        json={"enabled": False},
    )
    assert disable_res.status_code == 200

    res2 = client.post(
        "/api/auth/extension-token",
        headers=headers,
        json={"jobId": complete_job["id"], "boardId": "wellfound"},
    )
    assert res2.status_code == 400


def test_posting_status_telemetry_and_immutability(tmp_path: Path) -> None:
    client, headers, _ = _make_authed_client(tmp_path)
    job = _create_sample_job(client, headers, salary_range="default")

    issued = client.post(
        "/api/auth/extension-token",
        headers=headers,
        json={"jobId": job["id"], "boardId": "naukri"},
    )
    assert issued.status_code == 201
    token = issued.json()["token"]
    run_id = issued.json()["run"]["runId"]

    dup = client.post(
        "/api/auth/extension-token",
        headers=headers,
        json={"jobId": job["id"], "boardId": "naukri"},
    )
    assert dup.status_code == 409

    unauth = client.post(
        f"/api/jobs/{job['id']}/board-status",
        json={"runId": run_id, "boardId": "naukri", "status": "ready_for_review"},
    )
    assert unauth.status_code == 401

    pub = client.post(
        f"/api/jobs/{job['id']}/board-status",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "runId": run_id,
            "boardId": "naukri",
            "status": "published",
            "publishedUrl": "https://recruit.naukri.com/jobs/999",
        },
    )
    assert pub.status_code == 200
    assert pub.json()["run"]["status"] == "published"

    revert = client.post(
        f"/api/jobs/{job['id']}/board-status",
        headers={"Authorization": f"Bearer {token}"},
        json={"runId": run_id, "boardId": "naukri", "status": "filling_details"},
    )
    assert revert.status_code == 409

    tel = client.post(
        "/api/telemetry/fill-run",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "runId": run_id,
            "boardId": "naukri",
            "adapterVersion": "1.2.0",
            "totalFields": 14,
            "filledCount": 13,
            "failedFields": [{"boardFieldId": "benefits", "reason": "optional"}],
            "durationMs": 420,
        },
    )
    assert tel.status_code == 201


def test_board_sessions_credential_policy_and_job_patch(tmp_path: Path) -> None:
    client, headers, _ = _make_authed_client(tmp_path)
    job = _create_sample_job(client, headers, location="", salary_range=None)

    bad = client.post(
        "/api/board-sessions/naukri",
        headers=headers,
        json={"isAuthenticated": True, "password": "secret"},
    )
    assert bad.status_code == 400

    malformed = client.patch(
        f"/api/jobs/{job['id']}",
        headers={**headers, "Content-Type": "application/json"},
        content="{not-valid-json",
    )
    assert malformed.status_code == 400

    patched = client.patch(
        f"/api/jobs/{job['id']}",
        headers=headers,
        json={
            "location": "Pune, Maharashtra",
            "salaryRange": {"min": 2400000, "max": 3600000, "currency": "INR", "period": "Annual"},
            "boardDetails": {"naukriIndustry": "IT Services"},
        },
    )
    assert patched.status_code == 200
    assert patched.json()["job"]["location"] == "Pune, Maharashtra"
    assert patched.json()["job"]["boardDetails"]["naukriIndustry"] == "IT Services"


def test_adapter_update_and_telemetry_alerts(tmp_path: Path) -> None:
    client, headers, _ = _make_authed_client(tmp_path)
    job = _create_sample_job(client, headers, salary_range="default")

    upd = client.put(
        "/api/adapters/naukri",
        headers=headers,
        json={"version": "2.1.0"},
    )
    assert upd.status_code == 200
    assert upd.json()["adapter"]["version"] == "2.1.0"

    fetched = client.get("/api/adapters/naukri")
    assert fetched.status_code == 200
    assert fetched.json()["adapter"]["version"] == "2.1.0"

    issued = client.post(
        "/api/auth/extension-token",
        headers=headers,
        json={"jobId": job["id"], "boardId": "naukri"},
    )
    assert issued.status_code == 201
    token = issued.json()["token"]
    run_id = issued.json()["run"]["runId"]

    tel = client.post(
        "/api/telemetry/fill-run",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "runId": run_id,
            "boardId": "naukri",
            "adapterVersion": "2.1.0",
            "totalFields": 10,
            "filledCount": 7,
            "failedFields": [
                {"boardFieldId": "salary", "reason": "selector_not_found"},
                {"boardFieldId": "workMode", "reason": "selector_not_found"},
                {"boardFieldId": "skills", "reason": "selector_not_found"},
            ],
            "durationMs": 610,
        },
    )
    assert tel.status_code == 201

    alerts_res = client.get("/api/telemetry/alerts", headers=headers)
    assert alerts_res.status_code == 200
    alerts = alerts_res.json()["alerts"]
    naukri_alert = next(a for a in alerts if a["boardId"] == "naukri")
    assert naukri_alert["needsAttention"] is True
    assert naukri_alert["failureRate"] >= 0.2

    adapters_res = client.get("/api/adapters")
    assert adapters_res.status_code == 200
    board_ids = [a["boardId"] for a in adapters_res.json()["adapters"]]
    assert board_ids == ["linkedin", "naukri", "unstop", "internshala", "wellfound"]
    assert all(a["enabled"] is True for a in adapters_res.json()["adapters"])

    wellfound_payload = client.get(f"/api/jobs/{job['id']}/board-payload?board=wellfound", headers=headers)
    assert wellfound_payload.status_code == 200
    assert wellfound_payload.json()["isValidForLaunch"] is True

    linkedin_payload = client.get(f"/api/jobs/{job['id']}/board-payload?board=linkedin", headers=headers)
    assert linkedin_payload.status_code == 200
    assert linkedin_payload.json()["isValidForLaunch"] is True
