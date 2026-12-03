"""
HTTP routes for the Video Editing project list & cards feature.

Ownership contract — the desktop build has a single local owner, so every
endpoint derives ``user_id = LOCAL_OWNER_ID`` server-side instead of reading
it from the request. Request bodies **MUST NOT** contain ``user_id``
(Pydantic models in ``app.models.video_project_models`` enforce that).
"""

import asyncio
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, status
from fastapi.responses import JSONResponse, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.constants import LOCAL_OWNER_ID
from app.database import get_db_session
from app.logger import get_logger
from app.models import BaseResponse, ErrorResponse
from app.services.project_thumbnail_media import ProjectThumbnailError, settle_tasks
from app.services.project_thumbnail_service import project_thumbnail_service
from app.models.video_project_models import (
    CreateVideoProjectCategoryRequest,
    CreateVideoProjectRequest,
    UpdateVideoProjectCategoryRequest,
    UpdateVideoProjectRequest,
    VideoProjectCategoryListResponse,
    VideoProjectCategoryResponse,
    VideoProjectDeletedData,
    VideoProjectDeletedResponse,
    RestoreVideoProjectResponse,
    VideoProjectListData,
    VideoProjectListResponse,
    VideoProjectResponse,
)
from app.services.video_project_service import video_project_service

router = APIRouter(prefix="/video-projects", tags=["video-projects"])
logger = get_logger(__name__)


async def _watch_thumbnail_disconnect(request: Request, work: asyncio.Task) -> None:
    while not work.done():
        if await request.is_disconnected():
            work.cancel()
            return
        await asyncio.sleep(0.2)


@router.get("/{project_id}/thumbnail")
async def get_project_thumbnail(
    project_id: UUID, request: Request,
    v: Optional[str] = Query(None, max_length=128),
    retry: int = Query(0, ge=0, le=1),
) -> Response:
    work = asyncio.create_task(project_thumbnail_service.get_thumbnail(project_id, LOCAL_OWNER_ID))
    watcher = asyncio.create_task(_watch_thumbnail_disconnect(request, work))
    try:
        data = await work
        return Response(data, media_type="image/jpeg", headers={
            "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
        })
    except ProjectThumbnailError as exc:
        error = ErrorResponse(success=False, message=str(exc), error_code=exc.code,
                              error_details={"project_id": str(project_id)})
        return JSONResponse(error.model_dump(mode="json"), status_code=exc.status,
                            headers={"Cache-Control": "no-store"})
    finally:
        for task in (work, watcher):
            if not task.done():
                task.cancel()
        cleanup = asyncio.create_task(settle_tasks(work, watcher))
        try:
            await asyncio.shield(cleanup)
        except asyncio.CancelledError:
            await settle_tasks(cleanup)
            raise


# ---------------------------------------------------------------------------
# Categories
# ---------------------------------------------------------------------------


@router.get("/categories", response_model=VideoProjectCategoryListResponse)
async def list_video_project_categories(
    db: AsyncSession = Depends(get_db_session),
) -> VideoProjectCategoryListResponse:
    user_id = LOCAL_OWNER_ID
    items = await video_project_service.list_categories(db=db, user_id=user_id)
    return VideoProjectCategoryListResponse(
        success=True,
        message=f"Loaded {len(items)} categories",
        data=items,
    )


@router.post("/categories", response_model=VideoProjectCategoryResponse)
async def create_video_project_category(
    payload: CreateVideoProjectCategoryRequest,
    db: AsyncSession = Depends(get_db_session),
) -> VideoProjectCategoryResponse:
    user_id = LOCAL_OWNER_ID
    record = await video_project_service.create_category(
        db=db, user_id=user_id, payload=payload
    )
    return VideoProjectCategoryResponse(
        success=True,
        message="Category created successfully",
        data=record,
    )


@router.put(
    "/categories/{category_id}",
    response_model=VideoProjectCategoryResponse,
)
async def update_video_project_category(
    category_id: str,
    payload: UpdateVideoProjectCategoryRequest,
    db: AsyncSession = Depends(get_db_session),
) -> VideoProjectCategoryResponse:
    user_id = LOCAL_OWNER_ID
    record = await video_project_service.update_category(
        db=db, user_id=user_id, category_id=category_id, payload=payload
    )
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Category not found",
        )
    return VideoProjectCategoryResponse(
        success=True,
        message="Category updated successfully",
        data=record,
    )


@router.delete(
    "/categories/{category_id}",
    response_model=BaseResponse,
)
async def delete_video_project_category(
    category_id: str,
    db: AsyncSession = Depends(get_db_session),
) -> BaseResponse:
    user_id = LOCAL_OWNER_ID
    deleted = await video_project_service.delete_category(
        db=db, user_id=user_id, category_id=category_id
    )
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Category not found",
        )
    return BaseResponse(
        success=True,
        message="Category deleted successfully",
        data={"deleted": True, "id": category_id},
    )


# ---------------------------------------------------------------------------
# Projects
# ---------------------------------------------------------------------------


@router.get("", response_model=VideoProjectListResponse)
async def list_video_projects(
    category_id: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    sort: str = Query("recent", pattern="^(recent|created|name)$"),
    limit: int = Query(100, ge=1, le=200),
    offset: int = Query(0, ge=0),
    include_deleted: bool = Query(False),
    accept_language: Optional[str] = Header(None, alias="Accept-Language"),
    db: AsyncSession = Depends(get_db_session),
) -> VideoProjectListResponse:
    user_id = LOCAL_OWNER_ID
    items, total = await video_project_service.list_projects(
        db=db,
        user_id=user_id,
        category_id=category_id,
        search=search,
        sort=sort,
        limit=limit,
        offset=offset,
        locale=accept_language,
        include_deleted=include_deleted,
    )
    return VideoProjectListResponse(
        success=True,
        message=f"Loaded {len(items)} projects",
        data=VideoProjectListData(
            items=items,
            total=total,
            limit=limit,
            offset=offset,
        ),
    )


@router.post("", response_model=VideoProjectResponse)
async def create_video_project(
    payload: CreateVideoProjectRequest,
    db: AsyncSession = Depends(get_db_session),
) -> VideoProjectResponse:
    user_id = LOCAL_OWNER_ID
    record = await video_project_service.create_project(
        db=db, user_id=user_id, payload=payload
    )
    return VideoProjectResponse(
        success=True,
        message="Project created successfully",
        data=record,
    )


def _project_not_found() -> HTTPException:
    """带显式 ``error_code`` 的 404（评审 R-05）。

    全局处理把字符串 ``detail`` 归一成 ``HTTP_404``；传 dict 才能让真实原因
    机器可读（仓库既有先例：``frame_pack_router`` / ``media_proxy_router``）。
    前端 #1 的自愈只判 404 状态码，所以两条路对它都没有影响。
    """
    return HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail={"error_code": "PROJECT_NOT_FOUND", "message": "Project not found"},
    )


@router.get("/{project_id}", response_model=VideoProjectResponse)
async def get_video_project(
    project_id: str,
    include_deleted: bool = Query(False),
    db: AsyncSession = Depends(get_db_session),
) -> VideoProjectResponse:
    user_id = LOCAL_OWNER_ID
    record = await video_project_service.get_project(
        db=db,
        user_id=user_id,
        project_id=project_id,
        touch_last_opened=True,
        include_deleted=include_deleted,
    )
    if record is None:
        raise _project_not_found()
    return VideoProjectResponse(
        success=True,
        message="Project loaded successfully",
        data=record,
    )


@router.put("/{project_id}", response_model=VideoProjectResponse)
async def update_video_project(
    project_id: str,
    payload: UpdateVideoProjectRequest,
    db: AsyncSession = Depends(get_db_session),
) -> VideoProjectResponse:
    user_id = LOCAL_OWNER_ID
    record = await video_project_service.update_project(
        db=db, user_id=user_id, project_id=project_id, payload=payload
    )
    if record is None:
        raise _project_not_found()
    return VideoProjectResponse(
        success=True,
        message="Project updated successfully",
        data=record,
    )


@router.delete("/{project_id}", response_model=VideoProjectDeletedResponse)
async def delete_video_project(
    project_id: str,
    db: AsyncSession = Depends(get_db_session),
) -> VideoProjectDeletedResponse:
    """软删除（审计 #13）。幂等：第二次调用返回同一 ``deleted_at``
    （评审 R-11），撤销按钮被连点也不会报错。"""
    user_id = LOCAL_OWNER_ID
    details = await video_project_service.soft_delete_project(
        db=db, user_id=user_id, project_id=project_id
    )
    if details is None:
        raise _project_not_found()
    return VideoProjectDeletedResponse(
        success=True,
        message="Project moved to trash",
        data=VideoProjectDeletedData(
            deleted=True,
            id=details["id"],
            deleted_at=details["deleted_at"],
            purge_after=details["purge_after"],
        ),
    )


@router.post("/{project_id}/restore", response_model=RestoreVideoProjectResponse)
async def restore_video_project(
    project_id: str,
    db: AsyncSession = Depends(get_db_session),
) -> RestoreVideoProjectResponse:
    """撤销软删除（§5.4）。对未删除项目幂等。"""
    user_id = LOCAL_OWNER_ID
    record = await video_project_service.restore_project(
        db=db, user_id=user_id, project_id=project_id
    )
    if record is None:
        raise _project_not_found()
    return RestoreVideoProjectResponse(
        success=True,
        message="Project restored successfully",
        data=record,
    )
