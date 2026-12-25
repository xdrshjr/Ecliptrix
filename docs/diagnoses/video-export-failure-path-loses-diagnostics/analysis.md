# 诊断报告：导出失败路径丢失诊断信息（三处联动缺陷）

- **Bug slug**: `video-export-failure-path-loses-diagnostics`
- **报告人**: 资深调试工程师（Subtask #0 问题定位与分析）
- **日期**: 2026-12-15
- **基线提交**: `3ed7dbc9`（工作区对 `src/` 无未提交改动）
- **本节点约束**: 仅定位与分析；不写修复代码、不 `git commit`。复现用的临时 vitest 文件已运行后删除。

---

## 一、问题描述（Problem description）

三个问题都发生在视频导出失败路径（`src/components/video/hooks/useVideoExport.ts` /
`src/components/video/workbench/collectActiveTasks.ts`），需一并修复：

1. **失败的导出不进任务中心**：导出行在任务中心硬编码 `status: 'processing'`；导出失败（或取消）
   只剩一条 15 秒 toast，任务中心「最近」区域没有任何导出失败记录与原因可回看。
2. **轮询失败时丢弃已采集的 warnings / degradations**：导出过程中 status 通道已上报运镜降级 /
   内容缺失告警，随后合成终态失败（`CompositionFailedError`）、停滞超时或用户取消时，这些告警全部丢失。
3. **同步合成请求被拒绝时后端真实原因被泛化**：后端 `/api/video/compose` 返回 `success=false` 并带
   `message` 时，前端抛出普通 `Error`，`describeExportFailure` 对非 `CompositionFailedError` 一律返回
   `t.videoExport.exportFailed`（「视频导出失败」），用户看不到具体原因。

---

## 二、复现步骤（Reproduction steps）

### 方式 A：最小自动复现（vitest，无需起浏览器）

在仓库根目录创建临时用例 `src/components/video/hooks/__tests__/repro_export_failure_paths.test.ts`，
mock `@/lib/api/videoComposition`（`composeVideo` / `pollCompositionStatus` / `triggerDownload` /
`cancelComposition`）与 `@/contexts/NotificationContext`（`showError` / `showWarning` / `showInfo`），
用 `renderHook(() => useVideoExport({ timelineState: singleClipTimeline('mv'), materials: [videoMaterial('mv')],
taskId: 'repro-1', aspectRatio: '16:9' }))` 渲染，再 `await act(async () => { await result.current.handleExport(); })`。
三个用例分别设置：

1. **问题 2**：`pollCompositionStatus.mockImplementation(async (_id, onProgress) => { onProgress({ status: 'processing',
   progress: 0.5, warnings: ['clip A: 3D motion rendered as 2D'], degradations: [{ kind: 'image_overlay',
   item_ids: ['img-2'], item_names: ['cover.png'], reason: 'remote image is not available locally' }] });
   throw new CompositionFailedError('Composition failed: render error', { composition_stage: 'finalization' }); })`。
   断言 `showWarning` 未被调用。
2. **问题 3**：`composeVideo.mockResolvedValue({ success: false, message: "Composition request rejected: item url 'ftp://x' uses disallowed scheme 'ftp:'", status: 'failed' })`。
   断言 `showError` 的调用是 `[['failed', 15000]]`（测试 fixture 的 `exportFailed` 文案）。
3. **问题 1**：`pollCompositionStatus.mockRejectedValue(new Error('boom'))` 后，用
   `collectActiveTasks({ tasks: {}, convertingSegmentIds: new Set(), segmentIndex: new Map(),
   exportTask: { isExporting: result.current.isExporting, progress: result.current.exportProgress } })`
   取汇总，断言 `summary.recent` 中没有任何 `kind === 'export'` 的行。

运行命令（仓库根目录，cmd）：

```bat
npx vitest run src/components/video/hooks/__tests__/repro_export_failure_paths.test.ts
```

**本次实测输出（2026-12-15，`3ed7dbc9`）**：

```text
REPRO-P2 {"showWarningCalls":[],"showErrorCalls":[["render failed",15000]]}
REPRO-P3 {"showErrorCalls":[["failed",15000]]}
REPRO-P1 {"recent":[],"exportRowsInRecent":0,"showErrorCalls":[["failed",15000]]}
Test Files  1 passed (1)
     Tests  3 passed (3)
```

三个用例「通过」正说明缺陷成立：告警没弹、`recent` 为空、后端 message 变成 `failed`。
同时基线既有用例全部绿（`useVideoExport.failure/degradations/cancel` + `collectActiveTasks` +
`TaskCenterButton` 共 5 个文件 24 个用例通过），说明这是现有测试覆盖的盲区，不是新回归。

### 方式 B：界面手工复现

**问题 1 / 问题 3（同步拒绝）**：
1. `npm run dev`（或桌面端启动），打开一个带可用片段的时间轴。
2. 制造一次同步拒绝，例如把某个音频片段的 URL 改成 `ftp://…`（触发 `URLGuardError`），或使用一份
   封面校验失败的工程（`required_cover` 与封面版本不一致 → `COVER_EXPORT_FAILED`）。
3. 点顶栏「导出视频」。
4. **观察**：只弹一条 15 秒「视频导出失败」toast；点顶栏「任务」→ 按钮显示「任务」无计数，
   弹层「最近完成」里没有「视频导出」这一行；具体原因只出现在 `console.error('[useVideoExport] 导出失败', …)`。

**问题 2（轮询中途告警丢失）**：
1. 时间轴放一个带 3D 运镜的片段（后端会先报 `warnings: ["… 3D motion rendered as 2D"]`）或一个远程图片叠加
   （后端会报 `degradations: [image_overlay]`），并让合成在终态失败（例如素材损坏导致归一化失败）。
2. 点「导出视频」，进度弹窗走到 30%+ 后弹「合成视频时出错，请稍后重试」。
3. **观察**：导出失败前 status 轮询已经带回的 warnings / degradations 从未以任何提示形式出现
   （`showWarning` 未被调用）。

**取消路径**：导出中点击「取消导出」→ 只弹「已取消导出」toast，任务中心无任何「最近」记录。

---

## 三、根因分析（Root cause analysis，含证据）

### 3.1 问题 1：导出没有「历史结果」载体，任务中心只读「进行中」的实时会话

**(a) 任务中心的输入结构里根本没有「上次导出结果」这个字段**

`src/components/video/workbench/collectActiveTasks.ts:34-37`：

```ts
export interface ExportTaskState {
  isExporting: boolean;
  progress: number;
}
```

`collectActiveTasks` 只在 `isExporting` 为真时向 `active` 推一行，整行硬编码 `status: 'processing'`：
`collectActiveTasks.ts:140-147`：

```ts
const active: TaskRow[] = [];
if (input.exportTask.isExporting) {
  active.push({
    id: 'export', kind: 'export', status: 'processing',
    progress: clampProgress(input.exportTask.progress),
    error: null, segmentOrdinal: null,
  });
}
```

而 `recent` 只由两个来源拼出——失败的逐段配音与 Agent 任务的非活跃项，**没有任何导出项**：
`collectActiveTasks.ts:152-158`：

```ts
const recent = [
  ...failedSegmentVoiceRows(input.segmentVoiceErrors, input.convertingSegmentIds, input.segmentIndex),
  ...agentTasks
    .filter((task) => !isActiveStatus(task.status))
    .reverse()
    .map(agentRow),
];
```

**(b) 导出会话本身是「一次性运行态」，失败即被删除，没有任何结果留存**

`src/components/video/hooks/exportSessionStore.ts:19-27` 的 `ExportSession.status` 只有
`'running' | 'finished'`；`endExportSession`（`exportSessionStore.ts:70-74`）直接 `sessions.delete(sessionKey)`。
`useVideoExport.ts:421-423`：

```ts
if (outcome !== 'downloaded') {
  endExportSession(sessionKey, controller);
  return;
}
```

失败 / 取消 / 下载失败都立即把会话删掉。失败时的唯一用户可见输出是
`useVideoExport.ts:234-243` 的 `reportExportFailure`：

```ts
logger.error('导出失败', error instanceof Error ? error : { error: String(error) });
// Backend text stays in the log above; the user reads a localized sentence.
const message = describeExportFailure(error, t, locale);
if (message === null) return reportCancelled(run.report);
showError(message, isExportTimeout(error) ? 10000 : 15000);
return 'failed';
```

取消同理只有 `reportCancelled`（`useVideoExport.ts:228-232`）的 `showInfo(exportCancelled)`。

**(c) 顶栏 → 任务中心一路透传的也只有运行态两个字段**

- `src/components/video/workbench/EditorTopBar.tsx:180-182`：
  `exportTask={{ isExporting: exportState.isExporting, progress: exportState.progress }}`
- `src/components/video/workbench/TaskCenterButton.tsx:146-151`：
  同样只把 `{ isExporting, progress }` 交给 `collectActiveTasks`，`recent` 的渲染分支（`:199-210`）
  只消费 `summary.recent`，因此即使别处记录了失败也无处进入。
- `TaskRow.status`（`collectActiveTasks.ts:23`）类型为 `AsyncTaskStatus`（`src/stores/slices/asyncTaskSlice.ts:25`），
  只有 `pending | processing | completed | failed`——**没有 `cancelled`**。当前 UI 对取消只能复用
  `failed` 行 + 取消文案，或扩展状态枚举（`TaskCenterButton.tsx:50-57` 的 `statusText` 与 `:101-103` 的错误渲染都依赖它）。

**结论**：不是渲染漏了，而是数据契约里没有「最近一次导出的结果（状态 + 原因 + 时间）」这个概念，
会话存储又失败即删；因此任务中心不可能有失败记录。

---

### 3.2 问题 2：`pollUntilComposed` 把告警放在局部变量，reject 时 `await` 直接抛出，返回值永不产生

**(a) 告警收集在局部 `outcome` 对象里，只有 resolve 才返回**

`src/components/video/hooks/useVideoExport.ts:179-196`：

```ts
async function pollUntilComposed(api, compositionId, run): Promise<PollOutcome> {
  const outcome: PollOutcome = { warnings: [], degradations: [] };
  await api.pollCompositionStatus(compositionId, (status) => {
    ...
    (status.warnings ?? []).forEach((warning) => {
      if (warning && !outcome.warnings.includes(warning)) outcome.warnings.push(warning);
    });
    outcome.degradations = mergeDegradations(outcome.degradations, status.degradations);
  }, { signal: run.controller.signal });
  return outcome;          // ← 只有 resolve 才会走到
}
```

**(b) 调用点把 `await` 的返回值直接交给 `reportNotices`，抛异常则跳过**

`useVideoExport.ts:264-266`：

```ts
if (response.status !== 'completed') {
  run.reportNotices(await pollUntilComposed(api, compositionId, run));
  run.update({ progress: DOWNLOAD_PROGRESS });
}
```

`pollCompositionStatus` 在**先回调、后 reject**：`src/lib/api/videoComposition.ts:604-608`：

```ts
onProgress?.(status);

const failure = pollingFailure(status, stallWatch);
if (failure) {
  finish(() => reject(failure));
} else if (status.status === 'completed') {
```

也就是说：最后那条 `status` 已经通过了 `onProgress`，`status.warnings` / `status.degradations`
已经写进 `outcome`；下一行 `reject(failure)` 让 `await pollUntilComposed(...)` 以异常结束，
`run.reportNotices(...)` 根本不会执行，`outcome` 随函数栈帧销毁。异常落到
`useVideoExport.ts:276-278` 的 `reportExportFailure`，那里只处理错误文案，不接触 `outcome`。

**(c) 三种终态都命中同一路径**

- 终态失败：`pollingFailure` 返回 `toCompositionFailedError(status)`（`videoComposition.ts:460-461`、`:372-381`），
  经 `:606-608` reject。
- 停滞超时：`pollingFailure` 返回 `createPollingTimeoutError()`（`:468`，`code: 'COMPOSITION_STALLED'`），同样 reject。
- 取消：`onAbort` → `finish(() => reject(createPollingAbortError()))`（`:596`），同样 reject。
- 状态请求连续 3 次失败：`statusFailures.absorb` 返回 false 后 `finish(() => reject(error))`（`:614-619`），同样 reject。

**(d) 实测证据**：复现用例 2 中 `onProgress` 先送入 `warnings: ['clip A: 3D motion rendered as 2D']` 与一条
`image_overlay` degradation，再抛出 `CompositionFailedError`，结果 `showWarning` 调用记录为 `[]`，
仅有 `showError: [["render failed",15000]]`（见 §二 REPRO-P2）。成功路径的同类告警是有单测的
（`useVideoExport.cameraMotion.test.ts:231`、`useVideoExport.degradations.test.ts:89-114`），
所以缺陷只存在于「告警之后没走到 completed」的分支。

---

### 3.3 问题 3：同步拒绝抛的是普通 `Error`，`describeExportFailure` 只认 `CompositionFailedError.name`

**(a) 抛出点**

`useVideoExport.ts:251-254`：

```ts
const response = await api.composeVideo(request);
if (!response.success || !response.composition_id) {
  throw new Error(response.message || 'Composition did not start');
}
```

`response.message` 原样挂在普通 `Error.message` 上，错误类型为 `Error`（`name === 'Error'`）。

**(b) 展示点只认三种东西：`TimeoutError`+`COMPOSITION_STALLED`、`CompositionFailedError`、否则泛化文案**

`src/components/video/hooks/exportFailureMessage.ts:37-40, 64-81`：

```ts
function compositionFailureDetails(error: unknown): CompositionErrorDetails | null {
  if (!(error instanceof Error) || error.name !== COMPOSITION_FAILED_ERROR_NAME) return null;
  return (error as Error & { details?: CompositionErrorDetails }).details ?? {};
}
...
export function describeExportFailure(error, t, locale): string | null {
  if (isExportTimeout(error)) return t.videoExport.exportTimeout;
  const details = compositionFailureDetails(error);
  if (!details) return t.videoExport.exportFailed;        // ← 普通 Error 落在这里
  const stage = details.composition_stage ?? '';
  if (stage === CANCELLED_STAGE) return null;
  ...
  return t.videoExport.failedStageCompose;
}
```

`reportExportFailure`（`useVideoExport.ts:237-241`）把 `error` 写日志后调用 `describeExportFailure`，
拿到 `t.videoExport.exportFailed`（en：`Video export failed`，zh-CN：`视频导出失败`，`src/lib/i18n.ts:6517`、
`:11183`），于是用户看不到原始 `response.message`。

**(c) 后端的 `success=false + message` 与 HTTP 4xx 都会落入这一分支**

`src/lib/api/videoComposition.ts:490-496` 的 `composeVideo` 直接 `http.post('/api/video-compose', …)`，
`http-client`（`src/lib/api/http-client.ts:407-419`、`:421-436`）对 4xx/5xx 抛 `ApiError`，其 `message` 来自
`parsed.message ?? parsed.detail ?? parsed.error`（`:224-227`、`:413`）；2xx 但 `success=false` 则原样返回。

后端会以 `success=false` + `message` 回答的路径至少包括：

- `video_composition_service.py:990-992`：`required_cover` 未通过校验 →
  `success=False, status='failed', message='封面尚未通过导出校验', error_code='COVER_EXPORT_FAILED'`；
- `video_composition_service.py:1003-1010`：`_guard_request_urls` 抛 `URLGuardError` →
  `success=False, message=f"Composition request rejected: {guard_exc}", composition_id=""`；
-  router 的 422 错误信封：`video_router.py:225-226`（`except CoverCompositionError: return _composition_error(422, exc.code, exc.summary)`）
  → `_composition_error`（`video_router.py:329-331`）`ErrorResponse(success=False, message=message, error_code=error_code)`
  → 在 `http-client` 变成 `ApiError(422, code, message)`；对导出 hook 而言同样是「非 CompositionFailedError」；
-  router 的 400 `HTTPException`（`video_router.py:186-198`：无 item / `total_duration<=0`）→ `ApiError(400, ..., detail)`。

这些 message 在浏览器里都被压缩成 `exportFailed`。注意既有规则 EX3-08
（`docs/plans/ai-and-manual-editing-reliability-r3/spec.md:727-753`）明确规定「后端英文只进日志」，
且 `useVideoExport.failure.test.ts:123-131` 有单测 `a plain error never leaks its English message`
断言普通 `Error('Invalid composition request: …')` 显示为 `'failed'`。本轮需求
「后端 /api/video/compose 返回的 message 对用户可见」与该规则存在有意冲突——修复必须限定在
**合成请求被拒绝**这一条来源，而不是把任意普通错误都放出来，否则会打穿那条既有测试/规则。
（覆盖情况：`useVideoExport.ts:252-254` 的 `!response.success` 分支目前没有任何单测；全仓 grep 只有
`useVideoExport.ts:253` 一处构造 `'Composition did not start'`。）

---

## 四、影响面（Impact surface）

| 问题 | 影响功能 / 用户 | 频率与后果 |
|---|---|---|
| 1 任务中心无失败记录 | 所有点击「导出视频」的用户；顶栏「任务」弹层（`TaskCenterButton`） | 每次导出失败 / 取消 / 下载失败后，toast 消失（10–15 s）即彻底无迹可查；用户无法回看原因，也无法区分「导出被拒」与「导出中途失败」，只能重复点击导出。属于单用户桌面应用的核心输出路径（成片导出）。 |
| 2 轮询失败丢失告警 | 使用了 3D 运镜（可能被后端降级为 2D）、远程图片叠加、音频/原声混入等会产生 `warnings` / `degradations` 的工程 | 仅当合成最终失败/停滞/取消时触发；此时用户既看不到「哪些片段被降级」，也看不到失败前已上报的非致命问题，排障时少了一整条证据链。 |
| 3 后端原因被泛化 | 触发同步拒绝的输入：媒体 URL 校验失败（`URLGuardError` / 禁用 scheme / SSRF）、封面导出校验失败（`COVER_EXPORT_FAILED`，422）、缺字段（400）、`total_duration<=0`、本地体校验错误（`validateCompositionRequest` 在 `videoComposition.ts:330-358`） | 用户只看到「视频导出失败 / 合成视频时出错」，无法据此修正输入（例如换掉不合法 URL、重新生成封面、调整时长），只能求助日志。 |

受影响代码面（修复预计触及）：`src/components/video/hooks/useVideoExport.ts`、
`src/components/video/hooks/exportFailureMessage.ts`、`src/components/video/hooks/exportSessionStore.ts`
（或新增结果存储）、`src/components/video/workbench/collectActiveTasks.ts`、
`src/components/video/workbench/TaskCenterButton.tsx`、`src/components/video/workbench/EditorTopBar.tsx`、
`src/components/video/workbench/useEditorExportWiring.ts`（若需透传 exportState 新字段）。
不涉及后端改动、不涉及数据库。

---

## 五、候选修复方案（对比表）

### 问题 1：让失败的导出进入任务中心「最近」

| 方案 | 做法 | 侵入性 | 风险 | 工作量 |
|---|---|---|---|---|
| **1-A（推荐）** 在导入会话 store 或独立模块级 store 保存「最近一次导出结果」 | 在 `exportSessionStore` 增加 `lastOutcomes: Map<sessionKey, { status: 'failed'\|'cancelled'; error: string; finishedAt: number }>`（或新文件 `exportOutcomeStore.ts`，模块级、不持久化）；`reportExportFailure` / `reportCancelled` 把 `describeExportFailure` 结果（失败用 message，取消用 `t.videoExport.exportCancelled`）写入；`useVideoExport` 通过 `useSyncExternalStore` 暴露 `lastExportOutcome`；`ExportTaskState` 增加可选 `lastOutcome?: { status: 'failed'\|'cancelled'; error: string; finishedAt: number }`；`collectActiveTasks` 在 `!isExporting` 且存在 `lastOutcome` 时向 `recent` 头插一行 `{ id: 'export', kind: 'export', status: 'failed', progress: null, error: sanitizeTaskError(error), segmentOrdinal: null }`（取消用同一 `failed` 状态 + 取消文案，或扩展 `TaskRow.status` 加 `'cancelled'` 并在 `TaskCenterButton.statusText` 增加分支，二选一）；`TaskCenterButton` / `EditorTopBar` / `useEditorExportWiring` 透传该字段（可选字段，不传时行为不变，既有测试无需改）。 | 中：约 5–6 个文件、新增 1 个 store 或扩 1 个小 store | 低。不持久化、无后端改动；`lastOutcome` 只保留一次，超时过期可复用 30 分钟约定或直到下一次导出开始；`ExportTaskState.lastOutcome` 设为可选保证所有现有调用方与测试不受影响。 | 0.5–1 天 |
| 1-B 把导出登记进 `asyncTaskSlice`（复用 Agent 任务基础设施） | 导出开始时 `addTask({ type: 'export', … })`，失败 `updateTask(status:'failed', error)` | 高：需扩展 `AsyncTaskType` 联合类型、`TaskCenterButton` 的 `types` 文案表（en/zh i18n）、清理过期逻辑，且违反现有「只有 Agent 注册 asyncTaskSlice」的约定（`collectActiveTasks.ts:2-5` 注释），还会与 `agentRow` 的 id 语义（`agent:…`）混杂 | 中：`AsyncTaskType` 被多处 switch/映射消费，漏改一处会渲染成 undefined；成功/下载阶段还要负责 completed 与过期 | 1–1.5 天 |
| 1-C 仅内存变量挂在 hook 内 | hook 里 `useState(lastError)` 并把它传给 `TaskCenterButton` | 低，但会话存储明确设计为「编辑器卸载后仍可恢复」（`exportSessionStore.ts:1-15`），hook 卸载/切项目即丢；与现有跨挂载恢复设计冲突 | 中：切换任务后回来失败记录消失 | 0.5 天 |

### 问题 2：轮询失败时仍上报已采集告警

| 方案 | 做法 | 侵入性 | 风险 | 工作量 |
|---|---|---|---|---|
| **2-A（推荐）** 收集器外置 + `try/finally` 上报一次 | 把 `outcome` 的创建移到 `runComposition`（或让 `pollUntilComposed` 接收外部 `outcome` 参数），`pollUntilComposed` 不再负责返回：`const notices: PollOutcome = { warnings: [], degradations: [] }; try { await pollUntilComposed(api, compositionId, run, notices); } finally { run.reportNotices(notices); }`。这样 resolve / 终态失败 / 停滞超时 / 取消 / 状态请求耗尽 五条路径都在 `finally` 上报一次，成功路径不重复、失败路径不丢。同时需处理文案：`compositionWarningsTitle` / `degradedTitle` 目前写死「导出已完成，但…」（`i18n.ts:6508,6522,11174,11188`），在失败场景下措辞不成立——建议 `reportCompositionNotices` 增加 `succeeded: boolean` 参数，失败时用中性标题（新增 2 个 i18n key，或失败时只写日志/showWarning 用中性前缀），并保留「已上报过就不重复」的去重（`outcome.warnings.includes` / `mergeDegradations`）。 | 低：只改 `useVideoExport.ts` 1 个文件 + i18n 2 个 key + 单测 | 低。`finally` 内 `reportNotices` 不抛（内部只有 logger + showWarning，无 async）；`run.reportNotices` 走 `reportCompositionNotices` 已 `useCallback` 稳定。取消路径也会弹降级告警，需确认产品接受（取消前确实已发生的降级应当可见）或对 `AbortError` 取消路径只写日志。 | 0.5 天 |
| 2-B 在每次 `onProgress` 回调里即时上报 | `pollCompositionStatus` 的 `onProgress` 内直接 `run.reportNotices(...)`，靠去重避免重复弹 | 低 | 中：导出 10 分钟期间每 2 秒轮询一次，降级一出现就弹 12–15 s 的 toast，会覆盖进度弹窗/其它提示，体验噪声大；且 `mergeDegradations` 去重生效但 `warnings` 描述的是「导出完成后」文案。 | 0.5 天 |
| 2-C 在 catch 里把告警挂到 error 上再上报 | `pollUntilComposed` 抛错前把 `outcome` 赋给 `error.notices`，`reportExportFailure` 里检查并上报 | 中：修改错误对象、跨函数契约隐式 | 中：错误来自 poller 本身（`CompositionFailedError` 等可能是冻结/外部构造），且 `AbortError` DOMException、ApiError 等都要挂载；测试 mock 的 rejected error 未必是 Error 实例 | 0.5–1 天 |

### 问题 3：后端 `/api/video/compose` 的 message 对用户可见

| 方案 | 做法 | 侵入性 | 风险 | 工作量 |
|---|---|---|---|---|
| **3-A（推荐）** 新增专用错误类型 `CompositionStartRejectedError`（或 `CompositionRequestRejectedError`），由 `describeExportFailure` 识别并返回其 message | 在 `videoComposition.ts`（或 hook 内本地构造）定义 `class CompositionRequestRejectedError extends Error`（`name = 'CompositionStartRejectedError'`，`code?: string`）；`useVideoExport.ts:252-254` 改为 `throw new CompositionStartRejectedError(response.message || 'Composition did not start', response.error_code)`；`describeExportFailure` 参照既有「按 `name` 识别」惯例（`exportFailureMessage.ts:8-9` 注释：不 import API 模块以便测试 mock），对 `error.name === 'CompositionStartRejectedError'` 返回清洗后的 message：取首行、`trim`、长度上限（如 240，复用 `sanitizeError` 的敏感模式与上限思路，`src/lib/sanitizeError.ts:1-22`），空则回退 `t.videoExport.exportFailed`。对 HTTP 422/400 的 `ApiError`（`name === 'ApiError'`，`message` 即后端 `message`/`detail`，`http-client.ts:222-236,407-419`）也按同一「请求被拒绝」通道放行 message（或设为可选，先只做 200+success=false 路径）。**不改变**「其它普通 Error 仍返回 `exportFailed`」——保留 EX3-08 的防泄漏边界与 `useVideoExport.failure.test.ts:123-131` 的既有测试。同时把该失败文本写入问题 1 的 `lastOutcome.error`，toast 与任务中心用同一份文案。 | 低：2 个文件 + 单测 | 低–中：① 需求本身要展示后端 message（多为中文如「封面尚未通过导出校验」或英文如 `Composition request rejected: …`），混合语言可接受但需声明；② 需继续屏蔽堆栈/敏感串：只取首行并做长度/敏感词清洗；③ 需同步检查 `useVideoExport.trackFilters.test.ts:330-337` 等「普通错误= failed」的测试不被误改。 | 0.5 天 |
| 3-B 把拒绝包装成 `CompositionFailedError`（`details.composition_stage = 'request'`） | 复用现有类，`describeExportFailure` 对 `stage === 'request'` 返回 `details.error_summary` | 低 | 中：与既有语义冲突——`CompositionFailedError` 的 `message` 设计上「只进日志」（`videoComposition.ts:303-307` 注释），`describeExportFailure` 对未知 stage 一律返回 `failedStageCompose`（「合成视频时出错」），需为 `request` 特判；且会让「同步拒绝」被当成「已启动的合成失败」，事件语义错误（`rememberLastCompositionId` 等路径虽不受影响，但日志/排查会混淆）。 | 0.5 天 |
| 3-C 按 `error_code` 映射到本地化文案（`COVER_EXPORT_FAILED` 已有文案、URL 校验等新增 key） | `describeExportFailure` 增加 `error.error_code` 分支返回 `t.videoExport.*` | 中：每个后端错误码都要 en/zh 文案，且要遵循 i18n dead-key 扫描规则（CLAUDE.md 要求 key 必须有渲染/ledger） | 中：错误码集合分散在后端多处（`video_router.py`、`video_composition_service.py`、`cover_contract.py`、`_guard_request_urls` 无 code），覆盖不全时仍会回落到泛化文案；不满足「message 对用户可见」的字面验收。 | 1 天 |

---

## 六、推荐方案（Recommended fix）

**三处一并按 2-A + 3-A + 1-A 修复**（均在前端，无后端/DB 改动）：

1. **问题 2 → 方案 2-A**：`useVideoExport.ts`
   - `pollUntilComposed(api, compositionId, run, outcome)` 接收外部 `PollOutcome` 不再返回；
   - `runComposition` 用 `const notices: PollOutcome = { warnings: [], degradations: [] }; try { await pollUntilComposed(...); } finally { run.reportNotices(notices); }`（取消/失败/超时/耗尽一律经 `finally` 上报一次；成功路径不重复）；
   - 文案：给 `reportCompositionNotices` 增加成功/失败语境（失败时用中性标题而非「导出已完成，但…」，en/zh 同步新增 key），或对取消路径只记录日志 + 中性提示（推荐前者，保持与 `updateExportSession` 一样的判定点）。
   - 理由：最小改动（单文件 + 2 个 i18n key），覆盖全部 5 条 reject 路径；不改变 poller 契约；不引入新的错误耦合。

2. **问题 3 → 方案 3-A**：`videoComposition.ts` 新增 `CompositionRequestRejectedError`（或放在 hook 侧），`useVideoExport.ts:252-254` 抛该类型并携带 `response.message`（含 `error_code`），`exportFailureMessage.ts` 按 `name` 识别并返回清洗后的后端 message；普通 `Error` 仍走 `exportFailed`，保持 EX3-08 与既有测试 `a plain error never leaks its English message` 不变。
   - 理由：需求明确要求「后端返回的 message 对用户可见」，而 `describeExportFailure` 的现有契约刻意按 `name` 区分来源；用新类型是最小且边界清晰的扩展，同时天然把该文案传入问题 1 的任务中心记录。若后续想覆盖 HTTP 422/400 的 `ApiError`，可在同一分支加一个 `error.name === 'ApiError'` 判断（属于同一「请求被拒绝」语义），列为可选增强。

3. **问题 1 → 方案 1-A**：新增模块级结果存储（建议直接扩展 `exportSessionStore.ts`，不新建文件，保持「导出会话唯一所有者」），记录 `{ status: 'failed' | 'cancelled', error, finishedAt }`（按 `sessionKey`，只保留最近一次）；`useVideoExport` 用 `useSyncExternalStore` 暴露 `lastExportOutcome`；`ExportTaskState` 增加可选 `lastOutcome`，`collectActiveTasks` 在非导出中且有结果时把 `{ id: 'export', kind: 'export', status: 'failed', progress: null, error: sanitizeTaskError(error), segmentOrdinal: null }` 放入 `recent`（取消用同一 `failed` 行 + `t.videoExport.exportCancelled` 文案；若希望状态显示「已取消」，扩展 `TaskRow.status` 为 `AsyncTaskStatus | 'cancelled'` 并在 `TaskCenterButton.statusText` 增加对应 `copy.statusCancelled` 文案，需同步 en/zh i18n）；`TaskCenterButton` / `EditorTopBar` / `useEditorExportWiring` 只透传这个可选字段。
   - 理由：任务中心本来就是「只读聚合 + 纯函数」设计（`collectActiveTasks.ts:1-8`），把「最近一次导出结果」作为新的只读来源接入，不向 `asyncTaskSlice` 写脏数据（1-B 的侵入面明显更大且违背既有注释约定）；`lastOutcome` 为可选字段，所有现有 `collectActiveTasks` / `TaskCenterButton` / `EditorTopBar` 测试零改动即可继续通过；结果存模块级，可跨编辑器卸载/切换项目保留（贴合 EXO-14 设计意图）。

**三者关系**：问题 3 产出的清洗后 message 与问题 2 产出的告警文本，都应在失败瞬间汇总进问题 1 的 `lastOutcome`（`error` 用最终失败文案；告警仍走 `showWarning`，不写进任务中心 error 行，或可附带写入 `TaskRow` 新字段但非必需），因此建议实现顺序：**先 3、再 2、最后 1**，让任务中心记录自然拿到上一步的最终文案。

**明确不做**：不修改后端 `/api/video/compose` 的返回格式（无需后端改动，问题 3 只在前端展示层）；不把任意普通 `Error` 的 message 暴露给用户（保留 EX3-08 防泄漏边界）；不做取消能力新增（任务中心仍只读展示，取消入口仍在进度弹窗）。

---

## 七、关键证据索引（Evidence index）

| 主题 | 位置 | 说明 |
|---|---|---|
| 任务中心导出行硬编码 | `src/components/video/workbench/collectActiveTasks.ts:141-147` | `status: 'processing'`、`error: null` |
| 任务中心 recent 来源 | `collectActiveTasks.ts:152-158` | 仅 failed 配音 + Agent 非活跃项，无导出 |
| `ExportTaskState` 契约 | `collectActiveTasks.ts:34-37` | 只有 `isExporting / progress` |
| 会话失败即删 | `src/components/video/hooks/exportSessionStore.ts:19-27, 70-74` | `status` 仅 running/finished，`endExportSession` 删除 |
| 失败只弹 toast | `src/components/video/hooks/useVideoExport.ts:234-243` | `showError(message, 15000)` |
| 失败即 endExportSession | `useVideoExport.ts:421-423` | `outcome !== 'downloaded'` 分支 |
| 顶栏透传两个字段 | `src/components/video/workbench/EditorTopBar.tsx:180-182`；`TaskCenterButton.tsx:146-151, 199-210` | `exportTask={{ isExporting, progress }}` |
| 告警局部 outcome | `useVideoExport.ts:179-196` | `PollOutcome` 局部对象，仅 `return` |
| `await` 后调用 reportNotices | `useVideoExport.ts:264-266` | reject 时永不执行 |
| 先 onProgress 后 reject | `src/lib/api/videoComposition.ts:604-610` | `onProgress?.(status)` → `finish(() => reject(failure))` |
| 三种 reject 来源 | `videoComposition.ts:460-461, 468, 596, 614-619` | `CompositionFailedError` / 停滞超时 / AbortError / 状态请求耗尽 |
| 普通 Error 抛出点 | `useVideoExport.ts:252-254` | `throw new Error(response.message \|\| 'Composition did not start')` |
| 泛化分支 | `src/components/video/hooks/exportFailureMessage.ts:37-40, 69-71` | 非 `CompositionFailedError` → `exportFailed` |
| 后端 `success=false+message` 来源 | `backend-services/basic-service/app/services/video_composition_service.py:990-992, 1003-1010`；`backend-services/basic-service/app/routers/video_router.py:225-226, 329-331, 186-198` | `COVER_EXPORT_FAILED`、URL 校验、422/400 信封 |
| http-client 4xx/5xx 抛 ApiError | `src/lib/api/http-client.ts:222-236, 407-419, 421-436` | `ApiError.message` = 后端 message/detail |
| 既有 EX3-08 约定与防泄漏测试 | `docs/plans/ai-and-manual-editing-reliability-r3/spec.md:727-753`；`src/components/video/hooks/__tests__/useVideoExport.failure.test.ts:123-131` | 普通 Error 不得泄漏英文 |
| 复现输出 | 本报告 §二（2026-12-15 实测） | REPRO-P1 `recent: []`；REPRO-P2 `showWarningCalls: []`；REPRO-P3 `showError: [["failed",15000]]` |
| 基线既有测试 | 5 个相关测试文件 24 用例通过 | 证明缺陷在现有覆盖盲区，非新回归 |

---

## 评审结论（Review Verdict）

- **评审人**：资深评审（Subtask #1）
- **日期**：2026-12-15
- **复核基线**：`3ed7dbc9`（工作区对 `src/` 无未提交改动）
- **说明**：本节是最终结论。凡与 §六（上一节点推荐方案）不一致之处，**以本节为准**——尤其是：问题 3 必须同时覆盖 4xx `ApiError`（原报告列为「可选增强」是错的）、新错误类型不能放在 `videoComposition.ts`、问题 1 还需覆盖原报告漏掉的 6 条终端失败/取消/下载失败路径。

### 1. 根因证据审计

#### 1.1 问题 2（轮询失败丢 warnings/degradations）——成立，证据链完整，补充 2 条拒因路径

- 成立。`useVideoExport.ts:179-196` 的 `outcome` 确是局部变量，只有 `pollCompositionStatus` resolve 才 `return outcome`；`useVideoExport.ts:264-266` 是 `run.reportNotices(await pollUntilComposed(...))`；`videoComposition.ts:604-608` 确为「先 `onProgress?.(status)`、再 `finish(() => reject(failure))`」。reject 后 `await` 直接抛出，`run.reportNotices` 永不执行，异常落入 `useVideoExport.ts:276-278` 的 `reportExportFailure`，那里不接触 `outcome`。
- **补充原报告未列的两条 reject 路径（同样丢弃已采集告警）**：
  - 用户取消：`videoComposition.ts:596` `onAbort = () => finish(() => reject(createPollingAbortError()))`，**不经过 `onProgress`**；之前已成功 poll 并写入 `outcome` 的 warnings/degradations 依然随栈帧销毁。需求与验收明确把「取消」列为必须保留告警的终态，因此取消路径同样需要 `finally` 上报。
  - 状态请求连续失败耗尽：`videoComposition.ts:614-619` `finish(() => reject(error))`，同样不经过 `onProgress`，已收集的 `outcome` 同样丢失。
- 无相反解释：成功路径的告警有既有单测覆盖（`useVideoExport.cameraMotion.test.ts:231-247`、`useVideoExport.degradations.test.ts:89-114`），说明缺陷只出现在「告警之后没走到 `completed`」的所有分支，与报告结论一致。

#### 1.2 问题 1（失败的导出不进任务中心）——成立，但原报告漏了 6 条「只弹 toast」的终端失败路径

原报告 §3.1(b) 只把 `reportExportFailure`（`useVideoExport.ts:234-243`）与 `reportCancelled`（`:228-232`）当作失败/取消的全部可见输出。复核 `handleExport` 后发现，以下路径同样 `showError` 后 `endExportSession` 直接 return，**任务中心同样不会留下任何记录**，只针对 `reportExportFailure` 做记录不足以满足「一次失败的导出（或取消）在任务中心最近区域有可回看记录」：

| 位置（`useVideoExport.ts`） | 场景 | 当前唯一提示 |
|---|---|---|
| `:335-340` | `coverCheck.status === 'error'`（封面校验失败） | `showError(t.coverStudio.errors[code] || exportInvalid)` |
| `:341-347` | `coverCheck.status === 'hidden'` 且无 `preflight.onCoverCheck` | `showError(t.coverStudio.exportHidden)` |
| `:348-375`（`:370`） | 封面 revision 校验失败 / `videoCoverV2.getRevision` 抛错 | `showError(t.coverStudio.exportInvalid)` |
| `:378-382` | `plan.status !== 'ready'`（缺素材 / 无可视内容） | `showError(refusalMessage(plan, t, locale), 8000)` |
| `:198-213` + `:274-275` + `:421-423` | 合成完成但**下载失败**（`outcome === 'download-failed'`） | `showError(t.videoExport.exportCompletedButDownloadFailed, 10000)` |
| `:353-356`、`:365-368` | 封面预检/版本校验期间用户取消 | `reportCancelled`（`showInfo(exportCancelled)`） |

- 原报告对「数据契约没有导出结果字段、会话失败即删、recent 无导出来源」的论证成立（`collectActiveTasks.ts:34-37, 141-147, 152-158`，`exportSessionStore.ts:19-27, 70-74`，`EditorTopBar.tsx:180-182`，`TaskCenterButton.tsx:146-151, 199-210`）。
- 另一个报告未提的实现阻碍：`reportExportFailure / reportCancelled` 是模块级自由函数，参数 `ExportRun` / `ExportReporter`（`useVideoExport.ts:95-117`）**没有 `sessionKey`**，当前拿不到要写入哪个会话键；且 `:354`、`:366` 是手写的 `{ logger, showError, showInfo, t, locale }` 对象，不走 `run.report`。要落盘结果必须把 `recordOutcome` 挂进 `ExportReporter`（或 `ExportRun`），并让这些手写调用点共用同一个 reporter。

#### 1.3 问题 3（同步拒绝原因被泛化）——成立，但有 3 处证据/方案错误必须更正

- 成立：`useVideoExport.ts:252-254` 抛普通 `Error`，`exportFailureMessage.ts:37-40, 69-71` 对非 `CompositionFailedError.name` 一律返回 `t.videoExport.exportFailed`（zh-CN `i18n.ts:11183`「视频导出失败」、en `:6517`），原始 `response.message` 只进 `useVideoExport.ts:237` 的日志。
- **更正 1：`COVER_EXPORT_FAILED` 实际不走 `success=false` 的 2xx 分支，必须处理 4xx `ApiError`。**
  实际链路：`cover_contract.py:107-129` 的 `prepare_required_cover` 抛 `CoverCompositionError`（`cover_contract.py:19-24`）→ `video_router.py:202-226`（特别是 `:225-226`）`except CoverCompositionError: return _composition_error(422, exc.code, exc.summary)` → `video_router.py:329-331` `ErrorResponse(success=False, message=message, error_code=error_code)`（状态码 422）→ `backend-proxy.ts:360-378` 原状态原 JSON 透传（`src/app/api/video-compose/route.ts:7` 是纯透传）→ `http-client.ts:407-419` 解析出 `parsed.message`（`:222-236`）并**抛 `ApiError(422, 'COVER_EXPORT_FAILED', message)`** → `useVideoExport.ts:251` 的 `await api.composeVideo(request)` 直接 reject，根本到不了 `:252-254` 的 `response.success` 判断。同理 `video_router.py:186-198` 的 400 `HTTPException` 经 `main.py:447-471/474-499` 的 `ErrorResponse` 与 `http_client` 也抛 `ApiError`。**只改 `success=false` 分支无法满足需求里点名的 `COVER_EXPORT_FAILED` 示例。**URLGuard 的 `success=false`（`video_composition_service.py:1000-1010`）才是真正走 2xx 的路径。
- **更正 2：`VideoCompositionResponse` 的 TS 接口没有 `error_code`。** `videoComposition.ts:238-254` 只有 `success/message/composition_id/status/progress/output_file_path/output_file_size/processing_time/error_details/warnings`；后端模型 `video_models.py:595-601` 才有 `error_code`。原报告建议 `new ...(response.message, response.error_code)` 直接编译不过——要么在接口补 `error_code?: string`，要么新错误类型不携带它。
- **更正 3：新错误类型不能定义在 `videoComposition.ts`。** `src/components/video/hooks/__tests__/` 下共 11 个文件整模块 mock 了 `@/lib/api/videoComposition`，工厂只返回 `{ videoCompositionAPI: ... }`（如 `useVideoExport.failure.test.ts:19`、`useVideoExport.cancel.test.ts:18`、`useVideoExport.download.test.ts:15`、`useVideoExport.session.test.ts:18`、`useVideoExport.cameraMotion.test.ts:29-36` 等）。目前 `useVideoExport.ts:6-10` 对它是 `import type`（运行时擦除）、`:122-124` 是动态 import；一旦改为静态值 import 新类，在上述测试里该类是 `undefined`，`new XxxError(...)` 直接 `TypeError`。**新错误类必须放在不被 mock 的模块里**，推荐 `exportFailureMessage.ts`（全仓无任何 `vi.mock` 它，且它本来就负责按 `name` 识别错误，已有 `COMPOSITION_FAILED_ERROR_NAME` 惯例，`:8-9` 注释）。
- 边界反例（必须保持）：本地 `validateCompositionRequest`（`videoComposition.ts:330-358`）抛的普通 `Error` 必须继续泛化，由既有测试 `useVideoExport.failure.test.ts:123-131`（`a plain error never leaks its English message`）与 `useVideoExport.trackFilters.test.ts:330-337` 钉住；5xx/网络/超时（`http-client.ts:421-436`、`TimeoutError`）不得放行后端英文，`failure.test.ts:102-107` 钉住单次请求超时显示 `exportFailed`。EX3-08（`docs/plans/ai-and-manual-editing-reliability-r3/spec.md:727-753`）只被「合成请求被拒绝」这一个来源有意识地放宽。

#### 1.4 其余证据核对

- `collectActiveTasks.ts:141-147` 硬编码 `status:'processing'`、`error:null`，`:152-158` recent 无导出来源：与报告一致（已逐行复核）。
- `exportSessionStore.ts:19-27` `ExportSession.status` 仅 `'running' | 'finished'`，`:70-74` `endExportSession` 直接 delete：与报告一致。
- `videoComposition.ts:460-461, 468, 596, 614-619` 四种 reject 来源：与报告一致（另见 §1.1 补充）。
- `http-client.ts:222-236, 407-419` 的 `ApiError.message` 来源：与报告一致。
- 原报告 §3.3(c) 引用的 `video_router.py:186-198`、`:225-226`、`:329-331` 与 `video_composition_service.py:990-992`、`:1003-1010` 行号均核实无误。
- `useVideoExport.failure.test.ts:123-131`、`collectActiveTasks.test.ts`、`TaskCenterButton.test.tsx` 等既有用例断言仍按原报告所述成立。

### 2. 候选方案审计

- **2-A（外置收集器 + try/finally）**：方向正确、改动最小，保留。但需修正 4 点：
  1. `try/finally` 只包 `pollUntilComposed(...)` 这一句，不要包整个 `runComposition`（否则在 `composeVideo` 拒绝/预检提前返回时也会对空 `notices` 调一次 `reportNotices`）。
  2. 取消路径不能「只写日志」（原报告留的开放项）：需求与验收明确写了「在最终失败/超时/取消时仍被 reportNotices 上报」，因此 `AbortError` 取消也必须过 `finally` 上报已收集的告警。
  3. **标题语境必须处理**：`i18n.ts:6508/6522/11174/11188` 的 `degradedTitle` / `compositionWarningsTitle` 写死「导出已完成，但…」。在任何失败/超时/取消场景下用这两句都是错误文案，属于修完反而引入的用户可见错误，必须完成。不能只在失败时省略标题（`formatDegradationMessage` 默认拼标题），需要 `succeeded` 参数 + 中性失败标题。
  4. `finally` 在 `catch`/`reportExportFailure` 之前执行，所以告警 toast 会先于错误/取消 toast 出现，顺序可接受；`reportNotices` 内部只有 `logger` + `showWarning`，不抛异常，不会覆盖错误。
- **2-B（每次 onProgress 即时上报）**：否决。导出 10 分钟每 2 秒轮询，降级一出现就弹 12–15s toast，且去重后仍会在失败中途就弹「导出已完成」，噪声与错误文案都不可接受。
- **2-C（把告警挂到 error 上）**：否决。`AbortError`（DOMException）、`ApiError`、测试 mock 的任意 reject 值都要挂，且 poller 的 `CompositionFailedError` 等契约被污染，比 2-A 侵入大。
- **3-A（专用错误类型）**：方向正确但覆盖不足，修正后采用：
  - 必须同时包装**两个入口**：`composeVideo` resolve 但 `!success || !composition_id`（2xx `success=false`），以及 `composeVideo` reject 的 4xx `ApiError`（400/422）。只做前者不满足需求点名的 `COVER_EXPORT_FAILED`（见 §1.3 更正 1）。
  - 错误类放 `exportFailureMessage.ts`（见 §1.3 更正 3），`useVideoExport.ts` 从那里 import，不碰 `videoComposition.ts` 的运行时导出。
  - `describeExportFailure` 对该类返回清洗后的 `message`：取首行、`trim`、长度 ≤240，复用 `sanitizeErrorMessage`（`src/lib/sanitizeError.ts:1-22`）的敏感模式；空/敏感则回退 `t.videoExport.exportFailed`。**不得**把 throw 里的默认 `'Composition did not start'` 当用户文案（应只作日志或改由 describe 层回退）。
  - 该类不依赖 `response.error_code`（TS 接口没有此字段）；如需 error_code 只放日志，不在本轮扩展类型。
  - **明确不放开**：普通 `Error`、`TimeoutError`、5xx/网络 `ApiError`、`RateLimitError`（其 toast 另有全局链路）。保持 `failure.test.ts:123-131` 与 `trackFilters.test.ts:330-337` 不变。
- **3-B（包装成 `CompositionFailedError` + stage='request'）**：否决。语义错（同步拒绝不是已启动的合成失败）、`message` 设计上只进日志、`describeExportFailure` 对未知 stage 还会变「合成视频时出错」，要特判不如新类型干净。
- **3-C（按 `error_code` 映射本地化文案）**：否决。后端错误码分散且 `URLGuardError`/400 无 code，覆盖不全；且不满足「后端返回的 message 对用户可见」的字面验收。
- **1-A（模块级「最近一次导出结果」存储）**：方向正确，保留并补全：
  - 新增独立 `outcomes: Map<sessionKey, ExportOutcomeRecord>`，与 `sessions` 分表（`endExportSession` 删 session 不能删结果）；复用现有 `listeners`/`notifyListeners`。
  - **清空时机**：`beginExportSession` 成功开启新会话时清除该键旧结果（返回 `false` 的并发重入不清）；这样「进行中」不会同时出现旧失败行，新一次导出成功也不会残留旧失败行。
  - **覆盖全部失败终端**（§1.2 表 6 类）：预检硬错误、hidden 拒绝、封面版本失败、plan 不可导出、下载失败、运行失败；取消（含预检期间取消）也记录。成功不记录（需求未要求，保持最小）。
  - 取消记录建议**扩展 `TaskRow.status` 为 `AsyncTaskStatus | 'cancelled'`**（而不是原报告「二选一」里复用 `failed`）：复用 `failed` 会让用户取消时显示红色「失败」+「已取消导出」自相矛盾；扩展只影响 `collectActiveTasks.ts` 与 `TaskCenterButton.tsx` 两处（已核实 `TaskRow.status` 无其他消费者），i18n 新增的 `statusCancelled` 有渲染点，不触发 dead-key 规则。
  - `ExportTaskState` 加**可选** `lastOutcome?: ExportOutcomeRecord | null`；`EditorExportState`（`EditorTopBar.tsx:37-42` 与 `useEditorExportWiring.ts:44-51` 各有一份）同步加可选 `lastExportOutcome`。可选保证 `collectActiveTasks.test.ts`、`TaskCenterButton.test.tsx`、`EditorTopBar.test.tsx`、`useEditorExportWiring.test.ts`（mock 的 hook 返回值不含新字段）零改动通过。
  - `useSyncExternalStore` 的 `getSnapshot` 返回 `Map.get` 的稳定对象引用；`getServerSnapshot` 返回 `() => undefined`（与 `useVideoExport.ts:298-302` 现有写法一致）。
  - 按 `sessionKey`（`taskId:projectId`）隔离，同一任务的两个项目互不串结果；`TaskCenterButton` 属于当前项目，天然只显示本项目结果。
- **1-B（登记进 `asyncTaskSlice`）**：否决理由同原报告（违反 `collectActiveTasks.ts:2-5` 约定；`AsyncTaskType/Status` 多处消费，回归面大）。
- **1-C（仅 hook 内 state）**：否决。与 `exportSessionStore.ts:1-15`「导出会话跨编辑器卸载/切换保留」的 EXO-14 设计冲突；`useEditorExportWiring` 和 `VideoEditingInterface` 卸载后结果消失。

### 3. 最终推荐修复（唯一方案）

**最终推荐：`2-A′ + 3-A′ + 1-A′` 三处一并修复，全部在前端，不改后端、不改 DB、不改 `/api/video/compose` 返回格式。**

#### 3.1 问题 2 → 方案 2-A′（`useVideoExport.ts` 局部 + i18n）

- `pollUntilComposed(api, compositionId, run, notices: PollOutcome): Promise<void>`：删除函数内 `const outcome` 与 `return outcome`，改为写入传入的 `notices`；`runComposition` 中：
  ```ts
  const notices: PollOutcome = { warnings: [], degradations: [] };
  let succeeded = false;
  try {
    await pollUntilComposed(api, compositionId, run, notices);
    succeeded = true;
  } finally {
    run.reportNotices(notices, succeeded);
  }
  run.update({ progress: DOWNLOAD_PROGRESS });
  ```
  （成功、终态失败、停滞超时、取消、状态请求耗尽 5 条路径全部在 `finally` 上报一次；`response.status === 'completed'` 不进轮询保持原样。）
- `ExportRun.reportNotices: (outcome: PollOutcome, succeeded: boolean) => void`；`reportCompositionNotices(outcome, succeeded)`：
  - warnings 标题：`succeeded ? t.videoExport.compositionWarningsTitle : t.videoExport.compositionWarningsTitleFailed`；
  - degradations：`formatDegradationMessage(outcome.degradations, t, locale, succeeded ? undefined : t.videoExport.degradedTitleFailed)`（`exportDegradations.ts` 增加可选 `title` 参数，默认 `t.videoExport.degradedTitle`，保持 `exportDegradations.test.ts:31-39` 断言不变）。
- i18n（`src/lib/i18n.ts` 类型 + en `:6505-6523` 附近 + zh `:11175-11190` 附近）新增 2 个 key：
  - `compositionWarningsTitleFailed`：en `'Some clips did not render their camera motion as previewed:'` / zh `'部分片段的运镜未能按预览渲染：'`
  - `degradedTitleFailed`：en `'Some content is missing from the video:'` / zh `'以下内容未写入视频：'`

#### 3.2 问题 3 → 方案 3-A′（`exportFailureMessage.ts` + `useVideoExport.ts`）

- `exportFailureMessage.ts`（不被任何 `vi.mock`）新增导出错误类与识别名：
  ```ts
  export const REQUEST_REJECTED_ERROR_NAME = 'CompositionRequestRejectedError';
  export class CompositionRequestRejectedError extends Error {
    constructor(message: string) {
      super(message);
      this.name = REQUEST_REJECTED_ERROR_NAME;
    }
  }
  ```
- `describeExportFailure` 在 `isExportTimeout` 之后、`compositionFailureDetails` 之前增加分支：若 `error instanceof Error && error.name === REQUEST_REJECTED_ERROR_NAME`，取 `message` 首行 `trim`，用 `sanitizeErrorMessage(firstLine.slice(0, 240), '')` 清洗，非空返回之，空/敏感模式返回 `t.videoExport.exportFailed`。其余普通 `Error` 分支保持 `exportFailed` 不变。
- `useVideoExport.ts:251-254` 的 `composeVideo` 调用改由一个局部 `startComposition` 辅助完成两层包装：
  1. `api.composeVideo(request)` reject 时：若 `error instanceof Error && error.name === 'ApiError'` 且 `(error as {status?:number}).status === 400 || === 422`，抛 `new CompositionRequestRejectedError(error.message)`；其他错误原样 rethrow（本地 `validateCompositionRequest` 的普通 Error、5xx、网络、429 均不包装）。
  2. resolve 时：若 `!response.success || !response.composition_id`，抛 `new CompositionRequestRejectedError(response.message || '')`（空 message 由 `describeExportFailure` 回退本地化 `exportFailed`，不把英文 `'Composition did not start'` 当用户文案；原 `Error` 的英文默认串不再用于 UI）。
- 派生效果：`reportExportFailure` 得到的 `message`（toast 文案）与写入问题 1 `lastOutcome.error` 的是同一份字符串，toast 与任务中心一致。
- 已有测试保护：`useVideoExport.failure.test.ts:123-131`（普通 Error → `'failed'`）、`:102-107`（单次请求 TimeoutError → `'failed'`）、`useVideoExport.trackFilters.test.ts:330-337` 全部不受影响。

#### 3.3 问题 1 → 方案 1-A′（`exportSessionStore.ts` + `useVideoExport.ts` + `collectActiveTasks.ts` + `TaskCenterButton.tsx` + 透传两层）

1. **`exportSessionStore.ts`**
   - 新增导出类型 `ExportOutcomeRecord = { status: 'failed' | 'cancelled'; error: string; finishedAt: number }`。
   - 新增模块级 `const outcomes = new Map<string, ExportOutcomeRecord>()` 与 `getExportOutcome(sessionKey)`、`recordExportOutcome(sessionKey, outcome)`、`clearExportOutcome(sessionKey)`；写入/清除都调 `notifyListeners()`（复用现有 `subscribeExportSessions`）。
   - `beginExportSession` 在 `sessions.set(...)` 成功后 `outcomes.delete(sessionKey)`（返回 `false` 时不删）。
   - `endExportSession` 只删 `sessions`，不删 `outcomes`。
2. **`useVideoExport.ts`**
   - `ExportReporter` 增加 `recordOutcome: (outcome: ExportOutcomeRecord) => void`（这样 `reportExportFailure`、`reportCancelled` 两个模块级函数以及 `:354`、`:366` 的手写 reporter 都能写结果；同时去掉这两处手写对象的重复，改用 `handleExport` 内统一的 `reporter` 变量）。
   - `handleExport` 构造 `reporter`：`recordOutcome: (o) => recordExportOutcome(sessionKey, o)`。
   - `reportCancelled(report)`：`showInfo(exportCancelled)` 后 `report.recordOutcome({ status: 'cancelled', error: report.t.videoExport.exportCancelled, finishedAt: Date.now() })`。
   - `reportExportFailure(error, run)`：算出 `message`（非 null）后 `run.report.recordOutcome({ status: 'failed', error: message, finishedAt: Date.now() })`，再 `showError`。
   - 预检/plan 各 `showError` 早退分支（§1.2 表前 4 条）：在同一处 `showError` 后调用 `recordExportOutcome(sessionKey, { status: 'failed', error: <同一文案>, finishedAt: Date.now() })`（可抽一个 `recordFailure(message)` 局部 helper）。
   - 下载失败：`handleExport` 拿到的 `outcome === 'download-failed'` 时（`:421` 判断分支内）：`recordExportOutcome(sessionKey, { status: 'failed', error: t.videoExport.exportCompletedButDownloadFailed, finishedAt: Date.now() })` 再 `endExportSession`。
   - hook 返回值新增 `lastExportOutcome?: ExportOutcomeRecord`：`useSyncExternalStore(subscribeExportSessions, () => getExportOutcome(sessionKey), () => undefined)`。
3. **`collectActiveTasks.ts`**
   - `ExportTaskState` 增加可选 `lastOutcome?: ExportOutcomeRecord | null`（`import type` 自 `../hooks/exportSessionStore`）。
   - `TaskRow.status` 类型扩为 `AsyncTaskStatus | 'cancelled'`（并同步 `TaskRow.error` 注释为「终态原因」）。
   - `collectActiveTasks` 在 `active` 构建后、`recent` 组装时：当 `!isExporting && input.exportTask.lastOutcome`，在 `recent` 头部插入 `{ id: 'export', kind: 'export', status: lastOutcome.status, progress: null, error: sanitizeTaskError(lastOutcome.error), segmentOrdinal: null }`；为真时 `active` 不推 export 行（现有分支不变）。`sanitizeTaskError` 已有 120 字上限与敏感模式清洗，直接复用。
4. **`TaskCenterButton.tsx`**
   - `const { isExporting, progress, lastOutcome } = exportTask;`，`collectActiveTasks` 入参加 `lastOutcome`，`useMemo` deps 加入 `lastOutcome`。
   - `statusText` 增加 `case 'cancelled': return copy.statusCancelled;`（需配合 i18n 新增 `workbench.taskCenter.statusCancelled`：en `'Cancelled'` / zh `'已取消'`，类型接口 `i18n.ts:3749-3770` 同步加字段；该 key 在 `statusText` 有渲染点，不违反 dead-key 规则）。
   - `TaskRowView` 的 `isFailed` 改为终端判断 `const isTerminal = row.status === 'failed' || row.status === 'cancelled';`：进度条在 `!isTerminal` 时渲染，错误文本 `<p className="ws-task-error">` 在 `isTerminal` 时渲染；`retryTarget` 仍只在 `row.status === 'failed' && kind === 'segment_voice'` 时给出（取消导出无重试）。CSS 可选补 `.ws-task-row[data-status='cancelled'] .ws-task-status { color: var(--ws-text-secondary); }`（默认色已是 secondary，非必需）。
5. **透传两层（均为可选字段，旧测试零改动）**
   - `useEditorExportWiring.ts`：`EditorExportState` 加 `lastExportOutcome?: ExportOutcomeRecord`，`exportState` 填 `lastExportOutcome: videoExport.lastExportOutcome`。
   - `EditorTopBar.tsx`：两份同名 `EditorExportState` 类型（`:37-42`）同步加可选字段；`:180-182` 改 `exportTask={{ isExporting: exportState.isExporting, progress: exportState.progress, lastOutcome: exportState.lastExportOutcome }}`。
6. **测试（下一节点新增，均针对上述行为）**
   - `useVideoExport.failure.test.ts` 增：`onProgress(warnings/degradations)` 后 poll reject（`CompositionFailedError` / 停滞 `TimeoutError` / Abort 取消 / 状态耗尽）→ `showWarning` 被调用一次且失败场景标题不是「Export finished…」；`composeVideo` resolve `{success:false, message}` → `showError` 为后端 message（清洗后）；`composeVideo` reject `ApiError(422,'COVER_EXPORT_FAILED','封面…')` → 显示后端 message；普通 `Error` 仍 `'failed'`（既有）。
   - `collectActiveTasks.test.ts` 增：`lastOutcome: {status:'failed', error:'reason'}` 且 `isExporting:false` → `recent[0]` 是 `{kind:'export', status:'failed', error:'reason'}`；`status:'cancelled'` → recent 行 status `'cancelled'`；`isExporting:true` 时不出现 recent 导出记录；无 `lastOutcome` 时既有用例不变。
   - `TaskCenterButton.test.tsx` 增：传 `lastOutcome` 后弹层「最近完成」显示「视频导出」+ 原因文本；`statusCancelled` 显示「已取消」。
   - 回归门禁：`npx vitest run src/components/video/hooks/__tests__ src/components/video/workbench/__tests__ src/lib/__tests__/noDeadI18nKeys.test.ts` 必须全绿。

### 4. 理由、风险与明确不做

- **为什么是这三项组合而非其他**：
  - 问题 2 的 2-A′ 只改 `useVideoExport.ts` + `exportDegradations.ts` 一个小参数 + 2 个 i18n key，用一个 `try/finally` 覆盖全部 5 条 poll 终止路径（含取消），不改变 `pollCompositionStatus` 契约，也不引入每次轮询弹 toast 的噪声（否掉 2-B）。
  - 问题 3 的 3-A′ 是满足「后端 message 可见」且保住 EX3-08 防泄漏边界的最小扩展：新类型 + 两个入口包装 + 一次清洗；不把任意普通 `Error` 放出来（明确拒绝把 3-C 映射表铺开）。
  - 问题 1 的 1-A′ 复用既有 `exportSessionStore` 与 `collectActiveTasks` 纯聚合架构，只加一条只读结果来源，不往 `asyncTaskSlice` 写脏数据（1-B 侵入大且违背 `collectActiveTasks.ts:2-5` 注释），不因编辑器卸载丢结果（1-C）。
  - 实施顺序建议保持 **3 → 2 → 1**（1 记录的是 3 与 2 产出的最终文案/告警状态）。
- **主要风险与缓解**：
  1. 新增错误类若放在 `videoComposition.ts` 会打爆 11 个整模块 mock 的单测 → 放 `exportFailureMessage.ts`（不 mock、仅 `import type` 上游）。
  2. i18n 新 key（`degradedTitleFailed`、`compositionWarningsTitleFailed`、`statusCancelled`）必须有真实渲染点；分别落在 `reportCompositionNotices` 与 `TaskCenterButton.statusText`，满足 dead-key 扫描。实现后跑 `src/lib/__tests__/noDeadI18nKeys.test.ts` 确认。
  3. `TaskRow.status` 扩 `'cancelled'` 的消费者只有 `TaskCenterButton.tsx`（已 grep 确认）；必须同步改 `isTerminal` 判断，否则取消行会渲染进度条且不显示原因。
  4. 后端 message 可能是英文（如 `Composition request rejected: item url ... uses disallowed scheme 'ftp:'`）或中文（封面校验），混语言可接受——需求明确要求它可见；但必须经 `sanitizeErrorMessage` 过滤敏感模式并截首行/限长。
  5. 4xx `ApiError` 的边界只取 400/422；401/403/404/429/5xx/网络/超时保持泛化，避免把 `RateLimitError` 的全局 toast 与后端内部英文带进来。
  6. `useSyncExternalStore` 快照必须稳定（存对象引用，不每次新建对象），否则 React 19 无限渲染；`getServerSnapshot` 返回 `undefined`。
  7. 取消前已发生的降级/运镜告警会先于「已取消导出」toast 弹出——验收明确要求取消也上报，文案改为中性失败标题后无「导出已完成」误导。
  8. 结果只在内存（模块级），刷新/重启后不保留，与现有导出会话 store 一致；不持久化、无 DB 改动。
- **明确不做**：
  - 不改后端 `/api/video/compose` 的返回格式、错误码或持久化。
  - 不把任意普通 `Error`、本地 `validateCompositionRequest` 英文、5xx/网络 `ApiError` 暴露给用户（保留 EX3-08 与 `failure.test.ts:123-131` / `trackFilters.test.ts:330-337`）。
  - 不向 `asyncTaskSlice` 注册导出任务、不在任务中心新增取消入口。
  - 不记录「导出成功」的 recent 行（需求只要求失败/取消可回看；成功有 2s 对勾与下载文件）。
  - 不改 `pollCompositionStatus` 的返回/拒绝契约（仅在调用侧用 `finally` 取回收集器）。

### 5. 与验收判据的对应

| 验收判据 | 本结论的落点 |
|---|---|
| 一次失败的导出（或取消）在任务中心「最近」区域留下带失败原因的可回看记录 | 1-A′：`exportSessionStore.outcomes` + `useVideoExport.lastExportOutcome` + `collectActiveTasks.recent` 头插 export 行（覆盖 §1.2 全部 6 类失败 + 取消/预检取消；含下载失败） |
| 导出中途已上报的 warnings/degradations 在最终失败/超时/取消时仍被 reportNotices 上报 | 2-A′：`try/finally` + `reportNotices(notices, succeeded)` + 失败语境标题 |
| 后端 `/api/video/compose` 返回的 message 对用户可见，不被泛化为「导出失败」覆盖 | 3-A′：`CompositionRequestRejectedError` + 2xx `success=false` 与 4xx `ApiError(400/422)` 双入口包装 + `describeExportFailure` 清洗后返回后端 message |
