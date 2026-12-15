# 时间轴「音画分离」入口接线与历史回滚 — 设计规格（spec）

**Feature slug:** `timeline-detach-audio-entry`
**版本:** **v2**（v1 = 方案设计节点初稿；v2 = 设计评审节点逐节对照当前源码修订，见 `## 评审记录` 与文末 `## 评审结论`）
**状态:** 设计评审完成，**有条件通过**（条件见文末）
**关联:** `docs/plans/local-video-editing-refactor/specs/01-timeline-editing-core.md` §2.4；`docs/plans/ai-and-manual-editing-reliability-r3/spec.md` TL2-01
**日期:** 2026-12-15

---

## 评审记录（Review Notes）

评审对象：本文件 v1。评审方式：逐节对照当前工作树源码核验（`detachAudio.ts`、`timelineSlice.ts`、`HistoryService.ts`、`historySlice.ts`、`TimelineAggregate.ts`、`TimelineItem.tsx`、`Track.tsx`、`TrackContainer.tsx`、`TimelinePanel.tsx`、`ClipContextMenu.tsx`、`store/index.ts`、`localMaterial.ts`、`derivedMaterial.ts`、`i18n.ts`、`storage_service.py`、`storage_router.py`、`storage_models.py` 及既有源码断言型测试）。评审维度：**可行性 / 完整性 / 一致性 / 规模适配**。结论：无 P0；**P1 × 7 已在 v2 正文就地修复**；P2 × 7 记录在案（部分已在正文顺手修正）。

### 问题总表

| ID | 维度 | 严重度 | 摘要 | 处置 |
|---|---|---|---|---|
| R-01 | 完整性 | P1 | `toDetachAudioMaterialInfo(material)` 在 `material` 缺失时回退 `type: 'video'`，会绕过 hasAudio 门控：素材已删除/是图片素材的片段仍可被判定为「有音轨视频」并触发分离 | **已修复 v2**：改为 `resolveDetachAudioTarget(tracks, materials, itemId)`，要求 item 与 material 都存在且 `material.type === 'video'`，否则返回 `null`；`handleDetachAudio` 对 `null` 给 `detachAudioUnavailable` 警告 |
| R-02 | 完整性 | P1 | 菜单层过滤了 `originalMaterialType === 'image'`（`TimelineItem.tsx:833`），但 `detachAudioAction` 的 pre-flight 只查 `type !== 'video'`；图片衍生片段的 `type` 也是 `'video'`，直接调用 action 会为其生成音频条目 | **已修复 v2**：pre-flight 增加 `found.item.originalMaterialType === 'image'` → `{ ok: false, reason: 'not-eligible' }`；补单测 |
| R-03 | 完整性 | P1 | `hasAudio === false` 的静音视频仍显示菜单项；点击后 `detachAudioAction` 返回 `no-material-audio`，而 v1 的 `handleDetachAudio` 只对 `edit-locked` / `track-locked` 弹提示，用户点击后**毫无反馈** | **已修复 v2**：`handleDetachAudio` 对全部 failure reason 映射到既有/新增文案；新增 2 个 i18n key（en/zh，且均有渲染点，满足 dead-key ratchet） |
| R-04 | 完整性 | P1 | 重新上传同一素材（id 稳定）时，若本次 `has_audio` 为 `null`/`undefined`（未探测），`createLocalMaterialFromUpload` 仅「布尔才写」会**保留上一次上传遗留的 `metadata.hasAudio`**，信号变陈旧 | **已修复 v2**：`createLocalMaterialFromUpload` 对非布尔 `has_audio` 显式 `delete metadata.hasAudio`，并补断言 |
| R-05 | 完整性 | P1 | v1 未给 `handleDetachAudio` 本身（item→material→info→action→反馈）任何行为测试，只在 Track 测试里做源码级断言；`TimelinePanel` 因 `jsx: "preserve"` 不可挂载 | **已修复 v2**：把查找逻辑提为纯函数 `resolveDetachAudioTarget`，放 `lib/detachAudioEligibility.ts` 并加单测；`Track.detachAudio.test.tsx` 保留源码级断言 |
| R-06 | 一致性 | P1 | v1 建议把 `handleDetachAudio` 放在「`handleOpenCameraMotion` / `handleAddEffect` 附近」。既有源码断言型测试 `TimelineToolbar.comingSoon.test.ts` 与 `TimelineToolbar.shortcuts.test.ts` 以 `'const handleAddEffect ='` 到 `'const handleAddTransition'` 切片，并断言该切片**不含** `featureComingSoon`；`TimelinePanel.refusalFeedback.test.ts` 以 `'const handleApplyCameraMotion = useCallback('` 到 `'const handleAddEffect = useCallback('` 切片。插入位置不当会污染这些切片 | **已修复 v2**：明确 `handleDetachAudio` 必须定义在 **`handleAddTransition` 之后**（`// Subtitle extraction` 注释之前），不进入上述任何切片 |
| R-07 | 一致性 | P1 | v1 §3 写「不改动 `src/lib/i18n.ts`（复用已有 `effects.labels.detach`）」，但 R-03 需要新文案；同时 `Translations` 接口、`en`、`zh` 三处都要同步改，否则 `npm run type-check` 失败 | **已修复 v2**：§3 文件表新增 i18n 行，`不改动` 清单改为「仅 `TimelineItem.tsx`、`TimelineAggregate.ts`、`ClipContextMenu.tsx`」；§4 列出精确 key |
| R-08 | 一致性 | P2 | `ClipContextMenu` 是**具名导出**（`import { ClipContextMenu } from './ClipContextMenu'`），v1 的测试桩说明未写映射形状 | 已注明：`'./ClipContextMenu': { ClipContextMenu: 桩 }` |
| R-09 | 完整性 | P2 | `derivedMaterial.ts` 的 `STORAGE_METADATA_FIELDS` 不包含 `hasAudio`，派生素材（剪切片/去静音/去水印产物）会继承原素材的 `hasAudio` 信号，可能与新文件实际音轨不符 | 记录为已知限制（不影响本需求可达性：错误信号仅决定动作是否 no-op 还是执行一次可撤销的分离）；后续可在派生时按新文件是否含音轨重写 |
| R-10 | 完整性 | P2 | `rollbackLastAction` 本身无直接单测（仅由 domain-rejected 场景间接覆盖） | v2 在 §6 增加 `historySlice` 的 `rollbackLastAction` 单测（record 后不 capture 即 rollback，断言 redo 分支保留） |
| R-11 | 一致性 | P2 | `detachAudioAction` 返回值从 `void` 改为对象；既有调用者（`editLock.test.ts`、`detachAudio.test.ts`）忽略返回值，TS 对「返值函数赋给 `() => void`」结构兼容 | 已确认无需包装；风险表保留 |
| R-12 | 完整性 | P2 | 后端 `audio_probed = True` 若在 `json.loads` 之前置位，解析异常时会误报 `has_audio: False` 而非 `None` | 明确置位点在 `probe_data = json.loads(probe_result.stdout)` 之后（stream 循环结束处） |
| R-13 | 完整性 | P2 | `video-cover` 封面片段的 `metadata.role === 'video-cover'`，其右键菜单是封面菜单；直接调用 `detachAudioAction` 未排除该 role | 记录为 P2：pre-flight 可直接加 `found.item.metadata?.role === 'video-cover'` → `not-eligible`（如实现时顺手可加，不阻塞验收） |
| R-14 | 规模适配 | P2 | `DetachAudioOutcome.audioItemId` / `targetTrackId` 在 UI 层暂未被消费（v1 已说明成功不弹 toast） | 保持；后续可据此选中/滚动新音频条目 |

> 小结：**无 P0**。7 项 P1 均已改入本版正文；P2 中 R-08/R-10/R-12 已在正文顺手落地，R-09/R-11/R-13/R-14 记录在案。评审结论见文末。

---

## 1. 概述（Overview）

需求：时间轴的「音画分离（抽出音频）」能力在 domain、slice、orchestrated action 三层都已实现并带有测试，但 UI 上没有任何可达入口：`TimelineItem.tsx` 只有在父组件传入 `onDetachAudio` 时才在视频片段右键菜单里渲染「分离音频」菜单项（`const canDetachAudio = !!onDetachAudio && item.type === 'video' && item.audioDetached !== true && !isTrackLocked`），而全仓 `onDetachAudio` 只出现在 `TimelineItem.tsx` 内部——`Track.tsx` 渲染 `<TimelineItem>` 时没有传它，`TrackProps`、`TrackContainerProps`、`TimelinePanel` 也都没有这个字段。store 导出了 `detachAudioAction`（`store/index.ts:39`），但没有任何生产调用点。结果：用户无法触发音画分离。

同时暴露了同一动作的第二处缺陷：`detachAudioAction`（`store/actions/detachAudio.ts:45-68`）的 pre-flight 只检查 `!found || type !== 'video' || audioDetached === true`，**没有检查 `found.track.isLocked`**。锁定轨道上的视频片段会在 domain 层抛 `TrackLockedError`（`TimelineAggregate.ts:405-407`），`timelineSlice.detachAudio` 捕获后返回 `null`（`timelineSlice.ts:347-360`）；而 action 在第 60 行已经 `recordAction('DETACH_AUDIO', { itemId })`，失败分支第 63 行直接 `return`，**既不调用 `captureNextState`，也不撤销刚记录的历史条目**。这条 `previousState` 有值、`nextState` 为 `undefined` 的空条目会污染撤销栈：用户按 Ctrl+Z 得到一个什么也没恢复的步骤，且原来被截断的 redo 分支已经永久丢失。`HistoryService.discardLastAction()`（`HistoryService.ts:154-163`）本就是为这种「空撤销条目」准备的撤回机制（S12 已用于 `captureNextState`），但在失败提前返回路径上没有调用。

本次改动范围小而明确：把 `onDetachAudio` 从 `TimelinePanel`（它持有 live `materials`，可以读到素材音轨信息）沿 `TrackContainer → Track → TimelineItem` 逐层透传，在 `TimelinePanel` 定义一个调用 `detachAudioAction` 的 `handleDetachAudio`（经纯函数 `resolveDetachAudioTarget` 按 live material 构造 `DetachAudioMaterialInfo`），并在 `detachAudioAction` 中补上锁定轨 pre-flight、图片衍生片段排除与失败回滚，使默认路径完全不写历史、防御路径也能撤回刚记录的空条目并恢复 redo 分支。本设计不引入新的交互模型（linkedItemId 联动等 TL2-01 的其余部分明确不在范围内），只让已实现的动作真正可达且历史栈正确。

---

## 2. 技术设计（Technical design）

### 2.1 现状链路（核对过源码）

| 层 | 文件 | 现状 |
|---|---|---|
| 菜单渲染 | `src/components/video/timeline/TimelineItem.tsx:76,233,520-527,828-836` | `canDetachAudio` 要求 `!!onDetachAudio`；菜单项在 `canDetachAudio && item.originalMaterialType !== 'image'` 时才追加；label 用 `t.effects.labels.detach`（en `'Detach audio'` @ i18n:4222 / zh `'分离音频'` @ i18n:8893，i18n 已存在且已被渲染，属于 live key） |
| 列表渲染 | `src/components/video/timeline/Track.tsx:62-86,92-106,688-701` | `TrackProps` 无 `onDetachAudio`，`<TimelineItem>` 未传 |
| 容器 | `src/components/video/timeline/TrackContainer.tsx:26-69,311-329` | `TrackContainerProps` 无 `onDetachAudio`，`<Track>` 未传 |
| 面板 | `src/components/video/timeline/TimelinePanel.tsx:114-141,169-214,1531-1566` | 有 `materials` prop 与 `materialsRef`（:213-214），未创建 detach 处理器 |
| 编排动作 | `src/components/video/timeline/store/actions/detachAudio.ts:45-68` | 返回 `void`；无 `isLocked` pre-flight、无 image 片段检查；`!result` 时直接 return，遗留无 `nextState` 的历史条目 |
| Slice | `src/components/video/timeline/store/slices/timelineSlice.ts:347-360` | `detachAudio(itemId)` 捕获异常返回 `null` |
| 历史 | `src/components/video/timeline/store/slices/historySlice.ts:121-142` | `captureNextState` 在 tracks 未变时调用 `discardLastAction`；无显式回滚方法 |
| 领域 | `src/components/video/timeline/domain/aggregates/TimelineAggregate.ts:396-418` | 锁定源轨抛 `TrackLockedError`；成功时新建/复用音频轨 item，原 item `audioDetached = true` |
| 菜单组件 | `src/components/video/timeline/ClipContextMenu.tsx:5-43` | **具名导出** `ClipContextMenu`，点击时先 `onClose()` 再 `action.run()` |
| 素材信号 | `src/components/video/lib/localMaterial.ts:12-28,115-163` | `StorageUploadResult` 无 `has_audio`；`createLocalMaterialFromUpload` 把 `result.metadata` 写入 `metadata.storageMetadata` |
| 后端探测 | `backend-services/basic-service/app/services/storage_service.py:589-693` | `has_audio` 已由 ffprobe stream 循环算出（仅用于波形触发），未回传 |

### 2.2 目标行为

1. 用户右键点击一条未锁定轨道上、类型为 `video`、尚未 `audioDetached`、且不是图片衍生片段（`originalMaterialType !== 'image'`）的片段 → 弹出 `ClipContextMenu` → 菜单出现「分离音频 / Detach audio」。点击后：
   - 通过 `handleDetachAudio(itemId)` → `resolveDetachAudioTarget(state.tracks, materialsRef.current, itemId)` 查到该片段的 live 素材并构造 `{ type: 'video', hasAudio }`（素材缺失或非 video → 不调用 action，给 `detachAudioUnavailable` 警告）；
   - 调用 `detachAudioAction(...)`，成功时生成独立音频轨条目（同 start/duration/clip 区间与 materialId），原视频条目 `audioDetached = true`，并产生一条可完整撤销/重做的 `DETACH_AUDIO` 历史记录。
2. 锁定轨道上：右键菜单不出现「分离音频」（`canDetachAudio` 已含 `!isTrackLocked`）；即使直接调用 `detachAudioAction`（比如轨道在菜单打开后被锁定、或测试/其他调用者绕过 UI），动作也必须在 `recordAction` 之前返回 `{ ok: false, reason: 'track-locked' }`，**历史条目数不变、`canUndo` 不变、已有的 redo 分支原样保留**。
3. 防御性回滚：若 pre-flight 通过后 domain 仍返回 `null`（拒绝），动作撤销刚落的历史记录（`rollbackLastAction()`）并返回 `{ ok: false, reason: 'domain-rejected' }`，历史栈保持「从未尝试过」的状态。
4. 素材明确无音轨（`hasAudio === false`）时动作 no-op、不写历史；`handleDetachAudio` 必须给出用户可见的警告（`detachAudioNoAudio`），不能静默无反应。素材未探测（`undefined`）时沿用现有语义视为可分离。
5. 图片衍生片段（`originalMaterialType === 'image'`，其 `item.type` 也是 `'video'`）：菜单不显示、action 也拒绝（`not-eligible`）。

### 2.3 逐层接线设计（按实施顺序）

**Step 1 — 历史切片新增 `rollbackLastAction`（`historySlice.ts`）**

在 `HistorySlice` 接口新增：

```ts
/**
 * Withdraw the most recent still-open recordAction() because the mutation
 * failed before captureNextState() — restores the redo branch the add
 * truncated and refreshes canUndo / canRedo. No-op when nothing is open.
 */
rollbackLastAction: () => void;
```

实现（放在 `captureNextState` 之后、`undo` 之前）：

```ts
rollbackLastAction: () => {
  const state = get();
  state._historyService.discardLastAction();
  set({
    canUndo: state._historyService.canUndo(),
    canRedo: state._historyService.canRedo(),
  });
},
```

说明：`discardLastAction()` 内部自带 `_lastAdd === null || _historyIndex !== _history.length - 1` 守卫，未 `recordAction` 或已 capture 过时为 no-op，可安全无条件调用。

**Step 2 — `detachAudioAction` 补 pre-flight 锁定/图片片段检查、返回结构化结果、失败回滚（`store/actions/detachAudio.ts`）**

新增导出类型：

```ts
export type DetachAudioFailureReason =
  | 'no-material-audio' | 'edit-locked' | 'not-found'
  | 'not-eligible' | 'track-locked' | 'domain-rejected';

export type DetachAudioOutcome =
  | { ok: true; audioItemId: string; targetTrackId: string }
  | { ok: false; reason: DetachAudioFailureReason };
```

函数签名为 `detachAudioAction(get, itemId, material): DetachAudioOutcome`，逻辑逐行：

```ts
if (!canDetachAudio(material)) return { ok: false, reason: 'no-material-audio' };
const state = get();
if (isEditLocked(state)) return { ok: false, reason: 'edit-locked' };
const found = state._aggregate.findItem(itemId);
if (!found) return { ok: false, reason: 'not-found' };
if (
  found.item.type !== 'video' ||
  found.item.originalMaterialType === 'image' ||
  found.item.audioDetached === true
) {
  return { ok: false, reason: 'not-eligible' };
}
// NEW: pre-flight the locked source track so we never record an empty entry
if (found.track.isLocked) return { ok: false, reason: 'track-locked' };

state.recordAction('DETACH_AUDIO', { itemId });
const result = state.detachAudio(itemId);
if (!result) {
  // NEW: domain rejected after pre-flight — withdraw the open history entry
  state.rollbackLastAction();
  return { ok: false, reason: 'domain-rejected' };
}
get().autoOrganize();
get().captureNextState();
return { ok: true, audioItemId: result.audioItemId, targetTrackId: result.targetTrackId };
```

说明：
- `originalMaterialType === 'image'` 必须在这里挡住——菜单层只是 UI 过滤（`TimelineItem.tsx:833`），图片衍生片段的 `item.type` 同样是 `'video'`，仅靠 `type !== 'video'` 挡不住（R-02）。
- 既有调用者（`editLock.test.ts:100`、`detachAudio.test.ts`）忽略返回值，不受影响；TS 允许把返回值的函数字面量赋给 `() => void`（R-11）。
- `store/index.ts` 的导出行改为：

```ts
export { detachAudioAction } from './actions/detachAudio';
export type {
  DetachAudioMaterialInfo,
  DetachAudioOutcome,
  DetachAudioFailureReason,
} from './actions/detachAudio';
```

**Step 3 — 素材音轨信号读取与目标解析辅助（新文件 `lib/detachAudioEligibility.ts`）**

`MaterialItem`（`src/types/index.ts:717`）没有强类型 `hasAudio` 字段，但 `metadata` 允许附加键；后端 `storage_service.upload_video_file` 的 ffprobe 已经算出 `has_audio`（只用于波形预生成，未回传）。放两个纯函数：

```ts
import type { MaterialItem } from '@/types';
import type { TimelineItemData } from '../domain/types';
import type { DetachAudioMaterialInfo } from '../store/actions/detachAudio';

/** Read the live material's audio-stream signal; undefined = never probed. */
export function readMaterialHasAudio(material?: MaterialItem | null): boolean | undefined {
  const m = material?.metadata as Record<string, unknown> | undefined;
  if (typeof m?.hasAudio === 'boolean') return m.hasAudio;
  if (typeof m?.has_audio === 'boolean') return m.has_audio;
  const raw = m?.storageMetadata as Record<string, unknown> | undefined;
  if (typeof raw?.has_audio === 'boolean') return raw.has_audio;
  return undefined;
}

export interface DetachAudioTarget {
  itemId: string;
  material: DetachAudioMaterialInfo;
}

/**
 * Resolve a clip id to its action input using the live stores:
 * item must be a real video clip (not an image-derived still) and the live
 * material must exist and be a video material. Any miss → null (no action).
 */
export function resolveDetachAudioTarget(
  tracks: ReadonlyArray<{ items: ReadonlyArray<TimelineItemData> }>,
  materials: ReadonlyArray<MaterialItem>,
  itemId: string,
): DetachAudioTarget | null {
  const item = tracks.flatMap(track => track.items)
    .find(candidate => candidate.id === itemId);
  if (!item || item.type !== 'video' || item.originalMaterialType === 'image') return null;
  if (!item.materialId) return null;
  const material = materials.find(candidate => candidate.id === item.materialId);
  if (!material || material.type !== 'video') return null;
  return { itemId, material: { type: 'video', hasAudio: readMaterialHasAudio(material) } };
}
```

- 与 v1 的 `toDetachAudioMaterialInfo(material)` 相比，不再在素材缺失时回退 `type: 'video'`（R-01）：素材缺失/非视频都返回 `null`，由 UI 给警告，不触达 action。
- 纯函数：不依赖 React，可在 node/jsdom 下直接单测（覆盖 R-05）。

**Step 4 — `TimelinePanel` 创建 `handleDetachAudio` 并传给 `TrackContainer`**

在 `TimelinePanel.tsx` 引入 `detachAudioAction`（从 `./store`，已导出）与 `resolveDetachAudioTarget`（从 `./lib/detachAudioEligibility`）。

**位置约束（R-06）：** 必须定义在 `const handleAddTransition = useCallback(...)` **之后**、`// Subtitle extraction` 注释之前。原因：`TimelineToolbar.comingSoon.test.ts` / `TimelineToolbar.shortcuts.test.ts` 以 `'const handleAddEffect ='` 到 `'const handleAddTransition'` 切片并断言其中不含 `featureComingSoon`，`TimelinePanel.refusalFeedback.test.ts` 以 `'const handleApplyCameraMotion = useCallback('` 到 `'const handleAddEffect = useCallback('` 切片；插在这两个切片之间会污染既有断言。

```ts
const handleDetachAudio = useCallback((itemId: string) => {
  const state = useTimelineStore.getState();
  const target = resolveDetachAudioTarget(state.tracks, materialsRef.current, itemId);
  if (!target) {
    showWarning(t.timeline.messages.detachAudioUnavailable);
    return;
  }
  const outcome = detachAudioAction(
    () => useTimelineStore.getState(), target.itemId, target.material,
  );
  if (outcome.ok) return;
  switch (outcome.reason) {
    case 'edit-locked':
      showWarning(t.timeline.messages.editLockedByAgent);
      break;
    case 'track-locked':
      showWarning(t.timeline.track.trackLocked);
      break;
    case 'no-material-audio':
      showWarning(t.timeline.messages.detachAudioNoAudio);
      break;
    default:
      showWarning(t.timeline.messages.detachAudioUnavailable);
      break;
  }
}, [showWarning, t]);
```

- 直接读 `state.tracks`（`exportToData()` 只是把同一数组序列化），省去每次点击的全量序列化；`materialsRef.current` 保证读到最新素材表而不用每次素材变化重建回调。
- 成功不弹 toast（与 split 等片段操作一致）；**每一种失败原因都有用户可见反馈**（R-03），不再出现「点了没反应」。
- 新增 i18n key（`src/lib/i18n.ts`，R-07）——`Translations` 接口 `timeline.messages`、`en`、`zh` 三处同步：
  - `timeline.messages.detachAudioNoAudio`：en `'This clip has no audio to detach'` / zh `'该片段没有可分离的音轨'`
  - `timeline.messages.detachAudioUnavailable`：en `'Cannot detach audio from this clip'` / zh `'无法从该片段分离音频'`
  - 两者在 `handleDetachAudio` 中都有渲染点，满足 dead-key ratchet（无需改 `I18N_DEAD_CEILING` / baseline）。
- `handleDetachAudio` 无需进入 `TimelinePanelHandle`，只作为 prop 传给下方的 `TrackContainer`：

```tsx
<TrackContainer
  ...
  onOpenCameraMotion={handleOpenCameraMotion}
  onOpenEffects={onOpenEffects}
  onDetachAudio={handleDetachAudio}
  ...
/>
```

**Step 5 — `TrackContainer` 透传**

`TrackContainerProps` 增加 `onDetachAudio?: (itemId: string) => void;`（注释：分离视频片段内嵌音轨到独立音频轨），解构后传入 `<Track ... onDetachAudio={onDetachAudio} />`（渲染点在 `TrackContainer.tsx:313-328`）。

**Step 6 — `Track` 透传**

`TrackProps` 增加同样字段并解构，渲染 `<TimelineItem ... onDetachAudio={onDetachAudio} />`（渲染点在 `Track.tsx:689-700`）。`TimelineItem` 已有 `onDetachAudio?: (itemId: string) => void` prop 与菜单逻辑，**无需修改**。

**Step 7 — 后端上传带出 `has_audio`（让 `hasAudio` 信号真实可用）**

- `backend-services/basic-service/app/services/storage_service.py` (`upload_video_file`)：
  - `:593` 的 `has_audio = False` 保留用于波形触发，另加 `audio_probed = False`；
  - 在 `probe_result.returncode == 0` 分支、**`probe_data = json.loads(probe_result.stdout)` 之后**（stream 循环结束处）置 `audio_probed = True`（R-12：若 json 解析抛异常，`audio_probed` 保持 `False` → 上报 `None` 而不是误报 `False`）；
  - `:688` 的 `upload_result.update({...})` 增加 `"has_audio": has_audio if audio_probed else None`；
  - `:699` 的 `if has_audio:` 波形触发逻辑不变（探测失败时 `has_audio` 仍为 `False`，不误触发）。
- `backend-services/basic-service/app/models/storage_models.py` (`VideoUploadResponse`)：增加 `has_audio: Optional[bool] = None`。
- `backend-services/basic-service/app/routers/storage_router.py` (`upload_video` 返回构造，:491-508)：增加 `has_audio=result.get("has_audio")`。
- `src/components/video/lib/localMaterial.ts`：
  - `StorageUploadResult` 增加 `has_audio?: boolean | null`；
  - `createLocalMaterialFromUpload` 构造 `metadata` 时，**若 `typeof result.has_audio === 'boolean'` 写入 `hasAudio: result.has_audio`，否则 `delete metadata.hasAudio`**（R-04：避免同一 id 重传时残留上一次的陈旧值）。
- 老素材没有该信号 → `readMaterialHasAudio` 返回 `undefined` → 动作按现有语义视为可分离。

### 2.4 关键操作时序

```
用户右键 video 片段
  → TimelineItem.canDetachAudio (onDetachAudio 已传入 && video && !audioDetached && !locked)
  → ClipContextMenu「分离音频」(canDetachAudio && originalMaterialType !== 'image') 点击 → onDetachAudio(item.id)
  → TimelinePanel.handleDetachAudio(itemId)
       resolveDetachAudioTarget(state.tracks, materialsRef.current, itemId)
         ├─ item 缺失 / 非 video / originalMaterialType==='image' / material 缺失 / material.type!=='video'
         │        → null → showWarning(detachAudioUnavailable)（不触达 action）
         └─ { itemId, material: { type:'video', hasAudio: readMaterialHasAudio(material) } }
       detachAudioAction(get, itemId, info)
         ├─ !canDetachAudio(info)          → { ok:false, reason:'no-material-audio' }（无历史）
         ├─ isEditLocked                   → { ok:false, reason:'edit-locked' }
         ├─ findItem 缺失/非 video/图片/已分离 → not-found / not-eligible
         ├─ found.track.isLocked           → { ok:false, reason:'track-locked' }（NEW，无历史）
         ├─ recordAction('DETACH_AUDIO', { itemId })
         ├─ state.detachAudio(itemId)
         │     ├─ 成功 → autoOrganize() → captureNextState() → { ok:true, audioItemId, targetTrackId }
         │     └─ null → rollbackLastAction() → { ok:false, reason:'domain-rejected' }（NEW）
         └─ 返回 outcome → handleDetachAudio 按 reason 给警告（edit-locked / track-locked /
              no-material-audio / detachAudioUnavailable）
```

---

## 3. 文件 / 模块变更计划

| # | 文件 | 操作 | 意图 |
|---|---|---|---|
| 1 | `docs/plans/timeline-detach-audio-entry/spec.md` | 修改 | 本设计文档（v2 评审修订） |
| 2 | `src/components/video/timeline/store/slices/historySlice.ts` | 修改 | `HistorySlice` 新增 `rollbackLastAction()`（撤回未完成的 recordAction 并刷新 canUndo/canRedo） |
| 3 | `src/components/video/timeline/store/actions/detachAudio.ts` | 修改 | 返回 `DetachAudioOutcome`；新增 `found.track.isLocked` pre-flight、`originalMaterialType === 'image'` 排除；`!result` 时调用 `rollbackLastAction()` |
| 4 | `src/components/video/timeline/store/index.ts` | 修改 | 导出 `DetachAudioOutcome`、`DetachAudioFailureReason` 类型 |
| 5 | `src/components/video/timeline/lib/detachAudioEligibility.ts` | 新建 | `readMaterialHasAudio` / `resolveDetachAudioTarget`（item→material 解析与 hasAudio 读取） |
| 6 | `src/components/video/timeline/lib/__tests__/detachAudioEligibility.test.ts` | 新建 | `readMaterialHasAudio` 优先级（hasAudio → has_audio → storageMetadata.has_audio → undefined）与 `resolveDetachAudioTarget` 各种 null 分支 / 正常映射单测 |
| 7 | `src/lib/i18n.ts` | 修改 | `Translations` 接口 + `en` + `zh` 同步新增 `timeline.messages.detachAudioNoAudio`、`timeline.messages.detachAudioUnavailable`（两 key 都有渲染点） |
| 8 | `src/components/video/timeline/TimelinePanel.tsx` | 修改 | 新增 `handleDetachAudio`（位置在 `handleAddTransition` 之后），向 `TrackContainer` 传 `onDetachAudio`；新增 import `resolveDetachAudioTarget`、`detachAudioAction` |
| 9 | `src/components/video/timeline/TrackContainer.tsx` | 修改 | `TrackContainerProps` 增加 `onDetachAudio` 并透传给 `Track` |
| 10 | `src/components/video/timeline/Track.tsx` | 修改 | `TrackProps` 增加 `onDetachAudio` 并透传给 `TimelineItem` |
| 11 | `src/components/video/timeline/store/actions/__tests__/detachAudio.test.ts` | 修改 | 新增：锁定轨无历史且保留 redo 分支；`detachAudio` 返回 null 时回滚且保留 redo 分支；`originalMaterialType==='image'` 返回 `not-eligible` 且无历史；`rollbackLastAction` 直接单测；返回值断言 |
| 12 | `src/components/video/timeline/__tests__/Track.detachAudio.test.tsx` | 新建 | Track → TimelineItem 传 `onDetachAudio` 的渲染接线测试 + TrackContainer/TimelinePanel 源码级透传断言（含 `handleDetachAudio` 位于 `handleAddTransition` 之后） |
| 13 | `src/components/video/timeline/__tests__/TimelineItem.detachMenu.test.tsx` | 新建 | 右键菜单出现「分离音频」→ 点击调用回调并（接线真实 action）生成独立音频条目、写一条 DETACH_AUDIO 历史；`'./ClipContextMenu'` 桩为**具名导出** `{ ClipContextMenu }` |
| 14 | `src/components/video/lib/localMaterial.ts` | 修改 | `StorageUploadResult.has_audio`；上传成功把布尔 `has_audio` 写入 `metadata.hasAudio`，非布尔时删除该键 |
| 15 | `src/components/video/lib/__tests__/localMaterial.test.ts` | 修改 | 断言 `has_audio: true/false/null` 的 metadata 映射，及 `null` 清除既有陈旧 `hasAudio` |
| 16 | `backend-services/basic-service/app/services/storage_service.py` | 修改 | `upload_video_file` 结果返回 `has_audio`（探测失败为 `None`） |
| 17 | `backend-services/basic-service/app/models/storage_models.py` | 修改 | `VideoUploadResponse` 增加 `has_audio: Optional[bool] = None` |
| 18 | `backend-services/basic-service/app/routers/storage_router.py` | 修改 | `upload_video` 响应携带 `has_audio` |
| 19 | `backend-services/basic-service/tests/test_storage_upload_has_audio.py` | 新建 | 上传响应带 `has_audio`（有/无/未探测三态）的后端单测 |

不改动：`TimelineItem.tsx`（已有 prop 与菜单逻辑）、`TimelineAggregate.ts`（domain 行为不变）、`ClipContextMenu.tsx`、`derivedMaterial.ts`（R-09 记录在案）。

---

## 4. 接口设计（Interface design）

本需求不新增 REST / WebSocket 接口。涉及的函数/组件契约如下：

```ts
// store/actions/detachAudio.ts
export interface DetachAudioMaterialInfo { type: MaterialType; hasAudio?: boolean; }
export type DetachAudioFailureReason =
  | 'no-material-audio' | 'edit-locked' | 'not-found'
  | 'not-eligible' | 'track-locked' | 'domain-rejected';
export type DetachAudioOutcome =
  | { ok: true; audioItemId: string; targetTrackId: string }
  | { ok: false; reason: DetachAudioFailureReason };
export function detachAudioAction(
  get: () => TimelineStore, itemId: string, material: DetachAudioMaterialInfo,
): DetachAudioOutcome;

// store/slices/historySlice.ts
rollbackLastAction: () => void;

// lib/detachAudioEligibility.ts
export function readMaterialHasAudio(material?: MaterialItem | null): boolean | undefined;
export interface DetachAudioTarget { itemId: string; material: DetachAudioMaterialInfo; }
export function resolveDetachAudioTarget(
  tracks: ReadonlyArray<{ items: ReadonlyArray<TimelineItemData> }>,
  materials: ReadonlyArray<MaterialItem>,
  itemId: string,
): DetachAudioTarget | null;

// 组件 props
TrackProps.onDetachAudio?: (itemId: string) => void;
TrackContainerProps.onDetachAudio?: (itemId: string) => void;

// src/lib/i18n.ts — timeline.messages 新增（Translations / en / zh 三处同步）
timeline.messages.detachAudioNoAudio: string;      // en 'This clip has no audio to detach' / zh '该片段没有可分离的音轨'
timeline.messages.detachAudioUnavailable: string;  // en 'Cannot detach audio from this clip' / zh '无法从该片段分离音频'
```

后端上传响应新增字段：`POST /api/storage/upload-video` 的 `VideoUploadResponse` 增加 `has_audio: boolean | null`（`null` = 未探测）。

---

## 5. 数据模型（Data model）

- 无数据库表结构变更。
- 历史记录：`TimelineAction` 类型已有 `'DETACH_AUDIO'`（`HistoryService.ts:39`），payload 保持 `{ itemId }`。不变量：**凡是 `DETACH_AUDIO` 条目落入最终历史栈，都必须同时拥有 `previousState` 与 `nextState`，或者被 `discardLastAction` 撤回**。
- 素材元数据（内存/项目 JSON 内 `MaterialItem.metadata`）：可选布尔键 `hasAudio?: boolean`，仅在上传响应 `has_audio` 为布尔时写入；缺省表示未探测（`undefined`）；同一素材重传且本次未探测时删除该键。
- TimelineItem 无字段变化：沿用 `audioDetached?: boolean`。

---

## 6. 测试与验收标准

### 6.1 自动化测试（逐条可执行）

1. `store/actions/__tests__/detachAudio.test.ts` 追加：
   - **锁定轨 pre-flight**：init 后先 `resizeItemAction(get,'v-a','end',3)` 记录一条历史，再 `get().undo()`（此时 `canUndo=false, canRedo=true, actionCount=1`）；`toggleTrackLock('video-track-1')`；调用 `detachAudioAction(get,'v-a',withAudio)` 返回 `{ ok:false, reason:'track-locked' }`；断言 `actionCount === 1`、`canUndo === false`、`canRedo === true`、音频轨无新增条目；调用 `get().redo()` 能恢复 resize 结果（原 redo 分支未被截断）。
   - **防御回滚**：保存 `const original = get().detachAudio`，`useTimelineStore.setState({ detachAudio: () => null })`；同样先制造一条 undone 分支，再调用 `detachAudioAction` → `{ ok:false, reason:'domain-rejected' }`；断言 `actionCount`、`canUndo`、`canRedo` 与调用前完全一致；恢复 `detachAudio`。
   - **图片衍生片段**：`data.tracks[0].items[0].originalMaterialType = 'image'` 后调用 → `{ ok:false, reason:'not-eligible' }`，历史为 0、音频轨无新增（R-02）。
   - **无音轨**：`{ type:'video', hasAudio:false }` 返回 `no-material-audio`，历史为 0。
   - **`rollbackLastAction` 直接单测**（R-10）：`recordAction('UPDATE_ITEM')` 后不调用 `captureNextState` 直接 `rollbackLastAction()`，断言 `canUndo`/`canRedo` 与 record 前一致且 actionCount 回到原值。
   - 既有 7 条用例保持不变并保持绿色（返回值的成功断言：成功时 `outcome.ok === true` 且 `audioItemId` 是音频轨新条目 id）。
2. `lib/__tests__/detachAudioEligibility.test.ts`（R-01/R-05）：
   - `readMaterialHasAudio`：`metadata.hasAudio` 优先于 `metadata.has_audio` 与 `storageMetadata.has_audio`；无任何信号返回 `undefined`；
   - `resolveDetachAudioTarget`：正常 video item + video material → `{ itemId, material: { type:'video', hasAudio } }`；material 缺失 → `null`；material 为图片 → `null`；`originalMaterialType === 'image'` 的片段 → `null`；非 video 片段 → `null`。
3. `__tests__/Track.detachAudio.test.tsx`（jsdom，仿 `Track.muteButton.test.tsx` 的 `compileComponent` 方式）：
   - 渲染 `Track`（video 轨含 1 个视频 item），`'./TimelineItem'` 映射为记录 props 的桩组件；断言 `props.onDetachAudio === 传入 Track 的回调`，调用 `props.onDetachAudio('clip-1')` 命中回调；
   - 源码级断言：`TrackContainer.tsx` 声明 `onDetachAudio?: (itemId: string) => void` 并传 `<Track ... onDetachAudio={onDetachAudio}`；`TimelinePanel.tsx` 含 `const handleDetachAudio = useCallback(`、`resolveDetachAudioTarget(`、`detachAudioAction(`、`toDetachAudioMaterialInfo` 已不存在、`onDetachAudio={handleDetachAudio}`、且 `const handleDetachAudio` 的下标大于 `const handleAddTransition`（R-06）。
4. `__tests__/TimelineItem.detachMenu.test.tsx`（jsdom，仿 `TimelineItem.missingMaterial.test.tsx` 的模块映射，并将 `'./ClipContextMenu'` 映射为**具名导出** `{ ClipContextMenu: 渲染 options.actions 按钮的桩 }`，R-08）：对视频片段触发 `fireEvent.contextMenu`，断言出现 `getTranslations('en').effects.labels.detach` 按钮；点击后 `onDetachAudio` 以 `item.id` 被调用；接真实 `detachAudioAction(...{type:'video',hasAudio:true})` 作为回调时，点击后音频轨新增 1 个 `type:'audio'` 条目、源视频 `audioDetached === true`、历史末条 `type === 'DETACH_AUDIO'`。
5. `lib/__tests__/localMaterial.test.ts` 追加（R-04）：`has_audio: true` → `metadata.hasAudio === true`；`has_audio: false` → `metadata.hasAudio === false`；`has_audio: null` 或缺失且既有 `metadata.hasAudio: true` → 结果 `metadata.hasAudio === undefined`（键被删除）。
6. `backend-services/basic-service/tests/test_storage_upload_has_audio.py`（R-12）：ffprobe 返回带 audio stream → `has_audio is True`；仅 video stream → `has_audio is False`；ffprobe returncode != 0 → `has_audio is None`（同文件复用 `test_storage_video_thumbnail.py` 的 `video_storage_svc` fixture 或自建）。
7. `TimelinePanel` 新 i18n 文案无 dead-key 回归：`npx vitest run src/lib/__tests__/noDeadI18nKeys.test.ts`（R-07）。

### 6.2 验收标准对照

| AC | 判据 | 验证命令 |
|---|---|---|
| AC-A1 | 视频片段右键菜单出现「分离音频 / Detach audio」，点击后生成独立音频条目 | `npx vitest run src/components/video/timeline/__tests__/TimelineItem.detachMenu.test.tsx` |
| AC-A2 | `onDetachAudio` 经 `TrackContainer → Track → TimelineItem` 实际传递（非仅存在类型） | `npx vitest run src/components/video/timeline/__tests__/Track.detachAudio.test.tsx` |
| AC-A3 | 锁定轨调用 `detachAudioAction` 不增加 history 条目：`canUndo` 与条目数一致，原 redo 分支可用 | `npx vitest run src/components/video/timeline/store/actions/__tests__/detachAudio.test.ts` |
| AC-A4 | domain 失败分支撤回刚记录的历史，不遗留无 `nextState` 条目 | 同上（domain-rejected 用例） |
| AC-A5 | 类型与既有测试不回归 | `npm run type-check`；`npx vitest run src/components/video/timeline`；`npx vitest run src/lib/__tests__/noDeadI18nKeys.test.ts` |
| AC-A6 | 素材缺失 / 非视频 / 图片衍生片段解析为 `null`（不触达 action、无历史），图片衍生片段被 action 以 `not-eligible` 拒绝 | `npx vitest run src/components/video/timeline/lib/__tests__/detachAudioEligibility.test.ts`；detachAudio.test.ts 图片用例 |
| AC-A7 | 静音素材点击后给出 `detachAudioNoAudio` 警告（所有 failure reason 有可见反馈） | Track.detachAudio.test.tsx 源码级断言 + 人工冒烟 |
| AC-A8 | 重传未探测时清除陈旧 `metadata.hasAudio`；后端 `has_audio` 三态正确 | `npx vitest run src/components/video/lib/__tests__/localMaterial.test.ts`；`pytest backend-services/basic-service/tests/test_storage_upload_has_audio.py -v` |

---

## 7. 风险与缓解（Risks & mitigations）

| 风险 | 严重度 | 缓解 |
|---|---|---|
| `detachAudioAction` 返回值从 `void` 改为对象，若有人把它当作 `() => void` 传给事件处理需 `void` 包装 | 低 | 调用点只有 `TimelinePanel.handleDetachAudio`（显式读取 outcome）；测试忽略返回值不受影响；`npm run type-check` 把关（R-11 已核对） |
| `handleDetachAudio` 插入位置破坏既有源码断言切片 | 中 | 固定在 `handleAddTransition` 之后；Track.detachAudio.test 增加下标断言（R-06） |
| 新增 i18n 两 key 触发 dead-key ratchet | 中 | 两 key 均在 `handleDetachAudio` 有渲染点；跑 `noDeadI18nKeys.test.ts`；不改 baseline/ceiling（R-07） |
| 老素材没有 `has_audio` 信号导致 `hasAudio` 为 `undefined` | 低 | 沿用 `detachAudio.ts` 既定语义「unknown 视为可分离」；本地视频通过 ffprobe 后即可拿到准确值 |
| 重传后陈旧 `hasAudio` | 低 | 非布尔结果时显式 `delete metadata.hasAudio`（R-04） |
| 派生素材继承原素材 `hasAudio`（`derivedMaterial.ts`） | 低 | R-09 记录在案；错误信号只影响「是否 no-op 或执行一次可撤销的分离」，不破坏数据；后续可重写 |
| 静音视频菜单仍可点、点击后仅警告 | 低 | R-03 已用 `detachAudioNoAudio` 给出反馈；菜单置灰为后续 UX 优化（§8） |
| 菜单「在线轨道可点击但 action 因 edit lock 拒绝」时用户无反馈 | 低 | `handleDetachAudio` 对 `edit-locked` / `track-locked` 调 `showWarning` 使用既有文案 |
| 后端上传响应新增字段影响既有 schema/测试 | 低 | 字段为可选默认 `None`；前端仅在布尔时写入 metadata；后端仅新增测试并跑既有 upload 测试 |
| 刷新后 `hasAudio` 丢失（项目 JSON 只持久化部分 metadata） | 低 | 丢失时回到 `undefined` 可分离语义，功能仍可用；不引入持久化结构变更 |
| 不在范围：`linkedItemId` 联动删/切/裁、分离后音频轨与视频轨对齐的完整改造（TL2-01 其余部分） | — | 本 spec 明确不做；本次仅保证已有 `autoOrganize` 行为不变且入口可达、历史正确 |

---

## 8. 明确不在范围

- 工具栏新增「音画分离」按钮（右键菜单已满足「右键菜单/时间线工具栏」二选一的可达性；工具栏加入会扩大 i18n 与工具态测试面）。
- `linkedItemId` 关联模型、联动删除/切分/裁剪、跨轨禁止移动、复制成对复制。
- 为静音视频在菜单上「置灰」而非隐藏（当前由 action 在点击后 no-op 并由 `detachAudioNoAudio` 提示；菜单置灰可作为后续 UX 优化）。
- 撤销空历史条目的全局审计（只修 `detachAudioAction` 这一处失败返回路径；其它 action 已各自 pre-flight 或走 `captureNextState` 的 unchanged 回退）。
- `video-cover` 封面片段 role 的 action 级排除（R-13，P2）与派生素材 `hasAudio` 重写（R-09，P2）。

---

## 评审结论（Review Verdict）

**判定：有条件通过（Approved with conditions）。**

依据：
- **可行性**：全部改动落在现有 Zustand 切片/编排 action/React 组件透传与既有 FastAPI 上传路径内，不新增依赖、不改数据库结构、不改 domain 行为；`HistoryService.discardLastAction()` 已有撤回机制可直接复用。**成立**。
- **完整性**：v1 的三处缺口（素材缺失时的类型回退绕过音轨门控、图片衍生片段 action 级未排除、静音素材点击无反馈）已按 R-01/R-02/R-03 在 v2 正文修正；重传陈旧 `hasAudio`（R-04）与 `handleDetachAudio` 无行为测试（R-05）已补设计。**成立**。
- **一致性**：已核对 `TimelinePanel` 既有源码断言切片约束（R-06）、i18n 三处同步与 dead-key ratchet（R-07）、`ClipContextMenu` 具名导出（R-08）。**成立**。
- **规模适配**：范围仍保持「入口接线 + 历史正确 + 音轨信号回传」，未夹带 TL2-01 的联动模型。**成立**。

**放行条件（须在实施节点遵守，非阻塞）**：
1. `handleDetachAudio` 必须位于 `handleAddTransition` 之后，且不得出现在 `TimelineToolbar.comingSoon.test.ts` / `TimelineToolbar.shortcuts.test.ts` 的 `handleAddEffect → handleAddTransition` 切片中（R-06）。
2. `src/lib/i18n.ts` 的 `Translations` 接口、`en`、`zh` 必须同步新增 `timeline.messages.detachAudioNoAudio` 与 `timeline.messages.detachAudioUnavailable`，并在 `handleDetachAudio` 中渲染（R-07）。
3. `detachAudioAction` 的 pre-flight 必须包含 `found.track.isLocked` 与 `found.item.originalMaterialType === 'image'` 两条，且不得在失败路径留下 open 的 recordAction（R-02 / 需求）。
4. `resolveDetachAudioTarget` 在素材缺失或非 video 时必须返回 `null`，不得回退 `type:'video'`（R-01）。
5. 实施完成后须跑通 §6.2 的 AC-A1…AC-A8 命令（含 `npm run type-check`、`noDeadI18nKeys.test.ts`、后端新测试）。

**未解决项**：无 P0 / P1；P2 的 R-09 / R-11 / R-13 / R-14 记录在案，由实施节点按裁量处理。

---

*本版仅修改 `docs/plans/timeline-detach-audio-entry/spec.md`，未触碰任何源码，未执行 `git commit`。*


---

## 实施过程发现的方案缺陷

1. **§6.1 #3 / 变更表 #12 把源码级断言放进 jsdom 测试文件不可行。**
   `Track.detachAudio.test.tsx` 需要同时渲染 `Track`（jsdom）与用 `node:fs` 读
   `TimelinePanel.tsx` 源码（node 环境）。Vitest 默认 jsdom 环境下 `node:fs` /
   `node:path` 会被 Vite externalize 并报 `No such built-in module: node:`。
   处理：`Track.detachAudio.test.tsx` 只保留渲染接线测试（`Track → TimelineItem`
   透传 `onDetachAudio`）；§6.1 #3 要求的源码级断言（`TrackContainer` /
   `TimelinePanel` 透传、`handleDetachAudio` 位于 `handleAddTransition` 之后、
   `toDetachAudioMaterialInfo` 不存在、全部 failure reason 有可见反馈）拆到新文件
   `src/components/video/timeline/__tests__/TimelineDetachAudio.wiring.test.ts`
   （`@vitest-environment node`，仿 `TimelinePanel.refusalFeedback.test.ts`）。
   两个文件合计覆盖 AC-A2 与 AC-A7 的全部断言，未丢失检查项。

2. **`localMaterial.ts` 的「非布尔时删除陈旧 `hasAudio`」（R-04）需要先复制再删键。**
   直接 `delete metadata.hasAudio` 不能作用于对象字面量里的 spread 结果，实施为
   `const metadataBase = { ...existingMaterial.metadata }` →
   布尔时 `metadataBase.hasAudio = hasAudio`，否则 `delete metadataBase.hasAudio`；
   再 `metadata: { ...metadataBase, ... }`。行为与 §2.3 Step 7 一致。

3. **后端 `storage_models.py` 的 `VideoUploadResponse` 与 `MediaUploadResponse`
   字段块相同，不能按纯字段片段做唯一锚点。** 实施以包含 `thumbnail_url` /
   `task_id` 的整段（`VideoUploadResponse` 独有）作为替换锚点，只改
   `VideoUploadResponse` 一处。

其余实现均按 spec v2 正文逐条落地，无其他偏离。所有改动未 `git commit`。
