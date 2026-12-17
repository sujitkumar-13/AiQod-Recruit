from __future__ import annotations

import os
import re
import secrets
import time
import uuid
from dataclasses import dataclass
from typing import Any, Literal, Optional, Tuple
from urllib.parse import urlparse

import jwt
from fastapi import Depends, HTTPException, Request

ExtensionTokenPurpose = Literal["job_posting", "candidate_capture"]

FORBIDDEN_CREDENTIAL_KEY_RE = re.compile(
    r"^(password|passcode|secret|cookies?|credentials?|authToken|sessionCookie)$",
    re.IGNORECASE,
)

_EPHEMERAL_DEV_SECRET = secrets.token_hex(32)


def _get_signing_secret() -> str:
    configured = (os.getenv("EXTENSION_TOKEN_SECRET") or "").strip()
    return configured if len(configured) >= 16 else _EPHEMERAL_DEV_SECRET


@dataclass(frozen=True)
class ExtensionTokenClaims:
    sub: str
    tenant_id: str
    purpose: ExtensionTokenPurpose
    job_id: str
    board_id: str
    run_id: str
    iat: int
    exp: int
    jti: str


def issue_extension_token(
    *,
    user_email: str,
    tenant_id: str,
    job_id: str,
    board_id: str,
    run_id: str,
    ttl_seconds: int = 600,
) -> Tuple[str, str]:
    now_sec = int(time.time())
    exp_sec = now_sec + ttl_seconds
    payload = {
        "sub": user_email,
        "tenantId": tenant_id,
        "purpose": "job_posting",
        "jobId": job_id,
        "boardId": board_id,
        "runId": run_id,
        "iat": now_sec,
        "exp": exp_sec,
        "jti": str(uuid.uuid4()),
    }
    token = jwt.encode(payload, _get_signing_secret(), algorithm="HS256")
    expires_iso = time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime(exp_sec))
    return token, expires_iso


def issue_capture_token(
    *,
    user_email: str,
    tenant_id: str,
    ttl_seconds: int = 900,
) -> Tuple[str, str]:
    now_sec = int(time.time())
    exp_sec = now_sec + ttl_seconds
    payload = {
        "sub": user_email,
        "tenantId": tenant_id,
        "purpose": "candidate_capture",
        "jobId": "*",
        "boardId": "*",
        "runId": "capture",
        "iat": now_sec,
        "exp": exp_sec,
        "jti": str(uuid.uuid4()),
    }
    token = jwt.encode(payload, _get_signing_secret(), algorithm="HS256")
    expires_iso = time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime(exp_sec))
    return token, expires_iso


def verify_extension_token(
    token: str,
) -> Tuple[bool, Optional[ExtensionTokenClaims], Optional[str]]:
    if not token or not isinstance(token, str):
        return False, None, "Missing extension token."

    try:
        decoded = jwt.decode(token, _get_signing_secret(), algorithms=["HS256"])
    except jwt.ExpiredSignatureError:
        return False, None, "Extension token has expired."
    except jwt.InvalidSignatureError:
        return False, None, "Invalid token signature."
    except jwt.DecodeError:
        return False, None, "Malformed extension token."
    except Exception:
        return False, None, "Unable to parse extension token payload."

    purpose: ExtensionTokenPurpose = decoded.get("purpose") or "job_posting"
    if purpose == "candidate_capture":
        if not decoded.get("sub") or not decoded.get("tenantId"):
            return False, None, "Capture token is missing required identity claims."
    else:
        if not decoded.get("jobId") or not decoded.get("boardId") or not decoded.get("runId"):
            return False, None, "Token is missing required scope claims."

    claims = ExtensionTokenClaims(
        sub=str(decoded.get("sub", "")),
        tenant_id=str(decoded.get("tenantId", "")),
        purpose=purpose,
        job_id=str(decoded.get("jobId", "")),
        board_id=str(decoded.get("boardId", "")),
        run_id=str(decoded.get("runId", "")),
        iat=int(decoded.get("iat", 0)),
        exp=int(decoded.get("exp", 0)),
        jti=str(decoded.get("jti", "")),
    )
    return True, claims, None


def contains_forbidden_credential_keys(value: Any, depth: int = 0) -> bool:
    if depth > 5 or value is None:
        return False
    if isinstance(value, list):
        return any(contains_forbidden_credential_keys(item, depth + 1) for item in value)
    if isinstance(value, dict):
        for key, nested in value.items():
            if FORBIDDEN_CREDENTIAL_KEY_RE.match(str(key)):
                return True
            if contains_forbidden_credential_keys(nested, depth + 1):
                return True
    return False


def is_safe_published_url(url: str) -> bool:
    if url.startswith("/mock-board/"):
        return True
    return is_safe_http_url(url)


def is_safe_http_url(url: str) -> bool:
    try:
        parsed = urlparse(url)
        return parsed.scheme in ("http", "https") and bool(parsed.netloc)
    except Exception:
        return False


def require_extension_bearer(request: Request) -> ExtensionTokenClaims:
    auth_header = request.headers.get("authorization")
    if not auth_header or not auth_header.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing Bearer extension session token.")
    token = auth_header[len("Bearer "):].strip()
    valid, claims, error = verify_extension_token(token)
    if not valid or claims is None:
        raise HTTPException(status_code=401, detail=error or "Invalid extension token.")
    if claims.purpose == "candidate_capture":
        raise HTTPException(
            status_code=403,
            detail="Candidate capture tokens cannot access job posting endpoints.",
        )
    return claims


def require_capture_bearer(request: Request) -> ExtensionTokenClaims:
    auth_header = request.headers.get("authorization")
    if not auth_header or not auth_header.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing Bearer candidate capture token.")
    token = auth_header[len("Bearer "):].strip()
    valid, claims, error = verify_extension_token(token)
    if not valid or claims is None:
        raise HTTPException(status_code=401, detail=error or "Invalid capture token.")
    if claims.purpose != "candidate_capture":
        raise HTTPException(status_code=403, detail="Token is not scoped for candidate capture.")
    return claims
