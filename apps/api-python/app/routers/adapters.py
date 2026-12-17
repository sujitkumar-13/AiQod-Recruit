from __future__ import annotations

from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Request

from ..core.payload_mapper import sanitize_text
from ..core.security import (
    UserSessionClaims,
    contains_forbidden_credential_keys,
    require_user_bearer,
)
from ..models.schemas import BoardAdapterConfig, BoardSessionStatus, to_api_dict
from ..storage.base import AtsStore


def create_adapters_router(store: AtsStore) -> APIRouter:
    router = APIRouter(tags=["adapters"])

    @router.get("/api/adapters")
    async def list_adapters():
        adapters = await store.list_adapters()
        return {"adapters": [to_api_dict(a) for a in adapters]}

    @router.get("/api/adapters/{board_id}")
    async def get_adapter(board_id: str):
        adapter = await store.get_adapter(board_id)
        if not adapter:
            raise HTTPException(status_code=404, detail=f'Board adapter "{board_id}" was not found.')
        return {"adapter": to_api_dict(adapter)}

    @router.put("/api/adapters/{board_id}")
    async def update_adapter(
        board_id: str,
        request: Request,
        _user: UserSessionClaims = Depends(require_user_bearer),
    ):
        existing = await store.get_adapter(board_id)
        if not existing:
            raise HTTPException(status_code=404, detail=f'Board adapter "{board_id}" was not found.')

        body = await request.json()
        if not isinstance(body, dict):
            raise HTTPException(status_code=400, detail="Request body must be a JSON object.")

        if contains_forbidden_credential_keys(body):
            raise HTTPException(
                status_code=400,
                detail="Adapter configurations cannot contain credentials or secrets.",
            )

        merged = existing.model_dump(by_alias=True)
        merged.update(body)
        merged["boardId"] = existing.board_id
        try:
            updated = BoardAdapterConfig.model_validate(merged)
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Invalid adapter configuration: {exc}") from exc

        saved = await store.upsert_adapter(updated)
        return {"adapter": to_api_dict(saved)}

    @router.get("/api/board-sessions")
    async def list_sessions(user: UserSessionClaims = Depends(require_user_bearer)):
        sessions = await store.list_board_sessions(tenant_id=user.tenant_id)
        return {"sessions": {k: to_api_dict(v) for k, v in sessions.items()}}

    @router.post("/api/board-sessions/{board_id}")
    async def upsert_session(
        board_id: str,
        request: Request,
        user: UserSessionClaims = Depends(require_user_bearer),
    ):
        adapter = await store.get_adapter(board_id)
        if not adapter or not adapter.enabled:
            raise HTTPException(
                status_code=404,
                detail=f'Enabled board adapter "{board_id}" was not found.',
            )

        body = await request.json()
        if not isinstance(body, dict):
            raise HTTPException(status_code=400, detail="Request body must be a JSON object.")

        if contains_forbidden_credential_keys(body):
            raise HTTPException(
                status_code=400,
                detail="Security policy forbids storing job board passwords, cookies, or credentials.",
            )

        is_auth = bool(body.get("isAuthenticated"))
        raw_label = body.get("accountLabel")
        if is_auth and isinstance(raw_label, str) and raw_label.strip():
            account_label = sanitize_text(raw_label)
        elif is_auth:
            account_label = user.email
        else:
            account_label = None

        verified_at = (
            datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z") if is_auth else None
        )
        mode = "extension" if body.get("mode") == "extension" else "sandbox"

        updated = BoardSessionStatus(
            board_id=adapter.board_id,
            tenant_id=user.tenant_id,
            is_authenticated=is_auth,
            account_label=account_label,
            verified_at=verified_at,
            mode=mode,
        )
        saved = await store.upsert_board_session(updated)
        return {"session": to_api_dict(saved)}

    return router
