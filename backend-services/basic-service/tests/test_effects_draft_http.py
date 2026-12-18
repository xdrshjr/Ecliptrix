"""真实 FastAPI 草稿列表/读取/软删除 HTTP 契约回归。"""

import httpx
import pytest
from fastapi import FastAPI

from app.database import get_db_session
from app.models.db_models import VideoProject
from app.models.effects_models import EffectError
from app.routers import effects_router
from app.services.effects import catalog


def _app(db_session):
    app = FastAPI()
    app.include_router(effects_router.router, prefix="/api")
    app.add_exception_handler(EffectError, effects_router.effect_error_handler)

    async def get_test_db():
        yield db_session

    app.dependency_overrides[get_db_session] = get_test_db
    return app


async def _project(db_session):
    project = VideoProject(name="草稿 HTTP 契约", project_data={})
    db_session.add(project)
    await db_session.commit()
    return str(project.id)


@pytest.mark.asyncio
async def test_draft_list_get_and_soft_delete_semantics(db_session):
    project_id = await _project(db_session)
    app = _app(db_session)
    path = f"/api/effects/projects/{project_id}/drafts"
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),
                                 base_url="http://test") as client:
        created = await client.post(path, json={"name": "片头",
            "document": catalog.create_document()})
        assert created.status_code == 201
        draft = created.json()["data"]
        draft_id = draft["draft_id"]
        assert draft["version"] == 1
        assert draft["read_only"] is False

        listing = await client.get(path)
        assert listing.status_code == 200
        data = listing.json()["data"]
        assert any(item["draft_id"] == draft_id for item in data["items"])
        item = next(item for item in data["items"] if item["draft_id"] == draft_id)
        assert set(item) == {"draft_id", "name", "version", "created_at",
                             "updated_at", "last_succeeded_job_id"}
        assert item["name"] == "片头" and item["version"] == 1
        assert item["last_succeeded_job_id"] is None

        detail = await client.get(f"{path}/{draft_id}")
        assert detail.status_code == 200
        detail_data = detail.json()["data"]
        assert detail_data["document"]["template_id"] == "title-rise"
        assert detail_data["renderability"]["ready"] is False
        assert detail_data["read_only"] is False
        assert detail_data["deleted_at"] is None
        assert detail_data["version"] == 1

        conflict = await client.request("DELETE", f"{path}/{draft_id}",
            json={"expected_version": 99})
        assert conflict.status_code == 409
        assert conflict.json()["error_code"] == "EFFECT_VERSION_CONFLICT"
        still_there = await client.get(path)
        assert any(row["draft_id"] == draft_id
                   for row in still_there.json()["data"]["items"])

        deleted = await client.request("DELETE", f"{path}/{draft_id}",
            json={"expected_version": 1})
        assert deleted.status_code == 200
        payload = deleted.json()["data"]
        assert payload["read_only"] is True
        assert payload["deleted_at"]
        assert payload["version"] == 1

        after = await client.get(path)
        assert after.status_code == 200
        assert all(row["draft_id"] != draft_id
                   for row in after.json()["data"]["items"])

        deleted_detail = await client.get(f"{path}/{draft_id}")
        assert deleted_detail.status_code == 200
        assert deleted_detail.json()["data"]["read_only"] is True

        again = await client.request("DELETE", f"{path}/{draft_id}",
            json={"expected_version": 1})
        assert again.status_code == 404
        assert again.json()["error_code"] == "EFFECT_NOT_FOUND"


@pytest.mark.asyncio
async def test_draft_delete_body_validation(db_session):
    project_id = await _project(db_session)
    app = _app(db_session)
    path = f"/api/effects/projects/{project_id}/drafts"
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),
                                 base_url="http://test") as client:
        created = await client.post(path, json={"name": "稿",
            "document": catalog.create_document()})
        draft_id = created.json()["data"]["draft_id"]
        for body in ({}, {"expected_version": 1, "extra": True},
                     {"expected_version": "1"}, {"expected_version": 0}):
            response = await client.request("DELETE", f"{path}/{draft_id}",
                                            json=body)
            assert response.status_code == 400
            assert response.json()["error_code"] == "EFFECT_INVALID_ARGUMENT"
        missing = await client.request("DELETE",
            f"{path}/00000000-0000-4000-8000-000000000000",
            json={"expected_version": 1})
        assert missing.status_code == 404
        assert missing.json()["error_code"] == "EFFECT_NOT_FOUND"
