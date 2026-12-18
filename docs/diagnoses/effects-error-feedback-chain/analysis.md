# 特效错误反馈链路的多项问题：诊断分析

> 类型：P1 诊断（同一特效错误反馈链路 5 项缺陷，均可独立复现）。
> 诊断节点不写修复代码、不做 `git commit`。分析基于分支 `feat/remotion-effects-studio` 当前 HEAD（`fed6a686`）。
> 最小复现件：`docs/diagnoses/effects-error-feedback-chain/repro.test.ts`（14 条用例全通过）
> 复现输出：`docs/diagnoses/effects-error-feedback-chain/repro-output.txt`

## 1. 问题描述

用户在「AI 视频编辑 Agent + 特效工作台」（remotion-effects-studio）链路中遇到一组「错误反馈失真」问题：
模型或用户看到的错误码/文案/提示与实际原因不符，导致模型误判重试或整轮被中止、用户只看到通用的「失败」。共 5 项，按任务描述编号：

| # | 缺陷 | 症状 |
|---|---|---|
| 1 | 图片片段目标误报「源范围」错误 | 模型成功渲染后对图片片段调 `get_effect_target`，收到 `EFFECT_SOURCE_RANGE_INVALID`（i18n 文案「源素材或裁剪范围不可用」），没有任何 `next_step`，模型误以为素材坏了而重试 `create_effect_draft`/`trim` |
| 2 | 结构化拒绝缺 `error_details.failure_class`，误触发熔断 | `clip_effects` 的 5 类拒绝只有顶层 `failureClass`；`effects_tools` 的 `makeEffectTool` 错误只回 `{success:false, error_code}`。`agent.ts` 熔断分类只读 `error_details.failure_class`，5 次「本可一步自纠」的拒绝就把整轮中止 |
| 3 | `EFFECT_DRAFT_INCOMPLETE` 的 `error_details.fields` 被丢弃 | 后端在 409 中给出缺哪个 `content.title`/`inputs.hero`，但 `effectRequest` 只保留 code+status，`makeEffectTool` 只回 code，模型只能盲猜缺什么 |
| 4 | 5 个 render job 错误码未本地化，`errorMessage` 从不显示 | `EFFECT_MEDIA_DECODE_FAILED`、`EFFECT_INPUT_TOO_LARGE`、`EFFECT_RENDER_INTERRUPTED`、`EFFECT_RENDER_TIMEOUT`、`EFFECT_PROJECT_CLOSING` 在 en/zh `effects.errors` 均无文案；`EffectRenderJob.errorMessage` 已映射但 components 无任何渲染点，界面只显示「Failed / 失败」 |
| 5 | `CLIP_EFFECTS` usage hint 与实际 schema 不一致 | hint 教模型写 `set_clip_transition(clipIds<=12, in?/out?: ...)`，实际 schema 是 `transitionIn`/`transitionOut` 且 `additionalProperties:false`，按 hint 传参在 execute 之前被 AJV 判 `Validation failed` |

## 2. 复现步骤

### 2.1 一次性运行（推荐）

```bash
npx vitest run --config docs/diagnoses/effects-error-feedback-chain/repro.config.ts
```

实测：**14 passed (14)**，输出保存于 `repro-output.txt`。复现件只读生产代码，不修改任何源文件。若需在完整回归里再跑，可直接执行：

```bash
npx vitest run src/lib/video-editing-agent/__tests__/clipEffects.test.ts \
  src/lib/video-editing-agent/__tests__/clipEffects.disclosure.test.ts \
  src/lib/video-editing-agent/__tests__/clipEffects.agentLoop.test.ts \
  src/lib/video-editing-agent/__tests__/effectsTools.test.ts --environment node
# 当前 69 passed —— 说明现有测试没有钉住这 5 项（见 §3.5）
```

### 2.2 逐项手工复现

1. **图片片段误报**：构造 `TimelineState`，在视频轨放一个 `originalMaterialType: 'image'` 的片段 `img-clip`；`materials` 中有对应 image；stub `fetch` 返回一个 `kind:'output-video'` 的数据；调用 `get_effect_target({assetId, targetClipId:'img-clip'})`。
   - 实测（`[REPRO 1]`）：`{"success":false,"error_code":"EFFECT_SOURCE_RANGE_INVALID"}`，无 `next_step`。
2. **熔断误触发**：
   - 调 `set_clip_transition({clipIds:['ghost'], transitionIn:{type:'fade',duration:0.5}})` → `{"success":false,"error_code":"clip_effects_refused","failureClass":"user_input","error":"...","next_step":"..."}`，**没有** `error_details`（`[REPRO 2a]`）。
   - 把这同一个 details 通过 `subscribeAgentEvents` 的 `tool_execution_end` 事件连发 5 次 → 收到 `{"type":"error","code":"tool_failures"}`，日志 `Circuit breaker tripped after 5 consecutive tool failures — aborting agent.`（`[REPRO 2b]`）。
   - 对 `list_effect_templates({limit:13})` 同样处理 → details 只有 `{"success":false,"error_code":"EFFECT_INVALID_ARGUMENT"}`（`[REPRO 2c]`），连发 5 次也触发熔断（`[REPRO 2d]`）。
3. **fields 丢失**：stub `fetch` 返回 409 `{success:false, message:'草稿尚未完成', error_code:'EFFECT_DRAFT_INCOMPLETE', error_details:{fields:[{path:'content.title', code:'EFFECT_DRAFT_INCOMPLETE'}]}}`，调 `effectRequest` → 抛出的 `EffectRequestError` 仅有 `{code, status:409, message:'EFFECT_DRAFT_INCOMPLETE'}`、`details: undefined`（`[REPRO 3a]`）；经 `create_effect_draft` 工具返回只剩 `{"success":false,"error_code":"EFFECT_DRAFT_INCOMPLETE"}`（`[REPRO 3b]`）。
4. **i18n 缺失**：`translations.en.effects.errors[code]` 与 `translations['zh-CN'].effects.errors[code]` 对 5 个码均为 `undefined`（`[REPRO 4]`）。源码级校验：`src/lib/i18n.ts` 中 5 个字符串各出现 0 次；`effects.errors` 两个语言块各 20 个 key，后端/运行时共出现 22 个 `EFFECT_*` 码，缺 8 个（含这 5 个 + `EFFECT_DISK_FULL`/`EFFECT_CANCELLED`/`EFFECT_UNAUTHORIZED`）。
5. **hint 与 schema 不一致**：`getCategoryUsageHints('clip_effects')` 含 `in?/out?`，不含 `transitionIn`（`[REPRO 5a]`）；用 `validateToolArguments`（agent 循环执行前跑的同一个 AJV 校验器）传 `{clipIds:['img-clip'], in:{type:'fade',duration:0.5}}` → 抛 `Validation failed for tool "set_clip_transition": root: must NOT have additional properties`（`[REPRO 5b]`）；传 `transitionIn` 通过。

### 2.3 线上实际路径（人工触发）

1. 时间线放一张图片片段 → `npm run dev` → 视频编辑任务 → 让 Agent「给这张图加个标题动效，渲染后应用到片段」。
2. Agent：`create_effect_draft(templateId:'title-rise', sourceClipId:图片片段id)` 成功（因为这条路径 `allowImageSource=true`）→ `render_effect` → `get_effect_job` → `get_effect_target(assetId, targetClipId:同一图片片段)`。
3. 预期：给模型的提示应是「图片片段只能新轨插入 / 另存成品，不能原位替换」。实际：`EFFECT_SOURCE_RANGE_INVALID`，无 `next_step`。

## 3. 根因分析

### 3.0 共同结构：错误信息在每一层被「截断」

```
后端 EffectError(code, message, status, details)
   └─ effects_router.effect_error_handler → JSON {success:false, message, error_code, error_details}
        └─ effectRequest (effectsCatalogTools.ts:237-241)  ← 只保留 error_code + status
             └─ EffectRequestError(code, status)            ← message、error_details 丢弃
                  └─ makeEffectTool (effectsCatalogTools.ts:265-271) ← 只回 {success,error_code}
                       └─ agent.ts:604-617 熔断分类只读 details.error_details.failure_class
```

5 项缺陷分别落在该链路的 5 个断点。

### 3.1 缺陷 1：图片片段走错分支，抛出语义错误的 `EFFECT_SOURCE_RANGE_INVALID`

**证据链（代码引用）：**

- `src/lib/video-editing-agent/tools/effectsDraftTools.ts:102-105`
  ```ts
  export async function captureEffectsTarget(context: ToolContext,
    clipId: string, allowImageSource = false): Promise<...> {
    const { track, item } = findEffectsClip(context, clipId);
    assertClipSource(item, track, allowImageSource);
  ```
- `src/lib/video-editing-agent/tools/effectsDraftTools.ts:120-130`（第 122 行即图片分支）
  ```ts
  function assertClipSource(item: TimelineItem, track: Track, allowImageSource: boolean): void {
    const image = item.originalMaterialType === 'image';
    if ((!image && item.type !== 'video') || (image && !allowImageSource)
      || item.metadata?.role || track.isLocked || ...) {
      throw new EffectError('EFFECT_SOURCE_RANGE_INVALID');
    }
  }
  ```
  所有条件被合并到同一个 `if`，图片被拒与「源范围非法」共用同一个错误码 `EFFECT_SOURCE_RANGE_INVALID`（line 128）。
- `src/lib/video-editing-agent/tools/effectsApplyTool.ts:53`（`get_effect_target` 的调用点，未传第三个参数 → 默认 `allowImageSource=false`）
  ```ts
  target = (await captureEffectsTarget(context, params.targetClipId)).target;
  ```
- 对比 `src/lib/video-editing-agent/tools/effectsDraftTools.ts:141`（`create_effect_draft`/`update_effect_draft` 的 `sourceClipId` 路径显式 `true`）
  ```ts
  const source = await captureEffectsTarget(context, changes.sourceClipId, true);
  ```
- 设计契约：`docs/plans/remotion-effects-studio/spec.md:159-160`
  > 时间线图片片段首版仅支持另存成品和新轨插入，不做原位替换，避免既有 imagePosition 在视频路径中的语义变化。
  以及 `spec.md:925`：「图片目标没有 replace 选项」。
- `EFFECT_SOURCE_RANGE_INVALID` 的文案：`src/lib/i18n.ts:4298`（en：`The source range is not usable.`）、`src/lib/i18n.ts:9006`（zh：`源素材或裁剪范围不可用。`）——语义直指「源范围」，与「图片片段不支持原位替换」无关；且 `makeEffectTool` 的输出没有 `next_step`。

**复现输出证据**（`repro-output.txt`）：
```
[REPRO 1] get_effect_target(image clip) details = {"success":false,"error_code":"EFFECT_SOURCE_RANGE_INVALID"}
```

**结论**：`assertClipSource` 把「目标类型不允许原位替换」（业务语义）与「源时间范围/媒体非法」（数据问题）压进同一分支，且 `captureEffectsTarget` 默认 `allowImageSource=false` 被 `get_effect_target` 无差别使用。同一缺陷在 UI 侧也有一份独立拷贝：
`src/components/video/effects/useEffectsController.ts:89-100` 的 `captureTarget` 同样在 `item.originalMaterialType === 'image'` 时抛 `EFFECT_SOURCE_RANGE_INVALID`（line 93-99）。修复时若只改 agent 侧，UI 侧「用选中片段当目标」仍会给出同一条误导文案。

**影响面**：任何用图片时间线片段作为特效来源、渲染后试图 `get_effect_target → apply_effect(replace)` 的 Agent 轮次；以及 UI 选中图片片段后点「Use selected clip as target」。

### 3.2 缺陷 2：熔断分类只认 `error_details.failure_class`，而拒绝方只写顶层

**证据链（代码引用）：**

- 熔断判据：`src/lib/video-editing-agent/agent.ts:614-617`
  ```ts
  const expectedClassifiedFailure = softFailure && event.isError !== true &&
    details?.error_code !== 'subtitle_apply_refused' &&
    ['configuration', 'blocked', 'cancelled', 'policy', 'validation', 'user_input']
      .includes(details?.error_details?.failure_class);
  ```
  只读 `details.error_details.failure_class`；顶层 `failureClass` 被忽略。`MAX_CONSECUTIVE_TOOL_FAILURES = 5`（`agent.ts:367`）。
- 既有约定说明：`src/lib/video-editing-agent/tools/index.ts:137-139`（`timelineApplyRefusal` 注释「`failure_class` is written at the top level and under `error_details` (`agent.ts` reads only the nested one)」）与 `src/lib/video-editing-agent/tools/subtitleGuard.ts:13-14`（「`failure_class` 必须放在 `error_details.failure_class`：`agent.ts` 只读嵌套的那一份」）。
- 正确写法样例（`tools/index.ts:141-156`）：
  ```ts
  return { success: false, error_code: ..., failureClass,
    next_step: ..., error_details: { failure_class: failureClass, retryable: false, reason } };
  ```
- 违规点（均位于 `src/lib/video-editing-agent/tools/clipEffectsTools.ts`）：
  - `refusalResponse`（`128-136`）：`failureClass: 'user_input'` 在顶层，无 `error_details`；
  - `unknown_camera_preset`（`150-157`）：同上；
  - `invalid_camera_motion`（`160-162`）：**连顶层 `failureClass` 都没有**；
  - `clip_effects_apply_refused`（`commit`，`117-123`）：无顶层 `failureClass`、无 `error_details`；
  - `clip_effects_empty`（`248-255`）：顶层 `failureClass: 'user_input'`，无 `error_details`。
- `effects_tools` 的统一错误出口：`src/lib/video-editing-agent/tools/effectsCatalogTools.ts:260-272`
  ```ts
  } catch (error) {
    details = error instanceof EffectRecoveryError
      || error instanceof EffectRecoveryUnavailableError ? error.result
      : { success: false, error_code: error instanceof EffectError
      ? error.code : error instanceof z.ZodError
        ? 'EFFECT_INVALID_ARGUMENT' : 'EFFECT_REQUEST_FAILED' };
  }
  ```
  连顶层 `failureClass` 都没有；而 `schema.parse(raw)` 的 `ZodError` 被压成 `EFFECT_INVALID_ARGUMENT` 且不带 `error_details.failure_class`，这意味着**同一轮里模型把参数写错 5 次就熔断**。
- 另外 `tools/index.ts:588-590` 的 `EFFECT_TIMELINE_RESYNC_REQUIRED` 同样只回 `{success:false, error_code, error}`（跨 `timelineWriters` 的统一拦截），也是同一类缺口，属相邻问题（建议一并处理或明确保留计数）。

**复现输出证据**：
```
[REPRO 2a] clip_effects refusal details = {"success":false,"error_code":"clip_effects_refused","failureClass":"user_input","error":"No clip was changed: ghost (clip not found on the timeline).","next_step":"..."}
[REPRO 2b] errors after 5 clip_effects refusals = [{"type":"error","code":"tool_failures",...}]
[REPRO 2c] makeEffectTool ZodError details = {"success":false,"error_code":"EFFECT_INVALID_ARGUMENT"}
[REPRO 2d] errors after 5 effects_tools refusals = [{"type":"error","code":"tool_failures",...}]
```

**影响面**：所有 `clip_effects` 的两工具与 9 个 `effects_tools` 工具。模型在「目标片段不存在 / 轨道锁定 / 参数类型写错 / 未给 transition 字段」等本可一步自纠的场景连犯 5 次即被中止整轮；而按既有设计（subtitles spec D-8、`stillGuard`），这些拒绝**不应**计入熔断，也不应重置计数（既不计数也不清零）。

### 3.3 缺陷 3：后端 `error_details`（含 `fields`）在 `effectRequest` 处被丢弃

**证据链（代码引用）：**

- 后端产生方：`backend-services/basic-service/app/services/effects/job_service.py:258-261`
  ```python
  ready = renderability(document)
  if not ready["ready"]:
      raise EffectError("EFFECT_DRAFT_INCOMPLETE", "草稿尚未完成", 409,
                        {"fields": ready["errors"]})
  ```
  `ready["errors"]` 的结构见 `backend-services/basic-service/app/services/effects/catalog.py:100-111`：
  ```python
  return {"ready": not paths, "errors": [
      {"path": path, "code": "EFFECT_DRAFT_INCOMPLETE",
       "messageKey": "effects.required"} for path in paths]}
  ```
  `paths` 形如 `content.title` / `inputs.hero`（`catalog.py:103-108`）。
- 序列化未丢：`backend-services/basic-service/app/routers/effects_router.py:32-38`
  ```python
  body = ErrorResponse(success=False, message=error.message,
                       error_code=error.code, error_details=error.details)
  ```
- 前端 Agent 工具丢弃点：`src/lib/video-editing-agent/tools/effectsCatalogTools.ts:224-241`
  ```ts
  export class EffectRequestError extends EffectError {
    constructor(code: string, readonly status: number) { super(code); }
  }
  ...
  const payload = await response.json();
  if (!response.ok || payload.success !== true) {
    throw new EffectRequestError(payload.error_code ?? 'EFFECT_BACKEND_ERROR',
      response.status);      // ← payload.message / payload.error_details 被丢弃
  }
  ```
  且 `EffectRequestError` 只有一个 `code` 参数，`message` 默认等于 code（`src/types/effects.ts:264-269`）。
- 再次丢弃：`makeEffectTool`（`effectsCatalogTools.ts:265-271`）只取 `error.code`。
- 注意 `EffectRequestError` 并不承载 `payload.message`（如「草稿尚未完成」），模型看不到人话原因，也看不到 `fields`。
- 复现输出：`[REPRO 3a] EffectRequestError = {"code":"EFFECT_DRAFT_INCOMPLETE","status":409,"message":"EFFECT_DRAFT_INCOMPLETE"}`；`[REPRO 3b] create_effect_draft details = {"success":false,"error_code":"EFFECT_DRAFT_INCOMPLETE"}`。

**影响面**：`render_effect` 的 409 `EFFECT_DRAFT_INCOMPLETE`（最常触发 `fields` 的路径）、`EFFECT_INPUT_TOO_LARGE`、`EFFECT_DRAFT_INCOMPLETE` 的任何其他后端调用，以及所有 `payload.message` 有价值但被丢弃的错误。

### 3.4 缺陷 4：5 个 job 错误码没有 i18n 文案，`errorMessage` 无渲染点

**证据链（代码引用）：**

- i18n en：`src/lib/i18n.ts:4289-4308`（`effects.errors`，共 20 个 key）；zh-CN：`src/lib/i18n.ts:8997-9016`（同 20 个 key）。
- 5 个码均不在其中（`grep` 计数为 0）：
  `EFFECT_MEDIA_DECODE_FAILED`、`EFFECT_INPUT_TOO_LARGE`、`EFFECT_RENDER_INTERRUPTED`、`EFFECT_RENDER_TIMEOUT`、`EFFECT_PROJECT_CLOSING`。
- 这些码确实会成为 render job 的 `error_code` 或接口拒绝码：
  - `effects-runtime/src/stopReason.ts:9-13`（`deadline → EFFECT_RENDER_TIMEOUT`、`parent_lost → EFFECT_RENDER_INTERRUPTED`、`user_cancel → EFFECT_CANCELLED`）、`stopReason.ts:15-19`（`EFFECT_MEDIA_DECODE_FAILED` 等）；
  - `effects-runtime/src/server.ts:601`（`job.errorCode ??= 'EFFECT_MEDIA_DECODE_FAILED'`）、`server.ts:134`（413 `EFFECT_INPUT_TOO_LARGE`）；
  - `backend-services/basic-service/app/services/effects/recovery.py:117,119,134`（`EFFECT_MEDIA_DECODE_FAILED`）、`recovery.py:61,86`（`EFFECT_RENDER_TIMEOUT`）、`recovery.py:263`（`EFFECT_RENDER_INTERRUPTED`）；
  - `backend-services/basic-service/app/services/effects/job_service.py:377-383`（job 终结码）、`job_service.py:445`（`EFFECT_RENDER_TIMEOUT`）、`job_service.py:336`（`EFFECT_RUNTIME_MISMATCH`，有 i18n）；
  - `backend-services/basic-service/app/services/effects/project_locks.py:55`（`EFFECT_PROJECT_CLOSING`）、`draft_service.py:36`（`EFFECT_INPUT_TOO_LARGE`）、`asset_service.py:88-91,131,142,153,161`（`EFFECT_MEDIA_DECODE_FAILED`/`EFFECT_INPUT_TOO_LARGE`）、`effects_router.py:45`（`EFFECT_INPUT_TOO_LARGE`）。
- `errorMessage` 已映射但无用：
  - 后端返回：`backend-services/basic-service/app/services/effects/job_service.py:36`（`"error_message": row.error_message`）；DB 列 `backend-services/basic-service/app/models/effects_db_models.py:73`（`error_message = Column(String(500), nullable=True)`）。
  - 前端映射：`src/lib/api/effects.ts:87-96`（`errorMessage: read(wire, 'error_message')`），类型 `src/types/effects.ts:138-139`。
  - 渲染点缺失：在 `src/components/video/effects/` 目录中搜索 `errorMessage` **0 命中**（`grep` 结果为空）。
  - 任务卡片：`src/components/video/effects/EffectsJobCard.tsx:41-43`
    ```tsx
    {job.errorCode && <p role="alert" className="text-destructive">
      {t.effects.errors[job.errorCode] ?? t.effects.labels.failed}
    </p>}
    ```
  - 弹窗错误条：`src/components/video/effects/EffectsStudioModal.tsx:149-152` 用 `t.effects.errors[code] ?? labels.failed`；`EffectsPreview.tsx:41-42` 同型；`EffectsCloseDialog.tsx:41-42` 同型。
  - 当 `job.errorCode` 是上述 5 个码之一时，`t.effects.errors[job.errorCode]` 为 `undefined` → 展示兜底 `labels.failed`（「Failed / 失败」）。
- 另注：扫描后端/运行时共 22 个 `EFFECT_*` 码，缺失的还有 `EFFECT_DISK_FULL`、`EFFECT_CANCELLED`、`EFFECT_UNAUTHORIZED`（同属 spec §8.2 的稳定码；本任务明确点名的 5 个之外，建议评审时决定是否一并补全，避免第 6 个「Failed」）。
- 复现输出：`[REPRO 4] EFFECT_MEDIA_DECODE_FAILED en= undefined zh= undefined`（其余 4 码同）。

**影响面**：用户侧所有渲染失败（解码失败、超时、进程中断、输入过大、项目关闭）在任务卡片与弹窗错误条只显示通用「失败 / Failed」；即使补了 `errorMessage` 也不能替代本地化主文案。

### 3.5 缺陷 5：usage hint 仍使用已改名的 `in`/`out`

**证据链（代码引用）：**

- hint：`src/lib/video-editing-agent/promptParts.ts:294-301`
  ```ts
  [CATEGORY_IDS.CLIP_EFFECTS]:
    'Instant, free, no render: set_camera_motion(clipIds<=12, presetId, intensity?, easing?) ' +
    'and set_clip_transition(clipIds<=12, in?/out?: {type:fade|dissolve, duration} or null). ' +
    ...
  ```
  （第 296 行 `in?/out?`）。
- 实际 schema：`src/lib/video-editing-agent/tools/clipEffectsTools.ts:62-70`
  ```ts
  const transitionParameters = Type.Object({
    clipIds: Type.Array(Type.String(), { minItems: 1, maxItems: MAX_CLIPS_PER_CALL, ... }),
    transitionIn: Type.Optional(transitionSchema),
    transitionOut: Type.Optional(transitionSchema),
  }, { additionalProperties: false });
  ```
  `transitionSchema` 在 `clipEffectsTools.ts:54-60`：`{type: 'fade'|'dissolve', duration: number}` 或 `null`。
- 执行前校验：`node_modules/@mariozechner/pi-agent-core/dist/agent-loop.js:225` 在 `tool.execute` 前调用 `validateToolArguments`（AJV `additionalProperties: false`），失败即 `isError = true`（`agent-loop.js:236-242`）——此时连 `clipEffectsTools` 的自定义拒绝都走不到。
- 历史：第 2 轮诊断 `docs/diagnoses/agent-effects-round2-residual-gaps/analysis.md` 记载了「实现用 transitionIn/transitionOut」而 hint 未同步（任务描述标为 I-2）。
- 现有测试未钉住：`src/lib/video-editing-agent/__tests__/clipEffects.disclosure.test.ts:92-100` 只断言 `hint` 包含 `set_clip_transition(clipIds<=12` 和 `NOT a cross-dissolve`，没有断言字段名与 schema 一致，因此该漂移一直绿。
- 大小限制：`clipEffects.disclosure.test.ts:89` 断言 `bytes(getCategoryUsageHints('clip_effects')) <= 800`。实测当前 hint 为 647 bytes，把 `in?/out?` 改成 `transitionIn?/transitionOut?` 增加约 19 字节 → 约 666 bytes，仍在 800 以内，无需额外压缩。
- 复现输出：`[REPRO 5a] hint transition fragment = set_clip_transition(clipIds<=12, in?/out?: ...`；`[REPRO 5b] AJV error = Validation failed for tool "set_clip_transition": root: must NOT have additional properties`。

**影响面**：任何按 usage hint 生成 `set_clip_transition` 参数的模型轮次，参数会在 execute 前被拒并产生 `isError:true` 的 `tool_execution_end`（该形态下熔断**必然**计数——`expectedClassifiedFailure` 要求 `event.isError !== true`，见 `agent.ts:614`）。连续 5 次即熔断。`

## 4. 影响面汇总

| 缺陷 | 直接受害者 | 触发频率 | 最坏后果 |
|---|---|---|---|
| 1 图片片段错误码 | 用图片片段做特效目标的 Agent 轮次；UI 选图片为目标 | 图片素材特效常见 | 模型误重试 create/trim，浪费轮次；UI 提示误导 |
| 2 熔断缺 `failure_class` | `set_camera_motion`/`set_clip_transition` 全部拒绝路径；9 个 `effects_tools` 工具的参数/目标错误 | 高（模型一步写错即中） | 5 次自纠机会被当成 5 次真故障，整轮 `tool_failures` 中止 |
| 3 `fields` 丢弃 | `render_effect` 409 / `create_effect_draft` 409 | 模板缺必填文字或槽位时 | 模型盲猜字段，反复渲染/保存失败 |
| 4 i18n 与 `errorMessage` | 渲染失败后的所有用户（任务卡片 + 弹窗错误条） | 解码失败/超时/中断时必中 | 用户只看到「失败/ Failed」，无法判断原因 |
| 5 hint 字段名 | 所有调用 `set_clip_transition` 的模型 | 模型按 hint 传 `in`/`out` 时 | AJV 直接抛错，`isError:true` → 熔断计数；与缺陷 2 叠加更易中止 |

## 5. 候选修复方案对比

### 缺陷 1（图片片段语义错误码）

| 方案 | 做法 | 侵入性 | 风险 | 工作量 | 优劣 |
|---|---|---|---|---|---|
| **A（推荐）** | 新增稳定码 `EFFECT_TARGET_IMAGE_INSERT_ONLY`（或任务建议的同义码），`assertClipSource` 把「图片 + `!allowImageSource`」从大 `if` 拆出单独分支抛该码；`makeEffectTool` 附带 `next_step`（「图片片段只支持新轨插入/另存成品，用 apply_effect(mode:'insert') 或保留成品」）；i18n en/zh 各加一条文案；`useEffectsController.captureTarget` 等同型分支同步改码 | 小 | 低：仅新增码，既有码不变；需 grep 所有 `EFFECT_SOURCE_RANGE_INVALID` 消费者（i18n、tests、docs）确认无漏 | 0.5–1 人时 | 语义准确、可被模型直接理解；不动 replace 的既有守卫 |
| B | 不新增码，把 `EFFECT_SOURCE_RANGE_INVALID` 的 i18n/错误文案改成「目标不可用」 | 极小 | 中：`EFFECT_SOURCE_RANGE_INVALID` 还覆盖真正的源范围越界/画布过小（`effectsDraftTools.ts:95`、`effectsTimeline.ts:133`、`useEffectsController.ts:99`、`backend recovery.py:48`、`asset_service.py:137,146`），改文案会把「源范围」问题一起吞掉，混淆面更大 | 0.2 人时 | 便宜但语义污染，不推荐 |
| C | `get_effect_target` 遇到图片片段直接不再支持以图片为目标（从 `create_effect_draft` 的 `allowImageSource=true` 一并回退为 `false`） | 中 | 高：违反 spec §1.1「图片素材可以制作视频」；会断掉图片→新轨插入的合法链路 | 1 人时 | 范围过大，否决 |

### 缺陷 2（`failure_class` 与 `error_details`）

| 方案 | 做法 | 侵入性 | 风险 | 工作量 | 优劣 |
|---|---|---|---|---|---|
| **A（推荐）** | ① `clipEffectsTools.ts` 5 个拒绝点统一走一个小工厂（或扩展现有 `toolErrorResponse` 的调用）：顶层 `failureClass` + `error_details: { failure_class, retryable:false, ... }`；`invalid_camera_motion` 与 `clip_effects_apply_refused` 补 `failureClass:'user_input'`（或 `'validation'`，取决于语义）；② `effectsCatalogTools.makeEffectTool` 的错误分支输出 `failureClass` 与 `error_details:{failure_class}`：ZodError→`validation`，EffectError→按码映射（`EFFECT_INVALID_ARGUMENT`/`EFFECT_NOT_FOUND`→`user_input` 或 `validation`；`EFFECT_VERSION_CONFLICT`/`EFFECT_DRAFT_INCOMPLETE`→`validation`；运行时/网络类保持未分类计数），`EFFECT_REQUEST_FAILED`→`transient` 或留空（不豁免）；③ 同步修 `tools/index.ts:588-590` 的 `EFFECT_TIMELINE_RESYNC_REQUIRED`（`blocked`/`user_input`） | 小 | 低：`failure_class` 只在白名单内才豁免，写错会被当未分类（照常计数），最坏退回现状；不改 `agent.ts` 判据 | 1–2 人时 | 与既有 `timelineApplyRefusal`/`subtitleGuard` 约定一致，保持「既不计数也不清零」语义；模型可获得可自纠提示 |
| B | 改 `agent.ts:614-617` 同时读顶层 `failureClass` | 极小 | 中：违反既有注释约定（「agent.ts 只读嵌套的那一份」），并把 `failureClass` 变成两个来源；其它工具（toolkitAdapter/vertex 等）都写嵌套，改读顶层等于绕开既有契约 | 0.2 人时 | 治标，不动根因；评审否决风险高 |
| C | 把拒绝从 `success:false` 改为 `success:true` | 中 | 高：破坏所有调用方与测试；且语义错误 | — | 否决 |

### 缺陷 3（`error_details.fields` 透传）

| 方案 | 做法 | 侵入性 | 风险 | 工作量 | 优劣 |
|---|---|---|---|---|---|
| **A（推荐）** | `EffectRequestError` 构造器扩展为 `constructor(code, status, message?, details?)`（保留第二参数兼容）；`effectRequest` 读取 `payload.message` 与 `payload.error_details`（只放行安全字段：`fields`、`retry_after` 等）传入；`makeEffectTool` 的 catch 在 `EffectRequestError` 分支输出 `{success:false, error_code, error: message, error_details}`，并补 `failure_class`（与缺陷 2 的方案 A 合并） | 小 | 低：`error_details` 由后端限定结构（`EffectError.details` 是 dict），前端只做浅拷贝；需检查不泄露 `request_json`/`recovery`（现有测试 `effectsTools.test.ts:311-325` 断言「首次明确业务拒绝不留下未知写入，也不泄露任意异常字段」——该用例要求 `toEqual({success:false, error_code})`，修完必须同步更新该期望值，移除 `request_json`/`recovery` 仍然必须不泄露） | 0.5–1 人时 | 直接解决 `fields` 盲猜；与缺陷 2 共用 makeEffectTool 出口 |
| B | 仅对 `EFFECT_DRAFT_INCOMPLETE` 特判，把 `fields` 塞进 `error` 文本 | 小 | 中：其它 4xx 的 `message` 仍丢；文本解析弱；测试脆弱 | 0.3 人时 | 局部打补丁，不如 A 通用 |
| C | 把 `payload.message` 直接作为 `error`，不透 `error_details` | 极小 | 中：模型拿不到结构化 `fields`，仍需猜 | 0.3 人时 | 不满足验收「fields 透传到模型」 |

### 缺陷 4（i18n + `errorMessage`）

| 方案 | 做法 | 侵入性 | 风险 | 工作量 | 优劣 |
|---|---|---|---|---|---|
| **A（推荐）** | ① `src/lib/i18n.ts` en/zh 的 `effects.errors` 各补 5 条（`EFFECT_MEDIA_DECODE_FAILED`/`EFFECT_INPUT_TOO_LARGE`/`EFFECT_RENDER_INTERRUPTED`/`EFFECT_RENDER_TIMEOUT`/`EFFECT_PROJECT_CLOSING`）；建议同时补 `EFFECT_DISK_FULL`/`EFFECT_CANCELLED`（同属 spec §8.2 稳定码，否则第 6 个 Failed）；② `EffectsJobCard.tsx:41-43` 在错误码文案下方（或作为 title/次要行）渲染 `{job.errorMessage}`（仅当非空且非与码相同，防重复）；③ `EffectsStudioModal.tsx:149-152` 错误条同样在 `error?.message` 非常规码时展示 `errorMessage`；`EffectsCloseDialog`/`EffectsPreview` 视需要 | 小 | 低：仅新增 key；`noDeadI18nKeys.test.ts` 只统计「双写未用」的键——`effects.errors` 已被 `t.effects.errors[code]` 消费（`BRACKET_RE` 命中 `errors[`），新增 key 不会让死键棘轮上升；需 `npm run type-check` 确认 `Record<string,string>` 无接口改动 | 0.5 人时 | 满足「5 码 en/zh 均有文案且界面展示 errorMessage」；`errorMessage` 与本地化主文案并存，主文案给用户看、`errorMessage` 给诊断 |
| B | 只补 i18n，不展示 `errorMessage` | 极小 | 中：后半条验收不满足 | 0.2 人时 | 否 |
| C | 把后端 `error_message` 直接作为主文案显示（不补 i18n） | 小 | 中：中文后端文案在英文界面不符；且后端 `error_message` 目前几乎恒为 null（见 §3.4，只有 `job_data` 读它、没有任何 effects 代码写它），主文案会空 | 0.3 人时 | 否 |

### 缺陷 5（hint 与 schema 对齐）

| 方案 | 做法 | 侵入性 | 风险 | 工作量 | 优劣 |
|---|---|---|---|---|---|
| **A（推荐）** | `promptParts.ts:296` 改为 `set_clip_transition(clipIds<=12, transitionIn?/transitionOut?: {type:fade|dissolve, duration} or null)`；同步在 `clipEffects.disclosure.test.ts` 补一条断言（hint 含 `transitionIn`/`transitionOut`，不含 `in?/out?`），并对 `set_clip_transition` JSON schema 断言 `transitionIn`/`transitionOut` 存在且 `additionalProperties:false` | 小 | 低：hint 由 647 → 约 666 bytes，仍 < 800 上限（`clipEffects.disclosure.test.ts:89`）；无 L0 预算变动（usage hint 属于 explore 当轮，不进 L0） | 0.2–0.5 人时 | 直接对齐；测试钉住防再漂移 |
| B | 改 schema 为接受 `in`/`out` 的别名（加 union） | 中 | 高：与 `update_clip_effects` 字段名 `transitionIn/Out`、类型、UI/store 不一致；`additionalProperties:false` 的意义被削弱 | 1 人时 | 否 |
| C | 删除字段名只写「读 schema」 | 极小 | 低，但信息量下降、模型仍可能自造名称 | 0.1 人时 | 不如 A |

## 6. 推荐方案（最小、可独立验收）

按「不改既有错误码语义、不破坏 spec 契约、每项可独立回归」的原则，推荐 **全部选 A**：

1. **缺陷 1 — 新码拆分**
   - `src/lib/video-editing-agent/tools/effectsDraftTools.ts:120-130`：把 `image && !allowImageSource` 从大 `if` 拆出：
     ```ts
     if (image && !allowImageSource) throw new EffectError('EFFECT_TARGET_IMAGE_INSERT_ONLY');
     ```
     （保持余下条件仍抛 `EFFECT_SOURCE_RANGE_INVALID`。）
   - 在 `makeEffectTool`/错误出口为 `EFFECT_TARGET_IMAGE_INSERT_ONLY` 补 `failure_class:'user_input'`（或 `'validation'`）与 `next_step`（「图片片段只支持新轨插入或另存成品，使用 apply_effect(mode:'insert')，不要原位替换」）。
   - `src/lib/i18n.ts` en/zh `effects.errors` 各补 `EFFECT_TARGET_IMAGE_INSERT_ONLY` 文案。
   - 同型分支 `src/components/video/effects/useEffectsController.ts:93-99` 同步拆出（图片目标给同码，避免 UI 侧仍误导）。
   - 验收：复现 1 断言 `details.error_code === 'EFFECT_TARGET_IMAGE_INSERT_ONLY'` 且 `next_step` 存在；`set_camera_motion`/`set_clip_transition` 等其它 `EFFECT_SOURCE_RANGE_INVALID` 用例仍为原码。

2. **缺陷 2 — 拒绝信封统一**
   - `clipEffectsTools.ts` 5 个点（`refusalResponse`、`unknown_camera_preset`、`invalid_camera_motion`、`clip_effects_apply_refused`、`clip_effects_empty`）写 `error_details: { failure_class: 'user_input', retryable: false, ... }`，并补齐每个点的顶层 `failureClass`；可抽「`refused(...)` 小工厂」减少 5 处重复。
   - `effectsCatalogTools.ts:265-271` 的 catch 输出带 `failureClass` + `error_details: { failure_class }`：
     - `ZodError` → `EFFECT_INVALID_ARGUMENT` + `validation`；
     - `EffectError` → 按码表给类（`EFFECT_INVALID_ARGUMENT`、`EFFECT_NOT_FOUND`、`EFFECT_VERSION_CONFLICT`、`EFFECT_DRAFT_INCOMPLETE`、`EFFECT_TARGET_*` → `user_input`/`validation`；`EFFECT_TARGET_IMAGE_INSERT_ONLY` → `user_input`；`EFFECT_SUBMISSION_UNKNOWN`、`EFFECT_RECOVERY_*` 保持原样）；
     - 未分类/网络 → 维持未分类（照常计数，不扩大豁免面）。
   - 同时处理 `tools/index.ts:588-590` 的 `EFFECT_TIMELINE_RESYNC_REQUIRED`（补 `failureClass`/`error_details`）与 `tools/index.ts:614-618` 的 `tool_not_loaded`（顶层已有 `user_input`，补嵌套）。
   - 验收：复现 2 的 4 条：5 次拒绝 `errors()` 为空；`error_details.failure_class` 在顶层同值；`effect.isError` 不被误判；`subtitle_apply_refused` 等既有豁免测试仍全绿。

3. **缺陷 3 — `fields` 透传**
   - `EffectRequestError` 增加 `message`/`details` 可选构造参数（保持 `new EffectRequestError(code, status)` 兼容）。
   - `effectRequest`（`effectsCatalogTools.ts:237-241`）：
     ```ts
     const payload = await response.json();
     if (!response.ok || payload.success !== true) {
       throw new EffectRequestError(payload.error_code ?? 'EFFECT_BACKEND_ERROR',
         response.status,
         typeof payload.message === 'string' ? payload.message : undefined,
         payload.error_details && typeof payload.error_details === 'object'
           ? payload.error_details as Record<string, unknown> : undefined);
     }
     ```
   - `makeEffectTool` 的 catch 对 `EffectRequestError` 输出 `{success:false, error_code, error: message, error_details: details}`（若有），并附 `failure_class`。
   - 同步更新 `effectsTools.test.ts:311-325`：该用例当前断言 `toEqual({success:false, error_code:'EFFECT_DRAFT_INCOMPLETE'})`，修后应改为允许 `error`/`error_details` 但**仍断言** `request_json`/`recovery` 不出现。
   - 验收：复现 3b 的 details 含 `error_details.fields[0].path === 'content.title'`；`effectsTools.test.ts` 的「不泄露任意字段」断言仍通过。

4. **缺陷 4 — 5 码 i18n + `errorMessage` 展示**
   - `src/lib/i18n.ts:4308` 前（en）与 `:9016` 前（zh）各加 5 条：
     - en：
       - `EFFECT_MEDIA_DECODE_FAILED: 'The media could not be decoded. Try another file.'`
       - `EFFECT_INPUT_TOO_LARGE: 'The input is too large. Use a smaller file.'`
       - `EFFECT_RENDER_INTERRUPTED: 'The render was interrupted. Start it again.'`
       - `EFFECT_RENDER_TIMEOUT: 'The render timed out. Try again.'`
       - `EFFECT_PROJECT_CLOSING: 'This project is being deleted; changes were not saved.'`
     - zh（同义）见 `i18n.ts` 同位置。
     - 建议同时补 `EFFECT_DISK_FULL`/`EFFECT_CANCELLED`（可选，避免出现「第 6 个 Failed」）。
   - `EffectsJobCard.tsx:41-43`：错误码文案后追加 `{job.errorMessage && job.errorMessage !== job.errorCode && <span className="block text-muted-foreground">{job.errorMessage}</span>}`。
   - `EffectsStudioModal.tsx:149-152` / `EffectsPreview.tsx:41-42` / `EffectsCloseDialog.tsx:41-42` 的 `error?.message` 非稳定码时，以 `errorMessage`/`message` 作副文本展示（保持主文案为本地化码）。
   - 验收：复现 4 的 5 个码在 en/zh 都有非空字符串；`noDeadI18nKeys.test.ts` 不增死键；`EffectsJobCard` 快照/渲染测试断言 errorMessage 出现。

5. **缺陷 5 — hint 对齐**
   - `src/lib/video-editing-agent/promptParts.ts:296` 改字段名 `in?/out?` → `transitionIn?/transitionOut?`。
   - `clipEffects.disclosure.test.ts:92-100` 增补断言：`hint` 含 `transitionIn`/`transitionOut`、不含 `in?/out?`；并取 `getCategoryToolInfo('clip_effects')!.tools` 里 `set_clip_transition` 的 `parametersSchema`，断言 `transitionIn`/`transitionOut` 存在且 `additionalProperties:false`，形成「hint ↔ schema」的自动校验。
   - 验收：复现 5a/5b 改写后 hint 含 `transitionIn`；`clipEffects.disclosure.test.ts` 的 800 bytes 上限仍满足；AJV 对 `transitionIn` 不抛错。

**建议顺序**：缺陷 2 与 3 改的是同一个 `makeEffectTool` 出口（先 2 后 3 顺路），缺陷 1 与其共用「错误出口附 `failure_class`」的机制；缺陷 4 独立；缺陷 5 最小。

## 7. 风险与边界

- **不改变熔断阈值** `MAX_CONSECUTIVE_TOOL_FAILURES = 5`（`agent.ts:367`），也不改 `agent.ts:614-617` 现有判据本身（只在拒绝方补齐嵌套字段）。真正的系统/网络失败、`EffectRecoveryError` 未知写入、`EFFECT_TIMELINE_RESYNC_REQUIRED` 等仍应照常计数（后者是否豁免需评审决定——本报告建议按 `blocked` 处理前先核对 spec）。
- **`EffectRequestError.details` 浅拷贝**会随同 `payload.message` 透给模型；必须确认后端 `EffectError.details` 不含内部路径/令牌（`effects_models.py:9-18` 的 `EffectError` 注释即「without exposing runtime paths or tokens」，当前只用于 `retry_after` 与 `fields`，安全），且现有测试「不泄露任意异常字段」在改后仍为绿。
- **i18n 死键棘轮**：`src/lib/__tests__/noDeadI18nKeys.test.ts` 的 `I18N_DEAD_CEILING = 124` 只许降；`effects.errors` 已由 `t.effects.errors[code]` 的方括号读法命中（`BRACKET_RE` 为 `errors[`），新增 key 不增加死键；改后需实跑该测试确认。
- **`EffectsJobCard` 测试**：当前 `src/components/video/effects/__tests__/` 无 EffectsJobCard 专项测试，建议新增（或并入 `EffectsStudioModal.test.tsx`）以钉住 5 码文案与 `errorMessage` 渲染。
- **不要再制造第 7 个「缺失码」**：补 i18n 时建议用脚本 `grep -oE 'EFFECT_[A-Z0-9_]+'` 扫 `effects-runtime/src` + `backend-services/basic-service/app/services/effects` + `routers/effects_router.py` 与 `i18n.ts` 做差集（本次实测差集 = 8 个：5 个任务点名 + `EFFECT_DISK_FULL`/`EFFECT_CANCELLED`/`EFFECT_UNAUTHORIZED`），在评审时一次性拍板补全范围。
- **`useEffectsController.ts:93-99` 的 UI 侧同型错误**若不在本次修复范围，需在待办中明确登记，否则用户从 UI 选图仍看到「源范围不可用」。

## 8. 复现件清单

| 文件 | 说明 |
|---|---|
| `docs/diagnoses/effects-error-feedback-chain/analysis.md` | 本报告 |
| `docs/diagnoses/effects-error-feedback-chain/repro.test.ts` | 14 条独立复现用例（5 项缺陷，只读生产代码） |
| `docs/diagnoses/effects-error-feedback-chain/repro.config.ts` | 独立 vitest 配置（不会并入默认回归） |
| `docs/diagnoses/effects-error-feedback-chain/repro-output.txt` | 实测输出（14 passed，含 `[REPRO 1..5]` 标记行） |

**运行**：`npx vitest run --config docs/diagnoses/effects-error-feedback-chain/repro.config.ts`

## 评审结论

> 评审节点只改本文件，不写修复代码、不 `git commit`。以下每一条均已对当前工作区 HEAD `fed6a686`
> 逐行复核；复现件已重跑：**14 passed (14)**，输出与 `repro-output.txt` 一致。

### 0. 总体判定

五项缺陷**全部成立、根因证据有效、复现可重复**，5 项推荐方案的主体方向正确。但本次评审发现
**1 处关键证据链缺口**（缺陷 3：`render_effect` 的 409 根本不作为 `EFFECT_DRAFT_INCOMPLETE` 抵达模型）、
**2 处必须收窄/补全的实现细节**（缺陷 2 的 `failure_class` 允许表、缺陷 3 的 `error_details` 白名单）、
**1 处报告悬置项需拍板**（`EFFECT_TIMELINE_RESYNC_REQUIRED` 不豁免）以及若干边界与遗留项。
最终推荐方案见 §3。

| # | 缺陷 | 报告结论 | 评审判定 | 需要修正/补充 |
|---|---|---|---|---|
| 1 | 图片片段语义错误码 | 成立 | **确认** | 新码必须同时进 i18n（en/zh）与 `makeEffectTool` 的 `next_step`/`failure_class` 出口，否则 UI 回退「失败」 |
| 2 | 拒绝缺 `error_details.failure_class` | 成立 | **确认** | 映射必须用**显式允许表**（不能全量兜底豁免）；`EFFECT_TIMELINE_RESYNC_REQUIRED` 定案：**不豁免** |
| 3 | `EFFECT_DRAFT_INCOMPLETE.fields` 丢失 | 成立 | **确认但路径判断有误** | **必须同时修 `effectsJobTools.submit()` 对 409 的改写**；`details` 只放行白名单字段 |
| 4 | 5 码 i18n + `errorMessage` 从不显示 | 成立 | **确认** | 实际缺 **8** 个码（含 5 个点名 + 3 个同型）；后端 `error_message` **没有任何写入方**，展示层先就位 |
| 5 | usage hint `in/out` 与 schema 不符 | 成立 | **确认** | 字节数实测 647 → 667 ≤ 800；只影响 explore/L1 appendix，不动 L0 预算 |

### 1. 逐项证据链复核与新增引用

#### 1.1 缺陷 1（图片片段误报 `EFFECT_SOURCE_RANGE_INVALID`）

- **引用复核（全部属实）**：`effectsDraftTools.ts:120-130` 的 `assertClipSource` 把
  `image && !allowImageSource` 与其余 7 个条件压进同一个 `if`（122 行），128 行统一抛
  `EFFECT_SOURCE_RANGE_INVALID`；`effectsApplyTool.ts:53` 不传第三参 → 默认 `false`；
  `effectsDraftTools.ts:141` 的 `create/update_effect_draft` 显式传 `true`；UI 侧
  `useEffectsController.ts:93-99` 为同型独立拷贝。
- **新增边界证据（报告未写）**：`get_effect_target` 有一条「已是本成品」快路径
  （`effectsApplyTool.ts:45-51`：`item.metadata?.effects?.assetId === asset.id && …`）。
  它**对图片片段永远不命中**——图片片段没有 effects 元数据；而 `apply_effect(mode:'insert')`
  插入的是新轨上的**新视频片段**（`effectsTimeline.ts:135-141`，`originalMaterialType: 'video'`），
  也不会给原图片片段写入该元数据。所以图片片段必然走 53 行 → 根因链闭合。
- **不受影响的合法入口**：`useEffectsController.ts:421-427` 的 `prepareEntry` 对图片片段
  走独立分支（只 `attachEffectInput` 当 base 素材），不调用 `captureTarget`——修 UI 侧
  `captureTarget` 不会破坏「图片素材制作视频」。
- 规格：`docs/plans/remotion-effects-studio/spec.md:159-160`（图片片段仅另存成品/新轨插入）、
  `:925`（图片目标没有 replace 选项）；i18n：`i18n.ts:4298`（en）、`i18n.ts:9006`（zh）。

#### 1.2 缺陷 2（熔断分类只读嵌套 `error_details.failure_class`）

- **熔断判据**：`agent.ts:609-617` 确实只读 `details?.error_details?.failure_class`；
  要求 `softFailure && event.isError !== true`；`MAX_CONSECUTIVE_TOOL_FAILURES = 5`
  在 `agent.ts:367`。命中 `expectedClassifiedFailure` 时既不计数也不清零（`agent.ts:639-647`），
  与 `tools/index.ts:137-139` 注释、`subtitleGuard.ts:13-14` 的既有约定一致。
- **5 个违规点逐行确认**（`clipEffectsTools.ts`）：
  - `refusalResponse` 128-136：只有顶层 `failureClass:'user_input'`，无 `error_details`；
  - `unknown_camera_preset` 150-157：同型；
  - `invalid_camera_motion` 160-162：**连顶层 `failureClass` 都没有**；
  - `clip_effects_apply_refused`（`commit`）117-123：顶层与嵌套都没有；
  - `clip_effects_empty` 248-255：同 `refusalResponse`。
- **统一出口**：`effectsCatalogTools.ts:260-274` 的既存事实已核对；`makeEffectTool` 错误分支
  （265-271）只输出 `{success:false, error_code}`。特别地
  `EFFECT_REQUEST_FAILED` 是**非 EffectError 异常（网络/传输）**兜底到的码（268-270），
  修复时不得把它纳入豁免。
- **报告悬置项评审拍板**：
  1. `tools/index.ts:588-590` 的 `EFFECT_TIMELINE_RESYNC_REQUIRED` —— **不豁免、保持计数**。
     依据 spec.md:1211-1218：「15 秒无回执只返回 dispatched_unknown……未知状态返回
     EFFECT_TIMELINE_RESYNC_REQUIRED，不建新票据、不发 SSE，**不允许自动重试**」。
     它是「必须停手」的写入守卫，不是一步可自纠的模型参数错误；若豁免，模型在未知状态后
     连发 5 次写工具将不再中止。`effectsApplyTool.ts:16-18` 的同一码同理。
  2. `tools/index.ts:614-618` 的 `tool_not_loaded`（顶层已有 `user_input`、缺嵌套）：
     属既有包装器缺口、与本 5 项验收无直接关系 → **本轮范围外**，列入遗留。
- **新增边界（报告仅在 §3.5 提及，需在方案里明确为残留风险）**：pi-agent-core 的 AJV 校验
  发生在 `tool.execute` **之前**（`node_modules/@mariozechner/pi-agent-core/dist/agent-loop.js:225`），
  失败时 `isError = true` 且 `details = {}`（236-242）。而豁免要求 `event.isError !== true`
  （`agent.ts:614`），因此 **AJV 拒绝在工具层无法豁免**。缺陷 5 的 hint 修复消除了
  「照 hint 写 `in/out`」这一来源，但模型自己把 `clipIds` 写成字符串之类的类型错误仍会计数。
  这是本次修复无法覆盖的残留，不得为此改动 `agent.ts` 判据或扩大豁免面。

#### 1.3 缺陷 3（`EFFECT_DRAFT_INCOMPLETE.error_details.fields` 被丢弃）——评审关键修正

- 引用复核属实：`job_service.py:258-261` 抛 409 `{"fields": ready["errors"]}`；
  `catalog.py:100-111` 生成 `{path, code, messageKey}`；`effects_router.py:32-38` 已序列化
  `error_details`；`effectsCatalogTools.ts:224-226,237-241` 只取 `error_code`+`status`；
  `makeEffectTool` 265-271 只回 code。
- **新增事实 1（唯一生产抛出点）**：后端 `EFFECT_DRAFT_INCOMPLETE` 的 raise 只有
  `job_service.py:260`（`_create_snapshot`，仅 `POST /jobs` 即 `render_effect` 进入）；
  保存草稿的 `draft_service` 不会因未完成而拒绝（`draft_service.py:47` 只是把
  `renderability` 放进响应）。所以复现里的 `create_effect_draft` 409 只是测试夹具，
  真实场景的 `fields` 只会出现在 `render_effect`。
- **新增事实 2（`render_effect` 的 409 目前根本不会以 `EFFECT_DRAFT_INCOMPLETE` 抵达模型）**：
  `effectsJobTools.ts:88-101` 的 `submit()` catch 中
  `if (!previous && error instanceof EffectRequestError && error.status >= 400 && error.status < 500 && error.status !== 409)`
  把 **409 排除在「明确拒绝」之外** → 落入 `recoverSubmission`（GET by-request → 对从未创建
  的 requestId 返回 404 → 同体再 POST → 又 409）→ 最终
  `throw new EffectRecoveryError(toolCallId, recovery)`（`effectsJobTools.ts:100`）。
  `EffectRecoveryError`（`effectsCatalogTools.ts:82-99`）只构造
  `{success:false,status:'unknown',error_code:'EFFECT_SUBMISSION_UNKNOWN',recovery}`，
  `makeEffectTool` 走 `error.result`（265-268）。模型看到的是「提交结果未知 + 冻结 recovery」，
  并留下一项 `pending`，后续 render 被恢复屏障拦截——**报告 §3.3 把 render_effect 写成
  「最常触发 fields 的路径」，但只修 effectRequest/EffectRequestError/makeEffectTool
  的话，`fields` 在这条唯一真实路径上根本到不了模型**。
- **新增事实 3（该 409 排除与规格冲突）**：spec.md:651-659 规定
  `POST /jobs` 按 `projectId + requestId + submission_hash` 判定——同键同体重放返回**既有任务**
  （200/202）；同键异体才是 409 `EFFECT_IDEMPOTENCY_CONFLICT`；新请求才会校验
  expected_version / renderability（`:654-656`），且 `_create_snapshot` 在 `db.add` 之前抛出
  （`job_service.py:210-211`），409 时**不会创建任务**。因此 `POST /jobs` 的 409 全部是
  「明确拒绝」，不是未知写入；把它改写成 `EFFECT_SUBMISSION_UNKNOWN` 兼违反
  spec.md:1037-1041（`EFFECT_VERSION_CONFLICT` 停止保存；`EFFECT_DRAFT_INCOMPLETE` 用
  `error_details.fields` 指明路径）和 `:1829`（明确业务 4xx 标 rejected、显示原错误）。
- **因此缺陷 3 的最终修复必须包含两处**：
  1. `effectRequest`/`EffectRequestError` 透传 `message` 与**白名单化的** `error_details`；
  2. `effectsJobTools.submit()` 对 `!previous` 的 409 不再排除——让它作为明确拒绝抛出，
     `pending.delete(recovery.requestId)`，只把真正的未知结果（网络异常、超时、5xx）
     交给 recovery。
- **`error_details` 必须白名单，不能整体浅拷贝**（报告方案 A 的代码片段整包透传，评审否决该细节）：
  `runtime_client.py:36,48,74-84,117,123` 的 details 含 `manifest`/`text_layout`/`health`/
  `runtime.payload_path`（可能带安装根目录），`effects_models.py:9-18` 明确要求
  「without exposing runtime paths or tokens」。只放行 `fields`（`catalog.py:109-111`
  的 `{path, code, messageKey}`）与数值型 `retry_after`。
- 既有测试影响已复核：`effectsTools.test.ts:311-325` 用 `toEqual({success:false,error_code})`
  精确断言，修后必须同步更新，并继续断言 `request_json` / `recovery` 不出现在结果里。

#### 1.4 缺陷 4（5 个 job 错误码无 i18n；`errorMessage` 无渲染点）

- 引用复核属实：`i18n.ts:4289-4308`（en）与 `:8997-9016`（zh）各 20 个 `effects.errors`
  key，5 个点名码均不在；重跑复现 `[REPRO 4]` 5 码 en/zh 全 `undefined`。
- **差集重测确认**（`effects-runtime/src` + `backend-services/.../services/effects` +
  `routers/effects_router.py` + `models/effects_models.py` 中 `EFFECT_*` 与 i18n 取差）：共 22 个码，
  缺 **8** 个 = 5 个点名 + `EFFECT_DISK_FULL`（spec.md:1049）、`EFFECT_CANCELLED`
  （`effects-runtime/src/stopReason.ts:10`）、`EFFECT_UNAUTHORIZED`（`effects-runtime/src/server.ts:365`）。
- **新增事实（`errorMessage` 目前恒为 null）**：effects 相关后端代码里 `error_message`
  只出现在 **读取** `job_service.py:36` 与 DB 列 `effects_db_models.py:73` 两处；
  `_finish_terminal`（482-498）与 `_handle_failure`（500-514）只写 `error_code`，
  **没有任何代码写入 `row.error_message`**。所以「展示 `errorMessage`」按验收要求应在界面
  就位（有值才显示），但当前真实数据下永远为空——本轮不扩到后端（补写入方要动任务终结事务，
  超出「5 码 + 展示」范围），列为遗留。
- **渲染点复核**：`EffectsJobCard.tsx:41-43` 用 `t.effects.errors[job.errorCode] ?? labels.failed`；
  `EffectsStudioModal.tsx:59-61,149-152` 错误条取 `code`→本地化；`EffectsPreview.tsx:41-42`
  的 `error.message` 是 Remotion 播放器消息而非稳定码；`EffectsCloseDialog.tsx:40-43` 同型。
  `errorMessage` 在 `src/components/video/effects/` 下 0 命中（已复核）；映射在
  `src/lib/api/effects.ts:94`（`errorMessage: read(wire,'error_message')`）与
  `src/types/effects.ts:139`。
- **死键棘轮复核**：`noDeadI18nKeys.test.ts:131-136,161` —— `t.effects.errors[code]` 的方括号读取
  会让 `computedNs` 含 `errors`，新增 key 不计死键；`Translations.effects.errors` 为
  `Record<string,string>`（`i18n.ts:12`），新增 key 无接口改动。**en/zh 必须成对加**（扫描器按 n≥2 判重）。

#### 1.5 缺陷 5（usage hint `in?/out?` 与 schema 不一致）

- 引用复核属实：`promptParts.ts:296` 写 `in?/out?`；`clipEffectsTools.ts:62-70` 的
  `transitionParameters` 只有 `transitionIn`/`transitionOut` 且 `additionalProperties:false`
  （`transitionSchema` 在 54-60 行）；`agent-loop.js:225` 在 execute 前做 AJV 校验，
  失败 `isError=true`（236-242）。
- 工具描述本身已经是对的：`clipEffectsTools.ts:242` 写的就是
  「transitionIn / transitionOut = {type: fade|dissolve, duration}; null clears; omitted stays」
  ——只有 usage hint 漂移。
- **字节实测**：当前 `getCategoryUsageHints('clip_effects')` 647 bytes；把 `in?/out?`
  改为 `transitionIn?/transitionOut?` 后 **667 bytes**，仍 < 800（`exploreTools.ts:76`
  的 `utf8Slice(..., 800)` 与 `clipEffects.disclosure.test.ts:89`）。无 L0 预算影响：
  usage hint 只在 explore 响应（`exploreTools.ts:76,107`）与 **L1 explored appendix**
  （`systemPrompt.ts:563-578` 的 `formatExploreToolsResult`）出现，不进 L0
  `L0_PROMPT_CHAR_CEILING`，`promptBudgetRatchet.test.ts` 不覆盖它。
- 复现 `[REPRO 5b]`：按 hint 传 `in` → AJV `root: must NOT have additional properties`；传
  `transitionIn` 通过（`clipEffects.test.ts:344-364` 已钉住 `transitionIn` 通过、`clipId` 旧形状被拒）。

### 2. 报告遗漏或需纠正的点（按影响排序）

1. **[P1] 缺陷 3 的 `render_effect` 路径被 409→`EffectRecoveryError` 改写**（§1.3）。
   这是对「最常触发 fields 的路径」的根本误判：不修 `submit()`，字段透传在该路径上无效。
2. **[P1] `submit()` 对 409 的排除与 spec.md:651-659 / 1037-1041 冲突**：所有确定性的业务 409
   被伪装成 unknown 并诱导模型重放冻结 recovery。必须纳入缺陷 3 的修复范围。
3. **[P2] `error_details` 不应整包浅拷贝**，必须白名单 `fields`/`retry_after`（§1.3）。
4. **[P2] `errorMessage` 后端无写入方**（§1.4）：「从不显示」的一半成因是「从未被写入」。
5. **[P2] `EFFECT_TIMELINE_RESYNC_REQUIRED` 评审定案：不豁免**（§1.2）。
6. **[P3] `makeEffectTool` 的 `failure_class` 需为显式允许表**（§3 缺陷 2），
   报告 §6 的「`EFFECT_TARGET_*` → user_input/validation」措辞含糊，`EFFECT_TARGET_CHANGED`
   不属于豁免。
7. **[P3] AJV (`isError=true`) 拒绝无法在工具层豁免**，作为残留风险记录（§1.2）。
8. **[P3] 另外 3 个缺失 i18n 码与 `tool_not_loaded`** 的范围拍板（§3 缺陷 4 / 遗留）。

### 3. 最终推荐修复（评审定案：每项唯一方案）

#### 缺陷 1 —— 方案 A′：新码拆分 + 统一错误出口附 `next_step` + i18n（否决 B/C）

1. `src/lib/video-editing-agent/tools/effectsDraftTools.ts:120-130`：
   在 `assertClipSource` 的大 `if` 之前拆出
   `if (image && !allowImageSource) throw new EffectError('EFFECT_TARGET_IMAGE_INSERT_ONLY');`
   其余条件保持抛 `EFFECT_SOURCE_RANGE_INVALID`。
2. `src/lib/video-editing-agent/tools/effectsCatalogTools.ts:265-271`（`makeEffectTool` 的错误出口，
   与缺陷 2 共用）：`EFFECT_TARGET_IMAGE_INSERT_ONLY` 输出
   `failureClass:'user_input'`、`error_details:{ failure_class:'user_input', retryable:false }`、
   `next_step:`（英文，面向模型）「Image clips can only get a new-track insert or a saved
   asset; call apply_effect({mode:'insert', assetId, startTime}) instead of replace, and do
   not call get_effect_target on an image clip.」
3. `src/lib/i18n.ts` en/zh `effects.errors` 各加一条
   `EFFECT_TARGET_IMAGE_INSERT_ONLY`（en: `'Image clips cannot be replaced in place. Insert the
   result on a new track or save it instead.'`；zh: `'图片片段不支持原位替换；请另存成品或插入新轨。'`）。
   —— 不加 i18n 时 UI 的 `t.effects.errors[code] ?? labels.failed` 仍会显示「失败」；这是闭环必需项。
4. `src/components/video/effects/useEffectsController.ts:93-99`：把 `item.originalMaterialType === 'image'`
   从大 `if` 拆出，抛同一新码（其余条件不动）。`prepareEntry`（421-427）不受影响。
- **验收**：复现 1 改为断言 `error_code === 'EFFECT_TARGET_IMAGE_INSERT_ONLY'`、`next_step` 存在、
  i18n en/zh 有文案；其余 `EFFECT_SOURCE_RANGE_INVALID` 用例（`effectsDraftTools.ts:95`、`effectsTimeline.ts:133`、
  `useEffectsController.ts:99` 的剩余分支）仍为原码。

#### 缺陷 2 —— 方案 A′：拒绝信封统一 + `makeEffectTool` 显式允许表（否决改读顶层）

1. `clipEffectsTools.ts` 5 个拒绝点统一经一个小工厂写出**顶层 `failureClass` + `error_details`**：
   `error_details: { failure_class, retryable: false, ...(reason ? { reason } : {}) }`。
   - `clip_effects_refused` / `unknown_camera_preset` / `invalid_camera_motion` / `clip_effects_empty`
     → `failureClass: 'user_input'`；`invalid_camera_motion` 补齐顶层 `failureClass`。
   - `clip_effects_apply_refused`（`commit` 117-123）→ `failureClass: 'validation'`
     （与 `timelineApplyRefusal` 的收据拒绝同一语义）。
2. `effectsCatalogTools.ts:265-271` 的 `makeEffectTool` catch：按**显式允许表**输出
   `failureClass` 与 `error_details: { failure_class, retryable: false }`（与缺陷 3 的 details 合并）：

   | 来源 | error_code | failure_class |
   |---|---|---|
   | ZodError（`schema.parse`） | `EFFECT_INVALID_ARGUMENT` | `validation` |
   | EffectError | `EFFECT_INVALID_ARGUMENT`、`EFFECT_NOT_FOUND`、`EFFECT_VERSION_CONFLICT`、`EFFECT_INPUT_NOT_LOCAL`、`EFFECT_TEMPLATE_INCOMPATIBLE`、`EFFECT_DRAFT_INCOMPLETE`、`EFFECT_TEXT_OVERFLOW` | `validation` |
   | EffectError | `EFFECT_TARGET_IMAGE_INSERT_ONLY` | `user_input` |
   | 其余（`EFFECT_REQUEST_FAILED`、`EFFECT_SUBMISSION_UNKNOWN`、`EFFECT_RUNTIME_*`、`EFFECT_TARGET_CHANGED`、`EFFECT_SOURCE_MISMATCH`、`EffectRecoveryError` 等） | 原样 | **不写**（照常计数） |

   未列入允许表的码绝不能被兜底豁免——`EFFECT_REQUEST_FAILED` 是网络/未知异常的兜底码。
3. **不改 `agent.ts:609-617` 的判据，不改 `MAX_CONSECUTIVE_TOOL_FAILURES=5`**。
4. **不处理** `tools/index.ts:588-590` 的 `EFFECT_TIMELINE_RESYNC_REQUIRED`（保持计数，§1.2 定案）；
   `tool_not_loaded` 列入遗留。
- **验收**：5 次 `set_clip_transition` 拒绝不再出现 `tool_failures`；每次 details 同时有顶层
  `failureClass` 与 `error_details.failure_class` 且同值；`subtitle_apply_refused` 等既有豁免
  测试保持全绿；真实失败（`isError=false` 且无分类）仍能连续 5 次触发熔断。

#### 缺陷 3 —— 方案 A′：透传白名单 `fields` + 让 `render_effect` 的 409 成为明确拒绝（否决文本化）

1. `effectsCatalogTools.ts:224-241`：
   - `EffectRequestError` 扩为 `constructor(code, status, message?, details?)`（第二参兼容，调用点
     `effectsDraftTools.ts:235,273`、`effectsJobTools.ts:51,89` 不受影响）。
   - `effectRequest` 在 `!response.ok || payload.success !== true` 时读取
     `payload.message`（字符串）与**白名单**后的 `payload.error_details`：只保留
     `fields`（数组，每项只拷贝 `path`/`code`/`messageKey` 字符串字段，按 `catalog.py:109-111`）
     与 `retry_after`（有限数字）；其余丢弃。
2. `effectsCatalogTools.ts:265-271`：`EffectRequestError` / `EffectError` 分支输出
   `{success:false, error_code, error: <message 或 code>, error_details:{failure_class, ...白名单字段}}`。
3. `effectsJobTools.ts:88-93`（**本次评审关键新增**）：把 `&& error.status !== 409` 从「明确拒绝」
   条件里去掉（仍要求 `!previous`），并在抛前 `pending.delete(recovery.requestId)`。依据 spec.md:651-659
   同键重放返回既有任务（200/202），`POST /jobs` 的 409 全部是确定拒绝（`_create_snapshot`
   在 `db.add` 前抛出，不创建任务）。这样 `EFFECT_DRAFT_INCOMPLETE` 连同 `fields` 才能到达模型；
   `EFFECT_VERSION_CONFLICT` / `EFFECT_IDEMPOTENCY_CONFLICT` 也以原码 + `validation` 分类呈现，
   而不是 unknown 重放。真正的网络异常/超时/5xx 仍走 `recoverSubmission` / `EffectRecoveryError`。
4. 同步更新 `effectsTools.test.ts:311-325`：期望改为包含 `error_details.fields`（或 `error`），
   并继续断言结果里不含 `request_json` / `recovery`。
- **验收**：复现 3b 断言 `error_details.fields[0].path === 'content.title'`；新增回归：
  `POST /jobs` 返回 409 `EFFECT_DRAFT_INCOMPLETE + fields` 时 `render_effect` 的 details 为
  `success:false` + `error_code:'EFFECT_DRAFT_INCOMPLETE'` + `fields` + `failure_class:'validation'`，
  且 `effectsPendingRenders` 不留条目；409 `EFFECT_VERSION_CONFLICT` 同样干净返回而非 `unknown`。

#### 缺陷 4 —— 方案 A′：补齐 8 码 en/zh + `EffectsJobCard` 展示 `errorMessage`（否决只补 5 码/只补 i18n）

1. `src/lib/i18n.ts` 的 en `effects.errors`（4308 前）与 zh（9016 前）各加 **8** 条：
   5 个点名牌 + `EFFECT_DISK_FULL`、`EFFECT_CANCELLED`、`EFFECT_UNAUTHORIZED`（避免「第 6/7/8 个
   Failed」，三者分别见 spec.md:1049 / stopReason.ts:10 / server.ts:365）。文案示例（en）：
   - `EFFECT_MEDIA_DECODE_FAILED: 'The media could not be decoded. Try another file.'`
   - `EFFECT_INPUT_TOO_LARGE: 'The input is too large. Use a smaller file.'`
   - `EFFECT_RENDER_INTERRUPTED: 'The render was interrupted. Start it again.'`
   - `EFFECT_RENDER_TIMEOUT: 'The render timed out. Try again.'`
   - `EFFECT_PROJECT_CLOSING: 'This project is being deleted; changes were not saved.'`
   - `EFFECT_DISK_FULL: 'There is not enough disk space to finish the render.'`
   - `EFFECT_CANCELLED: 'The render was cancelled.'`
   - `EFFECT_UNAUTHORIZED: 'The renderer rejected the request. Repair the renderer installation.'`
   zh 同义（对照现有 `源素材或裁剪范围不可用。` 风格）。en/zh 成对写入，不改 `Translations` 接口。
2. `src/components/video/effects/EffectsJobCard.tsx:41-43`：在错误码文案下方加
   `{job.errorMessage && job.errorMessage !== job.errorCode &&
   <span className="block text-muted-foreground">{job.errorMessage}</span>}`。
3. `EffectsStudioModal.tsx:149-152` 的错误条/`EffectCloseDialog` 保持主文案为「码→本地化」，
   仅当 `error.message` 为非稳定码且不同于已显示文案时作为副文本显示（`EffectPreview.tsx:41-42`
   的 `error.message` 是播放器消息，不属稳定码，保持不变）。
4. **不写后端**：`error_message` 目前无写入方（§1.4），界面按「有值才显示」渲染即可；
   「让后端写入 `error_message`」列为后续任务。
- **验收**：`translations.en.effects.errors[code]` 与 `translations['zh-CN'].effects.errors[code]`
  对 8 码均非空；`EffectsJobCard` 测试（新增，可并入 `EffectsStudioModal.test.tsx`）断言
  `errorMessage` 渲染且与主文案不同；`noDeadI18nKeys.test.ts` 保持绿（死键不增）。

#### 缺陷 5 —— 方案 A：hint 字段名与 schema 对齐 + 测试钉住

1. `src/lib/video-editing-agent/promptParts.ts:296`：`in?/out?` → `transitionIn?/transitionOut?`
   （实测 hint 647 → 667 bytes，≤ 800，无需压缩其他文案）。
2. `src/lib/video-editing-agent/__tests__/clipEffects.disclosure.test.ts:92-100` 增补：
   - `expect(hint).toContain('transitionIn?/transitionOut?')`、`expect(hint).not.toContain('in?/out?')`；
   - 从 `registryOf().getCategoryToolInfo('clip_effects')!.tools` 取 `set_clip_transition.parametersSchema`，
     断言 `properties` 含 `transitionIn`/`transitionOut`、`additionalProperties === false`，
     形成 hint ↔ schema 的自动校验（防再漂移）。
3. `clipEffects.test.ts:344-364` 的 AJV 用例已覆盖 `transitionIn` 通过、`clipId` 旧形状被拒，
   可再加一条按 hint 形状传 `transitionIn`/`transitionOut` 的通过断言。
- **验收**：复现 5a 改为断言 hint 含 `transitionIn`；`clipEffects.disclosure.test.ts` 800 bytes
  上限仍满足；AJV 对 `transitionIn` 不抛错、对 `in` 仍抛（表明 schema 未放宽）。

#### 建议实施顺序

缺陷 2 → 缺陷 3 → 缺陷 1 → 缺陷 4 → 缺陷 5（2 与 3 共享 `makeEffectTool` 出口；1 复用同一
`failure_class`/`next_step` 出口；4、5 独立且最小）。

### 4. 边界、回归风险与遗留清单

- **不得改** `agent.ts:609-617` 熔断判据、`MAX_CONSECUTIVE_TOOL_FAILURES = 5`；不得把
  `EFFECT_TIMELINE_RESYNC_REQUIRED`、`tool_not_loaded`、`EFFECT_REQUEST_FAILED` 加进豁免。
- **`EffectRequestError` 构造器**保持 2 参兼容；`effectsJobTools.ts:89-91` 的 4xx 判断要覆盖
  去掉 409 排除后与 `recoverSubmission` 的分工（网络/超时/5xx → recovery；业务 4xx → 明确拒绝）。
- **既有测试**：只有 `effectsTools.test.ts:311-325` 精确 `toEqual` 需更新；`clipEffects.test.ts:201,212,324,340`
  都是 `toMatchObject`，新增字段不影响；`noDeadI18nKeys.test.ts` 的 baseline/ceiling(124) 不动。
- **回归面**：`useEffectsController.captureTarget` 改码后，`EffectsStudioModal` 的 `reselect` 对
  图片片段会显示新文案（不再误导）；`prepareEntry` 的图片素材入口不变。
- **遗留（本轮不做、需登记）**：
  1. 后端 `error_message` 无写入方（§1.4）——需要时在 `_finish_terminal`/`_handle_failure`
     写一条有界字符串；
  2. AJV 预执行校验的 `isError=true` 仍计熔断（无法在工具层豁免，§1.2）；
  3. `tools/index.ts:614-618` 的 `tool_not_loaded` 缺嵌套 `failure_class`；
  4. `effects_runtime` 之外的 `EFFECT_UNAUTHORIZED` 实际是否作为 job 错误码出现可再确认
     （已按 8 码全补，无风险）。
- **评审结论**：报告成立，按 §3 的修正方案（尤其缺陷 3 的 `submit()` 409 处理）实施后，
  5 项验收条件均可独立验证；未发现会阻塞实施的证据缺口。

## 实施记录

> 按评审定案（§3 最终推荐修复，全部方案 A′）实施，顺序：缺陷 2 → 缺陷 3 → 缺陷 1 → 缺陷 4 → 缺陷 5。
> 实施中未发现推荐方案本身的缺陷（本文件无需追加「实施过程发现的方案缺陷」）。

### 改动文件与对应缺陷

| 文件 | 缺陷 | 改动要点 |
|---|---|---|
| `src/lib/video-editing-agent/tools/clipEffectsTools.ts` | 2 | 新增 `refusalEnvelope(failureClass, payload)`：顶层 `failureClass` + `error_details: { failure_class, retryable: false }`；5 个拒绝点（`clip_effects_refused`/`unknown_camera_preset`/`invalid_camera_motion`/`clip_effects_empty` → `user_input`；`clip_effects_apply_refused` → `validation`）统一走它；`invalid_camera_motion` 补齐顶层 `failureClass` |
| `src/lib/video-editing-agent/tools/effectsCatalogTools.ts` | 1/2/3 | `EffectRequestError` 扩为 `(code, status, message?, details?)`（2 参兼容）；`effectRequest` 读取 `payload.message` 与**白名单** `whitelistEffectDetails`（仅 `fields` 的 `path/code/messageKey` 字符串 + 有限数字 `retry_after`，其余丢弃）；新增 `CLASSIFIED_EFFECT_CODE` 显式允许表（`EFFECT_INVALID_ARGUMENT`/`NOT_FOUND`/`VERSION_CONFLICT`/`INPUT_NOT_LOCAL`/`TEMPLATE_INCOMPATIBLE`/`DRAFT_INCOMPLETE`/`TEXT_OVERFLOW` → `validation`；`EFFECT_TARGET_IMAGE_INSERT_ONLY` → `user_input`）与 `IMAGE_INSERT_ONLY_NEXT_STEP`；`makeEffectTool` catch 输出 `{success:false, error_code, error, failureClass?, error_details?}`，未列入允许表的码不写 `failure_class`（照常计数），`EFFECT_TARGET_IMAGE_INSERT_ONLY` 附英文 `next_step` |
| `src/lib/video-editing-agent/tools/effectsJobTools.ts` | 3 | `submit()` 的明确拒绝条件去掉 `&& error.status !== 409`（保留「仅 `!previous`」限制）：`POST /jobs` 的 409（`EFFECT_DRAFT_INCOMPLETE + fields`、`EFFECT_VERSION_CONFLICT`）以原码抛出并 `pending.delete(requestId)`，不再被改写成 `EffectRecoveryError` |
| `src/lib/video-editing-agent/tools/effectsDraftTools.ts` | 1 | `assertClipSource` 把 `image && !allowImageSource` 拆为独立分支，抛 `EFFECT_TARGET_IMAGE_INSERT_ONLY`；其余条件仍抛 `EFFECT_SOURCE_RANGE_INVALID` |
| `src/components/video/effects/useEffectsController.ts` | 1 | `captureTarget` 把 `originalMaterialType === 'image'` 拆为独立分支，抛同一新码（UI 侧同型拷贝同步） |
| `src/lib/i18n.ts` | 1/4 | en/zh `effects.errors` 各补 9 条：`EFFECT_TARGET_IMAGE_INSERT_ONLY` + 5 个点名码（`EFFECT_MEDIA_DECODE_FAILED`/`EFFECT_INPUT_TOO_LARGE`/`EFFECT_RENDER_INTERRUPTED`/`EFFECT_RENDER_TIMEOUT`/`EFFECT_PROJECT_CLOSING`）+ `EFFECT_DISK_FULL`/`EFFECT_CANCELLED`/`EFFECT_UNAUTHORIZED`（差异集 8 码全补，另加新码） |
| `src/components/video/effects/EffectsJobCard.tsx` | 4 | 错误码本地化文案下方渲染 `job.errorMessage`（仅当非空且不等于 `errorCode`） |
| `src/components/video/effects/EffectsStudioModal.tsx` | 4 | 错误条：主文案保持「码 → 本地化」，`error.message` 为非稳定码（非 `EFFECT_*`）且不同于已显示文案时作为副文本展示 |
| `src/components/video/effects/EffectsCloseDialog.tsx` | 4 | 同型：错误状态改为 `{text, detail?}`，副文本条件同上 |
| `src/lib/video-editing-agent/promptParts.ts` | 5 | `CLIP_EFFECTS` usage hint 的 `in?/out?` → `transitionIn?/transitionOut?`（实测 647 → 667 bytes ≤ 800） |

### 测试与验证

- 复现件已按修复后预期更新并实跑：**14 passed (14)**，输出保存为 `repro-output-after-fix.txt`
  （`npx vitest run --config docs/diagnoses/effects-error-feedback-chain/repro.config.ts`）。
  `[REPRO 1]` 新码 + `next_step`；`[REPRO 2a..2d]` 嵌套 `failure_class` 存在且 5 次拒绝不再熔断；`[REPRO 3a/3b]` `fields` 透传；`[REPRO 4]` 5 码 en/zh 非空；`[REPRO 5a/5b]` hint 对齐且 AJV 仍拒旧 `in/out`。
- 回归套件实跑（`--environment node`）：`clipEffects.test.ts`、`clipEffects.disclosure.test.ts`、`clipEffects.agentLoop.test.ts`、`effectsTools.test.ts`、`effectsOperations.test.ts`、`effectsActivation.test.ts`、`agent.circuitBreaker.subtitles.test.ts`、`agent.circuitBreaker.stillGuard.test.ts`、`agent.circuitBreaker.rateLimit.test.ts` → **9 files / 94 tests passed**。
  组件侧 `src/components/video/effects/__tests__` → **7 files / 82 tests passed**（jsdom）。
- 同步更新的既有测试与新增测试：
  - `effectsTools.test.ts:311-325`「首次明确业务拒绝…不泄露任意异常字段」改为断言分类信封，并继续断言 `request_json`/`secret`/`recovery` 不出现在结果里；
  - `effectsTools.test.ts` 新增 2 条：`render_effect` 的 409 `EFFECT_DRAFT_INCOMPLETE + fields` 原码返回且不留 pending、且 `manifest` 等非白名单字段不泄露；409 `EFFECT_VERSION_CONFLICT` 同样原码返回；
  - `clipEffects.disclosure.test.ts` 新增 1 条：hint 含 `transitionIn?/transitionOut?`、不含 `in?/out?`，且 `set_clip_transition` schema 含 `transitionIn`/`transitionOut`、`additionalProperties === false`、无 `in`/`out`；
  - `EffectsCloseDialog.test.tsx` 新增 1 条：`EFFECT_RENDER_TIMEOUT` 显示本地化文案，`errorMessage` 作为副文本展示；
  - `effectsTools.test.ts` 另有 1 条先前在途改动（slideshow 图片自动补 `index`）不在本任务范围，保持原样。
- `npx tsc --noEmit`：本次改动的文件 **0 错误**（仅剩 `docs/diagnoses/**` 其他诊断复现件与 `SkillRouterSettingsPanel.test.tsx` 的既有错误）。
- `noDeadI18nKeys.test.ts`：新增 9 个 `effects.errors` 键未进入死键清单；该文件失败的 2 条（`scriptGenerationModal.integrations.field.*`）为 HEAD 既有，与本改动无关。
- `promptBudgetRatchet.test.ts`：3 条失败（`coreWorkflowTools: 9600 > 9536` 等）经临时还原 `promptParts.ts` 到 HEAD 验证同样失败，为 HEAD 既有（usage hint 不进 L0 段），与本改动无关。
- 未 `git commit`（由下一节点提交）。
