# 诊断报告：导出按钮门禁与 hasVisualSpan 口径不一致（纯音频 / 全隐藏轨仍可点）

- **Bug slug**: `export-gate-ignores-hasvisualspan`
- **节点**: Subtask #0 — Bug Localization & Analysis
- **日期**: 2026-12-15
- **基线提交**: `c24fcebe`（`fix: 修复剪切/水印弹窗空格键播放暂停闭包过期，剪切导出不再把预览源写入 localResolvedUrl`）
- **本节点约束**: 只做定位与分析；不写修复代码、不 `git commit`。复现用的临时 vitest 文件已运行后删除。

---

## 一、问题描述（Problem description）

顶栏「导出视频」按钮的启用/禁用门禁与真正的导出可行性判定用了**两套口径**：

- 按钮门禁（`useEditorExportWiring.hasExportableItem`）只看「任意轨道是否有 item」；
- 导出计划（`videoExportItems.planVideoExport`）看的是同一套预览渲染规则 `collectRenderSpans(...)` 得到的渲染片段里有没有**画面片段**（`hasVisualSpan`：`kind === 'video' | 'image'`）。

结果是：当时间轴上**存在 item 但没有任何可见画面**时（最典型是**只有音频轨**，或**音频轨 + 一条被隐藏的视频轨**），顶栏导出按钮显示为可点击，用户点下去后 `useVideoExport.handleExport` 立刻以 `nothing-visible` 拒绝并弹 toast「时间轴上没有可导出的画面，请先添加视频或图片」。

用户期望：按钮在该状态下直接**禁用并给出原因提示**（同一 `hasVisualSpan` 口径），而不是「点了才报错」。

---

## 二、复现步骤（Reproduction steps）

### 方式 A：界面手工复现（最直接）

1. 启动应用（`npm run dev`，或桌面端 `npm run dev`），打开任意一个视频编辑项目。
2. 清空/忽略已有视频轨，只保留一条**音频轨**：把一段 TTS 配音或一个音频素材拖到音频轨（或直接新增一个纯音频项目时间轴）。
   - 等价变体：保留一条视频轨 + 一条音频轨，然后点击视频轨的「隐藏」（轨道 `isVisible === false`）。
   - 另一种等价变体：只有字幕轨（有文字的字幕 item），没有任何视频/图片片段。
3. 观察顶栏右侧的「导出视频」按钮：**它是可点击的（未置灰、无 tooltip 说明）**。
4. 点击「导出视频」。
5. **观察**：不会开始导出，而是立刻弹出错误 toast「时间轴上没有可导出的画面，请先添加视频或图片」（`t.videoExport.nothingVisibleToExport`）。
6. 对照：在视频轨拖入一个带有效视频素材的片段后，按钮仍可点且导出成功；把该视频轨隐藏后回到第 3 步状态。

### 方式 B：最小自动复现（vitest，无需浏览器）

在仓库根目录建临时用例 `src/components/video/workbench/__tests__/__tmpExportGateRepro.test.ts`，内容要点：

```ts
import { hasExportableItem } from '../useEditorExportWiring';
import { planVideoExport } from '../../hooks/videoExportItems';
import {
  collectRenderSpans, hasVisualSpan, indexMaterialsById,
} from '../../timeline/infrastructure/renderableTimeline';

const materials = [
  { id: 'v1', type: 'video', name: 'v1' },
  { id: 'a1', type: 'audio', name: 'a1' },
] as unknown as MaterialItem[];

// 音频轨 item：type 'audio'、materialId 'a1'
// 视频轨 item：type 'video'、materialId 'v1'、isVisible 可为 false
const audioOnly = stateOf([audioTrack]);                       // 只有音频轨
const hiddenVideo = stateOf([hiddenVideoTrack, audioTrack]);   // 视频轨 isVisible:false + 音频轨

console.log({
  gate: hasExportableItem(audioOnly),
  plan: planVideoExport(audioOnly.tracks, indexMaterialsById(materials)),
  visual: hasVisualSpan(collectRenderSpans(audioOnly.tracks, indexMaterialsById(materials))),
});
```

运行（仓库根目录，cmd）：

```bat
npx vitest run src/components/video/workbench/__tests__/__tmpExportGateRepro.test.ts
```

**本次实测输出（2026-12-15，`c24fcebe`）**：

```text
audio-only {
  gate: true,
  plan: { status: 'nothing-visible' },
  visual: false,
  kinds: [ 'audio' ]
}

hidden-video {
  gate: true,
  plan: { status: 'nothing-visible' },
  visual: false,
  kinds: [ 'audio' ]
}

video only (control): gate true, plan ready
Test Files  1 passed (1)
     Tests  3 passed (3)
```

三个用例「通过」正说明门禁与导出计划在纯音频 / 全隐藏轨时间轴上**互相矛盾**：门禁 `true`、导出计划 `nothing-visible`、`hasVisualSpan` 为 `false`。

### 基线既有测试（对照）

```bat
npx vitest run src/components/video/workbench/__tests__/useEditorExportWiring.test.ts src/components/video/hooks/__tests__/videoExportItems.test.ts
```

本次实测：2 个文件 16 个用例全部通过（`useEditorExportWiring.test.ts` 6 个、`videoExportItems.test.ts` 10 个）。说明这是现有测试覆盖的盲区，不是新回归。

---

## 三、根因分析（Root cause analysis，含证据）

### 结论

**根因：`hasExportableItem` 的实现只看「任意轨道 `items.length > 0`」，没有复用导出计划 `planVideoExport` 所依赖的渲染片段规则（`collectRenderSpans` → `hasVisualSpan`），导致按钮门禁比真正的导出条件宽得多。** 而且该函数只接收 `timelineState`、根本不接收 `materials`，所以它从签名上就无法判断「item 指向的素材是否存在且是视频/图片还是纯音频」，也看不到轨道的 `isVisible` / `isMuted` 过滤。

### 证据链（按数据流顺序）

#### (1) 按钮门禁：任意轨道有 item 即 `canExport = true`

`src/components/video/workbench/useEditorExportWiring.ts:77-80`：

```ts
/** Whether any track holds at least one item — the export gate. */
export function hasExportableItem(timelineState: TimelineState | null | undefined): boolean {
  return (timelineState?.tracks ?? []).some((track) => (track.items?.length ?? 0) > 0);
}
```

`src/components/video/workbench/useEditorExportWiring.ts:150-159`：

```ts
const canExport = useMemo(() => hasExportableItem(timelineState), [timelineState]);
const exportState: EditorExportState = {
  canExport,
  isExporting: videoExport.isExporting,
  progress: videoExport.exportProgress,
  lastExportOutcome: videoExport.lastExportOutcome,
  disabledReason: !canExport && !videoExport.isExporting
    ? t.workbench.topBar.exportEmpty
    : undefined,
};
```

（注：任务描述引用的位置是 `useEditorExportWiring.ts:75-77,147`；当前磁盘内容因后续提交出现了行号漂移，实际实现位于 `:77-80` 与 `:150`。行为与描述一致。）

顶栏按钮直接消费这个 `canExport` 与 `disabledReason`：

`src/components/video/workbench/EditorTopBar.tsx:123-139`（`ExportButton`）：

```tsx
const { canExport, isExporting, progress, disabledReason } = exportState;
...
<button type="button" className="ws-btn ws-btn--primary" style={{ minWidth: 112 }}
  disabled={isExporting || !canExport} aria-busy={isExporting || undefined}
  title={!canExport && !isExporting ? disabledReason : undefined}
  aria-label={!canExport && !isExporting && disabledReason ? `${copy.exportVideo} — ${disabledReason}` : label}
  onClick={onExport}>
```

即 `canExport === true` 时按钮完全可点，`disabledReason` 为 `undefined`，没有任何提示。

#### (2) 真正的导出可行性：先查缺失素材，再用 `hasVisualSpan(spans)` 判 `nothing-visible`

`src/components/video/hooks/videoExportItems.ts:329-343`：

```ts
export function planVideoExport(
  tracks: readonly Track[],
  materialsById: ReadonlyMap<string, MaterialItem>,
): VideoExportPlan {
  const missing = findClipsWithMissingMaterial(tracks, materialsById);
  if (missing.length > 0) return { status: 'missing-materials', clips: missing };
  const spans = collectRenderSpans(tracks, materialsById);
  if (!hasVisualSpan(spans)) return { status: 'nothing-visible' };
  ...
  return { status: 'ready', ... };
}
```

`hasVisualSpan` 与渲染片段规则在 `src/components/video/timeline/infrastructure/renderableTimeline.ts`：

- `:41-44` `isTrackRendered`：`isVisible === false` 的轨道一律不渲染；音频轨 `isMuted === true` 也不渲染；
- `:83-104` `collectRenderSpans`：逐轨（先过 `isTrackRendered`）逐 item 过滤「时间无效（`startTime < 0`、`duration <= 0`、NaN）」与「无类型片段」；
- `:67-81` `spanKindFor`：字幕轨 → `subtitle`；素材缺失 → `null`；音频轨 → `audio`；图片（`originalMaterialType === 'image'` 或素材 `type === 'image'`）→ `image`；视频素材 → `video`；音频素材放在视频轨上 → `null`；
- `:111-118`：

```ts
function isVisualSpan(span: RenderSpan): boolean {
  return span.kind === 'video' || span.kind === 'image';
}
/** Whether any picture (video or image) renders. */
export function hasVisualSpan(spans: readonly RenderSpan[]): boolean {
  return spans.some(isVisualSpan);
}
```

#### (3) 点击后立即 `nothing-visible` 拒绝并映射为 toast 文案

`src/components/video/hooks/useVideoExport.ts:408-411`（导出快照与计划）：

```ts
const snapshot = structuredClone({ tracks: timelineState.tracks, materials: materials ?? [], aspectRatio });
const materialsById = indexMaterialsById(snapshot.materials);
...
const plan = planVideoExport(snapshot.tracks, materialsById);
```

`:460-467`（非 ready 一律拒绝并 toast）：

```ts
logger.info('导出前检查', { status: plan.status, trackCount: timelineState.tracks.length });
if (plan.status !== 'ready') {
  const message = refusalMessage(plan, t, locale);
  showError(message, 8000);
  recordFailure(message);
  endExportSession(sessionKey, controller);
  return;
}
```

`:145-154` `refusalMessage`：

```ts
function refusalMessage(
  plan: Exclude<VideoExportPlan, { status: 'ready' }>,
  t: Translations,
  locale?: SupportedLocale,
): string {
  if (plan.status === 'nothing-visible') return t.videoExport.nothingVisibleToExport;
  return t.videoExport.missingMaterials
    .replace('{count}', String(plan.clips.length))
    .replace('{names}', formatNameList(plan.clips.map((clip) => clip.name), t, locale));
}
```

（任务描述引用的 `useVideoExport.ts:138` 也是行号漂移；当前「nothing-visible → 文案」映射在 `:150`，拒绝分支在 `:461-467`。）

文案（`src/lib/i18n.ts`）：

- `:11184` `nothingVisibleToExport: '时间轴上没有可导出的画面，请先添加视频或图片'`
- `:13058` `workbench.topBar.exportEmpty: '时间轴为空，先添加素材'`

#### (4) 调用点已同时拿到 `timelineState` 与 `materials`，只是门禁没把它们一起用

`src/components/video/VideoEditingInterface.tsx:2212-2214`：

```ts
const editorExport = useEditorExportWiring({ taskId, projectId, timelineState: currentTimelineState,
  materials: materialManagement.allMaterials, aspectRatioId: workbench.aspectRatioId, workbench, segmentLinks,
  coverDraftChanged: cover.draftChanged, onApplyCoverDraft: () => cover.act('apply') });
```

门禁要按 `hasVisualSpan` 口径计算，必须同时使用 `timelineState.tracks` 与 `materials`（判断 item 对应素材是 video/image/audio 还是缺失）——`materials` 已经作为 `options.materials` 传入 `useEditorExportWiring`，可直接使用，无需新增调用链参数。

### 不一致状态矩阵（实测/代码推断）

| 时间轴状态 | 有任意 item？(`hasExportableItem` 现状) | `hasVisualSpan(spans)` | `planVideoExport` 结果 | 按钮现状 | 期望 |
|---|---|---|---|---|---|
| 空（0 个 item） | 否 | 否 | `nothing-visible` | 禁用，提示「时间轴为空，先添加素材」 | 保持不变 |
| 只有音频轨（TTS 配音/音乐） | **是** | 否（spans 仅 `audio`） | `nothing-visible` | **可点** → 点击后报错 toast | 禁用 + 提示无可见画面 |
| 音频轨 + 全隐藏视频轨（`isVisible:false`） | **是** | 否（隐藏轨不产生 span） | `nothing-visible` | **可点** → 点击后报错 toast | 禁用 + 提示 |
| 只有字幕轨（非空文本） | **是** | 否（`kind:'subtitle'` 非视觉） | `nothing-visible` | **可点** → 点击后报错 toast | 禁用 + 提示 |
| 视频轨 item 但素材缺失（`materialId` 不在素材库） | **是** | 否（缺失素材不产生 span） | `missing-materials` | 可点 → 点击后报错「N 个片段素材已删除…」 | 见「推荐修复」的边界处理 |
| 视频轨 item 时间无效（`duration<=0` / `startTime<0` / NaN） | **是** | 否 | `nothing-visible` | **可点** → 点击后报错 toast | 禁用 + 提示 |
| 音频素材被拖到视频轨（类型不匹配） | **是** | 否（`spanKindFor` 返回 null） | `nothing-visible` | **可点** → 点击后报错 toast | 禁用 + 提示 |
| 图片（`image`）+ 音频 | 是 | 是（`image` 是视觉） | `ready` | 可点 | 可点（保持） |
| 正常视频 / 图片轨 | 是 | 是 | `ready` | 可点 | 可点 |

### 附带发现的测试夹具约束（Subtask #2 必须同步）

现有 `src/components/video/workbench/__tests__/useEditorExportWiring.test.ts:43-52` 的 `timeline(itemCount)` 夹具把 item 造为 `{ id: 'i0' }`（**没有 `materialId`、没有 `duration`**），且 `materials` 固定传 `[]`（`:54-58`）。

> **【评审修正 2026-12-15】** 原文此处曾断言「按方案 A 改造后 `:99-102` 正例会变成 `canExport === false`」。核对 `videoExportItems.ts:300-322` 后该断言**不成立**：`{ id: 'i0' }` 无 `materialId` → `isClipMaterialMissing` 返回 `true` → `findClipsWithMissingMaterial` 先命中，`planVideoExport` 返回 `missing-materials`；而方案 A 的判据是 `plan.status !== 'nothing-visible'`，因此 `canExport` 仍为 `true`，旧正例本来就会保持绿。只有把门禁写成 `plan.status === 'ready'` 或 `hasVisualSpan(collectRenderSpans(...))`（即方案 B 的口径）才会让它变红——那同时会丢掉 ME-02 的「素材已删除」可操作提示，**不应那样做**。见文末「评审结论」。

- `:99-102` `exportable_timeline_has_no_disabled_reason` 在方案 A 下**不会**被旧夹具打破；但该夹具并不代表真正可导出的时间轴（既无合法素材也无有效时长，永远走 `missing-materials` 分支），**仍应**升级为「有效视频/图片 item + 对应 material」的正例，否则它无法证明门禁真的放行了可导出路径。同时必须新增纯音频 / 全隐藏轨 / 字幕-only 等对齐用例。
- `:85-89` 空时间轴仍应保留「时间轴为空，先添加素材」的 `exportEmpty` 文案；不能把所有 disabledReason 都改成 `nothingVisibleToExport`。

---

## 四、影响面（Impact surface）

**受影响的用户/功能**：所有视频编辑项目的**顶栏「导出视频」按钮状态提示**（`VideoEditingInterface` → `EditorTopBar`）。典型场景：

1. **纯配音/TTS 时间轴**：用户只生成了配音并放到音频轨（还没放画面素材）时，导出按钮亮着可点，点下去即 toast 报错；本应直接置灰说明。
2. **隐藏视频轨后调音**：用户把视频轨隐藏起来（`isVisible=false`）只处理音频时，按钮仍可点，点击即报错。
3. **仅字幕轨**：只添加字幕、没有视频/图片时，同样门禁错误地放行。
4. **异常时间轴**：视频轨上只有时长为 0 / 负起始 / 类型不匹配（音频素材在视频轨）的片段时，门禁放行后 toast 报错。

**不受影响**：

- 真正的导出拦截依旧由 `useVideoExport.handleExport` 的 `planVideoExport` 负责（`:411`、`:461-467`），本缺陷只造成**过早可点 + 点击后报错**的体验问题，不会产生错误的导出文件。
- 预览/合成时长链路 (`useTimelineComposition.ts:229`) 与 Agent 质量检查 (`src/lib/video-editing-agent/tools/qualityLint.ts:674`) 也走同一个 `planVideoExport`/`collectRenderSpans`，口径一致，无需改动。
- 缺失素材（ME-02）的「可操作报错」是既有行为，修复时应避免把仅缺失素材的时间轴误标成「时间轴为空」。

---

## 五、候选修复方案（Candidate fixes，对比表）

| # | 方案 | 改动点 | 侵入性 | 风险 | 工作量 | 结论 |
|---|---|---|---|---|---|---|
| A | **复用 `planVideoExport` 作为按钮门禁**：在 `useEditorExportWiring` 里用 `planVideoExport(tracks, indexMaterialsById(materials))` 计算计划；`canExport = plan.status !== 'nothing-visible'`；`disabledReason` 按「是否完全无 item」区分 `t.workbench.topBar.exportEmpty`（空时间轴）与 `t.videoExport.nothingVisibleToExport`（有 item 但无可见画面）。`hasExportableItem` 签名增加 `materials`（或新增内部函数）并按同一计划判定 | 1 个源文件（`useEditorExportWiring.ts`）+ 更新/新增测试；无需新 i18n key（复用已有 `videoExport.nothingVisibleToExport`） | 低：只影响顶栏按钮的 `disabled`/tooltip；导出本身的 `planVideoExport` 拒绝逻辑不变 | 中低：需同步更新 `useEditorExportWiring.test.ts` 的旧夹具；需注意 `materials` 引用变化时 `useMemo` 依赖重算 | **推荐** |
| B | **最小改动：`hasExportableItem(timelineState, materials)` 直接改为 `hasVisualSpan(collectRenderSpans(tracks, indexMaterialsById(materials)))`** | `useEditorExportWiring.ts` 一处 + 测试 | 最低（单函数） | 中：①仅「缺失素材」的时间轴会被判 `false` 并显示「时间轴为空/无可见画面」，覆盖掉原有可操作的「N 个片段素材已删除…」提示；②若项目加载首帧 `materials` 为空而时间轴已有 item，`hasVisualSpan` 可能瞬时为 false 导致按钮闪灰（需 `materialsLoaded` 门控，而 `useEditorExportWiring` 当前没有该信号） | 低 | 可行但边界不如 A 干净 |
| C | **保持按钮可点，仅在点击前把 toast 改为按钮内联提示**（或悬停说明） | `useEditorExportWiring` / `EditorTopBar` | 中 | 高：仍允许点击，用户预期落空；与验收标准「按钮为禁用或带说明」的本意相悖；需设计新提示组件/样式 | 中 | 不推荐 |
| D | **修改 `planVideoExport` 允许纯音频导出** | `videoExportItems.ts` + 后端 | 高 | 高：产品契约是「视频导出必须有画面」（`EXO-06` 已有单测锁定 audio-only 被 `nothingVisibleToExport` 拒绝）；违反既有测试与导出模型 | 高 | 拒绝（方向错误） |

---

## 六、推荐修复（Recommended fix）及理由

**推荐方案 A**：让按钮门禁直接复用导出自己的计划器 `planVideoExport`，保证「按钮可点」与「导出能启动」从此只有一套判断。

### 具体改法（供 Subtask #2 参考，本节点不落代码）

1. `src/components/video/workbench/useEditorExportWiring.ts`：
   - `hasExportableItem(timelineState, materials)` 改为按渲染片段判定（并保留「缺失素材不计入 nothing-visible」的既有可操作拒绝行为），例如：
     ```ts
     export function hasExportableItem(
       timelineState: TimelineState | null | undefined,
       materials: readonly MaterialItem[], // 【评审要求】必填，不给 `= []` 默认值，否则漏传会把音频-only 误判为 missing-materials → canExport=true
     ): boolean {
       const plan = planVideoExport(
         timelineState?.tracks ?? [],
         indexMaterialsById(materials),
       );
       return plan.status !== 'nothing-visible'; // ready 或 missing-materials（后者保留点击后的可操作提示）
     }
     ```
   - 在 hook 内 `useMemo` 计算 `hasExportableItem(timelineState, materials)`（依赖 `timelineState` 与 `materials`）。
   - `disabledReason`：
     - `!canExport && !isExporting` 时：若时间轴**完全没有任何 item** → `t.workbench.topBar.exportEmpty`（保留既有空时间轴文案与测试）；否则 → `t.videoExport.nothingVisibleToExport`（与点击后会弹的 toast 文案一致）。
   - 同步更新 `EditorExportState.disabledReason` 的注释（原注释写「set only for an empty timeline」，修复后不再准确）。
2. `src/components/video/workbench/__tests__/useEditorExportWiring.test.ts`：
   - 修正 `timeline(itemCount)` 夹具为「有效视频/图片 item + 与之匹配的 material」（当前 `{ id: 'i0' }` + `materials: []` 在 `hasVisualSpan` 口径下不是可导出画面）。
   - 新增对齐单测：
     - 只有音频轨（有 audio item、无视觉 span）→ `canExport === false`，`disabledReason === '时间轴上没有可导出的画面，请先添加视频或图片'`；且与 `hasVisualSpan(collectRenderSpans(...)) === false` 一致；
     - 音频轨 + `isVisible:false` 的视频轨 → 同上；
     - 只有字幕轨 → 同上；
     - 正常视频轨 / 图片轨、图片+音频 → `canExport === true`、`disabledReason === undefined`；
     - 空时间轴 → 仍为 `false` + `'时间轴为空，先添加素材'`；
     - 仅缺失素材的时间轴 → 保持 `canExport === true`（点击后由 `useVideoExport` 给出「N 个片段素材已删除」提示，ME-02 不回归）。
   - 可在 `renderableTimeline.test.ts` 或 `useEditorExportWiring.test.ts` 中增加「`hasExportableItem` 与 `hasVisualSpan` 对同一组时间轴输出一致」的表驱动断言，直接满足验收标准。
3. `EditorTopBar.tsx` 无需改动：它已经把 `disabledReason` 同时写入 `disabled`、`title` 与 `aria-label`（`:131-135`）。`t.videoExport.nothingVisibleToExport` 已被 `useVideoExport` 渲染，不是死 key，无需新增 i18n。

### 为什么推荐 A

- **单一事实来源**：`planVideoExport` 是导出拒绝、质量检查、Agent 侧共用的计划器；门禁直接调用它后，按钮状态与点击后的结果不可能再矛盾。
- **不破坏既有行为**：缺失素材（`missing-materials`）仍保持可点 + 可操作 toast，避免把「素材被删」误报成「时间轴为空」；空时间轴文案与既有测试 `export_empty...` 保持兼容。
- **改动小**：仅 `useEditorExportWiring.ts` 一个源文件 + 单测；`VideoEditingInterface.tsx` 已经把 `materials` 传进 hook（`:2212-2214`），无需改调用链。
- **零导出侧风险**：`useVideoExport` / `planVideoExport` / 后端合成均不改动。

### 验收对照（供后续节点）

- [ ] 纯音频 / 全隐藏轨时间轴下顶栏导出按钮为禁用，且 `title` / `aria-label` 带说明（`hasVisualSpan === false`）。
- [ ] 单测覆盖 `hasExportableItem` 与 `hasVisualSpan` 在同一组时间轴上的对齐（音频-only、音频+隐藏视频、字幕-only、纯视频/图片、空时间轴）。
- [ ] 既有导出拒绝路径（`useVideoExport.duration.test.ts` 的 `audio-only → nothingVisibleToExport` 等）保持全绿。

---

## 评审结论

- **评审节点**: Subtask #1 — Senior Review
- **评审日期**: 2026-12-15
- **评审基线**: `c24fcebe`（`git log -1` 复核一致）
- **评审约束**: 只修改本文件，未改源码、未 `git commit`、未开始写修复

### 一、证据链复核（逐条实际读码 + 实跑）

全部引用均已对照当前磁盘重新核验，结论：**核心事实成立，证据链可用；但有一处推论错误和一处实现隐患，已在下文修正。**

| 证据 | 报告引用 | 复核结果 |
|---|---|---|
| 门禁只看「任意轨道有 item」 | `useEditorExportWiring.ts:77-80` | ✅ 一致。`:78-80` 为 `(timelineState?.tracks ?? []).some((track) => (track.items?.length ?? 0) > 0)`，签名不含 `materials` |
| `canExport` 仅依赖 `timelineState` | `useEditorExportWiring.ts:150` | ✅ `useMemo(() => hasExportableItem(timelineState), [timelineState])` |
| `disabledReason` 无条件用 `exportEmpty` | `useEditorExportWiring.ts:156-158` | ✅ 只要 `!canExport` 就给「时间轴为空，先添加素材」，无法区分「空」与「有 item 但无画面」 |
| 顶栏按钮消费 `canExport` / `disabledReason` | `EditorTopBar.tsx:123-139` | ✅ `disabled={isExporting \|\| !canExport}`，`title` 与 `aria-label` 都写入了 `disabledReason` |
| 导出计划用 `hasVisualSpan` | `videoExportItems.ts:329-342` | ✅ 先 `findClipsWithMissingMaterial`，再 `collectRenderSpans`，`!hasVisualSpan(spans)` → `nothing-visible` |
| 渲染口径（隐藏轨/静音音频/无效时间/素材类型） | `renderableTimeline.ts:41-118` | ✅ `isTrackRendered` 过滤 `isVisible===false` 与音频轨 `isMuted===true`；`hasValidTiming` 过滤 `startTime<0 / duration<=0 / NaN`；`spanKindFor` 决定 `video/image/audio/subtitle/null` |
| 点击后映射 toast | `useVideoExport.ts:150, 461-467` | ✅ `nothing-visible` → `t.videoExport.nothingVisibleToExport`，`showError(message, 8000)` |
| 调用点已传 `materials` | `VideoEditingInterface.tsx:2212-2214` | ✅ `materials: materialManagement.allMaterials` |
| 文案 key 与行号 | `i18n.ts:11184` / `:13058` | ✅ 两 key 均存在，且 `nothingVisibleToExport` 有 `useVideoExport:150` 的渲染点（非死 key） |
| 其他 `planVideoExport` 调用点口径 | `useTimelineComposition.ts:229`、`qualityLint.ts:674` | ✅ 预览与 Agent 质量检查都走同一 `collectRenderSpans`/`planVideoExport`，无需改动 |

**实跑复核（2026-12-15，本节点）**：

```bat
npx vitest run src/components/video/workbench/__tests__/useEditorExportWiring.test.ts src/components/video/hooks/__tests__/videoExportItems.test.ts
```

结果：`2 passed (2)`、`16 passed (16)`（`useEditorExportWiring.test.ts` 6 个 + `videoExportItems.test.ts` 10 个），与报告一致。

`git status --short` 确认 `docs/diagnoses/export-gate-ignores-hasvisualspan/` 为未跟踪新增，本节点只改 `analysis.md`。

### 二、发现并已修正的问题

1. **原文「旧夹具正例将变成 `canExport === false`」的推论错误**（已在「附带发现的测试夹具约束」处加注修正）。
   - 旧夹具 `{ id: 'i0' }` 无 `materialId` → `isClipMaterialMissing` (`videoExportItems.ts:300-306`) 返回 `true` → `findClipsWithMissingMaterial` 先于 `hasVisualSpan` 命中 → 计划是 `missing-materials`。
   - 方案 A 判据是 `plan.status !== 'nothing-visible'`，`missing-materials` 仍为 `true`，故旧正例保持绿。
   - 只有在门禁写成 `plan.status === 'ready'` 或直接用 `hasVisualSpan(collectRenderSpans(...))`（方案 B 口径）时，旧正例才会变红——而那会连带吞掉 ME-02「素材已删除」的可操作拒绝提示，**不应采用**。
   - 但旧夹具依然不可信（永远走 `missing-materials`，证明不了可导出路径），Subtask #2 仍应把它升级为「有效视频/图片 item + 对应 material」。

2. **`hasExportableItem` 新增的 `materials` 参数不能给 `= []` 默认值**（已在「具体改法」代码块处加注修正）。
   - 若写成 `materials: readonly MaterialItem[] = []`，任何漏传的调用/测试都会把**音频-only**判成 `missing-materials`（音频 item 也有 `materialId`，`findClipsWithMissingMaterial` 不区分轨道类型，只跳过字幕与隐藏/静音轨）→ `canExport === true`，修复在最常见场景**原地失效**。
   - 必须声明为**必填参数**；hook 内显式传 `materials ?? []`。`hasExportableItem` 仅在 `useEditorExportWiring.ts:150` 与该单测被引用（`workbench/index.ts:15` 只导出 hook，不导出该函数），改签名不会破坏外部调用方。

### 三、反例与替代解释核查（报告遗漏或需明确的边界）

1. **「隐藏封面轨」边界（需明确，不构成回归）**：`validateCoverExport`（`videoExportItems.ts:49-92`）对 `isVisible === false` 的封面轨返回 `hidden`；`useVideoExport` 在 `:420-429` 先弹预检 sheet，用户确认后再继续。若封面轨是**唯一**视觉 span 且被隐藏，则 `plan.status === 'nothing-visible'`：现状是「先出预检 sheet → 确认后 toast 报错」，本身是死胡同；新门禁直接禁用并给出 `nothingVisibleToExport`，与点击结果一致，反而是改进。若还有其他视频/图片轨，`plan` 为 `ready`，门禁仍可点、预检流程不变。✅ 无回归。
2. **「素材未载入 / 首帧 materials 为空」的反例不成立**：`VideoEditorContainer.tsx:163-202` 先 `await getVideoProject` 并 `hydrateTimelineFromProjectData` 后 `setContent`，`VideoEditingInterface` 仅在 `content` 非空后挂载（`key={projectId}`，`:353-360`），而 `useMaterialManagement(taskId, content?.materials || [])`（`VideoEditingInterface.tsx:651`）在挂载时即以持久化素材初始化 `materials`。时间轴与素材同源同帧到达，不存在「只有 timeline 没有 materials」的中间窗口。方案 B 担心的闪灰在本调用链中不成立，但方案 A 仍更优（见第四节）。
3. **「`currentTimelineState` 初始为 null」**：`VideoEditingInterface.tsx:196-198` 从 `content?.uiState?.currentTimelineState ?? null` 初始化；新门禁对 `null` 走 `tracks=[]` → `nothing-visible`，`hasAnyItem=false` → `exportEmpty` 文案，与既有测试 `export_disabled_with_reason_when_timeline_empty` 一致。✅
4. **音频素材被拖到视频轨 / 无效时间 / 字幕-only**：`spanKindFor` (`renderableTimeline.ts:80`) 返回 `null`；`hasValidTiming` 过滤；`subtitle` kind 非视觉。三者都会被新门禁判 `nothing-visible`，与 `planVideoExport` 完全一致。✅
5. **音频轨静音 (`isMuted: true`) 的纯音频时间轴**：`isTrackRendered` 返回 `false` → 无 span → `nothing-visible`，新门禁同样禁用。报告矩阵未列该行，结论同「只有音频轨」。✅
6. **导出中 (`isExporting: true`) 的重算**：`disabledReason` 已由 `!videoExport.isExporting` 门控为 `undefined`，按钮由 `disabled={isExporting || !canExport}` 禁用；新门禁只影响 `canExport` 本身，不影响导出会话状态机。✅
7. **并发 / 异步 / 异常路径**：`planVideoExport` 与 `collectRenderSpans` 都是纯同步函数，不抛异常、无 I/O；门禁在渲染期 `useMemo` 计算，`materials` 引用仅在真实素材变更时变化（`VideoEditingInterface.tsx:653-665` 注释已说明）。无可重入或竞态问题。✅
8. **性能**：`planVideoExport` 在 hook 内每次 `timelineState`/`materials` 变化时执行一次 O(轨道×item)，与预览侧 `useTimelineComposition` 的既有开销同量级，无新增渲染循环。✅
9. **无其他门禁消费方**：全仓 `hasExportableItem` / `canExport`（导出语境）检索仅 `useEditorExportWiring.ts`、`EditorTopBar.tsx` 与对应测试；`CreativeBrainstormingModal` 的 `canExport` 是同名无关字段。✅

### 四、候选修复方案审查

| 方案 | 边界覆盖审查 | 是否最小 | 回归风险 | 评审意见 |
|---|---|---|---|---|
| **A**（`planVideoExport` 作为唯一门禁，`status !== 'nothing-visible'`，空 vs 无画面两种文案） | 覆盖：空时间轴、纯音频、静音音频、全隐藏轨、字幕-only、无效时间、类型不匹配、音频-only + 缺素材（`missing-materials` 保留可点）、隐藏封面 | **是**：只改 `useEditorExportWiring.ts` 一个源文件 + 测试；不改 `useVideoExport`/`planVideoExport`/`EditorTopBar`/调用链 | 低：`EditorExportState.disabledReason` 注释需同步更新（原「set only for an empty timeline」不再准确）；`useMemo` 依赖需加 `materials` | **通过，推荐** |
| B（直接 `hasVisualSpan(collectRenderSpans(...))`） | **缺口**：把「仅缺失素材」的时间轴判为 `false`，覆盖掉可操作的「N 个片段素材已删除」ME-02 提示；与 `planVideoExport` 的优先序不一致 | 改动更少但语义不完整 | 中：ME-02 行为回归；`missing-materials` 与 `nothing-visible` 两状态被压平 | 否决（被 A 严格支配） |
| C（保持可点 + 点击后内联提示） | 不满足验收「按钮为禁用或带说明」的本意；仍需要新 UI | 否 | 高 | 否决 |
| D（允许纯音频导出） | 违反既有 `EXO-06` / `useVideoExport.duration.test.ts:158-162` 锁定的契约 | 否 | 高 | 否决 |

### 五、最终推荐修复（单一方案）

**采用方案 A**，具体落点与必须满足的约束：

1. **`src/components/video/workbench/useEditorExportWiring.ts`**
   - `hasExportableItem(timelineState, materials)`：`materials` 为**必填** `readonly MaterialItem[]`，内部调用 `planVideoExport(timelineState?.tracks ?? [], indexMaterialsById(materials))`，返回 `plan.status !== 'nothing-visible'`。
   - hook 内：`const canExport = useMemo(() => hasExportableItem(timelineState, materials ?? []), [timelineState, materials]);`
   - `disabledReason`：`!canExport && !isExporting` 时，若 `(timelineState?.tracks ?? []).some(track => (track.items?.length ?? 0) > 0)` 为假 → `t.workbench.topBar.exportEmpty`；否则 → `t.videoExport.nothingVisibleToExport`。
   - 同步更新 `EditorExportState.disabledReason` 的 JSDoc（`useEditorExportWiring.ts:50`）。
   - 不新增 i18n key，不改 `EditorTopBar.tsx`、`useVideoExport.ts`、`planVideoExport`。
2. **`src/components/video/workbench/__tests__/useEditorExportWiring.test.ts`**
   - 旧夹具 `timeline(itemCount)` 升级为有效视频 item（含 `materialId` 与 `duration`）+ 对应 `materials`，让既有 `exportable_timeline_has_no_disabled_reason` 真正覆盖 `ready` 路径。
   - 必补用例：纯音频轨、音频轨 + `isVisible:false` 视频轨、静音音频轨、仅字幕轨 → `canExport:false` + `disabledReason === '时间轴上没有可导出的画面，请先添加视频或图片'`；空时间轴 → 仍 `'时间轴为空，先添加素材'`；视频/图片/图片+音频 → `canExport:true`；仅缺失素材 → 保持 `canExport:true`。
   - 表驱动对齐断言：同一组时间轴上 `hasExportableItem(state, materials) === (plan.status !== 'nothing-visible')`，并显式把「仅缺失素材」记为**有意例外**（`hasExportableItem` 为 `true` 而 `hasVisualSpan` 为 `false`，由 ME-02 决定），避免后续误改。
3. **验收复跑清单**：上述两个测试文件 + `useVideoExport.duration.test.ts`（`audio-only → nothingVisibleToExport`）+ `useVideoExport.missingMaterial.test.ts` + `EditorTopBar.test.tsx` 全绿。

**不选其他方案的理由**：A 用导出自己的计划器做门禁，从根上消除「按钮可点 / 点击被拒」的二次判断，且是唯一同时保住 ME-02（缺素材可操作提示）与空时间轴既有文案的最小改动；B 会压平 `missing-materials` 状态并回归 ME-02；C 不满足验收；D 与既有导出契约相反。

### 六、Definition of Done 核对

- [x] 证据链逐条对照当前源码复核，并在 `analysis.md` 中原位修正了一处错误推论与一处参数默认值隐患。
- [x] 补充了反例/替代解释核查（隐藏封面轨、首帧素材载入、null 时间轴、静音轨、导出中、并发/性能、其他门禁消费方）。
- [x] `## 评审结论` 给出且仅给出一个最终推荐修复（方案 A），并附明确理由与拒绝其余方案的理由。
- [x] 未改任何源码、未 `git commit`、未开始写修复。
