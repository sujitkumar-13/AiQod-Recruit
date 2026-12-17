from __future__ import annotations

import hashlib
import hmac
import os
import re
import secrets
import time
import uuid
from dataclasses import dataclass
from typing import Any, Literal, Optional, Tuple
from urllib.parse import urlparse

import jwt
from fastapi import HTTPException, Request

ExtensionTokenPurpose = Literal["job_posting", "candidate_capture"]

FORBIDDEN_CREDENTIAL_KEY_RE = re.compile(
    r"^(password|passcode|secret|cookies?|credentials?|authToken|sessionCookie)$",
    re.IGNORECASE,
)

_EPHEMERAL_DEV_SECRET = secrets.token_hex(32)


def _get_signing_secret() -> str:
    configured = (os.getenv("EXTENSION_TOKEN_SECRET") or "").strip()
    return configured if len(configured) >= 16 else _EPHEMERAL_DEV_SECRET


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt.encode("utf-8"),
        310_000,
    ).hex()
    return f"pbkdf2_sha256$310000${salt}${digest}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        scheme, iter_str, salt, expected_hex = stored_hash.split("$", 3)
        if scheme != "pbkdf2_sha256":
            return False
        actual_hex = hashlib.pbkdf2_hmac(
            "sha256",
            password.encode("utf-8"),
            salt.encode("utf-8"),
            int(iter_str),
        ).hex()
        return hmac.compare_digest(actual_hex, expected_hex)
    except Exception:
        return False


@dataclass(frozen=True)
class UserSessionClaims:
    user_id: str
    email: str
    tenant_id: str
    full_name: str
    company_name: str
    iat: int
    exp: int
    jti: str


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


def issue_user_token(
    *,
    user_id: str,
    email: str,
    tenant_id: str,
    full_name: str,
    company_name: str,
    ttl_seconds: int = 86400,
) -> Tuple[str, str]:
    now_sec = int(time.time())
    exp_sec = now_sec + ttl_seconds
    payload = {
        "sub": user_id,
        "email": email,
        "tenantId": tenant_id,
        "fullName": full_name,
        "companyName": company_name,
        "purpose": "user_session",
        "iat": now_sec,
        "exp": exp_sec,
        "jti": str(uuid.uuid4()),
    }
    token = jwt.encode(payload, _get_signing_secret(), algorithm="HS256")
    expires_iso = time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime(exp_sec))
    return token, expires_iso


def verify_user_token(
    token: str,
) -> Tuple[bool, Optional[UserSessionClaims], Optional[str]]:
    if not token or not isinstance(token, str):
        return False, None, "Missing authorization token."
    try:
        decoded = jwt.decode(token, _get_signing_secret(), algorithms=["HS256"])
    except jwt.ExpiredSignatureError:
        return False, None, "Session expired. Please sign in again."
    except Exception:
        return False, None, "Invalid session token."

    if decoded.get("purpose") != "user_session":
        return False, None, "Invalid token purpose for ATS session."

    user_id = str(decoded.get("sub") or "").strip()
    email = str(decoded.get("email") or "").strip()
    tenant_id = str(decoded.get("tenantId") or "").strip()
    if not user_id or not email or not tenant_id:
        return False, None, "Session token is missing required user claims."

    return (
        True,
        UserSessionClaims(
            user_id=user_id,
            email=email,
            tenant_id=tenant_id,
            full_name=str(decoded.get("fullName") or ""),
            company_name=str(decoded.get("companyName") or ""),
            iat=int(decoded.get("iat", 0)),
            exp=int(decoded.get("exp", 0)),
            jti=str(decoded.get("jti", "")),
        ),
        None,
    )


def require_user_bearer(request: Request) -> UserSessionClaims:
    auth_header = request.headers.get("authorization")
    if not auth_header or not auth_header.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Authentication required.")
    token = auth_header[len("Bearer "):].strip()
    valid, claims, error = verify_user_token(token)
    if not valid or claims is None:
        raise HTTPException(status_code=401, detail=error or "Authentication failed.")
    return claims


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

    purpose = decoded.get("purpose") or "job_posting"
    if purpose not in ("job_posting", "candidate_capture"):
        return False, None, "Invalid extension token purpose."

    if purpose == "candidate_capture":
        if not decoded.get("sub") or not decoded.get("tenantId"):
            return False, None, "Capture token is missing required identity claims."
    else:
        if not decoded.get("jobId") or not decoded.get("boardId") or not decoded.get("runId"):
            return False, None, "Token is missing required scope claims."

    claims = ExtensionTokenClaims(
        sub=str(decoded.get("sub", "")),
        tenant_id=str(decoded.get("tenantId", "")),
        purpose=purpose,  # type: ignore[arg-type]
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
