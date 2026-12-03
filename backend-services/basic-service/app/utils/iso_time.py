"""Single serialisation point for datetimes leaving the backend (audit #2 / RH-2).

Two naive datetimes exist in this codebase: DB round-trips (naive **UTC**) and
``datetime.now()`` / ``datetime.fromtimestamp()`` (naive **local**). The frontend
cannot tell them apart, so nothing naive may leave the process: every exit is
normalised to UTC with an explicit ``Z``.
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional


def iso_utc(value: Optional[datetime], *, naive_is_utc: bool = True) -> str:
    """Serialise as ISO-8601 UTC ending in ``Z``; ``""`` when value is None.

    ``naive_is_utc=False`` must be passed for values produced by
    ``datetime.now()`` / ``datetime.fromtimestamp()`` — those are local wall
    clock, and guessing wrong is exactly the audit #2 defect (a future time).

    Args:
        value: The datetime to serialise, or ``None`` for "no timestamp".
        naive_is_utc: Whether a tz-naive ``value`` is already UTC. Leave at the
            default for DB round-trips; pass ``False`` for local wall clock.

    Returns:
        An ISO-8601 string in UTC ending in ``Z``, or ``""`` for ``None``.

    Raises:
        Nothing: an aware value in any timezone is converted, never rejected.
    """
    if value is None:
        return ""
    if value.tzinfo is None:
        # ``astimezone()`` on a NAIVE datetime assumes LOCAL wall clock — that is
        # precisely right for now()/fromtimestamp(). DB round-trips are naive UTC,
        # so those are stamped instead of converted.
        value = value.replace(tzinfo=timezone.utc) if naive_is_utc else value.astimezone()
    return value.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
