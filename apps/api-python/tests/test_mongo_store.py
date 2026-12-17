from __future__ import annotations

from pathlib import Path
from typing import Any, Dict, List, Optional
from fastapi.testclient import TestClient

from app.main import create_app
from app.storage.mongo_store import MongoAtsStore


class _FakeCursor:
    def __init__(self, docs: List[Dict[str, Any]]) -> None:
        self._docs = list(docs)

    def sort(self, field: str, direction: int) -> "_FakeCursor":
        self._docs.sort(key=lambda d: str(d.get(field, "")), reverse=(direction < 0))
        return self

    async def to_list(self, length: int = 100) -> List[Dict[str, Any]]:
        return [dict(d) for d in self._docs[:length]]


class _FakeCollection:
    def __init__(self) -> None:
        self.docs: List[Dict[str, Any]] = []
        self.indexes: List[Any] = []

    async def create_index(self, keys: Any, **kwargs: Any) -> None:
        self.indexes.append((keys, kwargs))

    async def count_documents(self, _filter: Dict[str, Any], limit: int = 0) -> int:
        return len(self.docs[:limit]) if limit else len(self.docs)

    async def insert_many(self, items: List[Dict[str, Any]]) -> None:
        self.docs.extend(dict(i) for i in items)

    async def insert_one(self, item: Dict[str, Any]) -> None:
        self.docs.append(dict(item))

    async def find_one(
        self, query: Dict[str, Any], _projection: Optional[Dict[str, int]] = None
    ) -> Optional[Dict[str, Any]]:
        for doc in self.docs:
            if all(doc.get(k) == v for k, v in query.items()):
                return dict(doc)
        return None

    def find(
        self, query: Dict[str, Any], _projection: Optional[Dict[str, int]] = None
    ) -> _FakeCursor:
        matched: List[Dict[str, Any]] = []
        for doc in self.docs:
            ok = True
            for k, v in query.items():
                if k == "applications.jobId":
                    if not any(a.get("jobId") == v for a in doc.get("applications", [])):
                        ok = False
                elif k == "applications.stage":
                    if not any(a.get("stage") == v for a in doc.get("applications", [])):
                        ok = False
                elif k == "$or":
                    continue
                elif doc.get(k) != v:
                    ok = False
            if ok:
                matched.append(doc)
        return _FakeCursor(matched)

    async def replace_one(
        self, query: Dict[str, Any], replacement: Dict[str, Any], upsert: bool = False
    ) -> None:
        for idx, doc in enumerate(self.docs):
            if all(doc.get(k) == v for k, v in query.items()):
                self.docs[idx] = dict(replacement)
                return
        if upsert:
            self.docs.append(dict(replacement))

    async def update_one(
        self, query: Dict[str, Any], update: Dict[str, Any], upsert: bool = False
    ) -> None:
        for idx, doc in enumerate(self.docs):
            if all(doc.get(k) == v for k, v in query.items()):
                if "$set" in update and isinstance(update["$set"], dict):
                    self.docs[idx].update(dict(update["$set"]))
                return
        if upsert:
            new_doc = dict(query)
            if "$setOnInsert" in update and isinstance(update["$setOnInsert"], dict):
                new_doc.update(dict(update["$setOnInsert"]))
            if "$set" in update and isinstance(update["$set"], dict):
                new_doc.update(dict(update["$set"]))
            self.docs.append(new_doc)

    async def delete_one(self, query: Dict[str, Any]) -> Any:
        for idx, doc in enumerate(self.docs):
            if all(doc.get(k) == v for k, v in query.items()):
                self.docs.pop(idx)
                return type("DelRes", (), {"deleted_count": 1})()
        return type("DelRes", (), {"deleted_count": 0})()


class _FakeDatabase:
    def __init__(self) -> None:
        self._cols: Dict[str, _FakeCollection] = {}

    def __getitem__(self, name: str) -> _FakeCollection:
        if name not in self._cols:
            self._cols[name] = _FakeCollection()
        return self._cols[name]


class _FakeMotorClient:
    def __init__(self) -> None:
        self._dbs: Dict[str, _FakeDatabase] = {}

    def __getitem__(self, name: str) -> _FakeDatabase:
        if name not in self._dbs:
            self._dbs[name] = _FakeDatabase()
        return self._dbs[name]

    def close(self) -> None:
        return None


def test_mongo_store_starts_clean_and_runs_auth_job_and_candidate_crud(tmp_path: Path) -> None:
    store = MongoAtsStore(
        mongodb_uri="mongodb://localhost:27017/yourats",
        db_name="yourats_test",
        resume_dir=tmp_path / "resumes",
        client=_FakeMotorClient(),
    )
    with TestClient(create_app(store)) as client:
        health = client.get("/api/health")
        assert health.status_code == 200
        assert health.json()["storage"] == "mongodb"

        reg = client.post(
            "/api/auth/register",
            json={
                "email": "founder@acme.io",
                "password": "Password123!",
                "fullName": "Founder",
                "companyName": "Acme Cloud",
            },
        )
        assert reg.status_code == 201
        headers = {"Authorization": f"Bearer {reg.json()['token']}"}

        # Zero dummy seed jobs
        assert client.get("/api/jobs", headers=headers).json()["jobs"] == []

        job_res = client.post(
            "/api/jobs",
            headers=headers,
            json={
                "title": "Lead Python Engineer",
                "companyName": "Acme Cloud",
                "department": "Platform",
                "location": "Bengaluru",
                "description": "Architect production APIs on FastAPI and MongoDB.",
                "skills": ["Python", "FastAPI", "MongoDB"],
            },
        )
        assert job_res.status_code == 201
        job_id = job_res.json()["job"]["id"]

        cap_tok = client.post("/api/auth/capture-token", headers=headers, json={}).json()["token"]
        captured = client.post(
            "/api/candidates/capture",
            headers={"Authorization": f"Bearer {cap_tok}"},
            json={
                "fullName": "Aarav Sharma",
                "email": "aarav@example.com",
                "skills": ["Python", "MongoDB"],
                "sourcePlatform": "manual",
                "jobId": job_id,
                "stage": "Sourced",
            },
        )
        assert captured.status_code == 201

        listed = client.get("/api/candidates", headers=headers)
        assert listed.status_code == 200
        assert len(listed.json()["candidates"]) == 1
