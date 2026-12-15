"""
Service layer for the Video Editing project list & cards feature.

All public methods take an explicit ``user_id`` argument that the router has
already resolved to the ``LOCAL_OWNER_ID`` constant. The service NEVER accepts
``user_id`` from a request body. A row owned by some other id reads back as
``None`` (the router maps that to a 404).
"""

from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import collate, or_, select, func, text
from sqlalchemy import update as sa_update
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncSession

from app.logger import get_logger
from app.models.db_models import VideoProject, VideoProjectCategory
from app.models.video_project_models import (
    CreateVideoProjectCategoryRequest,
    CreateVideoProjectRequest,
    UpdateVideoProjectCategoryRequest,
    UpdateVideoProjectRequest,
    VideoProjectCategoryRecord,
    VideoProjectListItem,
    VideoProjectRecord,
)

logger = get_logger(__name__)


SortKey = str  # 'recent' | 'created' | 'name'

#: 软删除项目的可恢复期（审计 #13）。超期由 purge_expired_trash 物理清除。
PROJECT_TRASH_RETENTION_DAYS = 30


# ---------------------------------------------------------------------------
# Locale-aware collation for sort=name (iter10 Bug #5).
#
# PostgreSQL's default collation depends on the cluster locale (often
# zh_CN.UTF-8 on Chinese Linux installs), which gives the wrong intuitive
# order for English locales. We map the user's Accept-Language to a
# whitelisted PG collation, falling back to "C" (binary order) when the
# requested collation isn't available on this DB.
# ---------------------------------------------------------------------------

_LOCALE_COLLATIONS: Dict[str, str] = {
    "en": "en_US.utf8",
    "zh": "zh_CN.utf8",
}
_FALLBACK_COLLATION = "C"

# Cache populated on the first call that needs a locale-aware sort. The cache
# lives for the lifetime of the process; PG-level collation changes require a
# backend restart to take effect, which is acceptable.
_available_collations: Optional[set] = None


async def _ensure_collation_cache(db: AsyncSession) -> set:
    global _available_collations
    if _available_collations is not None:
        return _available_collations
    try:
        result = await db.execute(text("SELECT collname FROM pg_collation"))
        names = {row[0] for row in result.fetchall()}
    except DBAPIError as err:
        logger.warning(
            "Failed to enumerate pg_collation, falling back to %s only: %s",
            _FALLBACK_COLLATION,
            err,
        )
        names = {_FALLBACK_COLLATION}
    except Exception as err:  # SQLite or any other non-PG backend
        logger.info(
            "pg_collation enumeration unavailable on this backend, falling back to %s: %s",
            _FALLBACK_COLLATION,
            err,
        )
        names = {_FALLBACK_COLLATION}
    _available_collations = names | {_FALLBACK_COLLATION}
    return _available_collations


def _resolve_locale_to_prefix(locale: Optional[str]) -> Optional[str]:
    """Pick the first language tag from an Accept-Language header value and
    reduce it to its primary subtag. Examples:

      'en'                       -> 'en'
      'en-US'                    -> 'en'
      'zh-CN,zh;q=0.9'           -> 'zh'
      None / ''                  -> None
    """
    if not locale:
        return None
    prefix = (
        locale.split(",")[0]
        .split(";")[0]
        .split("-")[0]
        .split("_")[0]
        .strip()
        .lower()
    )
    return prefix or None


async def _resolve_collation(db: AsyncSession, locale: Optional[str]) -> str:
    prefix = _resolve_locale_to_prefix(locale)
    desired = _LOCALE_COLLATIONS.get(prefix or "", _FALLBACK_COLLATION)
    available = await _ensure_collation_cache(db)
    return desired if desired in available else _FALLBACK_COLLATION


def _reset_collation_cache_for_tests() -> None:
    """Test-only: clear the per-process cache between cases."""
    global _available_collations
    _available_collations = None


def _iso(value: Optional[datetime]) -> str:
    """Serialise a datetime as ISO-8601 UTC with an explicit ``Z``.

    Returns empty string when missing — NEVER substitutes ``datetime.now()``,
    which would falsely report the current request time as a creation/update
    timestamp on a row whose server-default hadn't materialised yet.

    SQLite round-trips ``DateTime(timezone=True)`` back as NAIVE UTC, so a bare
    ``isoformat()`` emitted "2026-12-03T02:16:54" with no offset, and every
    browser then parsed it as LOCAL time (audit #2: "上次打开：5小时后").
    Normalising once, here, covers every timestamp exit of this service.
    """
    if value is None:
        return ""
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def _as_uuid(value: Optional[str]) -> Optional[UUID]:
    if value is None or value == "":
        return None
    try:
        return UUID(value)
    except (ValueError, TypeError):
        return None


def _category_to_record(row: VideoProjectCategory) -> VideoProjectCategoryRecord:
    return VideoProjectCategoryRecord(
        id=str(row.id),
        name=row.name,
        color=row.color,
        sort_order=row.sort_order or 0,
        created_at=_iso(row.created_at),
        updated_at=_iso(row.updated_at),
    )


def _project_to_record(row: VideoProject) -> VideoProjectRecord:
    return VideoProjectRecord(
        id=str(row.id),
        name=row.name,
        description=row.description,
        category_id=str(row.category_id) if row.category_id else None,
        cover_url=row.cover_url,
        project_data=row.project_data,
        created_at=_iso(row.created_at),
        updated_at=_iso(row.updated_at),
        last_opened_at=_iso(row.last_opened_at) or None,
        deleted_at=_iso(row.deleted_at) or None,
    )


def _project_to_list_item(row: VideoProject) -> VideoProjectListItem:
    return VideoProjectListItem(
        id=str(row.id),
        name=row.name,
        description=row.description,
        category_id=str(row.category_id) if row.category_id else None,
        cover_url=row.cover_url,
        created_at=_iso(row.created_at),
        updated_at=_iso(row.updated_at),
        last_opened_at=_iso(row.last_opened_at) or None,
        deleted_at=_iso(row.deleted_at) or None,
    )


class VideoProjectService:
    """All business logic for video projects + their categories."""

    # ------------------------------------------------------------------
    # Categories
    # ------------------------------------------------------------------

    async def list_categories(
        self,
        db: AsyncSession,
        user_id: str,
    ) -> List[VideoProjectCategoryRecord]:
        stmt = (
            select(VideoProjectCategory)
            .where(VideoProjectCategory.user_id == user_id)
            .order_by(
                VideoProjectCategory.sort_order.asc(),
                VideoProjectCategory.created_at.asc(),
            )
        )
        rows = (await db.execute(stmt)).scalars().all()
        return [_category_to_record(row) for row in rows]

    async def create_category(
        self,
        db: AsyncSession,
        user_id: str,
        payload: CreateVideoProjectCategoryRequest,
    ) -> VideoProjectCategoryRecord:
        category = VideoProjectCategory(
            user_id=user_id,
            name=payload.name.strip(),
            color=payload.color,
            sort_order=payload.sort_order or 0,
        )
        db.add(category)
        await db.flush()
        await db.refresh(category)
        logger.info(
            "Created video project category",
            {"user_id": user_id, "category_id": str(category.id)},
        )
        return _category_to_record(category)

    async def update_category(
        self,
        db: AsyncSession,
        user_id: str,
        category_id: str,
        payload: UpdateVideoProjectCategoryRequest,
    ) -> Optional[VideoProjectCategoryRecord]:
        cat_uuid = _as_uuid(category_id)
        if cat_uuid is None:
            return None
        stmt = (
            select(VideoProjectCategory)
            .where(
                VideoProjectCategory.id == cat_uuid,
                VideoProjectCategory.user_id == user_id,
            )
        )
        row = (await db.execute(stmt)).scalar_one_or_none()
        if row is None:
            return None
        if payload.name is not None:
            row.name = payload.name.strip()
        if payload.color is not None:
            row.color = payload.color
        if payload.sort_order is not None:
            row.sort_order = payload.sort_order
        await db.flush()
        await db.refresh(row)
        return _category_to_record(row)

    async def delete_category(
        self,
        db: AsyncSession,
        user_id: str,
        category_id: str,
    ) -> bool:
        """Delete a category. Projects in this category have category_id set
        to NULL (they are not deleted alongside the category)."""
        cat_uuid = _as_uuid(category_id)
        if cat_uuid is None:
            return False
        stmt = (
            select(VideoProjectCategory)
            .where(
                VideoProjectCategory.id == cat_uuid,
                VideoProjectCategory.user_id == user_id,
            )
        )
        row = (await db.execute(stmt)).scalar_one_or_none()
        if row is None:
            return False

        # Unlink any project still pointing at this category (set to NULL)
        proj_stmt = (
            select(VideoProject)
            .where(
                VideoProject.user_id == user_id,
                VideoProject.category_id == cat_uuid,
            )
        )
        projects = (await db.execute(proj_stmt)).scalars().all()
        for project in projects:
            project.category_id = None

        await db.delete(row)
        await db.flush()
        return True

    # ------------------------------------------------------------------
    # Projects
    # ------------------------------------------------------------------

    async def list_projects(
        self,
        db: AsyncSession,
        user_id: str,
        category_id: Optional[str] = None,
        search: Optional[str] = None,
        sort: SortKey = "recent",
        limit: int = 100,
        offset: int = 0,
        locale: Optional[str] = None,
        include_deleted: bool = False,
    ) -> Tuple[List[VideoProjectListItem], int]:
        """Returns (items, total). ``project_data`` is intentionally excluded
        from the projection — list endpoints must stay light.
        """
        # Clamp pagination defensively
        limit = max(1, min(int(limit or 100), 200))
        offset = max(0, int(offset or 0))

        filters = [VideoProject.user_id == user_id]
        # 回收站默认不可见（审计 #13）。本服务的所有读路径都收敛到这一个
        # filters 列表，所以这一处过滤就是"已删项目不会露出来"的唯一保证
        # （风险 R-1）。
        if not include_deleted:
            filters.append(VideoProject.deleted_at.is_(None))

        if category_id is not None and category_id != "":
            cat_uuid = _as_uuid(category_id)
            if cat_uuid is not None:
                filters.append(VideoProject.category_id == cat_uuid)
            else:
                # Special token "__uncategorized__" matches NULL category
                if category_id == "__uncategorized__":
                    filters.append(VideoProject.category_id.is_(None))
                else:
                    # Unknown token → return empty but don't error
                    return [], 0

        if search:
            term = f"%{search.strip().lower()}%"
            filters.append(
                or_(
                    func.lower(VideoProject.name).like(term),
                    func.lower(func.coalesce(VideoProject.description, "")).like(term),
                )
            )

        # Total count for pagination
        count_stmt = select(func.count(VideoProject.id)).where(*filters)
        total = int((await db.execute(count_stmt)).scalar_one() or 0)

        # Sort selection. id.asc() is appended as a stable tiebreaker so that
        # rows with equal primary keys produce a deterministic page boundary
        # across calls (otherwise PG is free to swap them between pages).
        if sort == "name":
            collation = await _resolve_collation(db, locale)
            if collation == _FALLBACK_COLLATION:
                # 'C' collation is the PG default for SQL identifiers — use
                # raw column order to avoid a no-op COLLATE that some PG
                # versions reject for utf8 string columns.
                order = (VideoProject.name.asc(), VideoProject.id.asc())
            else:
                order = (
                    collate(VideoProject.name, collation).asc(),
                    VideoProject.id.asc(),
                )
        elif sort == "created":
            order = (VideoProject.created_at.desc(), VideoProject.id.asc())
        else:  # 'recent' (default)
            # last_opened_at first, then updated_at as fallback for never-opened rows
            order = (
                VideoProject.last_opened_at.desc().nullslast()
                if hasattr(VideoProject.last_opened_at.desc(), "nullslast")
                else VideoProject.last_opened_at.desc(),
                VideoProject.updated_at.desc(),
                VideoProject.id.asc(),
            )

        stmt = (
            select(VideoProject)
            .where(*filters)
            .order_by(*order)
            .limit(limit)
            .offset(offset)
        )
        rows = (await db.execute(stmt)).scalars().all()
        items = [_project_to_list_item(row) for row in rows]
        return items, total

    async def create_project(
        self,
        db: AsyncSession,
        user_id: str,
        payload: CreateVideoProjectRequest,
    ) -> VideoProjectRecord:
        project = VideoProject(
            user_id=user_id,
            name=payload.name.strip(),
            description=payload.description,
            category_id=_as_uuid(payload.category_id),
            cover_url=payload.cover_url,
            project_data=payload.project_data or {},
        )
        db.add(project)
        await db.flush()
        await db.refresh(project)
        logger.info(
            "Created video project",
            {"user_id": user_id, "project_id": str(project.id)},
        )
        return _project_to_record(project)

    async def get_project(
        self,
        db: AsyncSession,
        user_id: str,
        project_id: str,
        touch_last_opened: bool = True,
        include_deleted: bool = False,
    ) -> Optional[VideoProjectRecord]:
        proj_uuid = _as_uuid(project_id)
        if proj_uuid is None:
            return None
        conditions = [
            VideoProject.id == proj_uuid,
            VideoProject.user_id == user_id,
        ]
        if not include_deleted:
            # 已删项目按"不存在"返回，于是 #1 的 404 自愈对它同样生效
            # （评审 R-06）。
            conditions.append(VideoProject.deleted_at.is_(None))
        stmt = select(VideoProject).where(*conditions)
        row = (await db.execute(stmt)).scalar_one_or_none()
        if row is None:
            return None
        if touch_last_opened:
            # Delegates to touch_opened(), which pins ``updated_at`` back to its
            # stored value. Assigning ``row.last_opened_at`` directly used to
            # fire the column's ``onupdate=func.now()`` and rewrite "last
            # modified" on every read-only visit (audit #3).
            await self.touch_opened(db, user_id, project_id)
            await db.refresh(row)
        return _project_to_record(row)

    async def touch_opened(
        self,
        db: AsyncSession,
        user_id: str,
        project_id: str,
        include_deleted: bool = False,
    ) -> int:
        """Record "the user opened this project" WITHOUT touching updated_at.

        ``updated_at`` carries ``onupdate=func.now()``, so a plain ORM attribute
        write fires it and every read-only visit rewrites "last modified"
        (audit #3: 02:14:44 → 02:15:10 → 02:15:21 → 02:16:54 with zero edits).
        Passing the COLUMN itself back — ``updated_at=VideoProject.updated_at``
        — generates ``SET updated_at = video_projects.updated_at``, which leaves
        the stored value byte-identical while suppressing ``onupdate`` (it only
        applies when the caller omits the column).

        Returns the number of rows updated (0 for an unknown id / other owner).
        """
        proj_uuid = _as_uuid(project_id)
        if proj_uuid is None:
            return 0

        conditions = [
            VideoProject.id == proj_uuid,
            VideoProject.user_id == user_id,
        ]
        if not include_deleted:
            conditions.append(VideoProject.deleted_at.is_(None))

        result = await db.execute(
            sa_update(VideoProject)
            .where(*conditions)
            .values(
                last_opened_at=datetime.now(timezone.utc),
                updated_at=VideoProject.updated_at,
            )
        )
        # Zero rows = unknown id / other owner: get_project has already returned
        # None for that case, so there is nothing left to do here.
        await db.flush()
        return int(result.rowcount or 0)

    async def update_project(self, db, user_id, project_id, payload):
        from app.services.video_cover_asset_service import project_locks
        if _as_uuid(project_id) is None:
            return None
        async with project_locks(project_id):
            result = await self._update_project(db, user_id, project_id, payload)
            await db.commit()
            return result

    async def _update_project(
        self,
        db: AsyncSession,
        user_id: str,
        project_id: str,
        payload: UpdateVideoProjectRequest,
    ) -> Optional[VideoProjectRecord]:
        proj_uuid = _as_uuid(project_id)
        if proj_uuid is None:
            return None
        stmt = (
            select(VideoProject)
            .where(
                VideoProject.id == proj_uuid,
                VideoProject.user_id == user_id,
                # A trashed project is "not there" for every read path, so an
                # in-flight autosave must not keep writing into it (risk R-1).
                VideoProject.deleted_at.is_(None),
            )
        )
        row = (await db.execute(stmt.execution_options(
            populate_existing=True))).scalar_one_or_none()
        if row is None:
            return None

        if payload.name is not None:
            row.name = payload.name.strip()
        if payload.description is not None:
            row.description = payload.description
        if "category_id" in payload.model_fields_set:
            # Explicit null or empty string = unassign category; omitted = keep
            row.category_id = _as_uuid(payload.category_id) if payload.category_id else None
        previous_v2 = (row.project_data or {}).get("coverSchemaVersion") == 2
        if payload.cover_url is not None and not previous_v2:
            row.cover_url = payload.cover_url
        if payload.project_data is not None:
            incoming = dict(payload.project_data)
            if previous_v2:
                incoming["coverSchemaVersion"] = 2
            row.project_data = incoming
        if (row.project_data or {}).get("coverSchemaVersion") == 2:
            from app.services.video_cover_v2_service import applied_revision
            revision = await applied_revision(db, project_id, row.project_data)
            row.cover_url = revision["url"] if revision else None

        await db.flush()
        await db.refresh(row)
        return _project_to_record(row)

    async def soft_delete_project(
        self,
        db: AsyncSession,
        user_id: str,
        project_id: str,
    ) -> Optional[Dict[str, Any]]:
        """把项目放进回收站：锁与副作用原样保留，只替换最后一步。

        与旧 ``delete_project`` 的唯一差别是不调用 ``_delete_project``，因此
        pack ownership / 封面行 / 磁盘素材全部保留，撤销才能连脚本一起恢复
        （评审 R-02）。在跑的特效渲染仍被取消 —— 否则渲染进程会继续往
        "已删除"的项目里写产物。
        """
        from app.services.video_cover_asset_service import project_locks
        from app.services.effects.project_locks import (
            deletion_lock, mark_closing, project_lock,
        )
        from app.services.effects.job_service import effect_render_service
        if _as_uuid(project_id) is None:
            return None
        async with project_locks(project_id):
            async with deletion_lock(project_id):
                try:
                    async with project_lock(project_id):
                        row = await db.get(VideoProject, _as_uuid(project_id),
                                           populate_existing=True)
                        if row is None or row.user_id != user_id:
                            return None
                        mark_closing(project_id, True)
                        await self._mark_effects_cancelling(db, project_id)
                    await effect_render_service.cancel_project(project_id)
                    async with project_lock(project_id):
                        return await self._mark_deleted(db, user_id, project_id)
                except Exception:
                    await db.rollback()
                    raise
                finally:
                    mark_closing(project_id, False)

    async def _mark_deleted(
        self,
        db: AsyncSession,
        user_id: str,
        project_id: str,
    ) -> Optional[Dict[str, Any]]:
        """置 deleted_at，并保持幂等（评审 R-11）。

        对已软删行再次调用返回同一个 ``deleted_at``，不刷新时间戳 —— 否则
        连点会把 30 天保留期往后推，超期清理的断言随之抖动。

        ``updated_at`` 钉回自身：放进回收站不是一次编辑。
        """
        proj_uuid = _as_uuid(project_id)
        if proj_uuid is None:
            return None

        result = await db.execute(
            sa_update(VideoProject)
            .where(
                VideoProject.id == proj_uuid,
                VideoProject.user_id == user_id,
                VideoProject.deleted_at.is_(None),
            )
            .values(
                deleted_at=datetime.now(timezone.utc),
                updated_at=VideoProject.updated_at,
            )
        )
        await db.flush()

        row = (await db.execute(
            select(VideoProject)
            .where(
                VideoProject.id == proj_uuid,
                VideoProject.user_id == user_id,
            )
            .execution_options(populate_existing=True)
        )).scalar_one_or_none()
        if row is None:
            return None
        if result.rowcount:
            logger.info(
                "Soft-deleted video project",
                {"user_id": user_id, "project_id": project_id},
            )
        return self._trash_payload(row.id, row.deleted_at)

    @staticmethod
    def _trash_payload(
        project_id: Any, deleted_at: Optional[datetime]
    ) -> Dict[str, Any]:
        """DELETE 的返回形状：id + 进回收站时间 + 彻底清除期限。"""
        purge_after = None
        if deleted_at is not None:
            aware = (
                deleted_at
                if deleted_at.tzinfo is not None
                else deleted_at.replace(tzinfo=timezone.utc)
            )
            purge_after = _iso(
                aware + timedelta(days=PROJECT_TRASH_RETENTION_DAYS)
            )
        return {
            "id": str(project_id),
            "deleted_at": _iso(deleted_at) or None,
            "purge_after": purge_after or None,
        }

    async def delete_project(self, db, user_id, project_id) -> bool:
        """软删除，保留 ``bool`` 返回给既有调用点。"""
        details = await self.soft_delete_project(db, user_id, project_id)
        return details is not None

    async def restore_project(
        self,
        db: AsyncSession,
        user_id: str,
        project_id: str,
    ) -> Optional[VideoProjectRecord]:
        """撤销软删除（审计 #13 / §5.4）。

        对未删除项目幂等（撤销按钮连点不报错）；超保留期抛
        409 ``PROJECT_TRASH_EXPIRED``。
        """
        proj_uuid = _as_uuid(project_id)
        if proj_uuid is None:
            return None

        row = (await db.execute(
            select(VideoProject).where(
                VideoProject.id == proj_uuid,
                VideoProject.user_id == user_id,
            )
        )).scalar_one_or_none()
        if row is None:
            return None

        if row.deleted_at is not None:
            deleted_at = (
                row.deleted_at
                if row.deleted_at.tzinfo is not None
                else row.deleted_at.replace(tzinfo=timezone.utc)
            )
            cutoff = datetime.now(timezone.utc) - timedelta(
                days=PROJECT_TRASH_RETENTION_DAYS
            )
            if deleted_at < cutoff:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail={
                        "error_code": "PROJECT_TRASH_EXPIRED",
                        "message": "Project was deleted too long ago to restore",
                    },
                )
            row.deleted_at = None
            await db.flush()
            await db.refresh(row)
        return _project_to_record(row)

    async def purge_expired_trash(self, db: AsyncSession) -> int:
        """物理清除超保留期的回收站行，复用 ``_delete_project`` 的级联。

        裸 ``DELETE FROM video_projects`` 会留下孤儿：storyboard pack
        ownership 行、封面行、frame pack 都在 ``_delete_project`` 里清理。
        所以超期清理走的就是硬删除一直走的那条路（评审 R-02），软删除唯一
        买到的是那 30 天延迟。

        唯一触发点是 ``app/main.py`` lifespan 启动时一次（评审 R-07）：
        HTTP 路径上没有它，任何请求都不可能触发无界删除。
        """
        cutoff = datetime.now(timezone.utc) - timedelta(
            days=PROJECT_TRASH_RETENTION_DAYS
        )
        rows = (await db.execute(
            select(VideoProject.id, VideoProject.user_id).where(
                VideoProject.deleted_at.is_not(None),
                VideoProject.deleted_at < cutoff,
            )
        )).all()

        purged = 0
        for row_id, owner_id in rows:
            # 复用级联，而不是裸删一行（评审 R-02）。
            if await self._delete_project(db, owner_id, str(row_id)):
                purged += 1
        if purged:
            logger.info("Purged expired trash projects", {"count": purged})
        return purged

    async def _mark_effects_cancelling(self, db, project_id: str) -> None:
        from sqlalchemy import case, update
        from app.models.effects_db_models import EffectRenderJob
        from app.services.effects.catalog import ACTIVE
        await db.execute(update(EffectRenderJob).where(
            EffectRenderJob.project_id == UUID(project_id),
            EffectRenderJob.status.in_(ACTIVE),
        ).values(cancel_requested=True,
                 phase=case((EffectRenderJob.status == "queued", "cancelled"),
                            else_=EffectRenderJob.phase),
                 status=case((EffectRenderJob.status == "queued", "cancelled"),
                             else_="cancelling")))
        await db.commit()

    async def _delete_project(
        self,
        db: AsyncSession,
        user_id: str,
        project_id: str,
    ) -> bool:
        # Avoid an import cycle (storyboard_service imports settings →
        # config → … and pack_ownership_service imports the User model
        # already imported elsewhere; defer both to the call site).
        from app.services import pack_ownership_service, storyboard_service
        from app.services.video_cover_service import video_cover_service

        proj_uuid = _as_uuid(project_id)
        if proj_uuid is None:
            return False
        stmt = (
            select(VideoProject)
            .where(
                VideoProject.id == proj_uuid,
                VideoProject.user_id == user_id,
            )
        )
        row = (await db.execute(stmt)).scalar_one_or_none()
        if row is None:
            return False

        # 1) Snapshot owned pack ids and 2) delete ownership rows — both
        # inside the same transaction as the project-row delete so DB-level
        # consistency is unconditional. Filesystem cleanup runs after
        # commit so a flaky storage backend can't roll back the project
        # delete (mirrors the storage-cleanup philosophy elsewhere).
        pack_ids = await pack_ownership_service.collect_pack_ids_for_project(
            db, project_id
        )
        if pack_ids:
            await pack_ownership_service.delete_rows_by_project(db, project_id)

        # 3) Cover row + on-disk PNG / uploaded backgrounds (P0-2). Same
        # transaction as the project delete so DB rollback always undoes both.
        await video_cover_service.delete_for_project(db, project_id)

        from sqlalchemy import delete
        from app.models.db_models import (
            ProjectCoverJob, ProjectCoverRevision,
            ProjectCoverDocument, ProjectCoverAsset,
        )
        for model in (ProjectCoverJob, ProjectCoverRevision,
                      ProjectCoverDocument, ProjectCoverAsset):
            await db.execute(delete(model).where(model.project_id == proj_uuid))

        from app.models.effects_db_models import (
            EffectAsset, EffectDraft, EffectRenderJob,
        )
        for model in (EffectRenderJob, EffectDraft, EffectAsset):
            await db.execute(delete(model).where(model.project_id == proj_uuid))

        await db.delete(row)
        await db.flush()
        await db.commit()

        from app.services.project_thumbnail_service import cleanup_project_thumbnails
        from app.services.video_cover_asset_service import run_blocking
        try:
            await run_blocking(cleanup_project_thumbnails, project_id)
        except OSError:
            logger.warning("项目删除后缩略图清理失败", {"project_id": project_id})

        from app.services.effects.asset_service import cleanup_project_files as effects_cleanup
        await effects_cleanup(project_id)
        from app.services.video_cover_asset_service import cleanup_project_files
        cleanup_project_files(project_id)

        if pack_ids:
            try:
                await storyboard_service.cleanup_pack_storage(pack_ids)
            except Exception as exc:
                logger.warning(
                    "Pack storage cleanup failed after project delete",
                    {"project_id": project_id, "error": str(exc)},
                )
            # Frame packs live in their own ``frame_pack/`` directory; the
            # storyboard sweep only walks ``storyboard/`` so we additionally
            # ask the frame_pack service to drop any matching dirs. The id
            # list is shared (the ownership row is pack-type-agnostic) so
            # passing the full snapshot is safe — non-frame ids resolve to
            # ``_pack_dir = None`` and are skipped.
            try:
                from app.services import frame_pack_service

                await frame_pack_service.cleanup_pack_storage(pack_ids)
            except Exception as exc:
                logger.warning(
                    "Frame pack storage cleanup failed after project delete",
                    {"project_id": project_id, "error": str(exc)},
                )
        return True

    async def assert_project_writable(
        self,
        db: AsyncSession,
        user_id: str,
        project_id: str,
    ) -> VideoProject:
        """Resolve a project owned by ``user_id`` or raise 404.

        Returns the ORM row so callers can read e.g. ``row.id`` if needed.
        We deliberately mask 403 as 404 to avoid project-id enumeration,
        matching the existing ``video_project_router`` style.
        """
        proj_uuid = _as_uuid(project_id)
        if proj_uuid is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="PROJECT_NOT_FOUND",
            )
        stmt = (
            select(VideoProject)
            .where(
                VideoProject.id == proj_uuid,
                VideoProject.user_id == user_id,
                VideoProject.deleted_at.is_(None),
            )
        )
        row = (await db.execute(stmt)).scalar_one_or_none()
        if row is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="PROJECT_NOT_FOUND",
            )
        return row


# Module-level singleton
video_project_service = VideoProjectService()


# Convenience alias so callers can `from app.services.video_project_service
# import assert_project_writable` without going through the singleton.
async def assert_project_writable(
    db: AsyncSession, user_id: str, project_id: str
) -> VideoProject:
    return await video_project_service.assert_project_writable(
        db=db, user_id=user_id, project_id=project_id
    )
