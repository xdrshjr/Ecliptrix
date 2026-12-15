# -*- coding: utf-8 -*-
"""诊断复现件（修复后已翻转为「期望行为」断言）。

在 backend-services/basic-service 目录下运行：

    python ../../docs/diagnoses/video-project-uncategorized-not-saved/repro_backend.py

修复前输出见同目录 repro-output.txt；修复后输出见 repro-output-after-fix.txt。

证明三件事（修复后）：
1. UpdateVideoProjectRequest 能区分「字段缺省」「category_id=null」「category_id=""」
   三种输入：model_fields_set 分别是 {'name'} / {'category_id','name'} / {'category_id','name'}。
2. 服务层 update_project：显式 null 与空串 "" 都清空分类；字段缺省保持原分类。
3. HTTP 层 PUT /api/video-projects/{id}：JSON body 传 category_id: null 返回 200 且
   category_id 被清空（GET 复核为空）；空串路径同理。
"""
from __future__ import annotations

import asyncio
import json
import sys
import uuid
from pathlib import Path

HERE = Path(__file__).resolve()
SERVICE_ROOT = HERE.parents[3] / "backend-services" / "basic-service"
sys.path.insert(0, str(SERVICE_ROOT))

# conftest.py 的两个测试环境 shim（SQLite 上渲染 PG UUID / JSONB；cv2 占位）。
# 直接以模块方式加载 conftest，避免复制 shim 代码。
sys.path.insert(0, str(SERVICE_ROOT / "tests"))
import conftest  # noqa: E402,F401  (导入即执行两个 shim)

from httpx import ASGITransport, AsyncClient  # noqa: E402
from sqlalchemy.ext.asyncio import (  # noqa: E402
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.constants import LOCAL_OWNER_ID  # noqa: E402
from app.models.db_models import Base  # noqa: E402
from app.models.video_project_models import (  # noqa: E402
    CreateVideoProjectCategoryRequest,
    CreateVideoProjectRequest,
    UpdateVideoProjectRequest,
)
from app.services.video_project_service import video_project_service  # noqa: E402

USER = LOCAL_OWNER_ID


def report_model_fields() -> None:
    absent = UpdateVideoProjectRequest(name="X")
    null = UpdateVideoProjectRequest(name="X", category_id=None)
    empty = UpdateVideoProjectRequest(name="X", category_id="")
    print("[MODEL] absent :", absent.category_id, "fields_set=", sorted(absent.model_fields_set))
    print("[MODEL] null   :", null.category_id, "fields_set=", sorted(null.model_fields_set))
    print("[MODEL] empty  :", repr(empty.category_id), "fields_set=", sorted(empty.model_fields_set))
    # 结论：null 与缺省的 category_id 值都是 None，但 model_fields_set 能区分。
    print("[MODEL] JSON payloads:")
    print("        null  ->", json.dumps({"name": "X", "category_id": None}))
    print("        empty ->", json.dumps({"name": "X", "category_id": ""}))


async def make_session():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:", echo=False)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
    session = factory()
    return engine, session


async def repro_service() -> None:
    engine, db = await make_session()
    try:
        cat = await video_project_service.create_category(
            db=db,
            user_id=USER,
            payload=CreateVideoProjectCategoryRequest(name="分类甲"),
        )
        proj = await video_project_service.create_project(
            db=db,
            user_id=USER,
            payload=CreateVideoProjectRequest(name="项目A", category_id=cat.id),
        )
        print("[SERVICE] created project category_id =", proj.category_id)

        # ① 旧前端形态：显式 category_id: null 必须清空分类（修复前分类不变）
        updated_null = await video_project_service.update_project(
            db=db,
            user_id=USER,
            project_id=proj.id,
            payload=UpdateVideoProjectRequest(
                name="项目A", description="", category_id=None
            ),
        )
        print("[SERVICE] after update(category_id=None) category_id =", updated_null.category_id)
        assert updated_null.category_id is None, "显式 null 应解除分类"

        # ② 重新归类后，空串路径：category_id: "" 也必须清空分类
        reassigned = await video_project_service.update_project(
            db=db,
            user_id=USER,
            project_id=proj.id,
            payload=UpdateVideoProjectRequest(category_id=cat.id),
        )
        assert reassigned.category_id == cat.id
        updated_empty = await video_project_service.update_project(
            db=db,
            user_id=USER,
            project_id=proj.id,
            payload=UpdateVideoProjectRequest(
                name="项目A", description="", category_id=""
            ),
        )
        print("[SERVICE] after update(category_id='') category_id =", updated_empty.category_id)
        assert updated_empty.category_id is None, "空串应解除分类"

        # ③ 缺省不改：不带 category_id 的更新保持原分类
        reassigned2 = await video_project_service.update_project(
            db=db,
            user_id=USER,
            project_id=proj.id,
            payload=UpdateVideoProjectRequest(category_id=cat.id),
        )
        assert reassigned2.category_id == cat.id
        kept = await video_project_service.update_project(
            db=db,
            user_id=USER,
            project_id=proj.id,
            payload=UpdateVideoProjectRequest(name="项目A-改名"),
        )
        print("[SERVICE] after update(category_id omitted) category_id =", kept.category_id)
        assert kept.category_id == cat.id, "字段缺省不得改动分类"
    finally:
        await db.close()
        await engine.dispose()


async def repro_http() -> None:
    from app.database import get_db_session
    from app.main import app

    engine, db = await make_session()

    async def _override_session():
        yield db

    app.dependency_overrides[get_db_session] = _override_session
    try:
        cat = await video_project_service.create_category(
            db=db,
            user_id=USER,
            payload=CreateVideoProjectCategoryRequest(name="分类乙"),
        )
        proj = await video_project_service.create_project(
            db=db,
            user_id=USER,
            payload=CreateVideoProjectRequest(name="项目B", category_id=cat.id),
        )
        await db.commit()

        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            # 与前端旧版 handleRenameProject 完全一致的 body（JSON 序列化后 null）
            body = {"name": "项目B", "description": "", "category_id": None}
            resp = await client.put(f"/api/video-projects/{proj.id}", json=body)
            print("[HTTP] PUT category_id=null -> status =", resp.status_code)
            data = resp.json()["data"]
            print("[HTTP] PUT category_id=null -> response category_id =", data.get("category_id"))
            assert resp.status_code == 200
            assert data.get("category_id") is None, "显式 null 应清空分类"

            # 读取路径重新打开（GET）确认落库结果
            got = await client.get(f"/api/video-projects/{proj.id}")
            print("[HTTP] GET after null update category_id =",
                  got.json()["data"].get("category_id"))
            assert got.json()["data"].get("category_id") is None

            # 重新归类，再走空串路径（后端注释写明的解除约定）
            resp_set = await client.put(
                f"/api/video-projects/{proj.id}",
                json={"category_id": cat.id},
            )
            assert resp_set.status_code == 200
            assert resp_set.json()["data"].get("category_id") == cat.id

            resp2 = await client.put(
                f"/api/video-projects/{proj.id}",
                json={"name": "项目B", "description": "", "category_id": ""},
            )
            data2 = resp2.json()["data"]
            print("[HTTP] PUT category_id=''   -> status =", resp2.status_code,
                  "response category_id =", data2.get("category_id"))
            assert resp2.status_code == 200 and data2.get("category_id") is None

            got2 = await client.get(f"/api/video-projects/{proj.id}")
            print("[HTTP] GET after empty-string update category_id =",
                  got2.json()["data"].get("category_id"))
            assert got2.json()["data"].get("category_id") is None
    finally:
        app.dependency_overrides.pop(get_db_session, None)
        await db.close()
        await engine.dispose()


async def main() -> None:
    print("== 1. Pydantic 模型层 ==")
    report_model_fields()
    print("\n== 2. 服务层 ==")
    await repro_service()
    print("\n== 3. HTTP 层（FastAPI ASGI，内存 SQLite） ==")
    await repro_http()
    print("\nALL REPRO ASSERTIONS PASSED (修复后：缺陷不再出现)")


if __name__ == "__main__":
    asyncio.run(main())
