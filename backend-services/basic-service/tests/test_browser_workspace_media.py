"""页面视频闭集通道：候选归一化 / 保存入库 / 错误码 / 超时档位 / 体积上限。

对应设计 `docs/plans/agent-realtime-material-sourcing/spec.md` 的 §3.3.1 /
§3.3.2 / §5.1 / §5.2 与 AC-5 / AC-6 / AC-7 / AC-8 / AC-9 / AC-16。

全部使用 `browser_workspace_fakes` 的 Fake 驱动（不 mock 授权与策略层），
入库仍走真实的 `web_media_download.download_material`（真实魔数校验 +
`already_in_library` 幂等路径），只有 ffprobe 探测被替换成固定元数据 —— 那一步
属于既有 `media_worker.probe_async`，本套件不重复测它。
"""
import pytest

from app.models.web_research_models import (BrowserSaveMediaRequest,
                                            WebResearchError)
from app.services.browser_workspace import dispatch as module
from app.services.browser_workspace import media as media_candidates
from app.services.browser_workspace.resources import LIMITS
from app.services.web_research import web_media_download
from tests.browser_workspace_fakes import make_run, make_service

# `ftyp` 在偏移 4..8：与 `web_media_download.media_signature` 认可的 mp4/mov
# 头一致。后面补足够字节，避免「空文件」分支先把它拦下。
MP4_BYTES = b"\x00\x00\x00\x18ftypmp42" + b"\x00" * 512
PROBE = {"type": "video", "format": "mp4", "duration": 42.5,
         "width": 1920, "height": 1080}

CANDIDATES = [
    {"media_url": "https://cdn.test/live.mp4", "source": "video_tag",
     "mime": "video/mp4", "width": 1920, "height": 1080, "duration_s": 42.5,
     "has_audio": True, "progressive": True,
     "poster_url": "https://cdn.test/live.jpg", "needs_session": True},
    {"media_url": "https://cdn.test/live.m3u8?token=1", "source": "source_tag",
     "mime": "application/x-mpegurl", "width": 1920, "height": 1080,
     "duration_s": None, "has_audio": None, "progressive": False,
     "unsupported_reason": "hls"},
]


class FakeStore:
    """`store_research_download_async` 的替身：`reused` 可预设以模拟去重命中。"""

    def __init__(self):
        self.calls = []
        self.reused = False

    async def store_research_download_async(self, path, digest, fmt, final_url):
        self.calls.append((digest, fmt, final_url))
        return {"size": path.stat().st_size, "reused": self.reused,
                "local_url": "/api/storage/files/cached_materials/web/x.mp4",
                "created_at": "2026-11-27T00:00:00Z"}


@pytest.fixture
def wired(monkeypatch):
    service, driver, _ = make_service()
    monkeypatch.setattr(module, "_service", service)
    monkeypatch.setattr(web_media_download, "research_settings",
                        lambda: {"downloads_enabled": True, "respect_robots": True})

    async def probe(path):
        return dict(PROBE)

    monkeypatch.setattr(web_media_download, "probe_async", probe)
    store = FakeStore()
    import app.services.material_download_service as downloads
    monkeypatch.setattr(downloads, "get_material_download_service", lambda: store)
    return service, driver, store


def _command_with(candidates):
    async def command(run_id, type, args=None, tab_id=None, timeout_s=20,
                      command_id=None, project_id=None):
        if type == "readMedia":
            return {"media": candidates, "title": "新闻",
                    "final_url": "https://x.test/news/1"}
        return {"snapshot_version": 1, "url": "https://x.test/news/1"}
    return command


async def opened(wired, candidates=None):
    """开一个标签页并把视频候选注入主进程假实现。"""
    service, driver, store = wired
    _, run, _ = await make_run()
    tab = (await service.open(run, "https://x.test/news/1"))["session_id"]
    driver.command = _command_with(candidates or CANDIDATES)
    return service, driver, store, run, tab


@pytest.mark.asyncio
async def test_candidates_are_normalised_into_a_closed_set(wired):
    """AC-5：候选带 `video_id`（`m1…mN`）并逐项补 `page_url`/`snapshot_version`。"""
    service, driver, store, run, tab = await opened(wired)
    result = await service.read(run, tab, media=True)
    media = result["media"]
    assert [item["video_id"] for item in media] == ["m1", "m2"]
    assert media[0]["mime"] == "video/mp4" and media[0]["duration_s"] == 42.5
    assert media[0]["progressive"] is True and media[0]["needs_session"] is True
    assert all(item["page_url"] == "https://x.test/news/1" for item in media)
    # 闭集登记与回给模型的窗口是两件事：登记表是保存时唯一的真相来源。
    assert set(service.tabs[tab].media) == {"m1", "m2"}
    assert result["media_save_supported"] is True


@pytest.mark.asyncio
async def test_non_progressive_candidate_carries_a_reason_and_cannot_be_saved(wired):
    """AC-5：`progressive=false` 必带 `unsupported_reason`，并拒绝保存（422）。"""
    service, driver, store, run, tab = await opened(wired)
    result = await service.read(run, tab, media=True)
    blocked = result["media"][1]
    assert blocked["progressive"] is False
    assert blocked["unsupported_reason"] == "hls"
    with pytest.raises(WebResearchError) as caught:
        await service.save_video(run, tab, "m2")
    assert caught.value.error_code == "media_stream_unsupported"
    assert caught.value.status_code == 422
    # 分段流被拒时不能顺带取过字节（0 次网络请求，AC-6 同一纪律）。
    assert driver.fetch_calls == []


@pytest.mark.asyncio
async def test_save_ok_tags_capture_mode_and_realtime_verified(wired):
    """AC-7：`capture_mode='browser_session'`、`source='workspace'`、`source` 仍为 web。"""
    service, driver, store, run, tab = await opened(wired)
    driver.resource = {"body": MP4_BYTES, "content_type": "video/mp4",
                       "final_url": "https://cdn.test/live.mp4"}
    await service.read(run, tab, media=True)
    result = await service.save_video(run, tab, "m1", "现场视频")
    material = result["material"]
    assert result["status"] == "ready" and result["already_in_library"] is False
    assert material["type"] == "video" and material["duration"] == 42.5
    provenance = material["provenance"]
    assert provenance["capture_mode"] == "browser_session"
    assert provenance["source"] == "workspace"
    assert provenance["source_kind"] == "browser"
    assert provenance["via"] == "workspace_tab" and provenance["tab_id"] == tab
    assert provenance["captured_at"]
    # 素材口径不变：`metadata.source` 仍是 'web'（前端 localMaterial() 依赖它）。
    assert material["metadata"]["source"] == "web"
    assert result["provenance"]["realtime_verified"] is True


@pytest.mark.asyncio
async def test_same_url_twice_reports_already_in_library(wired):
    """AC-8：同页同 URL 二次保存命中既有幂等路径。"""
    service, driver, store, run, tab = await opened(wired)
    driver.resource = {"body": MP4_BYTES, "content_type": "video/mp4",
                       "final_url": "https://cdn.test/live.mp4"}
    await service.read(run, tab, media=True)
    first = await service.save_video(run, tab, "m1")
    assert first["already_in_library"] is False
    store.reused = True   # 内容寻址命中：同一 sha256 已在库里
    second = await service.save_video(run, tab, "m1")
    assert second["already_in_library"] is True
    assert store.calls[0][0] == store.calls[1][0]   # 同一个 digest = 同一个文件


@pytest.mark.asyncio
async def test_ids_outside_the_closed_set_are_refused(wired):
    """AC-6：`m0`/`m100`/裸 URL 在 schema 层就被拒；`m99` 在后端闭集层被拒。"""
    for bad in ("m0", "m100", "http://evil.test/a.mp4", "i1"):
        with pytest.raises(Exception):
            BrowserSaveMediaRequest(video_id=bad)
    # 请求体里不允许出现 max_bytes（服务端上限唯一，spec P1-4）。
    with pytest.raises(Exception):
        BrowserSaveMediaRequest(video_id="m1", max_bytes=1024)
    service, driver, store, run, tab = await opened(wired)
    await service.read(run, tab, media=True)
    with pytest.raises(WebResearchError) as caught:
        await service.save_video(run, tab, "m99")
    assert caught.value.error_code == "media_not_in_closed_set"
    assert caught.value.status_code == 422
    assert driver.fetch_calls == []


@pytest.mark.asyncio
async def test_stale_snapshot_is_reported(wired):
    """页面自跳转不改 version，故必须另比一次页面 URL（与图片链路同因）。"""
    service, driver, store, run, tab = await opened(wired)
    await service.read(run, tab, media=True)
    service.tabs[tab].url = "https://x.test/news/2"
    with pytest.raises(WebResearchError) as caught:
        await service.save_video(run, tab, "m1")
    assert caught.value.error_code == "stale_snapshot"


@pytest.mark.asyncio
async def test_flv_bytes_are_rejected_by_the_shared_signature(wired):
    """FLV 本轮不支持：`media_signature` 保持原样，故 FLV 头在这里失败。"""
    from app.services.web_research.web_media_download import media_signature
    flv = b"FLV\x01\x05\x00\x00\x00\x09" + b"\x00" * 64
    assert media_signature(flv) is False
    assert media_signature(MP4_BYTES) is True
    service, driver, store, run, tab = await opened(wired)
    driver.resource = {"body": flv, "content_type": "video/x-flv",
                       "final_url": ""}
    await service.read(run, tab, media=True)
    with pytest.raises(WebResearchError) as caught:
        await service.save_video(run, tab, "m1")
    assert caught.value.error_code == "unsupported_media_type"


@pytest.mark.asyncio
async def test_size_ceiling_is_one_number_shared_with_the_other_two_layers(wired):
    """AC-9 / P1-4：100 MiB 三处一致，且配置只能调小。"""
    assert media_candidates.MAX_MEDIA_BYTES == 104_857_600
    assert LIMITS["media"] == media_candidates.MAX_MEDIA_BYTES
    service, driver, store, run, tab = await opened(wired)
    # 调小后仍然成立：取回字节本身就要按更小的上限拦（不下载一个字节的超限内容）。
    base = dict(service.settings())      # 保留 max_elements 等既有键
    service._settings = lambda: {**base, "media_max_bytes": 64}
    driver.resource = {"body": MP4_BYTES, "content_type": "video/mp4",
                       "final_url": ""}
    await service.read(run, tab, media=True)
    with pytest.raises(WebResearchError) as caught:
        await service.save_video(run, tab, "m1")
    assert caught.value.error_code == "resource_too_large"


def test_timeout_tiers_keep_the_image_chain_intact():
    """AC-9：T5 后端 185 s / 路由 190 s，且 T4 的 55 s 一个字节都不动。"""
    from app.routers import research_browser_router as router
    from app.services.browser_workspace import driver as driver_module
    assert driver_module.SAVE_MEDIA_TIMEOUT_S == 185
    assert driver_module.FETCH_TIMEOUT_S == 55          # 禁止改成 185
    assert router.SAVE_MEDIA_TIMEOUT_S == driver_module.SAVE_MEDIA_TIMEOUT_S
    assert router.SAVE_MEDIA_REQUEST_TIMEOUT_S > driver_module.SAVE_MEDIA_TIMEOUT_S
    assert router.SAVE_IMAGE_TIMEOUT_S == 60
    assert router.READ_IMAGES_TIMEOUT_S == 25           # T2 不新开档


@pytest.mark.asyncio
async def test_media_fetch_carries_the_t5_timeout_all_the_way_down(wired):
    """driver 的 timeout_s 必须透传到控制服务请求，缺省仍是 T4 的 55 s。"""
    service, driver, store, run, tab = await opened(wired)
    driver.resource = {"body": MP4_BYTES, "content_type": "video/mp4",
                       "final_url": "https://cdn.test/live.mp4"}
    await service.read(run, tab, media=True)
    await service.save_video(run, tab, "m1")
    assert driver.fetch_calls[-1][2] == "media"
    assert driver.fetch_calls[-1][4] == 185
    # 图片链路（缺省档）不受影响：这里直接验驱动的缺省值。
    from app.services.browser_workspace.driver import HttpWorkspaceDriver
    seen = {}

    class Client:
        configured = staticmethod(lambda: True)

        async def request(self, method, path, json=None, timeout=10.0,
                          params=None, binary=False):
            seen.update(json or {}, timeout=timeout)
            return {"body": b"", "content_type": "", "final_url": ""}

    await HttpWorkspaceDriver(Client()).fetch_resource("t", "u", "image", 1024)
    assert seen["timeout"] == 55 and seen["timeout_ms"] == 55_000


@pytest.mark.asyncio
async def test_isolated_mode_reports_no_candidates_and_refuses_save(wired):
    """§3.3.4：沙盒只回清单并标记 `media_save_supported:false`，不假装成功。"""
    _, run, _ = await make_run()
    result = await media_candidates.isolated_candidates(run, "s", 20)
    assert result["media"] == [] and result["media_save_supported"] is False
    with pytest.raises(WebResearchError) as caught:
        await module.dispatch.save_video(
            run, {"session_id": "123e4567-e89b-42d3-a456-426614174000",
                  "video_id": "m1"})
    assert caught.value.error_code == "action_unsupported_in_isolated"


def test_windowing_paginates_without_shrinking_the_closed_set():
    """§5.2：`media_from`/`media_max` 只切载荷，闭集登记保持完整。"""
    raw = [{"media_url": "https://cdn.test/v%d.mp4" % i, "progressive": True}
           for i in range(30)]
    candidates = media_candidates.normalise(raw, "https://x.test/p", 3, 5)
    assert len(candidates) == 30                     # 登记不按窗口截断
    window, start = media_candidates._window(candidates, 5, 10)
    assert start == 10 and [i["video_id"] for i in window] == ["m11", "m12",
                                                              "m13", "m14", "m15"]


def test_new_error_codes_are_registered():
    """新码必须同时在 STATUS 与 FAILURE_CLASS_BY_CODE 登记（AC-40 的既有纪律）。"""
    from app.models.web_research_models import (FAILURE_CLASS_BY_CODE,
                                                NON_STICKY_CODES, STATUS)
    assert STATUS["media_not_in_closed_set"] == 422
    assert STATUS["media_stream_unsupported"] == 422
    assert FAILURE_CLASS_BY_CODE["media_not_in_closed_set"] == "policy"
    assert FAILURE_CLASS_BY_CODE["media_stream_unsupported"] == "policy"
    assert {"media_not_in_closed_set", "media_stream_unsupported"} <= NON_STICKY_CODES
