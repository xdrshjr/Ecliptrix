# 剪辑面板拖动卡顿（残余）—— 根因分析

**Bug 标识**：`timeline-drag-residual-jank`
**节点职责**：诊断（本节点不写修复代码）
**关联前一轮诊断**：`docs/diagnoses/timeline-drag-jank-many-clips/analysis.md`（其修复已由提交 `7c81ee8f` 落地）

**结论先行**：`7c81ee8f` 修掉的是第一层主因（拖拽预览每帧写回聚合体 → `tracks` 每帧换身份 → O(N) 全量重渲染），该修复**有效且仍成立**——本轮实测拖拽中：`tracks` 引用恒定、每次 pointermove 仅 **1 次** store 通知、纯 store 计算 **0.06–0.09 ms/帧**（N=400/800 都是）。但用户仍反馈「拖动卡」，残余卡顿有三条独立的来源，按量级排序：

1. **【主因】`TimelinePanel.tsx:494-510` 的 store 订阅在每一次 store 通知（包括拖拽的瞬态通知）上无条件执行 `computeShapeJson` = `JSON.stringify({ tracks: ... })` 整条时间轴**。轻量片段 400 个时 0.30 ms/帧，**真实体量片段（带句段数据、长文件名、URL）时 2.55 ms/帧（421 KB 字符串）、800 个时 5.27 ms/帧（842 KB）**，且每帧分配 0.4–0.8 MB 字符串 → 触发主线程 GC 停顿。这段计算在拖拽期间**结果永远不变**（`tracks` 没变），纯属空转。
2. **【次因】`TimelineItem.tsx:258` 的 `hasActiveSwapTarget = useTimelineStore(s => s.swapTargetItemId !== null)` 让每一个片段都订阅一个「当前有没有交换高亮」的布尔值**；拖拽经过每个邻居的中间 60% 带时该布尔值在 `true/false` 之间来回翻，而 `TimelineItem` / `Track` 都没有 `React.memo` → **每次翻动整条轨全部 N 个片段重渲染**。实测 100 片段轨道上 899 次 pointermove 翻转 179 次（隐含 17,900 次片段渲染）；渲染计数探针：N=400、200 次移动期间发生 **16,160 次片段渲染（80.8 次/移动）**。
3. **【手感/可靠性】拖拽后的「跳一下」与小滞后**：`TimelinePanel.tsx:72-90` 的 `throttle` 尾部回调补发的**是窗口内第一个事件**的坐标（不是最后一个），实测每个补发都比真实指针晚约 1 个窗口（约 16 ms；600 px/s 时 9.6 px）；并且 `handlePointerUp` 只把松手点用于「目标轨道命中」，**不把松手点写进预览位置**（探针：预览 2.5 s，松手点在 +4 s 处，最终提交回 2.0 s）→ 快速甩动松手时片段「跳一下」才落定。叠加 `timelineItemStyles.ts:57` 用 `left`（布局属性）定位、`.timeline-item` 带 `transition: all`（`video-editing.css:660`）与 `DragTimeBadge.tsx:58-74` 每帧 `getBoundingClientRect`（强制同步布局），进一步吃掉帧预算。

---

## 1. 问题描述

在视频编辑任务中，剪辑轨道面板（`src/components/video/timeline/`）在片段较多（口播切片、AI 混剪、长视频拆分都会轻易产生 100–400 个片段）时，**按住片段拖动**依然有明显卡滞感：

- 拖动时画面滞后于鼠标、经过其他片段时出现周期性「顿一下」；
- 片段越多越明显，20 个以内基本无感；
- 松手后片段位置「跳一下」才落定（快速甩动时尤其明显）；
- 只有**拖拽**卡，横向滚动 / 缩放不卡（这两条路径不触发每帧的 store 通知）。

用户在优化任务中的原话：「现在剪辑面板拖动起来太卡了，需要优化，使得其流畅可靠顶级，就像用苹果手机那种流畅度」。

上一轮诊断与修复（`7c81ee8f`，2026-12-05）已经确认第一层原因并落地修复；本轮（2026-12-20，HEAD `604b2bba`）重新取证，确认修复仍然生效，但上面三条残余通路没有被触及。

---

## 2. 复现步骤

### 2.1 环境准备

```bash
# 仓库根目录
npm install
npm run dev          # 前端 http://localhost:3000
# 另开终端，启动后端（预览/素材需要）
cd backend-services/basic-service
# Windows: venv\Scripts\activate
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

完整桌面链路用 `cd desktop && npm run dev`（Electron + 后端 + Next 三件套）；以下步骤在浏览器 `npm run dev` 下即可复现。

### 2.2 构造「片段很多」的时间轴

1. 打开首页 → 新建（或打开）一个**视频剪辑**任务，进入编辑器。
2. 在素材面板导入 1 个 30 秒以上的视频，或若干段带**句段切分（sentenceSegments）**的口播音频（口播切片/AI 混剪的真实形态，体量最大）。
3. 把素材重复拖入轨道或用工具栏「分割」连续切分，形成 **100 个**（观察轻微卡）与 **400 个**（观察明显卡）片段。
4. 确认底部状态栏显示材料数为对应数量。

### 2.3 观察卡顿

5. 按住视频轨上任意一个片段的**中部**（不是边缘，边缘是裁剪），开始横向拖动，快速左右甩动鼠标。
6. 观察：鼠标已移动、片段明显滞后；经过其他片段时整条轨道「闪一下」并掉帧；松手后位置再补跳一次。

**现象分级**：20 片段基本跟手；100 片段可见周期性顿挫；400 片段拖动明显不可用。

### 2.4 可重复的无浏览器量化取证（本轮所用方法）

本轮全部数字来自仓库内临时 vitest 探针（源码见附录 A，跑完已删除，未入库），不依赖真实 Chromium：

```bash
npx vitest run src/components/video/timeline/store/slices/__tests__/__probe_drag_residual.test.ts
# 以及 __probe_drag_panel_sub / __probe_swap_toggle / __probe_render_count / __probe_swap_commit / __probe_pointerup
```

> 真实 Chromium / Electron 的 Performance 面板复核（主线程长任务火焰图）仍未执行——沿用上一轮 `D-6` 的诚实声明；本报告给出的是**可量化的进程内同步 CPU 下限与渲染次数**，修复节点需在桌面端人工复核。

---

## 3. 根因分析

### 3.0 先确认上一轮修复仍然生效（避免误判）

`dragSlice.ts:315-338`（actor 订阅的同步）与 `:373-387`（`updateDrag` 只转发事件）确认：

```ts
// src/components/video/timeline/store/slices/dragSlice.ts:373-387
updateDrag: (event: PointerMoveEvent) => {
  const actor = get()._dragActor;
  if (!actor) return;
  // ... (注释：预览是视图态，故意不写聚合体)
  actor.send(event);
},
```

```ts
// src/components/video/timeline/store/slices/dragSlice.ts:315-325
actor.subscribe((snapshot) => {
  const nextSwapTarget = resolveSwapTarget(get(), snapshot);
  set({ isDragging: …, isResizing: …, isInteracting: …, dragPreview: …, swapTargetItemId: … });
```

本轮探针复核（N = 片段数，200 次 pointermove 取均值）：

| 项 | 实测 @100 | @400 | @800 |
|---|---|---|---|
| 每次 pointermove 的 store 通知次数 | **1** | **1** | **1** |
| 纯 store `updateDrag` 耗时 | 0.091 ms | **0.059 ms** | **0.059 ms** |
| 一次移动后换新身份的 item 数 | 0 | 0 | 0 |
| `resolveSwapTarget` 的 O(N) 扫描 | 0.003 ms | 0.003 ms | 0.007 ms |

`dragSlice.previewIsolation.test.ts`（7c81ee8f 新增）5 例全绿（本轮重跑：`1 passed, 5 tests passed`）。**所以「每帧写聚合体 / 全员重渲染 / `_syncDerivedState` 每帧重建」已经不是当前的问题。**

### 3.1 主因：`TimelinePanel` 的全局订阅在每次通知上整条时间轴 `JSON.stringify`

```ts
// src/components/video/timeline/TimelinePanel.tsx:493-510
useEffect(() => {
  const unsub = useTimelineStore.subscribe((state) => {
    const ts = toTimelineState(state);
    const shapeJson = computeShapeJson(ts);          // ← 第 501 行：整条 tracks 序列化
    if (shapeJson !== '' && shapeJson === lastEmittedShapeJsonRef.current) {
      return;                                         // ← 相等才提前返回
    }
    lastEmittedShapeJsonRef.current = shapeJson;
    onTimelineStateChange?.(ts);
    onTimelineCompositionChange?.(ts);
  });
  return unsub;
}, [onTimelineStateChange, onTimelineCompositionChange, computeShapeJson]);
```

```ts
// src/components/video/timeline/TimelinePanel.tsx:319-338
const computeShapeJson = useCallback((ts: TimelineState): string => {
  try {
    return JSON.stringify({
      tracks: ts.tracks, currentTime: ts.currentTime, totalDuration: ts.totalDuration,
      zoomLevel: ts.zoomLevel, playbackRate: ts.playbackRate, scrollLeft: ts.scrollLeft,
      snapToGrid: ts.snapToGrid, gridSize: ts.gridSize,
    });
  } catch { return ''; }
}, []);
```

关键点（三条，单独看都不显眼，合起来要命）：

1. **`useTimelineStore.subscribe(callback)` 没有 selector**（`useTimelineStore.ts:50-58` 使用 `subscribeWithSelector` 中间件；不传 selector 时每次 `set` 都回调）。拖拽中每次 pointermove 的 `set`（`dragSlice.ts:317-325`，只改 `isDragging/isResizing/isInteracting/dragPreview/swapTargetItemId`）都会触发这段回调。
2. **`computeShapeJson` 的结果在拖拽期间永远与上次相同**（`tracks` 引用没变、`currentTime` 没变），但「相同」是**在把整条 `tracks` 序列化成 JSON 之后**才比较出来的——**先付全量序列化的代价，再决定丢弃**。等于每帧白算一遍 0.4–0.8 MB 的字符串。
3. **成本随真实项目体量线性放大**：`tracks` 里每个 item 还带着 `sentenceSegments`（句段）、`metadata`、长文件名与多个 URL——这些正是真实项目最常见的字段。

**实测（探针 `__probe_stringify` / `__probe_drag_panel_sub`）**

| 片段数 N | `computeShapeJson` 耗时 | 序列化字节数 | 挂上该订阅后 每次 pointermove 总耗时 | 不挂订阅的纯 store 耗时 |
|---|---|---|---|---|
| 100 | 0.607 ms | 105 241 B | 0.734 ms | 0.099 ms |
| 400 | **2.553 ms** | 420 841 B | **2.581 ms** | 0.080 ms |
| 800 | **5.272 ms** | 841 942 B | **4.784 ms** | 0.056 ms |

（轻量片段——仅 id/时间/颜色，无句段——时同一项是 0.067 / 0.298 / 0.657 ms。用户时间轴上大量是口播音频片段，带着句段切分，落在「真实体量」那一列。）

**为什么这会导致「卡」而不是「慢一点」**：

- 60 fps 的帧预算 16.7 ms。N=400 时这一项就占 ~2.6 ms 纯同步 CPU，加上 React 渲染/布局/绘制，叠加后单帧越过预算 → 掉帧；
- 更隐蔽的是 **每帧分配 ~0.42 MB 临时字符串**（N=800 时 0.84 MB）。以 60 次/秒计是 **25–50 MB/s 的堆分配**，会周期性触发主线程 GC 停顿——表现为「拖一阵子突然顿一大下」，正好匹配用户「太卡了」的描述，而不是稳定低帧率；
- 同一份整条时间轴 JSON 还会在**松手那一帧**再算一次（`__probe_swap_commit`：400 片段 `endDrag` 1.10 ms + 该提交后的 shape 序列化 3.35 ms；800 片段 1.62 ms + 5.98 ms），叠加 `_syncDerivedState`（`timelineSlice.ts:603-617`，`aggregate.toPlainObject()` 重建全部 item）与松手时的 `moveItem(originalStartTime)`（`dragSlice.ts:248`）→ **松手帧可见一次「顿」**。

**同类旁路**：`handleLaneScroll`（`TimelinePanel.tsx:613-618`）每来一个 `scroll` 事件就调 `sendMove`，**不经过 throttle** → 拖拽中同时滚动时，每个滚动事件都再付一遍上面的整条序列化成本。

> 说明：`onTimelineStateChange` 是父组件 `VideoEditingInterface.tsx:1692` 的 `setCurrentTimelineState`，它一旦被调用还会让 `VideoEditingInterface` 重渲染（其中 `VideoEditingInterface.tsx:391-401` 还有 `JSON.stringify(content.uiState?.currentTimelineState) !== JSON.stringify(currentTimelineState)` 的深比较）。拖拽期间 `shapeJson` 不变所以这条**目前没被触发**——这是唯一的好消息；但一旦上面第 2 点的比较被绕过（例如修复时改坏了去重），它会再放大一层。

### 3.2 次因：每个片段都订阅 `swapTargetItemId !== null`，每次翻动整条轨重渲染

```ts
// src/components/video/timeline/TimelineItem.tsx:246-258
const isSelected = useTimelineStore(s => s.selectedItems.includes(item.id));
const isDragging = useTimelineStore(s => s.isDragging);
const isResizing = useTimelineStore(s => s.isResizing);
const isInteracting = useTimelineStore(s => s.isInteracting);
const dragPreview = useTimelineStore(s => s.dragPreview?.itemId === item.id ? s.dragPreview : null);
const isSwapTarget = useTimelineStore(s => s.swapTargetItemId === item.id);
const hasActiveSwapTarget = useTimelineStore(s => s.swapTargetItemId !== null);   // ← 第 258 行
```

`hasActiveSwapTarget` 直接传给 `computeItemStyles`（`TimelineItem.tsx:650`），而 `computeItemStyles` 里它**只影响 `isThisItemDragging` 为真的那一个片段**（`timelineItemStyles.ts:53,66`：`const draggedOpacity = hasActiveSwapTarget ? 0.65 : 0.8; … opacity: isThisItemDragging ? draggedOpacity : 1`）——对不拖动的片段，它是一个**无视觉作用的订阅**，却让**所有 N 个片段**都盯着这个布尔值。

而 `resolveSwapTarget`（`dragSlice.ts:150-165` → `DragCalculationService.findSwapTarget`，`DragCalculationService.ts:49-88`）在预览中心进入某个邻居的中间 60% 带时返回该邻居 id，离开时返回 `null`。所以拖动一个片段**横穿轨道**时，这个布尔值在 `true ↔ false` 之间来回翻：

**实测（探针 `__probe_swap_toggle`，N=100，2 s 片段，zoom 1，899 次逐步 pointermove 跨 90 个片段）**

```
{"moves":899,"flips":179,"itemsPerEvent":100,"impliedItemRenders":17900}
```

**实测（探针 `__probe_render_count`，真实 selector 组合，N=100/400，200 次移动）**

| N | 移动次数 | 片段渲染次数 | 每次移动渲染次数 | 每个片段每次移动渲染概率 |
|---|---|---|---|---|
| 100 | 200 | 4 160 | 20.8 | 0.21 |
| 400 | 200 | **16 160** | **80.8** | 0.20 |

叠加两件事：

- `TimelineItem` 没有 `React.memo`（`TimelineItem.tsx:226` 是 `const TimelineItem: React.FC<…> = (…) => {`；全文件无 `memo(`），`Track` 也没有（`Track.tsx:94`）；
- `Track.tsx:691-705` 无条件 `track.items.map(item => <TimelineItem … />)` 渲染**全部**片段。

→ 只要 `hasActiveSwapTarget` 翻一次，**所在轨道的全部片段**都重渲染一遍。N=400 时一次翻转 ≈ 400 次组件函数调用 + 400 份 JSX 重建 + 400 次子组件（`ClipTransitionBadge`、`TimelineItemDownloadOverlay`、`TimelineItemFilmstrip`、`SentenceHitLayer`、`AudioWaveformCanvas`…）调用。

**为什么「修完 7c81ee8f 还卡」**：上一轮修复让 `tracks` 恒定、`dragPreview` 仅对被拖片段变化，确实把「每帧全员重渲染」去掉了；但 `swapTargetItemId` 是**另一个** store 字段，它的翻转与 `tracks` 无关，绕过了上一轮的修复。这也是为什么渲染计数探针里「每个片段每次移动的渲染概率 ≈ 0.2」而不是 0——平均值由翻转次数/移动次数决定，**翻转发生时是 1（全员），没翻转时是 0**，用户感知为周期性顿挫。

### 3.3 手感与可靠性：三个「每帧」小开销 + 松手跳一下

#### (a) `throttle` 的尾部回调补发的是「窗口内第一个事件」的旧坐标

```ts
// src/components/video/timeline/TimelinePanel.tsx:72-90
function throttle<T extends (...args: any[]) => void>(fn: T, ms: number): T {
  let lastCall = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  return ((...args: any[]) => {
    const now = Date.now();
    const remaining = ms - (now - lastCall);
    if (remaining <= 0) {
      if (timer) { clearTimeout(timer); timer = null; }
      lastCall = now;
      fn(...args);                               // 立即调用：用当前事件
    } else if (!timer) {
      timer = setTimeout(() => {                 // 尾部补发：用「第一个进入节流窗口的事件」的参数
        lastCall = Date.now();
        timer = null;
        fn(...args);                             // ← args 是 16 ms 前的旧坐标
      }, remaining);
    }
  }) as T;
}
```

用假时钟（确定性）套用同一实现：事件时间 `0/5/10/20/25/30/40/45/60/65 ms`，`dx = 0/12/24/48/60/72/96/108/144/156`，得到实际送达序列：

```
16ms→dx 0   32ms→dx 48   48ms→dx 96   64ms→dx 144   80ms→dx 156
```

即**每一次尾部送达都是 16 ms 窗口前的位置**。以 120 个事件（每 4 ms 一次、600 px/s）模拟：120 次送达里 **119 次是过期坐标**，最大滞后 **9.6 px ≈ 16 ms**，平均 5.9 px。这解释了「滞后于鼠标」——不是掉帧，是**延迟一个节流窗口**。同时节流器不是 rAF 对齐：`setTimeout` 触发的时机与显示帧不同步，偶尔会在同一帧打两次、偶尔跨帧。

#### (b) `handlePointerUp` 不用松手点更新预览位置 → 松手后「跳一下」

```ts
// src/components/video/timeline/TimelinePanel.tsx:620-632
const handlePointerUp = (e: PointerEvent) => {
  if (scrollOffsetSincePress() !== 0) sendMove(e.clientX, e.clientY);
  useTimelineStore.getState().endDrag({
    type: 'POINTER_UP', clientX: e.clientX, clientY: e.clientY,
    targetTrackId: trackIdAt(e.clientX, e.clientY),   // 只更新「目标轨道」，不更新「预览起点」
  });
};
```

`dragMachine.ts:429-434` 的 `applyPointerUpTarget` 只改 `targetTrackId`，**不动 `previewStartTime`**；`POINTER_UP` 也不触发 `calculatePreview`。所以松手时提交的仍是**最后一次被节流器送达的 `POINTER_MOVE` 的预览位置**，而不是鼠标抬起的位置。

实测探针（`__probe_pointerup`）：按住 clip-1（起点 2 s），只送一次 `POINTER_MOVE +0.5 s`（预览 2.5 s），然后直接在 +4 s 处 `POINTER_UP`：

```
{"previewStartBeforeRelease":2.5,"committedStartTime":2,"expectedIfReleaseApplied":6}
```

快速甩动（最后一两个 pointermove 被节流器吞掉）后松手，片段会先「停在旧位置」再「跳」到磁吸槽位（`dragSlice.ts:174-183` 的 `commitSameTrackMove` → `magneticInsertIndex`）。这是「松手后跳一下」的直接来源，也和「像苹果一样跟手」的体验目标相悖。

#### (c) `left` 布局属性 + `transition: all` + 徽标每帧强制布局

```ts
// src/components/video/timeline/timelineItemStyles.ts:55-67
const baseStyles: CSSProperties = {
  position: 'absolute',
  left: `${left}px`,                 // ← 第 57 行：布局属性，每帧改它必触发 Layout + Paint
  width: `${Math.max(width, 20)}px`,
  …
  transition: isThisItemDragging || isThisItemResizing ? 'none' : 'all 0.2s ease',  // ← 第 64 行
  …
};
```

```css
/* src/styles/video-editing.css:658-663 */
.timeline-item {
  border-radius: 6px;
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);   /* ← 第 660 行：所有片段常驻 transition: all */
  position: relative;
  overflow: hidden;
}
```

```ts
// src/components/video/timeline/DragTimeBadge.tsx:58-74
useLayoutEffect(() => {
  const badge = badgeRef.current;
  const container = containerRef.current;
  if (!isVisible || !badge || !container || !preview) return;
  const clip = container.querySelector<HTMLElement>(`[data-clip-id="${preview.itemId}"]`);  // 每帧 DOM 查询
  if (!clip) { … }
  const containerRect = container.getBoundingClientRect();   // ← 第 69 行：每帧强制同步布局
  const clipRect = clip.getBoundingClientRect();              // ← 第 70 行：同上
  …
}, [containerRef, isVisible, preview]);                       // preview 每帧新对象 → 每帧执行
```

- 被拖片段每帧改 `left` → 布局失效；其包含块有 N 个绝对定位子节点，布局成本随 N 增长（这是 jsdom 测不到、但真实 Chromium 会付出的成本）；
- `DragTimeBadge` 在 `useLayoutEffect` 里每帧 `getBoundingClientRect` 两次 + `querySelector` → 在刚改完 `left` 的同一帧强制冲刷布局；
- `.timeline-item` 的 CSS `transition: all` 在整条轨重渲染（3.2）时会对每个属性做过渡计算，进一步放大渲染成本。

#### (d) 每片段两处 O(T) 的 `tracks.find`（已测，量小，列为遗留）

`TimelineItem.tsx:265-268`（`isTrackLocked`）与 `TimelineItem.tsx:486-488`（`cameraMotionEligible`）在每次通知上各自扫一遍 `tracks`。实测（探针 `__probe_drag_residual`：400 片段 × 17 个 selector 全量执行 = 0.146 ms/次通知）——**不是瓶颈**，但在 N=800×多次通知下仍可顺手收敛（上一轮 `D-8` 已列，仍未做）。

---

## 4. 影响面

**受影响功能**

| 功能 | 受影响 | 说明 |
|---|---|---|
| 片段拖动（move） | **重** | 主症状：每帧整条时间轴 JSON 序列化 + GC；swap 翻转时整条轨重渲染；+16 ms 延迟；松手跳一下 |
| 片段裁剪（resize） | **中–重** | `resizePreviewing` 也走同一条 `actor.subscribe` → 同一次 `set` 通知 → 同一份 `computeShapeJson`；swap 不涉及（`resolveSwapTarget` 只对 move 返回），所以比重渲染的 swap 通路轻，但序列化/GC 照付 |
| 跨轨道拖拽 | **重** | 同上，外加 `laneHitTest`（已改为几何换算，无强制布局） |
| 字幕片段拖动/裁剪 | **中** | 同上，字幕轨片段通常较少 |
| 拖拽中自动滚动/滚动条滚动 | **中** | `handleLaneScroll`（`TimelinePanel.tsx:613-618`）不节流地 `sendMove` → 每个 scroll 事件再付一次序列化 |
| 轨道横向滚动 / 缩放（不拖拽） | 轻 | 不产生指针通知；`scrollLeft`/`zoomLevel` 变时 `computeShapeJson` 只算一次 |
| 预览播放 | 轻 | 有既有 settle-debounce（`VideoEditingInterface.tsx:365-371` 注释） |
| 自动保存 / 工程持久化 | **中（连带）** | 拖拽期 `tracks` 恒定 → `shapeJson` 恒定 → `onTimelineStateChange` 不触发（**当前正确**）；但每帧的 `JSON.stringify` 本身就是为这条去重服务的，属于必须保留但可以变便宜的开销 |

**受影响用户**

- 所有做**多片段**项目的用户：口播切片（大量带 `sentenceSegments` 的音频片段，正是序列化体量最大的数据形态）、AI 混剪、长视频拆分都轻易产生 100–400 片段；
- 片段少（< 20）的用户基本无感，因此该问题在早期测试与单测中容易漏掉；
- 低配机器 / 核显 / 高 DPI 屏上放大更明显（GC 停顿 + 布局 + 合成叠加）。

**连带风险（不是本 bug，但同源）**

- 若后续有人「顺手」把 `computeShapeJson` 去重去掉，会立刻触发 `VideoEditingInterface.tsx:391-401` 的两次整对象 `JSON.stringify` 比较 + `setCurrentTimelineState` 全量重渲染（那里还有 `content.uiState?.currentTimelineState` 与 `currentTimelineState` 的深比较）；
- `TimelineItem` 每个片段有 17 个独立 store 订阅（`TimelineItem.tsx:246-275`、`:486-488`），`Track.tsx:117-127` 另有 10 个——每次 store 通知这些 selector 全部执行（0.146 ms @400），通知频率再升高会放大。

---

## 5. 候选修复方案

### 方案 A：拖拽期跳过 `TimelinePanel` 的整轴序列化（修掉主因 3.1）

**做法**（二选一或叠加）：

- **A1（最小）**：在 `TimelinePanel.tsx:494-510` 的订阅回调开头加 `if (state.isInteracting) return;`（或在 `isDragging || isResizing` 时直接返回）。拖拽期间 `tracks` 恒定、形状不可能变化，跳过序列化语义完全正确；松手后 `isInteracting` 变 `false` 的那次通知再走原逻辑（此时会有一次真正的形状变化需要发出）。
- **A2（更彻底）**：把无 selector 的 `useTimelineStore.subscribe(cb)` 改为按字段订阅（`subscribeWithSelector` 已启用）：只监听形状相关字段（`tracks, currentTime, totalDuration, zoomLevel, playbackRate, scrollLeft, snapToGrid, gridSize`）的引用变化，回调内再做 `computeShapeJson` 比较。这样 `isDragging/dragPreview/swapTargetItemId` 这些瞬态 `set` 根本不会进入回调；`scrollLeft` 变化才需要重算。

- **收益**：N=400 每帧直接省掉 2.55 ms 同步 CPU 与 0.42 MB 分配（N=800：5.27 ms / 0.84 MB）；GC 停顿消失；松手帧同样省掉 3.35–5.98 ms。
- **侵入性**：A1 一行；A2 约 10–20 行 + 单测（需要覆盖「形状变化仍会发出」「拖拽中不发出」「松手后发出」）。
- **风险**：A1 极低（唯一需要确认：`isInteracting` 在拖拽结束那帧变 false 时 `tracks` 是否已经同步为最终值——`dragSlice.ts` 的 `endDrag` → actor 同步 `set({ isInteracting: false, … })` 与 `commitInteraction` 内的 `moveItem` 是先后两次 `set`，松手后至少有一次通知会走正常路径；需要单测钉住「松手后 onTimelineStateChange 恰好被调用一次」）。A2 低–中（订阅条件变了，要保证 `resyncOwnerFromStore` 等路径不受影响）。
- **工作量**：A1 0.5 人日（含测试）；A2 1 人日。

### 方案 B：拆掉「swap 布尔 → 全员重渲染」（修掉次因 3.2）

**做法**：

1. **B1（关键，一行）**：把 `hasActiveSwapTarget` 从「全局订阅」改成「仅被拖片段关心」：
   ```ts
   const preview = useTimelineStore(s =>
     s.dragPreview?.itemId === item.id ? s.dragPreview : null);
   const hasActiveSwapTarget = useTimelineStore(s =>
     s.dragPreview?.itemId === item.id && s.swapTargetItemId !== null);
   ```
   因为它只影响 `isThisItemDragging` 那一个片段的透明度（`timelineItemStyles.ts:53,66`），改后行为不变，但布尔翻转只重渲染被拖的那 1 个片段，**整条轨（最多几十个片段）不再重渲染**。
2. **B2**：给 `TimelineItem` 包 `React.memo`（props 中 `item` 在拖拽期引用恒定；回调 props 来自 `TimelinePanel` 的 `useCallback`，稳定）；`Track` 同理可选。**注意**：`TimelineItem.tsx:279` 消费 `useSegmentLinksValue()`，其 Context value 以 `tracks` 引用为开关——7c81ee8f 后拖拽期 `tracks` 恒定 → Context value 恒定，memo 不会被击穿（上一轮评审 §3.5 担心的前提已消除）。
3. **B3**：把 `swapTargetItemId` 的翻转改成「值变化才 set」——现在 `actor.subscribe` 每次 `set({ swapTargetItemId: nextSwapTarget, … })` 都会写入同一个字符串/null，Zustand 的 `Object.is` 会自动跳过相同值的订阅者，所以这条已经天然成立；无需改动。真正要改的是 **B1 的订阅范围**。

- **收益**：消除翻转时的整条轨 O(N) 重渲染（实测 N=400 的 200 次移动里 16,160 次渲染中的绝大部分）；配合 A 后每帧只剩被拖 1 个片段重渲染。
- **侵入性**：B1 一行；B2 低–中（需确认所有 props 稳定 + 现有 `TimelineItem.*.test.*` 的 `?raw` 源码级断言不依赖函数书写形式）。
- **风险**：低。B2 的唯一坑是「有 prop 引用每帧变新导致 memo 失效」——memo 只当优化，不改变正确性。
- **工作量**：B1 0.5 人日；B2 1–1.5 人日 + 回归。

### 方案 C：手感与渲染层（修掉 3.3 的 (a)(b)(c)）

**做法**：

- **C1 rAF 合并 + 永远使用最新坐标**：把 `throttle` 换成「记录最新指针 → `requestAnimationFrame` 时发送最新值」的模式（每帧最多一次、尾部永远是最新位置，不是窗口首事件）；`handleLaneScroll` 也走同一合并器，消除滚动时的双倍频率。
- **C2 松手点生效**：`handlePointerUp` 里先 `sendMove(e.clientX, e.clientY)`（把松手位置作为最后一次 POINTER_MOVE），再 `endDrag`；或在机器 `applyPointerUpTarget` 里同时重算预览。修掉「松手跳一下」。
- **C3 `left` → `transform: translate3d(x, 0, 0)`**：`timelineItemStyles.ts:57` 用 `transform` 代替 `left`（`left: 0` 常量），给被拖片段 `will-change: transform`；同时把 `.timeline-item` 的 `transition: all`（`video-editing.css:660`）与内联 `transition: 'all 0.2s ease'`（`timelineItemStyles.ts:64`）收敛到只对非拖拽/非交互态、且只过渡具体属性（或 `transition-property` 白名单），避免整条轨重渲染时 N 个过渡同时计算。
- **C4 `DragTimeBadge` 不再每帧测 DOM**：拖拽开始（或 `containerRef` 变化）时缓存容器 rect 与 clip 相对位置，每帧用 `preview.startTime * pixelsPerSecond` 直接算 `left/top`；只在容器尺寸变化时重测。避免 `useLayoutEffect` 里每帧两次 `getBoundingClientRect` 强制冲刷布局。
- **C5（可选）** 虚拟化（只渲染视口内片段）——同上一轮结论：**暂不做**，与根因无关、侵入性高、会让 `querySelector([data-clip-id])`（`TimelinePanel.tsx:684`、`DragTimeBadge.tsx:62`）在未挂载片段上静默失败。

- **收益**：延迟从「一个节流窗口」降到「下一帧」；松手位置正确；被拖片段走合成器不触发布局；去掉每帧强制布局；整条轨重渲染时不再叠加 N 个 CSS 过渡。
- **侵入性**：C1/C2 低；C3 低–中（样式属性变化，需肉眼 + 现有样式单测复核）；C4 低–中。
- **风险**：C1 低（合并器语义简单，需保留 `lastPointer` 供滚动补发）；C2 低（注意「松手点在轨道外 → 不更新预览」的边界）；C3 低（`transform` 与 `left` 对 `getBoundingClientRect` 返回值等价，但 `DragTimeBadge` 的位置计算依赖真实 rect，C4 一起做更稳）。
- **工作量**：C1+C2 1 人日；C3 0.5 人日；C4 0.5 人日。

### 对比表

| 维度 | A 拖拽期跳过整轴序列化 | B 解除 swap 布尔全员订阅 | C 手感/渲染层 |
|---|---|---|---|
| 直击主因 3.1（每帧 0.42–0.84 MB 序列化 + GC） | ✅ 根除 | ❌ 未触及 | ❌ 未触及 |
| 直击次因 3.2（swap 翻转全员重渲染） | ❌ | ✅ 根除 | ❌ |
| 松手跳一下 / 16 ms 延迟 | ❌ | ❌ | ✅ |
| `left` 触发布局 / 每帧强制布局 | ❌ | ❌ | ✅ |
| 侵入性 | 极低（A1）–低（A2） | 低（B1）–中（B2） | 低–中 |
| 风险 | 极低 | 低 | 低 |
| 工作量 | 0.5–1.5 人日 | 0.5–2 人日 | 2–2.5 人日 |
| 测试影响面 | 需要新单测钉「拖拽中不发 / 松手后发」 | B1 行为等价；B2 需注意 `?raw` 源码级断言 | C1/C2 需改/补拖拽测试；C3 样式单测 |
| 可独立验收 | 是（每帧耗时数字） | 是（渲染计数） | 是（延迟/松手落点/布局次数） |

---

## 6. 推荐修复方案

**推荐按 A1 → B1 → C1/C2 → C3/C4 → A2/B2 的顺序全做（A1+B1+C1+C2 为最小可感知闭环）；C5 虚拟化不做。**

理由：

1. **A1 是性价比最高的一刀**：一行 `if (state.isInteracting) return;`，直接把每帧 2.55 ms（400 片段真实体量）与 0.42 MB 分配归零，且不改变任何领域语义——拖拽预览是视图态（7c81ee8f 已确立的契约），拖拽期间时间轴「形状」不可能变化，不为它做整轴序列化是本就应该的。**A1 先做**，用「拖拽中 shapeJson 调用 0 次、松手后 onTimelineStateChange 恰好 1 次」的测试钉住。
2. **B1 紧随其后**：同样一行级、行为等价（`hasActiveSwapTarget` 只影响被拖片段自身的透明度），但它把「每翻一次整条轨重渲染」的 O(N) 风暴直接掐掉。A1 与 B1 合起来，400 片段拖拽的每帧同步 CPU 从 ~2.6 ms（+ GC）降到 < 0.1 ms，且渲染次数从「翻动时全员」降到「只有被拖片段」。
3. **C1/C2 是「像苹果一样跟手」的另一半**：帧率再高，只要位置永远落后一个 16 ms 窗口、松手还要跳一下，用户就会觉得「不跟手、不顶级」。rAF 合并 + 松手点生效两者都是小而确定的改动，且与 A/B 正交、可独立验证（假时钟/探针已给出前后对照）。
4. **C3/C4 是渲染层收尾**：把 `left` 换 `transform`、去掉常驻 `transition: all`、让 `DragTimeBadge` 不再每帧测 DOM——这三件事在 A/B 之后单帧预算已经很宽裕，但它们决定「拖起来是否丝滑」的质感，且是专业剪辑软件（以及用户点名的「苹果手机流畅度」）的标准做法。**C3 需要单独提交/验收**（纯视觉属性改造，与逻辑修复分开才能归因）。
5. **A2/B2 是消除结构隐患的加固**：A1 解决 95% 场景，但「无 selector 的全局订阅」这个结构仍在——任何未来在 store 里新增的高频瞬态字段都会再次触发整轴序列化；A2 用字段级订阅从结构上杜绝。B2 的 `React.memo` 在 B1 之后收益下降但仍能兜住「将来某次更新导致 props 变化」的场景，可作为后续优化。
6. **虚拟化（C5）继续不做**：根因不在「渲染了多少 DOM 节点」，而在「每帧做了整轴序列化 + 无谓重渲染 + 布局/延迟」。A/B/C 之后若 800+ 片段仍不够快，再评估。

**修复后的验收门槛（供下一节点量化）**

| 验收项 | 门槛 |
|---|---|
| 拖拽期间 `computeShapeJson`（整轴 `JSON.stringify`）调用次数 | **0**（当前：每次 pointermove 1 次） |
| 拖拽期间每次 pointermove 的同步 CPU（400 片段真实体量） | **< 0.3 ms**（当前 2.58 ms） |
| 拖拽期间每次 pointermove 的堆分配（字符串） | **≈ 0**（当前 ~0.42 MB/帧） |
| `swapTargetItemId` 为 null↔非 null 翻转时重渲染的片段数 | **1**（被拖片段；当前：整条轨 N 个） |
| N=400、200 次 pointermove 期间的片段渲染次数 | 从 16 160 降到 **≤ 400**（仅被拖片段每帧 1 次） |
| 拖拽中指针位置相对真实指针的最大滞后 | **≤ 1 帧**（当前约 1 个节流窗口 ≈ 16 ms） |
| 松手时提交位置与松手点的偏差 | 磁吸槽位以内（当前：仍是最后一次被节流送达的位置） |
| 松手帧的 `endDrag` + shape 比较总耗时（400 片段） | **< 2 ms**（当前 1.10 + 3.35 ms） |
| 每次 pointermove 的强制同步布局次数（`getBoundingClientRect`/`elementFromPoint` 等） | **0**（当前：`DragTimeBadge` 2 次） |
| 拖拽期间 `onTimelineStateChange` 调用次数 | **0**，松手后 **1** |
| 400 片段拖拽主线程 | 真实 Chromium / Electron Performance 面板无 > 16 ms 长任务（**仍需人工复核**） |

---

## 附录 A：本轮探针（临时文件，已全部删除）

以下探针用于第 3 节数字，跑完即删，未入库；保留源码以便复现。

**A.1 `__probe_drag_residual.test.ts`（每帧 store 成本 / 通知次数 / selector 成本）**

```ts
// 核心：构造 N 个 2 s 视频片段，先 startDrag 再反复 updateDrag，分别测
// (a) 纯 store updateDrag  (b) 每次 move 触发的通知数  (c) 全部 N×17 个 selector 的耗时
const beforeNotif = useTimelineStore.subscribe(() => { notifications += 1; });
get().updateDrag({ type: 'POINTER_MOVE', clientX: 12, clientY: 0, deltaX: 12 });
// 输出（N=100 / 400 / 800）：
// {"N":100,"notificationsPerMove":1,"storeUpdateDragMs":0.091,"shapeJsonMs":0.067,"selectorsAllItemsMs":0.038,"swapScanMs":0.003}
// {"N":400,"notificationsPerMove":1,"storeUpdateDragMs":0.059,"shapeJsonMs":0.298,"selectorsAllItemsMs":0.146,"swapScanMs":0.003}
// {"N":800,"notificationsPerMove":1,"storeUpdateDragMs":0.059,"shapeJsonMs":0.657,"selectorsAllItemsMs":0.148,"swapScanMs":0.007}
```

**A.2 `__probe_stringify.test.ts` / `__probe_drag_panel_sub.test.ts`（整轴序列化成本，真实体量片段）**

片段带 `sentenceSegments`（6 句）、长文件名、`url/cacheUrl/serverUrl/thumbnailUrl/metadata`；`computeShapeJson` 逻辑逐字抄自 `TimelinePanel.tsx:319-338`；`__probe_drag_panel_sub` 把同款订阅挂到 store 上再测每次 `updateDrag` 的墙钟耗时。

```
{"N":100,"shapeJsonMs":0.607,"bytes":105241}
{"N":400,"shapeJsonMs":2.553,"bytes":420841}
{"N":800,"shapeJsonMs":5.272,"bytes":841942}

// 挂上 TimelinePanel 式订阅后每次 pointermove 的墙钟耗时：
{"N":100,"perMoveWallMs_noPanelSub":0.099,"perMoveWallMs_withPanelSub":0.734}
{"N":400,"perMoveWallMs_noPanelSub":0.080,"perMoveWallMs_withPanelSub":2.581}
{"N":800,"perMoveWallMs_noPanelSub":0.056,"perMoveWallMs_withPanelSub":4.784}
```

**A.3 `__probe_swap_toggle.test.ts`（swap 布尔翻转次数）**

```ts
// N=100，clip-0 按住中部，dx 从 20 到 9000 步进 10（共 899 次 POINTER_MOVE）
let lastActive = get().swapTargetItemId !== null;
useTimelineStore.subscribe((s) => { const a = s.swapTargetItemId !== null; if (a !== lastActive) { flips++; lastActive = a; } });
// 输出：
// {"moves":899,"flips":179,"itemsPerEvent":100,"impliedItemRenders":17900}
```

**A.4 `__probe_render_count.test.tsx`（按 TimelineItem 的真实 selector 组合统计渲染次数）**

```tsx
function Item({ id }: { id: string }) {
  renders += 1;
  useTimelineStore((s) => s.selectedItems.includes(id));
  useTimelineStore((s) => s.isDragging);
  useTimelineStore((s) => s.isResizing);
  useTimelineStore((s) => s.isInteracting);
  useTimelineStore((s) => (s.dragPreview?.itemId === id ? s.dragPreview : null));
  useTimelineStore((s) => s.swapTargetItemId === id);
  useTimelineStore((s) => s.swapTargetItemId !== null);
  useTimelineStore((s) => s.editingSubtitleId);
  useTimelineStore((s) => s.zoomLevel);
  useTimelineStore((s) => s.activeTool);
  useTimelineStore((s) => s.tracks.find((t) => t.id === 'video-track-1')?.isLocked ?? false);
  return null;
}
// 输出（200 次 act(updateDrag)）：
// PROBE_RENDER {"N":100,"moves":200,"rendersDuringMoves":4160,"rendersPerMove":20.8,"rendersPerItemPerMove":0.21}
// PROBE_RENDER {"N":400,"moves":200,"rendersDuringMoves":16160,"rendersPerMove":80.8,"rendersPerItemPerMove":0.2}
```

**A.5 `__probe_swap_commit.test.ts`（松手帧成本）**

```
{"N":100,"endDragMs":2.482,"rebuiltItems":100,"shapeJsonAfterCommitMs":1.113,"bytes":96877}
{"N":400,"endDragMs":1.104,"rebuiltItems":400,"shapeJsonAfterCommitMs":3.35,"bytes":388177}
{"N":800,"endDragMs":1.62,"rebuiltItems":800,"shapeJsonAfterCommitMs":5.977,"bytes":776877}
```

**A.6 `__probe_pointerup.test.ts`（松手点是否生效）**

```
{"previewStartBeforeRelease":2.5,"committedStartTime":2,"expectedIfReleaseApplied":6}
```

**A.7 `throttle` 假时钟模拟（`.tmp_throttle_check.js`，逐字复制 `TimelinePanel.tsx:72-90`）**

```
events   = [0ms:0, 5ms:12, 10ms:24, 20ms:48, 25ms:60, 30ms:72, 40ms:96, 45ms:108, 60ms:144, 65ms:156]
实际送达 = [16ms:0, 32ms:48, 48ms:96, 64ms:144, 80ms:156]
```

（16 ms 处的尾部回调带的是 0 ms 事件的坐标 0；32 ms 处带的是 20 ms 事件的 48。）

---

## 附录 B：证据索引（file:line）

| 编号 | 位置 | 证明什么 |
|---|---|---|
| E1 | `src/components/video/timeline/TimelinePanel.tsx:494-510` | `useTimelineStore.subscribe(cb)` **无 selector**，每次 `set` 都回调 |
| E2 | `src/components/video/timeline/TimelinePanel.tsx:319-338` | `computeShapeJson` = `JSON.stringify({ tracks, … })` 整轴序列化 |
| E3 | `src/components/video/timeline/TimelinePanel.tsx:501-505` | 先序列化完整 `tracks` 再比较，拖拽期间必然判等丢弃 → 每帧白算 |
| E4 | `src/components/video/timeline/store/useTimelineStore.ts:50-58` | `subscribeWithSelector` 中间件：不传 selector 即全局监听 |
| E5 | `src/components/video/timeline/store/slices/dragSlice.ts:315-338` | 每次 pointermove 的 actor `set` 只写瞬态字段（1 次通知） |
| E6 | `src/components/video/timeline/store/slices/dragSlice.ts:373-387` | `updateDrag` 只转发事件，不再写聚合体（7c81ee8f 有效） |
| E7 | `src/components/video/timeline/TimelineItem.tsx:258` | 每个片段订阅 `swapTargetItemId !== null`（全员订阅） |
| E8 | `src/components/video/timeline/timelineItemStyles.ts:53,66` | 该布尔只影响被拖片段的透明度 → 对其它片段是无用订阅 |
| E9 | `src/components/video/timeline/domain/services/DragCalculationService.ts:49-88` | `findSwapTarget` 在进入/离开邻居中间 60% 带时返回/清除 swap 目标 |
| E10 | `src/components/video/timeline/TimelineItem.tsx:226` | 组件定义处无 `React.memo`（全文件 grep `memo(` 无匹配） |
| E11 | `src/components/video/timeline/Track.tsx:94,691-705` | `Track` 无 memo，且无条件渲染 `track.items.map` 全部片段 |
| E12 | `src/components/video/timeline/TimelinePanel.tsx:72-90` | `throttle` 尾部回调补发**第一个事件**的参数 |
| E13 | `src/components/video/timeline/TimelinePanel.tsx:611` | `handlePointerMove` 用 `throttle(…, 16)`（setTimeout 式，非 rAF） |
| E14 | `src/components/video/timeline/TimelinePanel.tsx:620-632` | `handlePointerUp` 只更新 `targetTrackId`，不更新预览起点 |
| E15 | `src/components/video/timeline/domain/machines/dragMachine.ts:429-434` | `applyPointerUpTarget` 只改 `targetTrackId` |
| E16 | `src/components/video/timeline/domain/machines/dragMachine.ts:386-395` | `exceedsThreshold` 守卫（解释为何按着不动不卡） |
| E17 | `src/components/video/timeline/timelineItemStyles.ts:57` | 用布局属性 `left` 定位（每帧触发 Layout+Paint） |
| E18 | `src/components/video/timeline/timelineItemStyles.ts:64` | 非拖动片段带内联 `transition: 'all 0.2s ease'` |
| E19 | `src/styles/video-editing.css:660` | `.timeline-item` 常驻 `transition: all 0.2s` |
| E20 | `src/components/video/timeline/DragTimeBadge.tsx:58-74` | 每帧 `useLayoutEffect` 里 `querySelector` + 两次 `getBoundingClientRect`（强制同步布局） |
| E21 | `src/components/video/timeline/TimelinePanel.tsx:613-618` | `handleLaneScroll` 不节流地 `sendMove` |
| E22 | `src/components/video/timeline/store/slices/dragSlice.ts:248` | 松手时 `moveItem(item, originalStartTime)` 触发一次全量 `_syncDerivedState` |
| E23 | `src/components/video/timeline/store/slices/timelineSlice.ts:245-274,603-617` | `moveItem` → `_syncDerivedState` → `aggregate.toPlainObject()` 重建全部 item |
| E24 | `src/components/video/timeline/TimelineItem.tsx:265-268,486-488` | 每片段两处 O(T) `tracks.find`（已测，量小，列遗留） |
| E25 | `src/components/video/VideoEditingInterface.tsx:1692` | `onTimelineStateChange` → `setCurrentTimelineState`（若去重被打破则全量重渲染） |
| E26 | `src/components/video/VideoEditingInterface.tsx:391-401` | 父组件对 `currentTimelineState` 的两次整对象 `JSON.stringify` 深比较 |

---

## 附录 C：边界声明

- **未写修复代码**（任务约束）；
- **未 `git commit`**（任务约束）；
- 临时探针与临时脚本已全部删除，工作区无残留（`git status` 中无 `__probe_*` / `.tmp_*.js|py`）；
- **未在真实 Chromium / Electron 中做 Performance 面板复核**：复现路径需要完整三件套 + 人工手势；本轮以进程内探针量化「同步 CPU 下限、store 通知数、序列化字节数、重渲染次数、松手点偏差、节流滞后」作为替代取证，真实主线程长任务仍留给修复节点按 §2.4 / 验收表人工复核。

---

## 评审补充证据（评审节点补录，HEAD `604b2bba`）

> 评审节点独立重读了 §3 与附录 B 引用的全部代码（行号、语义逐条核对；另重跑 `npx vitest run src/components/video/timeline/store/slices/__tests__/dragSlice.previewIsolation.test.ts` → **5 passed**，确认 7c81ee8f 的契约仍成立）。以下补录原报告缺失的代码证据（编号接续附录 B）与 3 处口径更正。

| 编号 | 位置 | 证明什么 |
|---|---|---|
| E27 | `node_modules/zustand/esm/middleware.mjs:247-268`；`node_modules/zustand/esm/vanilla.mjs:4-15` | `subscribeWithSelector`：只传一个参数时 `let listener = selector` 原样挂到 `api.subscribe`，`listeners.forEach(l => l(state, previousState))` 每个 `setState` 必回调。E1/E4 成立，不存在"仅部分通知"的余地 |
| E28 | `src/components/video/timeline/domain/machines/dragMachine.ts:665-668` | `isInteracting(snapshot) { return !snapshot.matches('idle'); }` → `detecting` 与 `committed` 都算 `true`（A1 守卫覆盖整个手势含提交期） |
| E29 | `src/components/video/timeline/domain/machines/dragMachine.ts:647-658` | `isDragging` 只匹配 `dragging/previewing`，`isResizing` 只匹配 `resizing*` → 进入 `committed` 后两者均为 `false`。即 **`if (state.isDragging \|\| state.isResizing) return;` 与 `if (state.isInteracting) return;` 不等价**：前者在提交期放行多次序列化，也不能跳过 `detecting` |
| E30 | `src/components/video/timeline/store/slices/dragSlice.ts:315-337`；`dragMachine.ts:613-618` | 提交期时序：`committed` 快照的订阅先 `set({ isDragging:false, isInteracting:true, … })` → `commitInteraction()` 内 `moveItem/autoOrganize → _syncDerivedState` 写 `tracks`（此时 `isInteracting` 仍 `true`）→ 清 `swapTargetItemId` → `actor.send({COMMIT_COMPLETE })` → 转 `idle` → 订阅再 `set({ isInteracting:false, dragPreview:null, … })`。**唯一一次 `isInteracting:false` 的通知发生在提交完成之后，且 `tracks` 已是最终值** → A1 既不丢最终形状，又只会在松手时序列化 1 次 |
| E31 | `src/components/video/timeline/TrackContainer.tsx:290-295` → `TimelinePanel.tsx:1507-1519` → `timelineSlice.ts:558-562`；`TimelinePanel.tsx:327` | 拖拽中滚动还有第二条原报告未记的通路：DOM `scroll` → `onScroll` → `handleTrackScroll` → `setScrollLeft` → store 通知 → `computeShapeJson` 因 `scrollLeft` 属于形状字段而**结果改变** → `onTimelineStateChange` 触发 → `VideoEditingInterface.tsx:1692-1696` `setCurrentTimelineState` 重渲染 + `:391-401` 两次整对象 `JSON.stringify` 深比较（E26）。原报告只把该旁路归到 `handleLaneScroll` 的未节流 `sendMove` |
| E32 | `src/components/video/timeline/TimelineItem.tsx:246-250,303-304`（全文件 grep：`isDragging`/`isResizing` 仅用于这两行布尔） | `isDragging`/`isResizing` 是**全员订阅**：拖拽第一次越过阈值那一刻 `isDragging` 由 `false→true`，全部 N 个片段的选择器都判不等 → 整条轨重渲染一次（落在「200 次移动」统计窗口内）。**B1 单做达不到 §6 的「≤400 次渲染」门槛**，需补 B1b（见评审结论） |
| E33 | `src/components/video/timeline/__tests__/test-utils/compileComponent.ts:61-67`；`TimelineItem.*.test.*` 6 个文件（`TimelineItem.audio.test.ts:78`、`.detachMenu.test.tsx:88`、`.inlineSubtitleEdit.test.ts:40`、`.missingMaterial.test.tsx:56`、`.nestedControls.test.ts:47`、`.segmentLabel.test.tsx:70`）；`Track.*.test.*` 4 个文件（`EmptyTrackStrip.test.tsx`、`Track.detachAudio.test.tsx:61`、`Track.muteButton.test.tsx:54`、`Track.volumePopover.test.tsx:45`） | `compileComponent` 要求默认导出 `typeof component === 'function'`；`React.memo(...)` 返回的是对象（`$$typeof: Symbol(react.memo)`）→ **B2 会当场打断这 10 个 `?raw` 套件**，不是「低风险、只需注意」 |
| E34 | `dragMachine.ts:329`（`targetTrackId: event.targetTrackId ?? context.trackId`）、`:429-434`、`:483-487`；`exceedsThreshold` `:386-395` | C2 两个必守边界：① `detecting` 期（未过阈值）发 `POINTER_MOVE` 会触发 `exceedsThreshold`，把一次点击变成拖拽；② 松手点在所有轨道之外时，`sendMove` 传 `targetTrackId:null` 会回落成**源轨**，随后 `applyPointerUpTarget` 的 `null ?? context.targetTrackId` 保留的正是这个被回退的值 → 跨轨拖到轨道边缘外松手会静默变成同轨提交 |
| E35 | `src/components/video/timeline/__tests__/timelineItemStyles.test.ts:38-42,49-52` | 既有单测明确断言 `s.left === '100px'` 与 `s.transition === 'all 0.2s ease'` → C3 换 `transform` 必须同步改这两条，不能只做「肉眼复核」 |
| E36 | `src/styles/video-editing.css:658-663,685-688`；`timelineItemStyles.ts:64`；全仓 grep 无任何 `className` 施加 `dragging` | 内联 `transition` 优先级高于 `.timeline-item` 的 CSS `transition`，E19 不是叠加项（E18 才是生效值）；且**重渲染本身不会触发 CSS transition**，只有具体属性值变化才会 → 原报告「整条轨重渲染时对每个属性做过渡计算」为过度表述（`dragging` 类当前是死样式，与 C3 的 `transform` 无冲突） |
| E37 | `TimelinePanel.tsx:353-355` | 面板自己的 `useShallow` 只含 `isDragging/isResizing/isInteracting`，pointermove 不改变它们 → 面板**不**因 pointermove 重渲染；主因确实只在无 selector 的 `subscribe` 回调里 |
| E38 | 评审重跑 `dragSlice.previewIsolation.test.ts` → `5 tests passed`（36 ms） | E5/E6「每次 pointermove 仅 1 次通知、`tracks` 引用恒定、0 个 item 换身份」仍然成立 |

**口径更正（3 处，评审新增）**

1. **`§5 方案 A 收益`「松手帧同样省掉 3.35–5.98 ms」不准确**：A1 只是把提交期中间几次通知（`moveItem` 基线、`autoOrganize` 等，各自 `_syncDerivedState` 换新 `tracks` 身份）跳过，**松手完成的那一刻仍有且仅有 1 次整轴序列化**（附录 A.2 / A.5：N=400 为 2.553 / 3.35 ms，N=800 为 5.272 / 5.977 ms）。据此，§6 验收表「松手帧 `endDrag` + shape 比较总耗时 < 2 ms（当前 1.10 + 3.35 ms）」**在 A1/B1/C1/C2 下不可达**（1.10 + 2.55 ≈ 3.65 ms @400），该门槛需按评审结论修订，或在另一独立提交中把 `JSON.stringify` 去重换成引用/版本号比较（属 `timelineSlice` 语义变更，超出最小 diff）。
2. **`§3.2` 漏了另一类全员重渲染**：除 `hasActiveSwapTarget` 翻转外，`isDragging`（`TimelineItem.tsx:247`）在跨阈值时 `false→true` 也会让全部 N 个片段各重渲染一次（E32）；`isInteracting` 在按下进入 `detecting` 与松手回 `idle` 各一次。它们是一次性（非每帧），但直接决定「200 次移动片段渲染次数」能否达标。
3. **`§3.3(c)` `transition: all` 的归因偏重**：见 E36。`left` 定位与 `DragTimeBadge` 每帧两次 `getBoundingClientRect` 的强制布局是真实的；「N 个 CSS 过渡同时计算」不是。

---

## 评审结论（Review Verdict）

### 一、证据链审计

| 审计项 | 结论 |
|---|---|
| §3.1–§3.3 引用的代码真的在失败路径上执行吗？ | **是**。逐条核对 E1–E26 与补录 E27–E37：`TimelinePanel.tsx:493-510` 无 selector 订阅在每次 `set` 执行（E27 已从 zustand 源码证明）；`computeShapeJson`（`:319-338`）确为整条 `tracks` 的 `JSON.stringify`；`TimelineItem.tsx:258` 全员订阅与 `timelineItemStyles.ts:53,66` 的「只对被拖片段生效」吻合；`throttle`（`:72-90`）尾部确带窗口首事件参数；`handlePointerUp`（`:620-632`）确不写回预览起点；`DragTimeBadge.tsx:58-74` 确每帧 `querySelector` + 2 次 `getBoundingClientRect`。无捏造行号、无越界外推 |
| 引用的证据能解释观察到的症状吗？ | **能，且量级基本闭合**：主因 3.1（N=400 每帧 2.55 ms 同步 CPU + 0.42 MB 字符串分配 → GC 停顿）、次因 3.2（swap 布尔翻转 → 整轨 O(N) 重渲染，实测 16,160 次 / 200 次移动）、3.3(a)(b)（16 ms 节流滞后 + 松手点未生效）三者正交，分别对应用户的「卡」「顿一下」「不跟手/松手跳一下」。评审补录 E32/E31 后，边界开销也归位 |
| 有反例或替代解释被漏掉吗？ | **有 2 处补充（E31/E32）与 3 处口径更正（见上）；无被证伪的根因**。另：拖拽中若正在播放，`setCurrentTime`（引擎 ~10 Hz）与 `setScrollLeft` 也会进入同一订阅；A1 会把它们延后到松手那次统一发出（不丢失，因为最终通知读当前 store state）——这是 A1 的**预期语义**，但修复节点须知道 |
| 前轮修复是否仍有效 | **有效**：评审重跑 `dragSlice.previewIsolation.test.ts` 5 例全绿（E38）；一次 pointermove 仍只有 1 次 store 通知、`tracks` 引用恒定 |

### 二、候选方案审计

**A1（`TimelinePanel.tsx:494` 订阅回调开头 `if (state.isInteracting) return;`）**

- **正确性证明（新增）**：E28/E29/E30 —— `committed` 快照里 `isInteracting` 仍为 `true`（所以提交期的 `moveItem`/`autoOrganize` 写 `tracks` 的通知全部被跳过），随后 `COMMIT_COMPLETE → idle` 的订阅回调 `set({ isInteracting:false, dragPreview:null })` 是在提交**之后**的唯一一次 `isInteracting:false` 通知，此时 `computeShapeJson` 读到的正是最终 `tracks`。因此「最终形状不会丢，且只在松手时序列化 1 次」。
- **必须写 `state.isInteracting`，不能沿用原文括注的「或 `isDragging || isResizing`」**：`isDragging/isResizing` 在 `committed` 快照为 `false`（E29），提交期中间通知不会被跳过；也不覆盖 `detecting`。
- **边界覆盖**：`detecting` 期（按下未过阈值）无形状变化；`ESC`/`pointercancel`/`blur` → `cancelDrag` → `ESCAPE` → `idle` 的订阅回调同样带 `isInteracting:false`，会正常发出；`replaceTimelineAction` 第 89 行先 `cancelDrag()` 再写入（`replaceTimeline.ts:89`），写入时 `isInteracting` 已为 `false` → 正常发出；拖拽中滚动/缩放/播放推进导致的 `scrollLeft`/`zoomLevel`/`currentTime` 变化被**延后**到松手那次通知，不丢失，也不产生每帧 `onTimelineStateChange`（E31）。**结论：A1 语义正确、风险极低。**
- **未覆盖**：松手帧仍付 1 次整轴序列化（~2.55 ms @400），见口径更正 1；A1 也不改变「无 selector 全局订阅」这一结构隐患（A2 的职责）。

**A2（改字段级订阅）**

- 结构上更干净，但**在松手这一帧比 A1 更差**：`_syncDerivedState`（`timelineSlice.ts:603-617`）每次都 `set({ tracks: plain.tracks … })` 换新 `tracks` 身份；一次同轨提交里 `commitMove` 的基线 `moveItem`（`dragSlice.ts:248`）与 `autoOrganize` 至少各触发一次 `_syncDerivedState` → 按 `tracks` 引用订阅会各触发一次回调、各序列化 1 次（其中一次结果相同被丢弃，代价照付）。A1 在松手帧只算 1 次。
- 另有两处落地细节原报告未写：① 多字段 selector 返回对象时默认 `Object.is` 永远判不等（`middleware.mjs:252`），必须传 `{ equalityFn: shallow }` 或拆成多个标量订阅；② `scrollLeft` 属于形状字段，拖拽中滚动时 A2 仍会每次 `scroll` 触发回调并序列化（A1 会延后）。**结论：作为 A1 之后的加固项推迟，不替代 A1。**

**B1（收窄 `hasActiveSwapTarget` 订阅）**

- **行为等价性证明**：`TimelineItem.tsx:251-253` 的局部 `dragPreview` 仅在 `dragPreview.itemId === item.id` 时非空；`:303` `isThisItemDragging = isDragging && dragPreview !== null`；`timelineItemStyles.ts:53,66` 的 `hasActiveSwapTarget` 只进入 `draggedOpacity`，而它只在 `isThisItemDragging` 为真时被读取。因此新 selector `s.dragPreview?.itemId === item.id && s.swapTargetItemId !== null` 对所有「有视觉作用」的片段与原 `s.swapTargetItemId !== null` 逐值相等，对其余 N-1 个片段永远是 `false`、不再翻转。B1 成立。
- **但 B1 单独达不到 §6 的「N=400、200 次 pointermove 片段渲染 ≤400」门槛**（E32）：跨阈值那一次 `isDragging` 全局翻转就会产生 400 次全员重渲染，加上被拖片段每帧 200 次与 `isSwapTarget` 翻转 2×k 次，必然 >400。**必须配 B1b**：把 `TimelineItem.tsx:247-248,303-304` 的全局 `isDragging`/`isResizing` 订阅合并为「本片段」判定：
  ```ts
  const isThisItemDragging = useTimelineStore(s => s.isDragging && s.dragPreview?.itemId === item.id);
  const isThisItemResizing = useTimelineStore(s => s.isResizing && s.dragPreview?.itemId === item.id);
  ```
  与旧式 `isDragging && (dragPreview !== null)` 完全等价（全文件仅这两处使用 `isDragging`/`isResizing`）。`isInteracting` 仍需保留全局订阅（`handleHoverMove`/`handleHoverLeave` 用它，且 `TimelineItem.hoverZone.test.ts:26-27` 以源码断言钉住其写法），其每次手势仅翻 2 次 → 一次性 2×N 渲染可接受，不列入本次改动。

**B2（`React.memo`）**

- **会打断既有测试**：`compileComponent.ts:61-67` 要求默认导出为函数；`React.memo` 返回对象 → 6 个 `TimelineItem.*.test.*` 与 4 个 `Track.*.test.*`（E33）直接抛 "compiled module has no default component function export"。要让 B2 落地得先改共享测试工具（解包 memo），已不是「低–中」的一行级改动。
- 在 B1+B1b 之后，`TimelineItem` 已不再因父级/兄弟变化重渲染，`React.memo` 的边际收益接近零。**结论：暂缓。**

**B3**：原报告判断属实——`actor.subscribe` 每次会把同一个 `swapTargetItemId` 写回，Zustand 对同值跳过通知，不需要改。

**C1（rAF 合并 + 总用最新坐标）**

- 能根治 3.3(a)：尾部永远是本帧最新坐标、最多一帧延迟。**边界补充（评审）**：(i) 必须在 `handlePointerUp` 与 effect cleanup 中 `cancelAnimationFrame` 挂起帧，否则松手后迟到的 `POINTER_MOVE` 会打进下一次手势；(ii) 保留 `lastPointer` 以便 `handleLaneScroll` 重发；(iii) 源码级测试 `TimelinePanel.dragScroll.test.ts:21-22` 断言了 `deltaX: clientX - dragStartXRef.current + scrollOffsetSincePress()` 与 `addEventListener('scroll', handleLaneScroll`，改写时需保留这两行形态或同步改测试。

**C2（松手点写回预览）**

- 方向正确，但原报告的「先 `sendMove` 再 `endDrag`」**有两个未写出的坑**（E34）：① 必须仅在「已过阈值」后发送（`dragMachine.ts:483-487`：`detecting` 状态 `POINTER_UP` 直接算点击；若在 `detecting` 期先发 `POINTER_MOVE` 且位移超过阈值 `exceedsThreshold`，点击会被误判成拖拽）；② 松手点在轨道外时 `sendMove` 带 `targetTrackId:null`，`previewFor`（`dragMachine.ts:329`）会回落为 `context.trackId`（源轨），接着 `applyPointerUpTarget` 的 `e.targetTrackId ?? context.targetTrackId`（`:429-434`）保留的就是这个回退值 → 跨轨拖出轨道松手会被静默改回同轨。修法：松手那次的 `sendMove` 把 `targetTrackId` 传成 `trackIdAt(x,y) ?? dragActor.getSnapshot().context.targetTrackId`，或仅在落点解析到轨道时才用新值。原第 621 行的「scrollOffset≠0 时 sendMove」随之可删除（同一动作已覆盖）。C2 同样适用于 resize 的松手点（同一迟滞），但需回归 `dragSlice.resizeCommit` 等。

**C3（`left` → `transform: translate3d` + 过渡收敛）**

- 收益真实（合成器路径不触发布局），但：① 必改 `timelineItemStyles.test.ts:38-42` 与 `:49-52`（E35）；② 「去掉 `.timeline-item` 的 CSS `transition: all`」在级联上是冗余清理（E36：内联已覆盖），真正需要收敛的是 `timelineItemStyles.ts:64` 的内联 `transition`，只对 `opacity/box-shadow` 等实际会变的状态属性设过渡；③ ``.timeline-item.dragging`（`video-editing.css:685-688`）当前无代码使用，但若未来启用，其 `transform` 会被内联 `transform` 覆盖，需同时迁移该规则。**结论：可做，但单独提交并改测试；不要与 A1/B1 同提交（否则掉帧复现时无法归因）。**

**C4（`DragTimeBadge` 不再每帧测 DOM）**

- 原报告称「每帧用 `preview.startTime * pixelsPerSecond` 直接算 left/top」——**`pixelsPerSecond` 与车道纵向原点目前没有传给 `DragTimeBadge`（它只收到 `containerRef`）**，需要新增 props 或读 store；且拖拽中横向滚动、跨轨切换（车道 top 变化）、Ctrl+滚轮缩放都会让映射失效，必须一并重测/重算。这不是「低–中」，而是需要独立设计 + 位置断言测试的小改。另：§6 验收表「每次 pointermove 强制布局 0 次」在 C4 落地前不可能达到（当前 2 次/帧）。**结论：推迟单独提交，或把该门槛标注为「C4 后达标」。**

**C5（虚拟化）**：同意不做，且原报告已给出 `querySelector([data-clip-id])` 在未挂载节点上静默失败的功能性理由。

### 三、最终推荐修复（唯一）

> **最终推荐：把「A1（`if (state.isInteracting) return;`）+ B1（收窄 `hasActiveSwapTarget`）+ B1b（把 `isDragging`/`isResizing` 合并为“本片段”选择器）」作为本次修复的唯一核心改动，同一提交落地；同一工单第二阶段做 C1 + C2 的跟手修正（必须按 E34 的两个边界实现）；C3、C4 各自独立提交；A2、B2 推迟；C5 不做。**

理由：

1. **A1 是唯一直接、完整归零主因 3.1 的最小改动，且语义无损已被代码时序证明（E30）**：`committed → idle` 的最终通知必在提交写盘之后到来，A1 只跳过所有中间空转（包括每次 pointermove 以及提交期的 `moveItem`/`autoOrganize` 序列化），拖拽期 `computeShapeJson` 调用 0 次、松手时 1 次。「松手帧仍有一次 2.55 ms @400」是一次性成本，不属于每帧卡顿；不要为它把 `timelineSlice` 的 `_syncDerivedState` 一起改（超出最小 diff）。
2. **B1 + B1b 是消除次因 3.2 与阈值全员重渲染的最小等价组合**：二者都有明确等价性证明（上），不改变任何视觉或领域语义；只做 B1 会因 E32 在验收门槛上「看起来没修好」（渲染计数仍 >400），而 B1b 仅两行，必须随 B1 同交。
3. **C1 + C2 是「苹果级跟手」的必要条件，且与 A/B 正交**：位置永远落后一个节流窗口 + 松手后跳一下，即使帧率满分用户也会觉得不跟手。按 E34 的边界修正后风险低，可独立验收（最大滞后 ≤1 帧、提交落点=松手点）。
4. **拒绝把它做成 A2 为主**：A2 在松手帧会付 2–3 次整轴序列化（`_syncDerivedState` 每次换新 `tracks` 身份），且拖拽中滚动仍会触发（`scrollLeft` 是形状字段），需要在字段订阅上再加 `shallow` 等值器——结构性更好但当前时机不如 A1 直接；作为 A1 之后的加固，不在本次。
5. **拒绝 B2 / C3 / C4 并入本次**：B2 会打断 10 个 `?raw` 测试且 B1 后收益近零；C3/C4 属渲染层属性改造，必须单独提交才能归因，且 C3 必改既有单测、C4 需补 props 与滚动/跨轨/缩放边界。
6. **C5 虚拟化继续不做**：根因不在 DOM 数量；虚拟化会让 `querySelector([data-clip-id])` 的滚动定位（`TimelinePanel.tsx:683-705`）与 `DragTimeBadge.tsx:62` 在未挂载片段上静默失败。

### 四、验收门槛修订（给修复节点，替换 §6 中 4 条）

| 原门槛 | 评审裁定 |
|---|---|
| 松手帧 `endDrag` + shape 比较总耗时 < 2 ms（400 片段） | **不可达，修订为**：A1 后拖拽期 `computeShapeJson` **0 次**；松手恰 **1 次**整轴序列化，N=400 松手总耗时 **≤ 5 ms**（一次性，不进每帧预算）。若要 <2 ms，须另开「形状去重改引用/版本号比较」任务 |
| 拖拽期间 `onTimelineStateChange` 调用 0 次，松手后 1 次 | 修订为：拖拽期间 **0**；松手且确有编辑时 **1**；原位松手/取消 **0**（原样正确，只是门槛写法需覆盖原地松手） |
| N=400、200 次 pointermove 期间片段渲染次数 ≤400 | 仅在 **B1 + B1b** 都落地后才可达；仅 B1 不可达（E32）。注释写明「含跨阈值那一次」 |
| 每次 pointermove 强制同步布局 0 次 | 依赖 **C4**；C4 落地前为 2 次/帧（`DragTimeBadge.tsx:69-70`）；若 C4 推迟，该门槛标为「C4 后达标」而非本次失败 |
| 其余门槛（`tracks` 引用恒等、item 换身份 0、通知 ≤1、`swapTargetItemId` 翻转为 1 个片段、松手落点、真实 Chromium 人工复核） | 维持不变；真实 Chromium / Electron 的性能面板复核仍为**修复节点的必做项**（本轮评审同样无法完成人工手势，D-6 的诚实声明继续有效） |

### 五、给修复节点的硬约束（评审补充）

1. **不得**用 `isDragging || isResizing` 替代 `state.isInteracting` 作为 A1 守卫（E29）。
2. **C2 必须先确认已过阈值**（`isDragging || isResizing`，不是 `isInteracting`），且松手点在轨道外时**保留** `context.targetTrackId`（E34）。
3. **C1/C2 必须 `cancelAnimationFrame`** 未发的帧回调，并在 effect cleanup 中清理；保留 `lastPointer` 给 `handleLaneScroll`。
4. **B1/B1b 之外不要动 `isInteracting` 的订阅**（`TimelineItem.hoverZone.test.ts:26-27` 有源码级断言）。
5. **C3 若做，同步改 `timelineItemStyles.test.ts:40,50`**，且只收敛内联 `transition` 的具体属性。
6. 评审节点**未修改任何源码、未 `git commit`**，仅在本文件中补录证据（E27–E38 + 口径更正）并追加本节。
