"""页面视频候选与保存链路（spec §3.3.1 / §3.3.2 / §5.1 / §5.2）。

为什么单独成模块：`services/browser_workspace/` 有逐文件行数预算
（`tests/test_line_budgets_bw.py`，service.py 350 行、dispatch.py 200 行）。
本模块与 `images.py` 一一对应：归一化 → 登记 `TabEntry.media` 闭集 → 经标签页
分区会话取字节入库。`service.py` / `dispatch.py` 只留一行式委托。

三条铁律（与图片链路同构）：
1. `video_id` 是**闭集**（`m1`…`m99`）。绝不接受裸 URL，否则后端就成了任意 URL
   的取字节代理（spec R-3）；schema 的 `pattern`、这里的闭集、主进程 URL 守卫
   是三层独立防线，不因另一层存在就删掉自己。
2. `progressive=false`（HLS `m3u8` / DASH `mpd` / `blob:` / DRM）**不可保存**：
   候选必须带 `unsupported_reason`，保存时回 `media_stream_unsupported`。本轮
   明确不支持分段流（风险 R-3）。
3. 字节抓取**复用**既有 `resources.fetch_via_tab` 通道（带分区会话 Cookie 与
   `Referer`），不新建第二套抓取器（spec 评审记录 P0-1）。
"""
from types import SimpleNamespace

from app.models.web_research_models import WebResearchError
from app.services.web_research.provenance import display_url, source_record

# 主进程固定取前 100（pageScripts/mediaCandidates.js）；后端编号上限 99——
# schema 的 `^m[1-9][0-9]?$` 只到 `m99`，编号一旦溢出就会产出「不可保存的 id」。
MAX_MEDIA = 99
# 100 MiB：与 `resources.LIMITS['media']` 和 `download_material` 的 `maximum`
# 三处一致（spec P1-4）。要改三处一起改，否则会在 `_validated` 处被更小的数拒。
MAX_MEDIA_BYTES = 104_857_600
# 单条视频时长上限：超限不截断、不转码（spec §3.3.2）。
MAX_DURATION_S = 600
# 候选列表的默认窗口与独立预算（与 IMAGES_MAX_BYTES 同口径，spec P0-2）。
DEFAULT_WINDOW = 20
MEDIA_MAX_BYTES = 6000
ISOLATED_HINT = ("isolated mode cannot list or save videos; "
                 "switch to the workspace browser first")


def normalise(raw, page_url, version, media_max=None):
    """候选归一化：编号 `m1`…`m99`、逐项补 `page_url`/`snapshot_version`。

    **闭集登记不按窗口截断**：`browser_read {media_from}` 分页（spec §5.2）要能
    翻到第 N 条之后的候选，所以闭集必须完整，截断只作用于回给模型的载荷
    （见 `attach`）。这与 `images.py` 把 `images_max` 直接用在登记上的做法不同，
    原因是图片没有分页参数。

    `progressive=false` 的候选**照常编号**（模型的 `media_from` 偏移才对得上），
    但带 `unsupported_reason`，保存时被拒（见 `save`）。
    """
    candidates, seen = [], set()
    for item in raw:
        url = item.get("media_url") or ""
        if not url or url in seen:
            continue
        seen.add(url)
        progressive = item.get("progressive")
        progressive = True if progressive is None else bool(progressive)
        candidate = {
            "video_id": "m%d" % (len(candidates) + 1),
            "media_url": url,
            "source": item.get("source") or "video_tag",
            "mime": item.get("mime") or "",
            "width": item.get("width"),
            "height": item.get("height"),
            "duration_s": item.get("duration_s"),
            "has_audio": item.get("has_audio"),
            "progressive": progressive,
            "page_url": page_url,
            "poster_url": item.get("poster_url") or "",
            "needs_session": bool(item.get("needs_session", True)),
            "snapshot_version": version,
        }
        if not progressive:
            # 原因来自页面脚本（hls/dash/blob_inline/drm）；缺省也要给一个，
            # 否则模型看到一个「没有理由的不可保存」只能瞎猜。
            candidate["unsupported_reason"] = (item.get("unsupported_reason")
                                               or "non_progressive")
        candidates.append(candidate)
        if len(candidates) >= MAX_MEDIA:
            break
    return candidates


def _window(candidates, media_max, media_from):
    """按 `media_from`/`media_max` 切出回给模型的窗口，并按独立预算收尾。

    候选是「最能落地」排在前的（页面脚本已按 progressive 排序），故偏移即优先级。
    """
    start = max(0, int(media_from or 0))
    size = max(1, min(int(media_max or DEFAULT_WINDOW), MAX_MEDIA))
    window = candidates[start:start + size]
    from app.services.web_research.browser_result import _size
    while len(window) > 1 and _size(window) > MEDIA_MAX_BYTES:
        window.pop()
    return window, start


async def attach(service, run, session_id, entry, result, media_max, media_from):
    """把候选归一化进结果与 `TabEntry.media`（spec §3.3.1）。

    截断只发生在后端：主进程固定取前 100，不为 `media_max` 增改主进程。
    `_finish_snapshot` 不碰 `entry.media`，故 `read -> act -> save` 仍可用
    （与 `images.attach` 同一处置）。
    """
    page_url = result.get("final_url") or entry.url
    raw = await service._run_command(run, "readMedia", {}, session_id, 10)
    raw = [item for item in raw.get("media", []) if item.get("media_url")]
    candidates = normalise(raw, page_url, entry.version, media_max)
    entry.media = {item["video_id"]: item for item in candidates}
    window, start = _window(candidates, media_max, media_from)
    result["media"] = window
    result["media_total"] = len(candidates)
    result["media_save_supported"] = True
    # 只有真的丢了候选才标记：页面本来只有 3 条、窗口 20 时不算截断。
    if len(raw) > len(candidates) or start + len(window) < len(candidates):
        result["media_truncated"] = True
    # 裁剪必须**在挂载之后**重跑：`_finish_snapshot` 的 `fit_result` 只见过
    # text/elements/article，新挂上的 `media` 它不认识（与图片链路的同一坑）。
    return _fit(result)


def _fit(result):
    """`fit_result` + 媒体窗口的独立收敛（幂等，绝不空转）。

    `browser_result.fit_result` 的收敛序列是 images -> elements -> text ->
    article，`media` 不在其中：只调它时结果超限会把别的字段削光后 `break`，
    留下一个超限的 `media`。所以每次重裁之后再按尾部削一条媒体候选，直到
    总量达标或媒体窗口已空（媒体是最可重建的一类：重新 read 就能拿回）。
    """
    from app.services.web_research.browser_result import (
        MAX_RESULT_BYTES, _size, fit_result)
    fit_result(result)
    while _size(result) > MAX_RESULT_BYTES and result.get("media"):
        result["media"].pop()
        result["media_truncated"] = result["truncated"] = True
        if not result["media"]:
            result.pop("media", None)
            break
        fit_result(result)
    return result


def _ceiling(service):
    """字节上限：`MAX_MEDIA_BYTES`、`resources.LIMITS['media']`、用户设置取最小。

    `> LIMITS 时以 LIMITS 为准`（spec §4.2）——用户可以把上限调小，不能调大。
    """
    from .resources import LIMITS
    configured = 0
    try:
        configured = int((service.settings() or {}).get("media_max_bytes") or 0)
    except (TypeError, ValueError):
        configured = 0
    chosen = [MAX_MEDIA_BYTES, LIMITS["media"]] + ([configured] if configured > 0 else [])
    return min(chosen)


async def save(service, run, session_id, video_id, name=None,
               snapshot_version=None):
    """把候选视频经该标签页的会话取回并入库（spec §3.3.2 / §5.1）。

    错误码刻意分开：`media_not_in_closed_set`（不在闭集）与
    `media_stream_unsupported`（在闭集里但本轮不支持）让模型能区分「换一个 id」
    与「这个站点只有 HLS，走兜底」。
    """
    entry = service._entry(run, session_id)
    candidate = entry.media.get(str(video_id))
    if candidate is None:
        raise WebResearchError("media_not_in_closed_set", status_code=422)
    if not candidate.get("progressive", True):
        raise WebResearchError(
            "media_stream_unsupported", status_code=422,
            details={"reason": candidate.get("unsupported_reason")})
    if snapshot_version is not None and snapshot_version != entry.version:
        raise WebResearchError("stale_snapshot", status_code=409)
    # 页面自跳转不会改 version，故必须另比一次页面 URL（与图片链路同因）。
    recorded = candidate.get("page_url")
    if recorded and entry.url and recorded != entry.url:
        raise WebResearchError("stale_snapshot", status_code=409)
    duration = candidate.get("duration_s")
    if duration and float(duration) > MAX_DURATION_S:
        raise WebResearchError("resource_too_large", status_code=422,
                               details={"limit_s": MAX_DURATION_S})
    await service._spend(run)
    return await _store(service, run, session_id, candidate, entry.url, name,
                        _ceiling(service))


async def _store(service, run, session_id, candidate, page_url, name, ceiling):
    """经该标签页分区会话取字节，再走既有严格入库路径（不另写一份校验）。

    `via='workspace_tab'` 让 `download_material` 选 `fetch_via_tab`（带 Cookie +
    `Referer`），魔数/时长/入库全部复用同一条路径；`capture_mode` 由
    `web_media_download._commit` 按 `via` 写入（后端是唯一写入方，spec P1-11）。
    """
    from app.services.web_research.web_media_download import download_material
    from .driver import SAVE_MEDIA_TIMEOUT_S
    from .resources import _validated
    source = source_record(page_url or candidate["media_url"])
    source.update(via="workspace_tab", tab_id=str(session_id),
                  source_page_verified=False)
    request = SimpleNamespace(kind="media", url=candidate["media_url"], name=name,
                              source_page_url=display_url(page_url or ""))
    # T5：取字节显式带 185 s（图片链的 55 s 不受影响）。这里自己发这一次
    # `resources/fetch` 而不是让 `download_material` 内部再调 `fetch_via_tab`：
    # 后者把超时写死在驱动缺省档，媒体就会在 55 s 被掐断并伪装成
    # upstream_timeout（spec P0-2）。取回后的校验/入库仍是同一条严格路径。
    payload = await service.fetch_resource(
        run, session_id, candidate["media_url"], "media", ceiling,
        SAVE_MEDIA_TIMEOUT_S)
    fetched = _validated(payload, "media", ceiling, candidate["media_url"])
    result = await download_material(request, run, source, fetched=fetched)
    material = result.get("material") or {}
    if int(material.get("size") or 0) > ceiling:
        # 设置里调小的上限在取回后仍然成立（取回链路上限是 LIMITS['media']）。
        raise WebResearchError("resource_too_large", status_code=422,
                               details={"limit_bytes": ceiling})
    provenance = material.get("provenance") or {}
    if provenance.get("capture_mode") == "browser_session":
        # 刚抓的就一定是实时的：与 `captured_at` 同一时刻产生，不需要再算窗口。
        provenance["realtime_verified"] = True
    return {"status": result.get("status", "ready"), "material": material,
            "provenance": provenance,
            # 去重沿用 `store_research_download_async` 的既有幂等路径，
            # `reused=True` 就是「同页同 URL 二次保存」（spec AC-8）。
            "already_in_library": bool(result.get("reused"))}


async def isolated_candidates(run, session_id, media_max):
    """沙盒没有读媒体的页面脚本通路，只回空清单并显式标记不可保存。

    不假装成功，也不抛错：与 `images.isolated_candidates` 同一处置（spec
    §3.3.4 / R-4）。沙盒的 `BrowserService` 只实现了 `images`，给一个假候选
    比给空数组更误导。
    """
    return {"media": [], "media_save_supported": False,
            "media_hint": ISOLATED_HINT}


async def attach_isolated(run, session_id, result, media_max):
    """把沙盒结论合并进 read 结果，**合并之后**再裁剪一次（同上）。"""
    from app.services.web_research.browser_result import fit_result
    result.update(await isolated_candidates(run, session_id, media_max))
    fit_result(result)


async def save_for_dispatch(run, body):
    """保存只在工作台成立；沙盒明确回不支持（spec §3.3.4 / R-4）。"""
    from .dispatch import get_workspace_service
    service = get_workspace_service()
    session_id = str(body["session_id"])
    if not service.owns(session_id):
        raise WebResearchError("action_unsupported_in_isolated",
                               status_code=422)
    # 纵深防御：`media_save_enabled=false` 时工具已从注册表移出（前端），
    # 这里再挡一次，免得绕过注册表直接打路由。
    if not (service.settings() or {}).get("media_save_enabled", True):
        raise WebResearchError("browser_disabled", status_code=403)
    return await save(service, run, session_id, body["video_id"],
                      body.get("name"), body.get("snapshot_version"))
