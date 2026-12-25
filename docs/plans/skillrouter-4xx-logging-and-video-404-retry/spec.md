# SkillRouter 4xx 诊断日志透传 + AI 视频瞬时 404 确认重试 设计文档

- 版本：**v2**（2026-12-16 评审修订；v1 为首稿；本次只改本文档，不动任何源码）
- 状态：待实现（design-only 交付；设计节点只产出设计，不修改任何源代码）
- 评审：见下方「评审记录（Review Notes）」与文末「评审结论（Review Verdict）」
- 目录：`docs/plans/skillrouter-4xx-logging-and-video-404-retry/`
- 共享黑板定位：`plan/current = {path: "docs/plans/skillrouter-4xx-logging-and-video-404-retry", slug: "skillrouter-4xx-logging-and-video-404-retry", doc: "spec.md", deliverable: "docs/plans/skillrouter-4xx-logging-and-video-404-retry/spec.md"}`
- 适用版本基线：`HEAD = 990a726a`（2026-12-15）
- 关联设计：[SkillRouter 能力中转站接入](docs/plans/skillrouter-capability-gateway/spec.md)、[AI 图片/视频生成凭证与视频模型配置](docs/plans/ai-media-generation-credentials/spec.md)

## 评审记录（Review Notes）

> 评审基线：`HEAD = 990a726a`。逐条核对源码与既有测试后记录如下；**所有 P0 / P1 已在 v2 正文中修复**，P2 留作实施时的注意项（不阻塞）。

### P0（已修复）

| # | 位置 | 问题 | v2 处置 |
|---|---|---|---|
| P0-1 | §2.3.1 i18n 类型 | `Translations.integrations.videoGeneration` 目前是单个 `Record<'modelLabel' \| … \| 'retryFailed', string>` 联合类型；直接“新增 `errorCodes: Record<string,string>`”无法通过类型检查（一个 Record 的成员值类型只能是 string）。 | 改为交叉类型：`Record<…, string> & { errorCodes: Record<string, string> }`，并在 en / zh-CN 两个 locale 同时补 `errorCodes` 对象；`translations` 声明为 `Record<string, Translations>`，缺任一 locale 都会编译失败。 |
| P0-2 | §2.2.1 `get_status` 代码片段 | 非终态分支重新 `new VideoError("video_status_unavailable", 502, …)` 时丢弃了 `error.details` 里的 `gateway_message` / `retry_after_seconds` / `integration_id`，与 §2.1.3“透传 gateway_message”自相矛盾。 | 改为 `details = dict(error.details)` 后覆盖 `operation`/`retryable`/`gateway_code`，再 `VideoError("video_status_unavailable", 502, **details)`。 |
| P0-3 | §2.2.1 测试指引 | 建议 `monkeypatch time.monotonic` 推进确认窗口会同时改动 `VideoTaskContext.created_at` / `reap()` 的 TTL 判定（`time` 是全局模块），测试可能相互污染。 | 增加模块级时钟 seam `_clock = time.monotonic`（`ark_video_service` 内部调用 `_clock()`），测试只 monkeypatch `ark_video_service._clock`；并保留“把 `NOT_FOUND_CONFIRM_WINDOW_SECONDS` 打为 0”的备选。 |
| P0-4 | §2.3.3 第 4 条 | 原稿要求 `useMaterialGeneration` 把 `notifyFailed(reason)` 改为本地化文本，但既有测试 `useMaterialGeneration.test.tsx:48` 断言 `expect(failed).toHaveBeenCalledWith('video_download_failed')`（另有第 83 行 `error: 'generation_submission_unknown'`、第 97 行 `error: 'video_wait_timeout'`）。按原稿实施会直接打破三条既有断言。 | 改为：`useMaterialGeneration` **继续存/传机器码**（`task.error`、`notifyFailed(reason)` 原样），本地化统一放在显示点 `VideoEditingInterface.tsx` 的 `onFailed`（`showError(prefix + describeVideoError(reason, t.integrations.videoGeneration))`）。既有测试条件不变。 |

### P1（已修复）

| # | 位置 | 问题 | v2 处置 |
|---|---|---|---|
| P1-1 | §2.3.3 显示点清单 | 漏了 `src/components/video/components/AiVideoModal/AiVideoModal.tsx:239`：`setSubmissionError(error instanceof Error ? error.message : …)` 会把 `router_invalid_request` / `video_status_unavailable` 等机器码直接渲染进 `role="alert"`，违反验收条件 3。 | 已加入显示点清单与文件变更表，经 `describeVideoError` 后写入 `submissionError`；`AiVideoModal.test.tsx` 直接 import 组件（非 `?raw`），新增 import 无需改测试映射。 |
| P1-2 | §2.3.3 第 6 条 | `TaskCenterButton.test.tsx` 通过 `compileComponent(buttonSource, { … })` 用**显式模块映射**编译 `TaskCenterButton.tsx`，新增 `@/lib/api/videoErrorCopy` import 若不在映射里会抛 `unmapped import`。原稿未提，实施会直接红。 | 文件变更表与测试节补上：`TaskCenterButton.test.tsx` 的 `beforeAll` 模块映射需加 `'@/lib/api/videoErrorCopy': videoErrorCopy` 一项（并传入真实的 `getTranslations('zh-CN')`）。 |
| P1-3 | §2.1.1 非 JSON 分支 | 网关 4xx 若返回 HTML/纯文本（反代错误页），`payload=None`，`code=_code_from_status` 但 `message=""`，日志行 `message=` 为空，仍无法诊断。 | 补充：`interpret_response` 对非 JSON 的失败响应带一份清洗后的短预览（`response.text()[:200]`，经 `safe_gateway_message`）作为 message 回填；成功分支不读取此文本。 |
| P1-4 | §2.1.1 同步客户端 | `SyncRouterClient._once` 在 `_log` 之后、`interpret_response` 之外还有 `if response.is_redirect: raise RouterError("router_redirect_blocked", …)`，未包进 `except RouterError` 的新日志点，3xx 被拒时无 gateway_code 日志。 | 将 `_log + try/except RouterError` 的包裹范围覆盖同步分支的 redirect 判断（即 try 包含 `is_redirect` 检查与 `interpret_response`）。 |
| P1-5 | §2.3.1 错误码表 | 后端实际还能返回 `video_artifact_retry_cooldown`（`ark_video_service.py:290`）、`invalid_model_configuration`（`credential_errors.py:139`）、`integration_load_failed`（`credential_errors.py:136`）、`provider_unavailable`（`credential_errors.py:157/159/165`）、`router_not_found`（`_CODE_TABLE` 的 `not_found → router_not_found`）、`router_models_unavailable`（`LOCAL_CODES.models_unavailable`），原表缺失。虽可被 `generationFailed` 兜底，但展示点会出现“笼统”文案而非准确原因。 | 已在错误码表补齐这 6 项（en / zh-CN 成对）。 |
| P1-6 | §2.3.2 helper 签名 | §2.3.2 的伪代码写死两个参数，§4.3 的正式签名却带 `options?: { fallbackUnknownCode?: boolean }`，两处不一致，实施会二选一漂移。 | §2.3.2 伪代码统一为三参数并给出 `fallbackUnknownCode` 语义（默认 `true`；任务中心传 `false` 保留未知文本原文）。 |
| P1-7 | §2.3.1 `video_status_unavailable` 文案 | 文案“暂时无法获取视频状态，正在重试。”在前端重试耗尽（`arkVideoPollDelay` 返回 `null`）后仍被展示，语义变成“还在重试”但实际已停止。 | 文案改为“暂时无法获取视频状态，请稍后重试。” / “Could not read the video status. Try again shortly.” |
| P1-8 | §2.3.3 第 6 条 文件归属 | “`collectActiveTasks.ts` / `TaskCenterButton.tsx`：任务中心把 `task.error` 经 `sanitizeTaskError` 原样渲染（第 104-106 行）”——第 104-106 行在 `TaskCenterButton.tsx`（`TaskRowView`），不在纯函数 `collectActiveTasks.ts`；`collectActiveTasks.ts` 不应感知 i18n（文件头注释明确 “Pure: no store access, no i18n”）。 | 明确：仅改 `TaskCenterButton.tsx` 的渲染层（`row.error` 经 helper），`collectActiveTasks.ts` 零改动、零 import。 |
| P1-9 | §2.1.2 / §3.1 | 未说明 `errors.py` 需新增 `import re`；§2.1.2 提到 `safe_log_field` 是“别名/直接复用”，但未定义，实施可能多此一举造别名。 | 明确直接调用 `safe_gateway_message`，不新建 `safe_log_field`；`errors.py` 增 `import re`。 |
| P1-10 | §2.3.3 第 1 条 | `AsyncTaskPoller.tsx` 若保留旧 `messages` 表又改用 helper，`messages` 成为未使用变量（ESLint `prefer-const` 之外还会有 unused 提示），且两套映射易漂移。 | 明确删除 `messages` 表，全部走 `describeVideoError(task.error, labels)`；`recoveryError` 渲染处也对已存字符串再过 helper（幂等：人类文本原样返回）。 |

### P2（记录，不阻塞）

| # | 位置 | 说明 |
|---|---|---|
| P2-1 | §2.1.1 | `gateway_message` 对本地构造的 RouterError（`router_redirect_blocked` / `router_bad_response`）也会带出本地 message；命名上是“gateway”但语义无害，实施时可只在 `self.code in _CODE_TABLE` 时输出，二者均可，保持测试断言 `gateway_message` 仅在网关码场景出现即可。 |
| P2-2 | §3.1 行号 | 原稿写 `assets.py::_write_body` “第 96-104 行”，实际 `_write_body` 为 87-109 行、非 200 分支 88-93 行；`_write_body` 所在模块当前没有 `logger`（需 `from app.logger import get_logger` + `logger = get_logger(__name__)`）。实现时以符号名为准，不以行号为准。 |
| P2-3 | §2.1.1 | `assets.py` 下载失败日志只记 `status/gateway_code`（不读流式响应体），符合“不额外读大文件”原则；若后续要 message，可只在 `content-type: application/json` 且 `content-length` 小于阈值时读取。 |
| P2-4 | CLAUDE.md | `i18n.ts` 已是 1.35 万行的存量特例，本次只增键不改结构；`ark_video_service.py`（313 行）、`video_adapter.py`（339 行）加改动后仍远低于 800 行阈值。新函数 `safe_gateway_message` / `describeVideoError` 均在 50 行内、纯函数、无新依赖。 |
| P2-5 | §2.2.1 | `retry_artifact=true` 分支（`ark_video_service.py:298`）内的 `_read_provider` 404 不经过确认状态机，直接以可重试 `video_status_unavailable` 抛出；`AsyncTaskPoller.recover()` 已把 `recoveryError` 经 helper 展示，行为可接受，无需额外改动。 |

## 0. 问题陈述与根因定位

本卡合并两个相关缺陷，必须一起设计、一起验收。

### 缺陷 1：网关 4xx 的 error code / message 被日志丢弃

复现日志（会话 2026-12-16）：

```text
12:34:59 Ark image generation (legacy): prompt='竖屏9:16 电视新闻演播室开场画面：…', size=1024x1024, count=1
12:35:00 skillrouter POST media/images/generations -> 400 1484ms
12:35:00 Response: 422 - 1.484s
```

`app.log` 中只有 `method/path/status/latency` 一行。网关实际响应体是 `{ "error": { "code": "…", "message": "…" } }`，但该 `code/message` 没有被任何日志语句记录。

根因在 `backend-services/basic-service/app/services/skillrouter/client.py`：

1. `_log(method, path, status, started)`（第 146-148 行）只写入 `skillrouter %s %s -> %s %.0fms`，签名里根本没有 error 信息。
2. `interpret_response(response)`（第 101-122 行）从响应体解析出 `code` 与 `message`，在 121 行构造 `RouterError` 抛出；**抛出之前没有记录**。
3. `AsyncRouterClient._once`（第 210-222 行）与 `SyncRouterClient._once`（第 264-277 行）在 221/274 行调用 `_log` 后直接 `return interpret_response(response)`，异常穿过时不再打日志。
4. `assets.py::_write_body`（第 96-104 行）对非 200 也只抛通用 `"Asset download failed."`，没有记录网关侧错误码。

同时，错误信息在响应链路中被“尽量透传”得不够：

- `RouterError.public_details()`（`errors.py` 第 76-87 行）只返回 `gateway_code`、`retryable`、`retry_after_seconds`，**不带网关 message**；
- `video_adapter.to_video_error()`（`video_adapter.py` 第 81-85 行）复制 `public_details()`，所以视频链路的 `VideoError.details` 同样没有网关 message；
- `credential_errors.video_error_response()`（第 101-108 行）固定 `message: error.code`，网关的 message 被丢弃；
- 图片链路 `ark_image_router.py` 的 `except RouterError: raise` 经 `main.py` 的 `router_error_response()` 返回 `message=error.message`，这条路径能带上 message，但 `error_details` 仍缺 `gateway_message`。

结论：必须在网关客户端这一唯一 HTTP 出口（spec §3.3 的约定）统一记录 4xx/5xx 的 `gateway_code + message + http status`，并把**经过脱敏/截断的** `gateway_message` 放进 `public_details()`，沿 `RouterError → VideoError/ErrorResponse` 透传。

### 缺陷 2：AI 视频轮询把一次瞬时 404 当终态

复现（会话 2026-12-16）：

1. `POST /api/ark-video/generate` → 202，返回 `sr_bc2ad6ae-d828-4d4e-850f-a1b8b48e4050`。
2. 12:35:24、12:35:30 两次 `GET /api/ark-video/status/sr_bc2ad6ae…` → 200，网关任务在跑。
3. 12:35:36 网关 `GET media/jobs/bc2ad6ae…` 返回 404（1141ms）。
4. `video_adapter._status_error()`（`video_adapter.py` 第 108-113 行）把 `error.code == "not_found"` 直接映射为 `VideoError("video_task_not_found", 404, operation="status", retryable=False)`。
5. `ark_video_service.get_status()`（第 306-311 行）捕获非 retryable 的 `VideoError` 后立即 `video_task_contexts.finish(ctx, "failed", error.code)` 并重新抛出；任务被判死。
6. 前端 `getArkVideoStatus` 抛出 `ApiError(404, 'video_task_not_found', 'video_task_not_found', { retryable: false })`，`arkVideoPollDelay`（`src/lib/api/arkVideo.ts` 第 144-153 行）在 `error.details?.retryable === false` 时返回 `null`，轮询立即终止。
7. 该错误码未本地化：`AsyncTaskPoller.tsx` 第 183-191 行的 `messages` 表未含 `video_task_not_found`，界面直接显示原始错误码；`useAIVideoScriptGeneration` / `useStoryboardScriptGeneration` / `useMaterialGeneration` 也把 `error.message` 或 `error_code` 原样写入界面文案。

`AsyncRouterClient.get()`（`client.py` 第 185-197 行）只对 `router_unreachable` / `upstream_timeout` / `{429, 502, 503, 504}` 做一次即时的 GET 重试；`not_found` 不在其中。设计上**不**把全局 404 加入 GET 重试（目录接口、资产下载等 404 是真实不存在），而应在“正在轮询一个刚提交成功的任务”的上下文里做**连续确认**：只有多次连续 404 且跨越最小确认窗口，才进入终态 `video_task_not_found`。

## 1. 概述（Overview）

本变更修复两条相互关联的可靠性/可诊断性问题。第一，SkillRouter 是全部 11 类 AI 能力的统一网关出口；当网关因 `unsupported_media`、`text_too_long`、`invalid_request`、`content_rejected` 等原因拒绝请求时，用户与维护者必须能在 `logs/app.log` 中看到网关返回的原始 `code` 与 `message`，并且这些信息要在受控的错误信封中尽量回传到前端。否则失败只能看到“400/422”，无法判断是哪段参数被拒，也无法区分内容审核与参数错误。第二，AI 视频生成是异步任务：提交成功后轮询状态时，网关/上游偶尔会短暂返回 404（任务创建后的读一致性延迟、路由抖动、实例切换等）。一次瞬时 404 不应把一个已经计费、仍在运行的任务永久判死。本设计把 404 视为“需要确认的可疑信号”：由后端任务上下文维护连续 404 计数与首次出现时间，配置了连续次数门槛（3 次）与时间窗口（10 秒）后才收敛为终态 `video_task_not_found`；在此之前返回可重试的 `video_status_unavailable`，让前端既有的退避重试继续工作。最后，统一为视频链路补充本地化错误文案，并对所有显示视频错误码的界面入口做映射，保证 `video_task_not_found` 等机器码不再裸奔到用户界面。

## 2. 技术设计（Technical Design）

### 2.1 缺陷 1：网关错误日志与受控透传

#### 2.1.1 统一的网关错误日志点

在 `app/services/skillrouter/client.py` 的 `AsyncRouterClient._once` 和 `SyncRouterClient._once` 中，把 `return interpret_response(response)` 改为包一层；**同步分支还要把 `if response.is_redirect: raise RouterError("router_redirect_blocked", …)` 放进同一个 `try`**，否则 3xx 被拒没有 `gateway_code=` 日志：

```python
_log(method, path, response.status_code, started)
try:
    if response.is_redirect:                     # 仅 SyncRouterClient._once
        raise RouterError("router_redirect_blocked", 502, "Gateway redirect refused.")
    return interpret_response(response)
except RouterError as error:
    _log_gateway_error(method, path, response.status_code, error)
    raise
```

其中新增 `_log_gateway_error`（清洗直接调用 `errors.safe_gateway_message`，**不**另造 `safe_log_field` 别名，避免规则漂移）：

```python
def _log_gateway_error(method: str, path: str, status: int, error: RouterError) -> None:
    logger.warning(
        "skillrouter %s %s -> %s gateway_code=%s ecliptrix_code=%s message=%s",
        method, path, status, error.code, error.error_code,
        safe_gateway_message(error.message),
    )
```

要求：

- 级别用 `WARNING`（默认 `INFO` 与 `WARNING` 都会被 `app.log` 捕获；统一告警级别便于检索）。
- 该行必须同时包含：HTTP 状态、网关原始 code（`RouterError.code`，例如 `unsupported_media`）、映射后的 Ecliptrix code（`error.error_code`，例如 `router_invalid_request`）、以及网关 message。
- `error.code` 必须是网关返回的原始 code，不能先被 `_CODE_TABLE` 映射掉；否则事后无法知道是 `text_too_long` 还是 `unsupported_media`。
- 不记录请求体、不记录请求头、不记录 `x-api-key`。
- **非 JSON 失败响应**：`interpret_response` 在 `payload` 解析失败（`ValueError`）或 `error` 字典里 `message` 为空时，把失败响应文本的前 200 字符经 `safe_gateway_message` 清洗后作为 message 回填（`error.message`），使 `message=` 不再是空值；仅对 `status >= 400` 的响应读取 `response.text()`，成功分支与 2xx 大响应不读取该文本（`response.content` 已在 `MAX_JSON_BYTES` 内，仍不额外做流式读取）。此时 `error.code` 来自 `_code_from_status`，同样按本格式记录。
- 成功响应仍只走 `_log` 的 INFO 行，不新增噪声。

`assets.py::_write_body`（第 87-109 行，非 200 分支在 88-93 行）在非 200 分支补充同样的记录：用状态码映射出 `code`（`401 authentication_error`、`404 not_found`、`429 upstream_rate_limited`、其余 `upstream_unavailable`）并 `logger.warning("skillrouter asset download failed status=%s gateway_code=%s", response.status_code, code)`。`assets.py` 目前没有模块级 `logger`，需 `from app.logger import get_logger` 并 `logger = get_logger(__name__)`。该处不解析流式响应体，避免为日志额外读取大文件；把 `code` 也传进抛出的 `RouterError` message 之外不改其他行为（抛出的 `RouterError(code, response.status_code, "Asset download failed.", …)` 保持原样）。

#### 2.1.2 敏感信息脱敏与长度限制

网关 `message` 来自外部服务，不可信任，需要统一清洗器（放在 `errors.py`，供日志、响应、视频 details 共用；`errors.py` 需新增 `import re`）：

```python
import re

def safe_gateway_message(message: Any, *, limit: int = 300) -> str:
    text = str(message or "").replace("\r", " ").replace("\n", " ").replace("\t", " ")
    text = re.sub(r"[\x00-\x1f\x7f]", " ", text)
    text = re.sub(r"\s+", " ", text).strip()
    text = re.sub(r"ar-[A-Za-z0-9_-]{6,}", "ar-***", text)
    text = re.sub(r"Bearer\s+[A-Za-z0-9._-]+", "Bearer ***", text)
    text = re.sub(r"data:[^\s]{24,}", "data:***", text)
    return text[:limit]
```

- `from_gateway()` 构造 `RouterError` 时把 `message` 改为 `safe_gateway_message(message)`（保留 300 字符上限，但先脱敏、再去换行）。
- 日志中不出现 prompt 全文；网关 message 若意外回显了正文，只保留前 300 字符且移除 data URI / key 形态。`client.py` 模块文档中“never keys, prompts or bodies”的约定继续成立：请求体和 prompt 从不写入日志，新增的只是网关服务端返回的错误摘要（受控字段）。
- 不做别名：日志（`client.py._log_gateway_error`）与响应（`from_gateway` / `public_details`）两条路径都直接调用 `safe_gateway_message`，避免漂移。

#### 2.1.3 随响应透传

1. `RouterError.public_details()` 增加白名单字段 `gateway_message`（`self.message` 已清洗；为空则不输出该键）。保留既有 `gateway_code`、`retryable`、`retry_after_seconds`、`resets_at`、`capability`、`suggest` 不变。
2. `skillrouter_router.router_error_response(error)` 继续用 `error.message` 作为外层 `message`，现在它是清洗后的网关 message；`error_details.gateway_message` 同步可用。
3. `video_adapter.to_video_error(error, operation)` 使用 `dict(error.public_details())`，自动获得 `gateway_code` 与 `gateway_message`；`video_adapter._status_error` 也走同一 helper。
4. `credential_errors.video_error_response(error)` 保持信封结构不变：`message` 仍为 `error.code`（受控错误码，不把供应商原始正文当作 message），但 `error_details` 中的 `gateway_code` / `gateway_message` 透传给前端；前端 `ApiError.details` 可读取。
5. 图片/LLM/搜索/TTS 路径：`ark_image_router.py` 已 `raise` RouterError 到应用级处理器，响应 message 自动变为清洗后的网关 message；TTS 的 `map_router_error` 已有 `provider_code` 字段不变；搜索适配器失败时使用 `error.code`，不受影响。
6. 前端 `describeRouterError` 现有逻辑：`router_invalid_request` 会把 `serverMessage` 追加到 hint；因为 `ApiError.message` 来自信封 `message`，图片/中转站设置面板可显示网关原因。视频界面则主要靠 §2.3 的本地化表展示错误码；`gateway_message` 可通过 `error_details.gateway_message` 在诊断/tooltip 中可选展示（非本次必做，但接口已提供）。

### 2.2 缺陷 2：AI 视频轮询的瞬时 404 确认机制

#### 2.2.1 后端状态机

在 `app/services/ark_video_task_context.py` 的 `VideoTaskContext` 数据类增加两个进程内字段：

```python
not_found_streak: int = 0
not_found_first_at: float | None = None
```

（`time.monotonic()` 基准，与 `created_at`、`ttl` 一致；不得写入数据库或返回给前端。）

在 `app/services/ark_video_service.py` 增加常量与辅助函数（**增加模块级时钟 seam `_clock = time.monotonic`**，所有确认窗口的计时都用 `_clock()`；测试只 monkeypatch `ark_video_service._clock`，不去改全局 `time.monotonic`，否则 `VideoTaskContexts.reap()` 的 TTL 判定会跟着漂移）：

```python
_clock = time.monotonic               # 测试 seam：单测只替换本模块的 _clock

NOT_FOUND_CONFIRM_STREAK = 3          # 连续 3 次读到 gateway not_found
NOT_FOUND_CONFIRM_WINDOW_SECONDS = 10.0  # 且从第一次 404 起至少跨过 10 秒

def _is_gateway_not_found(error: VideoError) -> bool:
    return error.details.get("gateway_code") == "not_found"

def _mark_not_found(ctx: VideoTaskContext, now: float) -> bool:
    if ctx.not_found_first_at is None:
        ctx.not_found_first_at = now
    ctx.not_found_streak += 1
    return (ctx.not_found_streak >= NOT_FOUND_CONFIRM_STREAK
            and now - ctx.not_found_first_at >= NOT_FOUND_CONFIRM_WINDOW_SECONDS)

def _clear_not_found(ctx: VideoTaskContext) -> None:
    ctx.not_found_streak = 0
    ctx.not_found_first_at = None
```

修改 `VideoTaskContexts.bind` / `finish` 等生命周期：绑定新任务时两个字段为默认 0/None；`finish` 不强制清空但任务结束后不再读取；`_apply_provider` 收到 `queued/running/succeeded/failed/timeout` 任一有效任务响应时调用 `_clear_not_found(ctx)`（在 `get_status` 读到成功响应后也清空，避免“成功一次后旧失败计数残留”）。

修改 `video_adapter._status_error(error)`：

```python
def _status_error(error: RouterError) -> Exception:
    if error.code == "router_key_missing":
        return CredentialNotConfigured(INTEGRATION)
    if error.code == "not_found":
        details = dict(error.public_details())       # gateway_code=not_found, gateway_message=...
        details.update(operation="status", integration_id=INTEGRATION, retryable=True)
        return VideoError("video_status_unavailable", 502, **details)
    return to_video_error(error, "status")
```

即：gateway 的 404 **不再直接映射为 `video_task_not_found`**，而是先变成可重试的 `video_status_unavailable`（HTTP 502，`retryable=true`，带 `gateway_code="not_found"` 与清洗后的 `gateway_message`）。`VideoTaskContexts` 的 `ctx.status` 保持 `running`。

修改 `ark_video_service.get_status()` 的读取分支（第 306-311 行；未确认分支**保留 `error.details` 中的 `gateway_message` / `retry_after_seconds` / `integration_id`**，否则与 §2.1.3 透传自相矛盾；已确认的终态也附带 `gateway_message`）：

```python
try:
    data = await _read_provider(ark_task_id, config.api_key)
except VideoError as error:
    if _is_gateway_not_found(error):
        now = _clock()
        if _mark_not_found(ctx, now):
            video_task_contexts.finish(ctx, "failed", "video_task_not_found")
            details = dict(error.details)
            details.update(operation="status", retryable=False, gateway_code="not_found")
            raise VideoError("video_task_not_found", 404, **details) from None
        # 未确认：保持 running，返回可重试状态错误，前端按既有退避继续轮询
        details = dict(error.details)
        details.update(operation="status", retryable=True, gateway_code="not_found")
        raise VideoError("video_status_unavailable", 502, **details) from None
    if not error.details.get("retryable") and error.code not in _KEEP_TASK_CODES:
        video_task_contexts.finish(ctx, "failed", error.code)
    raise
_clear_not_found(ctx)
await _apply_provider(ctx, data)
```

补充规则：

- 404 计数只针对 `video_adapter.is_router_task(task_id)`（`sr_` 前缀）的网关任务；手动 Ark 直连路径的 404 语义保持原样（`status_error()` 仍是终态 `video_task_not_found`），避免扩大变更面。实现上因为只有网关路径的 VideoError 带 `gateway_code="not_found"`，`_is_gateway_not_found` 天然满足该边界。
- 终态 `video_task_not_found` 一旦确认，`ctx.finished_at` 被设置、`ctx.status="failed"`、`ctx.error_code="video_task_not_found"`；此后再次 `get_status` 走 `ctx.status in ("failed","timeout")` 分支直接返回失败响应（与 `ctx.error_code` 一致），不再访问网关。
- 普通的非 404 错误（`router_key_invalid` 保留任务、`router_busy` retryable、`router_unreachable` retryable）逻辑不变；`_KEEP_TASK_CODES` 不变。
- `storyboard_video_queue._poll` 已对 `error.details.retryable` 做最多 3 次退避重试；本变更后瞬时 404 返回 retryable=true，队列自动继续轮询并在确认后收到终态 `video_task_not_found`（`_fail(job, code)`），无需单独改动队列逻辑；但需要补一条集成测试证明不会在第一次 404 就终止。
- 不修改 `AsyncRouterClient.get` 的 `RETRY_STATUSES`（不把 404 全局重试），因为目录、资产、搜索等 404 是真实终态；确认语义属于任务上下文，不属于通用 HTTP 客户端。

#### 2.2.2 前端轮询配合

`arkVideoPollDelay(error, failures)` 不需要改语义：

- 瞬时 404 阶段后端返回 HTTP 502 `video_status_unavailable`、`error_details.retryable=true`，因此前端返回 `[5000, 10000, 20000][failures-1]` 继续轮询；
- 确认后的终态返回 HTTP 404 `video_task_not_found`、`retryable=false`，`arkVideoPollDelay` 返回 `null` 停止；`useAIVideoScriptGeneration` / `useStoryboardScriptGeneration` / `useMaterialGeneration` / `AsyncTaskPoller` 进入失败态。
- 时序（5 秒常规间隔）：第 1 次 404 t=0（streak=1，retryable）；第 2 次 t=5s（streak=2，retryable）；第 3 次 t=15s（streak=3 且 15s≥10s）→ 终态 404。满足“不因一次瞬时 404 立即判死，只有确认才进入终态”。
- 若网关在确认前恢复运行，`_read_provider` 成功 → `_clear_not_found(ctx)`，任务继续，无副作用；`--retry_artifact` / `recover` 路径读取到 `ctx.status="failed"` 时由现有逻辑处理。

### 2.3 错误码本地化

#### 2.3.1 i18n 结构

现状（`src/lib/i18n.ts:3615-3616`）是**单个联合 Record**：

```ts
videoGeneration: Record<'modelLabel' | 'loading' | … | 'retryFailed', string>;
```

不能在里面直接加一个 `errorCodes: Record<string, string>` 键（Record 的成员值类型是 `string`，放对象会类型报错）。改为**交叉类型**：

```ts
videoGeneration: Record<'modelLabel' | 'loading' | … | 'retryFailed', string> & {
  errorCodes: Record<string, string>;
};
```

`translations` 声明为 `Record<string, Translations>`（`i18n.ts:4211`），因此 en 与 zh-CN 两个 locale 都必须同时提供 `errorCodes`，缺一即 `npm run type-check` 失败；`integrationsContract.test.ts` 另外强制 en/zh key 集合完全一致。

在 `translations.en.integrations.videoGeneration.errorCodes` 与 `translations['zh-CN'].integrations.videoGeneration.errorCodes` 同时补全以下键（两 locale 一一对应）：

| 错误码 | zh-CN 文案（示例） | en 文案（示例） |
|---|---|---|
| `video_task_not_found` | 视频任务不存在或已过期，请重新生成。 | The video task could not be found. Please generate it again. |
| `video_task_expired` | 视频任务已超时失效，请重新生成。 | The video task expired. Please generate it again. |
| `video_status_unavailable` | 暂时无法获取视频状态，请稍后重试。 | Could not read the video status. Try again shortly. |
| `video_generation_failed` | 视频生成失败。 | Video generation failed. |
| `video_download_failed` | 视频下载失败，可重新获取同一任务。 | The video could not be downloaded. You can retrieve the same task again. |
| `invalid_video_artifact` | 下载的视频未通过校验，可重新获取同一任务。 | The downloaded video failed validation. You can retrieve the same task again. |
| `video_cache_failed` | 视频未能保存到本地素材库，可重新获取同一任务。 | The video could not be saved to the local library. You can retrieve the same task again. |
| `video_wait_timeout` | 本地已停止等待，服务商任务可能仍在运行。 | Local waiting has stopped. The provider task may still be running. |
| `generation_submission_unknown` | 提交结果未知，任务可能已被受理，请勿重复提交。 | The submission result is unknown. Do not submit again automatically. |
| `video_configuration_changed` | 视频设置已变化，请重新确认后生成。 | Video settings changed. Check the model, then generate again. |
| `router_key_invalid` | 中转站 Key 无效或已被撤销。 | The relay key is invalid or revoked. |
| `router_capability_denied` | 当前账号无法使用该能力。 | This account cannot use that capability. |
| `router_capability_unavailable` | 中转站暂未开通该能力。 | The relay has not enabled that capability. |
| `router_quota_exceeded` | 今日额度已用完。 | Today's quota is used up. |
| `router_busy` | 中转站繁忙，请稍后重试。 | The relay is busy. Try again shortly. |
| `content_rejected` | 内容被拒绝，请修改提示词后重试。 | Content was rejected. Edit the prompt and try again. |
| `router_invalid_request` | 请求不符合要求，请调整参数后重试。 | The request was not accepted. Adjust it and try again. |
| `router_upstream_error` | 中转站上游暂时不可用，请稍后重试。 | The relay's upstream is temporarily unavailable. |
| `router_unreachable` | 无法连接中转站，请检查网络。 | Cannot reach the relay. Check your connection. |
| `credential_not_configured` | 尚未配置所需凭证。 | The required credential is not configured. |
| `provider_authentication` | 视频鉴权失败，请检查凭证和模型权限。 | Video authentication failed. Check the key and model permissions. |
| `provider_rate_limited` | 请求过于频繁，请稍后重试。 | Too many requests. Try again later. |
| `provider_validation` | 请求参数未通过校验。 | The request parameters were rejected. |
| `provider_error` | 视频服务暂时出错，请稍后重试。 | The video service returned an error. Try again later. |
| `provider_unavailable` | 当前视频服务或模型不可用，请检查模型配置。 | The video service or model is unavailable. Check the model configuration. |
| `invalid_provider_response` | 视频服务返回了无法识别的响应。 | The video service returned an invalid response. |
| `video_parameters_unsupported` | 当前模型不支持所选参数。 | The selected model does not support these parameters. |
| `storyboard_job_not_found` | 分镜视频任务不存在。 | The storyboard video job could not be found. |
| `video_task_capacity` | 视频任务数量已达上限，请稍后重试。 | Too many video tasks. Try again later. |
| `video_wait_cancelled` | 视频等待已取消。 | Waiting for the video was cancelled. |
| `video_artifact_retry_cooldown` | 请稍候再重新获取该视频。 | Wait a moment before retrieving the video again. |
| `invalid_model_configuration` | 视频模型配置无效，请检查模型与自定义端点。 | The video model configuration is invalid. Check the model and endpoint. |
| `integration_load_failed` | 本地凭证加载失败，请修复本地数据库后重启。 | Local credentials could not be loaded. Repair the database and restart. |
| `router_not_found` | 请求的资源不存在。 | The requested resource was not found. |
| `router_models_unavailable` | 暂时无法读取模型目录，请稍后重试。 | The model catalogue is unavailable. Try again shortly. |

（真实实现时文案可微调，但两 locale 必须键齐全、非空，且必须覆盖后端实际会返回的全部 `VideoError.code` 与 `RouterError.error_code`。上面 6 个新增项对应源码中实际存在的码：`video_artifact_retry_cooldown`（`ark_video_service.py:290`）、`invalid_model_configuration` / `integration_load_failed` / `provider_unavailable`（`credential_errors.py`）、`router_not_found`（`errors.py:_CODE_TABLE` 的 `not_found → router_not_found`）、`router_models_unavailable`（`errors.py:LOCAL_CODES`）。）

#### 2.3.2 统一映射 helper

新建 `src/lib/api/videoErrorCopy.ts`（签名与 §4.3 一致；`fallbackUnknownCode` 默认 `true`，任务中心传 `false`）：

```ts
export interface VideoErrorCopySource {
  errorCodes: Record<string, string>;
  generationFailed: string;
}

export function describeVideoError(
  value: string | null | undefined,
  copy: VideoErrorCopySource,
  options?: { fallbackUnknownCode?: boolean },
): string {
  if (!value) return copy.generationFailed;
  const code = value.trim();
  const mapped = copy.errorCodes[code];
  if (mapped) return mapped;
  // 已知句式/人类可读文本原样显示；机器码形态（全小写+下划线）默认降级为通用文案，绝不裸显
  if (/^[a-z][a-z0-9_]*$/.test(code)) {
    return options?.fallbackUnknownCode === false ? code : copy.generationFailed;
  }
  return code;
}
```

- `copy` 即 `t.integrations.videoGeneration`（类型扩展 `errorCodes`）。
- 同时处理既有 `error_code` 与 `error.message`（很多路径把 `ApiError.message` 直接设为 `error_code`，例如 `video_error_response` 的 `message: error.code`）。
- 未知机器码默认不显示原始码，降级为 `generationFailed`；这是“界面不再直接显示原始错误码”的兜底保障。任务中心（需要保留非视频通用任务错误的原文，如既有测试里的 `boom`）传 `{ fallbackUnknownCode: false }`。
- 不引入新依赖，纯函数，便于单测和前后端/多组件复用。
- 幂等：已映射过的本地化文本（含空格/中文）再次传入时原样返回，因此显示层对旧持久化数据再包一层是安全的。

#### 2.3.3 显示点全面接线

以下每个把错误码写入界面文本的位置都必须改为 `describeVideoError(...)`：

1. `src/components/video/components/AsyncTaskPoller.tsx`：
   - **删除**第 183-191 行的 `messages` 表（保留会成为未使用变量且与 helper 双轨漂移），改为渲染 `<p>` 时直接 `describeVideoError(task.error, labels)`；`recoveryError` 渲染处（第 197 行）对已存字符串再过 helper（幂等）；`task.error` 存储值本身仍保持机器码（因为第 199 行的重试按钮判断 `['video_download_failed', ...].includes(task.error)` 依赖原子码）。
   - `catch` 分支第 157 行 `store.updateTask(..., error: error instanceof Error ? error.message : 'video_status_unavailable')` 仍保存机器码；显示层负责本地化。
   - `recover()` catch 第 120 行把 `error.message` 写入 `recoveryError` 前先经 helper（`describeVideoError(error instanceof Error ? error.message : labels.retryFailed, labels)`）。
2. `src/components/video/hooks/useAIVideoScriptGeneration.ts`：
   - 第 102 行 `fail(error instanceof ApiError ? error.message : copy.loadFailed)` 与第 97 行 `result.status === 'failed'` 的 `result.error || result.error_code`：改为在设置 `generationError` 前调用 `describeVideoError(code, copy)`；`generationStatus` / `arkTaskId` 等内部逻辑不变（测试里比对 `copy.waitTimeout` 的既有断言不变）。
   - 提交异常分支（第 177-180 行）的 `error.message` 同样经 helper（`generation_submission_unknown` 等仍是 `copy.submissionUnknown` / `copy.configurationChanged` 的既有分支优先）。
3. `src/components/video/hooks/useStoryboardScriptGeneration.ts`：
   - 第 157 行 `fail(result.error || result.error_code || copy.unsupported)`、第 165 行 `fail(error instanceof ApiError ? error.message : copy.loadFailed)` 改为 helper 输出的本地化文本；`updateCandidate`（第 111 行 `generationError: … patch.error`）与 `generationError` 在写入前映射。现有状态是文本，不参与重试判断（既有测试第 55、72 行断言 `submissionUnknown` 文本，`copy.submissionUnknown` 分支不受影响）。
4. `src/components/video/hooks/materialManagement/useMaterialGeneration.ts`：**不改机器码的存储与回调语义**——`task.error`、`fail(reason)`、`notifyFailed(reason)`（第 154-155 行提交失败、第 201 行 `fail(status.error_code || status.error || …)`、第 208 行 catch `fail(error.message)`）**继续原样传机器码/原文**（既有测试 `useMaterialGeneration.test.tsx:48` 断言 `expect(failed).toHaveBeenCalledWith('video_download_failed')`，另有第 83、97 行的 `error: 'generation_submission_unknown'` / `'video_wait_timeout'` 断言，全部必须保持）。本地化放在**显示点** `src/components/video/VideoEditingInterface.tsx` 第 1252-1258 行 `onFailed: reason => showError(prefix + describeVideoError(reason, t.integrations.videoGeneration))`。
5. `src/components/video/components/AIVideoScriptTab/AIVideoScriptTab.tsx` 第 378 行 `generationFailed: {segment.generationError}` 与 `StoryboardSegmentCard.tsx` 第 286-287 行：hook 已转为本地化文本，但为防御旧持久化数据里的原始码，显示时再包一层 `describeVideoError`（幂等）。
6. `src/components/video/workbench/TaskCenterButton.tsx`：渲染 `row.error` 时（第 104-106 行）用 `describeVideoError(row.error ?? '', t.integrations.videoGeneration, { fallbackUnknownCode: false })`。**只改 `TaskCenterButton.tsx`**；`collectActiveTasks.ts` 零改动、零 i18n import（文件头注释明确 “Pure: no store access, no i18n”，`collectActiveTasks.test.ts` 的 `boom` / `render failed` 等断言全部保持）。
   - 测试注意：`TaskCenterButton.test.tsx` 用 `compileComponent(buttonSource, { … })` 显式模块映射编译组件源码；新增的 `@/lib/api/videoErrorCopy` import 必须加入该映射（`'@/lib/api/videoErrorCopy': videoErrorCopy`，并传真实的 `getTranslations('zh-CN')` 作为 `localeContextModule` 的取值），否则 `compileComponent` 会抛 `unmapped import @/lib/api/videoErrorCopy`。
7. `src/components/video/components/AiVideoModal/AiVideoModal.tsx` 第 236-239 行：`setSubmissionError(error instanceof Error ? error.message : …)` 改为经 `describeVideoError` 映射后再写入（409 → `copy.configurationChanged` 分支保持）；`submissionError` 渲染在 `role="alert"`（第 265 行）。`AiVideoModal.test.tsx` 直接 `import AiVideoModal`，新增 import 无需改测试映射。

#### 2.3.4 死键检查

`noDeadI18nKeys.test.ts` 与 `docs/plans/audit-261202-ui-coherence/scripts/scan_dead_i18n_keys.py` 要求新增 i18n 键有真实渲染路径。实现时：

- `describeVideoError` 中通过 `copy.errorCodes[code]` 读取（`errorCodes` 是带 `[` 的 computed namespace，扫描器 D3 规则可识别，报告 `live`/不报死键）；
- `integrationsContract.test.ts` 的 en/zh 对称断言覆盖 `translations.integrations`（`errorCodes` 位于其下）；
- 不得只加 `expect(t.integrations.videoGeneration.errorCodes.x).toBeTruthy()` 之类“存在性测试”而不接线；每个 key 要在 helper 的测试中验证解析到文案，且在真实组件渲染测试中至少断言 `video_task_not_found` 不在 DOM。

## 3. 文件 / 模块变更计划

### 3.1 后端

| 文件 | 变更意图 |
|---|---|
| `backend-services/basic-service/app/services/skillrouter/errors.py` | 新增 `import re` 与 `safe_gateway_message()`；`from_gateway` 清洗 message；`public_details()` 增加 `gateway_message`（为空省略）。 |
| `backend-services/basic-service/app/services/skillrouter/client.py` | 新增 `_log_gateway_error`；Async/Sync `_once` 的 `_log` 之后包 `try/except RouterError`（Sync 的 `is_redirect` 检查亦在 try 内）；`interpret_response` 对非 JSON 4xx 回填清洗后的短文本预览；保持 `_log` 行格式兼容。 |
| `backend-services/basic-service/app/services/skillrouter/assets.py` | 增加 `from app.logger import get_logger` 与模块 `logger`；非 200 下载响应（`_write_body` 第 88-93 行）记录 status/gateway_code 告警，不读取额外大响应体。 |
| `backend-services/basic-service/app/services/skillrouter/video_adapter.py` | `_status_error` 不再把 `not_found` 映射为终态；返回可重试 `video_status_unavailable` 并带 `gateway_code="not_found"` / `gateway_message`。 |
| `backend-services/basic-service/app/services/ark_video_task_context.py` | `VideoTaskContext` 增加 `not_found_streak`、`not_found_first_at` 字段。 |
| `backend-services/basic-service/app/services/ark_video_service.py` | 增加 `_clock` seam、确认常量与辅助函数；`get_status` 对网关 404 做连续确认并在成功读取时清零；终态才 finish `video_task_not_found`；未确认分支保留 `error.details`（含 `gateway_message`）。 |
| `backend-services/basic-service/tests/test_skillrouter_client.py` | 4xx 日志断言（含 code/message、不含密钥/换行截断）、非 JSON 4xx 预览、`public_details` 的 `gateway_message` 断言。 |
| `backend-services/basic-service/tests/test_skillrouter_video.py` | 单次 404 可重试且任务存活、连续 3 次且跨窗口后终态（monkeypatch `ark_video_service._clock`）、恢复后清零、响应 details 含 `gateway_code=not_found` 与 `gateway_message`。 |
| `backend-services/basic-service/tests/test_ark_video_lifecycle.py` | （若需要）确认任务状态读取的既有行为不被破坏；如不涉及可不改。 |

### 3.2 前端

| 文件 | 变更意图 |
|---|---|
| `src/lib/i18n.ts` | `Translations.integrations.videoGeneration` 改为交叉类型 `Record<…, string> & { errorCodes: Record<string, string> }`；en 与 zh-CN 补齐 §2.3.1 全部错误码文案（含 6 个新增项）。 |
| `src/lib/api/videoErrorCopy.ts`（新建） | `VideoErrorCopySource` + `describeVideoError(value, copy, options?)` 统一错误码→本地化文案，未知机器码默认兜底，支持 `fallbackUnknownCode: false`。 |
| `src/components/video/components/AsyncTaskPoller.tsx` | 删除 `messages` 表；失败提示与 `recoveryError` 改用 `describeVideoError`；保留机器码用于重试按钮判断。 |
| `src/components/video/hooks/useAIVideoScriptGeneration.ts` | 轮询失败、结果失败、提交异常写入界面前经 helper；内部状态不变。 |
| `src/components/video/hooks/useStoryboardScriptGeneration.ts` | 分镜轮询失败/提交失败文案经 helper（含 `updateCandidate` 的 `generationError`）。 |
| `src/components/video/hooks/materialManagement/useMaterialGeneration.ts` | **不改**：继续存/传机器码（`task.error`、`notifyFailed`），既有断言保持不变；本地化在 `VideoEditingInterface.onFailed` 显示点做。 |
| `src/components/video/components/AiVideoModal/AiVideoModal.tsx` | 第 239 行 `submissionError` 经 `describeVideoError` 映射后写入（409 分支保持）。 |
| `src/components/video/components/AIVideoScriptTab/AIVideoScriptTab.tsx` | `generationError` 显示处（第 378 行）防御性经 helper（兼容旧持久化数据）。 |
| `src/components/video/components/StoryboardScriptTab/StoryboardSegmentCard.tsx` | 同上，第 286-287 行失败/超时提示经 helper。 |
| `src/components/video/workbench/TaskCenterButton.tsx` | 渲染 `row.error` 时 `describeVideoError(row.error, t.integrations.videoGeneration, { fallbackUnknownCode: false })`，已知视频码本地化、未知文本保持原样。 |
| `src/components/video/VideoEditingInterface.tsx` | 第 1252-1258 行 `onFailed` 的 reason 经 helper 后再 `showError`。 |
| `src/lib/api/__tests__/arkVideo.test.ts` 或 `src/lib/api/__tests__/videoErrorCopy.test.ts`（新建） | 覆盖 helper：已知码双 locale、未知机器码、`fallbackUnknownCode: false`、人类文本、空值。 |
| `src/components/video/components/__tests__/AsyncTaskPoller.aiVideo.test.tsx` | 断言 `video_task_not_found` 任务显示本地化中文而非原始码；瞬时 retryable 404 会继续轮询。 |
| `src/components/video/hooks/__tests__/useAIVideoScriptGeneration.test.tsx` | 轮询收到可重试 404 → `arkVideoPollDelay` 重试；终态后 `generationError` 为本地化文案。 |
| `src/components/video/hooks/__tests__/useStoryboardScriptGeneration.test.tsx` | 同上（分镜候选路径）。 |
| `src/components/video/workbench/__tests__/TaskCenterButton.test.tsx` | `beforeAll` 的 `compileComponent` 模块映射新增 `'@/lib/api/videoErrorCopy': videoErrorCopy`（否则 `unmapped import`）；可补一条已知视频码渲染断言。 |
| `src/components/video/components/AiVideoModal/__tests__/AiVideoModal.test.tsx` | 直接 import 组件，无需改映射；可补一条 `video_status_unavailable` → 本地化文案断言。 |
| `src/lib/api/__tests__/integrationsContract.test.ts` | 已有 en/zh key 对称测试自动覆盖；确保新增键不破坏；无需改逻辑，除非新增断言。 |

> 约束提醒：本节点（规划）不修改上述源码，实施节点按本表执行。

## 4. 接口设计

### 4.1 后端 HTTP 错误信封

**RouterError（图片 / LLM / 搜索 / TTS / 中转站设置）**：响应结构保持不变：

```json
{
  "success": false,
  "message": "unsupported media type in size 1024x1024",
  "error_code": "router_invalid_request",
  "error_details": {
    "gateway_code": "unsupported_media",
    "gateway_message": "unsupported media type in size 1024x1024",
    "retryable": false
  }
}
```

- `error_code` 仍是 Ecliptrix 稳定码（`_CODE_TABLE` 映射结果，永不重命名）。
- `gateway_code` 是网关原始码，可用于事后诊断。
- `gateway_message` 为清洗后（≤300 字符、单行、脱敏）的网关消息；为空时省略。

**VideoError（视频提交 / 状态）**：`video_error_response` 结构不变：

```json
{
  "success": false,
  "message": "video_status_unavailable",
  "error_code": "video_status_unavailable",
  "error_details": {
    "retryable": true,
    "operation": "status",
    "gateway_code": "not_found",
    "gateway_message": "job not found"
  }
}
```

瞬时 404 阶段返回 HTTP 502 + `retryable=true`；确认终态后返回：

```json
{
  "success": false,
  "message": "video_task_not_found",
  "error_code": "video_task_not_found",
  "error_details": {
    "retryable": false,
    "operation": "status",
    "gateway_code": "not_found"
  }
}
```

HTTP 状态码 404；`GET /api/ark-video/status/{task_id}` 由 `ark_video_router.get_video_status` 捕获 VideoError 后经 `generation_error_response` 输出。Next BFF（`src/app/api/ark-video/status/[taskId]/route.ts`）透传状态码与信封，无需修改。

### 4.2 日志契约

新增日志行（`logger.warning(...)`，经 `app/logger.py` 的 file formatter 输出为 `%(asctime)s - %(name)s - %(levelname)s - %(funcName)s:%(lineno)d - %(message)s`，写入 `logs/app.log` 与 stdout）：

```text
2026-12-16 12:35:00 - app.services.skillrouter.client - WARNING - _once:224 - skillrouter POST media/images/generations -> 400 gateway_code=unsupported_media ecliptrix_code=router_invalid_request message=unsupported media type in size 1024x1024
```

- 检索关键字：`gateway_code=`、`ecliptrix_code=`、`skillrouter POST`（`message=` 为网关消息前缀）。
- 日志中禁止出现：`x-api-key` 值、`ar-…` 明文、请求 JSON body、base64/data URI 原文（均已由 `safe_gateway_message` 脱敏，且请求体从不记录）。
- `AsyncRouterClient` / `SyncRouterClient` 两条出口、`assets.py` 下载异常都遵守该契约。

### 4.3 前端 API

```ts
// src/lib/api/videoErrorCopy.ts
export interface VideoErrorCopySource {
  errorCodes: Record<string, string>;
  generationFailed: string;
}
export function describeVideoError(
  value: string | null | undefined,
  copy: VideoErrorCopySource,
  options?: { fallbackUnknownCode?: boolean }, // 默认 true；任务中心传 false 保留非视频未知文本
): string;
```

示例：

```ts
describeVideoError('video_task_not_found', t.integrations.videoGeneration)
// zh-CN → '视频任务不存在或已过期，请重新生成。'
// en    → 'The video task could not be found. Please generate it again.'
describeVideoError('some_unknown_code', t.integrations.videoGeneration)
// → t.integrations.videoGeneration.generationFailed
describeVideoError('下载失败', t.integrations.videoGeneration)
// → '下载失败'（人类文本原样返回）
```

## 5. 数据模型

### 5.1 后端内存状态（`VideoTaskContext`）

| 字段 | 类型 | 默认 | 含义 | 重置时机 |
|---|---|---|---|---|
| `not_found_streak` | `int` | `0` | 连续网关 `not_found` 次数 | 任意成功读取 / `_apply_provider` 有效响应 / 新任务 |
| `not_found_first_at` | `float \| None` | `None` | 本轮连续 404 首次出现的 `time.monotonic()` | 同上 |

不改变数据库 schema，无迁移。`VideoTaskContexts._remove` 随 context 销毁自然清理。

### 5.2 前端 i18n 数据形状

```ts
translations.en.integrations.videoGeneration.errorCodes: Record<string, string>
translations['zh-CN'].integrations.videoGeneration.errorCodes: Record<string, string>
```

键集合必须一致（由现有 `integrationsContract.test.ts` 第 84-91 行强制）。新增 helper 不存储任何状态（纯函数）。

## 6. 测试与验收标准

### 6.1 后端测试（pytest，于 `backend-services/basic-service` 下运行）

1. **日志记录测试**（`tests/test_skillrouter_client.py`，用 `caplog` + `fake_gateway` 或 `httpx.MockTransport`）：
   - 构造网关响应 400 `{ "error": { "code": "unsupported_media", "message": "size 1024x1024 not supported" } }`，调用 `AsyncRouterClient().post("media/images/generations", {...})` 抛 `RouterError`；断言 `caplog.text` 含 `gateway_code=unsupported_media`、`ecliptrix_code=router_invalid_request`、`message=size 1024x1024 not supported`；断言不出现 `fake_gateway.api_key`。
   - 同样覆盖 `SyncRouterClient().get(...)` / `post(...)` 的 4xx 日志（可复用 fake gateway）；并覆盖 `SyncRouterClient` 遇到 302 被拒（`router_redirect_blocked`）时也有 `gateway_code=` 日志。
   - 构造 message 含换行、`ar-…`、300+ 字符，断言日志单行、脱敏、截断。
   - 构造非 JSON 4xx（`text/html` 响应，或 `httpx.MockTransport` 返回纯文本）断言 `message=` 带清洗后的短预览且非空。
2. **透传测试**：
   - `RouterError("unsupported_media", 400, "size 1024x1024 not supported").public_details()` 含 `gateway_code` / `gateway_message`。
   - 经 `router_error_response` 的 `message` 与 `error_details.gateway_message` 正确；经 `video_adapter.to_video_error` / `video_error_response` 的 `error_details.gateway_message` 正确。
3. **视频瞬时 404 测试**（`tests/test_skillrouter_video.py`，真实 fake gateway HTTP）：
   - `test_single_gateway_404_is_retryable_and_keeps_task_running`：提交成功后 `fake_gateway.fail("GET", "/api/v1/media/jobs/job1", 404, "not_found")`；第一次 `service.get_status(submission.task_id)` 抛 `VideoError`，断言 `code == "video_status_unavailable"`、`status_code == 502`、`details["retryable"] is True`、`details["gateway_code"] == "not_found"`、`details.get("gateway_message")` 存在（fake gateway 的 `_error` 会把 message 填为 code，故为 `"not_found"`）；`ctx = service.video_task_contexts.by_task(...)` 断言 `ctx.finished_at is None`、`ctx.status == "running"`、`ctx.not_found_streak == 1`；`fake_gateway.count("GET", job path) == 1`。
   - `test_consecutive_404_after_window_is_terminal`：monkeypatch `ark_video_service._clock`（模块级 seam，**不要** monkeypatch 全局 `time.monotonic`）推进 ≥10s，或用 `monkeypatch.setattr(service, "NOT_FOUND_CONFIRM_WINDOW_SECONDS", 0.0)` 后连续 3 次 `get_status`：前两次抛 `video_status_unavailable`（retryable=True），第三次抛 `VideoError code=="video_task_not_found"`、`status_code==404`、`details["retryable"] is False`，且 `ctx.status=="failed"`、`ctx.error_code=="video_task_not_found"`；后续 `get_status` 不再请求网关并返回 failed 响应（`ctx.status in ("failed","timeout")` 分支）。
   - `test_404_then_running_resets_confirmation`：一次 404 后移除 `fake_gateway.failures`，下一次 `get_status` 成功返回 running；断言 `ctx.not_found_streak == 0`、`ctx.not_found_first_at is None`，任务不失败。
   - `test_poll_timeout_storyboard_transient_404_survives_first_check`（或等价队列测试）：分镜队列遇到首次 404 不会 `_fail(job, "video_task_not_found")`（`storyboard_video_queue._poll` 对 `details.retryable` 为真最多重试 3 次）。
   - `tests/test_ark_api_modes.py::test_status_error_mapping` 保持通过（手动 Ark `status_error(404)` 仍是终态 `video_task_not_found`——这是**直连**路径，与网关路径互不影响）。
4. **既有回归**：`pytest tests/test_skillrouter_client.py tests/test_skillrouter_video.py tests/test_ark_video_lifecycle.py tests/test_ark_api_modes.py -q` 全绿；`test_definitive_refusals_keep_their_mapped_codes` 中 POST 4xx 映射不变（仅 status 读的 404 语义改变）。
5. **日志安全回归**：`tests/test_skillrouter_config.py::test_status_and_update_round_trip_is_zero_secret` 等零密钥断言保持通过。

### 6.2 前端测试（Vitest）

1. `describeVideoError` 单测：
   - 对 `video_task_not_found`、`generation_submission_unknown`、`video_status_unavailable` 在 `translations.en` 与 `translations['zh-CN']` 都返回非空本地化文案，且 `zh-CN` 结果不等于原始码；
   - 未知机器码（如 `brand_new_code`）在默认模式下返回 `generationFailed`；`fallbackUnknownCode: false` 时返回原串（任务中心行为）；
   - 人类文本（含空格/中文）原样返回；空值返回 `generationFailed`。
2. `AsyncTaskPoller.aiVideo.test.tsx`：
   - 构造 `task.error = 'video_task_not_found'` 的失败任务，渲染后 `role="alert"` 的 `textContent` 包含中文文案且不包含 `video_task_not_found`。
   - 模拟 `getArkVideoStatus` 先拒绝 `new ApiError(502,'video_status_unavailable','video_status_unavailable',{retryable:true,gateway_code:'not_found'})` 多次后返回 ready 或最终失败：断言查询次数 > 1（不是一次即判死），最终失败时显示本地化文案。
3. `useAIVideoScriptGeneration.test.tsx` / `useStoryboardScriptGeneration.test.tsx`：把原有“非可重试错误只查一次”的用例保留（`provider_authentication` 仍立即失败），新增可重试 404 用例（可重试时继续查，重试上限后失败且 `generationError` 为本地化文本而非 `video_task_not_found`）。
4. `useMaterialGeneration.test.tsx`：**不改既有断言**（第 48 行 `failed` 收到 `'video_download_failed'`、第 83/97 行的机器码断言必须继续绿），证明存储/回调层仍传机器码。
5. `TaskCenterButton.test.tsx`：`beforeAll` 模块映射补 `'@/lib/api/videoErrorCopy': videoErrorCopy`；补一条已知视频码（如 `video_task_not_found`）在 popover 中显示本地化文案的断言，并保留 `boom`/`render failed` 等未知文本原文断言。
6. `AiVideoModal.test.tsx`：补一条 `onConfirm` 抛出 `new ApiError(502, 'video_status_unavailable', 'video_status_unavailable', { retryable: true })` 时 `role="alert"` 显示本地化文案、不含原始码的断言。
7. 现有回归：`npx vitest run src/lib/api/__tests__/arkVideo.test.ts src/lib/api/__tests__/integrationsContract.test.ts src/components/video/components/__tests__/AsyncTaskPoller.aiVideo.test.tsx src/components/video/components/AiVideoModal/__tests__/AiVideoModal.test.tsx src/components/video/hooks/__tests__/useAIVideoScriptGeneration.test.tsx src/components/video/hooks/__tests__/useStoryboardScriptGeneration.test.tsx src/components/video/hooks/materialManagement/__tests__/useMaterialGeneration.test.tsx src/components/video/workbench/__tests__/collectActiveTasks.test.ts src/components/video/workbench/__tests__/TaskCenterButton.test.tsx src/lib/__tests__/noDeadI18nKeys.test.ts` 全绿。
8. `npm run type-check` 通过（`Translations` 接口新增 `errorCodes` 后所有 locale 必须满足）。
9. 死键棘轮：`npx vitest run src/lib/__tests__/noDeadI18nKeys.test.ts`（`scan_dead_i18n_keys.py` 同口径）必须仍为 baseline 124 且 `added == []`；`errorCodes` 经 `copy.errorCodes[code]` 读取会被算作 computed namespace，不新增死键。

### 6.3 验收条件对应

| 验收条件 | 实现 | 证据 |
|---|---|---|
| 网关返回 4xx 时 error code 与 message 必须出现在后端日志中，并尽量随响应透传 | §2.1 `_log_gateway_error` + `safe_gateway_message` + `public_details().gateway_message`；`video_adapter.to_video_error` 自动携带 | 后端 caplog 测试断言 `gateway_code=`/`message=`；`router_error_response` 测试断言 `gateway_message` |
| AI 视频轮询遇到一次瞬时 404 不得立即判死，应保持重试；只有确认任务不存在才终态 `video_task_not_found` | §2.2 `_status_error` 返回 retryable `video_status_unavailable(gateway_code=not_found)`；`VideoTaskContext` 连续 3 次 + ≥10s 确认后 finish `video_task_not_found`；前端既有 `arkVideoPollDelay` 重试 | 后端单次 404 测试 ctx 仍 running；三次确认测试终态 404；前端重试用例 |
| `video_task_not_found` 等错误码需有本地化文案，界面不再直接显示原始错误码 | §2.3 `errorCodes`（en/zh）+ `describeVideoError` + 全部显示点接线 | Vitest 中 `video_task_not_found` 渲染文本为中文/英文、不出现原始码；`integrationsContract` 对称与 `noDeadI18nKeys` 通过 |

### 6.4 手工验证（可选，实施后）

1. 在后端日志中人为触发一次图片 4xx（如用不支持的 size），`grep "gateway_code=" logs/app.log` 应看到具体 code 与 message。
2. 用 fake gateway 或临时把某任务的 GET job 设为 404 一次后恢复，前端视频任务不应失败；连续 404 超过确认门槛后应显示本地化“视频任务不存在或已过期”，而非 `video_task_not_found`。

## 7. 风险与缓解

| 风险 | 影响 | 缓解 |
|---|---|---|
| 网关 message 可能回显用户 prompt，违反“日志不含 prompt”约定 | 隐私/日志噪音 | `safe_gateway_message` 去控制字符、截断 300、脱敏 `ar-`/Bearer/data URI；请求体仍从不记录；测试覆盖换行与密钥脱敏。 |
| 404 确认粒度不够导致真的死任务 | 任务失败 | 连续 3 次 + 10s 窗口双门槛；成功读取立即清零；只在网关 `sr_` 任务启用，手动 Ark 路径不受影响。 |
| 前端 `arkVideoPollDelay` 的 `failures > 3` 上限导致确认前就被前端判失败 | 任务停等但显示 `video_status_unavailable` | 3 次门槛 + 10s 窗口与 5s/10s/20s 退避对齐：第 3 次（t≈15s）后端即返回终态；若网络抖动导致第 4 次才到上限，至少显示可重试状态文案而非误报 `video_task_not_found`。 |
| 既有测试断言 `error.value.code == "video_task_not_found"` 可能在实施时被遗漏 | 回归 | 实施时全局搜索 `video_task_not_found`（后端仅 `video_adapter` 与 `ark_video_service` 两处；手动直连的 `status_error(404)` 仍保留 `video_task_not_found`，`tests/test_ark_api_modes.py::test_status_error_mapping` 必须继续绿），按 §6.1 更新/新增测试。 |
| 既有前/后端测试与新逻辑冲突（v2 已识别 4 处） | CI 红 | ① `useMaterialGeneration.test.tsx:48/83/97` → 存储层不改、只在显示点映射（P0-4）；② `TaskCenterButton.test.tsx` 的 `compileComponent` 模块映射需加 `@/lib/api/videoErrorCopy`（P1-2）；③ `TaskCenterButton` 用 `fallbackUnknownCode:false` 保住 `boom`/`render failed` 原文（§2.3.3-6）；④ `test_skillrouter_video.py` / `test_ark_api_modes.py` 各自覆盖网关语义与直连语义，互不替换。 |
| i18n 新增键触发死键棘轮或 en/zh 不对称 | CI 失败 | `errorCodes` 通过 computed namespace 被扫描器识别；en/zh 同批补齐；`integrationsContract` 与 `noDeadI18nKeys` 作为准入门槛。 |
| 任务中心 `sanitizeTaskError` 现有通用文本断言被 helper 破坏 | 回归 | `describeVideoError` 提供 `fallbackUnknownCode` 选项，任务中心只映射已知视频码，未知通用文本原样保留。 |
| 显示点遗漏导致机器码仍裸露（v2 补上 `AiVideoModal`） | 验收条件 3 不满足 | §2.3.3 已列 7 处显示点（含 `AiVideoModal.tsx:239`）；实现后全局搜索 `error.message` / `error_code` 写入 `generationError` / `submissionError` / `showError` 的位置逐一无死角确认。 |
| 测试用 monkeypatch `time.monotonic` 推进窗口会干扰 `reap()` TTL | 测试抖动/误过期 | 使用 `_clock` 模块级 seam（§2.2.1）；测试只换 `ark_video_service._clock`，或把 `NOT_FOUND_CONFIRM_WINDOW_SECONDS` 打 0。 |

## 8. 实施顺序建议（供下游实现节点逐条执行）

1. `errors.py`：加 `import re`、`safe_gateway_message`；改 `from_gateway` 清洗 message；`public_details` 增加 `gateway_message`（为空省略）。
2. `client.py`：加 `_log_gateway_error`；Async/Sync 两处 `_once` 的 `_log` 后包 `try/except RouterError`（Sync 的 `is_redirect` 检查放进 try）；`interpret_response` 对非 JSON 4xx 回填清洗后的短预览；`assets.py` 加 logger 并补非 200 日志。
3. 后端测试补齐（4xx 日志、非 JSON 4xx、透传），先跑 `test_skillrouter_client.py`。
4. `ark_video_task_context.py` 加字段；`video_adapter._status_error` 改 404 语义；`ark_video_service.py` 加 `_clock` seam 与确认辅助；`get_status` 接入确认状态机（未确认分支保留 `error.details`）；补 `test_skillrouter_video.py` 四个 404/恢复用例并跑全量相关 pytest（含 `test_ark_api_modes.py`）。
5. `i18n.ts` 交叉类型 + en/zh 全部错误码文案（含 6 个新增项）；新建 `videoErrorCopy.ts` 与单测。
6. 依次接线 `AsyncTaskPoller` → `useAIVideoScriptGeneration` / `useStoryboardScriptGeneration` → `AIVideoScriptTab` / `StoryboardSegmentCard` → `TaskCenterButton`（+ `TaskCenterButton.test.tsx` 模块映射）/ `VideoEditingInterface` / `AiVideoModal`（`useMaterialGeneration` 不改）；每处补渲染测试。
7. 运行 `npm run type-check`、上述 Vitest 集合（含 `useMaterialGeneration`、`TaskCenterButton`、`AiVideoModal`、`noDeadI18nKeys`、`integrationsContract`）；运行 `pytest tests/test_skillrouter_client.py tests/test_skillrouter_video.py tests/test_ark_video_lifecycle.py tests/test_ark_api_modes.py -q`。
8. 完成后检查 `git status` 中本计划目录以外无意外改动（规划节点自身不改源码）。

## 评审结论（Review Verdict）

**有条件通过**（Approved with conditions）。

- 方案方向正确：在技能网关客户端唯一出口补 `gateway_code`/`message` 日志与 `gateway_message` 透传；把瞬时 404 从“立即判死”改为“任务上下文内连续确认（3 次 + 10s 窗口）后才进入终态”；错误码本地化经统一 helper 覆盖显示点。三个验收条件在设计中都有明确落点与可测证据。
- 所有 P0（4 项）与 P1（10 项）已在 v2 正文中直接修正，不再有未关闭的 P0/P1；剩余 P2（5 项）为实施注意项，不阻塞。
- 放行条件（实施节点必须逐条满足）：
  1. `import` 与类型改法按 v2（`i18n.ts` 交叉类型；`errors.py` 加 `re`；`assets.py` 加 logger；Sync `is_redirect` 包进 try）。
  2. `useMaterialGeneration` 存储/回调层**不改**机器码语义；只在 `VideoEditingInterface.onFailed` 显示点做 `describeVideoError`。
  3. 网关 404 未确认分支保留 `error.details`（含 `gateway_message`），并使用模块级 `_clock` seam（不得 monkeypatch 全局 `time.monotonic`）。
  4. `TaskCenterButton.test.tsx` 的 `compileComponent` 模块映射补 `@/lib/api/videoErrorCopy`；`TaskCenterButton` 渲染传 `fallbackUnknownCode: false`。
  5. `AiVideoModal.tsx:239` 纳入显示点接线；`integrationContract`、`noDeadI18nKeys`（baseline 124，`added == []`）、`npm run type-check`、相关 pytest 与 Vitest 集合全绿后方可提交。



## 实施过程发现的方案缺陷

实施（2026-12-16）按 v2 执行时发现以下两点偏差，已按修正后的做法实现并在此记录：

1. **删除 `AsyncTaskPoller` 的 `messages` 表会让 3 个旧 i18n 键变成死键**（§2.3.3 第 1 条 / P1-10 未覆盖）。
   `videoGeneration` 下的 `invalidArtifact`、`cacheFailed`、`authenticationFailed` 原先只被 `AsyncTaskPoller.tsx` 的 `messages` 表引用；P1-10 要求删除该表改走 `describeVideoError(task.error, labels)` 后，这 3 个键在 `src/` 中已无任何引用，`noDeadI18nKeys` 扫描器把它们报为「新增死键」（3 条 > baseline 124），ratchet 直接变红。
   修正：从 `src/lib/i18n.ts` 的 `Translations.integrations.videoGeneration` 联合类型及 en / zh-CN 两个 locale 中**删除**这 3 个键（对应文案已并入 `errorCodes` 的 `invalid_video_artifact` / `video_cache_failed` / `provider_authentication`），`I18N_DEAD_CEILING` 与 `i18n-dead-baseline.json` 保持 124 不变。`downloadFailed` 仍在别处被引用，保留。

2. **`TaskRowView` 是文件内纯组件，不能直接在渲染体里调用 `useLocale` 而不改签名**（§2.3.3 第 6 条只写了「渲染 `row.error` 时用 `describeVideoError(row.error, t.integrations.videoGeneration, { fallbackUnknownCode: false })`」）。
   修正：`TaskCenterButton` 顶层读取 `const videoErrorCopy = t.integrations.videoGeneration;`，通过新增的 `videoErrorCopy` 属性传给 `TaskRowView`，由后者调用 `describeVideoError(row.error, videoErrorCopy, { fallbackUnknownCode: false })`。渲染结果与设计一致，且 `collectActiveTasks.ts` 仍零改动。

3. **测试文件 `TaskCenterButton.test.tsx` 的 `compileComponent` 模块映射**：按 P1-2 补了 `'@/lib/api/videoErrorCopy': videoErrorCopy`，并额外 import `translations` 以断言本地化文案（测试代码本身用 `?raw` + 映射，新增 import 已在映射中给出）。
