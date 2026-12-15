"""
Unit tests for video_project_service — direct service layer tests against an
in-memory SQLite database (matches the project test convention in
``conftest.py``).

These tests verify:
  - CRUD happy path for categories and projects
  - User isolation (user A cannot read/update/delete user B's data)
  - List filtering by category, search, sort, pagination
  - Category delete sets ``project.category_id = NULL`` instead of cascading
  - last_opened_at touch on get_project
"""

from __future__ import annotations

import asyncio
import uuid

import pytest
import pytest_asyncio

from app.models.video_project_models import (
    CreateVideoProjectCategoryRequest,
    CreateVideoProjectRequest,
    UpdateVideoProjectCategoryRequest,
    UpdateVideoProjectRequest,
)
from app.services.video_project_service import video_project_service


USER_A = "11111111-1111-1111-1111-111111111111"
USER_B = "22222222-2222-2222-2222-222222222222"


# ---------------------------------------------------------------------------
# Categories
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_create_and_list_category(db_session):
    payload = CreateVideoProjectCategoryRequest(name="Marketing", color="#abcdef")
    cat = await video_project_service.create_category(
        db=db_session, user_id=USER_A, payload=payload
    )
    assert cat.name == "Marketing"
    assert cat.color == "#abcdef"

    items = await video_project_service.list_categories(db=db_session, user_id=USER_A)
    assert len(items) == 1
    assert items[0].id == cat.id


@pytest.mark.asyncio
async def test_categories_user_isolation(db_session):
    await video_project_service.create_category(
        db=db_session,
        user_id=USER_A,
        payload=CreateVideoProjectCategoryRequest(name="A's category"),
    )
    items_b = await video_project_service.list_categories(db=db_session, user_id=USER_B)
    assert items_b == []


@pytest.mark.asyncio
async def test_update_category_404_for_other_user(db_session):
    cat = await video_project_service.create_category(
        db=db_session,
        user_id=USER_A,
        payload=CreateVideoProjectCategoryRequest(name="Owned"),
    )
    result = await video_project_service.update_category(
        db=db_session,
        user_id=USER_B,
        category_id=cat.id,
        payload=UpdateVideoProjectCategoryRequest(name="Hijacked"),
    )
    assert result is None  # router maps None → 404


@pytest.mark.asyncio
async def test_delete_category_unlinks_projects(db_session):
    cat = await video_project_service.create_category(
        db=db_session,
        user_id=USER_A,
        payload=CreateVideoProjectCategoryRequest(name="Temp"),
    )
    proj = await video_project_service.create_project(
        db=db_session,
        user_id=USER_A,
        payload=CreateVideoProjectRequest(name="P1", category_id=cat.id),
    )
    assert proj.category_id == cat.id

    deleted = await video_project_service.delete_category(
        db=db_session, user_id=USER_A, category_id=cat.id
    )
    assert deleted is True

    # Project should still exist but with category_id == None
    refetched = await video_project_service.get_project(
        db=db_session, user_id=USER_A, project_id=proj.id, touch_last_opened=False
    )
    assert refetched is not None
    assert refetched.category_id is None


# ---------------------------------------------------------------------------
# Projects
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_create_get_update_delete_project(db_session):
    created = await video_project_service.create_project(
        db=db_session,
        user_id=USER_A,
        payload=CreateVideoProjectRequest(
            name="My First Project",
            description="An intro project",
            project_data={"markdownContent": "Hello"},
        ),
    )
    assert created.name == "My First Project"
    assert created.project_data["markdownContent"] == "Hello"

    fetched = await video_project_service.get_project(
        db=db_session, user_id=USER_A, project_id=created.id
    )
    assert fetched is not None
    assert fetched.id == created.id
    # last_opened_at should now be populated after the touch
    assert fetched.last_opened_at is not None

    updated = await video_project_service.update_project(
        db=db_session,
        user_id=USER_A,
        project_id=created.id,
        payload=UpdateVideoProjectRequest(
            name="Renamed",
            project_data={"markdownContent": "Updated"},
        ),
    )
    assert updated is not None
    assert updated.name == "Renamed"
    assert updated.project_data["markdownContent"] == "Updated"

    deleted = await video_project_service.delete_project(
        db=db_session, user_id=USER_A, project_id=created.id
    )
    assert deleted is True

    not_found = await video_project_service.get_project(
        db=db_session, user_id=USER_A, project_id=created.id
    )
    assert not_found is None


@pytest.mark.asyncio
async def test_project_user_isolation(db_session):
    """User B must not be able to read, update, or delete user A's project."""
    proj = await video_project_service.create_project(
        db=db_session,
        user_id=USER_A,
        payload=CreateVideoProjectRequest(name="Private"),
    )

    # Read
    fetched = await video_project_service.get_project(
        db=db_session, user_id=USER_B, project_id=proj.id
    )
    assert fetched is None

    # Update
    updated = await video_project_service.update_project(
        db=db_session,
        user_id=USER_B,
        project_id=proj.id,
        payload=UpdateVideoProjectRequest(name="Hijacked"),
    )
    assert updated is None

    # Delete
    deleted = await video_project_service.delete_project(
        db=db_session, user_id=USER_B, project_id=proj.id
    )
    assert deleted is False

    # The original record must remain untouched and visible to user A
    a_view = await video_project_service.get_project(
        db=db_session, user_id=USER_A, project_id=proj.id
    )
    assert a_view is not None
    assert a_view.name == "Private"


@pytest.mark.asyncio
async def test_list_projects_search_and_sort(db_session):
    names = ["Alpha", "Beta", "Gamma marketing", "Delta", "epsilon marketing"]
    for n in names:
        await video_project_service.create_project(
            db=db_session,
            user_id=USER_A,
            payload=CreateVideoProjectRequest(name=n),
        )

    # search (case-insensitive)
    items, total = await video_project_service.list_projects(
        db=db_session, user_id=USER_A, search="MARKETING"
    )
    assert total == 2
    found_names = sorted(i.name for i in items)
    assert found_names == ["Gamma marketing", "epsilon marketing"]

    # sort by name
    items_named, _ = await video_project_service.list_projects(
        db=db_session, user_id=USER_A, sort="name"
    )
    assert [i.name for i in items_named[:3]] == sorted([i.name for i in items_named])[:3]


@pytest.mark.asyncio
async def test_list_projects_pagination(db_session):
    for i in range(5):
        await video_project_service.create_project(
            db=db_session,
            user_id=USER_A,
            payload=CreateVideoProjectRequest(name=f"Project {i}"),
        )

    items, total = await video_project_service.list_projects(
        db=db_session, user_id=USER_A, limit=2, offset=0
    )
    assert total == 5
    assert len(items) == 2

    items_p2, _ = await video_project_service.list_projects(
        db=db_session, user_id=USER_A, limit=2, offset=2
    )
    assert len(items_p2) == 2
    # No overlap
    p1_ids = {i.id for i in items}
    p2_ids = {i.id for i in items_p2}
    assert not (p1_ids & p2_ids)


@pytest.mark.asyncio
async def test_list_projects_filter_by_category(db_session):
    cat = await video_project_service.create_category(
        db=db_session,
        user_id=USER_A,
        payload=CreateVideoProjectCategoryRequest(name="Cat"),
    )
    await video_project_service.create_project(
        db=db_session,
        user_id=USER_A,
        payload=CreateVideoProjectRequest(name="With Cat", category_id=cat.id),
    )
    await video_project_service.create_project(
        db=db_session,
        user_id=USER_A,
        payload=CreateVideoProjectRequest(name="No Cat"),
    )

    items, total = await video_project_service.list_projects(
        db=db_session, user_id=USER_A, category_id=cat.id
    )
    assert total == 1
    assert items[0].name == "With Cat"

    # Special token to filter "uncategorized" projects
    uncat, total_uncat = await video_project_service.list_projects(
        db=db_session, user_id=USER_A, category_id="__uncategorized__"
    )
    assert total_uncat == 1
    assert uncat[0].name == "No Cat"


@pytest.mark.asyncio
async def test_invalid_uuids_return_none(db_session):
    """Bad UUID strings must NOT raise — they map to 'not found'."""
    fetched = await video_project_service.get_project(
        db=db_session, user_id=USER_A, project_id="not-a-uuid"
    )
    assert fetched is None

    deleted = await video_project_service.delete_project(
        db=db_session, user_id=USER_A, project_id="also-not-a-uuid"
    )
    assert deleted is False


@pytest.mark.asyncio
async def test_delete_project_cascades_storyboard_pack_ownership(db_session, monkeypatch):
    """Deleting a project drops all its storyboard_packs ownership rows
    inside the same transaction; on-disk cleanup runs after commit (best-effort)."""
    from app.services import pack_ownership_service, storyboard_service

    proj = await video_project_service.create_project(
        db=db_session,
        user_id=USER_A,
        payload=CreateVideoProjectRequest(name="With packs"),
    )
    other = await video_project_service.create_project(
        db=db_session,
        user_id=USER_A,
        payload=CreateVideoProjectRequest(name="Untouched"),
    )

    # Two packs in the project being deleted, one in another project.
    await pack_ownership_service.upsert(
        db=db_session, pack_id="pk-cascade-1", project_id=proj.id, user_id=USER_A
    )
    await pack_ownership_service.upsert(
        db=db_session, pack_id="pk-cascade-2", project_id=proj.id, user_id=USER_A
    )
    await pack_ownership_service.upsert(
        db=db_session,
        pack_id="pk-untouched",
        project_id=other.id,
        user_id=USER_A,
    )

    # Stub out the post-commit storage cleanup — no on-disk pack here.
    cleanup_calls: list[list[str]] = []

    async def _fake_cleanup(pack_ids):
        cleanup_calls.append(list(pack_ids))

    monkeypatch.setattr(
        storyboard_service, "cleanup_pack_storage", _fake_cleanup
    )

    deleted = await video_project_service.delete_project(
        db=db_session, user_id=USER_A, project_id=proj.id
    )
    assert deleted is True

    # audit-261202-remediation §3.2 B-2: DELETE is now a SOFT delete. The
    # cascade is deliberately NOT run — the undo action must be able to bring
    # the project back with its scripts, so pack ownership rows, cover rows and
    # on-disk material all survive the trash window (review R-02).
    remaining_proj = await pack_ownership_service.collect_pack_ids_for_project(
        db_session, proj.id
    )
    assert sorted(remaining_proj) == ["pk-cascade-1", "pk-cascade-2"]
    remaining_other = await pack_ownership_service.collect_pack_ids_for_project(
        db_session, other.id
    )
    assert remaining_other == ["pk-untouched"]
    assert cleanup_calls == []

    # The cascade still happens — at the END of the retention window, and
    # through the SAME hard-delete path (purge_expired_trash → _delete_project).
    from datetime import datetime, timedelta, timezone
    from sqlalchemy import update as sa_update
    from app.models.db_models import VideoProject

    await db_session.execute(
        sa_update(VideoProject)
        .where(VideoProject.id == uuid.UUID(proj.id))
        .values(deleted_at=datetime.now(timezone.utc) - timedelta(days=31))
    )
    await db_session.flush()

    purged = await video_project_service.purge_expired_trash(db_session)
    assert purged == 1

    # Ownership rows for the purged project are gone, others survive.
    assert await pack_ownership_service.collect_pack_ids_for_project(
        db_session, proj.id
    ) == []
    assert await pack_ownership_service.collect_pack_ids_for_project(
        db_session, other.id
    ) == ["pk-untouched"]

    # cleanup_pack_storage was called once with the snapshot of pack ids.
    assert len(cleanup_calls) == 1
    assert sorted(cleanup_calls[0]) == ["pk-cascade-1", "pk-cascade-2"]


@pytest.mark.asyncio
async def test_assert_project_writable_raises_404_for_other_user(db_session):
    from fastapi import HTTPException

    proj = await video_project_service.create_project(
        db=db_session,
        user_id=USER_A,
        payload=CreateVideoProjectRequest(name="Only A"),
    )
    # User A: ok.
    row = await video_project_service.assert_project_writable(
        db=db_session, user_id=USER_A, project_id=proj.id
    )
    assert str(row.id) == proj.id
    # User B: 404.
    with pytest.raises(HTTPException) as excinfo:
        await video_project_service.assert_project_writable(
            db=db_session, user_id=USER_B, project_id=proj.id
        )
    assert excinfo.value.status_code == 404
    assert excinfo.value.detail == "PROJECT_NOT_FOUND"


@pytest.mark.asyncio
async def test_assert_project_writable_404_for_invalid_id(db_session):
    from fastapi import HTTPException

    with pytest.raises(HTTPException) as excinfo:
        await video_project_service.assert_project_writable(
            db=db_session, user_id=USER_A, project_id="not-a-uuid"
        )
    assert excinfo.value.status_code == 404


@pytest.mark.asyncio
async def test_create_request_rejects_user_id_field():
    """Per the auth contract, the Pydantic create model has no user_id field.

    Passing an extra ``user_id`` to the constructor should be silently dropped
    by Pydantic v2 (which is the default for unknown fields). What matters is
    that the model's ``user_id`` attribute does not exist — the router never
    sees a client-supplied user_id.
    """
    payload = CreateVideoProjectRequest(name="X")
    assert not hasattr(payload, "user_id")


# ---------------------------------------------------------------------------
# Regression: editing a project back to 「未分类」(uncategorized)
#
# 缺陷：前端编辑弹窗选「未分类」时发 JSON ``"category_id": null``；服务层原来用
# ``if payload.category_id is not None:`` 判「是否提供」，显式 null 被当作
# 「未提供」跳过 → 200 但分类不变。
# 契约（修复后）：显式 null 或空字符串 "" = 解除分类；字段缺省 = 保持原分类。
# ---------------------------------------------------------------------------


async def _make_categorized_project(db_session):
    cat = await video_project_service.create_category(
        db=db_session,
        user_id=USER_A,
        payload=CreateVideoProjectCategoryRequest(name="分类甲"),
    )
    proj = await video_project_service.create_project(
        db=db_session,
        user_id=USER_A,
        payload=CreateVideoProjectRequest(name="项目A", category_id=cat.id),
    )
    assert proj.category_id == cat.id
    return cat, proj


@pytest.mark.asyncio
async def test_update_category_explicit_null_unassigns_category(db_session):
    """null 路径：显式传 category_id=None 必须清空分类。"""
    cat, proj = await _make_categorized_project(db_session)

    updated = await video_project_service.update_project(
        db=db_session,
        user_id=USER_A,
        project_id=proj.id,
        payload=UpdateVideoProjectRequest(
            name="项目A", description="", category_id=None
        ),
    )
    assert updated is not None
    assert updated.category_id is None

    # 重新读取（模拟重新打开编辑框 / 刷新列表）
    refetched = await video_project_service.get_project(
        db=db_session, user_id=USER_A, project_id=proj.id, touch_last_opened=False
    )
    assert refetched is not None
    assert refetched.category_id is None


@pytest.mark.asyncio
async def test_update_category_empty_string_unassigns_category(db_session):
    """空串路径：category_id="" 也必须清空分类。"""
    cat, proj = await _make_categorized_project(db_session)

    updated = await video_project_service.update_project(
        db=db_session,
        user_id=USER_A,
        project_id=proj.id,
        payload=UpdateVideoProjectRequest(
            name="项目A", description="", category_id=""
        ),
    )
    assert updated is not None
    assert updated.category_id is None


@pytest.mark.asyncio
async def test_update_project_without_category_keeps_existing_category(db_session):
    """缺省不改：不带 category_id 的更新（改名/自动保存）不能清掉分类。"""
    cat, proj = await _make_categorized_project(db_session)

    updated = await video_project_service.update_project(
        db=db_session,
        user_id=USER_A,
        project_id=proj.id,
        payload=UpdateVideoProjectRequest(name="新名"),
    )
    assert updated is not None
    assert updated.name == "新名"
    assert updated.category_id == cat.id


@pytest.mark.asyncio
async def test_http_put_category_null_and_empty_string_clear_category(db_session):
    """HTTP 层：PUT /api/video-projects/{id} 传 null / "" 后 GET 均为未分类。"""
    from httpx import ASGITransport, AsyncClient

    from app.database import get_db_session
    from app.main import app

    async def _override_session():
        yield db_session

    # 路由使用 LOCAL_OWNER_ID（app.constants），所以 HTTP 层的数据要用它创建。
    from app.constants import LOCAL_OWNER_ID

    app.dependency_overrides[get_db_session] = _override_session
    try:
        cat = await video_project_service.create_category(
            db=db_session,
            user_id=LOCAL_OWNER_ID,
            payload=CreateVideoProjectCategoryRequest(name="分类乙"),
        )
        proj = await video_project_service.create_project(
            db=db_session,
            user_id=LOCAL_OWNER_ID,
            payload=CreateVideoProjectRequest(name="项目B", category_id=cat.id),
        )
        assert proj.category_id == cat.id
        await db_session.commit()

        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            # JSON null（旧前端发出的形态）
            resp = await client.put(
                f"/api/video-projects/{proj.id}",
                json={"name": "项目B", "description": "", "category_id": None},
            )
            assert resp.status_code == 200
            assert resp.json()["data"].get("category_id") is None
            got = await client.get(f"/api/video-projects/{proj.id}")
            assert got.json()["data"].get("category_id") is None

            # 重新归类后，再验证空串路径
            resp_set = await client.put(
                f"/api/video-projects/{proj.id}",
                json={"category_id": cat.id},
            )
            assert resp_set.status_code == 200
            assert resp_set.json()["data"].get("category_id") == cat.id

            resp_empty = await client.put(
                f"/api/video-projects/{proj.id}",
                json={"name": "项目B", "description": "", "category_id": ""},
            )
            assert resp_empty.status_code == 200
            assert resp_empty.json()["data"].get("category_id") is None
    finally:
        app.dependency_overrides.pop(get_db_session, None)
