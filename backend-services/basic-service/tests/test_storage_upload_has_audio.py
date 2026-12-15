"""
Tests for the ``has_audio`` signal returned by ``upload_video_file``
(timeline-detach-audio-entry spec §6.1 #6 / R-12).

Three states:
  (a) ffprobe finds an audio stream  -> has_audio is True
  (b) ffprobe finds only video       -> has_audio is False
  (c) ffprobe fails / output is not JSON -> has_audio is None (never probed)

运行测试：
pytest tests/test_storage_upload_has_audio.py -v
"""

import json
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest

import app.services.storage_service as storage_module
from app.services.storage_service import StorageService


@pytest.fixture
def video_storage_svc(storage_root):
    """A StorageService whose ``settings`` stay patched for the whole test."""
    with patch("app.services.storage_service.settings") as mock_settings:
        mock_settings.storage = MagicMock()
        mock_settings.storage.root = str(storage_root)
        mock_settings.storage.max_file_size = 524288000
        mock_settings.storage.allowed_video_types = ["video/mp4"]
        mock_settings.storage.allowed_audio_types = ["audio/mpeg"]
        mock_settings.storage.allowed_image_types = ["image/png", "image/jpeg"]
        mock_settings.upload.thumbnail.thumbnail_max_width = 320
        mock_settings.upload.thumbnail.thumbnail_quality = 2
        svc = StorageService()
        yield svc


def _is_ffprobe(cmd) -> bool:
    return "-show_streams" in cmd or "-show_format" in cmd


def _make_fake_run(*, streams, returncode=0, stdout=None):
    """Fake ``subprocess.run`` returning the given ffprobe result.

    thumbnail generation runs a second subprocess (ffmpeg); it is answered with
    a non-zero return so no poster file is needed.
    """

    def fake_run(cmd, **_kwargs):
        result = MagicMock()
        if _is_ffprobe(cmd):
            result.returncode = returncode
            if stdout is not None:
                result.stdout = stdout
            else:
                result.stdout = json.dumps({
                    "streams": streams,
                    "format": {"duration": "12.5"},
                })
            result.stderr = "" if returncode == 0 else "boom"
            return result
        result.returncode = 1
        result.stderr = b""
        return result

    return fake_run


@pytest.mark.asyncio
async def test_upload_reports_has_audio_true(video_storage_svc, monkeypatch):
    fake_run = _make_fake_run(streams=[
        {"codec_type": "video", "width": 640, "height": 480},
        {"codec_type": "audio"},
    ])
    monkeypatch.setattr(storage_module.subprocess, "run", fake_run)

    result = await video_storage_svc.upload_video_file(
        file_data=b"\x00\x00\x00\x18ftypmp42rest-of-bytes",
        filename="clip.mp4",
        content_type="video/mp4",
        user_id="u1",
    )

    assert result["success"] is True
    assert result["has_audio"] is True


@pytest.mark.asyncio
async def test_upload_reports_has_audio_false_for_silent_video(video_storage_svc, monkeypatch):
    fake_run = _make_fake_run(streams=[
        {"codec_type": "video", "width": 640, "height": 480},
    ])
    monkeypatch.setattr(storage_module.subprocess, "run", fake_run)

    result = await video_storage_svc.upload_video_file(
        file_data=b"\x00\x00\x00\x18ftypmp42rest-of-bytes",
        filename="clip.mp4",
        content_type="video/mp4",
        user_id="u1",
    )

    assert result["success"] is True
    assert result["has_audio"] is False


@pytest.mark.asyncio
async def test_upload_reports_has_audio_none_when_ffprobe_fails(video_storage_svc, monkeypatch):
    fake_run = _make_fake_run(streams=[], returncode=1)
    monkeypatch.setattr(storage_module.subprocess, "run", fake_run)

    result = await video_storage_svc.upload_video_file(
        file_data=b"\x00\x00\x00\x18ftypmp42rest-of-bytes",
        filename="clip.mp4",
        content_type="video/mp4",
        user_id="u1",
    )

    assert result["success"] is True
    assert result["has_audio"] is None


@pytest.mark.asyncio
async def test_upload_reports_has_audio_none_when_probe_output_is_not_json(
    video_storage_svc, monkeypatch
):
    fake_run = _make_fake_run(streams=[], returncode=0, stdout="not-json")
    monkeypatch.setattr(storage_module.subprocess, "run", fake_run)

    result = await video_storage_svc.upload_video_file(
        file_data=b"\x00\x00\x00\x18ftypmp42rest-of-bytes",
        filename="clip.mp4",
        content_type="video/mp4",
        user_id="u1",
    )

    assert result["success"] is True
    assert result["has_audio"] is None
