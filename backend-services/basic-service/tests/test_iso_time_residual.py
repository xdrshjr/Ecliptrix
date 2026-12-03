"""audit-261202-residual-hardening §6.1 T-BE-1..T-BE-6.

Pins the producer-side half of the audit #2 / RH-2 defect: the backend used to
emit ``datetime.now().isoformat()`` and ``datetime.fromtimestamp(...).isoformat()``
— NAIVE LOCAL wall clock — while SQLite round-trips are NAIVE **UTC**. The
frontend could not tell the two apart and rendered a future time.

Every exit now goes through ``app.utils.iso_time.iso_utc``. This module locks
both branches of that helper and proves the rewired exits actually carry ``Z``.
"""
from __future__ import annotations

import inspect
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

from app.services.video_project_service import _iso as project_iso
from app.utils.iso_time import iso_utc

BASIC_SERVICE = Path(__file__).resolve().parents[1]

#: Services rewired in §3 of the design, with the number of exits each owns.
REWIRED_SERVICES = {
    "app/services/storage_service.py": 2,
    "app/services/timeline_export_service.py": 1,
    "app/services/timeline_import_service.py": 4,
    "app/services/tts_service.py": 1,
    "app/services/video_understanding_script_service.py": 1,
    "app/services/youtube_service.py": 1,
}


def machine_is_utc() -> bool:
    """True when this process runs in a UTC timezone (P1-4 guard)."""
    return datetime.now().astimezone().utcoffset() == timedelta(0)


# ---------------------------------------------------------------------------
# T-BE-1 — None never becomes "now"
# ---------------------------------------------------------------------------
def test_iso_utc_none_is_empty_string():
    """T-BE-1: a missing timestamp serialises as "" and never invents now()."""
    assert iso_utc(None) == ""


# ---------------------------------------------------------------------------
# T-BE-2 — naive UTC branch
# ---------------------------------------------------------------------------
def test_iso_utc_naive_utc_branch_ends_with_z():
    """T-BE-2: a naive value is stamped UTC and ends with ``Z``."""
    value = datetime(2026, 12, 2, 21, 16, 54)
    out = iso_utc(value)
    assert out.endswith("Z")
    assert out == "2026-12-02T21:16:54Z"


def test_iso_utc_naive_utc_equals_aware_utc():
    """T-BE-2: the naive and the aware spelling name the same instant."""
    naive = datetime(2026, 12, 2, 21, 16, 54)
    aware = datetime(2026, 12, 2, 21, 16, 54, tzinfo=timezone.utc)
    assert iso_utc(naive) == iso_utc(aware)


def test_iso_utc_converts_foreign_offsets_to_utc():
    """T-BE-2: an aware value in any zone is converted, never passed through."""
    plus8 = datetime(2026, 12, 3, 5, 16, 54, tzinfo=timezone(timedelta(hours=8)))
    assert iso_utc(plus8) == "2026-12-02T21:16:54Z"


# ---------------------------------------------------------------------------
# T-BE-3 — local wall clock branch (only meaningful off a UTC machine)
# ---------------------------------------------------------------------------
@pytest.mark.skipif(
    machine_is_utc(),
    reason="UTC machine: now() == utcnow(), so an unrepaired version also "
           "passes. This case is not evidence here — T-BE-3b covers it.",
)
def test_iso_utc_local_branch_is_near_utcnow():
    """T-BE-3: local wall clock is converted, landing within 2 s of utcnow."""
    out = iso_utc(datetime.now(), naive_is_utc=False)
    assert out.endswith("Z")
    parsed = datetime.fromisoformat(out.replace("Z", "+00:00"))
    utcnow = datetime.now(timezone.utc)
    assert abs((parsed - utcnow).total_seconds()) < 2


def test_local_branch_is_pinned_round_trip_is_timezone_independent():
    """T-BE-3b: fixed epoch survives the local branch on any machine.

    This is the environment-independent half of T-BE-3: whatever the process
    timezone, ``fromtimestamp`` + the local branch must name the same instant.
    """
    epoch = 1_000_000_000
    expected = datetime.fromtimestamp(epoch, tz=timezone.utc)
    out = iso_utc(datetime.fromtimestamp(epoch), naive_is_utc=False)
    parsed = datetime.fromisoformat(out.replace("Z", "+00:00"))
    assert parsed == expected


# ---------------------------------------------------------------------------
# T-BE-4 — the storage listing exit (§2.1 T-1's headline fix)
# ---------------------------------------------------------------------------
def test_storage_file_info_timestamps_carry_z(tmp_path):
    """T-BE-4: ``_create_file_info`` emits UTC+Z, not local wall clock."""
    from app.services.storage_service import StorageService

    service = StorageService()
    sample = tmp_path / "sample.txt"
    sample.write_text("hello", encoding="utf-8")

    info = service._create_file_info(sample, "files/sample.txt")

    assert info["created_at"].endswith("Z")
    assert info["updated_at"].endswith("Z")
    # The value must round-trip to the real mtime, not be shifted by a zone.
    parsed = datetime.fromisoformat(info["updated_at"].replace("Z", "+00:00"))
    expected = datetime.fromtimestamp(sample.stat().st_mtime, tz=timezone.utc)
    assert abs((parsed - expected).total_seconds()) < 1


# ---------------------------------------------------------------------------
# T-BE-5 — every rewired exit is routed through iso_utc
# ---------------------------------------------------------------------------
@pytest.mark.parametrize("rel_path,expected_exits", sorted(REWIRED_SERVICES.items()))
def test_rewired_services_have_no_naive_isoformat_exits(rel_path, expected_exits):
    """T-BE-5: no service re-introduces a naive ``isoformat()`` time exit.

    A source-level ratchet on purpose: exercising ``tts_service`` / the YouTube
    upload pipeline for real means mocking FFmpeg and the network, which the
    project's clean-code rules forbid (do not mock high-risk paths — use the
    real integration test, or assert the shape of the exit).
    """
    source = (BASIC_SERVICE / rel_path).read_text(encoding="utf-8")

    assert source.count("iso_utc(") >= expected_exits, (
        "%s should route %d exits through iso_utc" % (rel_path, expected_exits)
    )
    assert "datetime.now().isoformat()" not in source, (
        "%s still emits a naive local timestamp" % rel_path
    )
    assert ".fromtimestamp(stat.st_ctime).isoformat()" not in source
    assert ".fromtimestamp(stat.st_mtime).isoformat()" not in source


def test_storage_service_imports_timezone_for_fromtimestamp():
    """T-BE-5: the ``timezone`` import the rewrite depends on is present."""
    source = (BASIC_SERVICE / "app/services/storage_service.py").read_text(encoding="utf-8")
    assert "from datetime import datetime, timezone" in source
    assert "tz=timezone.utc" in source


# ---------------------------------------------------------------------------
# T-BE-6 — the pre-existing exit is unchanged (not loosened)
# ---------------------------------------------------------------------------
def test_video_project_iso_keeps_its_contract():
    """T-BE-6: ``video_project_service._iso`` behaves exactly as before."""
    assert project_iso(None) == ""
    assert project_iso(datetime(2026, 12, 3, 2, 16, 54)) == "2026-12-03T02:16:54Z"
    aware = datetime(2026, 12, 3, 2, 16, 54, tzinfo=timezone.utc)
    assert project_iso(aware) == "2026-12-03T02:16:54Z"


def test_iso_utc_is_the_single_helper_not_a_copy():
    """T-BE-6: the helper takes a keyword-only flag, so call sites stay readable."""
    signature = inspect.signature(iso_utc)
    assert signature.parameters["naive_is_utc"].kind is inspect.Parameter.KEYWORD_ONLY
    assert signature.parameters["naive_is_utc"].default is True


# ---------------------------------------------------------------------------
# T-BE-7 — timeline export's exported_at is REAL UTC (not a faked Z)
# ---------------------------------------------------------------------------
def test_exported_at_is_real_utc():
    """T-BE-7: ``exported_at`` is the real instant, not local wall clock + "Z".

    Before this round the service emitted ``datetime.now().isoformat() + "Z"`` —
    local wall clock wearing a UTC label. On a UTC+8 box that value was eight
    hours off, and because of the trailing ``Z`` neither the frontend's
    "offset-less means UTC" fallback nor its dev warning could catch it.

    Comparing against ``datetime.now(timezone.utc)`` (an AWARE value) keeps this
    assertion meaningful on a UTC machine too — the trap P1-4 recorded for the
    previous round's ``skipif(UTC)`` case.
    """
    from app.models.ai_mixed_editing_models import SimplifiedTimelineModel
    from app.services.timeline_parser_service import TimelineParserService

    service = TimelineParserService()
    timeline = SimplifiedTimelineModel(total_duration=12.0)

    exported_at = service._create_timeline_metadata("task-t-be-7", timeline, [])["exported_at"]

    assert exported_at.endswith("Z"), "exported_at must declare UTC explicitly"
    parsed = datetime.fromisoformat(exported_at.replace("Z", "+00:00"))
    assert abs((parsed - datetime.now(timezone.utc)).total_seconds()) < 5, (
        "exported_at is %.0f s away from real UTC — the fake-Z defect is back"
        % (parsed - datetime.now(timezone.utc)).total_seconds()
    )


# ---------------------------------------------------------------------------
# T-BE-10 — a REAL request, not a source-level assertion (residual-hardening I-2)
# ---------------------------------------------------------------------------
def test_audio_router_timestamps_are_utc():
    """T-BE-10: the audio health endpoint emits a Z-suffixed UTC timestamp.

    A source-level ratchet cannot catch a missing ``iso_utc`` import (the
    residual-hardening round shipped exactly that NameError in
    ``timeline_import_service``), so this case calls the endpoint for real.
    """
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    from app.routers import audio_router

    app = FastAPI()
    app.include_router(audio_router.router, prefix="/api")

    with TestClient(app) as client:
        response = client.get("/api/audio/health")

    assert response.status_code == 200
    stamp = response.json()["timestamp"]
    assert isinstance(stamp, str) and stamp.endswith("Z"), (
        "audio health timestamp must be UTC+Z, got %r" % (stamp,)
    )
    parsed = datetime.fromisoformat(stamp.replace("Z", "+00:00"))
    assert abs((parsed - datetime.now(timezone.utc)).total_seconds()) < 5
