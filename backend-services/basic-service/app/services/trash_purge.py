"""Startup maintenance for the soft-delete trash (audit #13).

Extracted from ``app/main.py``'s lifespan because ``tests/test_line_budgets_bw.py``
caps growth of that file at +2 net lines.

This is the ONLY place expired trash is purged. It is never reachable from an
HTTP path, so no request can start an unbounded delete (review R-07).
"""

from app.logger import get_logger

logger = get_logger(__name__)

__all__ = ["purge_expired_trash_on_startup"]


async def purge_expired_trash_on_startup() -> None:
    """Physically remove trash rows past retention, once per process start.

    Never raises: a cleanup failure must not block startup, which matches the
    existing tolerance around ``init_db``. Imports stay local because
    ``app.database`` and the video-project service both import config early.
    """
    try:
        from app.database import async_session_factory
        from app.services.video_project_service import video_project_service

        async with async_session_factory() as session:
            purged = await video_project_service.purge_expired_trash(session)
        if purged:
            logger.info(f"Purged {purged} expired trash project(s)")
    except Exception as e:
        logger.warning(f"Trash purge skipped: {type(e).__name__}: {str(e)}")
