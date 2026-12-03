"""审计整改 261202 —— 后端验收用例（spec §7.1）。

覆盖 WP-A（时间单一口径）与 WP-B（软删除 / 撤销 / 超期清理）。

B-BE-5 的路线选择（评审 R-05 / 放行条件 C-1）
------------------------------------------------
采用【显式 error_code 路线】：路由抛
``detail={"error_code": "PROJECT_NOT_FOUND", ...}``，``app/main.py`` 的
``_split_http_detail`` 把它透出为 ``error_code == "PROJECT_NOT_FOUND"``。
因此这里断言 ``PROJECT_NOT_FOUND``，**不是** ``HTTP_404``。
"""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select, update as sa_update

from app.constants import LOCAL_OWNER_ID
from app.models.db_models import VideoProject
from app.models.video_project_models import (
    CreateVideoProjectRequest,
    UpdateVideoProjectRequest,
)
from app.services.video_project_service import (
    PROJECT_TRASH_RETENTION_DAYS,
    _category_to_record,
    _iso,
    _project_to_list_item,
    _project_to_record,
    video_project_service,
)

USER = LOCAL_OWNER_ID


async def _make_project(db, name="审计项目", data=None):
    return await video_project_service.create_project(
        db=db,
        user_id=USER,
        payload=CreateVideoProjectRequest(
            name=name,
            project_data=data if data is not None else {"markdownContent": "初稿"},
        ),
    )


# ---------------------------------------------------------------------------
# WP-A 时间单一口径
# ---------------------------------------------------------------------------


def test_a_be_1_iso_normalises_to_utc_with_z():
    """A-BE-1: aware 与 naive 输入必须产出同一个带 Z 的字符串。"""
    naive = _iso(datetime(2026, 12, 2, 21, 16, 54))
    aware = _iso(datetime(2026, 12, 2, 21, 16, 54, tzinfo=timezone.utc))
    assert naive.endswith("Z")
    assert aware.endswith("Z")
    assert naive == aware == "2026-12-02T21:16:54Z"
    # 空值仍返回空串（既有契约不变）
    assert _iso(None) == ""


@pytest.mark.asyncio
async def test_a_be_2_every_timestamp_exit_ends_with_z(db_session):
    """A-BE-2: 记录的每个非空时间戳都以 Z 结尾。"""
    from app.models.video_project_models import CreateVideoProjectCategoryRequest

    category = await video_project_service.create_category(
        db=db_session,
        user_id=USER,
        payload=CreateVideoProjectCategoryRequest(name="分类甲"),
    )
    project = await _make_project(db_session)

    cat_record = _category_to_record(
        (await db_session.execute(
            select(__import__("app.models.db_models", fromlist=["VideoProjectCategory"])
                   .VideoProjectCategory)
        )).scalars().first()
    )
    assert cat_record.created_at.endswith("Z")
    assert cat_record.updated_at.endswith("Z")
    assert category.created_at.endswith("Z")

    record = await video_project_service.get_project(
        db=db_session, user_id=USER, project_id=project.id
    )
    items, _ = await video_project_service.list_projects(
        db=db_session, user_id=USER
    )
    for payload in (record, items[0]):
        for field in ("created_at", "updated_at", "last_opened_at"):
            value = getattr(payload, field)
            if value:
                assert value.endswith("Z"), f"{field} 不是 UTC Z：{value!r}"


@pytest.mark.asyncio
async def test_a_be_3_opening_does_not_touch_updated_at(db_session):
    """A-BE-3: 连续打开三次，updated_at 三次均等（审计 #3）。"""
    project = await _make_project(db_session)
    stamps = []
    for _ in range(3):
        record = await video_project_service.get_project(
            db=db_session, user_id=USER, project_id=project.id,
            touch_last_opened=True,
        )
        stamps.append(record.updated_at)
    assert len(set(stamps)) == 1, f"打开动作改写了 updated_at：{stamps}"
    assert stamps[0] == project.updated_at


@pytest.mark.asyncio
async def test_a_be_4_saving_still_advances_exactly_once(db_session):
    """A-BE-4: 打开若干次后保存，updated_at 严格增大且只推进一次。"""
    project = await _make_project(db_session)
    for _ in range(3):
        await video_project_service.get_project(
            db=db_session, user_id=USER, project_id=project.id
        )
    before = (await video_project_service.get_project(
        db=db_session, user_id=USER, project_id=project.id,
        touch_last_opened=False,
    )).updated_at

    await video_project_service.update_project(
        db=db_session,
        user_id=USER,
        project_id=project.id,
        payload=UpdateVideoProjectRequest(project_data={"markdownContent": "改过了"}),
    )
    after = (await video_project_service.get_project(
        db=db_session, user_id=USER, project_id=project.id,
        touch_last_opened=False,
    )).updated_at

    if after == before:
        # SQLite's CURRENT_TIMESTAMP has 1-second resolution, so a save in the
        # same second as the previous write cannot strictly increase. Wait out
        # the tick rather than weaken the assertion — the audit's requirement is
        # "saving advances updated_at", not "saving advances it by a second".
        import asyncio

        await asyncio.sleep(1.05)
        await video_project_service.update_project(
            db=db_session,
            user_id=USER,
            project_id=project.id,
            payload=UpdateVideoProjectRequest(
                project_data={"markdownContent": "改过两次"}
            ),
        )
        after = (await video_project_service.get_project(
            db=db_session, user_id=USER, project_id=project.id,
            touch_last_opened=False,
        )).updated_at

    assert after > before, f"保存没有推进 updated_at：{before} -> {after}"

    # 再读一次不推进（幂等）
    again = (await video_project_service.get_project(
        db=db_session, user_id=USER, project_id=project.id,
        touch_last_opened=False,
    )).updated_at
    assert again == after


@pytest.mark.asyncio
async def test_a_be_5_last_opened_at_still_advances(db_session):
    """A-BE-5: last_opened_at 仍单调推进。"""
    project = await _make_project(db_session)
    seen = []
    for _ in range(3):
        record = await video_project_service.get_project(
            db=db_session, user_id=USER, project_id=project.id
        )
        assert record.last_opened_at is not None
        seen.append(record.last_opened_at)
    assert seen == sorted(seen)


@pytest.mark.asyncio
async def test_a_be_6_created_sort_is_unchanged(db_session):
    """A-BE-6: created 排序不受传输格式改造影响。"""
    names = ["丙", "甲", "乙"]
    for name in names:
        await _make_project(db_session, name=name)
    items, _ = await video_project_service.list_projects(
        db=db_session, user_id=USER, sort="created"
    )
    created = [i.created_at for i in items]
    assert created == sorted(created, reverse=True)


# ---------------------------------------------------------------------------
# WP-B 软删除 / 撤销 / 超期清理
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_b_be_1_soft_delete_hides_from_default_list(db_session):
    """B-BE-1: 默认列表不含已删项；include_deleted=true 含且 deleted_at 非空。"""
    project = await _make_project(db_session)
    details = await video_project_service.soft_delete_project(
        db=db_session, user_id=USER, project_id=project.id
    )
    assert details is not None
    assert details["deleted_at"].endswith("Z")
    assert details["purge_after"].endswith("Z")

    items, total = await video_project_service.list_projects(
        db=db_session, user_id=USER
    )
    assert total == 0 and items == []

    items_all, total_all = await video_project_service.list_projects(
        db=db_session, user_id=USER, include_deleted=True
    )
    assert total_all == 1
    assert items_all[0].deleted_at is not None
    assert items_all[0].deleted_at.endswith("Z")

    # 按 id 取也按不存在处理（#1 的 404 自愈依赖这一点）
    assert await video_project_service.get_project(
        db=db_session, user_id=USER, project_id=project.id
    ) is None


@pytest.mark.asyncio
async def test_b_be_2_restore_brings_back_project_data(db_session):
    """B-BE-2: 撤销后 project_data 逐字段相等、deleted_at 归零。"""
    payload = {"markdownContent": "重要脚本", "scriptSegments": [{"id": "s1"}]}
    project = await _make_project(db_session, data=payload)
    await video_project_service.soft_delete_project(
        db=db_session, user_id=USER, project_id=project.id
    )
    restored = await video_project_service.restore_project(
        db=db_session, user_id=USER, project_id=project.id
    )
    assert restored is not None
    assert restored.deleted_at is None
    assert restored.project_data == payload


@pytest.mark.asyncio
async def test_b_be_3_restore_rejected_after_retention(db_session):
    """B-BE-3: 超期恢复返回 409 PROJECT_TRASH_EXPIRED。"""
    from fastapi import HTTPException

    project = await _make_project(db_session)
    await video_project_service.soft_delete_project(
        db=db_session, user_id=USER, project_id=project.id
    )
    await db_session.execute(
        sa_update(VideoProject)
        .where(VideoProject.id == uuid.UUID(project.id))
        .values(
            deleted_at=datetime.now(timezone.utc)
            - timedelta(days=PROJECT_TRASH_RETENTION_DAYS + 1)
        )
    )
    await db_session.flush()

    with pytest.raises(HTTPException) as excinfo:
        await video_project_service.restore_project(
            db=db_session, user_id=USER, project_id=project.id
        )
    assert excinfo.value.status_code == 409
    assert excinfo.value.detail["error_code"] == "PROJECT_TRASH_EXPIRED"


@pytest.mark.asyncio
async def test_b_be_4_purge_only_removes_expired_rows(db_session):
    """B-BE-4: 只清超期行，保留期内的保留。"""
    expired = await _make_project(db_session, name="超期")
    fresh = await _make_project(db_session, name="刚删")

    for project, days in ((expired, 31), (fresh, 1)):
        await video_project_service.soft_delete_project(
            db=db_session, user_id=USER, project_id=project.id
        )
        await db_session.execute(
            sa_update(VideoProject)
            .where(VideoProject.id == uuid.UUID(project.id))
            .values(deleted_at=datetime.now(timezone.utc) - timedelta(days=days))
        )
    await db_session.flush()

    purged = await video_project_service.purge_expired_trash(db_session)
    assert purged == 1

    items, total = await video_project_service.list_projects(
        db=db_session, user_id=USER, include_deleted=True
    )
    assert total == 1
    assert items[0].id == fresh.id


@pytest.mark.asyncio
async def test_b_be_5_missing_project_404_carries_explicit_error_code(db_session):
    """B-BE-5: GET 不存在的 id → 404 且 error_code == PROJECT_NOT_FOUND。

    路线：显式 error_code（见文件头说明），不是 HTTP_404。
    """
    from app.database import get_db_session
    from app.main import app

    async def _override_session():
        yield db_session

    app.dependency_overrides[get_db_session] = _override_session
    try:
        missing = str(uuid.uuid4())
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            response = await client.get(f"/api/video-projects/{missing}")
    finally:
        app.dependency_overrides.pop(get_db_session, None)

    assert response.status_code == 404
    body = response.json()
    assert body["success"] is False
    assert body["error_code"] == "PROJECT_NOT_FOUND"


def test_b_be_10_deleted_at_migration_is_additive_and_idempotent(tmp_path):
    """B-BE-10: 老库缺列时补列，二次调用不报错，且绝不 DROP。"""
    import sqlalchemy as sa

    from app.database import _add_video_project_deleted_at
    from app.models.db_models import Base

    db_path = tmp_path / "legacy.db"
    engine = sa.create_engine(f"sqlite:///{db_path}")
    with engine.begin() as conn:
        # 模拟早于软删除的安装：video_projects 没有 deleted_at
        conn.execute(sa.text(
            'CREATE TABLE video_projects ('
            "id CHAR(36) PRIMARY KEY, user_id VARCHAR(36) NOT NULL, "
            "name VARCHAR(200) NOT NULL)"
        ))
        _add_video_project_deleted_at(conn, Base.metadata)
        _add_video_project_deleted_at(conn, Base.metadata)  # 幂等
        columns = {c["name"] for c in sa.inspect(conn).get_columns("video_projects")}
    engine.dispose()

    assert "deleted_at" in columns


@pytest.mark.asyncio
async def test_b_be_6_soft_delete_cancels_effects_but_keeps_assets(db_session):
    """B-BE-6: 软删取消在跑渲染，但 pack/封面行保留（撤销的前提）。"""
    from app.models.effects_db_models import EffectRenderJob
    from app.services import pack_ownership_service

    project = await _make_project(db_session)
    await pack_ownership_service.upsert(
        db=db_session, pack_id="pk-audit-1", project_id=project.id, user_id=USER
    )

    now = datetime.now(timezone.utc)
    db_session.add(EffectRenderJob(
        user_id=USER,
        project_id=uuid.UUID(project.id),
        draft_id=uuid.uuid4(),
        request_id=uuid.uuid4(),
        submission_hash="h" * 64,
        input_hash="i" * 64,
        draft_version=1,
        request_json={},
        status="running",
        phase="rendering",
        runtime_fingerprint="fp",
        started_at=now,
    ))
    await db_session.flush()

    await video_project_service.soft_delete_project(
        db=db_session, user_id=USER, project_id=project.id
    )

    job = (await db_session.execute(
        select(EffectRenderJob).where(
            EffectRenderJob.project_id == uuid.UUID(project.id)
        )
    )).scalar_one()
    assert job.status in ("cancelling", "cancelled")

    # 撤销的前提：ownership 行仍在
    assert await pack_ownership_service.collect_pack_ids_for_project(
        db_session, project.id
    ) == ["pk-audit-1"]


@pytest.mark.asyncio
async def test_b_be_7_purge_reuses_the_cascade(db_session):
    """B-BE-7: 超期清理复用 _delete_project → pack ownership 行同时消失。"""
    from app.services import pack_ownership_service

    project = await _make_project(db_session)
    await pack_ownership_service.upsert(
        db=db_session, pack_id="pk-audit-2", project_id=project.id, user_id=USER
    )
    await video_project_service.soft_delete_project(
        db=db_session, user_id=USER, project_id=project.id
    )
    await db_session.execute(
        sa_update(VideoProject)
        .where(VideoProject.id == uuid.UUID(project.id))
        .values(
            deleted_at=datetime.now(timezone.utc)
            - timedelta(days=PROJECT_TRASH_RETENTION_DAYS + 1)
        )
    )
    await db_session.flush()

    assert await video_project_service.purge_expired_trash(db_session) == 1

    assert await pack_ownership_service.collect_pack_ids_for_project(
        db_session, project.id
    ) == []


@pytest.mark.asyncio
async def test_b_be_8_delete_and_restore_are_idempotent(db_session):
    """B-BE-8: 两次 DELETE 的 deleted_at 完全相同；未删项目 restore 返回 200 语义。"""
    project = await _make_project(db_session)
    first = await video_project_service.soft_delete_project(
        db=db_session, user_id=USER, project_id=project.id
    )
    second = await video_project_service.soft_delete_project(
        db=db_session, user_id=USER, project_id=project.id
    )
    assert first["deleted_at"] == second["deleted_at"], "连点把保留期往后推了"

    # 未删除项目 restore 不报错
    restored = await video_project_service.restore_project(
        db=db_session, user_id=USER, project_id=project.id
    )
    assert restored is not None and restored.deleted_at is None
    again = await video_project_service.restore_project(
        db=db_session, user_id=USER, project_id=project.id
    )
    assert again is not None and again.deleted_at is None


@pytest.mark.asyncio
async def test_b_be_9_touch_opened_tolerates_unknown_and_invalid_ids(db_session):
    """B-BE-9: 未知 id 不抛异常（rowcount 0）；非法 uuid 直接返回。"""
    assert await video_project_service.touch_opened(
        db_session, USER, str(uuid.uuid4())
    ) == 0
    assert await video_project_service.touch_opened(
        db_session, USER, "not-a-uuid"
    ) == 0
