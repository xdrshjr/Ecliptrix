# 诊断报告：播放到结尾 UI 仍显示「播放中」+ 暂停时画面回卷到起播点

> **Bug slug**：`playback-end-state-and-pause-rewind`
> **节点**：Subtask #0（问题定位与根因分析）。**本节点只产出诊断与复现件，不写修复代码、不 commit。**
> **日期**：2026-12-15
> **报告语言**：中文（与任务描述一致）
> **前序产出**：无（本缺陷首次定位）
> **结论一句话**：两个症状同出在「引擎 → React」的状态回传缺失与「时钟 stop 不冻结时间」两条独立链路上——(1) `MultiTrackPlaybackEngine._onTick` 到达 `total` 时 `_setPhase('ended')` 并通知 `subscribe` 监听者，但**全仓生产代码没有任何订阅方**（`useCompositionPlayback` 不订阅 phase，也不返回 ended 回调），`isCompositionPlaying` 永远是 `true`，播放键 click 走「暂停」分支而不是重播；(2) `PlaybackClock.stop()`（`PlaybackClock.ts:73-79`）只把 `_running` 置 `false`，**不把当前播放位置写回 `_baseCompositionTime`**，随后 `getCompositionTime()` 在 `!_running` 时返回的仍是 `play()` 时 `start(comp, …)` 写入的起播点（0），而 `MultiTrackPlaybackEngine.pause()`（`MultiTrackPlaybackEngine.ts:325-331`）在 `clock.stop()` 之后立刻用 `this.clock.getCompositionTime()` 重绘 → 画面与解码元素回卷到起播点（实测 before=5 → after=0）。

---

## 一、问题描述（Problem description）

两个 `MultiTrackPlaybackEngine` / `PlaybackClock` 相关缺陷：

1. **播放到时间线结尾时 React 播放状态永远停在「播放中」**，下一次点击播放键变成暂停而不是重播。
   - 步骤：时间线有内容，点击播放直至播放到 `totalDuration` 结尾。
   - 实际：引擎已 `ended`，但 UI 播放键仍是「暂停」图标，点击先发出一次 `setIsCompositionPlaying(false)`（暂停），用户必须再点一次才开始重播。
   - 期望：播放到结尾时 React 播放状态回到「暂停」，下一次点击播放键直接触发重播。

2. **预览引擎 `pause()` 用陈旧的时钟基准重绘，暂停时画面与解码元素回卷到起播点**（实测 before=5 → after=0）。
   - 步骤：时间线有视频片段，从 0 秒开始播放约 5 秒后点击暂停。
   - 实际：暂停瞬间画面与 `<video>` 解码元素的 `currentTime` 都回到 0（起播点）。
   - 期望：暂停时画面与解码元素停留在暂停时刻的位置，不回卷。

---

## 二、复现步骤（Reproduction steps）

### 2.1 应用内复现（人工，约 1 分钟）

1. 仓库根目录 `npm run dev`（或 `desktop/` 下 `npm run dev` 起 Electron 全套），浏览器打开 `http://localhost:3000`。
2. 进入「视频编辑」任务 → 素材面板上传一段 ≥ 10 秒的本机视频 → 拖到下方剪辑轨道（时间线有视频片段）。
3. **Bug 1**：点击预览区播放键 ▶，等到播放头走到时间线最右端（`totalDuration` 结尾）。观察播放键图标——**按下瞬间/到达结尾后仍是暂停图标（‖）**，没有回到播放图标（▶）；再点一下只是「暂停」（画面不动，或（受 Bug 2 影响）跳回起点），**不会从头重播**。按空格键同理：`VideoEditingInterface.tsx:503` 的 `ref.isPlaying()` 返回 `true`，空格走 `pauseFromTimeline()` 而不是 `seekAndPlayFromTimeline(timelineCurrentTimeRef.current)`（`VideoEditingInterface.tsx:514-517`）。
4. **Bug 2**：把播放头放回 0，点播放键 ▶，播约 5 秒（时间码显示 ~00:05），点暂停键 ‖（或按空格）。观察预览画面与时间码：**画面回卷到 0 秒那一帧**，`React` 侧推送的时间码却仍停在 5 秒附近（画面前后不一致）；若此时在 DevTools 里读预览 `<video>` 的 `currentTime`，已从 ≈5 变成 `0`。
5. **Bug 2 连带复现（封面抓帧）**：在暂停于第 5 秒时点「设置封面」→ 进入封面工作室，截到的帧是起播点（0 秒）那一帧而非第 5 秒那一帧（`useCompositionPlayback.ts:703-711` 的 `captureCoverFrame` 内部先 `engine.pause()` 再 `captureFrame()`）。

### 2.2 无后端最小复现（不需要凭据、不需要构建，任何人可跑）

诊断件已放在本目录，用项目自带 vitest 跑：

```bat
npx vitest run --config docs/diagnoses/playback-end-state-and-pause-rewind/repro.config.ts
```

- `repro.test.ts` 用**真实** `PlaybackClock`（只把 rAF/now 换成手动控制）+ **真实** `MultiTrackPlaybackEngine`（mock 2D canvas、假 `<video>` `readyState=4`），不修改生产代码。
- 实测输出（原文见同目录 `repro-output.txt`）：

```
[REPRO 2a] after stop getCompositionTime = 0
[REPRO 2b] pause before = { comp: 5, el: 5 } after = { comp: 0, el: 0 }
[REPRO 2c] paused seek(4) then pause() -> comp = 0 el = 0
[REPRO 1a] phases = [ 'playing', 'ended' ] phase = ended
[REPRO 1b] setIsCompositionPlaying called with = [ [ false ] ]
[REPRO 1d] after ended -> pause(): phase = ended comp = 0
[REPRO 1c] replay phase = playing comp = 0
 Test Files  1 passed (1)
      Tests  7 passed (7)
```

| 用例 | 断言的行为 | 对应的缺陷 |
|---|---|---|
| 2a | `clock.start(0,0)` → 走 5000ms → `stop()` → `getCompositionTime()` 返回 **0**（应为 5） | Bug 2 时钟层 |
| 2b | 从 0 播放 5 秒 `pause()`：`before {comp:5, el:5}` → `after {comp:0, el:0}` | Bug 2 引擎层 |
| 2c | 暂停态 `seek(4)` 后再 `pause()`：同样回卷到 **0**（`captureCoverFrame` 走这条） | Bug 2 连带 |
| 1a | 到达 `total` 时 `phases = ['playing','ended']`，`getPhase()==='ended'` | Bug 1 引擎侧正常 |
| 1b | 引擎已 `ended` 但 `isCompositionPlaying=true` 时点击播放键 → `setIsCompositionPlaying(false)` | Bug 1 编排层 |
| 1d | `ended` 之后 React 状态回落触发 `pause()`：画面从 3 秒回卷到 **0** | Bug 1 + Bug 2 联动 |
| 1c | 对照：状态若已回落，下一次 `engine.play()` 内部会归零并重播（`phase=playing, comp=0`） | 证明修复 Bug 1 后重播语义已具备 |

> 断言全部写成「记录当前（有缺陷的）行为」的形式：修复落地后 2a/2b/2c/1b/1d 应反转（`getCompositionTime()===5`、暂停后 `comp/el` 仍 ≈5、`setIsCompositionPlaying(true)` 或先归零再播放、`ended→pause` 保持 `comp===3`），1a/1c 应保持。

### 2.3 既有测试基线（证明修复前全绿、且未覆盖这两条路径）

```bat
npx vitest run src/components/video/playback/__tests__/PlaybackClock.test.ts src/components/video/playback/__tests__/MultiTrackPlaybackEngine.test.ts
```

实测：**2 files / 41 tests 全通过**。盲区说明：

- `PlaybackClock.test.ts:173-180` 的 `getCompositionTime returns base when stopped` 只断言 `c.start(10, 5000); c.stop(); expect(getCompositionTime()).toBe(10)`——此时 `now` 恰好停在基准时刻、经过时间 = 0，「base」与「当前时间」数值上相等，**测不出 stop 丢位置**。且该用例断言的是**缺陷行为本身**，修复时需注意（见 §六 兼容性说明）。
- `MultiTrackPlaybackEngine.test.ts:245-255` 只断言引擎 `getPhase()==='ended'` 与 `clock.isRunning()===false`，**没有断言 pause() 后的 `getCompositionTime()` / 元素 `currentTime`**，也没有断言 React 状态。
- 全仓 `engine.subscribe(` 唯一的调用方是测试 `multiTrackCompositorS2Boundaries.test.ts:424`（断言 play→pause 的 phase 序列），**没有任何生产代码订阅**（见 §3.1 证据 E1）。

---

## 三、根因分析（Root cause analysis，含证据）

### 3.0 调用链总览

合成预览的播放态是**两层**：引擎层 `MultiTrackPlaybackEngine`（由 `PlaybackClock` 的 rAF tick 驱动，唯一渲染路径）+ 编排层 `useCompositionPlayback`（prop-driven：父级 `isPlaying` → `engine.play()/pause()`；`phase` 状态机**只存在于引擎内部**）。React 侧的 `isCompositionPlaying` 由 `VideoPlayerPanel.tsx:153` 的 `useState(false)` 持有，只由用户点击（`useCompositionTransport.handlePlayPauseClick`）或命令式入口（`seekAndPlayFromTimeline` / `pauseFromTimeline`）写入，**没有任何从引擎反向同步的通道**。

```
用户点击播放键
  → useCompositionTransport.handlePlayPauseClick (useCompositionTransport.ts:191-203)
      next = !isCompositionPlaying → setIsCompositionPlaying(next) → onCompositionPlayPause()
  → VideoPlayerPanel 重渲染，传 isPlaying={isCompositionPlaying} 给 useCompositionPlayback (VideoPlayerPanel.tsx:202)
  → useCompositionPlayback 的 prop-driven effect (useCompositionPlayback.ts:526-557)
      isPlaying=true  → engine.play()
      isPlaying=false → engine.pause()
  → engine._onTick 到达 total → _setPhase('ended') → _listeners.forEach(...)  ← 没有订阅者
```

---

### 3.1 Bug 1：`ended` 状态只存在于引擎内部，没有生产者向 React 回传

**证据 E1 —— 引擎确实提供了 phase 订阅，但全仓生产代码零调用方。**

`src/components/video/playback/MultiTrackPlaybackEngine.ts:304-309`：
```ts
subscribe(listener: (phase: MultiTrackPhase) => void): () => void {
  this._listeners.add(listener);
  return () => {
    this._listeners.delete(listener);
  };
}
```
`_setPhase` 在每次转折时通知（同文件 `:557-561`）：
```ts
private _setPhase(next: MultiTrackPhase): void {
  if (this._phase === next) return;
  this._phase = next;
  this._listeners.forEach((l) => l(next));
}
```
全仓检索 `\.subscribe\(` 的命中里，引擎 subscribe 的**唯一**调用方是 `src/components/video/playback/__tests__/multiTrackCompositorS2Boundaries.test.ts:424`（测试）。`useCompositionPlayback.ts` 只在 `:519-522` 暴露了拉取式的 `getPhase`（`() => engineRef.current?.getPhase() ?? 'idle'`，**不是状态，不会触发重渲染**），没有任何 push 订阅。

**证据 E2 —— `_onTick` 到达 `total` 后进入 `ended`（同文件 `:424-431`）：**
```ts
const total = this._deps.timeline.getTotalDuration();
if (total > 0 && comp >= total) {
  this.clock.stop();
  this._renderAt(total, false);
  this.playhead.forceSet(total);
  this._setPhase('ended');
  return;
}
```
引擎侧行为完全正确：`play()`（`:311-323`）也专门实现了 ended 后重播的语义：
```ts
let comp = this._deps.timeline.getCurrentTime();
const total = this._deps.timeline.getTotalDuration();
if (total > 0 && comp >= total - TICK_END_EPSILON) {
  comp = 0;
  this.playhead.forceSet(0);          // async 的 timeline.setCurrentTime 把游标归零
}
this.clock.start(comp, this._now(), 1);
```
——问题不在引擎，**在引擎与 React 之间的断层**。

**证据 E3 —— `useCompositionPlayback` 的返回值（`useCompositionPlayback.ts:712`）没有 ended 回调，也不订阅 phase：**
```ts
return { hostRef, play, pause, seek, getPhase, isReady, camera3DDegraded, captureCoverFrame };
```
Options（`:229-264`）只有 `onTimeUpdate`，没有 `onEnded`。attach 生命周期 effect（`:437-496`）只做了 `engine.attach(deps)` 与 dispose，**没有任何 `engine.subscribe(...)`**。

**证据 E4 —— 播放键的显示与点击决策都直接读 React state `isCompositionPlaying`，它永远是 `true`：**

`src/components/video/components/VideoPlayerPanel/VideoPlayerPanel.tsx:153`：
```ts
const [isCompositionPlaying, setIsCompositionPlaying] = useState(false);
```
同文件 `:202` 把 `isPlaying: isCompositionPlaying` 传给 `useCompositionPlayback`；`:610` 的播放键 `onClick={handlePlayPauseClick}`；`:618-621` 的 title/aria-label/图标都来自 `getCurrentlyPlaying()`。

`src/components/video/components/VideoPlayerPanel/useCompositionTransport.ts:262-265`：
```ts
const getCurrentlyPlaying = useCallback(
  () => (playbackMode === 'composition' ? isCompositionPlaying : isPlaying),
  [playbackMode, isCompositionPlaying, isPlaying],
);
```
`:191-203` 的点击处理是纯布尔取反：
```ts
const handlePlayPauseClick = useCallback(async () => {
  const wantsToPlay = !(playbackMode === 'composition' ? isCompositionPlaying : isPlaying);
  if (wantsToPlay && !gatePlay()) return;
  if (playbackMode === 'composition') {
    const next = !isCompositionPlaying;          // 引擎已 ended，但这里 isCompositionPlaying 仍是 true → next=false
    isCompositionPlayingRef.current = next;
    setIsCompositionPlaying(next);
    if (onCompositionPlayPause) onCompositionPlayPause();
  } else {
    handlePlayPause();
  }
}, [...]);
```
所以播放到结尾后第一次点击发出的必然是「暂停」（repro 1b 实测 `setIsCompositionPlaying(false)`），而**不是**重播；重播要等状态先变 `false`、用户再点第二次（第二次 `next=true` → prop-driven effect → `engine.play()` → 引擎自己归零重播，repro 1c）。

**证据 E5 —— 副作用面：时间轴 store 的播放态镜像（标尺「播放中」徽标、跟随播放头）同样被卡在 `true`。**
`VideoPlayerPanel.tsx:156` `usePlayStateMirror(isCompositionPlaying)` → `usePlayStateMirror.ts:13-18` 把 `isCompositionPlaying` 写入 `useTimelineStore.setPlaying`。`useFollowPlayhead.ts:34` 依赖 `state.isPlaying`，因此「跟随播放头」在 ended 后也会继续认为仍在播放。

---

### 3.2 Bug 2：`PlaybackClock.stop()` 不冻结当前时间，`pause()` 用陈旧基准重绘

**证据 F1 —— `PlaybackClock` 只在 `_running === true` 时按墙钟推算，`stop()` 丢弃了当前位置：**

`src/components/video/playback/PlaybackClock.ts:64-79`：
```ts
start(baseCompositionTime: number, baseWallTime: number, rate = 1): void {
  this._baseCompositionTime = Math.max(0, baseCompositionTime);
  this._baseWallTime = baseWallTime;
  ...
  this._running = true;
}
stop(): void {
  this._running = false;              // ← 只关开关，不把当前位置写回 _baseCompositionTime
  if (this._rafId !== null) { this._caf(this._rafId); this._rafId = null; }
}
```
同文件 `:108-111`：
```ts
getCompositionTime(): number {
  if (!this._running) return this._baseCompositionTime;   // ← 返回的是 start() 写入的起播点(0)
  return this._currentComp(this._now());
}
```
（`_currentComp` 在 `:146-148`：`base + (wall - baseWall) * rate / 1000`。）

`start(0, …)` 的基准是 0，播放 5 秒期间 `_running=true` 一切正常（`getCompositionTime()` 从墙钟推得 ≈5）；**一旦 `stop()`，时间几何上退回到起播点 0**。repro 2a 实测：`[REPRO 2a] after stop getCompositionTime = 0`。

**证据 F2 —— `MultiTrackPlaybackEngine.pause()` 在 `clock.stop()` 之后立刻用这个陈旧时间重绘：**

`src/components/video/playback/MultiTrackPlaybackEngine.ts:325-331`：
```ts
pause(): void {
  if (this._disposed || !this._deps) return;
  this.clock.stop();
  this._disarmStartReanchor();
  this._renderAt(this.clock.getCompositionTime(), false);   // ← getCompositionTime() 现在是起播点 0
  if (this._phase !== 'ended') this._setPhase('paused');
}
```
`_renderAt(comp, false)`（`:507-521`）会 `_lastRenderComp = comp`、`this._videoPool.sync(groups, comp, false)`（把 `<video>.currentTime` 写/seek 到 `comp` 映射出的源时间并暂停）、`compositor.renderFrame`，随后 `_audioPool.tick(..., comp, false)`。于是**画面与解码元素一起回卷到起播点**。repro 2b 实测：`pause before = { comp: 5, el: 5 } after = { comp: 0, el: 0 }`（与任务描述「before=5 → after=0」一致）。

**证据 F3 —— 同源连带：暂停态 seek 之后再 pause（`captureCoverFrame` 路径）同样回卷。**

`seek()`（`MultiTrackPlaybackEngine.ts:347-364`）在 paused 分支只做 `clock.stop()` + `_renderAt(target,false)`，**不会把 clock 的 `_baseCompositionTime` 改到 target**；之后任何再次 `pause()` 都会把画面重绘回「上一次 `start()` 的基准」（通常是 0）。repro 2c 实测：`seek(4)` 后 `pause()` → `comp = 0, el = 0`。

生产可达路径：`useCompositionPlayback.ts:703-711`
```ts
const captureCoverFrame = useCallback(async (): Promise<Blob> => {
  const engine = engineRef.current;
  if (!engine) throw new Error('COVER_RENDER_FAILED: preview unavailable');
  engine.pause();                                    // ← 把画面重绘回起播点
  const dataUrl = engine.compositor.captureFrame();  // ← 截到的是起播点帧
  ...
```
`VideoEditingInterface.tsx:1924-1930` 打开封面前先 `videoPlayerRef.current?.pauseFromTimeline()` 再 `captureCoverFrame()`，两条路径都会落到同一个陈旧基准上。

**证据 F4 —— 与 Bug 1 的联动：`ended` 后 React 状态回落时 `pause()` 会把结尾帧重绘回起播点。**

`ended` 时 `_onTick` 已经 `_renderAt(total,false)` 把结尾帧画好、`phase='ended'`；但 `pause()` 的 `if (this._phase !== 'ended') this._setPhase('paused')` 只保住了 phase，**没有保住画面**——`:329` 的无条件 `_renderAt(this.clock.getCompositionTime(), ...)` 仍会把画面重绘回起播点 0。所以修复 Bug 1（`ended` 后把 `isCompositionPlaying` 置 `false`）时，prop-driven effect 会紧接着调 `engine.pause()`，**如果不同时修 Bug 2，结尾画面会瞬间跳回 0 秒**。repro 1d 实测：`after ended -> pause(): phase = ended comp = 0`。这是两个 Bug 必须一起修的直接证据。

**证据 F5 —— 为什么 `getCompositionTime()` 的语义缺陷没被现有测试抓住（盲区）：**
- `PlaybackClock.test.ts:173-180` 的 `getCompositionTime returns base when stopped` 在 `start(10, 5000)` 后立刻 `stop()`（`now` 恒为 5000），「base=10」与「当前=10」恰好相等，**测不出丢弃当前位置**；该断言把「stop 后返回 base」写成了期望值，修复实现需保持该用例仍绿（见 §六 风险说明）。
- `MultiTrackPlaybackEngine.test.ts:258-268` 的 `pause stops the clock and parks the phase` 只断言 `phase==='paused'` 与 `clock.isRunning()===false`，**没有断言 pause 后的时间**。
- `useCompositionPlayback.ts:542-554` 的 pause 回写读的是 `engine.getCompositionTime()`（即 `_lastRenderComp`，**在 `engine.pause()` 之前**读取，拿到的是 5），所以 React 时间码/游标停在 5 而画布/解码元素已被 `pause()` 重绘到 0——两边数值不一致，正是用户看到的「时间码 00:05 但画面回卷到 0」。

---

## 四、影响面（Impact surface）

预览面板是 `local-video-editing-refactor` 之后的**唯一预览路径**（`VideoPlayerPanel.tsx:195-213` `enabled: true`，无 v1 fallback；CLAUDE.md「Preview compositor（single path）」），所以两个缺陷影响所有使用时间线预览的用户：

| 缺陷 | 受影响功能 / 用户动作 | 其他波及 |
|---|---|---|
| Bug 1 | 任何时间线播放到 `totalDuration` 结尾：播放键图标不回到 ▶；第一次点击是「暂停」而不是「重播」；按空格走 `pauseFromTimeline()`（`VideoEditingInterface.tsx:503` 读 `ref.isPlaying()` 为 true）同样不重播 | 时间轴 store 的 `isPlaying` 镜像（标尺「播放中」徽标）卡在 true；`useFollowPlayhead` 继续认为在播放；`getCurrentlyPlaying()`（按钮 aria-label/title）显示错误标签 |
| Bug 2 | 任何播放中点击暂停 / 按空格暂停：画面与解码元素回卷到起播点（时间码却停在暂停时刻 → 画面与时间码不一致）；暂停态 seek 后再触发 `pause()`（如抓封面）同样回卷 | 封面抓帧 `captureCoverFrame` 截到起播点帧而非当前帧；`seek()` 后旧的时钟基准在后续 `pause()` 上继续生效 |

**不受影响**：音频/导出后端（导出走 FFmpeg，`export` 不读预览时钟）；`seek while playing`（`seek()` 会显式 `clock.start(target)`）；`dispose()`（stop 后不再读时间）。

---

## 五、候选修复方案（comparison table）

### 5.1 Bug 1 —— `ended` 状态回传 React

| 方案 | 改动 | 侵入性 | 风险 | 工作量 |
|---|---|---|---|---|
| **A（推荐）**：`useCompositionPlayback` 在 attach effect 内订阅 `engine.subscribe((phase) => { if (phase === 'ended') onEndedRef.current?.(); })`，cleanup 时取消订阅；Options 新增可选 `onEnded?: () => void`；`VideoPlayerPanel` 传 `onEnded: () => { setIsCompositionPlaying(false); }`（同时 `isCompositionPlayingRef` 由 effect 同步 `:170`、`usePlayStateMirror` 随 state 自动复位） | `useCompositionPlayback.ts`（订阅 + 返回值/选项扩展）、`VideoPlayerPanel.tsx`（传回调） | 小（~15 行；只碰编排层和面板） | 低：订阅回调显式在 cleanup 取消；须用 `typeof engine.subscribe === 'function'` 守护兼容现有测试 mock（见风险注 ①） | 低 |
| B：只在 `handlePlayPauseClick` 里读 `compositionPreview.getPhase() === 'ended'` 时改为 `seek(0) + setPlaying(true)`（重播） | `useCompositionTransport.ts` 一处 | 小 | 中：只修「点击」这一条路径，**不修状态本身**——结束时图标仍是 ‖、`getCurrentlyPlaying()` 仍报播放中、标尺徽标/`useFollowPlayhead` 仍卡 true、空格仍走 pause；且依赖 `getPhase()` 的即时读，UI 不响应 | 低 |
| C：`useCompositionPlayback` 把 phase 提升为 React state（`onPhaseChange` / 返回值 `phase`），父级 effect 监听 `phase==='ended'` 写 `setIsCompositionPlaying(false)` | 同 A + 返回值增加 | 中 | 中低：多一次 state 提升；需要把 `getPhase` 从拉取式改推式，改动面比 A 大 | 中 |

### 5.2 Bug 2 —— `stop()` 丢位置 / `pause()` 用陈旧基准重绘

| 方案 | 改动 | 侵入性 | 风险 | 工作量 |
|---|---|---|---|---|
| **A（推荐）**：`PlaybackClock.stop()` 在 `_running` 时先把当前时间冻结进 `_baseCompositionTime` 再关开关：`if (this._running) this._baseCompositionTime = this._currentComp(this._now());` 然后 `_running=false` 并取消 rAF；同时 `MultiTrackPlaybackEngine._onTick` 的 ended 分支在 `clock.stop()` 之前 `this.clock.reanchor(total)`（或 `pause()` 里把 comp 夹到 `total`），保证过冲的 tick 不会把基准冻结在 `total` 之外的值；`pause()` 的 `_renderAt` 可夹 `Math.min(comp, total)` 作防御 | `PlaybackClock.ts`（stop 3 行）、`MultiTrackPlaybackEngine.ts`（_onTick ended 分支 1 行 / pause 1 行） | 小 | 低：`stop()` 的语义从「保留上次 start 的基准」修正为「停在当前位置」，与 `getCompositionTime()` 的命名/文档（"Current compositionTime derived from wall clock"）一致；须核对 `PlaybackClock.test.ts:173-180`（该用例 now 停在 5000、start(10,5000) 后立即 stop，冻结值=10，仍绿）；`end` 分支的过冲值要 clamp（见 §六） | 低 |
| B：不改时钟，只在 `MultiTrackPlaybackEngine.pause()` 里先取 `const comp = this.clock.getCompositionTime()`（此时仍 `_running`）再 `clock.stop()` 再 `_renderAt(comp, false)` | `MultiTrackPlaybackEngine.ts:327-329` 一处 | 极小 | 中：只治 `pause()` 这一条读点；`clock.getCompositionTime()` 在 `stop()` 后诚实性仍错，后续任何 stop 后读时钟的调用方（如未来代码）仍踩坑；且 `pause()` 里 `getCompositionTime()` 在 `_running` 时是墙钟推得，可能略超 `total`（需夹） | 低 |
| C：`pause()` 改用 `this._lastRenderComp` 重绘（不读时钟） | `MultiTrackPlaybackEngine.ts:329` 一处 | 极小 | 中：`_lastRenderComp` 是上一帧（最多早 1 帧 ≈16ms），比时钟时间略滞后；时钟根因仍在（2a 仍成立）；`seek` 后 `_lastRenderComp` 语义正确但 pause 的 2b 只碰巧修好 | 低 |

---

## 六、推荐修复（Recommended fix）与理由

### 推荐：Bug 2 → 方案 A（时钟 stop 冻结当前时间 + ended 基准夹紧）；Bug 1 → 方案 A（phase 订阅回调 `onEnded` 回落 React 状态）

两个 Bug **必须一起修**：仅修 Bug 1 时，`ended` 后 `onEnded` 把 `isCompositionPlaying` 置 `false` → prop-driven effect 调 `engine.pause()` → 在未修 Bug 2 的情况下 `:329` 立即把结尾帧重绘回 0（repro 1d 已证）。两者合并后链路：`_onTick` 到 total → `reanchor(total)` + `stop()`（基准冻结在 total）→ `_renderAt(total)` → `_setPhase('ended')` → `subscribe` 回调 → `onEnded` → `setIsCompositionPlaying(false)` → prop effect → `engine.pause()`（phase 保持 ended、`getCompositionTime()` = total、`_renderAt(total)` 重绘仍是结尾帧）→ 下一次点击 `setIsCompositionPlaying(true)` → `engine.play()` 见 `comp >= total - TICK_END_EPSILON` → `comp = 0; playhead.forceSet(0)` → 从头重播。

### 理由

1. **直击根因**：Bug 2 的根因是「`stop()` 丢弃当前时间」的时间语义错误，只有把时间在 `stop()` 冻结到 `_baseCompositionTime` 才是时钟层的正确契约（B 只是绕过读点，时钟 `getCompositionTime()` 仍会说谎；C 还引入一帧级误差）。Bug 1 的根因是「引擎 phase 状态机与 React 播放态之间没有通道」，引擎已经提供了 `subscribe`（`MultiTrackPlaybackEngine.ts:304-309`）——接上这条现成的通道是改动最小的正确接法（B 只改点击，UI 仍显示播放中、空格/徽标/跟随仍错）。
2. **侵入面最小**：只改 `PlaybackClock.ts`（stop 2-3 行）、`MultiTrackPlaybackEngine.ts`（ended 分支/`pause` 的夹紧）、`useCompositionPlayback.ts`（attach effect 里订阅 + cleanup 取消）、`VideoPlayerPanel.tsx`（传 `onEnded`）。不触音频/转场/多轨合成时间基、不触导出后端、不触 `VideoSourcePool`/`CanvasCompositor`。
3. **浏览器兼容**：纯 TS/React，无新依赖。

### 实现要点（给后续修复节点的硬约束）

- **① 现有测试 mock 兼容**：`useCompositionPlayback.test.tsx:40-63` 与 `useCompositionPlayback.probe.test.tsx:42-70` 的 `MockEngine` **没有 `subscribe` 方法**。订阅必须写 `if (typeof engine.subscribe === 'function') { unsub = engine.subscribe(...) }`（与现有 `typeof engine.onCamera3DDegrade !== 'function'` 的守护风格一致，见 `:699`），或在两个 mock 上补 `subscribe`。否则 62 个 hook 测试会成片崩。
- **② `onEnded` 用 ref 取最新回调**（`onEndedRef.current = onEnded` 每渲染刷新），attach effect 的依赖列表（`:496`）不含回调，避免每次 render 重挂 engine。
- **③ 订阅必须在 attach effect 的 cleanup 里取消**（`unsub?.()`），并随 `engine.dispose()` 后不再派发（引擎 `dispose` 会把 `_phase` 置 `disposed`，`_setPhase('disposed')` 也会通知，回调只认 `phase === 'ended'`）。
- **④ ended 过冲夹紧**：`_onTick` 的 `comp` 可能已过 `total`（如 total=3、tick 到 3.5）。若直接 `stop()` 冻结，`_baseCompositionTime` 会是 3.5，后续 `pause()` 重绘 `3.5` 会落到 `activeClipAt` 之外（黑帧）。所以 ended 分支应 `this.clock.reanchor(total)` 后再 `clock.stop()`（reanchor 后立即 stop，冻结 = total），并在 `pause()` 里对 `Math.min(clock.getCompositionTime(), total)` 做防御夹紧（总时长为 0 时不夹）。
- **⑤ 兼容既有测试**：`PlaybackClock.test.ts:173-180`（`start(10,5000); stop(); expect(getCompositionTime()).toBe(10)`）在修复后仍应为 10（`_currentComp(5000) = 10 + 0`）；`MultiTrackPlaybackEngine.test.ts:245-255`（ended 时 `clock.isRunning()===false`、`phase==='ended'`）与 `:258-268`（pause 后 `phase==='paused'`）应保持绿。
- **⑥ 验证回归**（修复节点必须补的测试，可直接以本目录 `repro.test.ts` 的断言反转形式写进正式测试）：
  - `PlaybackClock.test.ts`：`start(0,0)` → 走 5000ms → `stop()` → `getCompositionTime() === 5`；
  - `MultiTrackPlaybackEngine.test.ts`：play 5 秒（advance 5000 + tick）→ `pause()` → `getCompositionTime() ≈ 5` 且 `videoEl.currentTime ≈ 5`（不再回卷）；ended 后再 `pause()` 仍停在 `total`；
  - `useCompositionPlayback.test.tsx`：mock engine 加 `subscribe`（或守护后真实驱动），断言 `phase='ended'` 时 `onEnded` 被调用一次；`VideoPlayerPanel` 单测断言 `onEnded` 把 `isCompositionPlaying` 置 `false` 后 `getCurrentlyPlaying()` 返回 `false`，下一次 `handlePlayPauseClick()` 发出 `setIsCompositionPlaying(true)`（重播）。
- **⑦ 后续修复节点不修改本诊断文件以外的东西**；本节点（Subtask #0）按约束**未改任何生产代码、未 commit**。

### 风险与取舍

- `stop()` 冻结时间改变了「stop 后 `getCompositionTime()` 返回最后一次 `start` 基准」的隐含旧语义——全仓代码检索：`stop()` 之后读 `getCompositionTime()` 的只有 `MultiTrackPlaybackEngine.pause():329`（已在修复范围内）；`seek()`（:352 stop 后用显式 `target`）、`dispose()`（:383 stop 后不读）、`_onTick` ended（:426 stop 后显式 `total`）均不依赖旧语义。
- `reanchor(total)` + `stop()`：`reanchor` 在 `_running=true` 时用 `_now()` 重设基准墙钟；紧接着 `stop()` 冻结同一 `_now()` 的 `_currentComp` = total（同一时刻，无漂移），无竞态（同步调用，同一 rAF 回调内）。
- 订阅 `ended` 后 `setIsCompositionPlaying(false)` 触发一次 React 重渲染 + 一次 prop-driven `engine.pause()`（ended→ended，`_setPhase` 因 `this._phase === next` 早退不重复通知，避免死循环）；`onEnded` 只会被 `_setPhase('ended')` 的**首次**进入触发一次（`_setPhase` 的 `if (this._phase === next) return`，同文件 `:558`）。

---

## 评审结论

> 评审节点：Subtask #1（高级评审）。本轮只评审、补充证据并给出最终建议，**不改生产代码、不 commit**。
> 评审方式：逐条对照当前 HEAD 源码复核全部行号引用；实跑 `repro.test.ts` 与既有基线测试。

### 1. 证据链复核（逐条对照当前源码）

**复核结论：报告列出的证据 E1–E5、F1–F5 全部成立**，行号与当前源码一致，无虚构引用。

| 证据 | 报告引用 | 复核结果 |
|---|---|---|
| E1 `subscribe` 仅测试调用 | `MultiTrackPlaybackEngine.ts:304-309`；全仓唯一 `engine.subscribe(` 在 `multiTrackCompositorS2Boundaries.test.ts:424` | ✅ 属实。grep `\.subscribe\(` 与 `subscribe\(` 的生产调用方只有 `useTimelineStore` / `agent` / `steeringMachine`，无任何 `MultiTrackPlaybackEngine.subscribe` 生产调用；`useCompositionPlayback.ts:519-522` 的 `getPhase` 是拉取式，不触发重渲染 |
| E2 `_onTick` 到 `total` 进入 `ended` | `MultiTrackPlaybackEngine.ts:424-431`；`_setPhase` `:557-561`；`play()` `:311-323` | ✅ 属实（逐行比对一致） |
| E3 hook 无 ended 回调、不订阅 phase | `useCompositionPlayback.ts:712` 返回值、`:229-264` Options、`:437-496` attach effect | ✅ 属实。Options 只有 `onTimeUpdate`，attach effect 只 `engine.attach` + `dispose`，返回值 `{ hostRef, play, pause, seek, getPhase, isReady, camera3DDegraded, captureCoverFrame }` 无 `onEnded` |
| E4 播放键读 React state | `VideoPlayerPanel.tsx:153/:202/:610/:618-621`；`useCompositionTransport.ts:262-265/:191-203` | ✅ 属实。grep `setIsCompositionPlaying` 全仓仅 `VideoPlayerPanel.tsx:153` 定义 + `useCompositionTransport.ts:198/271/293` 三处写入，**没有任何从引擎回写的路径** |
| E5 副作用面 | `usePlayStateMirror.ts:13-18`、`useFollowPlayhead.ts:33-34`（最新读取在 `:34`） | ✅ 属实：`usePlayStateMirror` 把 `isCompositionPlaying` 镜像进 `useTimelineStore.setPlaying`，`useFollowPlayhead` 读 `state.isPlaying` |
| F1 `stop()` 不写回时间、`getCompositionTime()` 返回旧 base | `PlaybackClock.ts:64-79`、`:108-111`、`:146-148` | ✅ 属实 |
| F2 `pause()` 先 `stop()` 后立刻 `_renderAt(clock.getCompositionTime())` | `MultiTrackPlaybackEngine.ts:325-331`、`:507-521` | ✅ 属实 |
| F3 paused seek 后再次 `pause()` 回卷；`captureCoverFrame` 可达 | `MultiTrackPlaybackEngine.ts:347-364`；`useCompositionPlayback.ts:703-711` | ✅ 属实：`seek()` 暂停分支只 `clock.stop()` + `forceSet` + `_renderAt(target)`，**不 reanchor 时钟**（引擎自己也注释了 `_lastRenderComp` 与「paused seek 后时钟 base 陈旧」，`:143-145` / `:296-298`） |
| F4 ended 后再 `pause()` 回卷起播点（两 Bug 必须同修） | `_onTick` `:424-431` + `pause` `:325-331` | ✅ 属实；`pause()` 的 `:330` 只保 phase，`:329` 无条件 `_renderAt` 把结尾帧重绘成陈旧时钟值 |
| F5 既有测试盲区 | `PlaybackClock.test.ts:173-180`（运行态 now 停在 5000 的 start(10,5000)）；`MultiTrackPlaybackEngine.test.ts:245-255`、`:258-268` | ✅ 属实，且实测两文件 41 用例（13+28）在修复前全绿 |

**实测复核（当前工作区）：**
- `npx vitest run --config docs/diagnoses/playback-end-state-and-pause-rewind/repro.config.ts` → **7/7 通过**，输出与 `repro-output.txt` 一致（`2a→0`、`2b before {5,5}→after {0,0}`、`2c→0`、`1a phases [playing,ended]`、`1b setIsCompositionPlaying(false)`、`1d comp=0`、`1c phase playing comp 0`）。
- `npx vitest run src/components/video/playback/__tests__/PlaybackClock.test.ts src/components/video/playback/__tests__/MultiTrackPlaybackEngine.test.ts` → **2 files / 41 tests 全通过**（与报告 §2.3 一致）。
- `npx vitest run src/components/video/hooks/__tests__/useCompositionPlayback.test.tsx useCompositionPlayback.probe.test.tsx` → **39 tests 全通过**；两份 MockEngine（`useCompositionPlayback.test.tsx:40-63`、`useCompositionPlayback.probe.test.tsx:42-70`）确无 `subscribe`，与报告「实现要点①」一致。

**未发现替代解释**：
- Bug 1 是否存在别的反向同步通道？全仓 grep `setIsCompositionPlaying` 与 `isCompositionPlaying` 只有 `VideoPlayerPanel` 自己、`useCompositionTransport` 与 `useCompositionPlayback` 的 prop 入参；`ended` 之后没有任何消费者能改写它 → 引擎 `ended` 无回传是唯一成因。
- Bug 2 是否会由其它路径自愈？`pause()` 的 `:329` 是无条件重绘；`useCompositionPlayback` 的 pause 回写（`:542-554`）在 `engine.pause()` **之前**取 `engine.getCompositionTime()`（`_lastRenderComp`，仍是 5），所以出现「时间码 5、画面 0」的不一致，不会自愈。

### 2. 评审发现：推荐修复遗漏的反例（必须补上）

**反例 C-1（Bug 2 方案 A 有空档：暂停态 seek 后 `pause()` 仍会回到错误时间，repro 2c 不会反转）**

报告 §5.2 / §六推荐「只在 `PlaybackClock.stop()` 加 `if (this._running) this._baseCompositionTime = this._currentComp(this._now())`」，并声称 §2.2 的「2a/2b/2c 应反转」。逐行推演发现 **2c 仍会失败**：

- 修复后 `stop()` 只在 `_running === true` 时冻结 base（`PlaybackClock.ts:73-79`）；
- repro 2c 的路径是 `attach()`（时钟从未 `start`，`_running === false`）→ `engine.seek(4)` 暂停分支（`MultiTrackPlaybackEngine.ts:347-364`：只 `clock.stop()`（no-op）+ `forceSet(4)` + `_renderAt(4)`，**不 reanchor 时钟**）→ `engine.pause()`（`:325-331`）→ `getCompositionTime()` 仍返回 base=0 → 仍回卷；
- 生产可达性：`captureCoverFrame`（`useCompositionPlayback.ts:703-711`）**无条件**先 `engine.pause()` 再 `captureFrame()`；`useCompositionTransport.ts:339-341` 的 `captureCoverFrame` 在非播放态直接调它。即「暂停态 scrub 到 4 → 设置封面」仍会截到 0 秒帧，只是从 0 变成（若曾播放过）上一次 `start()` 的 base，**仍错位**。

（同理，`pause()` 的 `:329` 用 `clock.getCompositionTime()` 本身就是陈旧的：`_lastRenderComp` 才是画面上显示的真值——引擎注释 `:291-299` 已是这个契约。）

**反例 C-2（ended 分支的过冲不会被 `stop()` 冻结自动处理）**：若只做「`stop()` 冻结」，`_onTick` 在 `comp=3.5`（`total=3`）时先 `clock.stop()` 会把 base 冻在 3.5，随后的 `pause()`（React 状态回落必经）会 `_renderAt(3.5)`，越界成黑帧——报告已在实现要点④指出要 `reanchor(total)`，评审确认**该条是必需项而非可选**，且顺序应写清（`clock.stop()` 之后再 `clock.reanchor(total)`，或 `reanchor(total)` 后 `stop()`，两者等价；若 `pause()` 改为读 `_lastRenderComp` 则天然规避）。

**反例 C-3（文字引用小疵，已在本评审顺带修正）**：§2.1 第 3 步原写「空格走 `pauseFromTimeline()` 而不是 `seekAndPlayFromTimeline(0)`」，源码 `VideoEditingInterface.tsx:514-517` 实际是 `ref.seekAndPlayFromTimeline(timelineCurrentTimeRef.current)`，不是 `0`。已就地改为准确引用（不影响根因）。

### 3. 候选修复评审

**Bug 1**
- **方案 A（采纳）**：`useCompositionPlayback` attach effect 内 `engine.subscribe((phase) => { if (phase === 'ended') onEndedRef.current?.(); })`，cleanup `unsub?.()`；Options 增可选 `onEnded`；`VideoPlayerPanel` 传 `onEnded: () => setIsCompositionPlaying(false)`。边界核对：① 现有两份 MockEngine 无 `subscribe`，必须 `typeof engine.subscribe === 'function'` 守护（否则 39 个 hook 用例崩）；② `onEndedRef` 用 ref 取最新，attach effect 依赖不含回调，避免每次 render 重挂 engine；③ `_setPhase` 的同值早退（`:558`）保证 ended 只通知一次；④ `dispose()` 传 `'disposed'` 不等于 `'ended'`，不会误触发；⑤ StrictMode 双挂载由 cleanup 取消订阅兜住。**已覆盖全部边界，改动最小。**
- 方案 B 只治点击路径，不修状态本身（图标/徽标/空格仍错）；方案 C 需把 `getPhase` 从拉取式改推式，改动更大且无额外收益 → **均不采纳**。

**Bug 2**
- **方案 A（采纳，但须修订，见 §2 反例）**：时钟 `stop()` 冻结是根因层的正确契约（`getCompositionTime` 命名与文档「Current compositionTime derived from wall clock」一致），必须保留；但仅此不够。
- 方案 B（pause 内先取后 stop）：原报告判其「只治一个读点、时钟仍说谎」，方向正确；但**补上「时钟未运行时回退 `_lastRenderComp`」后它已成为完整解的一部分**。
- 方案 C（pause 用 `_lastRenderComp` 重绘）：原报告说「略滞后 1 帧」，对「播放中 pause」成立；但对「暂停态 / ended 态 pause」`_lastRenderComp` 才是画布真值。**与 A 的 `stop()` 冻结组合**正好互补，不产生滞后（播放中走时钟实时值）。

### 4. 最终推荐修复（唯一结论，给后续修复节点）

**Bug 1 → 报告方案 A，原样落地：**
1. `useCompositionPlayback.ts`：`UseCompositionPlaybackOptions` 增 `onEnded?: () => void`；组件内 `onEndedRef` 每渲染刷新；attach effect 中 `if (typeof engine.subscribe === 'function') { unsub = engine.subscribe((phase) => { if (phase === 'ended') onEndedRef.current?.(); }); }`，cleanup 调 `unsub?.()`。
2. `VideoPlayerPanel.tsx`：`useCompositionPlayback({…, onEnded: () => setIsCompositionPlaying(false)})`。

**Bug 2 → 报告方案 A 修订版（三处，缺一不可）：**
1. `PlaybackClock.stop()`：`if (this._running) this._baseCompositionTime = this._currentComp(this._now());` 再关 `_running`/取消 rAF（时钟层冻结，修 2a 及所有未来 stop 后读时点）。
2. `MultiTrackPlaybackEngine.pause()`：在 `clock.stop()` **之前**算重绘时间并回退到显示真值：
   ```ts
   const comp = this.clock.isRunning()
     ? this.clock.getCompositionTime()
     : this._lastRenderComp;
   this.clock.stop();
   this._disarmStartReanchor();
   this._renderAt(comp, false);
   ```
   （解决 C-1：暂停态 seek、ended 后 pause、captureCoverFrame 无条件 pause 全部停在当前帧；且不再需要 `Math.min(comp, total)` 夹紧，`_lastRenderComp` 在 ended 时已被 `_onTick` 置为 `total`）
3. `MultiTrackPlaybackEngine._onTick()` ended 分支：`this.clock.stop(); this.clock.reanchor(total);`（一行防御，解决 C-2 过冲后时钟 base 停在 3.5 的「时钟说谎」；顺序在 `stop()` 之后即可，因为 `reanchor` 直接写 base，不要求运行态）。

**落地后验证目标（以 repro.test.ts 断言反转形式落正式测试）：**
- 2a：`start(0,0)` 走 5000ms → `stop()` → `getCompositionTime() === 5`；
- 2b：play 5s → `pause()` → `getCompositionTime() ≈ 5` 且 `videoEl.currentTime ≈ 5`；
- **2c：`seek(4)`（暂停态）→ `pause()` → `getCompositionTime() ≈ 4`**（这是修订后必须翻转的关键一条）；
- 1a/1c 保持；1d：`ended` → `pause()` → phase 仍 `ended` 且 `getCompositionTime() ≈ total`；1b 经 onEnded 后 `isCompositionPlaying===false`，下一次点击发出 `setIsCompositionPlaying(true)` 并由引擎 `play()` 归零重播；
- 既有基线：`PlaybackClock.test.ts`（尤其 `:173-180`）与 `MultiTrackPlaybackEngine.test.ts` 41 用例保持全绿；`useCompositionPlayback*.test.tsx` 39 用例在补齐 `subscribe` 守护后保持全绿。

**是否引入新回归的评估：** 三处改动不触导出、音频池同步、转场/合成时间基；`stop()` 新语义仅影响「stop 后读时钟」的唯一生产读点 `pause():329`（已纳入本次修改）；`dispose()`/`seek()` 的 `stop()` 都不读旧值；无新依赖、无竞态（同步同一 rAF 回调内）。
