/**
 * @vitest-environment node
 *
 * 剪辑面板拖动残余卡顿修复的回归测试（docs/diagnoses/timeline-drag-residual-jank）：
 *  A1  — 拖拽期间 TimelinePanel 的全局订阅不再序列化整条时间轴；松手后恰好比较 1 次。
 *  B1  — hasActiveSwapTarget 只对被拖的那个片段订阅。
 *  B1b — isDragging/isResizing 改为「本片段」选择器（跨阈值不再整轨重渲染）。
 *  C1  — 指针移动改为 rAF 合并，尾部永远是最新坐标；松手/清理时取消挂起帧。
 *  C2  — 松手点作为最后一次 POINTER_MOVE 生效（仅在已过阈值后），落点不再跳一下。
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { useTimelineStore } from '../store/useTimelineStore';
import type { TimelineData, TimelineItemData } from '../domain';

const get = () => useTimelineStore.getState();

const panelSrc = readFileSync(resolve(__dirname, '..', 'TimelinePanel.tsx'), 'utf-8');
const itemSrc = readFileSync(resolve(__dirname, '..', 'TimelineItem.tsx'), 'utf-8');

function clip(id: string, startTime: number, duration: number): TimelineItemData {
  return {
    id, name: id, type: 'video', startTime, duration, trackId: 'video-track-1',
    color: '#3b82f6', materialId: `m-${id}`, clipStart: 0, clipEnd: duration,
    originalDuration: duration,
  };
}

function timeline(n: number): TimelineData {
  const items: TimelineItemData[] = [];
  for (let i = 0; i < n; i += 1) items.push(clip(`c${i}`, i * 2, 2));
  return {
    currentTime: 0, totalDuration: n * 2, zoomLevel: 1, playbackRate: 1, isPlaying: false,
    snapToGrid: false, gridSize: 1, scrollLeft: 0,
    tracks: [{
      id: 'video-track-1', name: 'Video 1', type: 'video', height: 80,
      isLocked: false, isMuted: false, isVisible: true, volume: 100, order: 0,
      items,
    }],
  };
}

function press(itemId: string, startTime: number, duration: number): void {
  const width = duration * 50;
  get().startDrag({
    type: 'POINTER_DOWN', itemId, trackId: 'video-track-1', clientX: 0, clientY: 0,
    relativeX: width / 2, itemWidth: width, originalStartTime: startTime,
    originalDuration: duration, zoomLevel: 1, clipStart: 0, clipEnd: duration,
    originalMediaDuration: duration,
  });
}

const move = (deltaX: number) =>
  get().updateDrag({ type: 'POINTER_MOVE', clientX: deltaX, clientY: 0, deltaX });

const release = (deltaX: number) =>
  get().endDrag({ type: 'POINTER_UP', clientX: deltaX, clientY: 0 });

beforeEach(() => {
  get().disposeDragActor();
  get().setExternalEditLock(null);
});

afterEach(() => {
  get().disposeDragActor();
});

describe('A1 — drag does not serialise the timeline', () => {
  it('the subscribe guard runs before the shape serialisation', () => {
    const subscribeStart = panelSrc.indexOf('const unsub = useTimelineStore.subscribe((state) => {');
    expect(subscribeStart).toBeGreaterThanOrEqual(0);
    const body = panelSrc.slice(subscribeStart, panelSrc.indexOf('return unsub;', subscribeStart));
    const guard = body.indexOf('if (state.isInteracting) return;');
    const toState = body.indexOf('const ts = toTimelineState(state);');
    const shape = body.indexOf('const shapeJson = computeShapeJson(ts);');
    expect(guard).toBeGreaterThanOrEqual(0);
    expect(guard).toBeLessThan(toState);
    expect(toState).toBeLessThan(shape);
  });

  it('every notification during a drag has isInteracting true; exactly one false notification after release carries the final tracks', () => {
    get().initTimeline(timeline(400));
    get().clearHistory();
    press('c0', 0, 2);

    const seen: { interacting: boolean; tracksRef: unknown }[] = [];
    const unsub = useTimelineStore.subscribe((state) => {
      seen.push({ interacting: state.isInteracting, tracksRef: state.tracks });
    });

    for (let i = 1; i <= 200; i += 1) move(i * 10);
    const duringDrag = seen.length;
    const duringAllInteracting = seen.every(e => e.interacting);

    seen.length = 0;
    release(2000);
    unsub();

    // After the release the guard would let only the post-commit notification
    // through: its tracks are the committed ones.
    const committed = seen.filter(e => !e.interacting);
    expect({
      duringDrag,
      duringAllInteracting,
      postReleaseNonInteracting: committed.length,
      postReleaseTracksRef: committed.length > 0 ? committed[committed.length - 1].tracksRef : null,
      finalTracks: get().tracks,
    }).toMatchObject({
      duringAllInteracting: true,
      postReleaseNonInteracting: 1,
    });
    expect(committed[committed.length - 1].tracksRef).toBe(get().tracks);
    expect(get().isInteracting).toBe(false);
  });
});

describe('B1 / B1b — per-item selectors instead of global booleans', () => {
  it('hasActiveSwapTarget only watches the dragged item and isDragging/isResizing are per-item', () => {
    expect(itemSrc).toMatch(/s\.dragPreview\?\.itemId === item\.id && s\.swapTargetItemId !== null/);
    expect(itemSrc).not.toMatch(/useTimelineStore\(s => s\.swapTargetItemId !== null\)/);
    expect(itemSrc).not.toMatch(/useTimelineStore\(s => s\.isDragging\)/);
    expect(itemSrc).not.toMatch(/useTimelineStore\(s => s\.isResizing\)/);
    expect(itemSrc).toMatch(/s\.isDragging && s\.dragPreview\?\.itemId === item\.id/);
    expect(itemSrc).toMatch(/s\.isResizing && s\.dragPreview\?\.itemId === item\.id/);
  });

  it('a 200-move drag on 400 clips changes item selectors for at most a couple of clips per notification', () => {
    get().initTimeline(timeline(400));
    get().clearHistory();
    press('c0', 0, 2);
    move(10); // 越过阈值

    const ids = get().tracks[0].items.map(i => i.id);
    let prev = get();
    let maxPerNotification = 0;
    let oldGlobalChanges = 0;
    let totalItemChanges = 0;

    const unsub = useTimelineStore.subscribe((s) => {
      let changed = 0;
      for (const id of ids) {
        const before = {
          d: prev.isDragging && prev.dragPreview?.itemId === id,
          r: prev.isResizing && prev.dragPreview?.itemId === id,
          st: prev.swapTargetItemId === id,
          sw: prev.dragPreview?.itemId === id && prev.swapTargetItemId !== null,
        };
        const after = {
          d: s.isDragging && s.dragPreview?.itemId === id,
          r: s.isResizing && s.dragPreview?.itemId === id,
          st: s.swapTargetItemId === id,
          sw: s.dragPreview?.itemId === id && s.swapTargetItemId !== null,
        };
        if (before.d !== after.d || before.r !== after.r || before.st !== after.st || before.sw !== after.sw) {
          changed += 1;
        }
        // 修复前的全局选择器（isDragging / isResizing / swapTargetItemId !== null）每个片段都会变。
        if (prev.isDragging !== s.isDragging || prev.isResizing !== s.isResizing ||
            (prev.swapTargetItemId !== null) !== (s.swapTargetItemId !== null)) {
          oldGlobalChanges += 1;
        }
      }
      if (changed > maxPerNotification) maxPerNotification = changed;
      totalItemChanges += changed;
      prev = s;
    });

    for (let i = 1; i <= 200; i += 1) move(10 + i * 25);
    unsub();

    expect(maxPerNotification).toBeLessThanOrEqual(3);
    expect(totalItemChanges).toBeLessThan(oldGlobalChanges / 10);
  });
});

describe('C1 — rAF coalescing', () => {
  it('pointer moves are rAF-coalesced and pending frames are cancelled on release and cleanup', () => {
    expect(panelSrc).not.toMatch(/throttle\(/);
    expect(panelSrc).toMatch(/pendingFrame = requestAnimationFrame\(\(\) => \{/);
    expect(panelSrc).toMatch(/cancelAnimationFrame\(pendingFrame\)/);
    const upStart = panelSrc.indexOf('const handlePointerUp = (e: PointerEvent) => {');
    const upBody = panelSrc.slice(upStart, panelSrc.indexOf('const handleKeyDown', upStart));
    expect(upBody).toMatch(/cancelPendingMove\(\);/);
    const cleanup = panelSrc.slice(panelSrc.indexOf("window.addEventListener('keydown', handleKeyDown);"));
    expect(cleanup).toMatch(/cancelPendingMove\(\);/);
  });
});

describe('C2 — the release point is applied', () => {
  it('a release point sent as the final POINTER_MOVE commits there', () => {
    get().initTimeline(timeline(5));
    get().clearHistory();
    press('c1', 2, 2);
    move(10); // 过阈值
    move(50); // 预览在 3s
    // 面板在 handlePointerUp 里先发一次以松手点为准的 POINTER_MOVE，再 endDrag
    const releaseDelta = 200; // +4s → 6s
    get().updateDrag({ type: 'POINTER_MOVE', clientX: releaseDelta, clientY: 0, deltaX: releaseDelta });
    release(releaseDelta);

    expect(get().tracks[0].items.find(i => i.id === 'c1')!.startTime).toBe(6);
  });

  it('the release-point move is gated on the drag threshold, not isInteracting', () => {
    const upStart = panelSrc.indexOf('const handlePointerUp = (e: PointerEvent) => {');
    const upBody = panelSrc.slice(upStart, panelSrc.indexOf('const handleKeyDown', upStart));
    expect(upBody).toMatch(/if \(state\.isDragging \|\| state\.isResizing\) \{/);
    expect(upBody).not.toMatch(/if \(state\.isInteracting\) \{/);
    expect(upBody).toMatch(/targetTrackId: releasedTrackId \?\? currentTarget,/);
  });
});
