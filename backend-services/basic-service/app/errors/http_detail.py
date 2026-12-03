"""HTTP error detail normalisation for the global exception handlers.

Lives outside ``app/main.py`` on purpose: ``tests/test_line_budgets_bw.py``
ratchets ``main.py`` at +2 net lines, so anything sizeable belongs in its own
module rather than pushing the entry point past its budget.
"""

from typing import Any, Dict, Tuple


def split_http_detail(exc: Any) -> Tuple[str, str, Dict[str, Any]]:
    """Split an ``HTTPException.detail`` into (error_code, message, details).

    A route may raise ``detail={"error_code": ..., "message": ...}`` to make the
    real reason machine-readable (review R-05). A plain string detail keeps the
    long-standing contract of ``HTTP_<status>``, so this change is invisible to
    every other route.
    """
    detail = exc.detail
    if isinstance(detail, dict) and detail.get("error_code"):
        code = str(detail["error_code"])
        message = str(detail.get("message") or code)
        extra = {
            key: value
            for key, value in detail.items()
            if key not in ("error_code", "message")
        }
        return code, message, {"status_code": exc.status_code, **extra}
    return (
        f"HTTP_{exc.status_code}",
        detail if isinstance(detail, str) else str(detail),
        {"status_code": exc.status_code, "original_detail": detail},
    )
