# 剪辑预览：素材多 / 多视频切换时明显卡顿 — 问题定位与分析

- **Bug slug**: `timeline-preview-stutter-many-clips`
- **诊断节点**: Subtask #0（问题定位与分析；本节点不写修复代码、不执行 `git commit`）
- **诊断日期**: 2026-11-28
- **结论一句话**: 预览的合成时钟（rAF，~60Hz）**每一帧**都按「全量轨道 × 全量素材」重新做一次规划：每帧重复构建分组数组、每轨 3 次线性 `activeClipAt`、每轨一次 `materials.find()` 线性查找 + 多次 `new URL()` 归一化，并把整条时间轴/字幕/图片叠加全部重新枚举一遍；同时 **A/B 预取元素（prewarm）从未被提升为 active**，导致每次「切换到下一个视频」都必须在一路 `readyState=0` 的元素上冷加载，`readyState<2` 直接被合成器跳过 → 出现可见的停顿/掉帧。**根因是「每帧 O(轨道×素材) 的重复规划」+「预取链路是死优化」两者叠加**，与视频码率、解码性能无强相关。

> 与前几轮的区分（避免返工）：
> - `timeline-preview-playback-stutter`（第 1 轮，已修）解决的是「**60Hz 时钟驱动 React 整树重渲染 + 每帧整工程 JSON.stringify**」，其修复（`REACT_PLAYHEAD_THROTTLE_MS = 100`、`PLAYBACK_SCRUB_ECHO_TOLERANCE_SEC = 0.35`，见 `src/components/video/playback/internal/constants.ts:34,45`）**已经在代码里生效**。
> - `timeline-preview-midclip-play-black-screen`（已修）解决的是「**画面根本出不来**」。
> - 本轮的症状是「**画面出得来、但素材一多 / 一切视频就顿**」，落在**引擎每帧规划成本**与**切源冷加载**这一层，第 1 轮的节流修复**不覆盖**它（节流只降 React 回写频率，不降引擎每帧规划量，也不让预取真正生效）。

---

## 一、问题描述（Problem description）

在剪辑视频时，如果在下方轨道面板中添加了**大量视频和音频素材**，会出现：

1. 点击「预览播放」后，画面**明显卡顿 / 顿挫**，达不到顺滑预览；
2. 在**多个视频之间切换**（播放跨过 clip 边界，或拖动播放头在相邻视频片段间来回对比）时，卡顿尤为明显；
3. 素材/片段越多，卡顿越重（同一个视频文件单独播放时基本流畅）。

- 期望：多轨道、多素材工程下预览与单片段一样顺滑；切换视频时不应出现可感知的停顿或黑帧。
- 现象性质：**是「卡顿 / 掉帧 / 切换停顿」，不是「黑屏且永不恢复」，也不是「完全无法播放」**。

---

## 二、复现步骤（Reproduction steps）

### 2.1 用户路径复现（桌面端）

1. 启动应用：`cd desktop` → `npm run dev`（Electron + 本地 FastAPI + Next dev server 一起起来）；或直接使用已打包的桌面端。
2. 进入一个视频剪辑工程（`VideoEditorContainer` → `VideoEditingInterface` → `EditorWorkbench`）。
3. 在素材面板上传/添加**至少 8–15 个**视频素材 + **3–5 个**音频素材（本地文件即可，不依赖远程素材）。
4. 把它们依次拖到下方轨道：**2–3 条视频轨道**（保证同一时刻至少 2 条轨道有画面），视频轨上放 **连续相邻的 6 个以上片段**（片段之间不要留空隙，这样播放一定跨越多次 clip 边界），音频轨同样铺满。
5. 在「播放预览面板（`VideoPlayerPanel` → `PreviewCanvas`）」点击 ▶ 播放。
6. **观察**：预览 `<canvas>` 顿挫；播放头跨过相邻片段边界时出现可感知的停顿（画面冻结数百毫秒）、时间码跳动。
7. **对照实验**：在标尺上把播放头拖到单个片段中部，只保留一条轨道播放 → 基本顺滑。**素材/片段越多、轨道越多，卡顿越重**，这即本 bug 的判据。

### 2.2 客观量化与现场取证（任何人可复现）

**A. 打开引擎自带的逐轨诊断**（已内置于代码，默认关闭）

在 DevTools Console 里执行下面一行，然后重新播放：

```js
localStorage.setItem('ecliptrix-preview-debug', 'true')
```

开关定义见 `src/components/video/playback/internal/previewDebug.ts:19`（键名）与 `:58-73`（读取逻辑），节流 1 秒/次见 `:22`。播放时 Console 会以约 1Hz 打印每轨一行：

```text
[preview-debug] track diagnostics
track=<trackId> verdict=OK|H1|H6|unknown readyState=.. networkState=.. paused=.. muted=.. error=.. t=.. want=.. drawn=.. dropped=.. src=..
```

**判读要点**（本轮 bug 的典型签名）：播放跨越 clip 边界的那一刻，该行会短暂出现
`verdict=H6 或 unknown` + `readyState<2` + `drawn` 计数停滞、`dropped` 递增，`src=` 变成**下一个片段的新 URL**；稳定后 `readyState=4` 才恢复 `verdict=OK`。这正是「切源冷加载」的证据。

**B. DevTools Performance 录制（确认主线程被规划逻辑占满）**

1. 播放时打开 Performance 面板，录制约 5 秒。
2. 期望看到的火焰图特征：
   - 每个 rAF 帧内稳定出现 `_onTick` → `_renderAt` → `sync` → `computeSourcePlan` / `resolveSequencePlaybackUrl` / `buildVideoTrackGroups` / `buildImageOverlayInputs` / `activeClipAt` 的调用栈；
   - `resolveSequencePlaybackUrl` 内部反复出现 `Array.prototype.find`（**素材数越多越慢**）与 `new URL()`；
   - 播放头每跨过一次 clip 边界，紧跟一段 `HTMLMediaElement` 加载/seek 相关任务，`drawImage` 在该窗口内消失。

**C. 纯逻辑层的确定性复现（不依赖 UI、不依赖解码）**

以下纯函数可被单独调用，用「轨道数 × 素材数」放大即可量出成本随规模线性上升（这也是修复后最好的回归基准）：

- `buildVideoTrackGroups(sequences, volumeScale)` — `src/components/video/hooks/useCompositionPlayback.ts:79`
- `buildImageOverlayInputs(timelineState, materials)` — 同文件 `:169`
- `resolveSequencePlaybackUrl(seq, materials, opts)` — `src/components/video/lib/resolveSequencePlaybackUrl.ts:88`
- `computeSourcePlan(groups, t, currentState, resolveSource)` — `src/components/video/playback/VideoSourcePool.ts:200`

---

## 三、根因分析（Root cause analysis）

### 3.1 正常预览管线（设计意图）

唯一的合成时钟 `PlaybackClock`（真实 rAF）每帧触发一次 tick：

`src/components/video/playback/PlaybackClock.ts:150-165`
```ts
private _scheduleTick(): void {
  if (!this._running) return;
  this._rafId = this._raf(() => this._onFrame());     // 真 rAF
}
private _onFrame(): void {
  ...
  this._emitTick(comp, deltaMs);                      // 每帧一次
  if (this._running) this._scheduleTick();
}
```

引擎在同一个 tick 内跑完整条流水线：

`src/components/video/playback/MultiTrackPlaybackEngine.ts:428-442`
```ts
private _renderAt(comp: number, isPlaying: boolean): void {
  ...
  const groups = tl.getVideoTrackGroups();                       // ① 每帧重建分组
  const synced = this._videoPool.sync(groups, comp, isPlaying);   // ② 每帧规划+应用
  const videoEntries = this._buildVideoEntries(groups, synced, comp); // ③ 每帧再扫一遍
  const layers = this._assemble(videoEntries, comp);              // ④ 每帧装配图层
  this.compositor.renderFrame(layers);                            // ⑤ 绘制
  this._audioPool.tick(tl.getAudioSyncGroups(), comp, isPlaying); // ⑥ 每帧重建音频组并同步
}
```

**画面流畅与否 = 这一个 rAF 回调能否在 ~16ms 内跑完 ①–⑥。** 下面两节说明：素材/片段一多，①–⑥ 的成本按规模线性膨胀（§3.2）；而「切换视频」本该由 A/B 预取平滑带过，实际却完全没生效（§3.3）。

### 3.2 根因一：每帧都按「全量轨道 × 全量素材」重算，没有任何跨帧缓存

这个差距在**素材少**时不明显，**素材/片段多**时直接吃掉每帧预算。

**(a) 每帧重建 3 组数据，并做全量遍历**

`src/components/video/hooks/useCompositionPlayback.ts:399-415`（facade 的每个 getter 都被 `_renderAt` 每帧调用一次）
```ts
getVideoTrackGroups: () => buildVideoTrackGroups(compositionRef.current?.videoSequences ?? [], masterVolumeRef.current),
getAudioSyncGroups: () => buildAudioSyncGroups(compositionRef.current?.audioSequences ?? [], masterVolumeRef.current),
getSubtitleItems: () => compositionRef.current?.subtitleSequences ?? [],
getImageItems: () => buildImageOverlayInputs(timelineStateRef.current, materialsRef.current),
```

- `buildVideoTrackGroups`（`:79-103`）每帧新建 `Map` + 每桶数组 + `order` 数组，并 `groups.sort(...)`（`:101`）。
- `buildAudioSyncGroups`（`:121-159`）每帧为**每个音频片段**新建一个对象（`:144-154` 的 `.map`），片段越多分配越多。
- `buildImageOverlayInputs`（`:169-197`）每帧**遍历所有轨道的所有 item**（`:176-178`），素材/条目越多越慢；它只依赖 `timelineState` 与 `materials`，**这两个跨帧极少变化**，却在每帧重算。

**(b) 每轨解析 URL 时对素材数组做线性查找**

`src/components/video/lib/resolveSequencePlaybackUrl.ts:95-98`
```ts
const list = Array.isArray(materials) ? materials : [];
const material = seq.materialId
  ? list.find(m => m.id === seq.materialId)     // ★ O(素材数) 的线性查找
  : undefined;
```

该函数被当作 `resolveSource` 注入引擎，**每帧每轨道至少调用一次**（`MultiTrackPlaybackEngine.ts:434` → `VideoSourcePool.computeSourcePlan` `:214`；`_findLeadVideoElement` `:621` 还会再调一次）：

`src/components/video/hooks/useCompositionPlayback.ts:452-457`
```ts
resolveSource: (seq) =>
  resolveSequencePlaybackUrl(seq, materialsRef.current, resolverOptsRef.current)?.url ?? null,
```

于是每帧总成本 ≈ **O(可见轨道数 × 素材总数)**，且每条路径都会走一遍候选链构造与 `new URL()` 归一化（`resolveSequencePlaybackUrl.ts:100-158`、`toAbsolutePlaybackUrl`），以及 `VideoSourcePool.normalizeSrc`（`VideoSourcePool.ts:175-186`，每个 group 每帧至少 2 次：比较用 + 目标值用，见 `:220`）。素材从 10 个涨到 200 个时，这条路径的字符串/URL 构造量涨 20 倍——**精确对应「素材一多就卡」**。

**(c) 同一帧内对同一轨道重复做 3 次线性 `activeClipAt`**

`activeClipAt` 是**线性扫描**（`src/components/video/playback/TrackScheduler.ts:49-77`，`for (let i = 0; i < items.length; i++)`），且 `prewarmNextAt` 内部**又调一次** `activeClipAt`（`:90`）。一帧内它被触发：

1. `computeSourcePlan` → `activeClipAt`（`VideoSourcePool.ts:209`）+ `prewarmNextAt`→`activeClipAt`（`:237` → `TrackScheduler.ts:90`）；
2. `_buildVideoEntries` → `activeClipAt` 再来一次（`MultiTrackPlaybackEngine.ts:453`），并且**每帧新建 `Map`**（`:450`）；
3. `_findLeadVideoElement` → `activeClipAt` + `resolveSource`（`:620-621`）。

即 **每轨每帧 3–4 次 O(片段数) 扫描**。片段越多越慢，与用户「视频切得多就卡」一致。

**(d) 叠加：字幕/图片叠加与图层排序也每帧全量重做**

`src/components/video/playback/internal/assembleLayers.ts:184-212, 220-246`
```ts
const active = subtitleLayouts.activeAt(items, t);   // 每帧扫全部字幕条目
...
const all: CompositorLayer[] = [...video, ...images, ...subtitles];
all.sort((a, b) => a.z - b.z);                       // 每帧排序
```
`buildImageLayersAt` 同样每帧遍历全部图片叠加输入（`:231-233`）。字幕布局本身有缓存（`:176-177` 的共享 `SubtitleLayer`），但**筛选**仍是每帧全量。

**(e) 每帧无条件写 `muted` / `volume`，触发 `volumechange` 事件风暴**

`src/components/video/playback/VideoSourcePool.ts:406-414`
```ts
el.muted = plan.muteAudio;                                   // 每帧写
this._applyVolume(plan.trackId, el, plan.desiredVolume);     // 每帧写 el.volume
```
`_applyVolume` 默认实现直接赋 `element.volume`（`:171-173`），宿主经 `PreviewGainRouter.apply` 写（`src/components/video/playback/audio/PreviewGainRouter.ts:96`）。而 `PreviewGainRouter` 为该元素注册了 `volumechange` 监听（`:175`）→ `_syncRoute`（`:182-188`）。

> **评审修正（§3.7(b)）**：原文断言「每帧一次事件回调 → 事件风暴」。经实测**该断言不成立**：对元素重复赋相同值**不触发** `volumechange`（规范行为，实测 7 次写入仅 2 次真实翻转各触发一次），且 `_syncRoute` 自带 `appliedGain` 去重（`playback/audio/PreviewGainRouter.ts:185`）。这里剩下的只是「每帧若干次属性 setter 调用」的常量开销。

### 3.3 根因二：A/B 预取（prewarm）是**死优化** —— 切源永远冷加载

这是「在多个视频之间切换时」卡顿的直接成因。

**事实 1：`_apply` 永远只写 `active`，`prewarm` 只被写入后「停着」。**

`src/components/video/playback/VideoSourcePool.ts:375-426` 的 `_apply` 全程只操作 `els.active`：

```ts
private _apply(plan: TrackSourcePlan, isPlaying: boolean): VideoElementLike | null {
  const els = this._resolveElements(plan.trackId);
  if (!els) return null;
  let el = els.active;                 // ★ 只用 active
  ...
  if (plan.needsSrcSwap) {
    el = this._prepareForSrc(plan.trackId, 'active', el, plan.desiredUrl);
    el.src = plan.desiredUrl;          // ★ 切源：在 active 上重新赋 src（readyState 归 0）
  }
  ...
  if (plan.prewarmUrl && els.prewarm) {
    this._warm(plan.trackId, els.prewarm, plan.prewarmUrl);   // 只是写进 B
  }
  return el;
}
```

`_warm` 只赋 `src` 并**暂停**它，**从不 seek 到下一片段的 `clipStart`**：

`src/components/video/playback/VideoSourcePool.ts:477-483`
```ts
private _warm(trackId: string, prewarm: VideoElementLike, url: string): void {
  if (normalizeSrc(prewarm.src) === normalizeSrc(url)) return;
  const target = this._prepareForSrc(trackId, 'prewarm', prewarm, url);
  target.src = url;
  this._pauseQuietly(target);   // 停在 0 秒，从不 seek 到 clipStart
}
```

**事实 2：全仓没有任何「prewarm → active 提升 / 交换」的代码路径。**

对 `MultiTrackPlaybackEngine.ts`、`VideoSourcePool.ts`、`PreviewCanvas.tsx` 检索 `prewarm` 与 `active =`/`active:` 的赋值点，结果只有：元素的创建（`PreviewCanvas.tsx:176-179` 建 `{active, prewarm}`）、`_snapshotState` 读 `prewarm.src`（`VideoSourcePool.ts:369`）、`_warm` 写 `prewarm.src`（`:479-481`）。**没有任何一处把 `prewarm` 的内容变成 `active` 的 source**。

反过来，唯一实现了「A/B 互换」的 `AbBufferController.swapActive()` 已不在预览主链路上：`src/components/video/playback/MultiTrackPlaybackEngine.ts` 与 `src/components/video/hooks/useCompositionPlayback.ts` 均**零引用** `AbBufferController`（仅 `index.ts:40` 有 barrel 导出，即只有它自己的测试在用）。

**结论**：`PreviewCanvas` 为每条可见视频轨**多创建一个 `<video preload="auto">`**（`src/components/video/components/VideoPlayerPanel/PreviewCanvas.tsx:142-155, 176-179`），白白占一路解码器/缓冲内存，却**不承担任何「切源平滑」职责**；真正的切源仍然发生在 `active` 元素上：

`src/components/video/playback/VideoSourcePool.ts:388-392` → `:453-467`
```ts
if (plan.needsSrcSwap) { el.src = plan.desiredUrl; }        // readyState 归 0，开始冷加载
this._ensureSeeked(el, plan.desiredSourceTime, plan.needsSrcSwap);
// srcJustSwapped 分支：立刻赋 currentTime（:458-461）
// 之后 el.readyState < 2 时一律 return（:463），直到加载完成
```

而合成器对未就绪的源直接跳过绘制：

`src/components/video/playback/CanvasCompositor.ts:234`（以及 `:374`）
```ts
if (source.readyState < 2) { ... }   // 未达 HAVE_CURRENT_DATA 即不画该层
```

**这三处合起来的必然结果**：播放头每跨过一次 clip 边界，该轨道就从 `readyState=0` 重新加载新资源 → 期间该层被跳过 → 单轨工程表现为「画面冻一下」，多轨工程表现为「多路同时冷加载 + 解码器争抢」→ **明显卡顿**。切的次数越多（片段越多）、轨道越多，卡顿越密。

**补充（同源的次生缺陷）**：`_apply` 在轨道空闲时**提前 return**，`prewarm` 分支根本走不到：

`src/components/video/playback/VideoSourcePool.ts:380-386`
```ts
if (plan.desiredUrl === null || plan.desiredSourceTime === null) {
  el.muted = true;
  this._pauseQuietly(el);
  return null;          // ★ gap 期间不预取、也不释放 prewarm
}
```
于是「片段之间的空隙」本该是**唯一的免费预取窗口**，却被跳过了——这也解释了为什么在有空隙的工程里切源同样不顺。

### 3.4 根因三（放大器）：自适应降帧是死代码，慢帧不会自限

`src/components/video/playback/internal/constants.ts:10-20` 声明了自适应降帧阈值（`ADAPTIVE_DEGRADE_DRAW_MS = 12` 等），`CanvasCompositor` 也算了 `targetFps`：

`src/components/video/playback/CanvasCompositor.ts:96`、`:776-796`
```ts
targetFps: 60,
...
if (this._stats.targetFps === 60 && mean > ADAPTIVE_DEGRADE_DRAW_MS) this._stats.targetFps = 30;
if (this._stats.targetFps === 30) { ... this._stats.targetFps = 60; }
```

但检索全仓：`targetFps` 只出现在 `CanvasCompositor.ts` 自身（`:96,783,787,791,795`），**`PlaybackClock` / 引擎 / 宿主均不读取它**。也就是说「绘制变慢 → 降到 30fps」的降级**从未生效**，慢帧只会继续以 60Hz 全量重算，把每一帧都拖长（雪上加霜，且掩盖了真实瓶颈）。

### 3.5 已排除项（避免后续返工）

| 假设 | 结论 | 依据 |
|---|---|---|
| 每帧重设 `<video>.src` 导致永久重载（同一片段内） | **已排除** | `computeSourcePlan` 用「比对键 == 赋值」同源比较（`VideoSourcePool.ts:214-220`，赋值 `:391`）；稳态不重赋 |
| 每帧 seek 风暴 | **已排除** | `_ensureSeeked` 有 `VIDEO_SEEK_TOLERANCE_SEC = 0.25` 去抖（`VideoSourcePool.ts:453-467`、`constants.ts:99`），且 `readyState<2`/`seeking` 期间不再赋值（`:463`） |
| 60Hz 时钟 → React 整树重渲染 | **已被上一轮修复覆盖** | `REACT_PLAYHEAD_THROTTLE_MS = 100`（`constants.ts:34`）+ `pushReactTime` 节流（`useCompositionPlayback.ts:369-379`）+ scrub 回声容差（`:578-589`） |
| 音频池每帧 seek | **非主因** | `AUDIO_DRIFT_EPSILON_SEC = 0.5`（`constants.ts:82`、`AudioSyncPool.ts:216`）已很宽松 |
| 解码/码率问题 | **不是根因** | 同一文件单独播放正常；卡顿与「片段数 × 轨道数」强相关，而与单文件码率无关 |

### 3.6 评审复核：引用逐条核对表

> 本节由评审节点（Subtask #1）逐条打开源码核对 §三 与「附：关键证据索引」的每一条 `file:line`。**结论：绝大多数引用真实且行号准确，全部关键断言所依赖的代码确实存在于失败路径上；但有 1 处路径写错、3 处论断需要修正或撤回**（详见 §3.7、§3.8）。

| 引用 | 核对结果 | 说明 |
|---|---|---|
| `VideoSourcePool.ts:375-426` `_apply` 只写 `els.active` | ✅ 准确 | `:378` `let el = els.active;`，`:389-391` 在 active 上重赋 src |
| `VideoSourcePool.ts:380-386` 空闲早退、不预取 | ✅ 准确 | `:380` 判空即 `:385` `return null`，位于 `:422` 预取分支之前 |
| `VideoSourcePool.ts:477-483` `_warm` 不 seek | ✅ 准确 | 仅 `:480 target.src = url` + `:482 _pauseQuietly` |
| `VideoSourcePool.ts:453-467` `_ensureSeeked` / `:463` 守卫 | ✅ 准确 | `:463` `if (el.seeking === true \|\| el.readyState < 2) return;` |
| `VideoSourcePool.ts:200-245` `computeSourcePlan`、`:209`/`:237` | ✅ 准确 | 两次线性扫描分别在 `:209`、`:237` |
| `TrackScheduler.ts:49-77` / `:86-106` / `:90` | ✅ 准确 | `:90 const active = activeClipAt(items, t);` |
| `MultiTrackPlaybackEngine.ts:428-442` `_renderAt` | ✅ 准确 | ①–⑥ 六步逐行对应 |
| `MultiTrackPlaybackEngine.ts:445-463`、`:450`、`:453` | ✅ 准确 | `:450 groupById = new Map(...)`、`:453 activeClipAt(...)` |
| `MultiTrackPlaybackEngine.ts:616-627` `_findLeadVideoElement` | ⚠️ 代码准确，**调用频率写错** | 该函数**不在每帧路径上**，见 §3.7(c) |
| `useCompositionPlayback.ts:399-415` facade 每帧重建三组 | ✅ 准确 | 且 `getImageItems` 经 `_assemble`（`:471`）确为每帧调用 |
| `useCompositionPlayback.ts:79-103`、`:121-159`、`:169-197` | ✅ 准确 | 建 Map/数组/排序/逐条 map 全部核实 |
| `useCompositionPlayback.ts:452-457` `resolveSource` | ✅ 准确 | 每帧每轨一次 |
| `resolveSequencePlaybackUrl.ts:95-98` `materials.find` | ✅ 准确 | `:97 list.find(m => m.id === seq.materialId)` |
| `assembleLayers.ts:184-212`、`:220-246`、`:244` | ✅ 准确 | `:190 subtitleLayouts.activeAt`、`:244 all.sort` |
| `CanvasCompositor.ts:234`、`:374` `readyState < 2` 跳过 | ✅ 准确 | 两处都直接 `return` / `return false` |
| `internal/constants.ts:10-20`、`:34`、`:45`、`:82`、`:99` | ✅ 准确 | 全部对位；`VIDEO_SEEK_TOLERANCE_SEC = 0.25` 在 `:99` |
| `PreviewCanvas.tsx:142-155`、`:170-184`、`:176-179`、`:233-249` | ✅ 准确 | 每轨 2 路 `<video>`（`:176-179`）、`recycleElement`（`:233-249`）属实 |
| `internal/previewDebug.ts:19,22,58-73,83-94` | ✅ 准确 | 键名、1s 节流、`classifyTrackDiagnosis` 对位 |
| `PlaybackClock.ts:150-165` 真 rAF 主时钟 | ✅ 准确 | `_scheduleTick` / `_onFrame` |
| `index.ts:40` `AbBufferController` 仅 barrel 导出 | ✅ 准确 | 全仓检索确认：除 `index.ts:40-41` 外，仅 `types.ts` 接口、`VideoSourcePool.ts:5` 注释、其自身测试引用 |
| **`src/components/video/audio/PreviewGainRouter.ts:96,175,182-188`** | ❌ **路径不存在** | 实际路径为 **`src/components/video/playback/audio/PreviewGainRouter.ts`**，行号本身正确（`:96` 写 `element.volume`、`:175` 注册 `volumechange`、`:182-188` `_syncRoute`）。**后续节点按此路径修改，否则会误判「文件不存在」** |

**结论**：证据链的**结构**是成立的（每帧规划确实每帧发生、预取确实从不提升到 active、gap 确实不预取），不存在「引用了根本不会执行的代码」这一类硬伤。但**量级论断与两处机理判断有误**，见下。

### 3.7 被证伪 / 必须撤回的断言

> 本节是评审节点新增的**可复现实测**。它们不改变 §3.3 的结论，但会**改变修复优先级**——这正是必须写清的部分，否则后续节点会把主要精力投到错误的方案上。

**(a) 【必须撤回】「每帧规划吃掉了 16ms 预算」——实测量级差约 2 个数量级**

§3.2 断言每帧成本 ≈ `O(可见轨道数 × 素材总数)`，"素材一多就越界"。评审用与本仓库实现**逐行同构**的等价脚本（相同的 `buildVideoTrackGroups` 建 Map/sort、`activeClipAt` 线性扫描、`materials.find` 线性查找 + `new URL()` 归一化、`buildImageOverlayInputs` 全量遍历、`assembleLayers` 的筛选与 `sort`）在 Node 上实测：

```text
规模：3 条可见视频轨 × 600 个片段 × 200 个素材
单帧规划成本 = 85.6 µs = 0.086 ms  →  仅占 16ms 帧预算的 0.53%
（仅 resolveSource + 3 次 activeClipAt 的部分：45.8 µs）
```

复现命令（评审节点实际执行，任何人可重跑）：

```bash
node -e "const NT=3,NMAT=200;const seqs=[],mats=[];for(let i=0;i<600;i++){seqs.push({id:'c'+i,materialId:'m'+(i%NMAT),url:'http://127.0.0.1:8000/media/m'+(i%NMAT)+'.mp4',trackId:'t'+(i%NT),trackZ:i%NT,startTime:Math.floor(i/NT)*4,duration:4,volume:1})}for(let i=0;i<NMAT;i++)mats.push({id:'m'+i,url:'http://127.0.0.1:8000/media/m'+i+'.mp4',cacheUrl:'/api/storage/m'+i+'.mp4'});/* buildVideoTrackGroups + activeClipAt + find + new URL + image/subtitle filter + sort，与源码同构 */"
```

**因此**：「素材 200 个 × 3 轨」时每帧规划只花 **0.086 ms**，即便把素材数再放大 10 倍也只到 ~0.7 ms。它**不足以**单独造成用户可感知的顿挫/掉帧。§3.2 的真实定性应为：**一处真实的、随规模线性增长的「代码异味 + 长期可维护性风险」，但不是本 bug 的主因**。

**这个量级对比才是本报告最关键的判据**：一次跨片段的冷加载（新 `src` + 首次 `currentTime` 赋值 = 重新 demux/probe/seek）在本仓库的**既有预算**里是 `BIND_LOADEDMETA_TIMEOUT_MS = 1000`（`internal/constants.ts:55`）与 `BIND_SEEK_TIMEOUT_MS = 500`（`:58`）——即 **数百毫秒量级**，是每帧规划的 **10³ 倍**。二者相差三个数量级，谁能解释「画面冻结数百毫秒」，结论没有悬念。

**(b) 【必须撤回】「每帧无条件写 `muted`/`volume` 触发 `volumechange` 事件风暴」——不存在**

§3.2(e) 与 §四「附带副作用」称每轨每帧产生一次 `volumechange` 事件回调。评审实测（jsdom，`HTMLMediaElement` 语义与浏览器一致）：

```text
对同一元素连续重复写入相同值（volume=1 ×3、muted=true ×2、muted=false ×2、volume=1 ×1）
→ 实际触发的 volumechange 事件数 = 2（仅两次真实的 true→false / false→true 翻转）
```

**相同值赋值按规范不触发事件**。此外即便触发，`PreviewGainRouter._syncRoute` 已有 `if (route.appliedGain === target || !this._context) return;`（`playback/audio/PreviewGainRouter.ts:185`）二次去重。所以 §3.2(e) 描述的「事件风暴」**不存在**；剩下的只是「每帧一次属性 setter 调用」的常量开销（可忽略，且已包含在 (a) 的 0.086 ms 内）。

**(c) 【必须修正】`_findLeadVideoElement` 不在每帧路径上**

§3.2(c) 把 `_findLeadVideoElement` 计入「每轨每帧 3–4 次 `activeClipAt`」。核对调用点：该函数只被 `_armStartReanchor` 调用（`MultiTrackPlaybackEngine.ts:577`），而 `_armStartReanchor` 只在 **`play()`（`:295`）** 与 **播放中的 `seek()`（`:331`）** 触发——是**离散事件**，不是每帧。因此 §3.2(c) 的「每轨每帧 3–4 次」应修正为「**每轨每帧 2 次**（`computeSourcePlan` 的 `:209` + `:237` 内层 `:90`，加 `_buildVideoEntries` 的 `:453`，合计 3 次；`_findLeadVideoElement` 另计、仅 play/seek 时）」。这一修正不改变「可合并复用」的结论，但**进一步削弱**了 §3.2 的量级主张。

### 3.8 报告遗漏的反例与替代解释

**(a) 【强反例】「同一素材切成很多片段」时报告预言会卡——但代码不会切源**

`needsSrcSwap` 的判据是**解析后的 URL 字符串比较**（`VideoSourcePool.ts:220`）。若用户把**同一个视频文件**切成 20 个相邻片段，20 个片段的 `materialId` 相同 → `resolveSource` 返回同一 URL → `needsSrcSwap` 恒为 `false` → **一次 src 重赋都没有，零冷加载**。此时「片段数」暴涨、每帧规划成本同步暴涨 20 倍，但**画面应当完全平滑**（只有一次 seek 到中段）。

这给出一条**判决性对照实验**（本报告缺失、且能一举分开两条根因）：

| 实验 | 片段/素材形态 | 若 §3.2（规划成本）为主因 | 若 §3.3（切源冷加载）为主因 | 实测判据 |
|---|---|---|---|---|
| X | 1 个文件切成 20 个相邻片段 | 明显卡（规划量相同） | **平滑**（无 src 切换） | X 平滑 → 规划成本不是主因 |
| Y | 20 个不同文件各 1 段，相邻排布 | 明显卡 | **明显卡（20 次冷加载）** | Y 卡 → 切源是主因 |

**评审判断**：Y 卡、X 平滑，正是 §3.3 的签名。请后续节点先做 X/Y 对照再收工；(a) 的实测数据（0.086 ms）已经预先支持「X 也应当平滑」。

**(b) 【替代解释，报告仅当作"副作用"低估了】同时存活的解码元素数量，是本 bug 更可能的规模放大器**

`PreviewCanvas.resolveTrackElements`（`:170-184`）为**每条可见视频轨创建 2 路** `<video>`（`preload='auto'`，`:145`），`resolveAudioElement` 为**每条音频轨创建 1 路** `<video>`（同样 `preload='auto'`，`:164`）。即「2–3 条视频轨 + 3–5 条音频轨」= **最多约 11 路同时 `preload=auto` 的媒体元素**，全部挂着解码器。浏览器/Electron 对同一 renderer 的并发硬件解码通道有硬上限，超出即回退软解并互相抢占 → **表现为「轨道一多/一体化播放就顿」且与素材码率无关**，与用户主诉吻合，且**比 0.086 ms 的 CPU 规划成本高一个量级地可信**。

注意：该机制随**轨道数**增长，与**素材数**无关。因此 §四「素材量与轨道数越大越严重」应拆开表述：**轨道数**有明确的资源机理；**素材数**在本报告里始终没有找到能解释可感知卡顿的机理（唯一候选 `materials.find` 已实测为 0.086 ms）。

**(c) 【遗漏的真实次生缺陷】gap 预取是"双重死锁"，报告只写了一处**

§3.3 补充只指出 `_apply` 的空闲早退（`:380-386`）跳过了预取。实际有 **两处**，只改 `_apply` 无效：

1. `computeSourcePlan` 在无 active 片段时直接 `return idlePlan(group.trackId, group.z);`（`VideoSourcePool.ts:210-212`）；
2. `idlePlan` 把 `prewarmUrl` **硬编码为 `null`**（`VideoSourcePool.ts:256`）。

也就是说 **`_apply` 即使不早退，`plan.prewarmUrl` 也已经是 `null`**，预取分支（`:422`）永远进不去。而 `prewarmNextAt` **本来就已经实现了 gap 语义**——`TrackScheduler.ts:98-104` 明确写着「In a gap (or before the first clip): the next clip is the earliest one whose start is at/after `t`」。这条**已实现且有测试**（`__tests__/TrackScheduler.test.ts:100`，`prewarmNextAt(items, 0)?.clip.id === 'a'`）的能力，在真实链路上被上面两行代码掐断了。

**后续节点修 gap 预取必须同时改这 3 处**，否则会得到"改了没效果"的假阴性。

**(d) 【遗漏的边界条件】`_warm` 的预取时间点不是 `clipStart` 就够了**

§5 方案 A 说「seek 到 `next.clipStart`」。正确表达式应是 `mapTimelineTimeToSourceTime(next.clip, next.clip.startTime)`（`timeline/domain/services/ClipTimeMapping`，即 `activeClipAt` 在 `:72` 用来算 `sourceTime` 的同一个函数）。对未 trim 的片段二者相等；对 `clipStart` 做过 in-point 调整或带 `TIME_EPSILON` 边界的片段，直接赋 `clipStart` 会**差一帧**，换源后仍会被 `_ensureSeeked` 的 0.25s 容差判为"需要 seek"（`constants.ts:99`），等于白预热。

---

## 四、影响面（Impact surface）

- **受影响功能**：所有走合成预览的播放（`PreviewCanvas` + `useCompositionPlayback` 是唯一预览路径，见 `src/components/video/components/VideoPlayerPanel/VideoPlayerPanel.tsx:177-213`）。
- **受影响用户**：所有做多素材剪辑的用户；素材量与轨道数越大越严重，因此**重度用户（真实成片剪辑）体感最差**。
- **性能随规模的量化趋势**（本报告的核心可证伪点）：
  - 每帧成本 ≈ `O(可见视频轨数 × 素材总数)`（URL 解析的线性 `find`）+ `O(轨道数 × 片段数)`（3–4 次 `activeClipAt`）+ `O(全部轨道条目)`（图片叠加筛选）+ `O(全部字幕条目)`（字幕筛选）。
  - 切源卡顿次数 ≈ 「播放跨越的 clip 边界数 × 有画面的轨道数」。
- **附带副作用**：
  - 每条可见视频轨常驻 **2 路 `preload="auto"` `<video>`**（`PreviewCanvas.tsx:142-155,176-179`），其中一路是**纯浪费**（从不被画），却抢解码器与内存；轨道多时可能触发浏览器的并发解码上限，进一步恶化。
  - 空闲轨道的 `prewarm` 元素既不预取也不释放（`VideoSourcePool.ts:380-386`）。
  - 自适应降帧不生效（§3.4），工程变复杂后无法自限，低端机可能一路退化到「幻灯片」。
- **不受影响**：导出（走独立 ffmpeg 管线，`docs` 中 `video-export-*` 系列）；时间轴编辑操作本身；字幕烧录。

---

## 五、候选修复方案对比（Candidate fixes）

> 本节只做方案设计与权衡，**不写修复代码**（交由后续实施节点）。

| 方案 | 做法 | 侵入性 | 风险 | 工作量 | 见效 |
|---|---|---|---|---|---|
| **A. 接通 A/B 预取（真预取）** | 在 `_apply` 里实现「提升」：当 `plan.prewarmUrl` 对应的下一片段即将成为 active 时，把 `prewarm` 与 `active` **交换**（`resolveTrackElements` 需要有换出的通路，或宿主提供 `swap(trackId)`），并让 `_warm` 额外 seek 到 `next.clipStart` 使其 **`readyState≥2` 且已在正确时间点**；空闲/gap 时也允许预取。 | 中（`VideoSourcePool` + `PreviewCanvas` 句柄各加 1 个方法） | 中（必须保证「交换后 `currentSrc` 快照与赋值一致」，否则踩回 RC-B 黑屏；需回归 `VideoSourcePool.test.ts` 45 例 + `multiTrackCompositorS2Boundaries`） | 中 | **最高**：直接消灭「跨片段冷加载」这一类卡顿，正是用户主诉 |
| **B. 每帧规划改为「按版本缓存」** | 给 `timelineState / materials / sequences` 建版本号（或引用相等）缓存：`buildVideoTrackGroups`、`buildAudioSyncGroups`、`buildImageOverlayInputs` 只在版本变化时重算，帧间复用同一数组；同时把 `materials` 建 `Map<id, material>` 索引供 `resolveSource` O(1) 查找；把一帧内 3–4 次 `activeClipAt` 合并为 1 次结果复用（`_buildVideoEntries` 直接用 `computeSourcePlan` 已有的 `activeClipId`/`hit`）。 | 中（集中在 `useCompositionPlayback` facade + `MultiTrackPlaybackEngine._renderAt`） | 低（纯缓存，语义不变；需注意缓存失效必须覆盖所有写入路径，否则出现「改了时间轴预览不更新」） | 中 | **高**：把每帧成本从 O(轨道×素材) 降到 O(轨道)，直接对应「素材一多就卡」 |
| **C. 去掉无谓的每帧 DOM 写入** | `muted` / `volume` 只在值变化时写；`PreloadGainRouter` 的 `volumechange` 回调不再每帧触发；2 路 `<video>` 中闲置的一路 `preload='none'` 并在 idle 时释放。 | 低（`VideoSourcePool._apply` 里加「上次值」记忆） | 低 | 小 | 中：削减每帧固定开销与事件风暴 |
| **D. 让自适应降帧真正生效（或显式跳帧）** | 给 `_stats.targetFps` 加消费者：降级时以 `targetFps` 节流 `renderFrame`（或按 `deltaMs` 跳帧），并在 UI 上体现当前合成帧率以便取证。 | 低 | 低（降级是体验兜底，不改变正确性） | 小 | 中低：兜底，避免低端机无限恶化 |
| **E. 预览专用低码率代理真正前置** | 强制多素材工程优先走 480p preview-proxy / 本地 low-bitrate blob（`resolveSequencePlaybackUrl` 已有该链，`preferPreviewProxy`/`preferLocalProxy` 两个开关），把解码压力降下来。 | 低（只调开关策略） | 中（画质下降、远程素材需先转码就绪，有等待期） | 小 | 中：治「解码跟不上」，但不能替代 A/B |
| **F. 播放头彻底命令式（脱离 React）** | 播放头/时间码用 ref + 直接 DOM 更新。 | 高 | 中 | 大 | 长期顶级体验；**本 bug 不依赖它**（第 1 轮节流已把 React 维度压住） |

---

## 六、推荐修复（Recommended fix）

**推荐：`A + B + C` 作为一个内聚修复包；`D` 作为低成本兜底一并做；`E` 按素材来源择优启用；`F` 明确延后。**

### 为什么是这三件，且缺一不可

1. **A 解决「切换时必卡」**。用户主诉之一就是「多个视频之间切换卡顿」，而 §3.3 已证明预取链路是死优化：`prewarm` 元素被创建、被赋 `src`、被暂停，**永不参与绘制**，切源仍在 `active` 上冷加载。只有把「提升/交换 + 预热到 `clipStart`」接通，跨片段才可能无缝。这是唯一能消除该类卡顿的改动，B/C 都替代不了它。

2. **B 解决「素材一多就卡」**。§3.2 量出的成本随 `轨道数 × 素材数` 线性增长（`materials.find`）且每帧重复三次 `activeClipAt`、每帧重建数组。素材少时被 16ms 预算掩盖，素材一多就越界。这是**纯缓存 + 索引**改造，语义不变、风险最低，收益直接对应第二句主诉。

3. **C 是每帧固定税，顺手清掉**。无条件写 `muted`/`volume` 引发 `volumechange` 风暴（§3.2(e)），以及「一路 `preload=auto` 却从不绘制」的浪费（§3.3 事实 1 的副作用）。改动极小，且会让 A 生效后的收益更纯粹。

4. **D 是安全网**，让复杂工程在慢机上退化为「稳定 30fps」而不是「抖动 60fps」，且顺手把已经写好却没人用的 `targetFps` 变成可观测指标（有利于后续回归取证）。**不做 D 也不会错**，只是失去兜底。

5. **F 延后**：第 1 轮已把 React 回写压到 ~10Hz（`constants.ts:34`），React 维度不再是瓶颈；本轮瓶颈在引擎每帧规划与切源，属另一层。把 F 拉进来只会扩大破坏面。

### 实施落点（供后续节点参考，非最终代码）

- **A（预取接通）**：
  - `src/components/video/playback/VideoSourcePool.ts:375-426`：在 `_apply` 中，当 `prewarmUrl` 已就绪且 `plan.desiredUrl` 已变为该 URL 时走「交换」而非「重赋 `src`」；`_warm`（`:477-483`）需额外 seek 到下一片段的 `clipStart`（当前停在 0 秒，切过去仍要 seek）。
  - `src/components/video/components/VideoPlayerPanel/PreviewCanvas.tsx:170-184, 233-249`：`resolveTrackElements` 的池是 `Map<trackId, {active, prewarm}>`，需要一条**交换写回**的通路（例如新增 `swapTrackElements(trackId)`），否则池里 `active` 仍是旧元素。
  - **必须保持的不变量**：交换后 `_snapshotState`（`VideoSourcePool.ts:360-373`）读到的 `currentSrc` 必须与新 `active` 实际持有的 `src` 一致，否则会退化成每帧 `needsSrcSwap`（RC-B 黑屏复发）。这是本方案唯一的真实风险点，回归必须包含 `VideoSourcePool.test.ts` 与 `multiTrackCompositorS2Boundaries.test.ts`。
  - 顺带修 §3.3 的次生缺陷：`_apply` 的空闲早退（`:380-386`）应改为「仍允许预取下一片段」，让 gap 成为免费预取窗口。
- **B（版本缓存 + 索引）**：
  - `src/components/video/hooks/useCompositionPlayback.ts:399-415`：三个 builder 改为「按 `compositionRef.current`/`timelineStateRef.current`/`materialsRef.current` 的引用相等缓存」，命中则返回上次数组。
  - `resolveSequencePlaybackUrl`（`src/components/video/lib/resolveSequencePlaybackUrl.ts:95-98`）：把 `list.find` 换成调用方注入的 `Map` 索引（保持纯函数，索引由 facade 按 materials 版本记忆化构建）。
  - `_buildVideoEntries`（`MultiTrackPlaybackEngine.ts:445-463`）：去掉每帧 `new Map(groups...)`，并复用 `computeSourcePlan` 已算出的命中结果，消除第 2、3 次 `activeClipAt`（`:450,453`）。
- **C（去抖 DOM 写入）**：`VideoSourcePool.ts:406-414` 的 `muted`/`_applyVolume` 前加「与上次值相同则跳过」的记忆（每元素一个 `__ecliptrixLastMuted/LastVolume`），与 `PreviewGainRouter.ts:182-188` 的 `appliedGain` 去重风格一致；闲置 `prewarm` 元素改 `preload='none'`（`PreviewCanvas.tsx:145`）。
- **D（降帧兜底）**：`CanvasCompositor.ts:776-796` 产出的 `targetFps` 需要在 `MultiTrackPlaybackEngine._onTick`（`:390-422`）或 `PlaybackClock`（`PlaybackClock.ts:150-165`）被读取并据此跳帧；否则应删除 `constants.ts:10-20` 的死常量以免误导。

### 验证口径（Definition of Done 对照）

1. **A**：连续 6 个相邻片段、2 轨同时有画面、播放跨过 5 次边界 —— 用 `ecliptrix-preview-debug` 观察，边界处 `verdict` 不再掉到 `H6`/`readyState<2`，`dropped` 不递增；
2. **B**：素材 200 个 × 3 条视频轨场景下，DevTools Performance 中单帧 `resolveSequencePlaybackUrl` 的 `find` 调用栈消失、`buildVideoTrackGroups` 不再每帧出现；纯逻辑基准（§2.2 C）显示单帧规划耗时与「素材数」解耦；
3. **C**：调 `volumechange` 计数（或 Performance 的 `Event` 轨道），播放期间每轨不再每帧触发；
4. **D**：慢帧时 `targetFps` 降到 30 且实际帧间隔变稳（或在 UI/诊断里可读）；
5. **回归**：`npx vitest run src/components/video/playback/__tests__/` 全绿（本节点已实测 `VideoSourcePool.test.ts` **45 例全通过**，可作为基线）；`multiTrackCompositorS2Boundaries`、`useCompositionPlayback.probe` 全绿；手动确认「暂停后播放头停在精确位置」「播放中拖动标尺仍可 scrub」「重开工程恢复到上次位置」（第 1 轮修复的边界不得回退）。

---

## 附：关键证据索引（`file:line`）

**每帧规划成本（§3.2）**
- `src/components/video/playback/MultiTrackPlaybackEngine.ts:428-442` — `_renderAt` 单帧流水线（分组→规划→装配→绘制→音频）
- `src/components/video/playback/MultiTrackPlaybackEngine.ts:445-463` — `_buildVideoEntries` 每帧 `new Map` + 再次 `activeClipAt`（`:450,453`）
- `src/components/video/playback/MultiTrackPlaybackEngine.ts:616-627` — `_findLeadVideoElement` 又一次 `activeClipAt` + `resolveSource`
- `src/components/video/hooks/useCompositionPlayback.ts:399-415` — facade 每帧重建三组输入（含 `buildImageOverlayInputs` 全量遍历）
- `src/components/video/hooks/useCompositionPlayback.ts:79-103` — `buildVideoTrackGroups` 每帧建 Map/数组并排序（`:101`）
- `src/components/video/hooks/useCompositionPlayback.ts:121-159` — `buildAudioSyncGroups` 每帧为每片段建对象（`:144-154`）
- `src/components/video/hooks/useCompositionPlayback.ts:169-197` — `buildImageOverlayInputs` 每帧遍历全部轨道与条目（`:176-178`）
- `src/components/video/hooks/useCompositionPlayback.ts:452-457` — `resolveSource` 每帧每轨调用一次 URL 解析
- `src/components/video/lib/resolveSequencePlaybackUrl.ts:95-98` — **`materials.find(...)` 线性查找（素材数直接进入每帧成本）**
- `src/components/video/lib/resolveSequencePlaybackUrl.ts:100-158` — 候选链构造 + 多次 URL 归一化
- `src/components/video/playback/VideoSourcePool.ts:175-186` — `normalizeSrc`（每 group 每帧 ≥2 次）
- `src/components/video/playback/VideoSourcePool.ts:200-245` — `computeSourcePlan`；`:209` active 扫描、`:237` prewarm 扫描
- `src/components/video/playback/TrackScheduler.ts:49-77` — `activeClipAt` 线性扫描
- `src/components/video/playback/TrackScheduler.ts:86-106` — `prewarmNextAt` 内部再调 `activeClipAt`（`:90`）
- `src/components/video/playback/internal/assembleLayers.ts:184-212` — 字幕每帧全量筛选
- `src/components/video/playback/internal/assembleLayers.ts:220-246` — 图层每帧拼装 + `sort`（`:244`）
- `src/components/video/playback/VideoSourcePool.ts:406-414` — 每帧无条件写 `muted` / `volume`
- `src/components/video/playback/audio/PreviewGainRouter.ts:96,175,182-188` — 每帧 `volume` 写入 → `_syncRoute`（**注**：原报告此处路径误写为 `src/components/video/audio/…`，该路径不存在；且「相同值写入触发 `volumechange`」已被 §3.7(b) 实测证伪）

**A/B 预取是死优化（§3.3，主诉「切换视频卡」的直接成因）**
- `src/components/video/playback/VideoSourcePool.ts:375-426` — `_apply` 全程只写 `els.active`（`:378`）；预取只写 B（`:422-424`）
- `src/components/video/playback/VideoSourcePool.ts:388-392` — 切源在 **active** 上重赋 `src`（readyState 归 0）
- `src/components/video/playback/VideoSourcePool.ts:453-467` — `_ensureSeeked`；`:458-461` 刚换源立即赋 `currentTime`；`:463` `readyState<2` 后不再处理
- `src/components/video/playback/VideoSourcePool.ts:477-483` — `_warm` 只赋 `src` + `pause()`，**从不 seek 到 `clipStart`**
- `src/components/video/playback/VideoSourcePool.ts:380-386` — 轨道空闲时提前 return，**gap 期间不预取**
- `src/components/video/components/VideoPlayerPanel/PreviewCanvas.tsx:142-155` — `createHiddenVideo`（`preload='auto'`、`muted=true`）
- `src/components/video/components/VideoPlayerPanel/PreviewCanvas.tsx:170-184` — 每轨创建 **2 路** `<video>`（active + prewarm），池为 `Map<trackId, pair>`
- `src/components/video/playback/index.ts:40` — `AbBufferController` 仅 barrel 导出；引擎与 hook **零引用**（唯一实现 A/B 互换的类已不在预览主链路）
- `src/components/video/playback/CanvasCompositor.ts:234`、`:374` — `readyState < 2` 即跳过该层绘制（切源期间该轨无画面）

**自适应降帧未接通（§3.4）**
- `src/components/video/playback/internal/constants.ts:10-20` — 自适应阈值常量
- `src/components/video/playback/CanvasCompositor.ts:96`、`:776-796` — `targetFps` 计算但全仓无消费者（仅本文件出现）

**取证工具（§2.2）**
- `src/components/video/playback/internal/previewDebug.ts:19` — `localStorage` 键 `ecliptrix-preview-debug`
- `src/components/video/playback/internal/previewDebug.ts:22` — 1 秒节流
- `src/components/video/playback/internal/previewDebug.ts:58-73` — 开关读取（build flag 或 localStorage）
- `src/components/video/playback/internal/previewDebug.ts:83-94` — `OK / H1 / H6` 判读规则（`readyState<2` 的可判读信号）

**上一轮已生效的修复（不得回退）**
- `src/components/video/playback/internal/constants.ts:34` — `REACT_PLAYHEAD_THROTTLE_MS = 100`
- `src/components/video/playback/internal/constants.ts:45` — `PLAYBACK_SCRUB_ECHO_TOLERANCE_SEC = 0.35`
- `src/components/video/hooks/useCompositionPlayback.ts:369-379` — `pushReactTime` 节流
- `src/components/video/hooks/useCompositionPlayback.ts:578-589` — scrub 回声判定
- `src/components/video/playback/PlaybackClock.ts:150-165` — 真 rAF 主时钟（单帧成本的上限所在）

**本节点实测基线**
- `npx vitest run src/components/video/playback/__tests__/VideoSourcePool.test.ts` → **1 file / 45 tests 全通过**（9.42s）。修复 A 改动 `_apply` 后必须以这份基线回归。
- 评审节点（Subtask #1）复跑并扩充为 3 个套件，同样全绿：`VideoSourcePool.test.ts`（45）+ `multiTrackCompositorS2Boundaries.test.ts`（16）+ `playback/audio/__tests__/PreviewGainRouter.test.ts`（6）= **3 files / 67 tests 通过**（3.95s）。这份 67 例基线是修复 A 的最小回归闸门。

---

## 评审结论

### 一、对原诊断的裁决

**原报告的根因定性「成立」，但权重分配「错误」。** 逐条裁决：

| 原报告根因 | 评审裁决 | 依据 |
|---|---|---|
| **§3.3 A/B 预取是死优化，切源永远冷加载** | ✅ **成立，且是本 bug 的唯一主因** | `_apply` 全程只写 `els.active`（`VideoSourcePool.ts:378`）、`_warm` 不 seek（`:477-483`）、全仓无 prewarm→active 提升路径，三条均已逐行核实；冷加载在本仓库自带的预算里是 1000ms/500ms 量级（`internal/constants.ts:55,58`） |
| **§3.2 每帧 O(轨道×素材) 规划吃掉帧预算** | ❌ **不成立（量级差约 2 个数量级）** | 实测 3 轨 × 600 片段 × 200 素材 = **0.086 ms/帧**，占 16ms 的 0.53%（§3.7(a)）。这是真实的代码异味与长期风险，但**解释不了**用户可感知的顿挫 |
| **§3.2(e) 每帧写 muted/volume 引发 volumechange 风暴** | ❌ **证伪** | 相同值赋值不触发事件（实测 7 次写入仅 2 次翻转各触发一次），且 `_syncRoute` 已有 `appliedGain` 去重（§3.7(b)） |
| §3.4 自适应降帧 targetFps 是死代码 | ✅ 成立（放大器，非主因） | 全仓检索确认 `targetFps` 只出现在 `CanvasCompositor.ts` 与其测试内 |

**因此原报告的「推荐 A+B+C+D」中，B 被高估、C 的一半论据被证伪。** 若按原文实施，后续节点会把主要精力投在一处 0.086 ms 的改造上，而真正的（也是唯一能解释「冻结数百毫秒」的）冷加载可能只改一半——**因为 gap 预取存在两处断点，只改 `_apply` 会得到"改了没效果"的假阴性**（§3.8(c)）。

### 二、最终推荐修复（唯一方案）

> **推荐修复：把「A/B 预取接通为真预取」作为唯一主线改动（即原方案 A 的完整形态），并只附带做 D 作为兜底。B 与 C 降级为「可选、非本 bug」的独立技术债，不纳入本次修复。**

具体改动集合（4 个文件，全部集中在预览播放引擎，不触及导出、时间轴编辑、字幕烧录）：

1. **`src/components/video/playback/VideoSourcePool.ts` —— 让预取真的能换源（核心）**
   - `_apply`（`:375-426`）：当 `plan.desiredUrl` 已等于 `prewarm` 元素持有的 URL 且 `prewarm.readyState ≥ 2` 时，走**角色交换**而不是在 `active` 上重赋 `src`；交换后仍需 `_ensureSeeked`（此时是稳态 seek，不触发冷加载）。
   - `_warm`（`:477-483`）：追加 seek 到 **`mapTimelineTimeToSourceTime(next.clip, next.clip.startTime)`**（与 `activeClipAt:72` 同一函数），**不能**直接赋 `next.clipStart`（§3.8(d)）。
   - `computeSourcePlan`（`:210-212`）+ `idlePlan`（`:247-262`）：让无 active 片段时**仍然计算 `prewarmUrl`**（`prewarmNextAt` 已实现 gap 语义，`TrackScheduler.ts:98-104`，且已有测试 `TrackScheduler.test.ts:100`）；`_apply` 的空闲早退（`:380-386`）相应改为「静音暂停 active，但仍执行预取分支」。
2. **`src/components/video/components/VideoPlayerPanel/PreviewCanvas.tsx` —— 提供交换写回通路**
   - 池是 `Map<trackId, {active, prewarm}>`（`:176-180`），新增 `swapTrackElements(trackId)` 让交换后的角色在池里也持久化；参照既有 `recycleElement`（`:233-249`）的写法与 `handle`（`:268-288`）的注册方式。
3. **`src/components/video/playback/MultiTrackPlaybackEngine.ts` —— 接线**
   - 在 `_buildPools`（`:210-234`）把 `swapTrackElements` 注入池；注意 `_bindReadinessRepaint` 需对新升任的 active 元素绑定（参照 `:232` 对 recycled 元素的处理）。
4. **`src/components/video/playback/CanvasCompositor.ts` + `MultiTrackPlaybackEngine.ts` —— D 兜底**
   - 给 `targetFps`（`:776-800`）加消费者：在 `_onTick`（`:390-422`）按 `targetFps` 跳帧。这是低风险体验兜底，不改变正确性。

**验收判据（可证伪，全部可执行）**：

| # | 判据 | 通过标准 |
|---|---|---|
| 1 | 跨边界 `readyState` | 连续 ≥6 个相邻片段、2 轨同时有画面，播放跨过 5 次边界：诊断行（`localStorage['ecliptrix-preview-debug']='true'`）在边界处**不再**掉到 `readyState<2` / `verdict≠OK`，`dropped` 不递增 |
| 2 | 交换后不退化 | 交换后的 `_snapshotState.currentSrc`（`:366`）与新 active 的实际 `src` 一致 → `needsSrcSwap` 不因交换而持续为 `true`（否则 RC-B 黑屏复发，由 `multiTrackCompositorS2Boundaries` 的 "REGRESSION GUARD" 用例兜住） |
| 3 | gap 预取生效 | 片段之间留 0.5s 空隙，进入下一个片段时同样不掉 `readyState`（覆盖 §3.8(c) 的 3 处改动） |
| 4 | 回归基线 | `npx vitest run src/components/video/playback/` 全绿，至少不少于本次评审实测的 **67 例**（VideoSourcePool 45 + S2Boundaries 16 + PreviewGainRouter 6） |
| 5 | 上轮修复不回退 | 暂停后播放头停精确位置、播放中拖标尺可 scrub、重开工程恢复上次位置（`REACT_PLAYHEAD_THROTTLE_MS=100` / `PLAYBACK_SCRUB_ECHO_TOLERANCE_SEC=0.35` 语义不变） |
| 6 | 判决性对照 | §3.8(a) 的 X/Y 实验：X（1 文件切 20 段）应平滑、Y（20 个不同文件）改前卡改后平滑 |

### 三、为什么是这一件事，而不是「A+B+C+D」

1. **只有 A 能解释症状的量级**。用户主诉是「切换视频时画面冻结数百毫秒」。冷加载（重新 demux + 首次 seek）在仓库自带常量里就是 `BIND_LOADEDMETA_TIMEOUT_MS=1000` / `BIND_SEEK_TIMEOUT_MS=500`（`internal/constants.ts:55,58`）；而 B 所针对的规划成本实测 0.086 ms（§3.7(a)）。**两者差三个数量级，B 在数学上不可能是可感知顿挫的来源。**

2. **A 是唯一「最小且充分」的改动。** 它不改变任何播放语义（稳态播放在两种实现下逐字节等价，`needsSrcSwap` 的比较键仍是赋值键），只是把一条**已经付了代价却从未兑现**的优化接通——`PreviewCanvas` 一直在为每轨多创建一路 `preload='auto'` 的 `<video>`（`:176-179`），这正是「已付费未收货」。接通 A 同时把这条浪费转成收益。

3. **B 是真实的技术债，但它是独立的，不该被塞进这个 bug。** `materials.find` 线性查找（`resolveSequencePlaybackUrl.ts:97`）与每帧重建分组（`useCompositionPlayback.ts:399-415`）确实该修，收益是**每帧 0.086 ms → 0.02 ms**（长工程、低端机上的边际改善）。但把它并入本 bug 会：扩大回归面（缓存失效一旦漏掉某条写入路径，就会出现"改了时间轴预览不更新"，这是比卡顿更难查的 bug）；并制造"修了 B 但卡顿没消失"的归因混乱。**建议单开一个「预览引擎每帧规划优化」的技术债任务。**

4. **C 的原始论据（事件风暴）已被证伪，只剩 `preload` 策略一小部分。** 而 `preload='none'` 恰恰**与 A 冲突**——A 要求预取元素真的预加载好。因此 C 只保留「空闲轨道的元素不要常驻 `preload=auto`」这一条，且应作为 A 落地后的微调（A 生效后，未被使用的 `prewarm` 元素反而更该保持 `auto`，否则预取失效）。**在本轮不动 C，是对的。**

5. **D 是廉价保险。** 它不改正确性，只让慢机退化为「稳定 30fps」而不是「抖动 60fps」，并把已经写好却无人读取的 `targetFps` 变成可观测指标（有利于下次回归取证）。成本极低，随 A 一并交付。

### 四、给实施节点的三条硬约束

1. **不要按原报告 `src/components/video/audio/PreviewGainRouter.ts` 这个路径去改**——该路径不存在，真实路径是 `src/components/video/playback/audio/PreviewGainRouter.ts`（§3.6）。
2. **修 gap 预取必须同时动 3 处**：`computeSourcePlan:210-212`、`idlePlan:256`、`_apply:380-386`。只改最后一处**无效**（§3.8(c)）。
3. **先跑 §3.8(a) 的 X/Y 对照再动手**。它是本报告唯一能一次性分开两条根因的实验，成本约 5 分钟，却能把"改完仍卡"的风险提前暴露。若 X 也卡，说明还有第三个未识别的主因（此时应优先核查 §3.8(b) 的并发解码元素数量上限，而不是加大 A 的改造范围）。

### 五、残余风险与未决问题

- **A/A' 交换的 `_snapshotState` 一致性是本方案唯一的真实风险点**：交换后若 `currentSrc` 快照与元素实际 `src` 不一致，会退化为每帧 `needsSrcSwap` → 每帧冷加载 → RC-B 黑屏复发。必须由 `multiTrackCompositorS2Boundaries` 的 RC-B "比对键==赋值" 用例守住。
- **§3.8(b) 的并发解码通道上限未做实测**：这需要真实 Electron + 真实媒体文件，本次评审无法在 Node 环境下验证。若 A 落地后「多轨同时有画面」仍卡，应优先测这条（减少常驻 `preload=auto` 元素数），而不是继续优化 CPU 规划。
- **`gainRouter` 路径的 `recycleElement` 与新增 `swapTrackElements` 的交互未回归**：ME-06 的「已路由元素不能跨源复用」约束（`PreviewGainRouter.needsRecycleFor`，`:118-120`）在交换角色时会带上一个已路由的元素，实施时必须确认 `needsRecycleFor` 仍被检查。

## 实施过程发现的方案缺陷

> 本节由实施节点（Subtask #2）在真正改动代码后追加。推荐修复的**主线判断（A 为唯一主因、B/C 不纳入）经实施验证成立**，但落地时发现 §六「实施落点」有 5 处描述不准确或不足以支撑可用实现，逐条记录如下；已全部按修正后的方案实现，并补充了对应回归用例。

### 缺陷 1（阻断级）：`computePrewarmUrl` 的 URL 去重会让「同一素材切成相邻片段」永远不预热

§六 A 只说「`_warm` 额外 seek 到 `next.clipStart`」，但**没有说 `_warm` 在当前实现里几乎不会被调用第二次**：

`computePrewarmUrl`（原 `VideoSourcePool.ts:268-284`）在 `prewarmSrc === url` 时直接返回 `null`，于是 `_apply` 的预取分支被跳过，`_warm` 里那句新增的 seek **根本走不到**。对「1 个文件切成 20 个相邻片段」这种形态（正是 §3.8(a) 的 X 实验），B 元素第一次就被赋成该 URL 并 park 到第一个 in-point；此后 19 次边界都没有任何再 park，提升过去会停在错误的帧上，"预热"变成负收益。

**修正**：把去重判据从「URL 相同就行」升级为「URL 相同**且**已 park 在目标源时间附近（容差 `VIDEO_SEEK_TOLERANCE_SEC`）」。为此 `TrackElementState` 新增可选字段 `prewarmTime`（`_snapshotState` 从 `els.prewarm.currentTime` 填充），`TrackSourcePlan` 新增 `prewarmSourceTime: number | null`；`computePrewarmUrl` 更名为 `computePrewarm`，返回 `{ url, sourceTime }`。缺 `prewarmTime`（未升级的调用方/测试夹具）时退回原有的纯 URL 去重，保持向后兼容。

### 缺陷 2（阻断级）：X 形态下预热是纯浪费，且直接加剧 §3.8(b) 的并发解码上限

按原文实现后，X 形态（同素材相邻片段）会出现：`needsSrcSwap` 恒为 `false`（URL 未变），但 `prewarmUrl` 仍指向**同一个 URL**，于是 `_warm` 把第二路 `<video>` 也加载同一个文件并 park —— **零收益，多占一个解码通道**，恰好撞上 §3.8(b) 指出的资源上限。

**修正**：`computePrewarm` 增加 `activeUrl` 入参，当 `normalizeSrc(activeUrl) === normalizeSrc(nextUrl)` 时直接返回 `null`（提升毫无意义，因为根本没有换源）。这与缺陷 1 的修正**互为补充而非冲突**：缺陷 1 处理的是「B 已装着该 URL 但需要重新 park」，缺陷 2 处理的是「B 不该被预热到当前正在播的那个 URL」。

### 缺陷 3（设计缺口）：`swapTrackElements` 的返回值语义与「谁持有池」没有定义

§六 A 只说「`resolveTrackElements` 的池是 `Map<trackId, {active, prewarm}>`，需要一条交换写回的通路」，但没说清：
- 交换**必须**由宿主持久化（否则下一帧 `_snapshotState` 读到旧元素，两帧一换 → 角色振荡，`needsSrcSwap` 永远为 true → 退化成每帧冷加载，比修复前更糟）；
- 宿主可能**拒绝**交换（池里还没有 prewarm 元素）。

**修正**：`swapTrackElements(trackId): boolean` 定为**返回是否真的交换了**。`VideoSourcePool._promotePrewarm` 只在「宿主可换 ∧ B 的 src 规范化后等于目标 URL ∧ `B.readyState >= 2` ∧ 宿主返回 true」时才算提升成功；任一条不满足就落回原有的冷换源。**全部条件缺失时行为与修复前逐字节相同**，这也是既有 45 例 `VideoSourcePool.test.ts` 能零改动通过的原因。

### 缺陷 4（遗漏）：提升后必须重新绑 readiness 补画，原文未提

§六 第 3 条只提到「注意 `_bindReadinessRepaint` 需对新升任的 active 元素绑定」，但实际交换后**两个角色都是新对象**，且提升恰好发生在跨片段那一帧 —— 若新 active 此时仍在缓冲，暂停态下没有任何 rAF 会来补画，画面会黑到用户再动一次播放头。

**修正**：在引擎注入的 `swapTrackElements` 包装里，交换成功后对**新旧两个元素**都调用 `_bindReadinessRepaint`（幂等，`__ecliptrixReadinessBound` 去重）。另外 `_ensureSeeked` 对「刚提升」的元素**不**走 `srcJustSwapped` 捷径（新 active 已被 park 到位，走捷径会把它再拽进一次无谓 seek）。

### 缺陷 5（口径错误）：`_warm` 的 park 时间点不能写 `next.clipStart`，但也不止 §3.8(d) 说的那一种错法

§3.8(d) 说「正确表达式应是 `mapTimelineTimeToSourceTime(next.clip, next.clip.startTime)`」。实施确认这**正确**，但还漏了两点：
1. `_warm` 的 park 必须在 `_pauseQuietly` **之后**、且要遵守 `el.seeking` 守卫 —— 否则每次跨帧都重置 `currentTime` 会把这个 B 元素也拖进「seek 永远不结束」的死循环（与 `timeline-preview-midclip-play-black-screen 方案 B` 同源的陷阱）；
2. 缺陷 2 的「同 URL 也要 park」分支需要**独立**处理（`src` 不重赋，只写 `currentTime`）。

### 缺陷 6（顺序陷阱）：预取必须放在提升之后

原文把「换源」和「预取」写成两个平行动作。实际交换后 `els.prewarm` 指向的是「刚退位的旧 active」，顺序一旦反过来，会把**刚预热好的 B**覆盖成下一个片段之前的旧内容，白丢一次预热。

**修正**：`_apply` 内先做提升/换源，末尾再以**重新解析后的** `TrackElements` 执行 `_warmFromPlan`。

### 缺陷 7（§六 D 的成本反噬）：`targetFps` 的消费者不能每帧 `getStats()`

`CanvasCompositor.getStats()` 返回 `{...this._stats}`，每帧调用即每帧分配一个对象 —— 在一个正在被优化、每秒跑 60 次的循环里引入新分配，方向是反的。

**修正**：引擎按 `ADAPTIVE_FPS_SAMPLE_INTERVAL_MS = 500` 缓存 `targetFps` 采样（合成器本身也是用 60 帧窗口才决定 30/60，2Hz 采样足够）。同时加三条保守约束：`targetFps >= 60` 时零成本直通；`now()` 不推进（测试桩）时**永不跳帧**；降级后的第一帧必定渲染 —— 否则兜底本身会表现成卡死。

### 对验收判据的补充

§六 的 6 条判据全部保留，并落到可执行测试（`src/components/video/playback/__tests__/VideoSourcePool.test.ts`，新增 18 例，套件 45 → 63 全绿）：

| 判据 | 落地用例 |
|---|---|
| 1 跨边界不掉 `readyState` | 「B 已预热到目标源且可绘制 → 角色交换，旧 active 不再被重赋 src」 |
| 2 交换后不退化（RC-B） | 「提升后不再出现『每帧 needsSrcSwap』」+ 既有 `multiTrackCompositorS2Boundaries` REGRESSION GUARD |
| 3 gap 预取生效 | 「gap 期间（轨道空闲）照样预热下一片段」+ 规划层 3 例覆盖 §3.8(c) 的 3 处断点 |
| 4 回归基线不低于 67 例 | `playback/` 全目录 **44 文件 / 527 例**全绿；加 `hooks` + `VideoPlayerPanel` 共 **123 文件 / 1198 例**全绿 |
| 5 上轮修复不回退 | 既有 `VideoSourcePool.test.ts` 45 例（含 §5.2 状态机、方案 B seek 守卫）零改动通过 |
| 6 X/Y 判决性对照 | 新增 X/Y 两组用例：「20 段同素材 → 该 URL 只加载 1 次」「20 个不同素材 → 每个 URL 只加载 1 次且无重复写入」 |

§五 列出的第三条残余风险（`needsRecycleFor` × `swapTrackElements` 的交互）已单独钉住：新增用例验证「交换后退居 prewarm 的**已路由**元素在接收跨源 URL 前仍会被回收」，即 ME-06 的不可复用约束在提升路径上依然生效。

