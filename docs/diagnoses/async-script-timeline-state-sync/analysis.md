# 诊断报告：脚本生成与时间线编辑的异步状态同步缺陷（过期快照覆盖 + 回执被丢弃）

> 阶段：Subtask #0「问题定位与分析」。本节点**只做诊断**，不写产品修复代码、不执行 `git commit`。
> 调查日期：2026-12-15；工作区：`M:/takoAI/Ecliptrix`；HEAD：`b749e915`；Windows / Node v22.18.0 / Vitest 4.1.5。
> 已阅读 `README.md`、`CLAUDE.md`、`.claude-index/index.md`，并沿 `src/components/video/` 与 `src/lib/video-editing-agent/` 实际代码定位。

---

## 一、问题描述（Problem description）

两个同属「异步结果回写状态」的独立缺陷：

- **Bug A —— 脚本生成异步完成时用过期快照整份覆盖 `project_data`**
  在编辑器里发起「生成脚本」（耗时数十秒）或视频理解生成脚本；等待期间在素材库新增素材、拖时间轴或改动 `uiState`；脚本生成返回后，这些改动被旧快照覆盖丢失。
- **Bug B —— 8 个时间线编辑工具的 `updateTimeline` 回执被丢弃**
  Agent 一轮里先 `get_timeline` 拿快照，期间用户锁定轨道、删掉片段或点击「停止」；随后同轮调用 `add_to_track` / `move_clip` / `trim_clip` / `resize_clip` / `delete_clip` / `compose_storyboard` 等工具。本地副本 `applyOperationLocally` 拒绝操作（返回 `{ applied: false, reason }`，且不把 operation 写入 `toolContext.operations`），但工具调用点丢弃了返回值，仍构造 `success: true` 结果返回给模型——模型与界面状态不一致。

---

## 二、复现步骤（Reproduction steps）

### 2.1 无凭据、可直接执行的最小复现（已执行）

前提：在已安装依赖的工作区执行（`node_modules` 已有，无需新依赖）。

```powershell
Set-Location 'M:/takoAI/Ecliptrix'
node node_modules/vitest/vitest.mjs run --config docs/diagnoses/async-script-timeline-state-sync/repro.config.ts --reporter=verbose --no-color
```

随报告提供的文件（全部位于 `docs/diagnoses/async-script-timeline-state-sync/`）：

| 文件 | 用途 |
| --- | --- |
| `bug-a.repro.test.ts` | Bug A 的 4 个诊断用例（A1–A4），使用真实 `useScriptGeneration` / `useVideoChatContentBridge` |
| `bug-b.repro.test.ts` | Bug B 的 2 个诊断用例（B1–B2，`@vitest-environment node`），使用真实 `createVideoEditingAgent` 与 6 个真实工具 |
| `repro.config.ts` | 独立 vitest 入口，只运行本目录 `*.test.ts`，不改变默认测试集（`fileParallelism: false`） |
| `repro-output.txt` | 实际执行日志：2 个文件、6 个用例全部通过（**通过 = 成功复现缺陷行为**） |

**为什么拆成两个文件**：`createVideoEditingAgent` 传递依赖 `effectApplyReceipts.ts` → `node:crypto`，在默认 jsdom 环境下加载报 `No such built-in module: node:`，故 Bug B 文件首行标注 `@vitest-environment node`（与 `generateKeywordsForSegments.test.ts` 同一做法）。

实际日志摘录（`repro-output.txt`）：

```text
[REPRO A1] final materials = []
[REPRO A1] final uiState = {"timelineCurrentTime":0}
[REPRO A1] final scriptSegments = [ 'gen-1' ]
[REPRO A2] final materials = []
[REPRO A3] final materials = []
[REPRO A3] final uiState = {"timelineCurrentTime":0}
[REPRO A4] final materials = []
[REPRO A4] final uiState = {"timelineCurrentTime":0}

[REPRO B1] result = {"success":true,"clip":{"id":"clip-…","materialName":"m1","trackId":"v1","startTime":0,"repositioned":false,"duration":3}}
[REPRO B1] receipt = {"applied":false,"reason":"cancelled"} operations= 0
[REPRO B2] {"move_clip":{"success":true,"operations":0},"trim_clip":{"success":true,"operations":0},"resize_clip":{"success":true,"operations":0},"delete_clip":{"success":true,"operations":0},"compose_storyboard":{"success":true,"operations":0}}

 Test Files  2 passed (2)
      Tests  6 passed (6)
```

诊断用例覆盖的行为（每个用例断言的是**现状缺陷**，修复节点应改为期望行为并移入默认测试目录）：

- **A1** 发起 `handleGenerateScriptWithConfig`（mock 请求挂起）→ 期间用户 `materials: [新素材]` + `uiState.timelineCurrentTime: 12` + `currentTimelineState` 改动并 rerender → 请求返回：发布内容中 `materials === []`、`uiState.timelineCurrentTime === 0`，仅 `scriptSegments` 更新。
- **A2** 捕获 `handleScriptGenerated`（`useConvertToScript` / `useVideoUnderstandingScript` 发起时捕获的真实回调形态）→ `content` 变化后调用 → `materials` 丢失。
- **A3** 捕获 `handleUpdateSegments`（异步关键词富化链路捕获的版本）→ `content` 变化后调用 → `materials` 与 `uiState` 丢弃。
- **A4** 经真实 `useVideoChatContentBridge`：`publishProjectContent` 合并后 `conversations` 保留，但 `materials` / `uiState` 仍被旧快照覆盖。
- **B1** `toolContext.abortSignal = AbortSignal.abort()`（模拟 route.ts 把 `toolAbort.signal` 接到 `abortSignal`）→ `add_to_track` 返回 `success:true`；底层 `updateTimeline` 回执为 `{ applied: false, reason: 'cancelled' }`，`operations.size === 0`，`timelineState` 一字未变。
- **B2** 同一取消条件下 `move_clip` / `trim_clip` / `resize_clip` / `delete_clip` / `compose_storyboard` 全部 `success: true`、`operations: 0`。

### 2.2 界面复现路径（人工，供修复节点端到端复核）

```powershell
Set-Location 'M:/takoAI/Ecliptrix/desktop'
npm run dev
```

**Bug A**

1. 打开一个项目，左侧「文案脚本」输入任意文案，点击「生成脚本」（或打开视频理解弹窗发起「生成脚本」）。
2. 在生成进度弹窗显示期间（数十秒），在右侧素材库导入/新增一个素材，并在时间轴拖动片段或改变 `uiState`（如打开/关闭某个弹窗、切 agentMode）。
3. 等脚本生成完成。对照：新增素材消失、时间轴/UI 状态回退到发起时。

**Bug B**

1. 在编辑器时间轴放一个片段，向 AI 剪辑助手发送一句让其在同一轮先 `get_timeline` 再调用 `add_to_track` / `move_clip` / `trim_clip` / `resize_clip` / `delete_clip` 的请求。
2. 在工具执行前点击「停止」（或在本轮工具执行前手动锁定轨道/删除目标片段）。
3. 观察工具卡片显示成功（`success:true`），但时间线没有对应改动——模型据此继续后续步骤，而界面一致未变。

### 2.3 既有测试基线（证明修复前全绿、且未覆盖这两条路径）

```powershell
node node_modules/vitest/vitest.mjs run src/lib/video-editing-agent/__tests__/editingTools.guards.test.ts src/lib/video-editing-agent/tools/__tests__/materialGuard.test.ts src/lib/video-editing-agent/__tests__/composeStoryboard.stillGuard.test.ts src/lib/video-editing-agent/__tests__/subtitleDualApply.test.ts src/lib/video-editing-agent/__tests__/agent.reconcile.test.ts --environment node --reporter=default --no-color
node node_modules/vitest/vitest.mjs run src/components/video/hooks/__tests__/useVideoChatContentBridge.test.tsx src/components/video/hooks/__tests__/generateKeywordsForSegments.test.ts --reporter=default --no-color
```

实测：5 个 agent 相关文件 48/48 通过（需 `--environment node`，原因同上）；2 个 hook 文件 14/14 通过。**这些基线未覆盖**：

- `useScriptGeneration` 的异步完成路径（没有挂起的 POST mock + 中途 rerender 的测试）；
- `updateTimeline` 返回 `{ applied:false }` 时 6 个编辑工具的结果形状（`editingTools.guards.test.ts:40-56` 的 `makeContext` 中 `updateTimeline = vi.fn()` 返回 `undefined`，测试只断言「校验拒绝前不调用 `updateTimeline`」，从不构造「已调用但本地拒绝」的场景；`materialGuard.test.ts:54`、`composeStoryboard.stillGuard.test.ts:24` 同理）。

---

## 三、根因分析（Root cause analysis，含证据）

### 3.0 Bug A 调用链总览

```
VideoEditorContainer.tsx:226-234  handleUpdateContent → setContent(updater)
        ▲
VideoEditingInterface.tsx:260-263 contentBridge = useVideoChatContentBridge({content, onUpdateContent: publishContent})
                           :263  const { contentRef, publishProjectContent: onUpdateContent } = contentBridge;
                           :650  useScriptGeneration(taskId, documentState.markdownValue, onUpdateContent, content, ...)
        ▲
useScriptGeneration.ts:168-174  currentContent 参数（来自 VideoEditingInterface.tsx:650 的 content 值）
        :189/:326/:352 三个 useCallback 的依赖数组含 currentContent → 回调身份随 content 每次变化而重建
        :260-267 / :335-342 / :361-368  `{ ...currentContent, markdownContent, lastModified, scriptSegments }`
        ▼
useVideoChatContentBridge.ts:32-41  publishProjectContent(next)
        merged = { ...next, conversations: previous?.conversations ?? next.conversations, activeConversationId: ... }
        contentRef.current = merged;  publish.current(merged)
```

### 3.1 Bug A 根因：三个写回点都以「发起时捕获的 `currentContent`」为基底整份构造，桥接只合并会话切片

**证据 A-1 —— 三处 `...currentContent`（`src/components/video/hooks/useScriptGeneration.ts`）**

```ts
// :168-174  currentContent 是 hook 参数，来自 VideoEditingInterface.tsx:650 的 `content` prop
export const useScriptGeneration = (
  taskId: string,
  markdownContent: string,
  onUpdateContent: (content: VideoEditingTaskContent) => void,
  currentContent: VideoEditingTaskContent | null,
  enrichKeywords?: (segments: ScriptSegment[]) => void
): UseScriptGenerationReturn => {
...
// :260-267（handleGenerateScriptWithConfig 成功分支）
const updatedContent: VideoEditingTaskContent = {
  ...currentContent, // 保留所有原有数据（包括conversations等）
  markdownContent: markdownContent,
  lastModified: new Date(),
  scriptSegments: result.segments,
};
onUpdateContent(updatedContent);
...
// :335-342（handleUpdateSegments）
const updatedContent: VideoEditingTaskContent = {
  ...currentContent, // 保留所有原有数据
  markdownContent: markdownContent,
  lastModified: new Date(),
  scriptSegments: updatedSegments,
};
onUpdateContent(updatedContent);
...
// :361-368（handleScriptGenerated —— 视频理解 / 转换消息为脚本回调）
const updatedContent: VideoEditingTaskContent = {
  ...currentContent, // 保留所有原有数据
  markdownContent: markdownContent,
  lastModified: new Date(),
  scriptSegments: generatedSegments,
};
onUpdateContent(updatedContent);
```

`handleGenerateScriptWithConfig` 在 `:243` 发起 `scriptService.generateScriptWithConfig(...)`（`scriptService.ts:251-257`，`timeoutMs: 600_000`）。`await` 返回后，函数体内引用的是**该次渲染闭包中的 `currentContent`**——即发起时的快照。`useEffect` 在 `content` 变化时不会「更新」已进入 await 的闭包变量；`useCallback` 的依赖数组（`:310`、`:349`、`:382` 均含 `currentContent`）只决定后续调用拿到哪个新回调。

**证据 A-2 —— 回调捕获使问题更广泛（`VideoEditingInterface.tsx`）**

- `useConvertToScript(taskId, scriptGeneration.handleScriptGenerated, ...)`（`:830`）——发起请求时捕获回调；`useConvertToScript.ts:452` 在 `await` 之后调用 `onScriptGenerated?.(result.segments)`。
- `useVideoUnderstandingScript(taskId, scriptGeneration.handleScriptGenerated, ...)`（`:833`）——同样在 `useVideoUnderstandingScript.ts:317` 的 await 之后调用。
- `commitNarrationSegments`（`:1095-1098`）与 `enrichScriptKeywordsRef.current`（`:1151-1156`）也都使用捕获的 `scriptGeneration.handleUpdateSegments`。

因此不仅「生成脚本」主链路，**视频理解生成、转换消息为脚本、`handleUpdateSegments` 手动/富化回写**三条异步路径都持有同一个过期快照基底。A2/A3 用例已实证。

**证据 A-3 —— `onUpdateContent` 合并范围不足以补救（`src/components/video/hooks/useVideoChatContentBridge.ts:32-41`）**

```ts
const publishProjectContent = useCallback((next: VideoEditingTaskContent) => {
  const previous = contentRef.current;
  const merged = { ...next,
    conversations: previous?.conversations ?? next.conversations,
    activeConversationId: previous?.activeConversationId
      ?? next.activeConversationId };
  contentRef.current = merged;
  try { publish.current(merged); }
  catch (error) { contentRef.current = previous; throw error; }
}, []);
```

`publishProjectContent` 只用 `previous`（最新的 `contentRef.current`）补回 **`conversations` 与 `activeConversationId` 两个字段**；其余字段（`materials`、`uiState`、`canvasSettings`、`defaultVoiceId`、`pending*`、`aiVideoScriptSegments` 等）全部来自 `next` 这份旧快照。`...next` 在前，`previous` 只覆盖两个键——所以 `materials`/`uiState` 必丢。A4 用例直接调用真实 bridge 证实：`conversations` 保留、`materials`/`uiState` 丢失。

**证据 A-4 —— `contentRef` 在桥之外的同类用法不是根因，反证问题在 `useScriptGeneration`**

`VideoEditingInterface.tsx` 内其它写回点（`:724`、`:812`、`:1997-1998`、`:1895`）已改用 `contentRef.current`（最新引用）；唯独 `useScriptGeneration` 走的是 `content` prop 快照，典型的不一致。

**为什么 `currentContent` 一定是旧的**

`video-script-generation` 与 `video-understanding-script` 请求在浏览器端以 `http.post(..., { timeoutMs: 600_000 })` / `300_000` 发出（`scriptService.ts:257`、`useVideoUnderstandingScript.ts:296`）。在数十秒等待期间 `VideoEditingInterface` 会因 `materials` 变更（`VideoEditingInterface.tsx:657-665` 的 effect 调 `onUpdateContent({...content, materials})`）、`uiState` 变更（`:336-390`）等多次 rerender，产生新 `content` prop。异步回调继续读旧闭包 → 用旧快照构造整份对象 → 覆盖。

### 3.2 Bug B 根因：工具调用点丢弃 `updateTimeline` 回报的 `TimelineApplyReceipt`

**证据 B-1 —— `updateTimeline` 已改为返回回执（`src/lib/video-editing-agent/agent.ts:128-142`）**

```ts
updateTimeline: (toolCallId: string, operation: TimelineOperation) => {
  if (toolContext.abortSignal?.aborted) {
    return { applied: false as const, reason: 'cancelled' };
  }
  assertCanMutateEffectsTimeline(toolContext);
  // ...
  const local = applyOperationLocally(toolContext.timelineState, operation);
  if (!local.applied) return local;
  toolContext.operations.set(toolCallId, operation);
  return { applied: true as const };
},
```

`applyOperationLocally`（`agent.ts:729-807`）的拒绝路径：`:741` `{ applied: false, reason: validation.reason }`（含 `clip-not-found` / `track-not-found` / `target-track-missing` / `invalid-time`）、`:745` `{ applied: false, reason: 'locked-track' }`。回执类型定义于 `types.ts:222-224`：

```ts
export type TimelineApplyReceipt =
  | { applied: true }
  | { applied: false; reason: string };
```

**证据 B-2 —— 6 个编辑工具丢弃回执（与任务描述一致）**

| 工具 | `updateTimeline` 调用点 | 之后的成功断言 | 是否读取回执 |
| --- | --- | --- | --- |
| `add_to_track` | `tools/addToTrack.ts:189` | `:205 success: true` | ❌ 丢弃 |
| `move_clip` | `tools/moveClip.ts:58` | `:81 success: true` | ❌ 丢弃 |
| `trim_clip` | `tools/trimClip.ts:78` | `:97 success: true` | ❌ 丢弃 |
| `resize_clip` | `tools/resizeClip.ts:57` | `:78 success: true` | ❌ 丢弃 |
| `delete_clip` | `tools/deleteClip.ts:31` | `:47 success: true` | ❌ 丢弃 |
| `compose_storyboard` | `tools/composeStoryboard.ts:163` | `:189 success: true` | ❌ 丢弃 |

对照：`add_subtitles.ts:559-565`（`const receipt = context.updateTimeline(...); if (!receipt.applied) return subtitleRejection('subtitle_apply_refused', ...)`）与 `clipEffectsTools.ts:116-123`（`const receipt = ...; if (receipt && !receipt.applied) return { success:false, error_code:'clip_effects_apply_refused', ... }`）**已经正确消费回执**。同一接口两种用法，证明这是遗漏而非设计。`types.ts:220` 还保留了一句过时注释「现有工具忽略返回值即可（它们校验通过后不会再被拒）」——该前提在取消 / 参数边界漂移 / 跨轨并发时并不成立。

**证据 B-3 —— 任务描述里的「8 个」与实际盘点**

按「是否丢弃回执」盘点全部 `updateTimeline` 调用点（`findstr /s /n "updateTimeline" src\lib\video-editing-agent`）：

- 丢弃回执：`addToTrack`、`moveClip`、`trimClip`、`resizeClip`、`deleteClip`、`composeStoryboard` —— **6 个**；
- 已消费回执：`addSubtitles`、`clipEffectsTools`（`set_camera_motion` / `set_clip_transition` 共用 `commit()`）—— **3 个工具**（2 个调用点）；
- 不走 `updateTimeline`：`autoFixOverlaps`（`repro` 的 `details.operations` 走 SSE 批次重放）；`apply_effect`（走 `effectApplyReceipts` 的客户端回执通道）。

任务描述称「8 个时间线编辑工具」，通常是把「6 个丢弃者 + `add_subtitles` + `clipEffects` 中的一个」合并计数，或者把 `autoFixOverlaps` / 两个 effects 工具算入「时间线编辑工具」并集体要求统一契约。**修复节点应以「所有直接调用 `context.updateTimeline` 的工具（6 处丢弃 + 2 处已消费，共 8 个调用点）」为清单**，把 6 处丢弃者改成与 `add_subtitles` 一致的回执消费模式；`autoFixOverlaps` / `apply_effect` 的既有契约不动。这一口径见 §六「评审提示」。

**证据 B-4 —— 回执被丢弃的后果链（模型 / 界面不一致）**

1. 工具在本地副本上被拒（`updateTimeline` 不写入 `operations`，`timelineState` 不变）。
2. 工具仍构造 `success: true` 返回（如 `addToTrack.ts:204-223` 的 `result` 含新 `clip.id`）。
3. `agent.ts:592-594` 在 `tool_execution_end` 取 `toolContext.operations.get(toolCallId) ?? null` → `operation: null`。
4. `agent.ts:601-605` 的 `softFailure` 只看 `details.success === false` → 不计失败，熔断器不感知。
5. 模型收到「成功」，继续按新状态推理；而前端 `AgentEventRouter` 收不到 `operation`，时间线未变。
6. 另外 `addToTrack.ts:153` 在 `trackId` 缺省且无可用轨时会**先向 `context.timelineState.tracks.push(autoTrack)` 自动建轨**再来 `updateTimeline`；若 `updateTimeline` 被拒（取消），这条空轨留在本地副本（`addToTrack.ts:137-155` 的推送早于 `:189`），后续同轮 `get_timeline` 会看到一条界面上不存在的轨——回执丢弃放大为状态污染。

实测 A/B 用例里 `operations.size === 0`、`timelineState` 与 before 字节相同（B1），正是这条链的起点。

**证据 B-5 —— 取消条件在哪里触发（`src/app/api/video-editing-agent/chat/route.ts`）**

`route.ts:603` 把 `toolContext.abortSignal = toolAbort.signal`；`triggerAbort`（`:482-506`）在 `client_aborted` / `server_timeout` / `thinking_aborted` 时 `toolAbort.abort()`，并在 `:496-500` 删除 pending `operations` 条目。因此一旦取消，`updateTimeline` 必然命中 `agent.ts:129-131` 的 `{ applied: false, reason: 'cancelled' }`——而 6 个工具对此毫无察觉。另一条现实触发是 `server_timeout` 与用户 Stop 同时发生，或本轮里用户在前端锁轨/删片段后本地副本与前端出现 `validateOperationTargets` 分歧（`cluster 2`）。

### 3.3 备选可能性的排除

- **A：是否 `setContent` 的更新器丢字段？** 否。`VideoEditorContainer.tsx:226-234` 的 `handleUpdateContent` 用函数式 `setContent` 合并，丢字段发生在更上游：`useScriptGeneration` 传入的 `next` 本身基于旧快照构造。
- **A：是否 `http.post` 有缓存导致旧响应？** 否。复现用 `vi.spyOn(http, 'post')` 精确控制时序，返回体仅含 `segments`，丢失的是 `next` 里的 `materials`/`uiState`。
- **B：是否本地副本拒绝只发生在“不可能发生”的路径？** 否。取消路径（`abortSignal.aborted`）在真实路由中由 Stop / 超时 / 断开触发；且 `applyOperationLocally` 的 `validateOperationTargets` 与前端 applier 共享（`operationGuards.ts:1-12`），任何两端分叉（用户锁轨、并发删除）都会返回 `applied:false`。
- **B：是否 `AgentEventRouter` 已经在拦截？** 它只在收到 `event.operation` 时 `reportRejectedApply`（`AgentEventRouter.ts:512-532`），但回执被丢弃时 `operation` 已是 `null`（`agent.ts:592-594`），前端根本收不到需要拒绝的对象。

---

## 四、影响面（Impact surface）

| 缺陷 | 受影响功能 / 用户路径 | 后果 |
| --- | --- | --- |
| Bug A | 「生成脚本」配置弹窗（`useScriptGeneration.handleGenerateScriptWithConfig`）、视频理解生成脚本（`useVideoUnderstandingScript` → `handleScriptGenerated`）、转换消息为脚本（`useConvertToScript` → `handleScriptGenerated`）、段落手动编辑 / 解说直接生成 / 后台关键词富化（`handleUpdateSegments`） | 生成期间新增的素材、时间轴草稿、`uiState`（弹窗状态、`currentTimelineState`、`agentMode`、`agentMode` 等）以及 `defaultVoiceId`/`canvasSettings` 等非会话字段被旧快照覆盖；`project_data` 自动保存随之写回旧数据；用户在生成窗口内的操作静默丢失。所有在编辑器发起脚本生成的长耗时用户都会命中（请求 timeout 长达 600s/300s，窗口很大）。 |
| Bug B | `add_to_track`、`move_clip`、`trim_clip`、`resize_clip`、`delete_clip`、`compose_storyboard`（6 个）；连带 `autoFixOverlaps` / effects 批次的「成功」语义协调问题 | 模型收到假成功，后续步骤基于不存在的改动推理（例如“已把片段挪到 0，下一步加字幕对齐”）；界面没有任何变化；取消 / 超时后回执被丢导致「模型说做了、界面没有」（历史事故 F-AIEDIT-RV02 的同形态复发）；`add_to_track` 的自动建轨脏轨可能残留本地副本直到回合结束。 |

不受影响：`add_subtitles`（回执已消费）、`set_camera_motion` / `set_clip_transition`（`commit()` 已消费回执）；`autoFixOverlaps` 不调用 `updateTimeline`；`apply_effect` 走独立客户端回执票据通道。

---

## 五、候选修复方案对比（Candidate fixes）

### 5.1 Bug A —— 脚本生成异步完成的状态写回

| 方案 | 做法 | 侵入性 | 风险 | 工作量 | 结论 |
| --- | --- | --- | --- | --- | --- |
| **A-方案 1（推荐）** | 把 `currentContent` 改成 ref 化最新基底：在 `useScriptGeneration` 内部维护 `latestContentRef`（每次渲染 `latestContentRef.current = currentContent`），三个写回点用 `latestContentRef.current` 构造 `{ ...latest, markdownContent, lastModified, scriptSegments }`；`handleGenerateScriptWithConfig` 仍保留发起时的 `markdownContent`/`chatMessages` 作为输入参数（输入不变），只换基底。 | 低：单文件 `useScriptGeneration.ts`，3 处一行改动 + 1 个 ref | 低：与 `VideoEditingInterface.tsx:1997-1998` 已在用的 `contentRef` 模式一致；`useScriptGeneration` 现有测试（`generateKeywordsForSegments.test.ts` 只测纯函数）无破 | 小 | ✅ |
| A-方案 2（叠加推荐） | 在方案 1 之上，把 `useVideoChatContentBridge.publishProjectContent` 的合并扩为「`next` 为基底，但 `materials` / `uiState` / `conversations` / `activeConversationId` 以 `previous`（最新 `contentRef.current`）为准」——不，更精确地：`previous` 为基底，仅覆盖 `next` 显式给出的**受控切片**（`markdownContent`、`scriptSegments` 等）。 | 中：桥接契约变更，需同步 `useVideoChatContentBridge.test.tsx` | 中：桥接是全局发布通道，改「谁赢」逻辑影响面广；`projectKey` 切换/ `pending` 回显状态机（:22-30）需适配 | 中 | 可选；不与方案 1 冲突。单靠它不够（`uiState` 可能只在 `next`），且风险更大 |
| A-方案 3（不推荐） | 在每个调用点（`VideoEditingInterface.tsx`）把 `onUpdateContent` 改为先读 `contentRef.current` 再合并的包装 | 中：需要改父组件，且 `useConvertToScript`/`useVideoUnderstandingScript` 捕获的是已构造好的 `handleScriptGenerated`，包装仍可能被捕获旧引用 | 中 | 中 | 治标不全 |

**推荐：A-方案 1（必须）+ A-方案 2 仅作为不变量护栏（可选，另开任务或评审决定）**。方案 1 直接消灭缺陷点（三处快照基底），最小侵入，且复用项目内已确立的 `contentRef` 惯例（`VideoEditingInterface.tsx:1997`、`:1895`、`useVideoChatContentBridge.ts:14`）。方案 2 的合并白名单要和现有 `useVideoChatContentBridge.test.tsx` 的「同 tick 会话写入和旧项目写入都保留最新切片」契约对齐，属于加固而非必需，避免在本次修复里推翻桥接语义。

### 5.2 Bug B —— 时间线编辑工具的回执消费

| 方案 | 做法 | 侵入性 | 风险 | 工作量 | 结论 |
| --- | --- | --- | --- | --- | --- |
| **B-方案 1（推荐）** | 在 `tools/index.ts` 加一个共享断言/守卫，例如 `applyTimelineOrRefuse(context, toolCallId, operation): { ok: true } \| { ok: false; result }`：调用 `const receipt = context.updateTimeline(...)`；若 `!receipt.applied`，返回 `toolErrorResponse({ success: false, error_code: 'timeline_apply_refused', failure_class: 'validation', error: \`Timeline refused ... (${receipt.reason})\`, ...(reason === 'cancelled' 时 error_code: 'cancelled') })`。6 个工具改用它并 return 该拒绝结果，不再继续构造 `success:true`。 | 低：1 个共享 helper + 6 处改写；`compose_storyboard` 需处理「部分批次被拒」语义（见下） | 低：与已正确消费回执的 `addSubtitles.ts:559-565` / `clipEffectsTools.ts:116-123` 完全同构；需同时把测试桩 `updateTimeline: vi.fn()`（返回 `undefined`）改成 `() => ({ applied: true as const })` ——`types.ts:220` 注释也应同步 | 小 | ✅ |
| B-方案 2 | 每个工具各自手写 `const receipt = ...; if (!receipt.applied) return ...` | 低但重复 6 遍 | 易漂移（6 份文案/错误码不同） | 中 | ❌ 不如方案 1 |
| B-方案 3 | 不改工具，改 `agent.ts` 在工具结果返回后统一检查 `toolContext.operations.has(toolCallId)`，缺失则覆盖为 `success:false` | 中：集中处理 | 中：`autoFixOverlaps`/effects 等不写 `operations` 的合法工具会被误伤；`compose_storyboard` 多操作只记最后一条（`agent.ts:140` last-wins）；且模型已按成功构造的后续推理不可撤回 | 中 | ❌ 误伤面大，不可取 |

**推荐：B-方案 1**。附加细节（修复节点硬约束）：

1. **错误信封形状**：`details` 必须含 `success:false`、`error_code`（取消 → `cancelled`；锁定 → `locked-track`（或沿用既有原因码字符串）；越界 → `invalid-time`；找不到 → `clip-not-found` / `track-not-found` / `target-track-missing`，原样回传 `receipt.reason` 便于模型自纠）、`error`（可读文本 + reason）、`failure_class`（取消 → `cancelled`，其余 `validation`），并且 **`error_details.failure_class`** 与 `failureClass` 同步（`agent.ts:606-609` 只读 `details.error_details.failure_class` 来分类豁免；`subtitleGuard.ts:13-15` 已有同样的硬约束）。
2. **熔断器**：不要把这些回执拒绝登记为「expected guard rejection」白名单，除非确认可自纠；`subtitleGuard.ts:42-48` 的类似决定（`subtitle_apply_refused` 不在豁免名单）可照抄原则：取消是真实失败，应计失败；锁轨/越界在 `failure_class: 'validation'` 下由 `agent.ts:606-609` 的 `expectedClassifiedFailure` 自动豁免。
3. **`compose_storyboard` 的多操作末位覆盖**（`composeStoryboard.ts:161-165`，「last one wins in the operations map」）：一旦某 scene 的 `updateTimeline` 返回 `applied:false`，应立即停止循环并返回拒绝结果（可携带已成功应用的数量和 `rolled_back` 说明——但本地副本不能回滚，必须如实说明「此前 N 条已写入本地副本」），且不再把该 toolCallId 登记为整体成功。评审节点可决定要不要在本地副本上回滚已应用的操作。
4. **`add_to_track` 自动建轨的脏轨**（`addToTrack.ts:137-155`）：`updateTimeline` 拒绝时应避免留下空轨；最小做法是把自动建轨移到 `updateTimeline` 成功之后不可行（操作需要 trackId）——改为记录「本次调用自建的 trackId」，拒绝时从 `context.timelineState.tracks` 移除该轨再返回失败。评审节点评估是否纳入本次修复。
5. **测试桩**：`editingTools.guards.test.ts:41`、`materialGuard.test.ts:54`、`composeStoryboard.stillGuard.test.ts:24`、`addToTrack.stillGuard.test.ts:27` 的 `updateTimeline = vi.fn()` 返回 `undefined`，新代码若写 `if (!receipt.applied)` 会在这些测试中崩溃——必须统一改为 `vi.fn(() => ({ applied: true as const }))` 或真实纯函数（`addSubtitles.test.ts:60-72` 的写法）。`types.ts:220` 那句「现有工具忽略返回值即可」也要改成与实现一致。
6. **`TimelineApplyReceipt` 类型**：保持 `{ applied: true } | { applied: false; reason: string }` 不变；无需给 `reason` 加宽类型。

---

## 六、推荐修复（Recommended fix）与理由

**Bug A 推荐：A-方案 1 —— 在 `useScriptGeneration` 内引入 `latestContentRef`，三处写回点用最新 `content` 作基底。**

```ts
// src/components/video/hooks/useScriptGeneration.ts（示意）
const latestContentRef = useRef(currentContent);
latestContentRef.current = currentContent;           // 每次渲染同步最新值

// :260 / :335 / :361 三处
const base = latestContentRef.current ?? currentContent;
const updatedContent: VideoEditingTaskContent = {
  ...base,
  markdownContent: markdownContent,
  lastModified: new Date(),
  scriptSegments: <结果>,
};
```

理由：
- 精确命中三处缺陷点（`useScriptGeneration.ts:261/336/362`），不动桥接语义，不改变任何对外签名（`UseScriptGenerationReturn` 不变）。
- 与仓库内既有惯例一致：`VideoEditingInterface.tsx:1997`（`setScriptState` 用 `contentRef.current`）、`:1895`（`const current = contentRef.current`）、`useVideoChatContentBridge.ts:14`（`contentRef`）。
- 可以让 `handleScriptGenerated` 与 `handleUpdateSegments` 即便被 `useConvertToScript`/`useVideoUnderstandingScript`/`commitNarrationSegments` 捕获也读到最新 `content`（ref 对象身份稳定，捕获的是同一个 `latestContentRef`）。这是本方案相比「在父组件包一层」的关键优势。
- `markdownContent` 仍取 `documentState.markdownValue`（`VideoEditingInterface.tsx:650` 传入）——注意 `documentState.markdownValue` 也可能在生成期间被用户编辑（同一 `useDocumentState` 的 effect 会在外部变化时同步），评审节点可决定是否也 ref 化；建议一并把 `markdownContent` 参数改为读 `markdownValueRef`（最小可选增强）。

**Bug B 推荐：B-方案 1 —— `tools/index.ts` 共享 `applyTimelineOrRefuse` 守卫，6 个工具消费 `TimelineApplyReceipt`。**

理由：
- 与已正确实现的 `addSubtitles.ts:559-565` / `clipEffectsTools.ts:116-123` 同一契约，消除同一接口的两种用法。
- 「本地副本拒绝 → 不回 `success:true`」是 `docs/plans/agent-subtitles/spec.md` §D-4/P0-2 早已写下的不变量，本次是把遗漏的调用点补齐。
- 一处实现（错误码、`error_details.failure_class`、`next_step`），避免 6 份重复漂移。
- 实测缺口由 §2.1 的 B1/B2 用例锁定；修复节点把对应断言翻转为期望行为（`success:false`、`error_code`、`operations.size === 0`）并移入默认测试集。

---

## 七、评审提示（给 Subtask #1 的核对清单）

1. **「8 个」口径**：实际 `updateTimeline` 调用点 8 个（6 丢弃 + `addSubtitles` 1 + `clipEffectsTools` 1），其中真正丢弃回执的是 6 个工具。评审需确认修复范围是把 6 处补齐（`add_subtitles` / `clip_effects` 已是正确参照），而非找 2 个不存在的新文件。
2. **`agent.ts:606-609` 的熔断豁免**：`expectedClassifiedFailure` 只看 `details.error_details.failure_class`；新返回的拒绝信封必须把 `failure_class` 放进 `error_details`（且 `cancelled` 不应被豁免，见 §5.2 第 2 点）。
3. **`add_to_track` 自动建轨脏轨**（§5.2 第 4 点）与 **`compose_storyboard` 已部分应用的本地副本**（第 3 点）是否纳入本次修复，由评审节点裁定。
4. **测试桩 `updateTimeline: vi.fn()` 返回 `undefined`**：改工具后多个既有测试会崩（`editingTools.guards.test.ts`、`materialGuard.test.ts`、`composeStoryboard.stillGuard.test.ts`、`addToTrack.stillGuard.test.ts`），修复节点需一并更新，否则会被误判为回归。
5. **A4 桥接不变量**：`useVideoChatContentBridge.ts:12` 注释写明「只有会话事务可修改受控切片；其他整份项目写入沿用最新会话」。Bug A 修复后，旧快照的 `conversations` 仍会被 `publishProjectContent` 补回，但其它字段不再被覆盖；若评审决定顺带加固桥接（A-方案 2），须同步改写 `useVideoChatContentBridge.test.tsx` 的「同 tick 会话写入和旧项目写入都保留最新切片」用例并保留其断言。

---

## 八、诊断件清单

| 文件 | 说明 |
| --- | --- |
| `analysis.md` | 本报告 |
| `bug-a.repro.test.ts` | Bug A 复现（A1–A4），使用真实 `useScriptGeneration` + `useVideoChatContentBridge` |
| `bug-b.repro.test.ts` | Bug B 复现（B1–B2），`@vitest-environment node`，使用真实 `createVideoEditingAgent` + 6 个真实工具 |
| `repro.config.ts` | 独立 vitest 配置（只跑本目录 `*.test.ts`） |
| `repro-output.txt` | 实际执行输出：`Test Files 2 passed (2) / Tests 6 passed (6)` |

未修改任何产品代码，未执行 `git commit`。

---

## 评审结论（Review Verdict）

> 评审节点（Subtask #1）：只改 `analysis.md`，不改产品代码，不 `git commit`。
> 复核方式：逐条打开被引用源码核对行号；重跑 §2.1 复现套件（`node node_modules/vitest/vitest.mjs run --config docs/diagnoses/async-script-timeline-state-sync/repro.config.ts --reporter=verbose --no-color` → `Test Files 2 passed (2) / Tests 6 passed (6)`，2026-12-15 实测）；盘点全部 `updateTimeline` 调用点与既有测试桩。

### R1. 证据链核对

#### R1.1 确认成立的部分

**Bug A（证据链完整、命中点在 `useScriptGeneration.ts`）**

- 三处 `...currentContent` 属实：`useScriptGeneration.ts:260-265`、`:335-340`、`:361-366`。`currentContent` 是 hook 参数（`:172`），父组件 `VideoEditingInterface.tsx:650` 传的是该次渲染的 `content` 值。`await scriptService.generateScriptWithConfig(...)`（`:243-249`）返回后，函数体读的是发起时的闭包快照。
- 父组件在等待期间确实会产生新的 `content`：素材变化经 `VideoEditingInterface.tsx:657-665` 回写；`uiState` 经 `:336-390` 回写（`scriptGenerationStartTime` 由 `:840-852` 在开始时写入，本身就会触发该 effect 一次）。这些新版本进不到已经开始的那次异步调用闭包里。
- 桥接只补两个会话字段属实：`useVideoChatContentBridge.ts:32-41`（`previous` 只覆盖 `conversations` / `activeConversationId`）。容器层 `handleUpdateContent`（`VideoEditorContainer.tsx:226-234`）只额外保留 `coverSchemaVersion` / `timelineRecoveryBackup`（`hydrateTimeline.ts:44-49`、`:212-220`），不会补回 `materials`/`uiState`。所以丢字段的 `next` 就是三处写回构造的旧快照。
- 「被捕获的旧回调」属实：`useConvertToScript.ts:452` 在 `await` 之后执行 `onScriptGenerated?.(result.segments)`；`useVideoUnderstandingScript.ts:317` 同形。两者由 `VideoEditingInterface.tsx:830`、`:833` 把 `scriptGeneration.handleScriptGenerated` 传进去，发起时捕获的闭包即旧 `currentContent`。「转换消息为脚本」「视频理解生成」两条链路同病。
- A1–A4 用例逻辑与实测输出一致（`repro-output.txt` 对应行与本次重跑一致）。

**Bug B（六处丢弃 + 两处已消费的盘点正确）**

- `agent.ts:128-142` 的 `updateTimeline` 返回 `TimelineApplyReceipt`，取消先于 `assertCanMutateEffectsTimeline` 判断（`:129-131`），所以取消时返回 `{applied:false, reason:'cancelled'}` 而非抛异常。
- 六处丢弃属实：`addToTrack.ts:189`、`moveClip.ts:58`、`trimClip.ts:78`、`resizeClip.ts:57`、`deleteClip.ts:31`、`composeStoryboard.ts:163`（均为直接语句，无接收变量）。
- 两处已消费属实：`addSubtitles.ts:559-565`（`const receipt = ...; if (!receipt.applied)`）与 `clipEffectsTools.ts:116-123`（`commit()` 中 `const receipt = ...; if (receipt && !receipt.applied)`；覆盖 `set_camera_motion` 与 `set_clip_transition` 两个工具）。
- 「8 个」的正确口径 = `updateTimeline` 的 8 个调用点：6 处丢弃 + `add_subtitles` 1 处 + `clipEffectsTools.commit` 1 处；本次修复只需改 6 处，2 处保持不动。`autoFixOverlaps` 不调用 `updateTimeline`（`autoFixOverlaps.ts:33-35` 注释与实现一致）；`apply_effect` 走 `effectApplyReceipts` 客户端回执通道。该口径与验收标准「8 个…必须读取回执」不冲突：修完后 8 个调用点全部消费回执。
- `agent.ts:606-609` 的熔断判据确实只读 `details.error_details.failure_class`；`ToolErrorResult`（`tools/index.ts:113-119`）当前没有 `error_details` 字段，需要补类型（见 R4）。

#### R1.2 需要更正或补强的三处

**（1）§2.2 的界面复现路径与真实交互不符（需改写，否则修复节点按此复核会复现不出来）**

- `ScriptGenerationProgressModal` 是全屏遮罩：`ScriptGenerationProgressModal.tsx:89-99` 根节点 `fixed inset-0 z-[9999]`；`handleBackdropClick`（`:55-59`）阻止默认/冒泡，`handleKeyDown`（`:61-68`）阻止默认；`VideoEditingInterface.tsx:2428-2432` 未传 `allowCancel`。因此「弹窗显示期间用鼠标在右侧素材库导入、在时间轴拖动」**按不下去**；键盘焦点若停在原编辑器文本框上仍可能输入，但这不是稳定的复现路径。
- 真实可达的窗口有两条：
  1. **转换消息为脚本**：进度弹窗的「取消/关闭」按钮 `onCancel={convertToScript.closeModal}`（`VideoEditingInterface.tsx:2456-2460`）只把 `isGenerating` 置 false 并把弹窗隐藏、把 `chatContent` 清空（`useConvertToScript.ts:70-88`），**不中止在途的 `http.post`**（`:417-432`，timeout 300s）。请求返回后仍执行 `onScriptGenerated?.(result.segments)`（`:452`），而它是发起时捕获的旧 `handleScriptGenerated`，此时界面已可自由操作 → 100% 命中过期快照。这是最稳定的手工复现路径，应写进 §2.2。
  2. **标准「生成脚本」**：鼠标被遮罩挡住，但后台异步写入仍会推进 `content`（素材上传/下载/转码完成 → `:657-665`；`scriptGenerationStartTime` 变化 → `:336-390`；并行 Agent/下载任务），脚本返回时同样把 `content` 整体写回旧快照。
- 建议把 §2.2 的「等待期间在右侧素材库导入」改为「发起转换消息为脚本 → 点进度弹窗取消/关闭（或等待其后台完成）→ 期间编辑素材/时间轴 → 请求返回」，A1–A4 的 hook 级复现（`repro-output.txt`）不受影响、仍然准确。

**（2）`uiState` 丢失在完整界面会被 uiState effect 部分自愈，`materials` 不会**

- `content` 被旧快照覆盖后触发重渲染，`:336-390` 的 effect 会拿本地 `currentTimelineState` / 弹窗状态与 `content.uiState` 比较（`hasStateChanged`），不一致则重新 `onUpdateContent({...content, uiState})` —— `uiState` 一部分会很快被改回；但 `:661` 的 `updatedContent` 基底 `content` 此时已经是缺 `materials` 的旧对象，所以 `materials` 仍丢。
- `materials` 没有等价的自愈：`:657-665` 的 effect 依赖数组只有 `[materialManagement.allMaterials]`，`content` 被覆盖不会改变本地 `allMaterials` 引用，effect 不会重跑，新增素材永久丢失。
- 且覆盖发生的瞬间 `VideoEditorContainer` 的 autosave（`:236-262`）会拿到缺素材的 `content` 并可能落盘（`project_data` 写回旧数据），这是更严重的后果。建议 §4 影响面按此措辞修正（结论与推荐方案都不变）。

**（3）`failure_class` 的熔断语义自相矛盾（§5.2 第 1、2 条互相打架）**

- 报告 §5.2 第 2 条写「取消是真实失败，应计失败」，但同节第 1 条又要求 `error_details.failure_class: 'cancelled'`。`agent.ts:606-609` 的 `expectedClassifiedFailure` 白名单**包含 `'cancelled'` 与 `'validation'`**；只要写进 `error_details.failure_class`，`softFailure` 就会被判为 `expectedClassifiedFailure`（第 622-623 行不算 `failed`，第 629 行也不重置计数）——也就是说 `failure_class:'cancelled'` 一定会被豁免，与「应计失败」冲突。
- 结论：**采用 `cancelled`（取消）/ `validation`（锁轨/越界/找不到）作为 `error_details.failure_class`，接受 `expectedClassifiedFailure` 的豁免**。理由：取消路径由 `route.ts:482-506` 的 `triggerAbort` 终止整轮并已向客户端发 `cancelled`，熔断计数没有意义；这也与既有约定一致（`scriptTools.ts:16`、`apiHelper.ts:243` 均把取消归 `cancelled`）。**不要**照抄 `subtitle_apply_refused` 的「按 `error_code` 排除豁免」特例到 `timeline_apply_refused`：`agent.ts:607` 只按字符串排除 `subtitle_apply_refused`，若希望回执拒绝也计失败需另加排除，这不在本次验收标准内且会放大重试风险。
- 另外 `agent.ts:129-131` 在 `assertCanMutateEffectsTimeline`（会 `throwIfAborted`）之前已处理 `aborted`，所以取消只返回回执不抛异常；`effectsApplyUncertain` 由 `tools/index.ts:535-548` 的 `timelineWriters` 包装在 `execute` 之前拦截（抛不到工具里），守卫无需 `try/catch`。

#### R1.3 补充证据（报告漏列，直接影响修复节点）

1. **测试桩清单漏列 2 个文件**：除报告列的 4 个（`editingTools.guards.test.ts:41`、`addToTrack.stillGuard.test.ts:27`、`composeStoryboard.stillGuard.test.ts:24`、`materialGuard.test.ts:54`）外，还有
   - `src/lib/video-editing-agent/__tests__/serializeMaterial.test.ts:80`（`const updateTimeline = vi.fn();`，`:102` 走 add_to_track 成功路径）；
   - `src/lib/video-editing-agent/__tests__/toolkitTools.test.ts:21`（`makeContext` 中 `updateTimeline: vi.fn()`，`:271` 调用 add_to_track 且断言 `toHaveBeenCalledWith`）。
   共 **6 个测试文件**必须改为返回 `{ applied: true as const }`（如 `| vi.fn(() => ({ applied: true }))`，`addSubtitles.test.ts:60-76` 是参照写法）；否则新守卫读 `receipt.applied` 时在 `undefined` 上抛 TypeError，会被误判为回归。`scriptSegmentAssociation.test.tsx:41` 已返回 `{applied:true}`，无需改。
2. **`compose_storyboard` 也有「拒绝后留空轨」**：`composeStoryboard.ts:157` 在 `:163` 的 `updateTimeline` 之前就把新 `track` push 进 `context.timelineState.tracks`，与 `addToTrack.ts:153` 是同一缺陷。报告 §5.2 第 4 点只点名了 `add_to_track`，修复时两个都要清（或推迟到确认成功之后再 push，但操作需要 trackId 仍可先建临时对象、成功后入列）。
3. **`compose_storyboard` 失败结果不能带 `operations` 数组**：`AgentEventRouter.handleToolResult` 在算出 `isError` 并 `updateToolStatus(..., 'error')` 之后（`AgentEventRouter.ts:282-290`），**不判断 `success`** 就读取 `resultObj?.operations` 并 `applyBatch`（`:297-313`）。如果 `compose_storyboard` 返回 `success:false` 却仍带 `operations`，前端会照常批量应用 —— 又变成「模型失败、界面改了」。修复时失败结果必须去掉 `operations`（或只带真正成功的、但既然失败就整体不要）。
4. **`ToolErrorResult` 缺 `error_details`/`reason`**：`tools/index.ts:113-119` 定义了 `success/error/error_code/failureClass/next_step`，没有 `error_details` 与 `reason`。把 `error_details: { failure_class }` 塞进对象字面量会触发 TS 多余属性检查；守卫落地前须给 `ToolErrorResult` 增补 `error_details?: Record<string, unknown>; reason?: string;`（或让守卫构造对象时避开字面量检查）。
5. **`markdownContent` 同样是闭包快照（报告漏了这条写回）**：三处写回各自写了 `markdownContent: markdownContent`（`useScriptGeneration.ts:262`、`:337`、`:363`），该参数来自 `documentState.markdownValue`（`VideoEditingInterface.tsx:650`）。若等待期间用户改了文档（`handleMarkdownChange` 经 `useDocumentState.ts:92` 立即写回 content），脚本返回时旧的 `markdownContent` 会把新文档文本一起盖掉。修复时必须把写回值取最新：`markdownContent: base?.markdownContent ?? markdownContent`，不能只换 `...base`；否则验收「生成期间用户改动必须保留」不完整。
6. **`useScriptGeneration.ts:1` 目前未 import `useRef`**（只有 `useState, useCallback, useMemo`），实施方案要补。
7. **`latestContentRef` 的同 tick 间隙**：只在渲染体写 `latestContentRef.current = currentContent` 时，同一次渲染内先后触发的两次写回（如 `handleScriptGenerated` 的 `onUpdateContent` 紧跟 `enrichKeywords` 触发的 `handleUpdateSegments`，或 `handleWriteNarrationSegments` 连续回写）第二次仍读到上一次渲染的 ref。构造完 `updatedContent` 后应立刻 `latestContentRef.current = updatedContent`（语义与 `useVideoChatContentBridge.ts:38` 的 `contentRef.current = merged` 一致）。

### R2. 候选方案审核结论

| 方案 | 评审意见 |
| --- | --- |
| **A-方案 1（`latestContentRef`）** | ✅ **唯一推荐**。命中三处缺陷点，不改任何对外签名（`UseScriptGenerationReturn` 不动），且 ref 对象身份稳定 —— 被 `useConvertToScript` / `useVideoUnderstandingScript` / `commitNarrationSegments` 捕获的旧闭包读 ref 也能拿到最新 `content`，这是「父组件包一层」做不到的。需叠加 R1.2(2) 的 `markdownContent` 修正与 R1.3(7) 的写回后同步 ref。该文件目前无单测会破（`generateKeywordsForSegments.test.ts` 只测纯函数）。 |
| A-方案 2（改桥接合并白名单） | ❌ 本次不做。会动摇 `useVideoChatContentBridge.test.tsx:8-29` 的「同 tick 会话写入和旧项目写入都保留最新切片」契约；且修不到「旧快照里的非会话字段」这个根因；风险与工作量不成比例。作为后续不变量护栏另开任务。 |
| A-方案 3（父组件包装 `onUpdateContent`） | ❌ 被捕获的是旧 `handleScriptGenerated`，包装后仍读旧 `content`，治标不全。 |
| **B-方案 1（`tools/index.ts` 共享守卫）** | ✅ **唯一推荐**。与已正确消费回执的 `addSubtitles.ts:559-565` 同构；一处实现（错误码、`error_details.failure_class`、`next_step`、reason 透传）避免 6 份漂移。`compose_storyboard` 需额外做批次前置校验（R3）。 |
| B-方案 2（6 处手写） | ❌ 重复 6 遍易漂移。 |
| B-方案 3（`agent.ts` 事后拿 `operations.has` 覆盖结果） | ❌ 会误伤不写 `operations` 的合法工具（`auto_fix_overlaps` 明示不调用 `updateTimeline`）；`compose_storyboard` 的 `operations` Map 末位覆盖无法区分多操作；且模型已在结果返回后继续推理，事后改结果来不及。 |

### R3. 最终推荐修复（单一方案，供 Subtask #2 实施）

#### Bug A —— A-方案 1（最小改动，限定 `src/components/video/hooks/useScriptGeneration.ts`）

```ts
import { useState, useCallback, useMemo, useRef } from 'react';
...
const latestContentRef = useRef(currentContent);
latestContentRef.current = currentContent; // 渲染期同步最新值

// 三个写回点（:260-267 / :335-342 / :361-368）统一改为：
const base = latestContentRef.current ?? currentContent;
const updatedContent: VideoEditingTaskContent = {
  ...base,
  markdownContent: base?.markdownContent ?? markdownContent,
  lastModified: new Date(),
  scriptSegments: /* 各自结果：result.segments / updatedSegments / generatedSegments */,
};
latestContentRef.current = updatedContent; // 同 tick 二次写回的基底
onUpdateContent(updatedContent);
```

- 只动这一个文件；不改 `useVideoChatContentBridge`、不改 `UseScriptGenerationReturn`、不改任何调用方签名。
- 验收对照：A1/A2/A3/A4 四条用例在修复后应改为断言 `materials`、`uiState`、`currentTimelineState` 保留，同时 `scriptSegments` 为最新生成结果。
- 后续建议（不在本次修复范围）：若需记录「按哪份文档生成」以防止文档在生成期间被改后脚本与文本不一致，可只记录 generation 元数据，不要回写旧 `markdownContent`。

#### Bug B —— B-方案 1（共享守卫 + 6 个工具消费回执；2 个已消费工具不动）

**1）`tools/index.ts`：**

- `ToolErrorResult` 增补 `reason?: string; error_details?: Record<string, unknown>;`。
- 新增导出守卫（返回 `null` 表示已应用，否则返回错误对象）：

```ts
export function applyTimelineOrRefuse(
  context: ToolContext,
  toolCallId: string,
  operation: TimelineOperation,
): ToolErrorResult | null {
  const receipt = context.updateTimeline(toolCallId, operation);
  if (!receipt.applied) {
    const cancelled = receipt.reason === 'cancelled';
    const failureClass = cancelled ? 'cancelled' : 'validation';
    return {
      success: false,
      error_code: cancelled ? 'cancelled' : 'timeline_apply_refused',
      failureClass,
      reason: receipt.reason,
      error: cancelled
        ? 'The turn stopped before the timeline change was written; the timeline is unchanged.'
        : `The timeline refused the change (${receipt.reason}). Call get_timeline, fix the target (clip/track/lock/time), then retry once.`,
      next_step: cancelled
        ? 'Stop and tell the user the turn was cancelled; do not retry.'
        : 'Call get_timeline to refresh ids and lock state; retry once; if it repeats, report the reason to the user.',
      error_details: { failure_class: failureClass, retryable: false, reason: receipt.reason },
    };
  }
  return null;
}
```

- 错误信封要点：`success:false`；`error_code`（取消 `cancelled`，其余 `timeline_apply_refused`）；`failure_class` 同时写顶层 `failureClass` 与 `error_details.failure_class`（`agent.ts:606-609` 只读嵌套那份）；`reason` 原样回传（`clip-not-found` / `track-not-found` / `target-track-missing` / `invalid-time` / `locked-track` / `cancelled`）；`next_step` 给模型可执行的下一步。
- 熔断：`cancelled` 与 `validation` 都会被 `agent.ts:606-609` 的 `expectedClassifiedFailure` 豁免（见 R1.2(3)），不要另加白名单、也不要仿 `subtitle_apply_refused` 的特例把它排除（除非产品另有决定）。
- `types.ts:220` 的过时注释「现有工具忽略返回值即可（它们校验通过后不会再被拒）」改为「调用方必须检查回执；被拒时不得返回 success:true」。

**2）六个工具改为：**

```ts
const refusal = applyTimelineOrRefuse(context, toolCallId, operation);
if (refusal) {
  // add_to_track / compose_storyboard: 清理本次自建的空轨（见下）
  return toolErrorResponse(refusal);
}
```

- `moveClip.ts:58`、`trimClip.ts:78`、`resizeClip.ts:57`、`deleteClip.ts:31`：直接替换，被拒后不再进入后面的 `success:true` 结果构造。
- `addToTrack.ts:189`：在自动建轨（`:137-155`）时记录 `let autoCreatedTrackId: string | null = null`；守卫被拒时若 `autoCreatedTrackId` 非空，从 `context.timelineState.tracks` 移除该轨道，再 `return toolErrorResponse(refusal)`，保证取消/拒绝不留界面上不存在的空轨。
- `composeStoryboard.ts:163`：
  1. 循环内**先只构造** `allOperations` 与 `skipped`，不要在循环内即时 `updateTimeline`；同时记录本条新轨 `isNew`。
  2. 若没有任何可应用场景，沿用现有 `:167-179` 的整失败返回（不带 `operations`）。
  3. 进入应用前先检查 `context.abortSignal?.aborted`（直接返回 `cancelled` 拒绝，不 push 新轨、不写任何 op）；再对整批 `allOperations` 用 `validateOperationTargets` 做一次前置校验（与 `OperationApplier.applyBatch` 的「整批或全无」语义一致，`OperationApplier.ts:245-262`），任一不合法 → 整批拒绝，不新建轨、不带 `operations`。
  4. 整批合法后，先 `if (isNew) ...push(track)` 再逐条 `applyTimelineOrRefuse`；守卫生成的拒绝结果若发生在中途（同步循环内理论不可达，防御性）**返回失败且不携带 `operations`**（前端 `AgentEventRouter.ts:297-313` 不看 `success` 就会应用 `operations`），并如实输出 `applied_count`/`failed`；若新轨上一个片段都没写进去则移除该轨。
  5. 只有全部应用成功才返回现有 `success:true` 结果（含 `operations` 数组，供 `AgentEventRouter` 批处理）。
- `addSubtitles.ts:559-565` 与 `clipEffectsTools.ts:116-123`：**不动**（已是正确参照）。

**3）测试（必做，否则被误判回归）：**

- 更新 6 个桩为返回 `{ applied: true as const }` 的 `vi.fn`（见 R1.3(1) 完整清单）。
- 把 §2.1 的 B1/B2 从「断言缺陷」翻转为期望行为：`success:false`、`error_code`（`cancelled`/`timeline_apply_refused`/`locked-track` 等映射）、`operations.size===0`、`timelineState` 不变、`error_details.failure_class` 存在；移入 `src/lib/video-editing-agent/__tests__/` 默认测试集（文件带 `@vitest-environment node`）。
- 新增 `compose_storyboard` 取消场景：返回 `success:false`、结果不含 `operations`、不留空轨。
- 新增 Bug A 的 hook 测试（A1–A4 翻转为期望行为）：移入 `src/components/video/hooks/__tests__/`，默认 jsdom 环境。

### R4. 给 Subtask #1 的验收核对清单

1. Bug A 修复后重跑 A1–A4：`materials` / `uiState.timelineCurrentState` / `uiState.timelineCurrentTime` 全部保留，`scriptSegments` 为最新；捕获的旧 `handleScriptGenerated` / `handleUpdateSegments` 同样生效；文档期间改动的 `markdownContent` 不被旧值覆盖。
2. 8 个 `updateTimeline` 调用点在修复后**全部**读取回执（6 处改造 + 2 处原样）；`autoFixOverlaps` / `apply_effect` 不纳入。
3. 本地副本拒绝时（取消/锁定/越界/找不到）六个工具都 `success:false`、带 `error_code` 与 `error_details.failure_class`、不返回旧的成功载荷、`operations` Map 无该 toolCallId 条目；`add_to_track` 不留下自建空轨；`compose_storyboard` 失败结果不带 `operations`。
4. 既有基线测试（§2.3 的 5 个 agent 文件 + 2 个 hook 文件）在更新 6 个桩后仍全绿；`tsc --noEmit` 通过（含 `ToolErrorResult` 新字段）。
5. 只改 `useScriptGeneration.ts`（Bug A）与 `tools/index.ts` + 6 个工具文件 + 测试文件 + `types.ts` 注释（Bug B）；不触碰 `useVideoChatContentBridge`、`addSubtitles`、`clipEffectsTools`、`agent.ts` 熔断白名单。

**评审结论：报告的问题定位正确、复现有效；按 R1.2 更正复现路径/熔断语义、按 R1.3 补齐漏列证据后，采用 A-方案 1（叠加 `markdownContent` 最新基线与同 tick ref 更新）+ B-方案 1（共享 `applyTimelineOrRefuse` 守卫，`compose_storyboard` 批次前置校验与「失败不带 operations」），可关闭两项缺陷。**

---

## 实施过程发现的方案缺陷

> 实施节点（Subtask #2）按评审 R3 方案落地后补记。只记录与推荐方案不一致或方案未覆盖之处，均已按更正后方式实现。

1. **测试桩返回类型会破坏既有 `mock.calls[0][1]` 的类型推断**（R3 要求统一改为 `vi.fn(() => ({ applied: true as const }))`）：
   零参箭头函数让 `mock.calls` 的元组类型变为 `[]`，`addToTrack.stillGuard.test.ts:89/101`、`serializeMaterial.test.ts:104` 的
   `mock.calls[0][1]` 触发 TS2493 / TS18048 / TS2532（`tsc --noEmit` 新增 6 条错误）。更正：这两个文件改用
   `vi.fn().mockReturnValue({ applied: true as const })`（保留未收窄的调用签名）；其余 4 个测试文件沿用 `vi.fn(() => ({ applied: true as const }))`。

2. **`compose_storyboard` 批次顺序：先校验、后入列**（R3 写的是「整批合法后，先 push(track) 再逐条 apply」）：
   实现改为「整批 `validateOperationTargets` + `findLockedTrackId` 前置校验 → 通过后才 push 新轨 → 逐条 `applyTimelineOrRefuse`」。
   语义与 R3 一致（拒绝时不建轨、不写 op、失败结果不带 `operations`），避免「先 push 再 removeTrack」的来回改本地副本。
   另：R3 建议的批次前置校验对 `add_clip` 只覆盖时间合法性（`validateAddClip` 不查轨存在性），这是 `operationGuards.ts` 的既有语义，未改动。

3. **`add_to_track` 自建空轨清理需记录 `autoCreatedTrackId`**：R3 已要求，实现为变量记录并在守卫返回非 null 时按 id splice 掉该轨；
   同时 `compose_storyboard` 的 `removeTrack` 也覆盖中途拒绝（`appliedCount === 0` 时移除）。

4. **`markdownContent` 取 `base?.markdownContent ?? markdownContent` 的副作用**：按评审 R1.2/R3 定案实现后，脚本生成期间文档被改，
   落盘的 `markdownContent` 是用户最新文本（脚本仍是旧文档生成的结果），两者可能不一致——R3 把这一权衡写成「后续建议记录 generation 元数据」而非本次范围，
   本次保持 R3 写法未改。

---

## 代码评审（Subtask #3，最终评审与提交）

> 评审节点逐条核对 `git status` 中的改动与本文 R3 方案；重跑回归用例与 `tsc --noEmit`；评审中发现并就地修复下面两处问题后提交。

### 1. 逐项核对结论

| 核对项 | 结论 |
| --- | --- |
| Bug A 是否命中根因 | ✅ 三处写回点（`handleGenerateScriptWithConfig` / `handleUpdateSegments` / `handleScriptGenerated`）都以 `latestContentRef` 为基底，`markdownContent` 取 `base?.markdownContent`，写回后同步 ref（同 tick 二次写回）；ref 对象身份稳定，被 `useConvertToScript` / `useVideoUnderstandingScript` 捕获的旧回调也能读到最新值。 |
| Bug B 是否命中根因 | ✅ 共享守卫 `applyTimelineOrRefuse` / `timelineApplyRefusal` 消费 `TimelineApplyReceipt`；6 个工具（`add_to_track` / `move_clip` / `trim_clip` / `resize_clip` / `delete_clip` / `compose_storyboard`）被拒时不再构造 `success:true`；`add_subtitles` / `clipEffectsTools` 两处原已消费回执，未改动；`autoFixOverlaps` / `apply_effect` 既有契约未动。 |
| 回归风险 | ✅ `add_to_track` / `compose_storyboard` 自建空轨在拒绝时移除；`compose_storyboard` 整批前置校验且失败结果不带 `operations`（`AgentEventRouter` 不看 `success` 就批量应用）；`error_details.failure_class` 与顶层 `failureClass` 同步（`agent.ts:606-609` 只读嵌套那份）；`cancelled` / `validation` 走既有的 `expectedClassifiedFailure` 豁免，未改熔断白名单。 |
| 命名 / 风格 / 注释 | ✅ 与既有 `subtitleGuard.ts` / `addSubtitles.ts` 同构；`types.ts` 过时注释已改为「调用方必须检查回执；被拒时不得返回 success:true」；`ToolErrorResult` 补 `reason?` / `error_details?`。 |
| 测试桩 | ✅ 6 个测试文件桩改返回 `{ applied: true as const }`（其中 2 个用 `mockReturnValue` 保留未收窄的调用签名，避免 `mock.calls[0][1]` 触发 TS2493）。 |

### 2. 评审中发现并就地修复的两处问题

1. **`useScriptGeneration.ts` 的 `latestContentRef` 会被自身触发的重渲染冲回旧快照**
   实施方案在渲染体无条件写 `latestContentRef.current = currentContent`。写回后本 hook 自身状态变化（如 `setIsGeneratingScript(false)`）会触发一次重渲染，此时父组件传入的 `currentContent` 仍是旧 prop 引用——无条件赋值会把刚写入的 `updatedContent` 冲掉，同 tick 内的第二次写回（如 `enrichKeywords` 触发的 `handleUpdateSegments`）又退回旧基底。
   修复：仿照 `useVideoChatContentBridge` 的 `seen/contentRef` 模式，仅在 `currentContent !== contentPropRef.current`（父组件传入新的 content 对象）时才同步 ref。
2. **`compose_storyboard` 中途拒绝时未清掉本次已登记的 operation**
   逐条 `applyTimelineOrRefuse` 时前几条成功会经 `agent.ts:140` 写入 `toolContext.operations.set(toolCallId, operation)`（last-wins）。若中途（防御性路径）某条被拒，工具已返回 `success:false`，但 `operations` 里仍留下最后一条已应用的操作，`agent.ts:592-594` 会在 `tool_event_end` 把它作为该 toolCallId 的 operation 下发。修复：拒绝分支先 `context.operations.delete(toolCallId)` 再返回。

### 3. 验证记录（2026-12-15）

- 回归套件：`docs/diagnoses/async-script-timeline-state-sync/repro.config.ts` 断言已翻转为修复后期望行为 → **Test Files 2 passed (2) / Tests 6 passed (6)**（见 `repro-output-after-fix.txt`）。
- 正式回归用例：`timelineApplyReceipt.test.ts`（5 条，node 环境）+ `useScriptGeneration.asyncContent.test.tsx`（4 条，jsdom）+ 6 个测试桩文件 → 全绿。
- `npx tsc --noEmit`：本次改动文件 0 错误（仅剩 `docs/diagnoses/` 两个既有诊断件与 `SkillRouterSettingsPanel.test.tsx` 的既有错误，与本次修复无关）。
- `src/components/video/hooks` 全量 64 files / 560 tests 全绿。
