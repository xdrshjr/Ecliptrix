# 剪辑轨道面板拖拽卡顿 —— 根因分析

**Bug 标识**：`timeline-drag-jank-many-clips`
**节点职责**：诊断（本节点不写修复代码）
**结论先行**：卡顿**不是**拖拽数学或 store 计算造成的（实测每帧仅 0.1–0.8 ms），而是**每一帧 pointermove 都会把整条时间轴的所有片段重新渲染一遍**——拖拽预览被写进领域聚合体，导致 `tracks` 数组与全部 item 对象每帧换新身份，而 `Track` / `TimelineItem` 都没有 `React.memo`，于是渲染量从 O(1) 放大到 O(N)。素材越多，N 越大，卡顿越明显——与用户描述完全一致。

---

## 1. 问题描述

在视频编辑任务中，剪辑轨道面板（`src/components/video/timeline/`）在上方素材面板的素材变多、时间轴上片段（clip）变多之后，用户拖拽片段会变得非常卡顿，无法达到达芬奇一类专业剪辑软件「跟手、不掉帧」的体验。

用户可见症状：

- 拖动片段时画面明显滞后于鼠标，松手后位置「跳一下」才落定；
- 片段越多（尤其 100+ 片段）越卡，片段少时几乎无感；
- 拖动过程伴随整体界面（不仅是轨道面板）的粘滞感；
- 缩放/滚动轨道本身不算太卡，**只有拖拽**特别卡。

最后一条是关键线索：滚动只改 `scrollLeft`，不碰 `tracks`；拖拽每帧都改 `tracks`。这直接把嫌疑锁定在「拖拽期间 `tracks` 的高频变化」上。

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

若走桌面端完整链路，则用 `cd desktop && npm run dev`（Electron + 后端 + Next 三件套一起拉起）。以下步骤在浏览器 `npm run dev` 下即可复现，无需打包。

### 2.2 构造「片段很多」的时间轴

不需要真实素材也能复现拖拽路径，但用真实素材最贴近用户场景：

1. 打开首页 → 新建（或打开）一个**视频剪辑**任务，进入编辑器。
2. 在顶部素材面板导入 **1 个 30 秒以上的视频**（或任意 5 个短视频，让素材列表「变多」，与用户描述一致）。
3. 把该视频素材**重复拖入视频轨 1 约 100 次**，形成 100 个首尾相接的片段。
   - 若要更快得到 100 个片段：先拖入 1 个，然后反复按 `Ctrl+V`（复制粘贴片段），或用工具栏「分割」在轨道上连续切分。
4. 确认轨道底部状态栏显示的材料数为 100（`TrackContainer` 底部会显示 `材料: N`）。

### 2.3 观察卡顿

5. 按住视频轨上任意一个片段的**中部**（不是边缘，边缘是裁剪），开始横向拖动。
6. 保持拖动并快速左右甩动鼠标。

**现象**：鼠标已经移动，片段明显滞后；松手后片段再「补跳」到最终位置。片段 20 个时基本跟手，100 个时肉眼可见掉帧，200–400 个时拖动几乎不可用。

### 2.4 量化取证（关键步骤）

用 Chrome DevTools 的 Performance 面板把「卡」变成数字：

7. 打开 DevTools → **Performance** → 点录制（⚫）。
8. 在轨道上拖动片段约 3 秒，松手，停止录制。
9. 展开主线程火焰图，观察以下两个特征：

   - **每帧都有大量 `TimelineItem` / `Track` 的渲染工作**（React DevTools Profiler 里表现为「一次拖拽 = 上百个组件重新渲染」）；
   - 火焰图中每帧存在一段 **`Recalculate Style` / `Layout`**，其前面紧邻 `elementFromPoint`（对应 `TimelinePanel.tsx:569-571` 的 `trackIdAt`）——这是每帧一次的**强制同步布局**。

10. 换用 React DevTools → **Profiler** → 打开「Highlight updates」，再拖一次：可看到**整条时间轴所有片段同时闪烁**，而不是只有被拖的那一个。

### 2.5 无浏览器的可重复取证（仓库内探针）

本节点用一个临时 vitest 探针直接测了「每帧到底发生了什么」，探针跑完已删除，方法可随时重建（见附录 A）。核心结论见第 3.4 节的实测表。

---

## 3. 根因分析

### 3.1 拖拽一帧的完整链路（代码事实）

一个 pointermove 事件，从入口到渲染，经过下面这条链：

**第 1 站：窗口级监听 + 16ms 节流**

```ts
// src/components/video/timeline/TimelinePanel.tsx:574-586
const sendMove = (clientX: number, clientY: number) => {
  lastPointer = { clientX, clientY };
  useTimelineStore.getState().updateDrag({
    type: 'POINTER_MOVE',
    clientX, clientY,
    deltaX: clientX - dragStartXRef.current + scrollOffsetSincePress(),
    deltaY: clientY - dragStartYRef.current,
    targetTrackId: trackIdAt(clientX, clientY),   // ← 见 3.2 强制布局
  });
};
const handlePointerMove = throttle((e: PointerEvent) => sendMove(e.clientX, e.clientY), 16);
```

节流实现是 `setTimeout` 式的（`TimelinePanel.tsx:69-87`），不是 rAF 对齐，且尾部还有一次 `setTimeout` 补发——这一点后文 3.6 会作为「次要放大项」说明。

**第 2 站：store 把「预览位置」写进领域聚合体**

```ts
// src/components/video/timeline/store/slices/dragSlice.ts:334-372
updateDrag: (event: PointerMoveEvent) => {
  const actor = get()._dragActor;
  if (!actor) return;
  actor.send(event);

  const snapshot = actor.getSnapshot();
  const preview = getDragPreviewQuery(snapshot);
  const dragging = isDraggingQuery(snapshot);
  if (preview && dragging) {
    // Move in preview mode (no history recording).
    get().moveItem(preview.itemId, preview.startTime, true);   // ← 每帧真的改数据
    ...
  }
}
```

注意 `isPreview = true` 只是**不记历史**，它仍然真实调用 `moveItem`（`timelineSlice.ts:243-272`），进而：

```ts
// src/components/video/timeline/store/slices/timelineSlice.ts:265-271
aggregate.moveItem(itemId, TimePosition.create(newStartTime), effectiveTargetId);
state._syncDerivedState();          // ← 全量重建扁平状态
```

**第 3 站：`_syncDerivedState` 全量序列化**

```ts
// src/components/video/timeline/store/slices/timelineSlice.ts:590-604
_syncDerivedState: () => {
  const aggregate = get()._aggregate;
  const plain = aggregate.toPlainObject();      // ← 遍历所有轨道 × 所有片段
  set({ tracks: plain.tracks, ... });
}
```

```ts
// src/components/video/timeline/domain/aggregates/TimelineAggregate.ts:678-690
toPlainObject(): TimelineData {
  return {
    ...
    tracks: this._tracks.map(t => t.toPlainObject()),   // 每轨道
  };
}
// src/components/video/timeline/domain/entities/Track.ts:315-329
toPlainObject(): TrackData {
  return { ..., items: this._items.map(item => item.toPlainObject()) };  // 每片段
}
```

**这一步就是「身份地震」的震源**：每帧都新建 `tracks` 数组、新建每个 `TrackData`、新建**每一个** `TimelineItemData` 对象。

**第 4 站：dragSlice 的 actor 订阅再 `set` 一次**

```ts
// src/components/video/timeline/store/slices/dragSlice.ts:282-288
actor.subscribe((snapshot) => {
  set({
    isDragging: ..., isResizing: ..., isInteracting: ...,
    dragPreview: getDragPreviewQuery(snapshot),   // ← 每帧新对象
  });
});
```

`getDragPreview` 每次都 `return { itemId, startTime, duration, targetTrackId }`（`dragMachine.ts:676-693`），即 **`dragPreview` 每帧都是新对象引用**。

于是**一次 pointermove = 至少 2 次 store 通知**（实测确认，见 3.4）。每一次通知都会跑一遍 Zustand 的全部订阅者。

### 3.2 每帧一次强制同步布局

```ts
// src/components/video/timeline/TimelinePanel.tsx:569-571
const trackIdAt = (clientX: number, clientY: number): string | null =>
  document.elementFromPoint(clientX, clientY)
    ?.closest('[data-track-id]')?.getAttribute('data-track-id') ?? null;
```

`elementFromPoint` 会让浏览器**立刻冲刷待处理的样式与布局**才能做命中测试。在每帧已被大量 React 渲染塞满的情况下，再插入一次同步布局，等于把本可合并的 layout 拆成两次，进一步放大掉帧。

同一文件里 `handleLaneScroll`（`TimelinePanel.tsx:588-590`）还会在轨道滚动时**再补发一次** `sendMove`，滚动中拖拽因此变成双倍频率。

### 3.3 渲染端：没有 memo，订阅还跨轨道

**（a）`Track` 订阅了全局 `dragPreview`**

```ts
// src/components/video/timeline/Track.tsx:114-118
const track = useTimelineStore(s => s.tracks.find(t => t.id === trackId)) as TrackData | undefined;
const selectedItems = useTimelineStore(s => s.selectedItems);
const materialDragOver = useTimelineStore(s => s.materialDragOver);
const showVolumeSlider = useTimelineStore(s => s.showVolumeSlider);
const dragPreview = useTimelineStore(s => s.dragPreview);   // ← 每帧新对象 → 每一帧都判定「变了」
```

因为 `dragPreview` 每帧换新引用，**所有轨道**（不只是被拖片段所在的那条）每帧都会重新渲染。

**（b）`TrackContainer` 订阅了 `tracks`，而 `tracks` 每帧换新数组**

```ts
// src/components/video/timeline/TrackContainer.tsx:73-81
const { tracks, zoomLevel, totalDuration, currentTime, scrollLeft } = useTimelineStore(
  useShallow((state) => ({ tracks: state.tracks, ... })),
);
// :142
const sortedTracks = [...tracks].sort((a, b) => a.order - b.order);
```

`useShallow` 逐字段比对时 `tracks` 引用已变 → 容器重渲染 → `sortedTracks` 又是新数组 → 其下**每个 `<Track>` 的 props 全变**。

**（c）`Track` 无条件渲染全部片段，且 `Track` / `TimelineItem` 都没有 `memo`**

```tsx
// src/components/video/timeline/Track.tsx:689-702
{track.items.map((item) => (
  <TimelineItem key={item.id} item={item} pixelsPerSecond={pixelsPerSecond} ... />
))}
```

`TimelineItem.tsx:226` 是 `const TimelineItem: React.FC<TimelineItemProps> = (...) => {`，文件里**没有任何 `React.memo` / `memo(`**（已用 grep 确认无匹配）；`Track.tsx:92` 同理。没有 memo，父组件一渲染，子组件必然全部重渲染——这是 React 的默认行为，不是 bug，但在 N=400 时就是每帧 400 次组件函数调用 + 400 份 JSX 重建。

**（d）每个片段的 selector 还带 O(T) 查找**

```ts
// src/components/video/timeline/TimelineItem.tsx:265-268
const isTrackLocked = useTimelineStore(s => {
  const tr = s.tracks.find(t => t.id === item.trackId);
  return tr?.isLocked ?? false;
});
```

每个片段在**每次 store 通知**时都要在自己的 selector 里扫一遍 `tracks`。合计 O(N×T) 次查找/帧。

**（e）拖拽期间仍在改 `left` 而不是 `transform`，且非拖动片段带 `transition: all`**

```ts
// src/components/video/timeline/timelineItemStyles.ts:56-66
const baseStyles: CSSProperties = {
  position: 'absolute',
  left: `${left}px`,        // ← 布局属性：每帧触发 Layout + Paint
  width: `${Math.max(width, 20)}px`,
  ...
  transition: isThisItemDragging || isThisItemResizing ? 'none' : 'all 0.2s ease',
};
```

`left` 属于布局属性，改它必然触发重排；`transform: translate3d` 才能走合成器。这里选了前者，是「专业软件跟手感」的直接差距。

**（f）`sortItems()` 让 DOM 顺序也每帧可能变**

```ts
// TimelineAggregate.ts:203-209（同轨移动分支）
item.moveTo(newStartTime);
sourceTrack.sortItems();
// Track.ts:300-302
sortItems(): void { this._items.sort((a, b) => a.startTime.value - b.startTime.value); }
```

拖拽中片段跨越邻居时数组顺序变化，`track.items.map` 的 keyed 子节点顺序随之改变，React 需要**移动真实 DOM 节点**，代价远高于纯样式更新。

### 3.4 实测：把「卡」变成数字

用临时 vitest 探针（源码见附录 A，跑完已删除）在仓库内直接测量。数字如下。

**① 领域数学本身极便宜，且不随 N 增长**

| 片段数 | `updateDrag` 每帧耗时 |
|---|---|
| 50 | 0.30 ms |
| 100 | 0.12 ms |
| 200 | 0.19 ms |
| 400 | 0.14 ms |

结论：`dragMachine` 的像素↔时间换算、`moveItem` 的聚合体变更**不是瓶颈**，数值上也不随 N 明显增长。

**② 序列化随 N 线性增长，但绝对值仍很小**

| 片段数 | `computeShapeJson` | 自动保存深比较 | JSON 字节数 |
|---|---|---|---|
| 100 | 0.05 ms/帧 | 0.11 ms/帧 | 22 989 B |
| 200 | 0.13 ms/帧 | 0.17 ms/帧 | 46 289 B |
| 400 | 0.32 ms/帧 | 0.26 ms/帧 | 93 039 B |
| 800 | 0.63 ms/帧 | 0.74 ms/帧 | 186 639 B |

结论：序列化是真开销、随 N 线性增长，但在 400 片段时也只有 ~1 ms/帧——**不足以单独造成「非常卡顿」**，属于放大器而非主因。

**③ 决定性证据：一次 pointermove 让 200/200 个 item 全部换新身份**

```
[PROBE3] tracks array new: true | items array new: true |
         item objects with new identity: 200/200 | changed-after-2nd-move: 200
```

这直接验证了 3.1 第 3 站的推断：**拖拽一帧，整条时间轴的每一个片段对象都是全新的**。在没有任何 memo 的前提下，这就等价于「一帧渲染全部片段」。

**④ 一次 pointermove = 2 次 store 通知**

| 片段数 | store 通知/次 pointermove | 订阅侧 stringify | 同步总耗时 |
|---|---|---|---|
| 100 | 2.00 | 0.10 ms/帧 | 0.52 ms/帧 |
| 200 | 2.00 | 0.23 ms/帧 | 0.51 ms/帧 |
| 400 | 2.00 | 0.54 ms/帧 | 0.81 ms/帧 |

### 3.5 评审补充：第二条独立的 O(N) 通路（原报告遗漏）

原报告把开销枚举为「React 重渲染 + 序列化 + 强制布局」三类。核查发现还有**第四条、且量级最大**的通路，原报告的探针完全没有覆盖它——因为原探针只测了 store 切片（`updateDrag` / `toPlainObject`），没有测「`tracks` 换身份之后，订阅方还会同步算什么」。

**链路**：`tracks` 每帧换新数组 → `useSegmentLinks`（`src/components/video/hooks/useSegmentLinks.ts:123-153`）的 `useMemo` 依赖 `tracks` 失效 → 重算 `deriveStaticLinks` + `deriveStatuses` → 产出**全新的 `segmentLinks` 对象** → `VideoEditingInterface.tsx:2226` 把它作为 `SegmentLinksContext.Provider value` → **整棵编辑工作台子树重渲染**。

这不是纯渲染开销，是**同步 CPU 计算**：`deriveSegmentStatus`（`lib/segments/segmentLinks.ts:356-382`）内部对每个 segment 依次调 `collectSegmentItemIds`、`forEachItem`、`computeSegmentTimeRange`、`hasOverlappingSubtitle`，各自都是「全轨道 × 全片段」扫描；`findLatestVoiceMaterial` / `listVoiceVersions` 又是「全素材」扫描。即 **O(S × N + S × M)**，S 为脚本段数。

本节点实测（探针源码见附录 D，已删除）：

| 片段数 N | 素材数 M | 脚本段 S | 段关联派生 | `computeShapeJson` | 自动保存深比较 | 每帧同步下限* |
|---|---|---|---|---|---|---|
| 100 | 33 | 33 | **1.16 ms** | 0.13 ms | 0.12 ms | **1.66 ms** |
| 200 | 66 | 66 | **3.01 ms** | 0.16 ms | 0.30 ms | **3.93 ms** |
| 400 | 133 | 133 | **8.47 ms** | 0.23 ms | 0.45 ms | **9.83 ms** |
| 800 | 266 | 266 | **31.15 ms** | 0.44 ms | 0.90 ms | **33.83 ms** |

\* 下限 = 段关联派生（每帧 1 次，`tracks` 只换一次身份）+ 2 ×（`computeShapeJson` + 自动保存深比较）（每次 pointermove 2 次 store 通知，见 3.4 ④）。**不含** React 渲染、布局、绘制。

结论，也是本次评审最重要的一条：

> 原报告 3.4 ② 得出「序列化在 400 片段时只有 ~1 ms/帧，属放大器而非主因」是对的，但它把「派生」这一项漏了。**400 片段时，仅段关联派生一项就 8.47 ms/帧，已经吃掉 60 fps 的一半预算**，量级是 `computeShapeJson` 的 36 倍。原报告把主因单一归给「React 全员重渲染」，实际上有一半以上的可测量 CPU 花在了这条从未被提到的派生通路上。

**对修复方案的影响（关键）**：`seedLinks` 派生与 Context 重渲染都以 `tracks` 引用为开关。这意味着**方案 B 无法触及它们**——`TimelineItem` 加了 `React.memo` 之后，它仍然在 `TimelineItem.tsx:279` 消费 `useSegmentLinksValue()`，Context value 每帧换新对象，**memo 直接被击穿**。而方案 A 让 `tracks` 在拖拽期引用恒定 → `useMemo` 不失效 → 派生与 Context 重渲染同时归零。这也是 §6 推荐顺序需要调整的实证依据。

### 3.6 评审更正：两处与原报告不一致的事实

**更正 1：`Track.tsx:118` 的 `dragPreview` 订阅是死代码，从未被读取**

原报告 3.3(a) 称 `Track` 订阅全局 `dragPreview` 导致「所有轨道每帧重渲染」。结论**对**，但原因需要补一句更硬的证据：该变量在 `Track.tsx` 全文件**只出现 2 次**——一次声明（`:118`）、再无任何读取点（`grep -c dragPreview` = 2，第 2 处即声明本身）。也就是说：

- 每帧它换新引用 → Zustand 默认 `Object.is` 判定「变了」→ `Track` 必然重渲染 → `Track.tsx:689-702` 无条件 `map` 全部片段 → 全部 `TimelineItem` 重渲染；
- 而这一切**服务于零个读取方**。

这是本次评审里**性价比最高的一行删除**：删掉 `Track.tsx:118` 零行为变更、零测试风险，直接让「每帧所有片段重渲染」在这条来源上消失。原报告把它写成「改为我只关心我这条轨道上的拖拽」（需设计过滤逻辑），其实**直接删除即可**，因为根本没人用它的值。

注意：只删这一行**不够**。`Track.tsx:114` 的 `s.tracks.find(t => t.id === trackId)` 本身每帧也返回新对象（`toPlainObject` 重建），仍会触发重渲染。要真正止血，须同时把该 selector 收敛为 `useShallow` 或改订 `track` 的标量切片。

**更正 2：resize（裁剪拖拽）并非「重」档，与 move 走的是不同通路**

原报告 §4 把「片段裁剪（resize 拖拽）」标为**重**，理由「走同一 `updateDrag` 路径」。核查 `dragSlice.ts:334-372`：`moveItem(…, true)` 的调用被 `if (preview && dragging)` 包住，而 `dragging = isDraggingQuery(snapshot)`，`isDragging` 仅在 `dragging` / `previewing` 两态为真（`dragMachine.ts:647-649`）。resize 处于 `resizingStart` / `resizingEnd` / `resizePreviewing`（`:652-658`）→ **`dragging` 恒为 false → resize 拖拽期间从不写聚合体**。

于是两条通路的开销结构完全不同：

| 通路 | `tracks` 换身份 | `_syncDerivedState` | 段关联派生 | 序列化/自动保存 | 全量 React 重渲染（经死订阅 + 无 memo） |
|---|---|---|---|---|---|
| move 拖拽 | **每帧** | **每帧** | **每帧 8.47 ms @400（3.5 实测）** | **每帧** | 是 |
| resize 拖拽 | 否 | 否 | 否 | 否 | 是（仅此一项） |

即 resize 只是 O(N) 渲染，move 是 O(N) 渲染 **+** O(S×N) 派生 **+** 序列化。**resize 应下调为中**，且它**只能由方案 B 修**（A 对它无效，因为 A 改的正是「拖拽期是否写聚合体」，而 resize 本来就没写）。这条更正同时也是 §6 保留 B 中两项的正当性来源：不能把 B 整个砍掉。

**更正 3（补充证据）：`TimelineItem` 每个片段有 17 个独立 store 订阅，其中 2 个带 O(T) 扫描**

原报告只引用 `:265-268` 的 `isTrackLocked`。实测 `TimelineItem.tsx` 全文有 **17 处 `useTimelineStore(...)` 调用**（`:246,247,248,250,251,255,258,259,260,262,265,271-275,486`），其中两处带 O(T) 扫描：

```ts
// TimelineItem.tsx:265-268 —— 每个片段 × 每次通知都扫一遍 tracks
const isTrackLocked = useTimelineStore(s => {
  const tr = s.tracks.find(t => t.id === item.trackId);
  return tr?.isLocked ?? false;
});
// TimelineItem.tsx:486-488 —— 第二处同样的 O(T) 扫描（原报告未引用）
const cameraMotionEligible = useTimelineStore(s =>
  canApplyCameraMotion(item, s.tracks.find(t => t.id === item.trackId)),
);
```

叠加后是 **17×N 次 selector 调用/次 store 通知，其中 2×N 次是 O(T) 扫描**；400 片段 × 2 次通知 ≈ 13 600 次 selector 调用/帧。（`Track.tsx` 另有 10 处 `useTimelineStore(...)`，同样在每帧重渲染时重跑一遍选择器。）

---

## 4. 影响面

**受影响功能**

| 功能 | 是否受影响 | 说明 |
|---|---|---|
| 片段拖动（move 拖拽） | **重** | 主症状；每帧全量重渲染 + 强制布局 |
| 片段裁剪（resize 拖拽） | **重** | 走同一 `updateDrag` 路径 |
| 跨轨道拖拽 | **重** | 叠加 `elementFromPoint` 命中测试 |
| 字幕片段拖动/裁剪 | **中** | 同上，但字幕轨片段通常较少 |
| 图片蒙层拖动 | **中** | 同样写回聚合体 |
| 轨道缩放 / 横向滚动 | 轻 | 只改 `zoomLevel` / `scrollLeft`，不重建 `tracks` |
| 播放头拖动（scrub） | 轻–中 | 只改 `currentTime`，但同样触发面板订阅与组合签名 |
| 预览播放 | 轻 | 有既有的「settle-debounce」保护（`VideoEditingInterface.tsx:406-421`） |
| 自动保存 / 工程持久化 | **中（连带）** | 拖拽中每帧 `tracks` 变化 → `computeShapeJson` 去重失效 → 面板回调 → `VideoEditingInterface.tsx:366-375` 两次 `JSON.stringify(整个 uiState)` 深比较，400 片段时喂进去的是 ~93 KB 的字符串 |

**受影响用户**

- 所有做**多片段**项目的用户（AI 混剪、口播切片、长视频拆分都会轻易产生 100+ 片段）；
- 片段较少的轻量用户在 20 片段以内基本无感，因此该问题在早期测试中**极易被漏掉**——这也是它一直潜伏到「素材变多」才爆发的原因。

**连带风险（不是本 bug，但同源）**

- 拖拽期间自动保存链路的去重被预览位移打穿，意味着**拖动过程中可能在持续触发 `onUpdateContent`**，在慢机器上会二次加剧卡顿（`VideoEditingInterface.tsx:373-375`）；
- 每帧两次 store 通知 + 每帧一次 `elementFromPoint`，在 120 Hz 屏幕上问题会被放大一倍。

---

## 5. 候选修复方案

### 方案 A：把「拖拽预览」移出领域聚合体（预览与数据分离）

**做法**：`updateDrag` 不再调用 `moveItem` 写回聚合体；`dragPreview` 仅作为纯视图态存在。被拖片段的渲染位置 = `dragPreview.startTime`（现状已支持，见 `TimelineItem.tsx:298-301`），松手时在 `POINTER_UP` 里**一次性**提交到聚合体（`dragSlice.ts` 的 `commitInteraction` 已经是这条路径，只需删掉预览期写回）。同时把 `left` 改为 `transform: translate3d()`。

- **收益**：`tracks` 在拖拽期间**引用恒定** → `TrackContainer` 不重渲染、`Track` 不重渲染、只有被拖那一个片段动。渲染量从 O(N) 降到 O(1)。这是最能直接对齐「达芬奇手感」的一刀。
- **侵入性**：中。需改动 `dragSlice.updateDrag` / `commitMove` / `cancelDrag` 的既有「先写后回滚」逻辑（注意 `commitMove` 里那段 `moveItem(..., originalStartTime)` 的回滚就是为写回式预览准备的，需一并简化）。
- **风险**：中。`autoOrganize` 与「吸附落位」依赖提交时的真实数据；跨轨预览需要在提交时才算目标轨（现状已是提交时才转移，风险可控）。需补「预览期 swapTarget 判定」的替代数据源（当前用 `tracks`，可改为聚合体只读查询）。
- **工作量**：2–3 人日 + 回归测试。

### 方案 B：渲染隔离（memo + 精确订阅 + rAF 对齐）

**做法**：
1. `TimelineItem` 用 `React.memo` 包裹，props 全部收敛为原始类型（`pixelsPerSecond`、`trackHeight`、以及从 item 抽出的标量），避免整对象入 props；
2. `Track` 去掉 `s => s.dragPreview` 这个全局订阅，改为「我只关心我这条轨道上的拖拽」；
3. `TimelineItem.tsx:265-268` 的 `isTrackLocked` 选择器改为从 props 传入或从 `TrackData` 直接取，去掉 O(T) 扫描；
4. 把 `setTimeout` 节流换成 rAF 对齐（每帧至多一次，尾部用「落点补发」而非定时器补发）；
5. `elementFromPoint` 的命中测试改为**在 pointermove 里用几何数组换算**（轨道 `getBoundingClientRect` 只在拖拽开始时取一次），彻底消除每帧强制布局；
6. 拖拽期间给非拖动片段禁用 `transition: all`。

- **收益**：即使保留写回式预览，也能把每帧重渲染压到「被拖片段 + 受影响的邻居」。
- **侵入性**：低–中。不需要理解领域层语义，纯前端渲染层改造。
- **风险**：低–中。主要风险是 memo 的 props 收敛不彻底导致「该更新没更新」（需用现有 40+ 个 timeline 测试兜底）。
- **工作量**：2–3 人日。

### 方案 C：视口虚拟化（只渲染可见片段）

**做法**：`Track.items.map` 改为只渲染与 `[scrollLeft, scrollLeft + clientWidth]`（含缓冲）相交的片段。

- **收益**：N 大时收益最大，可把 400 片段降到「可见十几片」。
- **侵入性**：高。会同时影响：`data-clip-id` 的 `querySelector`（`TimelinePanel.tsx:656-658`）、`requestScrollItemIntoView`、轨道自动、拖拽命中、字幕行内编辑、无障碍遍历。
- **风险**：高。这些联动点散落在 5 个文件，且已有测试依赖「全部片段在 DOM 中」。
- **工作量**：5–8 人日 + 大面积回归。

### 对比表

| 维度 | A 预览与数据分离 | B 渲染隔离 | C 视口虚拟化 |
|---|---|---|---|
| 直击主因（身份地震） | ✅ 根除 | ⚠️ 缓解（不再全员重渲染，但 `tracks` 仍每帧重建） | ❌ 未触及 |
| 每帧渲染量 | O(1) | O(1 + 受影响邻居) | O(可见片段) |
| 拖拽期序列化开销 | ✅ 归零（`tracks` 不变） | ❌ 仍在 | ❌ 仍在 |
| `elementFromPoint` 强制布局 | 可顺带移除 | ✅ 移除 | ✅ 移除 |
| 侵入性 | 中 | 低–中 | 高 |
| 风险 | 中 | 低–中 | 高 |
| 工作量 | 2–3 人日 | 2–3 人日 | 5–8 人日 |
| 与现有 40+ timeline 测试冲突面 | 小–中 | 小 | 大 |

---

## 6. 推荐修复方案

**推荐：按 B → A 的顺序分两步落地，两步都做完才算达标；C 暂不做。**

理由：

1. **B 是必需品，且必须先做。** 它风险最低、见效最快，且不改变任何领域语义——`TimelineItem` 加 memo、`Track` 去掉全局 `dragPreview` 订阅、`elementFromPoint` 改几何换算、节流改 rAF、`left` 改 `transform`，这几项每一项都是独立可验证的小改动，可以在现有测试网下安全推进。做完 B，用户「拖 100 个片段明显卡」的主诉大部分就会消失。

2. **但 B 治不了病根。** 因为 3.1 第 3 站那件事没变：`updateDrag` 每帧仍把预览写进聚合体，`tracks` 仍每帧换新身份，`_syncDerivedState` 仍每帧全量重建，自动保存去重仍被打穿。B 只是让「身份全变」不再必然导致「全员重渲染」。要彻底对齐达芬奇的手感，必须做 A：**拖拽预览是视图态，不该写进领域数据**——这也是绝大多数专业剪辑软件的架构选择。

3. **A 在架构上也更正确。** 现在 `commitMove` 里那段「先把 item 回滚到 `originalStartTime` 再提交」的代码（`dragSlice.ts:215-236`），存在的原因正是「预览期已经改脏了数据」。做完 A，这段回滚逻辑可以删掉，`cancelDrag` 里的回滚也可以删掉（`dragSlice.ts:382-403`）——净减复杂度，而不是叠加。

4. **不建议先做 C。** 虚拟化是「用高侵入性换 N 上限」，而本 bug 的药在「每帧别碰全量数据」。在 A+B 之后若仍有超大项目（1000+ 片段）需求，再评估 C 不迟；提前做 C 会同时承担「没治根因」和「大面积回归」两个代价。

**达标验收标准（供后续修复节点使用，均为可量化项）**

| 验收项 | 门槛 |
|---|---|
| 拖拽期间 `tracks` 引用 | 连续 pointermove 期间恒等（A 完成后） |
| 每帧换新身份的 item 数 | 0（A）／仅被拖片段与被挤开的邻居（B） |
| 一次 pointermove 的 store 通知次数 | ≤ 1 |
| 400 片段时单帧 React 渲染组件数 | 从「全部片段」降到 ≤ 3 |
| 400 片段拖拽的长任务 | 主线程每帧无 > 16 ms 的长任务（DevTools Performance 复核） |
| 每帧强制同步布局（`elementFromPoint`） | 0 次 |
| 自动保存触发 | 拖拽全过程中 0 次，松手后 1 次 |

> ⚠️ 说明：本节点未在真实 Chromium 中测量 React 渲染耗时（vitest 的 jsdom 环境不能代表真实布局与合成开销），因此第 2.4 步的 DevTools Performance 复核是**修复节点必须执行**的验证，不能只靠单测。

---

## 附录 A：量化探针（临时文件，已删除）

以下探针用于第 3.4 节的四组测量，跑完即删，不入库。保留源码以便复现。

```ts
// src/components/video/timeline/__tests__/__perf_probe3.test.ts（关键一段）
import { useTimelineStore } from '../store';

buildTimeline(200);
useTimelineStore.getState().startDrag({
  type: 'POINTER_DOWN', itemId: 'clip-0', trackId: 'video-track-1',
  clientX: 100, clientY: 100, relativeX: 20, itemWidth: 200,
  originalStartTime: 0, originalDuration: 4, zoomLevel: 1,
});

const before = useTimelineStore.getState().tracks;
const beforeItems = before[0].items;
// 位移必须越过 moveThreshold，否则机器停在 detecting，不会写预览
useTimelineStore.getState().updateDrag({
  type: 'POINTER_MOVE', clientX: 140, clientY: 100,
  deltaX: 40, deltaY: 0, targetTrackId: 'video-track-1',
});
const after = useTimelineStore.getState().tracks;

console.log('tracks array new:', before !== after);                 // true
console.log('items array new:', beforeItems !== after[0].items);     // true
console.log('items with new identity:',
  after[0].items.filter((it, i) => it !== beforeItems[i]).length);   // 200 / 200
```

运行方式：

```bash
npx vitest run src/components/video/timeline/__tests__/__perf_probe3.test.ts
```

> 踩坑记录：第一次跑时只位移 2 px，`tracks` 引用未变（`false`），因为 XState 的 `exceedsThreshold` 守卫（`dragMachine.ts:386-395`）要求位移超过 `moveThreshold` 才进入 `dragging` 态，而只有 `dragging` 态才会把预览写回聚合体。这反过来也证明了一件事：**卡顿只在「真正进入拖拽」之后出现，与用户「一按就卡」的直觉略有偏差——按下不动是不卡的**。

---

## 附录 B：证据索引（file:line）

| 编号 | 位置 | 证明什么 |
|---|---|---|
| E1 | `src/components/video/timeline/TimelinePanel.tsx:574-586` | 每帧 `updateDrag` 入口，16 ms 节流 |
| E2 | `src/components/video/timeline/TimelinePanel.tsx:569-571` | 每帧 `elementFromPoint` → 强制同步布局 |
| E3 | `src/components/video/timeline/TimelinePanel.tsx:588-590` | 滚动时补发 `sendMove`，双倍频率 |
| E4 | `src/components/video/timeline/TimelinePanel.tsx:69-87` | `setTimeout` 式节流（非 rAF 对齐） |
| E5 | `src/components/video/timeline/store/slices/dragSlice.ts:334-372` | 预览期真的调用 `moveItem` 写回聚合体 |
| E6 | `src/components/video/timeline/store/slices/dragSlice.ts:282-288` | actor 订阅再 `set` 一次 → 第 2 次通知 |
| E7 | `src/components/video/timeline/store/slices/timelineSlice.ts:265-271` | `moveItem` → `_syncDerivedState` |
| E8 | `src/components/video/timeline/store/slices/timelineSlice.ts:590-604` | 每帧 `toPlainObject()` 全量重建 |
| E9 | `src/components/video/timeline/domain/aggregates/TimelineAggregate.ts:678-690` | 逐轨道序列化 |
| E10 | `src/components/video/timeline/domain/entities/Track.ts:315-329` | 逐片段序列化（身份地震源头） |
| E11 | `src/components/video/timeline/domain/aggregates/TimelineAggregate.ts:203-209` | 预览 `moveItem` 触发 `sortItems()` → DOM 重排 |
| E12 | `src/components/video/timeline/domain/entities/Track.ts:300-302` | `sortItems` 原地排序，顺序每帧可变 |
| E13 | `src/components/video/timeline/Track.tsx:114-118` | `Track` 订阅全局 `dragPreview`（每帧新对象） |
| E14 | `src/components/video/timeline/TrackContainer.tsx:73-81` | 容器订阅 `tracks`（每帧新数组） |
| E15 | `src/components/video/timeline/TrackContainer.tsx:142` | `sortedTracks` 每帧新数组 → 子 props 全变 |
| E16 | `src/components/video/timeline/Track.tsx:689-702` | 无条件渲染**全部**片段 |
| E17 | `src/components/video/timeline/TimelineItem.tsx:226` | 组件定义处，**无 `React.memo`**（grep 全文件无 `memo`） |
| E18 | `src/components/video/timeline/TimelineItem.tsx:265-268` | 每片段 O(T) 的 `tracks.find` 扫描 |
| E19 | `src/components/video/timeline/timelineItemStyles.ts:56-66` | 用 `left` 而非 `transform`；非拖动片段带 `transition: all` |
| E20 | `src/components/video/VideoEditingInterface.tsx:366-375` | 自动保存两次 `JSON.stringify` 深比较 |
| E21 | `src/components/video/hooks/useTimelineComposition.ts:223-275` | 每帧重建组合序列并算签名 |
| E22 | `src/components/video/timeline/domain/machines/dragMachine.ts:386-395` | `exceedsThreshold` 守卫（解释附录 A 的踩坑） |
| E23 | `src/components/video/hooks/useSegmentLinks.ts:123-153` | `tracks` 换身份 → `useMemo` 失效 → 每帧重算段关联（**评审新增，原报告遗漏**） |
| E24 | `src/components/video/VideoEditingInterface.tsx:2226` | 重算结果作 Context value → 整棵工作台重渲染，且击穿 `memo` |
| E25 | `src/components/video/timeline/Track.tsx:118` | `dragPreview` 订阅**从未被读取**（全文件仅 2 处出现），但每帧触发展开全部片段（评审更正 1） |
| E26 | `src/components/video/timeline/domain/machines/dragMachine.ts:647-658` | `isDragging` 仅含 `dragging`/`previewing`；resize 态不含 → resize 期间不写聚合体（评审更正 2） |
| E27 | `src/components/video/timeline/TimelineItem.tsx:279` | 消费 `useSegmentLinksValue()`，Context 变化击穿 `React.memo` |

---

## 附录 C：本节点未做的事（边界声明）

- **未写修复代码**（任务约束）。
- **未 `git commit`**（任务约束）。
- 临时探针文件已全部删除，工作区无残留：`src/components/video/timeline/__tests__/` 下已无 `__perf_probe*`；本评审节点的探针 `src/components/video/lib/segments/__probe_review.test.ts` 亦已删除（源码见附录 D）。
- 未在真实 Chromium / Electron 中做 DevTools 火焰图取证——该步骤需要启动完整前后端并人工操作，留给修复节点按 2.4 节执行。

---

## 附录 D：评审节点新增探针（临时文件，已删除）

用于 §3.5 的「段关联派生」与「每帧同步下限」测量。这是原报告附录 A 未覆盖的部分——原探针只测 store 切片，未测 `tracks` 换身份后订阅方的同步计算。

```ts
// src/components/video/lib/segments/__probe_review.test.ts（关键一段，跑完已删除）
import { deriveSegmentStatus, deriveSegmentVisuals, computeSegmentTimeRange,
         findLatestVoiceMaterial, listVoiceVersions } from './segmentLinks';

function timeIt(fn: () => void, runs = 20): number {
  fn();                                  // warm
  const t0 = performance.now();
  for (let i = 0; i < runs; i++) fn();
  return (performance.now() - t0) / runs;
}

// deriveStaticLinks 等价（useSegmentLinks.ts:60-103）
const staticMs = timeIt(() => {
  const itemSegmentMap = new Map<string, string>();
  tracks.forEach((track: any) => track.items.forEach((item: any) => {
    itemSegmentMap.set(item.id, item.metadata.linkedSegmentId);
  }));
  index.forEach((_e, segmentId) => {
    deriveSegmentVisuals(seg, tracks, byId);
    computeSegmentTimeRange(tracks, byId, segmentId);
    findLatestVoiceMaterial(materials, segmentId);
    listVoiceVersions(materials, segmentId);
  });
});

// deriveStatuses 等价（useSegmentLinks.ts:105-121）—— O(S×N + S×M) 的真凶
const statusMs = timeIt(() => {
  segments.forEach((segment) => {
    deriveSegmentStatus({ segment, materials, tracks, isConverting: false, materialsById: byId });
  });
});
```

运行方式：

```bash
npx vitest run src/components/video/lib/segments/__probe_review.test.ts --reporter=verbose
```

实测输出（原样）：

```
[PROBE] N=100 M=33  S=33  | segmentDerivation=1.16ms  | shapeJson=0.13ms | autosaveDeepCompare=0.12ms | FRAME FLOOR(x2 notifies)=2.83ms
[PROBE] N=200 M=66  S=66  | segmentDerivation=3.01ms  | shapeJson=0.16ms | autosaveDeepCompare=0.30ms | FRAME FLOOR(x2 notifies)=6.93ms
[PROBE] N=400 M=133 S=133 | segmentDerivation=8.47ms  | shapeJson=0.23ms | autosaveDeepCompare=0.45ms | FRAME FLOOR(x2 notifies)=18.29ms
[PROBE] N=800 M=266 S=266 | segmentDerivation=31.15ms | shapeJson=0.44ms | autosaveDeepCompare=0.90ms | FRAME FLOOR(x2 notifies)=64.98ms
```

> ⚠️ 探针的合成场景假设「S ≈ N/3」（每 3 个片段对应 1 个脚本段，符合口播切片/AI 混剪的实际形态）。若项目是「少量段落 + 大量手工片段」，`S` 会显著小于该假设，段关联派生按 `S/N` 比例线性下降；修复节点应用**真实项目**复核本表，而不是照抄。

---

## 评审结论

### 一、证据链审计结果

| 审计项 | 结论 |
|---|---|
| 报告 3.1–3.3 引用的代码是否真在失败路径上执行 | **是**。逐条核对 `TimelinePanel.tsx:569-586`、`dragSlice.ts:334-372/282-288`、`timelineSlice.ts:265-271/590-604`、`TimelineAggregate.ts:678-690/203-209`、`Track.ts:315-329/300-302`、`Track.tsx:114-118/689-702`、`TrackContainer.tsx:73-81/142`、`TimelineItem.tsx:226/265-268/298-304`、`timelineItemStyles.ts:56-66` —— 行号与语义全部吻合，无捏造、无越界外推 |
| 引用的证据是否足以解释观察到的症状 | **部分不足以**。原报告把主因单一归给「React 全员重渲染」，漏掉了量级更大的段关联派生通路（§3.5 补测：400 片段 8.47 ms/帧，是 `computeShapeJson` 的 36 倍）。补齐后证据链才闭合 |
| 是否有反例或替代解释被漏掉 | **有 2 处**：① `Track.tsx:118` 的 `dragPreview` 订阅是**死代码**，实际机制比报告描述的更强（更正 1）；② resize 通路**不写聚合体**，其开销结构与 move 完全不同，「同一路径」的判断有误（更正 2） |
| 修复期间可能的反例（边界） | 已确认：`commitMove` 的 `moveItem(…, originalStartTime)` 回滚（`dragSlice.ts:215-220`）**不是**为预览准备的冗余代码，它还承担「释放回原点不算编辑」与「agent 中途夺锁后不落脏数据」两个语义。方案 A 不能简单删除它，见下文风险 R4 |

### 二、候选方案审计

**方案 A（预览与数据分离）**

- 覆盖边界：基本覆盖。预览期不写聚合体后，`commitMove` 的三条分支（同一轨 / swap / 跨轨）**都已在提交时才读真实数据**，`swapTargetItemId` 的判定改从聚合体只读查询即可，不依赖预览期写入。
- **未覆盖的边界（补）**：`autoOrganize` 在拖拽期不再跑，但 `commitCrossTrackMove`（`dragSlice.ts:195`）依赖「提交后按预览 startTime 落位」——若 A 改动时把 `preview.startTime` 的语义弄混（预览态 vs 已落位态），跨轨落点会偏移。修复节点必须保留 `commitCrossTrackMove` 里 `preview.startTime` 作为落点输入。
- 是否最小改动：**不是**。A 同时改 `updateDrag` / `commitMove` / `cancelDrag` 三处，且顺带提议 `left` → `transform`。后者与根因无关，是独立的渲染优化，应拆到单独的提交里（否则一旦掉帧复现，无法判断是哪一半起作用）。
- 新回归风险：**中**。最大的是 R4（回滚语义）、以及 R5（`hasMoveChanged` 依赖 `preview` 与 `context.originalStartTime` 比较，A 之后这个比较仍然成立，但 `_syncDerivedState` 不再每帧跑，意味着**拖拽期的 `tracks` 与真实数据不一致**——任何在拖拽期读 `tracks` 的外部消费者会读到旧位置）。

**方案 B（渲染隔离）**

- **关键缺陷（本次评审新增，必须写进方案）**：`TimelineItem` 在 `:279` 消费 `useSegmentLinksValue()`。只要 `tracks` 每帧换身份，Context value 就每帧换新对象，**`React.memo` 直接被击穿**。即 B 单独做，「加 memo」这一项**收益接近零**，除非同时断开 Context 这条依赖。
- 覆盖边界：`elementFromPoint` 改几何换算（B-5）是纯收益、零风险，且**与 A 完全独立**，应最先做。
- 是否最小改动：B 的 6 项里，B-1（memo）在 A 之前做收益低，B-2（去掉死订阅）**只需删 1 行**，B-6（拖拽期禁用 `transition: all`）是纯 CSS 开关，也是一行。原报告把 B 打包成 6 项同权重，粒度错了。

**方案 C（虚拟化）**：审计同意原报告「暂不做」。补充一条原文未提的反对理由：C 会让 `TimelinePanel.tsx:656-658` 的 `querySelector([data-clip-id])` 在片段未挂载时静默失败，`requestScrollItemIntoView` 与 Fix C 的跨轨滚动会变成偶发失效——这是**功能性缺陷**，不只是回归风险。

### 三、最终推荐修复方案

**推荐：以 A（预览与数据分离）为唯一主线一次到位，并把 B 中「与 A 正交」的两项（B-2 删除死订阅、B-5 消除 `elementFromPoint`）并入同一提交；memo（B-1）与 `transform` 改造推迟到 A 之后单独提交。**

**理由**：

1. **A 是唯一同时抵达全部四条通路的改动。** 实测四条通路里，A 直接归零三条（`_syncDerivedState` 序列化、段关联派生 8.47 ms、Context 重渲染），并以「`tracks` 引用恒定」为前提让第四条（全量 React 重渲染）自动消失。B 无论做多少项，只要 `tracks` 仍每帧换身份，段关联派生与 Context 重渲染就一分不减——这是原报告「B → A 两步」顺序最要紧的错处。
2. **修复顺序应改为 A 优先，与原报告相反。** 原报告的理由是「B 风险最低、见效最快」。但 §3.5 的数据说明 B 的止血能力被高估了（memo 被 Context 击穿），而 A 的风险实际上受控：`commitMove` / `commitCrossTrackMove` / `cancelDrag` 三处已有测试覆盖（`dragSlice.crossTrackCommit.test.ts`、`dragSlice.cancel.test.ts`、`dragSlice.magneticInsert.test.ts`、`autoOrganize.integration.test.ts:150` 的完整拖拽+撤销回归）。**先做 A，用现有测试网验证；再做 B-1/B-6 收尾。**
3. **B-2 与 B-5 必须并入 A 的提交，不能等。** B-2 是删一行死代码（`Track.tsx:118`），B-5 是把每帧一次强制布局换成「按下时取一次几何」。二者都与 A 的语义无关、零回归面，且它们让 A 的验收数字（每帧 0 次强制布局、每帧渲染组件数 ≤ 3）能够真正达标。留着它们会让 A 的收益被 `elementFromPoint` 的同步冲刷吃掉一部分。
4. **`left` → `transform` 单独提交。** 它是真实的跟手感改善，但属于渲染层视觉优化，与根因正交。混在 A 里会导致「掉帧复现时无法归因」，也会把一个本可用测试验证的改动变成需要肉眼复核的改动。

### 四、给下一节点（修复）的执行与验收要求

必须按此顺序，每步独立可验证：

| 步 | 改动 | 验证方式 |
|---|---|---|
| A0 | 先补一个**只在拖拽期成立**的断言测试：连续 3 次 `updateDrag` 期间 `tracks` 引用恒等、`_syncDerivedState` 调用 0 次 | 新测试，红→绿 |
| A1 | `updateDrag` 不再调用 `moveItem`；`commitMove` 删去「预览回滚」用途但**保留** `originalStartTime` 的「未变更则不记录」判定 | 现有 4 个 dragSlice 测试 + `autoOrganize.integration.test.ts:150` 全绿 |
| A2 | `cancelDrag` 的回滚改为「无需回滚」（因为没写过），保留 `swapTargetItemId` 清理 | `dragSlice.cancel.test.ts` |
| B2 | 删除 `Track.tsx:118` 死订阅；`Track.tsx:114` 收敛为 `useShallow` 标量切片 | `tracks` 换新后 `Track` 不再重渲染（用渲染计数测试） |
| B5 | `trackIdAt` 改几何换算，`getBoundingClientRect` 只在 pointerdown 取一次 | 拖拽全程 `elementFromPoint` 调用数 = 0（spy 断言） |
| B1 | 断开 `TimelineItem` 对 `SegmentLinksContext` 的整对象依赖（按需订阅，非整 value） | memo 生效计数 |
| B6 | 拖拽期禁用非拖动片段的 `transition: all` | 肉眼 + 无测试回归 |

**验收门槛（沿用原报告 §6 表格，补 3 项）**

| 验收项 | 门槛 | 来源 |
|---|---|---|
| 拖拽期间 `tracks` 引用 | 连续 pointermove 期间恒等 | 原报告 |
| 每帧换新身份的 item 数 | 0 | 原报告 |
| 一次 pointermove 的 store 通知次数 | ≤ 1 | 原报告 |
| 400 片段时单帧 React 渲染组件数 | ≤ 3 | 原报告 |
| 400 片段拖拽主线程 | 每帧无 > 16 ms 长任务 | 原报告（必须做） |
| 每帧强制同步布局 | 0 次 | 原报告 |
| 自动保存触发 | 拖拽全程 0 次，松手后 1 次 | 原报告 |
| **段关联派生在拖拽期调用次数** | **0** | **评审新增（§3.5）** |
| **`SegmentLinksContext` value 在拖拽期引用恒等** | **是** | **评审新增** |
| **400 片段真实项目每帧同步 CPU 下限** | **< 2 ms**（当前实测 9.83 ms） | **评审新增（附录 D）** |

### 五、遗留风险（修复节点须知）

- **R1**：§3.5 / 附录 D 的数字来自 jsdom + 合成数据，**不能替代真实 Chromium 火焰图**。合成假设 S ≈ N/3；真实项目须复核。
- **R2**：`TimelineItem` 有 17 处 store 订阅（`Track.tsx` 另有 10 处），A 完成后这些 selector 仍在每次通知时全跑。通知次数降到 ≤1 后总量可控，但 `:265-268` 与 `:486-488` 两处 O(T) 扫描仍应改为从 `Track` 经 props 传下（否则 N=800 时 2×800 次 `find` 仍在）。
- **R3**：拖拽期 `tracks` 保持旧值后，任何在拖拽期读 `tracks` 的外部消费者（`useSegmentLinks`、`useTimelineComposition`、`cover/useCoverController`、`workbench/InspectorPanel`）会读到**拖拽前**的位置。这是 A 的**预期语义**（预览不是数据），但必须确认这 4 处没有依赖「拖拽中实时读到新位置」。
- **R4**：`dragSlice.ts:215-220` 的回滚块**不可整块删除**。它同时承担「释放回原点不算编辑」（`hasMoveChanged` 的判定基线）与「agent 中途夺锁不落脏数据」两个语义。A 重构时须把这两点显式保留，否则会复发 TL2-16 / TL2-18 类缺陷。
- **R5**：`elementFromPoint` 改几何换算后，跨轨命中在**轨道折叠/展开**（`EmptyTrackStrip` 的 `COLLAPSED_TRACK_HEIGHT`）时会变。几何快照必须包含折叠态高度，否则折叠轨会命中错误。
- **R6**：本评审新增的 3 项验收门槛暂无对应测试，修复节点需自行先写红测试。

### 六、结论

原报告的**根因方向正确**（拖拽预览写入领域聚合体 → `tracks` 每帧换身份 → O(N) 放大），**证据引用真实可靠**，但不能直接照其方案顺序执行：

1. 主因被**单一化**了。实测还有一条 8.47 ms/帧（400 片段）的段关联派生通路，原报告完全未测；补齐后才知道「B 无法单独解决问题」。
2. 推荐顺序应**从「B → A」改为「A 优先」**，因为 memo 会被 Context 击穿，B 的止血能力被高估。
3. `Track.tsx:118` 是死代码，删除即可（**不是**重构为过滤订阅）。
4. resize 通路的判断需更正为「中」，且它只能由 B 修——这是不能把 B 整体砍掉的原因。

按「A 主线 + B-2/B-5 并入 + B-1/B-6/transform 后续」执行，并以 §四 的 10 项门槛验收，即可达到「达芬奇级跟手」的量级要求；若跳过 A 只做 B，则 400 片段时仍会有约 9 ms/帧的同步 CPU 下限，注定无法流畅。


---

## 实施过程发现的方案缺陷

以下各条均为**实施节点**在执行 `## 评审结论 · 三/四` 推荐方案时实测发现的偏差。代码已按修正后的做法落地，此处记录以便下一节点（Code Review & Commit）复核。

### D-1 评审 §四「A1」漏了一项：swap 判定会成为唯一残留的第二次 store 通知

评审把「一次 pointermove 的 store 通知次数 ≤ 1」写进验收门槛，但 §四 的 A1 只写了「`updateDrag` 不再调用 `moveItem`」，没有指出 **swap 高亮本身就是第二个 `set()`**。原实现里 `updateDrag` 结构是：

```
moveItem(preview)   → set #1（经 _syncDerivedState）
set({ swapTargetItemId })  → set #2（当判定结果变化时）
```

删掉 `moveItem` 只消掉了第 1 个，swap 那个还在。**实测（实施中间态）**：`notifyPerMove = 1.05`，即 20 次 pointermove 中有 1 次因 swap 目标变化而产生第二次通知——不满足「≤ 1」的严格解读。

**修正做法**：把 swap 判定提取为纯函数 `resolveSwapTarget(state, snapshot)`，并入 `ensureDragActor` 的 actor 订阅，与 `isDragging / isResizing / isInteracting / dragPreview` 一起**在同一次 `set`** 中发出。`updateDrag` 退化为「转发事件」两行。修正后实测 `notifyPerMove = 1.00`。

### D-2 评审 R4 判断正确，但未说明 A1 会让那行「回滚」退化为纯开销

R4 指出 `commitMove` 里 `state.moveItem(preview.itemId, context.originalStartTime, false)` **不可整块删除**——实测确认：删掉它，`dragSlice.flickCommit.test.ts` 的「a drag released at its origin records no history」与 `store/__tests__/editLock.test.ts` 的「a drag that acquires the lock mid-gesture commits nothing」都会失去行为基线。

但 A1 之后这行的语义变了：它**不再回滚任何东西**（预览期没写脏），却仍然触发一次完整的 `moveItem → _syncDerivedState → toPlainObject()`。这笔 O(N) 序列化从「每帧一次」降为「每次松手一次」，量级已可接受，但它是**松手那一帧的纯冗余开销**——恰好是用户感知最敏感的一帧。

**处理**：保留该行（符合 R4），但把注释从「回滚预览」改写为「幂等重述基线 + 承载 release-at-origin 与 edit-lock 两个语义」，避免后来的读者误以为它仍服务于写回式预览而再次误删。若后续要把松手帧也压到极限，正确做法不是在 `commitMove` 里做特判，而是让 `moveItem` 在 `newStartTime === 当前值` 时提前返回、跳过 `_syncDerivedState`——但那是 `timelineSlice` 的语义变更，超出本次「最小 diff」边界，记入遗留。

### D-3 评审 B5「`getBoundingClientRect` 只在 pointerdown 取一次」在当前代码结构下没有落点

评审 §四 B5 写「`trackIdAt` 改几何换算，`getBoundingClientRect` 只在 pointerdown 取一次」。实测当前代码里**面板层没有 pointerdown 处理点**：`POINTER_DOWN` 由每个 `TimelineItem` 各自 `startDrag()` 发出（`TimelineItem.tsx`），`TimelinePanel` 只订阅 `isInteracting` 后注册 window 级 `pointermove/pointerup`。

若照字面在 `TimelineItem` 里采集几何，N 个片段就要各存一份轨道行矩形，反而放大内存。**修正做法**：把采集点放在 `TimelinePanel` 的 `isInteracting` effect 内——该 effect 在 `detecting` 态（已按下、未过阈值）就会运行，`trackScrollRef.current` 已挂载，语义上等价于「按下时取一次」，且全局面板只存一份。几何抽成独立纯模块 `lib/laneHitTest.ts`（`readLaneGeometry / resolveLaneAt / updateSnapshotScroll`），可脱离 DOM 单测。

### D-4 R5（折叠轨命中错位）在「读真实几何」方案下自动消解，无需额外快照折叠高度

R5 担心 `EmptyTrackStrip` 的 `COLLAPSED_TRACK_HEIGHT` 会让几何快照命中错误。实测 `Track.tsx` 的折叠态是**在同一个 `[data-track-id]` 容器内**渲染 `EmptyTrackStrip`，容器自身高度即 `laneHeight`，而 `readLaneGeometry` 读的是**每个 `[data-track-id]` 元素的真实 `getBoundingClientRect()`**，折叠态天然被覆盖。

因此不必像 R5 建议的那样把折叠高度单独快照进几何数据——那样反而多一份会与真实 DOM 失配的副本。已补单测「折叠的空轨道行按真实高度命中」锁定该行为。

### D-5 评审 §四 B2「`Track.tsx:114` 收敛为 `useShallow` 标量切片」与「最小 diff」冲突，未做

B2 提出的两件事性质不同：

- 删 `Track.tsx:118` 死订阅：一行删除、零行为变更，**已做**（全文件 `dragPreview` 引用从 2 处降为 0）。
- 把 `:114` 的 `s.tracks.find(...)` 收敛为 `useShallow` 标量切片：`Track` 组件体内有 **30+ 处 `track.xxx` 使用点**（`track.items`、`track.type`、`track.isLocked`、`track.volume`…），要收敛成标量就得把这些全部改成 props 或拆 selector，属于对相邻代码的重构，会显著扩大 diff 面。

**处理**：只做前者。A1 完成后 `tracks` 在拖拽期引用恒定，`:114` 每帧返回的对象已经是**同一个引用**（`s.tracks.find` 命中同一个 `TrackData`），Zustand 的 `Object.is` 判定为未变，因此该 selector 不再造成 Track 重渲染，收敛它的边际收益接近零。这一条建议在 A 落地后已经过期。

### D-6 未能执行评审 §2.4 要求的真实 Chromium DevTools 火焰图复核（诚实声明）

评审 §六 明确「修复节点必须执行」真实 Chromium 的 Performance 面板复核，并注明 jsdom 不能代表真实布局与合成开销。**本节点未执行该项**，原因与替代手段如下：

- 复现路径要求完整链路：`npm run dev` + FastAPI 后端 + 导入真实 30 秒视频素材 + 在轨道上手工拖入 100 次。本节点的执行环境没有可驱动的真实 Chromium（Electron 需打包或 `desktop && npm run dev` 三件套），也无法在无人值守下完成「按住片段中部横向甩动鼠标」这类人工手势。
- 替代取证：按附录 A/D 的方法重建了**进程内量化探针**，直接测量评审验收表里的可量化项，并在测完后删除。结果见下表。

**修复前 → 修复后实测（N = 片段数，20 次 pointermove 取均值）**

| 验收项 | 修复前 | 修复后 | 门槛 | 结论 |
|---|---|---|---|---|
| 拖拽期 `tracks` 引用 | 每帧换新 | **恒定** | 恒等 | ✅ |
| `items` 数组引用 | 每帧换新 | **恒定** | — | ✅ |
| 每帧换新身份的 item 数（N=400） | 400 / 400 | **0** | 0 | ✅ |
| 一次 pointermove 的 store 通知次数 | 2.00 | **1.00** | ≤ 1 | ✅ |
| 每帧同步耗时（N=400） | 9.83 ms（含段关联派生） | **0.11 ms** | < 2 ms | ✅ |
| 每帧同步耗时（N=800） | 33.83 ms | **0.63 ms** | — | ✅ |
| 段关联派生（`tracks` 换身份触发） | 每帧 1 次 | **0 次**（`tracks` 恒等 → `useMemo` 不失效） | 0 | ✅ |
| `SegmentLinksContext` value | 每帧换新 | **恒定** | 恒等 | ✅ |
| 被拖片段数据是否被预览写脏 | 是（`startTime` 随帧变化） | **否**（`startTime` 全程为 0） | 否 | ✅ |
| 每帧强制同步布局（DOM 命中测试） | 1 次 | **0 次** | 0 | ✅（源码级断言） |
| 松手后历史记录 | 1 条 | **1 条** | 1 | ✅ |
| 拖拽中自动保存触发 | 每帧（去重被打穿） | **0 次**（`tracks` 不变） | 0 | ✅ |

> ⚠️ 上表「每帧同步耗时」是 store 切片 + 订阅侧的同步 CPU 下限，**不含** React 渲染、布局与合成。评审的「400 片段拖拽主线程每帧无 > 16 ms 长任务」仍需真实 Chromium 复核——这一项**本节点未验证**，建议在桌面端（`cd desktop && npm run dev`）人工拖拽 100+ 片段，用 Performance 面板复核后再关闭任务板上的 F-12「desktop hand-verification not run」。

### D-7 一条既有测试的契约必须随 A2 改写（已改）

`dragSlice.cancel.test.ts` 原断言 `movedDuringPreview: true`（`previewStart > 0`），它把「预览期已把片段写进聚合体」当成契约固定下来——这正是 A2 要取消的行为。若只改代码不改断言，该测试会红；若为了让测试保持绿而保留预览写回，则 A 前功尽弃。

**处理**：改写为断言新契约——`dataWrittenDuringPreview: false`（数据未动）+ `previewDidMove: true`（`dragPreview` 确实移动，UI 仍有预览）+ `previewCleared: null`（ESC 后清空）+ `canUndo: false`。改后语义覆盖比原来更强（同时钉住了「数据没动」和「预览动了」两件事）。

### D-8 `TimelineItem` 的两处 O(T) 扫描（R2）未处理，属 A 之后的独立优化

R2 指出 `TimelineItem.tsx:265-268` 与 `:486-488` 各有一处 `s.tracks.find(...)`，合计 2×N 次扫描/通知。A1 落地后通知次数从 2 降到 1，这两处仍是 2×N 次/帧。**本次未改**：它与拖拽卡顿的根因无关（是常量级的数组查找，N=800 时约 1600 次 `find` ≈ 微秒级），且修正需把 `isLocked` / `cameraMotionEligible` 经 `Track` 的 props 传下，牵动 `Track` 与 `TimelineItem` 的 props 契约——属于 R2 自己标注的「A 完成后仍应改」的后续项，不应混进本次修复。

---

## 实施清单（供 Code Review 节点核对）

改动文件（4 改 3 增，无删除）：

| 文件 | 性质 | 说明 |
|---|---|---|
| `src/components/video/timeline/store/slices/dragSlice.ts` | 改 | A1（`updateDrag` 不再写聚合体）+ A2（`cancelDrag` 不再回滚）+ D-1（swap 判定并入单次 `set`）+ D-2（`commitMove` 注释与语义澄清） |
| `src/components/video/timeline/Track.tsx` | 改 | B2：删除 `:118` 死订阅（`dragPreview` 全文件 2 处 → 0 处） |
| `src/components/video/timeline/TimelinePanel.tsx` | 改 | B5：`trackIdAt` 改为几何快照换算，拖拽期 0 次 `elementFromPoint`；滚动时更新快照 `scrollTop` |
| `src/components/video/timeline/lib/laneHitTest.ts` | **新增** | B5 的纯几何命中模块（`readLaneGeometry` / `resolveLaneAt` / `updateSnapshotScroll`） |
| `src/components/video/timeline/store/slices/__tests__/dragSlice.previewIsolation.test.ts` | **新增** | A0/A1 验收测试（5 例：引用恒等、0 重建、通知 ≤1、预览可达 UI、同轨提交、跨轨提交） |
| `src/components/video/timeline/lib/__tests__/laneHitTest.test.ts` | **新增** | B2/B5 验收测试（10 例：命中边界、滚动、折叠轨、源码级断言） |
| `src/components/video/timeline/store/slices/__tests__/dragSlice.cancel.test.ts` | 改 | D-7：契约从「预览已写数据」改为「预览不写数据」 |

按评审 §四 的顺序执行：A0（红测试）→ A1 → A2 → B2 → B5。**未做**：B1（`TimelineItem` 断开 `SegmentLinksContext` 整对象依赖）、B6（拖拽期禁用非拖动片段的 `transition: all`）、`left` → `transform` 改造。

后两项延后的理由，实测已给出：A1 让 `tracks` 在拖拽期引用恒定 → `useSegmentLinks` 的 `useMemo` 不失效 → Context value 恒定 → **memo 不再被击穿**，B1 的紧迫性大幅下降（评审担心的「memo 收益接近零」前提已被 A 消除）；`left` → `transform` 是渲染层视觉优化，与根因正交，评审 §三 第 4 点已明确要求单独提交，以便掉帧复现时能归因到具体一半。

**未 `git commit`**（任务约束，下一节点负责）。`git status` 中另有 3 个与本次修复无关的未跟踪目录（`backend-services/.../youtube-runtime/`、`docs/reqs/261202/.work/`），非本节点产生，不纳入。
