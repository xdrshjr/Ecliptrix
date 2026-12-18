/**
 * @vitest-environment node
 *
 * setClipOpacity — the user's opacity entry (agent-clip-motion-opacity §2.3.4 b):
 * one undo step per batch, skipped when nothing changes, refused on locked
 * tracks / non-visual clips / while the agent holds the edit lock, plus the
 * live-preview → gesture-commit split (same pattern as trackVolume).
 */
import { beforeEach, describe, expect, it } from 'vitest';

import { useTimelineStore } from '../../useTimelineStore';
import {
  commitClipOpacityAction,
  setClipOpacityAction,
  setClipOpacityPreviewAction,
} from '../setClipOpacity';
import type { TimelineData, TimelineItemData, TrackData } from '../../../domain';

const get = () => useTimelineStore.getState();

function clip(id: string, trackId: string, extra: Partial<TimelineItemData> = {}): TimelineItemData {
  return {
    id, name: id, type: 'video', startTime: 0, duration: 4, trackId, color: '#3b82f6',
    materialId: `m-${id}`, clipStart: 0, clipEnd: 4, originalDuration: 4, ...extra,
  };
}

function track(id: string, order: number, type: TrackData['type'], items: TimelineItemData[],
  isLocked = false): TrackData {
  return { id, name: id, type, height: 80, isLocked, isMuted: false, isVisible: true, volume: 100, order, items };
}

function timeline(): TimelineData {
  return {
    currentTime: 0, totalDuration: 8, zoomLevel: 1, playbackRate: 1, isPlaying: false,
    snapToGrid: false, gridSize: 1, scrollLeft: 0,
    tracks: [
      track('v1', 0, 'video', [
        clip('a', 'v1'),
        clip('b', 'v1', { startTime: 4 }),
        clip('img', 'v1', { startTime: 4, originalMaterialType: 'image' }),
      ]),
      track('locked', 1, 'video', [clip('frozen', 'locked')], true),
      track('a1', 2, 'audio', [clip('voice', 'a1', { type: 'audio' })]),
      track('s1', 3, 'subtitle', [clip('sub', 's1', { type: 'subtitle', text: 'hi' })]),
    ],
  };
}

const itemOf = (id: string) => get().tracks.flatMap(t => t.items).find(i => i.id === id)!;
const opacityOf = (id: string) => itemOf(id).opacity ?? 1;
const historyLength = () => get()._historyService.getHistory().length;

beforeEach(() => {
  get().setExternalEditLock(null);
  get().initTimeline(timeline());
  get().clearHistory();
});

describe('setClipOpacityAction', () => {
  it('① batch set [a, b] → 0.5, history +1, one undo restores both', () => {
    const before = historyLength();
    expect(setClipOpacityAction(get, ['a', 'b'], 0.5)).toBe(true);
    expect([opacityOf('a'), opacityOf('b')]).toEqual([0.5, 0.5]);
    expect(historyLength()).toBe(before + 1);
    get().undo();
    expect([opacityOf('a'), opacityOf('b')]).toEqual([1, 1]);
    expect(get().canUndo).toBe(false);
  });

  it('② target equals current value (1 for an undefined entity opacity) → false, no history', () => {
    expect(itemOf('a').opacity).toBeUndefined();
    expect(setClipOpacityAction(get, ['a'], 1)).toBe(false);
    expect(itemOf('a').opacity).toBeUndefined();
    expect(historyLength()).toBe(0);
  });

  it('②c 1 is stored as the default (toPlainObject drops it) and never coerced', () => {
    expect(setClipOpacityAction(get, ['a'], 0.4)).toBe(true);
    expect(setClipOpacityAction(get, ['a'], 1)).toBe(true);
    expect(opacityOf('a')).toBe(1);
    expect(itemOf('a').opacity).toBeUndefined();
  });

  it('②b same value on a second call records nothing', () => {
    expect(setClipOpacityAction(get, ['a'], 0.5)).toBe(true);
    get().clearHistory();
    expect(setClipOpacityAction(get, ['a'], 0.5)).toBe(false);
    expect(historyLength()).toBe(0);
  });

  it('③ locked track → false, nothing changed', () => {
    expect(setClipOpacityAction(get, ['frozen'], 0.5)).toBe(false);
    expect(opacityOf('frozen')).toBe(1);
    expect(historyLength()).toBe(0);
  });

  it('④ audio clip and subtitle item → false', () => {
    expect(setClipOpacityAction(get, ['voice'], 0.5)).toBe(false);
    expect(setClipOpacityAction(get, ['sub'], 0.5)).toBe(false);
    expect([itemOf('voice').opacity, itemOf('sub').opacity]).toEqual([undefined, undefined]);
    expect(historyLength()).toBe(0);
  });

  it('④b unknown id and empty ids → false', () => {
    expect(setClipOpacityAction(get, ['ghost'], 0.5)).toBe(false);
    expect(setClipOpacityAction(get, [], 0.5)).toBe(false);
    expect(historyLength()).toBe(0);
  });

  it('⑤ externalEditLock="agent" refuses action / preview / commit with no history', () => {
    get().setExternalEditLock('agent');
    expect(setClipOpacityAction(get, ['a'], 0.5)).toBe(false);
    setClipOpacityPreviewAction(get, 'a', 0.5);
    commitClipOpacityAction(get, 'a', 1, 0.5);
    expect(itemOf('a').opacity).toBeUndefined();
    expect(historyLength()).toBe(0);
  });

  it('⑥ preview writes the store without recording history', () => {
    setClipOpacityPreviewAction(get, 'a', 0.4);
    setClipOpacityPreviewAction(get, 'a', 0.6);
    expect(opacityOf('a')).toBe(0.6);
    expect(historyLength()).toBe(0);
    expect(get().canUndo).toBe(false);
  });

  it('⑦ commitClipOpacityAction(get,id,1,0.5): one undo steps back to 1 (not the preview value)', () => {
    setClipOpacityPreviewAction(get, 'a', 0.3);
    setClipOpacityPreviewAction(get, 'a', 0.4);
    commitClipOpacityAction(get, 'a', 1, 0.5);
    expect(opacityOf('a')).toBe(0.5);
    expect(historyLength()).toBe(1);
    get().undo();
    expect(opacityOf('a')).toBe(1);
  });

  it('⑦b commit restoring the pre-gesture value leaves no history entry', () => {
    setClipOpacityPreviewAction(get, 'a', 0.3);
    commitClipOpacityAction(get, 'a', 1, 1);
    expect(historyLength()).toBe(0);
    expect(opacityOf('a')).toBe(1);
  });

  it('⑧ commit while the edit lock was taken mid-gesture → back to pre-gesture value, no history', () => {
    setClipOpacityPreviewAction(get, 'a', 0.4);
    get().setExternalEditLock('agent');
    commitClipOpacityAction(get, 'a', 1, 0.4);
    expect(opacityOf('a')).toBe(1);
    expect(historyLength()).toBe(0);
  });

  it('⑨ 0 boundary is writable (0 not coerced to 1)', () => {
    expect(setClipOpacityAction(get, ['a'], 0)).toBe(true);
    expect(opacityOf('a')).toBe(0);
    expect(itemOf('a').opacity).toBe(0);
  });

  it('clamps out-of-range values into [0,1]', () => {
    expect(setClipOpacityAction(get, ['a'], -1)).toBe(true);
    expect(opacityOf('a')).toBe(0);
    expect(setClipOpacityAction(get, ['a'], 2)).toBe(true);
    expect(opacityOf('a')).toBe(1);
  });
});
