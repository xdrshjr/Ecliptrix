# 句子级生成状态重载后永久悬挂：`videoScriptStatus` / `aiVideoPromptStatus` 的 `generating` 未被恢复

> 任务：Subtask #0 问题定位与分析（本节点只产出分析报告，不写修复代码，不执行 `git commit`）。
> 报告语言：中文（与任务描述一致）。

## 1. 问题描述

「解说直接生成」链路会在每条 `ScriptSentence` 上落盘三种**相互独立**的生成状态：

| 字段 | 类型（`src/types/index.ts`） | 写入点 |
| --- | --- | --- |
| `aiVideoStatus` | `:335` | `VideoEditingInterface.tsx:1208`（乐观置 `generating`），`:1241` / `:1253` 落 `succeeded` / `failed` |
| `videoScriptStatus` | `:327` | `useNarrationDirectScript.ts:169`（建卡即 `generating`），`enrichNarrationSegments.ts:56/167/170/226/233/236` |
| `aiVideoPromptStatus` | `:338` | `ScriptPanel.tsx:1308`（`generating`），`:1318` / `:1325` 落 `succeeded` / `failed` |

现象：

1. 项目加载时运行了「解说直接生成」，某句处于 `videoScriptStatus: 'generating'` 或 `aiVideoPromptStatus: 'generating'`。
2. 关闭再打开项目（重新载入后，内存里的本地逐句生成回调与轮询均已不存在）。
3. **重新打开后该状态仍是 `generating`，且永远不会退出：**

   - `videoScriptStatus === 'generating'`：`SegmentSentenceList.tsx:83-90` 永远渲染「生成中…」spinner；重试按钮只出现在 `failed` 分支（`:91-106`），所以没有重试入口。
   - `aiVideoPromptStatus === 'generating'`：`sentenceAiVideoPrompt.ts:54` 的 `shouldAutoGeneratePrompt` 永远返回 `false`，自动补提示词的重试被永久跳过。

预期（任务描述）：

- 重载恢复时应把这两种 `'generating'` 一并处置为 `'failed'`（与 `aiVideoStatus` 的处理保持一致）。注释里的理由「本地逐句生成的回调与轮询已不再存在」同样适用于这两个字段。

## 2. 复现步骤

### 2.1 确定性最小复现（已实际执行）

前提：已安装项目依赖（`node_modules` 存在）。在仓库根目录执行：

```powershell
Set-Location 'M:/takoAI/Ecliptrix'
node node_modules/vitest/vitest.mjs run --config docs/diagnoses/sentence-video-status-generating-stuck/repro.config.ts --reporter=verbose --no-color
```

随报告提供的文件：

| 文件 | 用途 |
| --- | --- |
| `repro.test.ts` | 诊断用例：断言「当前错误行为」，证明三种落盘状态的恢复不对称 |
| `repro.config.ts` | 复用根 `vitest.config.ts`，只运行此目录的诊断用例，不改动默认测试集 |
| `repro-output.txt` | 实际执行输出：1 个文件、2 个用例通过（用例通过 = 已复现缺陷） |

复现用例内容：

1. 构造 `saved = { scriptSegments: [{ id, sentences: [ { aiVideoStatus: 'generating' }, { videoScriptStatus: 'generating' }, { aiVideoPromptStatus: 'generating' } ] }] }`（三条独立句子，分别挂一种状态）。
2. 调真实实现 `recoverSentenceVideoGeneration(saved)`。
3. 断言：
   - 第 1 句：`aiVideoStatus` 已被改为 `'failed'`（说明恢复机制存在）。
   - 第 2 句：引用不变、`videoScriptStatus` 仍为 `'generating'`。
   - 第 3 句：引用不变、`aiVideoPromptStatus` 仍为 `'generating'`。
4. 再调真实 `shouldAutoGeneratePrompt({ text: '纸船', aiVideoPromptStatus: 'generating' })` → 返回 `false`，证明该状态会永久阻止自动重试。

`repro-output.txt` 记录：`Tests 2 passed (2)`，`Duration 3.57s`。**这两条用例通过，表示成功复现了当前缺陷，不表示修复已完成。** 修复节点应把这两条断言改为期望行为，并把用例迁入默认测试目录。

### 2.2 界面复现路径（供修复节点端到端复核）

1. 启动桌面开发环境（`desktop/ npm run dev`），创建空视频编辑工程，打开左侧「文案脚本」。
2. 运行「解说直接生成」，输入一段解说、拆分句子并确认写入。此时 `useNarrationDirectScript.ts:169` 给每句即写入 `videoScriptStatus: 'generating'`，卡片「AI 视频脚本」应显示「AI 视频脚本生成中…」。
3. 在富化请求返回之前，**关闭项目**（或直接结束进程，使 `enrichNarrationSegments` 的 `try/finally` 收敛没机会执行）。此刻项目已自动保存，磁盘上的 `project_data.scriptSegments[*].sentences[*].videoScriptStatus` 仍是 `'generating'`。
4. 重新打开该项目。
   - 当前行为：卡片仍显示「AI 视频脚本生成中…」spinner，且没有「重新生成」按钮，等待多久都不会变化。
   - 修复后预期：该句变为 `videoScriptStatus: 'failed'`，卡片显示「AI 视频脚本生成失败」+「重新生成」按钮（`SegmentSentenceList.tsx:91-106`）。
5. 另一路 `aiVideoPromptStatus: 'generating'`：TTS 完成后触发 `autoGeneratePromptsForSegment`（`ScriptPanel.tsx:1339-1373`），`generatePromptForSentence` 在 `ScriptPanel.tsx:1307-1310` 把状态置为 `generating`；此时关闭并重开项目，该句后不会再被自动补提示词（`shouldAutoGeneratePrompt` 返回 `false`）。修复后应落为 `failed`，使下次 TTS/自动流程可按需重试。

> 若本地无法跑通 LLM 服务，「解说直接生成」会在富化阶段失败；这不影响复现：只要在富化落地前关闭项目，磁盘上就会留下 `generating`。

## 3. 根因分析（含证据）

### 3.1 主根因：恢复函数只处理了一个状态字段

`src/components/video/projects/recoverSentenceVideoGeneration.ts:1-18`（挂载点：`VideoEditorContainer.tsx:181-182`，在 `getVideoProject` 拿到 `project_data` 后、`setContent` 之前调用）：

```ts
// recoverSentenceVideoGeneration.ts:1
/** 项目重新载入时，本地逐句生成的回调与轮询已不再存在。 */
export function recoverSentenceVideoGeneration<T extends Record<string, unknown>>(saved: T): T {
  ...
  const sentences = segment.sentences.map((sentence: unknown) => {
    if (!sentence || typeof sentence !== 'object' ||
        !('aiVideoStatus' in sentence) || sentence.aiVideoStatus !== 'generating') return sentence;  // :9-10
    interrupted = true;
    return { ...sentence, aiVideoStatus: 'failed' };   // :12
  });
  ...
}
```

- 第 `:10` 行的判断只检查 `aiVideoStatus`，第 `:12` 行也只改写 `aiVideoStatus`。
- 同一 `ScriptSentence` 还落盘了 `videoScriptStatus`（`src/types/index.ts:327`）与 `aiVideoPromptStatus`（`src/types/index.ts:338`）。二者创建时同样会被置成 `generating`：
  - `useNarrationDirectScript.ts:169`：新段每句建卡即写入 `videoScriptStatus: 'generating'`。
  - `ScriptPanel.tsx:1307-1310`：`generatePromptForSentence` 先 `patchSentence(..., { aiVideoPromptStatus: 'generating', ... })`。
- 写盘侧的收敛只存在于**内存中**的异步流程里：`enrichNarrationSegments.ts:176-184` 的 `finally` 会把残留的 `videoScriptStatus === 'generating'` 落为 `failed`；`ScriptPanel.tsx:1316-1328` 在 `generateSentenceAiVideoPrompt` 返回后才把 `aiVideoPromptStatus` 落为 `succeeded` / `failed`。**关闭项目/结束进程会直接中断这些流程，finally 不会跨进程存在**；重载后的恢复只能依赖 `recoverSentenceVideoGeneration`，而它不处理这两个字段 —— 于是生成 `generating` 永久悬挂。

### 3.2 为什么「永久」：两条消费路径都以 `generating` 作为终态分支

1. **UI 渲染永远停在 spinner，且无重试入口** —— `src/components/video/components/SegmentCard/SegmentSentenceList.tsx`：
   - `:83-90`：`if (sentence.videoScriptStatus === 'generating')` → 直接 return `<Spinner /> + videoScriptGenerating` 文案；
   - `:91-106`：只有 `!videoScriptText && sentence.videoScriptStatus === 'failed'` 才渲染失败文案和 `onRegenerateVideoScript` 重试按钮。
   - 只要状态停在 `generating`，`:83` 永远命中，`:91` 永远到不了，因此永远没有重试按钮。

2. **自动重试被状态门槛挡死** —— `src/lib/api/sentenceAiVideoPrompt.ts:52-58`：

   ```ts
   export function shouldAutoGeneratePrompt(sentence: ScriptSentence): boolean {
     if (!sentence || !(sentence.text || '').trim()) return false;
     if (sentence.aiVideoPromptStatus === 'generating') return false;   // :54
     ...
   }
   ```

   调用方 `ScriptPanel.tsx:1344`（`seg.sentences.filter(shouldAutoGeneratePrompt)`）与 `ScriptPanel.tsx:1356`（运行前再检查一次）都会因 `generating` 永远跳过该句。即使 TTS 再次完成、触发 `autoGeneratePromptsForSegment`，也无法重试。

### 3.3 对照：为什么 `aiVideoStatus` 没出这个问题

`aiVideoStatus` 是 `recoverSentenceVideoGeneration.ts:10` 唯一被判断的字段，所以 `VideoEditingInterface.tsx:1208` 写入的 `generating` 会在重载时落到 `'failed'`，卡片 `SentenceRowActions`（`SegmentSentenceList.tsx:191-229`）即恢复正常按钮。「同一类瞬时状态，只修了一个字段」正是缺陷的不对称之处。

### 3.4 复现输出证据

`docs/diagnoses/sentence-video-status-generating-stuck/repro-output.txt`：

```text
✓ recoverSentenceVideoGeneration — 三种落盘 generating 状态的恢复 > 只把 aiVideoStatus 处置为 failed；videoScriptStatus / aiVideoPromptStatus 仍是 generating 5ms
✓ recoverSentenceVideoGeneration — 三种落盘 generating 状态的恢复 > 挂在 generating 的 aiVideoPromptStatus 使 shouldAutoGeneratePrompt 永远跳过重试 1ms
Test Files  1 passed (1)
     Tests  2 passed (2)
```

现有默认测试 `src/components/video/projects/__tests__/recoverSentenceVideoGeneration.test.ts:8-11` 只用了 `aiVideoStatus: 'generating'` 的单一句子做夹具，**从未覆盖另外两种字段**，所以该缺陷没有被测试捕获。

### 3.5 环境与基线

- 调查日期：2026-12-15；Windows；Node.js + Vitest 4.1.5。
- 仓库 HEAD：`a437cc6e67a78fcab9db6dcd5497f67649a8a6bf`。
- 已阅读 `CLAUDE.md`、`README.md`（摘要）、`.claude-index/index.md`（Feature Map / 对应模块节）。
- 工作区开始时有未提交改动 `src/components/video/VideoEditingInterface.tsx`（MODIFIED）；本节点**未修改任何产品源码**，只是新增了 `docs/diagnoses/sentence-video-status-generating-stuck/` 下的诊断文件，不会动既有改动。
- 未启动 Electron 端到端会话；复现基于仓库真实实现（失败路径是确定性的纯函数，不依赖 LLM / TTS 服务）。

### 3.6 评审补充证据与修正（Subtask #1 复核）

复核基线：当前仓库 HEAD `a9d27b9b00b627ee697dc1d25f4d1d21e9850e9e`（报告写作时为 `a437cc6e…`，之后仅新增一条与此缺陷无关的 playback 提交；本文所有行号在现 HEAD 上逐条重新核对一致）。`repro.config.ts` 的诊断用例已在当前工作区实跑复现：`Tests 2 passed (2)`，默认测试 `recoverSentenceVideoGeneration.test.ts` 亦 2 passed。

**（1）`generating` 确实会被落盘（补「可达性」证据链）**

- 自动保存仅在最后一次 content 变化后 800ms 防抖写入：`useProjectAutosave.ts:38`（`IDLE_DEBOUNCE_MS = 800`）、`:156`（`updateVideoProject(pid, { project_data: payload })`）。
- 关闭/卸载项目时还有一次 unmount flush：`useProjectAutosave.ts:306-324`（`saveLatestIfDirty.current(pid)`），它保存的是 `contentRef.current` 里的最新 content——若此刻句子上仍是 `generating`，就按 `generating` 写回服务端。
- 等待时间远大于 800ms：`videoScriptStatus` 的富化是并发 2 的逐句 LLM 调用（`enrichNarrationSegments.ts:25`、`:124-135`）；`aiVideoPromptStatus` 的 `polishPrompt` 客户端超时 35s（`promptPolish.ts:54`）。在 LLM 返回前关闭项目，磁盘上就会留下 `generating`。
- 注意：`useProjectAutosave.ts:261-269` 的 hydrate-baseline 逻辑会把「重新载入后的首帧」视为已保存基线、不再回写；所以修复后重载得到的 `failed` 只在内存生效，磁盘上的 `generating` 要等下一次真实改动才被覆盖。但这不构成缺陷：每次重载都会再次运行 `recoverSentenceVideoGeneration`（`VideoEditorContainer.tsx:181-182`），UI 每次都是 `failed`，修复无需额外做数据迁移。

**（2）`recoverSentenceVideoGeneration` 是重载路径上唯一的句子状态修复点（排除替代解释）**

- 挂载点：`VideoEditorContainer.tsx:180-182` → `recoverSentenceVideoGeneration(repairProjectMaterials(withTimelineRecoveryBackup(persisted, hydration)))`，在 `setContent(hydrated)`（`:201`）之前。
- `normaliseProjectDataForSave`（`videoProjects.ts:262-306`）只剥内联缩略图和 `uiState` 瞬时布尔，不触碰 `scriptSegments`。
- `hydrateTimelineFromProjectData` 只处理 `uiState.currentTimelineState`（`hydrateTimeline.ts:107-146`）；`repairProjectMaterials` 只处理 `materials`（`VideoEditorContainer.tsx:70-80`）；`withTimelineRecoveryBackup` 只处理时间轴备份（`hydrateTimeline.ts:163-177`）。
- 全仓 grep `recoverSentenceVideoGeneration` 只有 `VideoEditorContainer.tsx` 一处调用；没有任何在重载时自动重跑 `enrichNarrationSegments` / `autoGeneratePromptsForSegment` 的 effect。
- 结论：报告「无其他重载自愈路径」成立，不存在能绕过该函数把状态改回 `failed` 的替代机制。

**（3）「永久」的两条消费路径（复核成立，补充精确边界）**

- `videoScriptStatus === 'generating'`：`SegmentSentenceList.tsx:83-90` 的 spinner 分支没有 `onClick` 编辑入口，`:91-106` 的「重新生成」只在 `!videoScriptText && === 'failed'` 时渲染。重试按钮的接线完整：`ScriptPanel.tsx:1600`（`onRegenerateVideoScript`）← `VideoEditingInterface.tsx:2255` ← `handleRegenerateVideoScript`（`:1159-1169`）→ `regenerateNarrationVideoScript`（`enrichNarrationSegments.ts:200-238`）。所以只要状态落到 `failed`，重试入口立即可用。
- 用户仍有两条「旁路」：行尾编辑按钮不受状态限制（`SegmentSentenceList.tsx:199-207`），保存编辑会把 `videoScriptStatus` 置 `succeeded`（`ScriptPanel.tsx:655-661`）；删除句子也可绕开。报告 §4 已将其记为「严重级别：中」的理由，这里补充精确行号。
- `aiVideoPromptStatus === 'generating'`：报告说它「永久跳过自动重试」成立，但要修正一句——不是完全没有入口：`AiVideoModal` 的手动「生成提示词」按钮走 `ScriptPanel.tsx:1928-1946` 的 `onGeneratePrompt` → `generatePromptForSentence`，不经 `shouldAutoGeneratePrompt` 门槛，用户手动仍可重试并覆盖状态。真正被挡死的是 TTS 完成后的自动补全：`ScriptPanel.tsx:1383`（`onVoiceReady`）→ `autoGeneratePromptsForSegment`（`:1344`、`:1356` 两处调用 `shouldAutoGeneratePrompt`，在 `sentenceAiVideoPrompt.ts:54` 因 `generating` 返回 `false`）。这不影响根因判定与验收标准（重载应落 `failed`），只影响影响面描述的精确度。

**（4）「新回归」排查（方案 A 的边界条件清单，供修复节点逐条满足）**

1. **逐字段独立、允许同一句多字段同时改写**：三种状态是同一 `ScriptSentence` 上相互独立的可选字段（`types/index.ts:327/335/338`）。解说直造句先 `videoScriptStatus: 'generating'`（`useNarrationDirectScript.ts:169`），TTS 完成后又会 `aiVideoPromptStatus: 'generating'`（`ScriptPanel.tsx:1307-1310`），因此可能同句多字段同时为 `generating`；不能用 if/else 互斥，也不能改一个字段就提前 return。
2. **不得沿用 `'aiVideoStatus' in sentence` 的单一守卫**：常规链路句没有 `videoScriptStatus`（`types/index.ts:325` 注释：是否存在即「解说直接生成句」判别位）。必须对三个字段分别做 `=== 'generating'` 判断，缺失/undefined 视为无需处理且**不得凭空新增字段**。
3. **只改 `'generating'` 这个字面值**：`idle` / `succeeded` / `failed` / undefined 一律原样保留。
4. **不可变性与引用稳定**：不得原地修改 `saved` 或句子对象（默认测试 `recoverSentenceVideoGeneration.test.ts:20` 断言原 `saved` 仍为 `generating`）；无任何改动时整体必须返回同一引用（`recoverSentenceVideoGeneration.test.ts:23-27` 的 `toBe(saved)`）。
5. **输入健壮性保持**：`scriptSegments` 非数组（`:3`）、segment 为空或无 `sentences` 数组（`:6`）、句子为空或非对象（`:9`）都原样返回。
6. **不写 `videoScriptError` / `aiVideoPromptError`**：恢复层不应伪造错误原因；`SegmentSentenceList.tsx:91-106` 的失败分支不读 `videoScriptError`，`aiVideoPromptError` 只在手动生成提示词失败后读（`ScriptPanel.tsx:1939`，那一次流程会自行覆盖），不写 error 不影响 UI，也无回归。
7. **可接受边界**：若某句同时有非空 `videoScript` 文本与 `generating` 状态（理论边界），恢复为 `failed` 后 `SegmentSentenceList.tsx:91` 的 `!videoScriptText` 为假，走 `:107-114` 的文本渲染分支——不再有 spinner，也不显示重试，属可接受降级，不构成回归。
8. **无并发/竞态**：`recoverSentenceVideoGeneration` 是纯同步函数，在首次 `setContent` 前调用；关闭项目后旧实例在途富化的写回落在已卸载组件上（无效），重开项目由 `key={projectId}`（`Container.tsx:151`、`VideoEditorContainer.tsx:354`）重挂载并重新执行恢复。
9. **不波及无关路径**：方案 A 只改该纯函数（唯一调用点在 `VideoEditorContainer.tsx:181`），不动 UI、`shouldAutoGeneratePrompt`、`enrichNarrationSegments`、`normaliseProjectDataForSave`，因此不改变未中断项目的行为，也不影响时间轴/素材恢复的既有测试（`VideoEditorContainer.recoveryBackup.test.ts:24-35` 只钉住 repair/backup 在 setContent 前的顺序，恢复函数的包裹位置不变）。

**（5）对候选方案表的两点修正**

- 方案 B「try/finally 加固」在 `enrichNarrationSegments.ts:176-184` **已经存在**（`:179-183` 的 finally 收敛）；它只能在同一个活进程内生效，项目被关/进程被杀时不会执行，所以 B 不是「再加固一下」的可选补丁，而是无法覆盖本 bug 的路径。维持不推荐。
- 方案 C（让 UI 对 `generating` 也放重试 / 让 `shouldAutoGeneratePrompt` 对 `generating` 放行）会破坏 `generating` =「本地任务在跑」的约定：正常生成期间用户也能点重试，造成并发重复请求；且需要引入「多久算卡死」的判定。维持不推荐。

## 4. 影响面

- **受影响的用户/场景**：「解说直接生成」链路中，在逐句富化（`videoScriptStatus`）或 AI 视频提示词生成（`aiVideoPromptStatus`）进行中关闭/重开项目的用户。任一步被中断且磁盘已保存时都会命中。
- **受影响的功能**：
  - 左侧「文案脚本」卡片中，被悬挂的句子永久显示「AI 视频脚本生成中…」spinner；无「重新生成」入口，用户无法手动恢复（`SegmentSentenceList.tsx:83-90`）。
  - 「AI 视频提示词」自动补全对悬挂句永久跳过（`sentenceAiVideoPrompt.ts:54`）；仅剩 `AiVideoModal` 的手动「生成提示词」按钮（`ScriptPanel.tsx:1928-1946`，不经该门槛）可绕开（见 §3.6(3)）。
- **数据层面**：
  - `videoScriptStatus` 一旦写盘为 `generating`，由于重新打开不会改变它，只要不改项目数据，它会**持久残留在 `project_data` 中**（随后续 autosave 反复写回）。
  - 三种状态字段相互独立，`aiVideoStatus` 的恢复逻辑不影响另两种。
- **不受影响**：脚本正文 `text` / `narration` / `videoScript` 内容、已生成的视频素材与 `linkedMaterialId`、时间轴数据均不会被破坏（恢复函数只改状态字段，且非 `generating` 的句子保持原引用）。
- **严重级别**：中（UI 状态永久错乱 + 无重试入口，但用户仍可手动编辑/删除句子绕开，且不丢数据）。

## 5. 候选修复方案（对比表）

| 方案 | 做法 | 侵入性 | 风险 | 工作量 | 评价 |
| --- | --- | --- | --- | --- | --- |
| **A（推荐）** | 在 `recoverSentenceVideoGeneration.ts` 中，把判断条件扩展到三个字段：任一字段为 `'generating'` 即把该字段落为 `'failed'`（仅改真正处于 `generating` 的字段，保留其他字段原样；沿用现有的引用不变优化） | 极低（单文件、~6 行） | 低：纯函数、无副作用；只影响重载恢复路径 | 小（~15 分钟 + 测试） | 与任务期望完全一致，与 `aiVideoStatus` 现状一致 |
| B | 在 `enrichNarrationSegments` / `ScriptPanel` 的异步流程中加固 `try/finally` + 超时兜底，确保关闭前尽量落 `failed` | 中 | 中：`enrichNarrationSegments.ts:176-184` 的 `finally` 收敛**已经存在**，只对活进程有效；关项目/杀进程时不会执行，无法根治 | 中 | 只能减轻，不能修好「重载后悬挂」，不解决本 bug |
| C | 修改 UI：在 `SegmentSentenceList.tsx` 对 `generating` 也提供重试按钮（或 `sentenceAiVideoPrompt.ts` 对长期 `generating` 放行） | 中 | 中：语义变复杂，需引入「多久算卡死」的判定；改变了「generating 表示正在跑」的约定 | 中 | 治标不治本，会把真正的瞬时 `generating` 也误判 |

## 6. 推荐修复方案

**推荐方案 A**：在 `recoverSentenceVideoGeneration` 的恢复映射中，对 `videoScriptStatus` 与 `aiVideoPromptStatus` 做与 `aiVideoStatus` 完全一致的处置。

理由：
1. **单一根因点**：缺陷本质是「重载恢复函数漏处理两个同构的落盘状态」，在唯一恢复入口补齐三字段即可。注释「本地逐句生成的回调与轮询已不再存在」对三个字段同样成立（`useNarrationDirectScript` / `enrichNarrationSegments` / `ScriptPanel` 的异步流程都不在重载后的进程里）。
2. **满足验收标准**：带 `videoScriptStatus` / `aiVideoPromptStatus = 'generating'` 的已保存项目重新打开后变 `failed` → `SegmentSentenceList.tsx:91-106` 自动显示「重新生成」；`shouldAutoGeneratePrompt` 不再被 `generating` 挡死。
3. **最小破坏面**：只改一个纯函数、只影响重载恢复路径；非 `generating` 句子沿用引用不变（保留现有「无中断项目保持原引用」测试的语义）。
4. **实现提示（供修复节点参考，本节点不落代码）**：
   - 对每个句子逐个字段检查：收集需要改写的字段补丁（`aiVideoStatus` / `videoScriptStatus` / `aiVideoPromptStatus` 各自独立判断 `=== 'generating'`），只有真的改动了才 `{ ...sentence, ...patch }` 并标记 `interrupted`；没有任何字段改动时返回原句子引用。
   - 只改状态字段，不改 `videoScriptError` / `aiVideoPromptError`（恢复层不应伪造错误原因；若修复节点希望与 `enrichNarrationSegments` 的失败信息一致，可自行评估，不是本 bug 必需）。
   - 同步把 `src/components/video/projects/__tests__/recoverSentenceVideoGeneration.test.ts` 的夹具扩展到三种字段（验收标准明确要求补测试覆盖三种状态字段），并把 `docs/diagnoses/.../repro.test.ts` 的断言翻转为期望行为。
5. **不建议**顺手改 UI 或改成 B/C：B 无法在进程结束后生效，C 改变 `generating` 语义，均超出本 bug 的最小修复边界。

## 评审结论（Review Verdict）

**最终推荐修复：方案 A** —— 只修改 `src/components/video/projects/recoverSentenceVideoGeneration.ts` 这一个纯函数，把重载恢复从「仅处置 `aiVideoStatus === 'generating'`」扩展为「对 `aiVideoStatus` / `videoScriptStatus` / `aiVideoPromptStatus` 三个字段各自独立地做 `=== 'generating'` 检查并置为 `'failed'`」。

### 为什么是方案 A（证据链已闭合）

1. **故障路径真实可达**：自动保存防抖 800ms（`useProjectAutosave.ts:38`、`:156`），关闭/卸载还会 unmount flush（`:306-324`）把当前 content 写回；LLM 富化（并发 2 逐句）与 `polishPrompt`（35s 超时，`promptPolish.ts:54`）耗时远超 800ms，关闭项目时磁盘上确实会留下 `generating`。
2. **恢复点唯一**：`recoverSentenceVideoGeneration` 只在 `VideoEditorContainer.tsx:181-182` 被调用（`setContent` 之前）；`normaliseProjectDataForSave`（`videoProjects.ts:262-306`）、`hydrateTimelineFromProjectData`（`hydrateTimeline.ts:107-146`）、`repairProjectMaterials`（`VideoEditorContainer.tsx:70-80`）都不触碰 `scriptSegments[*].sentences[*]` 的这三个状态字段；也没有任何重载时自动重跑富化/补提示词的 effect。因此不存在能自愈的替代路径。
3. **症状解释完整**：`videoScriptStatus === 'generating'` 在 `SegmentSentenceList.tsx:83-90` 永远命中 spinner 分支，重试按钮只在 `:91-106` 的 `failed` 分支出现；`aiVideoPromptStatus === 'generating'` 在 `sentenceAiVideoPrompt.ts:54` 让 `shouldAutoGeneratePrompt` 永远返回 `false`，TTS 完成后的自动补全（`ScriptPanel.tsx:1344`、`:1356`）永久跳过该句。只要重载时落到 `failed`，这两条消费路径都立即恢复正常（重试按钮接线完整：`SegmentSentenceList.tsx:95-103` → `ScriptPanel.tsx:1600` → `VideoEditingInterface.tsx:2255` → `handleRegenerateVideoScript`）。
4. **对照成立**：`aiVideoStatus` 之所以没坏，正是因为它被 `recoverSentenceVideoGeneration.ts:10` 单独判断；缺陷就是同一类瞬态状态漏了两个同构字段。

### 对方案 B / C 的否决理由

- **B（异步流程加 try/finally 或超时兜底）**：`enrichNarrationSegments.ts:176-184` 的 finally 收敛已经存在，只对活进程有效；项目关闭/进程退出时不会执行，覆盖不到本 bug 的「重载后悬挂」。
- **C（改 UI 对 generating 也给重试 / 让 `shouldAutoGeneratePrompt` 放行 generating）**：会破坏「`generating` = 本地任务正在跑」的约定，正常生成期间也会出现可点击的重试，可能造成并发重复请求；且需引入「多久算卡死」的判定。治标不治本。

### 修复节点的硬性边界（来自 §3.6(4) 的回归排查）

- 三字段**独立**逐字段判断，允许同句多字段同时为 `generating` 并各自改写成 `failed`；不可用 if/else 互斥。
- 不得用 `'aiVideoStatus' in sentence` 作为唯一守卫；缺失字段（常规链路句、`types/index.ts:325`）保持 undefined，不得凭空新增字段。
- 只改字面量 `'generating'`；`idle` / `succeeded` / `failed` / undefined 原样保留。
- 保持不可变：不得原地修改 `saved`（既有测试 `recoverSentenceVideoGeneration.test.ts:20`）；无任何改动时返回同一引用（`:23-27` 的 `toBe(saved)`）。
- 保持 `scriptSegments` 非数组、segment 无 `sentences`、句子为空等输入边界的原样返回（`:3`、`:6`、`:9`）。
- 不写 `videoScriptError` / `aiVideoPromptError`（恢复层不伪造错误原因，UI 失败分支不依赖它）。
- 不在本次修复中改 UI、`shouldAutoGeneratePrompt`、`enrichNarrationSegments`、`normaliseProjectDataForSave`。

### 验收标准复核（对应任务 Acceptance criteria）

- 带 `videoScriptStatus` / `aiVideoPromptStatus = 'generating'` 的已保存项目重新打开后变 `'failed'`：由 `recoverSentenceVideoGeneration.ts:181-182` 挂载点自动完成；`videoScriptStatus: 'failed'`（且无 `videoScript` 文本）时 `SegmentSentenceList.tsx:91-106` 显示「AI 视频脚本生成失败」+「重新生成」按钮。
- 补测试覆盖三种状态字段：修复节点须把 `src/components/video/projects/__tests__/recoverSentenceVideoGeneration.test.ts` 的夹具扩展到 `aiVideoStatus` / `videoScriptStatus` / `aiVideoPromptStatus` 三种字段（含同句多字段同时 `generating` 的用例），并将 `docs/diagnoses/.../repro.test.ts` 的断言翻转为期望行为（重载后三字段均为 `failed`）。
- 本节点（评审）只修改了 `analysis.md`，未改动产品源码、未执行 `git commit`。

**结论：维持方案 A 为唯一推荐修复方案，证据链完整、无遗漏边界，可进入下一节点实施修复。**
