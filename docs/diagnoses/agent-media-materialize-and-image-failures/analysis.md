# 诊断报告：Agent 视频剪辑期间 materialize video 报错 / 图片生成报错

- 缺陷 slug：`agent-media-materialize-and-image-failures`
- 严重度：P1（核心生成/素材链路在真实剪辑会话中持续失败，Agent 被熔断中断）
- 定位日期：2026-12-17
- 状态：诊断完成（本节点不写修复代码）
- 证据来源：`C:\Users\jdqqj\AppData\Roaming\ecliptrix-desktop\logs\{backend,app,frontend,error}.log`（打包版桌面端实际运行日志）+ `C:\Users\jdqqj\AppData\Roaming\ecliptrix-desktop\storage\cached_materials\pexels\*.ingest.json` + `data\ecliptrix.db` + 源码

---

## 1. 问题描述

用户在使用桌面端（打包版 `desktop\release\win-unpacked`）让 Agent 剪一条 60s 的「康馨园养老」抖音口播视频时，Agent 执行过程中不断报错，尤其是：

1. **视频素材下载**：界面上出现 **「materialize video」报错**——Agent 调 `materialize_video` 时后端 `POST /api/material/materialize-video` 返回 **409 Conflict**；
2. **生成图片**：Agent 每次调 `generate_ai_image` 都失败——后端 `POST /api/ark-image/generate` 返回 **422**（网关 `media/images/generations` 400 `invalid_request`）；
3. **生成视频**：并发提交时 `POST /api/ark-video/generate` 返回 **429**（`gateway_code=too_many_jobs`）；
4. 最终 **Agent 被熔断**：`[VideoEditingAgent] Circuit breaker tripped after 5 consecutive tool failures — aborting agent.`（前端日志 2 次）。

对照日志时间线（2026-12-17 会话，本地时间 05:08–05:58）：

| 时间(本地) | 事件 | 结果 |
|---|---|---|
| 05:11:34–05:12:25 | 图片生成 ×7（`ark-image/generate`，`size=1024x1024`） | 全部 422（网关 400 invalid_request） |
| 05:12:43 | 第 4 条视频任务提交 | 429 `too_many_jobs` |
| 05:12:43 | 熔断：连续 5 次工具失败 → Agent 中断 | `frontend.log:8472` |
| 05:13:41→05:14:42 | `materialize-video` → `media/ingest` **ReadTimeout 61250ms** | 409 `video_ingest_outcome_unknown` |
| 05:15:43 | 同一候选再次 materialize → ReadTimeout 60625ms | 409 |
| 05:17:02 | 另一候选 → ReadTimeout 60672ms | 409 |
| 05:20:31 | 再次 materialize | 409（0.025s，已锁死） |
| 05:14–05:22 | 其余 6 次 materialize 成功（ingest 24–46s） | 200 |
| 05:56:47–05:57:15 | 导出合成（含 8 轨音频、16 条字幕） | 成功 |
| 05:57:55 | 再次熔断 → Agent 以 error 事件结束 | `error.log:2881-2882` |

---

## 2. 复现步骤

> 需要打包版桌面端 + SkillRouter `mode=router` 的 `ar-…` Key（`integration_credentials.integration_id='skillrouter'`）。

**环境准备**（可只读检查，不改数据）：

```
%APPDATA%\ecliptrix-desktop\data\ecliptrix.db
  → SELECT integration_id, fields FROM integration_credentials WHERE integration_id='skillrouter';
  期望：fields.mode = "router"
```

**复现 A —— materialize_video 永久 409（本报告核心）**

1. 启动打包版桌面端（`desktop\release\win-unpacked\Ecliptrix.exe`），进入一个视频剪辑任务，让 Agent 调用 `search_video` 得到 Pexels 候选（如 `pexels-39480259`）。
2. 让 Agent 调 `materialize_video {material_id: "pexels-39480259", candidate_ref: "<search_video 返回的 ref>"}`。
3. 网关 `POST https://www.skillrouter.net/api/v1/media/ingest` 需要从 Pexels CDN 下载并入库文件；当网关响应慢于 60s 时，客户端 `httpx` 抛 `ReadTimeout`。
4. 在 `logs\backend.log` 看到：
   ```
   skillrouter POST media/ingest -> ReadTimeout 61250ms
   Response: 409 - 61.296s
   "POST /api/material/materialize-video HTTP/1.1" 409 Conflict
   ```
   同时 `storage\cached_materials\pexels\.<source_id>.ingest.json` 被写成 `"state": "unknown"`。
5. **再次**调用同一 `material_id`（同一候选）：立刻返回 **409 `video_ingest_outcome_unknown`**（耗时 ≈0.025s），且**没有任何恢复入口**——刷新页面、重启应用、重新搜索再调，都仍然 409。
6. 对同一候选重复调用 → 连续失败计入 Agent 熔断（见复现 C）。

**现场可核对的磁盘证据（本机已存在）**：

```
storage\cached_materials\pexels\.39480259.ingest.json  {"state":"unknown"}   mtime 05:14:42
storage\cached_materials\pexels\.39335803.ingest.json  {"state":"unknown"}   mtime 05:15:43
storage\cached_materials\pexels\.9893679.ingest.json   {"state":"unknown"}   mtime 05:17:02
（另有 6 个 .ingest.json 为 state=asset 且有对应 .mp4 → 6 成功 / 9 次 materialize = 3 个永久卡死）
```

**复现 B —— 图片生成 100% 400 → 422**

1. 同一会话里让 Agent 调 `generate_ai_image`（可用最低参数：`prompt` 任意、宽高默认 1024×1024）。
2. 后端 `Ark image generation (legacy): prompt='…', size=1024x1024, count=1` 之后：
   ```
   skillrouter POST media/images/generations -> 400 1094ms
   skillrouter POST media/images/generations -> 400 gateway_code=invalid_request ecliptrix_code=router_invalid_request message=the provider refused the request as invalid; check the parameters
   Response: 422 - 1.108s
   ```
3. 该行为是**确定性**的：本机日志中 `media/images/generations` **从未成功过**（`-> 200` 计数为 0，`-> 400` 共 21 次：2026-11-29 六次、2026-12-16 一次、2026-12-17 七次）。2026-12-16 的网关 message 更具体：`unsupported media type in size 1024x1024`（`docs/plans/skillrouter-4xx-logging-and-video-404-retry/spec.md:488`）。

**复现 C —— 429 计入熔断，导致整轮 Agent 中断**

1. 同一会话同时保持 3 条 `sr_…` 视频任务在飞（网关并发上限 = 3，见 `docs/plans/skillrouter-capability-gateway/spec.md:95`）。
2. 第 4 次 `POST /api/ark-video/generate`：
   ```
   skillrouter POST media/videos/generations -> 429 gateway_code=too_many_jobs ecliptrix_code=router_busy
   Response: 429 - 0.688s
   ```
3. 前端该失败被归类为 `provider_rate_limited` / `failure_class: transient`（`apiHelper.ts:287-292`），而 `agent.ts:614-617` 的免除名单只有 `configuration/blocked/cancelled/policy/validation/user_input`——**transient 不在名单里**，于是 `consecutiveFailures++`（`agent.ts:633-634`），累计到 5 次就触发 `agent.ts:652-677` 的熔断，向 UI 发 `error{tool_failures}` 并 `agent.abort()`。日志时间吻合：`backend.log:16944-16945` 05:12:43.69 的 429 之后 0.16s，`frontend.log:8472` 记录熔断。

---

## 3. 根因分析（含证据）

### 3.1 [P1] `materialize_video`：60s 硬超时 + 超时后回执锁死为 `unknown`，且**无任何核对/恢复路径** → 永久 409

**证据 1：客户端给 `media/ingest` 的显式超时只有 60s**

`backend-services/basic-service/app/services/video_library_service.py:326-330`：

```python
result = await AsyncRouterClient(snapshot).post('media/ingest', {
    'sourceUrl': candidate.url,
    ...
}, timeout=60)
```

对比：SkillRouter 客户端默认媒体超时是 `TIMEOUT_MEDIA = 180.0`（`app/services/skillrouter/client.py:36`），图片/视频生成都用 180s；唯独 `media/ingest` 被显式压到 60s。

**证据 2：网关 ingest 的正常耗时就在 23–46s，偶尔越过 60s**

成功记录（`logs\backend.log` 同会话）：
```
05:15:50 skillrouter POST media/ingest -> 201 6250ms
05:17:56 skillrouter POST media/ingest -> 201 33547ms
05:19:09 skillrouter POST media/ingest -> 201 38110ms
05:19:54 skillrouter POST media/ingest -> 201 29328ms
05:21:10 skillrouter POST media/ingest -> 201 23406ms
05:22:44 skillrouter POST media/ingest -> 201 26187ms
```
再早（2026-11-29）出现 `46250ms`、`28812ms`（`app.log:3245`、`3291`）。网关侧 ingest 是一个**付费 POST**：要下载 CDN 文件并写入对象存储（`aragon-router/src/lib/media/gateway/ingest.ts`），耗时随文件大小与上游 CDN 波动，60s 上限显然不够（正常即占 40–77% 的额度）。

超时实际发生 6 次（`backend.log` 行号）：
```
12336  ReadTimeout 61438ms   (2026-12-04 05:31:17)
13360  ReadTimeout 60922ms   (2026-12-04 05:49:31)
13373  ReadTimeout 61140ms   (2026-12-04 05:50:32)
17239  ReadTimeout 61250ms   (2026-12-17 05:14:42)
17355  ReadTimeout 60625ms   (2026-12-17 05:15:43)
17511  ReadTimeout 60672ms   (2026-12-17 05:17:02)
```
每次 ReadTimeout 之后紧跟 `Response: 409` + `"POST /api/material/materialize-video HTTP/1.1" 409 Conflict`（如 `17240-17241`、`17356-17357`、`17512-17513`、`12337-12338`）。**触发比例：6 次超时 / 45 次 200 成功**，是一次真实、可重复的边界故障。

**证据 3：超时被归因为「请求已发出、结果未知」，回执永久写 `unknown`**

`app/services/skillrouter/client.py:143-151`：
```python
def transport_error(error: Exception) -> RouterError:
    sent = not isinstance(error, (httpx.ConnectError, httpx.ConnectTimeout))
    if isinstance(error, httpx.TimeoutException):
        return RouterError("upstream_timeout", 504, "Timed out waiting for the gateway.",
                           details={"request_sent": sent})
```
`httpx.ReadTimeout` 不是 `ConnectError/ConnectTimeout` → `request_sent = True`。

`app/services/video_library_service.py:341-351`：
```python
except RouterError as error:
    sent = error.details.get('request_sent', error.http_status >= 500)
    receipt['state'] = 'unknown' if sent else 'rejected'
    self._write_receipt(candidate.source_id, receipt)
    ...
    if sent:
        raise VideoLibraryError('video_ingest_outcome_unknown', 409,
            'The ingest outcome is unknown; check the gateway before retrying.') from None
```
因此磁盘上出现：
```
.39480259.ingest.json  {"source_id":"39480259","base_url":"https://www.skillrouter.net",
                        "credential_revision":"44f8d28bc6395d4f","state":"unknown"}   (mtime 05:14:42)
.39335803.ingest.json  {"state":"unknown"}   (mtime 05:15:43)
.9893679.ingest.json   {"state":"unknown"}   (mtime 05:17:02)
```

**证据 4：`unknown` 回执一旦写入，后续调用被无条件 409 拒绝，且全仓库没有任何核对/解决入口**

`video_library_service.py:316-318`：
```python
if receipt.get('state') in {'submitting', 'unknown'}:
    raise VideoLibraryError('video_ingest_outcome_unknown', 409,
        'The gateway may already have created this asset. Check its outcome before retrying.')
```
全代码库搜索 `reconcile` 只有一句文案（`video_library_service.py:315` 的 `'…or reconcile the asset first.'`），**没有任何实现**（`grep reconcile backend-services/basic-service/app` → 0 代码命中）；`docs/diagnoses/pexels-video-download-routing/analysis.md:240-241` 也写明「无查询接口，禁止重复 POST」。
- 网关端也没有「按 sourceUrl 查资产」的 API（`aragon-router/src/app/api/v1/media/` 路由清单：`assets/[id]`、`audio/speech`、`images/generations`、`ingest`、`jobs/[id]`、`jobs/[id]/cancel`、`search/*`、`videos/generations`）。
- 网关自己的 `reconciliation-debt.ts` 也确认 `submission_unknown` 是其长期未解的债务。

所以这条错误信息把 Agent 送进**无法完成的循环**：`materializeVideo.ts:42` 给模型的 `next_step` 是
`"The gateway may have accepted ingest; verify its result before retrying materialize_video."` —— 它要求模型去「核对」，而系统既没有核对工具、网关也没有核对接口。模型只能原样再调 → 409 永远是 409。

**证据 5：重复调用把失败计入熔断，直接中止整轮**

`src/lib/video-editing-agent/tools/materializeVideo.ts:75-87`：任何非 2xx 都返回 `failure(code, …)`（`success:false`）；对 `video_ingest_outcome_unknown`，`retryable` 默认 `false`，`error_details.failure_class` **没有**给出 → `agent.ts:614-617` 的 `expectedClassifiedFailure` 为 false → `agent.ts:633-634` `consecutiveFailures++` → 5 次后 `agent.ts:652-677` 熔断。

叠加「3 个候选永久卡死」，只要 Agent 反复尝试同一候选（它被 `next_step` 明确引导这么做），就必然在 5 次内触发熔断。日志里两次熔断（`frontend.log:8472` 05:12:43、`error.log:2881` 05:57:55）都是这个 shape：`Agent ended with an error event — not a successful completion`（`error.log:2882`）。

**小结（P1 主因）**：`media/ingest` 的 60s 超时 < 网关实际耗时（实测 23–46s，尾部越界）→ ReadTimeout → `request_sent=True` → 回执 `unknown` → 无恢复入口 → **该素材永久不可物化**；且失败的 409 不带 `failure_class`，被计为硬失败把 Agent 熔断。

---

### 3.2 [P1] 图片生成 100% 失败：客户端固定送 `size=1024x1024`（从不用网关默认值/不降级），上游拒绝后无法自救

**证据 1：每次请求都带显式 `size`，且来自前端工具的默认 1024×1024**

`src/lib/video-editing-agent/tools/generateAiImage.ts:15-22, 66-69`：
```ts
const SIZE_MAP = { '1024x1024':'1024x1024', '2048x2048':'2048x2048', '1280x720':'1280x720', ... };
const width = params.width ?? 1024;
const height = params.height ?? 1024;
const size = SIZE_MAP[`${width}x${height}`] ?? '1024x1024';
...
body: JSON.stringify({ prompt: effectivePrompt, size, count })
```
后端 `app/services/skillrouter/image_adapter.py:128-134` 原样转发：
```python
def _request_body(prompt, size, count, reference, watermark):
    body = {"prompt": prompt, "size": size, "count": count, "watermark": watermark}
```
`size` 永远显式存在，所以**永远不会用到网关的默认尺寸**（网关 `limits.ts`：`DEFAULT_IMAGE_SIZE = '2048x2048'`，且 `limits.ts` 里 `IMAGE_SIZES` 也列出了 `1024x1024`——所以这是「网关列了但上游其实不收」的不一致）。

**证据 2：日志中所有图片请求都以 `size=1024x1024, count=1` 出现，且全部 400**

本机 `app.log` 中 `media/images/generations -> 200/201/202` 累计为 **0**；`-> 400` 共 **21 次**（2026-11-29 六次、2026-12-16 一次、2026-12-17 七次）。2026-12-17 会话内 7 次 400 的请求体参数（`app.log:46353` 等）全部为 `size=1024x1024, count=1`；`backend.log:16758-16759` 等：
```
skillrouter POST media/images/generations -> 400 gateway_code=invalid_request ecliptrix_code=router_invalid_request
message=the provider refused the request as invalid; check the parameters
```
12-16 的同型失败中，网关 message 直接点名了尺寸：`unsupported media type in size 1024x1024`（`docs/plans/skillrouter-4xx-logging-and-video-404-retry/spec.md:488`）。

**证据 3：客户端对 400 没有任何降级或停止逻辑**

`app/services/skillrouter/image_adapter.py:161-180` 的 `_run_batches` 只在 `index>0` 时「保留已成功部分」；第一个 batch 失败就 `raise`（第 168-170 行）。`generate_via_router`（183-208 行）拿到 400 后直接抛，既不尝试 `limits.sizes` 的其他候选尺寸，也不尝试「省略 size 让网关用默认值」。前端 `apiHelper.parseGenerationFailure(422, …)`（`apiHelper.ts:281-292`）把 422 映射为 `provider_validation` / `failure_class: validation`（被免除名单，不计熔断），于是 Agent 每轮都原样重试 7 次（`app.log:46353`–`46600` 区域逐次可见），每次都烧一次网关配额（`gemini` 配额被消耗，见下文 `too_many_jobs`/429 压力）。

**证据 4：错误文案没有把「原因」交给 Agent**

`generateAiImage.ts:94-96` 把 `data` 交给 `parseGenerationFailure` → 结果为 `{success:false, error_code:'provider_validation', …}`，UI/工具详情里**没有** `gateway_message`（`RouterError.public_details()` 在 798cffc6 之前缺 `gateway_message`，2026-12-16 的提交已补；但 12-17 会话里网关 message 本来就只是通用句 `the provider refused the request as invalid; check the parameters`——不含字段名/尺寸）。

**小结（P1 主因）**：`generate_ai_image` 经 SkillRouter 的路径**在本机从未成功**——请求固定携带 `size=1024x1024`，该尺寸被上游拒绝（12-16 网关原文点名 `size 1024x1024`），而适配器/前端在收到 400 后不换尺寸、不问默认值、不把原因告知模型，只是让模型原样重试。属于**「永远失败且不可自愈」**的确定性缺陷。

---

### 3.3 [P1] 429（网关并发已满）被当作硬失败计入熔断，把整轮 Agent 打断

- 网关视频活跃任务上限 = 3（`docs/plans/skillrouter-capability-gateway/spec.md:95`）→ 第 4 次提交得到 `429 gateway_code=too_many_jobs`（`backend.log:16942-16945`）。
- 后端向下透传成 `router_busy`（`app/services/skillrouter/errors.py:21`），`VideoError` 状态 429（`video_adapter.py:81-85`）。
- 前端 `apiHelper.ts:286-292` 对 429 的归类是 `provider_rate_limited` → `failure_class: transient`；`apiHelper.ts:198` 的 `GENERATION_ERROR_CODES` 里**没有** `router_busy`，所以它不会成为 `configuration/validation` 等「已分类豁免」。
- `agent.ts:609-617` 的 `expectedClassifiedFailure` 只豁免 `['configuration','blocked','cancelled','policy','validation','user_input']`——**不含 transient**。
- 于是 `agent.ts:633-634` `consecutiveFailures++`，`agent.ts:652-677` 熔断：`Circuit breaker tripped after 5 consecutive tool failures — aborting agent.`（`frontend.log:8472`）。

这说明「上游只是忙、等几秒就能继续」的 429，在 Agent 侧被当成硬失败，直接杀掉整轮任务（且 `agent.ts:661-669` 发出的 `error{tool_failures}` 文案是「连续 5 次工具调用失败，已停止。请查看失败步骤的具体原因。」——不含重试引导）。同一会话里 `too_many_jobs` 只出现 1 次，但足以成为压垮连续失败计数的最后 1 次（05:12:43.69 的 429 → 05:12:43.85 的熔断）。

---

### 3.4 [P2] 日志格式化错误把音频预处理打成 traceback 洪水（且样板遍布代码）

`backend-services/basic-service/app/services/video_composition_service.py:2427-2433`：
```python
logger.info(f"Pre-processing audio {label}: {audio_item.name}", {
    'volume': audio_item.volume, ...
})
```
第二个位置参数被当成 `%`-插值元组 → `ValueError: unsupported format character '?' (0x6de1) at index 46`（`0x6de1` 就是「优」）。`error.log:2815-2880` 连续 4 段 `--- Logging error ---` + traceback，每段都带完整调用栈；`backend.log` 2 次、`error.log` 4 次。**同类写法**（`logger.info(f"…", {...})` 传 dict）在 `video_composition_service.py:1928,1952,2202,2449`、`video_router.py:985,…`、`tts_service.py:232,242`、`sentence_tts_service.py:241` 等 15+ 处存在（grep `logger.(info|error|warning|debug)\(f"[^"]*"[^)]*, \{`）。这不是本次失败的直接原因，但会**吞掉真正的错误信息**、放大日志（和用户看到的「各种报错」强相关）。

---

### 3.5 [P2] `translate-search-query` 绕过能力路由，在 router 模式下仍用已失效的直连 Key（401）

`src/app/api/translate-search-query/route.ts:4-18` 直接从 `process.env.FAST_LLM_API_KEY / FAST_LLM_API_URL` 读配置，不读 `model_settings_service` 的路由覆盖层。本机 `.env` 的 `LLM_API_KEY` 是阿里云 sk-… 且已失效（`LLM_API_URL=https://dashscope.aliyuncs.com/compatible-mode/v1`）；而用户已在 `skillrouter` 设 `mode=router`。日志（`frontend.log:8467`）：
```
[Translate Search Query API] FAST_LLM API error: 401 - {"error":{"message":"Incorrect API key provided...","code":"invalid_api_key"}}
```
后果（同会话）：`search_audio` 的中文查询（「优雅 温暖 钢琴 弦乐 电影配乐 治愈」）翻译失败 → `searchAudio.ts:20-33` 的 `translateQuery` 捕获异常后**回退原中文查询** → 检索质量下降（但不致命）。这是与 CLAUDE.md「LLM 槽位经由路由覆盖层解析」不变量不一致的旁路。

---

### 3.6 [P2] 思考阶段把 `deepseek-flash` 当普通模型（预算 2048），实际它在输出推理内容 → `LLM_EMPTY_OUTPUT` / `LLM_OUTPUT_TRUNCATED`

`error.log:2813`（05:29:32）：
```
[ThinkingPhase] LLM call failed: 502 LLM_EMPTY_OUTPUT cause=other maxTokens=2048 desired=2048
window=1000000 constrainedBy=none reasoning=false model=deepseek-flash answerChars=0 reasoningChars=3893
```
`answerChars=0 reasoningChars=3893` 说明该模型确实输出了 3893 字符的 reasoning，却被判为 `reasoning=false`、只拿到 2048 的思考输出预算。根因在 `src/lib/video-editing-agent/thinkingBudget.ts:19-35` 的 `REASONING_MODEL_PATTERNS`：
```ts
/deepseek[-_ ]?r\d/i, /deepseek[-_ ]?reasoner/i, /reasoner/i, /qwq/i, /thinking/i, /glm[-_ ]?z1/i, /minimax[-_ ]?m1/i, /qwen3/i, /(?:^|[-_/])o[1-4](?:$|[-_./])/i, /gpt[-_ ]?5/i
```
`deepseek-flash`（用户当前 chat/fast/vision 槽模型，见 `integration_credentials.skillrouter.slot_protocols` / `model_chat=deepseek-flash`）不匹配任何一条 → `reasoning=false` → `desired = 2048` 而非 4096。`error.log` 中另有 5 条 `LLM_OUTPUT_TRUNCATED`（`grep` 计数）。这些 LLM 回合失败也是「Agent 执行中不断报错」的可见来源。

---

### 3.7 [P3，已由 62ff1616 修复，此处仅做回归核对] 缩略图 409 风暴与 cached_materials 过期 ready 行

- 12-17 会话 05:08:30 有 **20 个** `/api/video-projects/<id>/thumbnail` 返回 409（`backend.log:16312-16397`，`PROJECT_THUMBNAIL_STALE`），但**没有再出现 `&retry=1` 重试**（`12-17` 会话 `retry=1` 计数 0；对照 12-16 12:32 有 70 次 409 + 大量 `retry=1`）。
- 05:08:16 启动时，`cached_materials` 有 426 条 Pexels 行被一次性置 `failed (cached_file_missing)`（`updated_at=2026-12-17 10:08:16`，与 `app.log` 启动时刻吻合），随后这些行在 05:23 后都被重新物化为 `ready`（`7320216.mp4` 等 6 个 mp4 存在）。
- 这两项正是提交 `62ff1616 fix: cached_materials 过期 ready 行启动恢复与 404/409 请求风暴消除`（2026-12-17 01:19，早于 05:08 的会话）以及 `thumbnailFailureMemory`（`src/components/video/projects/thumbnailFailureMemory.ts`）覆盖的范围；打包产物 `app.asar` 重建于 04:54，晚于该提交。**结论：这两项在本次会话中已不是主因**，因此不列入本次修复重点，仅作说明。

---

## 4. 影响面

| 维度 | 受影响范围 |
|---|---|
| 受影响的用户 | 所有桌面端「SkillRouter（router 模式）→ `video_library` + `ai_image` + `ai_video`」的用户；单机单用户（LOCAL_OWNER_ID），故障直接命中本机当前用户 |
| 视频素材 | 任何一次 `media/ingest` 超过 60s（实测正常 23–46s、峰值 46.2s、超时 60.6–61.4s）都会**永久**毁掉该 Pexels 候选：`.ingest.json` 写死 `unknown`，此后无法物化、无法自愈，除非用户手动删除 `storage\cached_materials\pexels\.<id>.ingest.json`（无 UI 入口） |
| 图片生成 | `generate_ai_image` 经 SkillRouter 的路径**从未成功**（21 条 400 记录、0 条成功）→ 所有依赖 AI 配图/封面的 Agent 脚本（`explainer-video`、封面工作台等）在 router 模式下等于不可用 |
| 视频生成 | 活跃任务到 3 条后第 4 条必然 429；由于计入熔断，Agent 在「连续生成多个镜头」时极易被直接终止（本次 05:12:43 的熔断即由此触发） |
| Agent 稳定性 | 05:12:43 与 05:57:55 两次熔断，用户看到「连续 5 次工具调用失败，已停止」，整轮剪辑被终止（导出之所以最后成功，是因为用户又手工点了导出） |
| 日志/可观测性 | 合成服务音频预处理每次抛 `ValueError` traceback（`error.log` 4 段完整栈），真正错误被噪声淹没；`materialize_video` 的 409 在用户界面上只剩「materialize video 报错」字符串 |
| 未受影响 | 剪辑导出（05:56:47–05:57:15 成功，14.34MB）、TTS 批量、搜索类接口（除翻译降级）、已有的 6 个成功物化视频 |

---

## 5. 候选修复方案对比

### 方案 A：`media/ingest` 超时对齐网关实际耗时 + 引入可恢复的回执状态（推荐组合的核心）

| 项 | 内容 |
|---|---|
| 改什么 | ① `video_library_service.py:330` 的 `timeout=60` 提到与 `TIMEOUT_MEDIA` 同级（如 180s）并集中为常量；② 对「超时但无回执」的情况**区分**：`ReadTimeout`（请求已发出）不可自动重放，但应允许**基于资产查询**的恢复；为「带 sourceUrl 的未知回执」增加**自动过期/用户确认**通道：如 `state='unknown'` 超 24h 或用户显式 `retry=true` 时，允许再次 ingest（带「可能重复计费」提示），或用网关 `assets/{id}` 无法按 sourceUrl 查时，退化为「回执记 `sourceUrl`，允许用户手动解除锁」。③ `video_ingest_outcome_unknown` 的失败结果补 `failure_class: 'transient'`/`blocked`（不计熔断）并给出**可执行**next_step。 |
| 侵入性 | 中：触 `video_library_service.py`、`materializeVideo.ts`、可能新增一个恢复接口/参数 |
| 风险 | 低-中：需保证「不自动重复付费 POST」这条不变量（`docs/diagnoses/pexels-video-download-routing/analysis.md:241`）不被破坏——允许的是**显式人工/带 override 的**重试，而非自动重放 |
| 工作量 | 0.5–1 人日（含单测） |
| 能否根治 | 根治 60s 超时的触发 + 解开 409 死锁（唯一能让 `unknown` 候选复活的方案） |

### 方案 B：仅调整超时（60→180s）

| 项 | 内容 |
|---|---|
| 改什么 | 只改 `video_library_service.py:330` 的 timeout 常量 |
| 侵入性 | 极低（1 行） |
| 风险 | 低；但**不能**解决已经写入磁盘的 3 个 `unknown` 回执（它们照样永久 409），也不能解决网关偶尔真的 >180s 的尾部 |
| 工作量 | 0.1 人日 |
| 能否根治 | 否：只降低触发概率 |

### 方案 C：图片生成「尺寸降级/让网关选默认」

| 项 | 内容 |
|---|---|
| 改什么 | `image_adapter.generate_via_router`：① 当请求是应用默认尺寸（1024×1024）时**省略 `size`**，让网关用 `DEFAULT_IMAGE_SIZE (2048x2048)`；② 或收到上游 400（尺寸类）时，按 `limits.sizes` 逐个换尺寸重试 1 次；③ 把 `gateway_message` 透传进工具结果，让 Agent 知道「是尺寸被拒」 |
| 侵入性 | 低-中：只改 `image_adapter.py`（及其测试），不动 `ark_image_service` 的存储契约 |
| 风险 | 低：省略 `size` 走网关默认值有网关源码依据（`limits.ts` DEFAULT_IMAGE_SIZE）；逐尺寸重试会增加一次付费调用，须限定仅当响应明确指向尺寸（否则不重试） |
| 工作量 | 0.3–0.5 人日 |
| 能否根治 | 是（对本次 1024×1024 场景）：直接消除「每次 400」的确定性失败 |

### 方案 D：429 `router_busy` 视为「可等待」而非硬失败

| 项 | 内容 |
|---|---|
| 改什么 | `apiHelper.parseGenerationFailure` 把 `router_busy` 纳入 `GENERATION_ERROR_CODES`（或按 429 + router_busy 判 transient）；`agent.ts:614-617` 的免除名单加入 `transient`（或仅 `provider_rate_limited`），并让工具 `next_step` 给出「等待 Retry-After 后再试」；`generateAiVideo.ts` 对 429 按 `retry_after_seconds` 退避 |
| 侵入性 | 中：动 `apiHelper.ts`、`agent.ts` 的熔断判定（有既有测试 `agent.circuitBreaker.stillGuard.test.ts` 等需要对齐） |
| 风险 | 中：放宽熔断豁免可能带来「无限失败循环」，需配套「同能力重试上限（如 2 次/回合）」 |
| 工作量 | 0.5 人日 |
| 能否根治 | 对本次 05:12:43 的熔断是 |
| 备注 | 也可只改 `generateAiVideo`：提交前查询在飞任务数（`/api/ark-video/status`），本地主动错峰，避免撞 429 |

### 方案 E（可选）：修复日志格式 + 路由旁路 + reasoning 模型识别

| 项 | 内容 |
|---|---|
| 改什么 | ① `video_composition_service.py` 等 15+ 处 `logger.info(f"…", {...})` → 改成单参数字符串或 `%`-style；② `translate-search-query` 走 `model_settings_service` 的路由覆盖层（与 `/api/chat` 同源），路由模式下用 `x-api-key` 调 skillrouter；③ `thinkingBudget.ts` 的模式表加入 `deepseek-flash`（或判 `reasoningChars>0` 即按推理模型给 4096），并在 `LLM_EMPTY_OUTPUT` 时按 `reasoning` 重试 |
| 侵入性 | 低（各自独立） |
| 风险 | 低 |
| 工作量 | 0.2–0.6 人日 |
| 能否根治 | 与主链路无直接因果，但显著降低「日志里到处是 error」和「翻译 401 / 思考 502」 |

### 对比表

| 方案 | 覆盖的根因 | 侵入性 | 风险 | 工作量 | 是否建议纳入本轮 |
|---|---|---|---|---|---|
| **A** 超时对齐 + 可恢复回执 + 正确分类 | 3.1（含 409 死锁） | 中 | 低-中 | 0.5–1d | ✅ 推荐（主） |
| B 只改超时 | 3.1（仅降概率） | 极低 | 低 | 0.1d | ✅ 作为 A 的前置最小步 |
| **C** 图片尺寸降级/默认 | 3.2 | 低-中 | 低 | 0.3–0.5d | ✅ 推荐（主） |
| **D** 429 不作为硬失败 | 3.3 | 中 | 中 | 0.5d | ✅ 推荐（主） |
| E 日志/翻译/推理识别 | 3.4–3.6 | 低 | 低 | 0.2–0.6d | ⭕ 建议捎带（可拆单） |
| （已修）62ff1616 | 3.7 | — | — | — | ❌ 不重复修 |

---

## 6. 推荐修复

推荐 **A + B + C + D 组合（A 内含 B），E 捎带 ①③**；全部保持最小改动，不碰既有付费不变量。

**A（必做，P1）— `materialize_video` 不再永久卡死**
1. `backend-services/basic-service/app/services/video_library_service.py:330`：`timeout=60` → 改为一个具名常量（如 `INGEST_TIMEOUT_SECONDS`），值取 `skillrouter.client.TIMEOUT_MEDIA`（180s），并在注释里写明「网关 ingest 实测 23–46s、峰值 >60s；必须 ≥ 该量级」。**这是 B 的落地方式**。
2. 对 `state='unknown'` 的回执解除永久锁死：新增**受控恢复**（不自动重放付费 POST）：当 `materialize(..., allow_reconcile=True)`（默认 false；由新参数或单独路由触发）且回执 `state='unknown'` 时，先尝试网关 `GET /api/v1/media/assets/{id}`（若回执已有 asset_id 才走），否则**把 `state` 置回可重试并带一次显式 `reconcile` 标记执行 ingest**，同时在返回体里写明可能重复计费的风险提示。**必须保留** `tests/test_video_library_materialization.py` 里的既有断言（`test_router_unknown_ingest_is_persistent_and_not_reposted`、`test_restart_with_unresolved_receipt_never_posts_again`）——即**不带显式确认时依然不重放**。
3. `video_library_service.py:348-350` / `:316-318` 抛出的 `VideoLibraryError` 带 `failure_class='blocked'`（或 'transient'）并让 `materializeVideo.ts` 的 `failure()` 透传 `error_details.failure_class`；`materializeVideo.ts:42` 的 `next_step` 改为指向**可执行的恢复路径**（如「该素材的入库结果未知，重试前需用户确认」），而不是不存在的「verify」。
4. `materializeVideo.ts` 对 `video_ingest_outcome_unknown` 返回 `failure_class: 'blocked'`（避免计入连续失败熔断），并在同一轮内对同 material_id 的去重（一次失败后不再自动重发）。

**C（必做，P1）— 图片生成恢复可用**
1. `app/services/skillrouter/image_adapter.py:128-134` + `:183-208`：当 `size` 等于应用默认（1024×1024，即 `ArkImageGenerateRequest` 的 `size` 默认值/前端默认）且 `limits.sizes` 提供其他候选时，**改为省略 `size`**（让网关用其 `DEFAULT_IMAGE_SIZE`）；否则在收到 `invalid_request` 且错误文案含 `size` 时，按 `limits.sizes` 的顺序换下一个尺寸**重试一次**。
2. 把上游的 `gateway_message` 拼进 `notes`/错误详情（`RouterError.public_details()` 已有 `gateway_message`，2026-12-16 的 798cffc6 已加）；`generateAiImage.ts` 的工具结果带上它，让模型/用户知道是参数被拒而非「临时错误」。
3. 前端 `generateAiImage.ts:66-69`：默认尺寸改为不传（或改用 `ark-image` 模型目录给出的默认），与网关默认一致；保留 `SIZE_MAP` 的显式映射。

**D（必做，P1）— 429 不再打断整轮**
1. `src/lib/video-editing-agent/tools/apiHelper.ts:194-200`：`GENERATION_ERROR_CODES` 增加 `router_busy` / `router_quota_exceeded`；`parseGenerationFailure` 的 inferred 分类把它们归为 `transient`（已有 429 分支，显式码优先）。
2. `src/lib/video-editing-agent/agent.ts:614-617`：把 `transient` 纳入 `expectedClassifiedFailure` 的豁免（或更保守：仅对 `provider_rate_limited`/`router_busy` 的**一次**失败豁免，配合「同能力每回合最多 N 次」的计数上限），并让 `generateAiVideo` 在 429 时读取 `retry_after_seconds` 退避后重试一次。
3. 补回归测试：`agent.circuitBreaker.*` 增加「5 次全是 router_busy 不熔断」与「5 次硬失败仍熔断」两条。

**E（建议捎带，P2）**
1. 全仓把 `logger.info(f"…", {...})` 的 15+ 处改成单参数/`%`-参数（先修 `video_composition_service.py:2427,1928,1952,2202,2449`、`video_router.py:985,…`、`tts_service.py:232,242`、`sentence_tts_service.py:241`）。
2. `src/app/api/translate-search-query/route.ts:4-18` 改为读 `model_settings_service` 的解析结果（与 `/api/chat` 同源，走 `llm_overlay`），路由模式下用网关 Key。
3. `src/lib/video-editing-agent/thinkingBudget.ts:19-35`：`REASONING_MODEL_PATTERNS` 补 `deepseek-flash`（或改为「响应里出现过 `reasoning_content`/`reasoningChars>0` → 按推理模型给 4096」），并更新 `thinkingBudget.test.ts`。

**不改的**
- 不碰 `state='asset'` 的已知成功路径、不碰付费 POST「不自动重试」的核心不变量（见 `docs/diagnoses/pexels-video-download-routing/analysis.md:241`）。
- 不重复修 3.7（已由 `62ff1616` 覆盖）。
- 不改网关（`aragon-router` 是独立部署的另一项目，遵循 spec §1.3「不改中转站代码」）。

---

## 7. 证据索引

| 编号 | 位置 | 内容 |
|---|---|---|
| E1 | `%APPDATA%\ecliptrix-desktop\logs\backend.log:17239-17241` | `skillrouter POST media/ingest -> ReadTimeout 61250ms` → `0.297s 后 409` |
| E2 | 同上 `17355-17357`, `17511-17513`, `12336-12338`, `13360-13361`, `13373-13374` | 同类 ReadTimeout → 409 共 6 次 |
| E3 | 同上 `16695` 等 | `media/ingest -> 201` 耗时 6250 / 33547 / 38110 / 29328 / 23406 / 26187 ms（成功时也接近 60s） |
| E4 | `storage\cached_materials\pexels\.39480259.ingest.json` 等 3 个文件 | `"state": "unknown"`，mtime 与 E1 的 ReadTimeout 一一对应 |
| E5 | `app.log:46353-46720`（及 `46362` 一带） | 7 次图片请求 `size=1024x1024` 全 400；`gateway_code=invalid_request` |
| E6 | `docs/plans/skillrouter-4xx-logging-and-video-404-retry/spec.md:488` | 12-16 网关 message 原文：`unsupported media type in size 1024x1024`（点名尺寸） |
| E7 | `backend.log:16942-16945` | `media/videos/generations -> 429 gateway_code=too_many_jobs` |
| E8 | `frontend.log:8472`；`error.log:2881-2882` | 两次 `Circuit breaker tripped after 5 consecutive tool failures` / `Agent ended with an error event` |
| E9 | `backend.log:16312-16397`（20×409 thumbnail，无 retry=1）；`db` 426 条 `cached_file_missing`（10:08:16） | 已由 62ff1616 覆盖的旧问题，本次仅回归确认 |
| E10 | `error.log:2815-2880` | `ValueError: unsupported format character '?' (0x6de1)` ×4（`video_composition_service.py:2427` logger 误用） |
| E11 | `frontend.log:8467` | `[Translate Search Query API] FAST_LLM API error: 401 … dashscope`（router 模式下仍用直连 Key） |
| E12 | `error.log:2813` | `LLM_EMPTY_OUTPUT … reasoninChars=3893, reasoning=false, model=deepseek-flash` |
| E13 | `backend-services/basic-service/app/services/video_library_service.py:326-351` | 超时=60（:330）、`state='unknown'` 写入（:343-344）、409 抛出（:349-350） |
| E14 | `.../app/services/skillrouter/client.py:143-151` | `transport_error`：ReadTimeout ⇒ `request_sent=True` |
| E15 | `.../app/services/skillrouter/image_adapter.py:128-134,161-180,183-208` | 请求体固定带 size；首 batch 失败直接 raise，无尺寸降级 |
| E16 | `src/lib/video-editing-agent/tools/generateAiImage.ts:15-22,66-69,79-85` | 尺寸默认 1024×1024、显式传 `size` |
| E17 | `src/lib/video-editing-agent/tools/apiHelper.ts:194-200,281-303` | 429→`provider_rate_limited`(transient)；`GENERATION_ERROR_CODES` 无 router_busy |
| E18 | `src/lib/video-editing-agent/agent.ts:609-640,652-677` | `expectedClassifiedFailure` 不含 transient；`consecutiveFailures++`；熔断 |
| E19 | `src/lib/video-editing-agent/tools/materializeVideo.ts:39-45,66-71,75-87,121-122` | `next_step` 要求不存在的「verify」；非 2xx 无 failure_class |
| E20 | `src/lib/video-editing-agent/thinkingBudget.ts:19-35,54-78` | reasoning 模式表缺 `deepseek-flash` |
| E21 | `src/app/api/translate-search-query/route.ts:4-18` | 直读 env，绕过路由覆盖层 |
| E22 | `backend-services/basic-service/app/services/video_composition_service.py:2427` | logger 误用（dict 当 %-args） |

> 待 Subtask #1（分析评审）确认：A 方案的「受控恢复」是否需要新增后端路由/字段；D 方案对 `transient` 豁免的边界（避免无限重试）；以及是否把 E 单独拆为一轮排期。

---

## 评审结论（Review Verdict）

> **评审节点**：Subtask #1（根因证据与候选方案审计）。
> **审计方式**：逐条把报告引用对着 HEAD（`62ff1616`）源码重读；把每一个数字从 `%APPDATA%\ecliptrix-desktop\logs\{app,backend,frontend,error}.log`、`storage\cached_materials\pexels\*.ingest.json`、`data\ecliptrix.db` 用脚本重算；并对照独立部署的网关源码 `F:/TMP-PROJECTS/aragon-router/src/lib/media/` 核对 `limits/defaultSize/arks` 行为。**本节点不写修复代码、不 `git commit`，只修改本文件。**

### 一、结论摘要

1. **三条 P1 根因方向成立，但原报告的量化与因果链有 8 处必须更正**（见 §二、§三），其中 **3 处是「照原文实施会留下同类故障或破坏既有不变量」的阻断级问题**：
   - **C-1**：`media/ingest` 超时提到 180s 之后，**BFF 路由 / 前端工具 / 前端服务层仍是 180s**（三处 `180_000`），而 ingest 之后还有最多 120s 的 `TIMEOUT_ASSET` 资产下载——总量可超 180s，**超时会从后端挪到前端**，且现场已有 66.478s 的整段成功耗时（`backend.log:17876-17877`）。必须同步抬高三层客户端预算（建议 300s）。
   - **C-2**：方案 C 的「收到 400 后按 `limits.sizes` 换尺寸重试 1 次」是**新的付费 POST，直接违反 CLAUDE.md「paid POSTs are never auto-retried」不变量**；必须删除该子选项。
   - **D-1**：`apiHelper.finishGeneration` 把 `transient`（含 429 `provider_rate_limited`）也写成 **10 分钟粘性能力失败**（`apiHelper.ts:264-277`、`FAILURE_TTL_MS=10*60_000` 在 `:189`）。原报告只注意到「断路器不豁免 transient」，**漏了「一次 429 就把该能力锁死 10 分钟」这一层**；并且锁定期间的**本地拒绝**仍是 `success:false / transient`，照样计入连续失败——只改断路器名单不会恢复可生成性。
   - **A-4**：原报告方案 A 的「`state='unknown'` 超 24h 自动允许 re-ingest / 工具传 `retry=true`」**不可采纳**：前者会在 24h 后静默重复计费，后者等于把「重放付费 POST」的能力交给 Agent 自己调用。应把「未知回执的恢复」留作**仅人工**的独立决定（本轮不实现接口），本轮只做「不再让 Agent 循环/熔断」。
2. **证据薄弱的 2 条**：
   - **「unsupported media type in size 1024x1024」只存在于一份计划文档的**日志格式示例**（`docs/plans/skillrouter-4xx-logging-and-video-404-retry/spec.md:488`），当前保留的 4 份日志（`app/backend/frontend/error`）里 `unsupported media`、`in size` 命中数均为 **0**（12-16 12:35 的 `backend.log:14874` 只有 INFO 行，当时 gateway_code 日志还没上线）。**尺寸假设仍是主假设**（14 次请求 100% 400、全部 1024x1024；网关默认 2048x2048 且其它图片路径都用 2048x2048），但必须标注为「来自计划文档转述，非现存日志直证」。
   - **3.3 / 两次熔断的因果**：422 图片失败在 `apiHelper` 里归类为 `validation`，`agent.ts:616` 的豁免名单**包含 validation**，所以 7 次图片 422 **并没有**给断路器计数；429 只贡献 1 次，另外 4 次连续失败在现有日志里**找不到对应后端非 2xx**（05:57:55 那次熔断前后的 backend 请求全部 200/仅 500 级无）。「429 是压垮骆驼的最后 1 根」是时间相邻推断，不是被日志证明的完整序列；本报告不把它写成已证明的因果。
3. **单一定案：采用「P1 三件套 + P2 三件套」的收敛补丁版（F1–F5，见 §四）**：
   - **F1 超时对齐**（后端 ingest 180s + 三层客户端 300s） + **F2 409 不再循环/熔断**（`failure_class: blocked`、去掉不可执行的「verify」next_step、同轮同 material_id 去重；不新增恢复接口）；
   - **F3 图片默认不再强制 1024x1024**（前端缺省不传 size｜后端用 `limits.defaultSize` 兜底；不自动重试；把 `gateway_message`/`gateway_code` 透传进工具错误详情）；
   - **F4 429 不粘性、不计熔断**（`finishGeneration` 不对 transient 写粘性记录；`agent.ts` 只对 `provider_rate_limited` 例外，配合每次等待 `retry_after_seconds` 的 next_step 与每次回合同能力重试上限）；
   - **F5 P2 三件**（14 处 `logger(f"...", {...})` 改 `extra=`；`translate-search-query` 走 `/api/model-settings/resolve/fast` 并处理 api_type；`thinkingBudget` 识别 `deepseek-flash` 或至少修正模型识别判据，并补测试）。
   - **不采纳**：A② 的自动过期/Agent `retry=true`/新增 reconcile 路由；C 的换尺寸自动重试；D 的「把 transient 整类加入断路器豁免」的宽口径。理由见 §三、§四。

### 二、证据链审计（逐条：是否真在失败路径上 / 是否解释了症状 / 数字复算）

| 报告结论 | 源码/日志复算结果 | 判定 | 评审更正 / 说明 |
|---|---|---|---|
| 3.1 60s 超时 → `unknown` 回执 → 永久 409 | `video_library_service.py:330` `timeout=60` 存在；`client.py:36` `TIMEOUT_MEDIA=180.0`；`transport_error` 对 `TimeoutException` 给 `request_sent=True`；`:316-318` 对 `submitting/unknown` 直接 409；3 个 `.ingest.json` 为 `state=unknown`、mtime 05:14:42/05:15:43/05:17:02 与 `backend.log:17239/17355/17511` 的 ReadTimeout 一一对应 | **成立** | 补充：`backend.log` 共 6 次 ingest ReadTimeout（12-04 3 + 12-17 3）；`cached_materials` 里 `error_message='video_ingest_outcome_unknown'` 的 **6 行**（12-04 的 3 行仍带旧回执，磁盘只剩 3 个 unknown 文件）。成功 ingest 共 **34** 次（backend）/46（app，含更早会话）；12-17 成功 6 次，耗时 6250/33547/38110/29328/23406/26187ms（`backend.log:17374/17630/17777/17840/17910/18051`）——成功耗时上限实际是 **56968ms**（12-04，`backend.log:12346`）、53750/54422ms（`:9153/8847`），不是「峰值 46.2s」；「正常即占 40–77% 额度」应为「已到 95%」。 |
| 3.1 触发比例 6 超时 / 45 次 200 | materialize-video 200 共 **45**（11-29 17 + 12-04 22 + 12-17 6）；409 共 **8**（12-04 4 + 12-17 4，其中 12-17 第 4 次为 05:20:31 的 0.025s 锁死回执，`backend.log:17879-17880`） | **成立** | 「6 次超时 / 45 次 200」分母是 materialize-video 200 次数（不是 ingest 201 次数），注释建议写清。 |
| 3.1 `unknown` 之后所有调用 409、无恢复入口 | `video_library_service.py:316-318/342-350` 成立；全仓 `reconcile` 仅 1 处文案；网关 `/api/v1/media/` 下确无按 sourceUrl 查询的路由（`assets/[id]`, `audio/speech`, `images/generations`, `ingest`, `jobs/[id]`, `jobs/[id]/cancel`, `search/*`, `videos/generations`）；网关 `src/lib/media/reconciliation-debt.ts` 确存在 | **成立** | 同时注意：非 ReadTimeout 的 **网关明确 5xx 拒绝** 也会被 `request_sent = error.http_status >= 500` 判成 sent=True → `unknown` 永久锁（例：`capability_unavailable` 503、明确未受理的 502）。`video_adapter.py:45` 有 `_DEFINITIVE_REFUSALS = {'capability_not_configured','capability_unavailable'}` 这个先例，**video_library_service 没有**对应豁免（见 §三 A-3）。 |
| 3.1 失败的 409 不带 `failure_class` → 计熔断 | `materializeVideo.ts:39-46` `failure()` 的 `error_details` 只有 `{retryable, ...details}`，无 `failure_class`；`agent.ts:614-617` 豁免只认 `configuration/blocked/cancelled/policy/validation/user_input` | **成立** | 需补：`failure_class` 必须放在 `error_details.failure_class`（`agent.ts:617` 只读这一层）。`materializeVideo.ts:42` 的 next_step 让模型「verify its result」，系统里无此能力，正是循环来源。 |
| 3.2 图片 100% 400/422，固定 `size=1024x1024` | 前端 `generateAiImage.ts:66-69` 默认 width/height=1024、`SIZE_MAP` 兜底 1024x1024、body 始终带 `size`；后端 `image_adapter.py:128-134/198-202` 原样/`nearest_size` 后发送；12-17 `Ark image generation (legacy)` 14 行全部 `size=1024x1024, count=1`（`backend.log:2107-2248`(11-29 6)、`:14870`(12-16 1)、`:16763-16888`(12-17 7)，均 `size=1024x1024`）；`backend.log` 里 12-17 7 次 `ark-image/generate` 全部 422；12-16 1 次 422；11-29 6 次 422 | **成立** | **计数更正**：`app.log` 中 `POST media/images/generations -> 400` **21 行** = 14 次请求的 INFO 行（6+1+7）+ 仅 12-17 才有的 7 行 WARNING（`gateway_code=invalid_request`）；**请求数 14，不是 21 次**。`backend.log` 对应也是 14 个 INFO 行（12-17 才多 7 行 WARNING）。另有一次 502（11-20）。 |
| 3.2 「12-16 网关原文：unsupported media type in size 1024x1024」 | 该字符串**只在** `docs/plans/skillrouter-4xx-logging-and-video-404-retry/spec.md:488`（该 spec 的「日志契约」示例行）出现；现存 `app/backend/frontend/error.log` 中 `unsupported media` 命中 0、`in size` 命中 0。12-16 12:35 的 `backend.log:14874` 只有 INFO `-> 400`、`:14875` `Response: 422`（当时 gateway_code 日志尚未上线）。12-17 的 WARNING 原文是 `gateway_code=invalid_request message=the provider refused the request as invalid; check the parameters` | **证据等级降低（转述，非直证）** | 不能把该原文当成交互日志引用；但「1024x1024 被拒」仍是**主假设**：① 14/14 全为 1024x1024 且 0 成功；② `aragon-router/src/lib/media/limits.ts` `DEFAULT_IMAGE_SIZE='2048x2048'`、`IMAGE_SIZES` 含 1024x1024；`ark-image.ts:73` 用 `readChoiceField(body,'size',IMAGE_SIZES,DEFAULT_IMAGE_SIZE)` → 1024x1024 是合法枚举值会被转发到上游；③ 本应用其他图片路径（`ark_image_service.py:62 GRID_PACK_SIZE=2048x2048`、`storyboard_service.py:78 STORYBOARD_IMAGE_SIZE=2048x2048`、`video_cover_job_service.py:339-343`）全部是 2048/1280/720，**唯一产出 1024x1024 的就是 `generateAiImage`**。④ 4xx 的原因在网关侧被 `CLIENT_FAILURE_MESSAGES['invalid_request']` 改写成通用句，本条更像是「默认尺寸不匹配上游」而不是「请求参数全错」。**结论仍推荐 F3，但实施后需在真机确认一次**（见 §四 验收）。 |
| 3.3 429 `router_busy` 归 `provider_rate_limited` / `transient`，不在豁免名单 | `apiHelper.ts:194-200` `GENERATION_ERROR_CODES` 无 `router_busy`；`:286-294` status 429 → `provider_rate_limited`，non-validation/non-configuration → `transient`；`agent.ts:614-617` 豁免名单无 transient；`backend.log:16942-16945` 05:12:43 429；`error.log:2808` 10:12:43.854Z（本地 05:12:43）熔断 | **「429 计入 1 次」成立；「429 导致熔断」的完整因果不成立/证据不足** | 422 图片是 `validation` → 豁免，不计；`egress/download` 503（`robots_unavailable`）与 `egress/request` 403（`robots_disallowed`）经 `egress_policy` 为 `failure_class=policy` → 也在豁免名单 → 不计；这 7+2 个可见失败都不计数，**无法解释 05:12:43 之前已达 4 次的计数**。另外 **`apiHelper.ts:264-277` 的 `finishGeneration` 对 transient 也写 10 分钟粘性 `capability_failure`**（原报告未提）：一次 429 后接下来所有 `generate_ai_video` 在 `acquireGeneration` 就本地拒绝（零 POST），但该结果仍是 `success:false / failure_class=transient`，**同样被 `agent.ts:633` 记一次失败**——所以只改豁免名单不解决问题，还要让 transient 不粘性。05:57:55 第二次熔断（`error.log:2881-2882`）前后的 backend（05:56–05:58）**没有任何 4xx/5xx**（合成/下载全成功，见 `backend.log:19884-20198`），产生它的 5 次失败在现有日志里不可见——不能把它归因为 materialize/image 或 429。 |
| 3.4 `logger.info(f"...", {...})` ValueError | `video_composition_service.py:2427-2433` 为 f-string + dict 第二位置参数；`error.log:2815-2880` 4 段 `--- Logging error ---` + traceback（`unsupported format character '?' (0x6de1) at index 46`）；`backend.log` 另 2 处 | **成立** | 机制补精确：logging 对「唯一位置参数且为非空 Mapping」有特例（`args=args[0]`），所以**只有当 f-string 文本里出现字面 `%` + 非法格式字符时**才抛 `ValueError`；空 dict `{}` 或普通 `'msg'`+dict 会抛 `TypeError: not all arguments converted...`（本地复现）。本仓同类隐患是 **14 处 `logger.<lvl>(f"...", {dict})`**（AST 全仓扫描）：`routers/video_router.py:985,1007,1014,1057,1231,1278`、`services/sentence_tts_service.py:241`、`services/tts_service.py:232,242`、`services/video_composition_service.py:1928,1952,2202,2427,2449`；另有约 199 处「普通字符串+dict」只有在消息含字面 `%` 时才炸（潜在同类）。「15+ 处」应按 14 处精确列出。 |
| 3.5 附注 | `backend-services/basic-service/app/services/model_settings_service.py:708-763` 的 `resolve` 回落链为 `fast → chat`，所以 `/api/model-settings/resolve/fast` 在 fast 槽未单独配置时会回落 chat 槽（技能路由的 chat 槽同样为 `deepseek-flash`/skillrouter），修复 F5b 要走这个 endpoint。 | 佐证 | 不改方案。 |
| 3.5 translate-search-query 401 | `src/app/api/translate-search-query/route.ts:4-18` 直读 `FAST_LLM_*`/`LLM_*` env；根 `.env` 的 `LLM_API_URL=https://dashscope.aliyuncs.com/compatible-mode/v1`；`frontend.log:8455-8471` 记录 URL/模型 `qwen3-next-80b-a3b-instruct`/401 `invalid_api_key`；`searchAudio.ts:20-33` 捕获失败后回退中文查询 | **成立** | 修复时注意：`/api/model-settings/resolve/fast` 返回可能带 `api_type`（Anthropic 协议时路径是 `/v1/messages`，不是 `/chat/completions`）；`chat/route.ts:48-89` 是最小复用样例（resolve 优先，env 仅兜底）。`backend-services/basic-service/.env` 里是 `open.bigmodel.cn/api/anthropic`，不能假设协议恒为 OpenAI。 |
| 3.6 thinkingBudget 不识别 `deepseek-flash` | `thinkingBudget.ts:19-35` 无 flash 模式；`error.log:2813`（05:29:32）`model=deepseek-flash … reasoning=false answerChars=0 reasoningChars=3893 maxTokens=2048 desired=2048`；DB `integration_credentials.skillrouter` 的 5 个槽均为 `deepseek-flash`、`slot_protocols` 全 openai | **成立（模型误判为真）** | 报告说「另有 5 条 `LLM_OUTPUT_TRUNCATED`」——数量对，但它们在 **11-29～12-16**（`error.log:2474,2475,2777,2781,2791`），**不是** 12-17 这次会话、日志没写 model，不能归到 `deepseek-flash` 名下。12-17 只有 1 条 `LLM_EMPTY_OUTPUT`（原因码不是 TRUNCATED，因为 `streamLlmChat.readStream` 的 `sawText` 只统计 content，reasoning 不算正文）；另全库 6 条 `LLM_INCOMPLETE_STREAM` 也都在更早日期。修 `thinkingBudget` 补模式是对的；「reasoningChars>0 就改预算」不能对已发请求生效（预算在请求前算好），只能做成显式模型模式或调用方识别到 reasoning 后重试一次（后者增加一次付费调用，不建议默认）。 |
| 3.7 62ff1616 已覆盖 | `git log -1 62ff1616` 存在；12-17 05:08:30 thumbnail 409 共 **20** 次（`backend.log:16312-16397` 区间）、404 4 次；12-17 `retry=1` 计数 **0**（11-29 16、12-04 16、12-16 48）；DB `cached_materials` Pexels：`failed 432`（其中 `cached_file_missing` 426、`video_ingest_outcome_unknown` 6）、`ready 6`、`pending 75`、`downloading 8` | **成立** | 无更正。 |

**替代解释审计**：
- 「`size=1024x1024` 假设」可能被什么推翻？(a) 内容审核：14 条 prompt 各不同、含普通场景词，`content_rejected` 会被网关归为 422 而不是 400 `invalid_request`；(b) 模型名/Key/额度问题：其它能力正常，且同一 Key 视频/音频/搜索均 200，图片每次都迅速失败（~1.1-3s，`backend.log:16758/16767/…`），非上游超时；(c) 参考图问题：这些请求未带参考图（工具不传）。→ 尺寸不匹配仍是最高概率；但**保留「实施后真机验证」的验收门**。
- 「05:12:43 熔断是 429 造成」的反例见上表；能确定的只有「429 属于本不该计数的瞬时失败」这一缺陷本身。
- 「materialize 409 是唯一熔断源」不成立：`materializeVideo` 的 409 在 05:14–05:20，而两次熔断发生在 05:12:43 和 05:57:55（在前者之前、后者附近 materialize 都是 200/409 早于 05:20 结束）——3.1 证据 5 的「必然在 5 次内触发熔断」是理论推演，不是本会话已发生的观测。

### 三、候选方案边界用例审计（会漏/会回归的点）

| # | 位置 | 漏掉的边界 | 后果 | 必须补的动作 |
|---|---|---|---|---|
| **A-1（阻断）** | `video_library_service.py:330` 与客户端三个 `180_000` | ingest 改 180s 后，`materialize-video` 的总耗时可到 **ingest 180s + TIMEOUT_ASSET 120s**；`src/app/api/material/materialize-video/route.ts:5 timeoutMs: 180_000`、`src/lib/video-editing-agent/tools/materializeVideo.ts:68 timeout: 180_000`、`src/components/video/services/videoSearchService.ts:492 timeoutMs: 180_000` 都还是 180s。现场已出现 66.478s 成功（`backend.log:17876-17877`，其中 ingest 29.3s + 资产下载/校验 ~37s） | 只是把超时从后端挪到 BFF/工具：后端还在下载、前端先报 `video_download_outcome_unknown`，随后 Agent 再调一次才能读到已保存的 asset 回执（不会重复计费，但多一轮失败+可能计熔断） | **四层一起改**：后端 `INGEST_TIMEOUT_SECONDS = TIMEOUT_MEDIA`（180s，具名常量+注释写明实测 57s 峰值）；BFF `timeoutMs: 300_000`；`materializeVideo.ts timeout: 300_000`；`videoSearchService.ts timeoutMs: 300_000`。三处客户端常量同时改，并在源码注释互相引用。验收：把 ingest 的 mock 延迟设 61s → 后端仍 200；用测试断言三处数值相等关系（BFF/工具/服务 ≥ 后端 ingest+asset 上限）。 |
| **A-2（阻断）** | 方案 A②「unknown 超 24h 自动允许 re-ingest / retry=true」、方案 A ③「新增 reconcile 路由/字段」 | 自动过期 = 静默重复付费 POST；让 Agent 可传 `retry=true` = 把付费重放交给模型；新增 reconcile 路由既没有网关查询接口支撑，也会破坏 `tests/test_video_library_materialization.py::test_router_unknown_ingest_is_persistent_and_not_reposted`（`AsyncMock` 断言 `post.await_count == 1`）与 `test_restart_with_unresolved_receipt_never_posts_again`（`post.assert_not_awaited()`） | 违反 CLAUDE.md 不变量、破坏既有测试、增加无谓 API 面 | **本轮不做**。保留「`unknown` 永不自动重放」不变量；把「人工解锁」单列（文档写清：只能由用户手动清理 `.ingest.json` 或后续独立的显式确认 UI，不走 Agent 工具、不自动）。状态机仅补 A-3 的**明确拒绝**分支（不改不变量）。 |
| **A-3** | `video_library_service.py:342` `sent = error.details.get('request_sent', error.http_status >= 500)` | 网关**明确 5xx 拒绝**（如 `502 upstream_unavailable`、`503 capability_unavailable/capability_not_configured`，根本没有创建资产）也被写成 `unknown` 永久锁；`video_adapter.py:45/92-97` 已有 `_DEFINITIVE_REFUSALS` 先例 | 「网关一次正常拒绝」就永久毁掉候选，比 60s 超时触发面更大 | 在 `_router_file` 的 except 里先判「明确拒绝」：`error.code in {'capability_not_configured','capability_unavailable'}`（以及 5xx 且 `request_sent is False`）→ `state='rejected'` 并原样抛出；其余 sent → `unknown`。补一个参数化单测：`capability_unavailable` 5xx 后回执为 `rejected`、可再次 POST。 |
| **A-4** | `materializeVideo.ts:42` + `failure()` | 只把 next_step 改成另一句英文不够：当前 `failure()` 返回无 `failure_class`；`blocked` 只豁免熔断（「既不计数也不重置」），不限制 Agent 再调；同 turn 内重复调用同一 material 虽只 0.025s 409，但可耗掉 80 次调用预算 | 仍是循环（只是不熔断）；且 `video_download_outcome_unknown`（工具 catch 网络异常，含客户端 300s 超时）需与 409 区分：前者 next_step 允许「同 material 重取已有回执」是正确的（后端有 asset 回执时第二次直接 GET 成功） | `failure(code, retryable, details)` 接收并写入 `error_details.failure_class`；仅 `video_ingest_outcome_unknown` 用 `failure_class: 'blocked'`，next_step 改为「不要重试此 material_id；告诉用户该素材结果未知，选择其它候选或请用户处理」；工具内对同一 turn 的 `material_id` 加 `video_ingest_outcome_unknown` 记忆（第二次起本地返回同一失败，零 HTTP）；`video_download_outcome_unknown` 保持现有 next_step（`materializeVideo.test.ts:174` 断言 `next_step` 含 `materialize_video`，不能改）且也标 `transient`（或保持不计熔断：注意该 catch 目前也无 failure_class→现在会计数，应补 `failure_class:'transient'`）。 |
| **C-1（阻断）** | 方案 C「收到 400 后按 limits.sizes 换尺寸重试 1 次」 | 网关对每个 POST 没有幂等键；即使前一次是 400，也不保证上游没做任何计费前置；CLAUDE.md 明令 paid POST 不自动重试；`image_adapter.py:9-11` 文档也写「a paid POST is sent exactly once」 | 违反不变量；且 400 时 `image_adapter._run_batches` 首 batch 直接 raise（`:168-170`），测试 `test_first_batch_failure_propagates_and_is_not_retried` 断言 `count==1` | **不重试**。改为「一次就送对的尺寸」：前端未指定宽高时不传 `size`（绝不再默认成 1024x1024）；后端 `generate_via_router` 取 `limits.get('defaultSize')`（缺失才回退 2048x2048）作为「应用默认请求」的映射目标；`nearest_size` 仍对显式用户尺寸生效。验收：mock capabilities `defaultSize=2048x2048` + 请求 1024x1024 → 网关收到 2048x2048 且只一封 POST；请求带 1280x720 时保持 1280x720。 |
| **C-2** | 方案 C②「把 gateway_message 拼进 notes/错误详情」 | 前端 `apiHelper.parseGenerationFailure:295-301` 的 details 白名单只复制 `local_status/upstream_status/proxy_status/retry_after_seconds/request_id/provider_request_id`，**`gateway_message` 与 `gateway_code` 被丢掉**；`generateAiImage.ts:87-98` 的 `data` 来自 BFF 透传的 `error_details`，但经过 `parseGenerationFailure` 后只留上述键；另外 `RouterError.public_details()` 已带 `gateway_message`（`errors.py:99-101`）——是前端白名单丢了它 | 模型/用户依旧看不到「尺寸被拒」的原因，只能看到 `provider_validation` | 在 `parseGenerationFailure` 的 details 白名单加 `gateway_code` 与 `gateway_message`（`gateway_message` 仅当字符串时按 `safeFailureText` 截断 ≤300 字符，避免 HTML/长文本进上下文）；`generationFailure` 的 `next_step` 对 `provider_validation` 已有「修正请求参数后再调用」；`generateAiImage` 的 `width/height` schema 描述与默认值同步改为「省略即用服务商默认尺寸」；后端 `image_adapter` 返回 notes 已存在（`:205-207`），保留。 |
| **D-1（阻断）** | `apiHelper.ts:264-277 finishGeneration` | `['validation','user_input','cancelled']` 之外的**所有** failureClass（含 `transient`）都会写入 `failures` WeakMap 并返回 `{...failure, capability_failure}`，TTL=`Math.max(10min, retryAfter)`（`:189,:272`）。**一次 429 `provider_rate_limited` 后，10 分钟内每次 `acquireGeneration` 都直接本地返回该失败**（`generateAiVideo.configuration.test.ts:47-54` 只测了 `provider_authentication`（configuration）的跨回合粘性，没测 transient）；并且本地拒绝结果仍是 `success:false + transient`，照样被 `agent.ts:633` 计数 | 只按报告 D 改 `agent.ts` 豁免，Agent 仍无法再生成（要等 10min），且每次试探仍计失败 → 仍会被熔断 | `finishGeneration`：`transient` 不写粘性记录（与 validation/user_input/cancelled 同列，直接 return failure）；或在 `[validation,user_input,cancelled,transient]` 里返 `failure` 不写 record。补测试：`finishGeneration(..., generationFailure('provider_rate_limited','transient'), rev)` 后 `acquireGeneration` 返回 `null`；`configuration`/`provider_authentication` 仍粘性（既有测试保持绿）。 |
| **D-2** | `agent.ts:614-617` 豁免名单 | 把整个 `transient` 加入豁免会让**所有**瞬时失败（网络抖动、上游 5xx、`network_error`、`download_failed`...）都不计熔断；`agent.circuitBreaker.*` 的语义「5 次真失败仍熔断」可能被弱化（`capabilityFailures.test.ts:244-253` 明确断言 `download_url` 的 transient 不熔断、未知 isError 仍熔断——有既有先例，但该豁免是 isolatedReadFailure 白名单，不是全部 transient） | 弱化熔断保护，异常循环 | **只豁免 `details.error_code === 'provider_rate_limited'`（且在 `expectedClassifiedFailure` 之外单列 `expectedTransientRateLimit`）**，或更保守：仅对 `failure_class==='transient' && error_code==='provider_rate_limited'` 豁免；其它 transient 按原规则。`generateAiVideo` 收到 429 时 `generationFailure` 的 `next_step` 目前是通用「停止此生成分支」（`apiHelper.ts:233-234`），需要为 `provider_rate_limited` 返回「等待 retry_after_seconds 后显式重试一次；每个能力本回合最多 1 次」；补 `agent.circuitBreaker.rateLimit.test.ts`：5 次 `provider_rate_limited(transient)` 不熔断、5 次 `provider_error` 仍熔断、5 次未分类 `success:false` 仍熔断。`GENERATION_ERROR_CODES` **不必**加 `router_busy`/`router_quota_exceeded`（status 429 已归为 provider_rate_limited，改码还会影响前端文案表）——该子项删除。 |
| **D-3** | `generateAiVideo.ts:118-126` 409 路径 / `apiHelper.ts:264` | 409 分支只刷新 models，`parseGenerationFailure(409, ...)` code 走 `video_configuration_changed`? 若响应 `error_code` 是后端 `video_configuration_changed` 且不在 GENERATION_ERROR_CODES 里 → 落到 `provider_error`/transient，而不是 validation（原测试 `generateAiVideo.configuration.test.ts:56-65` 依赖 `failureClass: 'validation'`——说明当前 response 的 error_code 能命中列表？`video_configuration_changed` 在列表内 `:198`）。但 `router_busy` 不在此列表，若后端返回 `error_code:'router_busy', status 429` 依然 status 分支出 provider_rate_limited。 | 无直接新回归，但改 F4 时不能动 `video_configuration_changed` 的分类 | 保持 `GENERATION_ERROR_CODES` 与 `generateAiVideo.configuration.test.ts` 断言；F4 只改 429 豁免和 transient 粘性。 |
| **E-1** | `video_composition_service.py:2427` 等 | 报告说「15+ 处」，AST 精确为 **14** 处 f-string+dict；另有 ~199 处 plain-string+dict 只在消息中出现字面 `%` 时抛（潜在同类，本次可不动但要注明）；修法若改成 `%`-style 且把 dict 当第二参数，`%s` 之外的写法仍会炸；建议 `extra={...}`（formatter 不渲染 extra，但绝不格式化报错）或直接拼单 f-string | 修错方式仍会复发（如 `f"...{x}" % dict`） | 14 处逐一改 `extra={...}`（保留结构化字段但不进入 message；需要落日志内容就 `logger.info("... %s", value)` 单值格式或 `f"..."` 单参数）；不新增日志框架；补一条 pytest 扫描/断言没有 `logger.<lvl>(f"...", {` 字样（可用 AST）防止复发。 |
| **E-2** | `translate-search-query/route.ts:4-18/161-168` | 只改「读 model_settings_service」不够：resolve 可能给 Anthropic 协议；当前代码写死 `/chat/completions` + `Authorization: Bearer` | 换成 Anthropic 时 404/401 | 参照 `src/app/api/chat/route.ts:48-89`：先 `GET /api/model-settings/resolve/fast`（失败再回退 env），按 `api_type` 构造 URL/Auth；不把 key 打日志（现有 `console.log` 打 URL/model 可以，别打 key）；`searchAudio.ts` 的「翻译失败回退中文查询」保留。验收：stub resolve 返回 skillrouter 的 fast 槽 → 收到 200 翻译；resolve 404/失败 → 回退 env 不崩。 |
| **E-3** | `thinkingBudget.ts:19-35` | 只加 `/deepseek[-_ ]?flash/i` 能覆盖当前配置；若用户换别的路由别名（如 `ecliptrix-fast`）仍会误判。`reasoningChars>0` 在 stream 结束后才能知道，改预算需重跑一次（多一次 LLM 调用）；报告「判 reasoningChars>0 即按推理模型给 4096」不可在请求前生效 | 换别名再次失败，或引入额外调用成本 | 主修：`REASONING_MODEL_PATTERNS` 加 `/deepseek[-_ ]?flash/i`（并在 `thinkingBudget.test.ts` T2 的 `it.each` 加 `'deepseek-flash'`）；可选兜底：`thinkingPhase.ts` 在 `code==='LLM_EMPTY_OUTPUT' && reasoningChars>0` 时把日志 `cause` 记为可读值（如 `cause=reasoning_only`），不做自动二次调用；`parseThinkingOverride('4096')` 仍可作运维开关。 |

### 四、最终推荐修复（单一定案：F1–F5 收敛补丁）

> **定案：采纳 F1–F5 的收敛补丁版；对原报告方案 A 的 ②、C 的换尺寸重试、D 的 transient 全量豁免明确否决。**
> 理由：① 超时错配是唯一有完整现场闭环（6 次 ReadTimeout ↔ 3 个 unknown 回执 ↔ 永久 409）的根因，必须改；但同时必须修客户端预算，否则只是把超时从后端挪到前端。② 付费 POST 不重放是 CLAUDE.md 的硬不变量，任何「自动/Agent 可触发」的重放都不允许；`unknown` 只能留给人工处理，本轮不改它的状态机（只补「明确拒绝不写 unknown」）。③ 图片 1024x1024 的现场证据是 14/14 失败 + 其他路径均 2048x2048，但「尺寸」的日志原文只是计划文档转述——所以只做「一次送对尺寸 + 透传原因」，不做「失败后再发一次 POST」，并加一条真机验收。④ 429 的根因不只是断路器名单，**`finishGeneration` 把 transient 写成 10 分钟粘性**才是让能力不可恢复的关键；两处一起改，且只豁免 `provider_rate_limited`，不弱化其它真失败的熔断。

| 步 | 文件 / 位置 | 动作（实施契约） | 验收判据 |
|---|---|---|---|
| **F1** | `backend-services/basic-service/app/services/video_library_service.py:326-330`；`src/app/api/material/materialize-video/route.ts:4-7`；`src/lib/video-editing-agent/tools/materializeVideo.ts:67-70`；`src/components/video/services/videoSearchService.ts:490-492` | 后端具名常量 `INGEST_TIMEOUT_SECONDS = TIMEOUT_MEDIA`（180.0）并注释实测 ingest 23–57s；BFF `timeoutMs: 300_000`；`materializeVideo` `timeout: 300_000`；`videoSearchService` `timeoutMs: 300_000`（后三者互相注释引用，值是 `INGEST(180s)+TIMEOUT_ASSET(120s)+余量`）；不改 `TIMEOUT_ASSET`、不改客户端 `retry:false` | ① 源码 grep 四处时间符合关系（3 个 300_000 + 1 个具名常量 180）；② pytest 现有 `test_video_library_materialization.py` 全绿；③ 新增测试：mock `AsyncRouterClient.post` 延迟 61s（或断言传参 `timeout==` 常量 180）→ 不再触发 60s 读超时语义 |
| **F2** | `video_library_service.py:341-351`；`src/lib/video-editing-agent/tools/materializeVideo.ts:39-46,75-88` | 后端：`error.code in {'capability_not_configured','capability_unavailable'}` 的明确 5xx 拒绝 → 回执 `rejected` 而不是 `unknown`（参照 `video_adapter.py:45`）；`materializeVideo.ts`：`failure()` 把 `failure_class` 写入 `error_details`；`video_ingest_outcome_unknown` → `failure_class:'blocked'` + next_step「不要重试此 material_id，选择其它候选或告知用户需人工处理」（删除「verify its result」）；工具内同 turn 同 material 的 `video_ingest_outcome_unknown` 去重（第二次起零 HTTP 返回同一失败）；`video_download_outcome_unknown` 保留原 next_step（`materializeVideo.test.ts:174` 断言含 `materialize_video`）并补 `failure_class:'transient'`；**不新增** `allow_reconcile` / `retry=true` / 自动过期 | ① 既有 `test_router_unknown_ingest_is_persistent_and_not_reposted`、`test_restart_with_unresolved_receipt_never_posts_again` 保持绿（`post.await_count==1` / `assert_not_awaited`）；② 新增后端测试：`capability_unavailable` 5xx → 回执 `rejected`、可再次 POST；③ 前端新增测试：409 `video_ingest_outcome_unknown` → `details.error_details.failure_class==='blocked'`、next_step 不含 "verify"、同 turn 第二次调用 fetch 不再增加、`agent.state` 连续 5 次同失败不触发 `error{tool_failures}`（因为 blocked 属豁免）且 80 调用预算不被同 material 耗光 |
| **F3** | `src/lib/video-editing-agent/tools/generateAiImage.ts:66-69,84`；`backend-services/basic-service/app/services/skillrouter/image_adapter.py:128-134,183-208`；`src/lib/video-editing-agent/tools/apiHelper.ts:295-301` | 前端：`width/height` 均缺省时不传 `size`（`body` 不带 `size`），显式传了才用 `SIZE_MAP`；schema 描述更新为「省略由服务端选用默认尺寸」；后端：`generate_via_router` 从 `limits` 读 `defaultSize`（缺省回退 `'2048x2048'`），当请求 size 等于应用旧默认 `1024x1024` 时改送 `defaultSize` 而非 1024x1024（保留 `nearest_size` 对显式尺寸的映射，`_request_body` 仍可显式传 `used_size`）；不新增任何失败后重试；`parseGenerationFailure` 白名单补 `gateway_code`、`gateway_message`（字符串经 `safeFailureText` 截 300） | ① 单测：前端无参 `execute({prompt})` 的请求体无 `size`；② 后端 fake gateway：`limits.defaultSize=2048x2048` + 请求 1024x1024 → `POST` body `size==='2048x2048'` 且 `fake_gateway.count("POST", IMAGES)==1`；请求 1280x720 → body 1280x720；③ `generateAiImage` 收到网关 `422 {error_code:'router_invalid_request', error_details:{gateway_message:'unsupported ...'}}` → `parseGenerationFailure` 的 details 里能看到 `gateway_message`/`gateway_code`；④ 既有 `test_skillrouter_image.py` 全绿（`test_size_not_offered_is_mapped...` 等）；⑤ 真机验收：SkillRouter 路由下 `generate_ai_image` 无参调用 1 次 → 200 并落盘（若仍 400，说明不是尺寸问题，需把 `gateway_message` 带回再判定——本步不自动重试） |
| **F4** | `src/lib/video-editing-agent/tools/apiHelper.ts:264-277`（+`189` 的 TTL 说明）；`src/lib/video-editing-agent/agent.ts:614-617,633-640`；`apiHelper.ts:230-236` | `finishGeneration`：`['validation','user_input','cancelled','transient'].includes(failure.failureClass)` 时直接 `return failure`（**transient 不写粘性记录**）；`generationFailure` 对 `error_code==='provider_rate_limited'` 的 `next_step` 改为「等待 retry_after_seconds 后显式重试一次；每个能力本回合最多重试一次」；`agent.ts` 在 `expectedClassifiedFailure` 之外新增 `expectedRateLimit = softFailure && event.isError!==true && details?.error_code==='provider_rate_limited' && details?.error_details?.failure_class==='transient'`，把 `failed` 与重置分支排除在它之外（「既不计数也不重置」，与 guard 成功路径一致）；**不改** `GENERATION_ERROR_CODES`（不把 router_busy 塞进去） | ① 新增 `agent.circuitBreaker.rateLimit.test.ts`：5 次 `provider_rate_limited(transient)` 不触发 `error{tool_failures}`、不 abort；5 次 `provider_error`（未分类）仍熔断；5 次 `download_url` 的 transient 仍按现有 isolatedReadFailure 行为不熔断；② `generateAiVideo.configuration.test.ts` 保持绿；③ 单测：`finishGeneration(..., generationFailure('provider_rate_limited','transient'), rev)` 后 `acquireGeneration(ctx, cap, rev) === null`（不粘性），而 `provider_authentication/config` 仍粘性；④ 429 返回 `retryable:true`、`retry_after_seconds` 透传（`parseGenerationFailure` 白名单已含该键） |
| **F5a** | 14 处 `logger(f"...", {dict})`：`video_router.py:985,1007,1014,1057,1231,1278`、`sentence_tts_service.py:241`、`tts_service.py:232,242`、`video_composition_service.py:1928,1952,2202,2427,2449` | 统一改 `logger.info("...", extra={...})`（或单参数字符串）；不把 dict 当第二位置参数；299 其余处不批量改动但加一条防复发测试（AST 扫描 `logger.<lvl>(f"...", {...})` == 0） | ① `error.log` 形状的复现单测（caplog 模拟 `BGM ... (15% + 淡入淡出)` + dict）不再出现 `--- Logging error ---` / ValueError；② `pytest tests/test_*logger*` 或新增 AST 测试 0 命中；③ 全量 pytest 相关文件通过 |
| **F5b** | `src/app/api/translate-search-query/route.ts:4-18,145-178` | 与 `src/app/api/chat/route.ts:48-89` 同源：先 `GET ${BACKEND_URL}/api/model-settings/resolve/fast`（取 `api_url/api_key/model_name/api_type`），拿到有效 key 才用；失败才回退 env（保留现有 env 路径）；按 `api_type` 选择端点与鉴权；不记录 key | ① 新增/既有测试：stub resolve 返回 openai 协议 → 200 翻译；返回 anthropic 协议 → 走 `/v1/messages`；resolve 失败 → 回退 env 且不崩；② 现有搜索链路不受影响 |
| **F5c** | `src/lib/video-editing-agent/thinkingBudget.ts:19-35`；`src/lib/video-editing-agent/__tests__/thinkingBudget.test.ts:25-37` | `REASONING_MODEL_PATTERNS` 增加 `/deepseek[-_ ]?flash/i`；`T2` 的 `it.each` 加 `'deepseek-flash'`；可选把 `cause` 对 `LLM_EMPTY_OUTPUT + reasoningChars>0` 标为可读值，但不自动重发 LLM 请求 | ① `thinkingBudget.test.ts` 通过（T2 含 deepseek-flash → reasoning:true、maxTokens 4096）；② `pytest`/`vitest` 相关全绿；③ 用 `model=deepseek-flash` 调用 resolve → `budget.reasoning===true` |

**明确不做（并写明原因）**：
- **不复用/不新建 reconcile 接口，不对 `unknown` 做自动过期，不把 `retry=true` 暴露给 Agent**（违反 paid-POST 不重放不变量；现有 2 条 pytest 断言是护栏）。
- **不按 `limits.sizes` 在收到 400 后自动换尺寸重试**（同样违反不变量且没有「第一次没扣费」的保证）；只做「一次送对」（F3）。
- **不把整个 `transient` 加入断路器豁免**（会弱化熔断保护）；只豁免 `provider_rate_limited` 并经 `finishGeneration` 修粘性。
- **不改网关代码**（`aragon-router` 是独立部署项目；CLAUDE.md 的 `skillrouter` 不变量与 spec §1.3 均要求只在 Ecliptrix 侧修）。
- **不重复修 3.7（62ff1616 已覆盖）**，不把 05:57:55 第二次熔断写成已定位原因。

**实施后需同步更新的既有测试/断言（避免下一节点直接红）**：
- `backend-services/basic-service/tests/test_video_library_materialization.py`（`test_router_unknown_ingest_is_persistent_and_not_reposted:92-110`、`test_restart_with_unresolved_receipt_never_posts_again:661-681` 必须原样绿；新增「明确 5xx 拒绝 → rejected」用例）。
- `backend-services/basic-service/tests/test_skillrouter_image.py`（`test_size_not_offered_is_mapped_to_nearest_ratio_and_noted:76-84`、`test_first_batch_failure_propagates_and_is_not_retried:117-130` 保持绿；新增 `defaultSize` 用例）。
- `src/lib/video-editing-agent/tools/__tests__/materializeVideo.test.ts`（`:48-61` 的 429 路径、`:153-191` 的 receipt/取消/幂等/429 断言；`next_step` 含 `materialize_video` 只对 `video_download_outcome_unknown` 断言，不能误改这条）。
- `src/lib/video-editing-agent/__tests__/capabilityFailures.test.ts:244-253`（`download_url` 的 5 次 transient 不熔断、未知异常仍熔断）与 `agent.circuitBreaker.stillGuard.test.ts`/`agent.circuitBreaker.subtitles.test.ts` 仍绿；新增 `agent.circuitBreaker.rateLimit.test.ts`。
- `src/lib/video-editing-agent/tools/__tests__/generateAiVideo.configuration.test.ts:47-65`（`provider_authentication` 粘性、`video_configuration_changed` validation）；`agent.systemPrompt.test.ts:40-66`（显式重试解禁逻辑）。
- `src/lib/video-editing-agent/__tests__/thinkingBudget.test.ts:25-37`（T2 加入 `deepseek-flash`）。
- `backend-services/basic-service/app/logger.py` 无需改（F5a 只改调用点）；若 `extra=` 字段不进 `message` 是预期（原日志只展示 message，不丢任何原有可见内容）。

**风险与回滚**：
- F1 把客户端三处 180s→300s：无功能面变化，可单独回滚（不改变付费语义）。
- F2 的 `blocked`/去重：只是让模型不再重复调同一个已锁定的 material；不改变 `unknown` 的判定，不重放 POST；如担心 blocked 让模型转向其它候选失败，可回退为「原样 409 + 不豁免」的旧行为（代价是回到循环）。
- F3：若真机验证发现 400 不是尺寸原因，**不要**再加自动重试；把 `gateway_message` 已透传起来后再定位（这是本步的止损点）。
- F4：只放行 `provider_rate_limited`，其余失败路径计数/熔断不变；改 `finishGeneration` transient 不粘性后，一次 429 后的下一次显式调用会真的 POST（遵守用户显式重试），需靠 `next_step` 与每回合重试上限约束；若担心多计费，可把 transient 记录 `expiresAt = Date.now() + max(0, retryAfter)*1000`（而不是 10 分钟）作为备选，但默认取「不写粘性」。
- F5：低风险独立项，可与主修复同批或拆单；F5a 不改变日志可见 message，`extra` 只是防未来 `%` 复发。

### 五、结论

**最终推荐修复（单一）：F1–F5 收敛补丁（超时四层对齐 + 409 blocked/去重/next_step + 图像一次送对尺寸并透传 gateway_message + 429 非粘性与豁免 + 14 处 logger/翻译 fast 槽/thinkingBudget 的 P2 三件）。** 其余原方案里的「自动过期/Agent retry/新增 reconcile 路由」「图片失败换尺寸重试」「transient 全量豁免」三处**否决**；「05:57:55 熔断原因」「尺寸原文」标注为未证实，不作为实施依据。下一节点按 §四 表逐项落地并跑 §四末尾列出的测试清单；本节点未改任何源码、未 commit。

## 实施过程发现的方案缺陷

> 实施节点（Subtask #2）。以下为按 §四 落代码时实测发现、并已按修正方案处理的问题（不改变定案的方向）。

1. **F4 的「transient 不写粘性记录」按字面实施会破坏既有不变量。**
   - 评审 §四 F4 写的是「`['validation','user_input','cancelled','transient'].includes(...)` → 直接 `return failure`」。
   - 实测：`src/lib/video-editing-agent/tools/__tests__/egressTools.test.ts` 的
     `generation keeps a long Retry-After window across expiry and continuation`
     （`apiHelper.ts` 既有注释「A cache expiry must not shorten the provider's requested wait」）
     依赖「429 + `retry_after_seconds: 3600` 时写入带该窗口的失败记录，窗口内本地拒绝、窗口后才允许再次提交」。
     若 transient 一律不写记录，429 的下一次调用会**立刻**再次 POST 付费接口（绕过供应商的 Retry-After）。
   - **采用评审在「风险与回滚」里给出的备选**：transient **无 `retry_after_seconds` 时不写粘性记录**；
     **有 `retry_after_seconds` 时**只记到 `Date.now() + retry_after*1000`（不再套 10 分钟 `FAILURE_TTL_MS`）。
     即去掉的是「一次 429 锁死 10 分钟」，保留的是「供应商给的等待窗口不可缩短」。
   - 回归：`egressTools.test.ts` 原样绿；新增 `generateAiVideo.configuration.test.ts` 两条
     （429+30s → 窗口内本地拒绝、31s 后可提交；无 retry_after 的 transient → 不写记录）。

2. **F2 的「明确 5xx 拒绝 → rejected」需要对 RouterError 的 `code` 判定，而不是只判 status。**
   - `video_library_service.py` 的 except 分支用 `error.code`（RouterError 的 gateway code，如
     `capability_unavailable` / `capability_not_configured`）命中 `_DEFINITIVE_REFUSALS` 时强制 `sent=False`；
     其余沿用 `error.details.get('request_sent', error.http_status >= 500)`。与 `video_adapter.py:45` 一致。
   - 回归：新增 `test_definitive_gateway_refusal_marks_receipt_rejected_and_allows_retry`
     （两个 code 参数化：第一次抛 `RouterError`、回执 `rejected`；第二次可再 POST 且成功）。

3. **F3 的「前端缺省不传 size」需同时修正后端对 1024x1024 的重定向，两者缺一不可。**
   - `ArkImageGenerateRequest.size` 的 Pydantic 默认值是 **2048x2048**，所以只改前端「不传 size」时，
     后端收到的会是默认 2048x2048（已正确）；但为了覆盖「已有调用方/旧缓存仍传 1024x1024」的路径，
     `image_adapter.generate_via_router` 仍在收到 `1024x1024` 时改送 `limits.defaultSize`
     （缺失回退 `2048x2048`），且**只发一封 POST、失败不重试**（未新增任何自动重试）。
   - 回归：`test_skillrouter_image.py` 新增 `test_legacy_default_1024_is_sent_as_gateway_default_size_once`
     与 `test_explicit_non_default_size_is_kept`；前端新增 `generateAiImage.size.test.ts`（无参不带 size、
     显式 1280x720 保持、`parseGenerationFailure` 透传 `gateway_code/gateway_message`）。
   - 真机验收（SkillRouter 路由下 `generate_ai_image` 无参调用一次 → 200 并落盘）本节点未做：需要打包版
     桌面端与真实网关 Key，不属于本节点的可执行环境；`gateway_message` 已透传，若仍 400 可直接看到原因。

4. **F5b 的 resolve 端点返回字段名为 `api_url/api_key/model_name/api_type`（与 `/api/chat` 一致），
   且 resolve 失败必须回落 env 且不崩。** 已按 `streamLlmChat` 同一套 `normalizeApiType` 处理 OpenAI
   （`/chat/completions` + Bearer）与 Anthropic（`/v1/messages` + `x-api-key`）两协议；新增
   `src/app/api/translate-search-query/__tests__/route.test.ts`（3 条：openai / anthropic / env 回落）。

## 代码评审（Subtask #3）

> 本节由代码评审与提交节点追加。逐项对照 §四 F1–F5 与实施记录复核 diff，把发现的问题改在源码里，随后只暂存与本次修复相关的文件。

### 一、逐项复核（根因 / 回归 / 风格）

| 项 | 复核结论 | 证据 |
|---|---|---|
| F1 四层超时对齐 | 成立：后端 `INGEST_TIMEOUT_SECONDS = TIMEOUT_MEDIA`（180s），BFF `timeoutMs: 300_000`、工具 `timeout: 300_000`、`videoSearchService` `timeoutMs: 300_000` 三处互相注释引用；`TIMEOUT_ASSET` 与 `retry:false` 未动 | `video_library_service.py:43,337`；`materialize-video/route.ts:5`；`materializeVideo.ts:76`；`videoSearchService.ts:493` |
| F2 409 blocked / 去重 / next_step | 成立：`failure()` 已把 `failure_class` 写入 `error_details`；`video_ingest_outcome_unknown` → `blocked` 且 next_step 改为「Do not retry this material_id…」；同 turn 去重挂在 `turnState.materializeIngestUnknown`；`video_download_outcome_unknown` 保留原 next_step 并补 `transient`；后端明确拒绝（`capability_unavailable/not_configured`）→ `rejected`，不重放 | `materializeVideo.ts:43,68,97-101,139`；`video_library_service.py:351-353`；`agentToolkit.ts:161-166` |
| F3 图片一次送对尺寸 + 透传原因 | 成立：无宽高时不传 `size`；后端收到 1024x1024 时改送 `limits.defaultSize`（缺失回退 2048x2048），只发一封 POST 不重试；`parseGenerationFailure` 白名单补 `gateway_code/gateway_message`（去标签、遮 `Bearer`/`ar-…`、截 300） | `generateAiImage.ts:68-71,86`；`image_adapter.py:44-47,202-206`；`apiHelper.ts:316-325` |
| F4 429 非粘性 + 仅豁免 `provider_rate_limited` | 成立且保留既有 Retry-After 不变量：transient 无 `retry_after_seconds` 不写记录，有则只记到窗口；`agent.ts` 新增 `expectedRateLimit` 只在 `provider_rate_limited && transient` 时「既不计数也不重置」 | `apiHelper.ts:269-273,279-280`；`agent.ts:618-645` |
| F5a/B/C | 成立：14 处 `logger(..., extra=)` 已改且 AST 守卫测试 72 项含 `test_logger_message_args.py` 全绿；`translate-search-query` 走 `resolve/fast` 且双协议；`thinkingBudget` 识别 `deepseek-flash` | `video_router.py`/`tts_service.py`/`video_composition_service.py` 等；`thinkingBudget.ts:22` |

**回归面核对**：`materializeVideo.test.ts` 既有 429/receipt/cancel/幂等断言、`egressTools.test.ts` 的 Retry-After 窗口、`generateAiVideo.configuration.test.ts` 的配置粘性用例、`capabilityFailures.test.ts` 与 `agent.circuitBreaker.*` 均保持绿。

### 二、评审发现并已当场修复的问题

1. **`videoSearchService.test.ts` 期望值未随 F1 更新** —— 该断言仍写 `timeoutMs: 180_000`，F1 改 300_000 后直接红。已同步为 `300_000`（测试文件也属本次修复范围）。
2. **F4 的 `retryable` 透传缺失** —— `generationFailure` 固定 `retryable: false`，`parseGenerationFailure` 又丢弃后端 429 信封里的 `retryable`；`next_step` 要求「显式重试一次」，但模型看到的是 `retryable:false`。已在 `parseGenerationFailure` 保留后端布尔 `retryable`，缺省且 `provider_rate_limited` 时置 `true`；`generationFailure` 的 `sticky` 同步改为 `!['validation','transient'].includes(failureClass)`（transient 本身不粘性，`failureClass: 'transient'` 与 `sticky` 语义一致）。
3. **F3 的显式未知尺寸会回退到 1024x1024** —— 原先 `SIZE_MAP[...] ?? '1024x1024'`：调用方显式传了非映射尺寸（如 1920x1080）时仍会再次强送被拒的 1024x1024。改为显式尺寸不在映射表时也省略 `size`（交给服务端默认尺寸），不会引入任何重试。
4. **`gateway_message` 清洗补一道密钥形状遮蔽** —— 新增 `/\bar-[A-Za-z0-9_-]{6,}/g → ar-***`，与后端 `safe_gateway_message` 对齐，避免网关原文带 Key 形状进入模型上下文。
5. **F5b 重复实现 `normalizeApiType`** —— 改为从 `@/lib/llm/streamLlmChat` 复用同一套 `normalizeApiType`，删掉本地副本；仅保留 `stripTrailingSlash`（该模块未导出）。
6. **`materializeVideo.test.ts` 在当前环境无法导入** —— 本次修复（及其新增用例）通过 `createToolRegistry` 间接导入 `effectApplyReceipts.ts` → `node:crypto`，在默认 jsdom 环境下报 `No such built-in module: node:`，该测试文件实际从未执行（HEAD 基线同样；属仓库既有环境问题，非本修复引入）。已在 `materializeVideo.test.ts` 首行加 `// @vitest-environment node`（与同目录 `egressTools.test.ts` 等 12 个文件一致），使该文件及其新增断言可运行并通过。
7. **`videoSearchService.ts` 注释插在实参中间** —— 把 `timeoutMs: 300_000` 的预算注释挪到对象字面量内部、与参数同块，避免「注释夹在 call 实参之间」的误导性排版。
8. **样式**：`agent.ts` 的 `else if` 行超 100 列，已按仓库 80–100 列习惯折行。

### 三、遗留与边界（不阻塞本次提交）

- 真机验收：SkillRouter 路由下 `generate_ai_image` 无参调用 1 次是否 200，仍需真实网关 Key 与打包版桌面端；若仍 400，`gateway_message` 已透传可直接定位（见「实施过程发现的方案缺陷」§3）。
- `effectApplyReceipts.ts` 的 `node:crypto` 导入在 jsdom 下不可用是仓库既有的测试环境问题（影响 `effectsTools.test.ts` 等 4 个文件，与本次修复无关），本次未改；仅通过 `materializeVideo.test.ts` 的环境标注绕开。
- `@vitest-environment node` 下 `agent.systemPrompt.test.ts` / `agent.circuitBreaker.stillGuard.test.ts` / `agent.circuitBreaker.subtitles.test.ts` 用 `--environment node` 跑绿（17 passed），未改这三个文件的头部。

### 四、验证

- 前端 vitest（8 文件 84 用例）：`materializeVideo.test.ts`、`videoSearchService.test.ts`、`generateAiImage.size.test.ts`、`generateAiVideo.configuration.test.ts`、`agent.circuitBreaker.rateLimit.test.ts`、`thinkingBudget.test.ts`、`translate-search-query/__tests__/route.test.ts`、`egressTools.test.ts` — **84 passed**。
- 前端 vitest（node 环境，3 文件 17 用例）：`agent.circuitBreaker.stillGuard.test.ts`、`agent.circuitBreaker.subtitles.test.ts`、`agent.systemPrompt.test.ts` — **17 passed**。
- 后端 pytest：`tests/test_video_library_materialization.py`、`tests/test_skillrouter_image.py`、`tests/test_logger_message_args.py` — **72 passed**。
- `git diff --check` 对本次修改文件无空白问题。
