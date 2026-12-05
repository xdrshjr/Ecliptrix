/**
 * @vitest-environment node
 *
 * A0 (analysis 评审结论 §四): a drag preview is a VIEW state, not data. While a
 * move drag is in flight the aggregate must not be touched, so:
 *   - `tracks` keeps its reference across consecutive POINTER_MOVE events,
 *   - no item object is rebuilt (no identity earthquake → no O(N) re-render),
 *   - one POINTER_MOVE produces at most one store notification,
 *   - the commit still lands exactly where the pointer released.
 *
 * Before the fix every POINTER_MOVE ran moveItem(…, true) → _syncDerivedState
 * and the actor subscription also set() — 2 notifications per frame and every
 * item re-created, which is the jank the user reports with many clips.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { useTimelineStore } from '../../useTimelineStore';
import type { TimelineData, TimelineItemData } from '../../../domain';

const get = () => useTimelineStore.getState();

function clip(id: string, startTime: number, duration: number): TimelineItemData {
  return {
    id, name: id, type: 'video', startTime, duration, trackId: 'video-track-1',
    color: '#3b82f6', materialId: `m-${id}`, clipStart: 0, clipEnd: duration,
    originalDuration: duration,
  };
}

function timeline(): TimelineData {
  return {
    currentTime: 0, totalDuration: 16, zoomLevel: 1, playbackRate: 1, isPlaying: false,
    snapToGrid: false, gridSize: 1, scrollLeft: 0,
    tracks: [
      {
        id: 'video-track-1', name: 'Video 1', type: 'video', height: 80,
        isLocked: false, isMuted: false, isVisible: true, volume: 100, order: 0,
        items: [clip('A', 0, 2), clip('B', 2, 2), clip('C', 4, 10), clip('D', 14, 2)],
      },
      {
        id: 'video-track-2', name: 'Video 2', type: 'video', height: 80,
        isLocked: false, isMuted: false, isVisible: true, volume: 100, order: 1,
        items: [],
      },
    ],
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

const order = () => get().tracks[0].items.map((item) => [item.id, item.startTime]);

beforeEach(() => {
  get().disposeDragActor();
  get().setExternalEditLock(null);
  get().initTimeline(timeline());
  get().clearHistory();
});

afterEach(() => {
  get().disposeDragActor();
});

describe('drag preview never writes the aggregate', () => {
  it('tracks keeps its reference and no item is rebuilt across a drag', () => {
    press('C', 4, 10);
    move(10); // crosses the threshold → dragging
    const tracksBefore = get().tracks;
    const itemsBefore = tracksBefore[0].items;
    const idsBefore = itemsBefore.map((item) => item.id);

    move(150);
    move(300);
    move(450);

    const tracksAfter = get().tracks;
    const itemsAfter = tracksAfter[0].items;
    expect({
      sameTracks: tracksBefore === tracksAfter,
      sameItems: itemsBefore === itemsAfter,
      rebuiltItems: itemsAfter.filter((item, index) => item !== itemsBefore[index]).length,
      order: order(),
    }).toEqual({
      sameTracks: true,
      sameItems: true,
      rebuiltItems: 0,
      // The clip has NOT moved in the data yet — the preview lives in the machine.
      order: [['A', 0], ['B', 2], ['C', 4], ['D', 14]],
    });
    expect(idsBefore).toEqual(['A', 'B', 'C', 'D']);
  });

  it('one pointer move notifies the store at most once', () => {
    press('C', 4, 10);
    move(10);

    let notifications = 0;
    const unsubscribe = useTimelineStore.subscribe(() => {
      notifications += 1;
    });
    move(150);
    unsubscribe();

    expect(notifications).toBeLessThanOrEqual(1);
  });

  it('the preview still reaches the UI through the machine', () => {
    press('C', 4, 10);
    move(10);
    move(150); // +3s

    const preview = get().dragPreview;
    expect(preview && { itemId: preview.itemId, startTime: preview.startTime })
      .toEqual({ itemId: 'C', startTime: 7 });
    expect(get().isDragging).toBe(true);
  });

  it('a released drag commits its preview position in one history entry', () => {
    press('C', 4, 10);
    move(10);
    move(150);
    move(-1000); // far left → first slot
    release(-1000);

    expect({
      order: order(),
      entries: get()._historyService.getActionCount(),
      interacting: get().isInteracting,
      preview: get().dragPreview,
    }).toEqual({
      order: [['C', 0], ['A', 10], ['B', 12], ['D', 14]],
      entries: 1,
      interacting: false,
      preview: null,
    });
  });

  it('a cross-track release commits onto the lane the pointer names', () => {
    press('C', 4, 10);
    move(10);
    get().updateDrag({ type: 'POINTER_MOVE', clientX: 0, clientY: 0, deltaX: 150, targetTrackId: 'video-track-2' });
    expect(order()).toEqual([['A', 0], ['B', 2], ['C', 4], ['D', 14]]); // still no data write

    get().endDrag({ type: 'POINTER_UP', clientX: 0, clientY: 0, targetTrackId: 'video-track-2' });

    const target = get().tracks.find((track) => track.id === 'video-track-2')!;
    expect({
      source: order().map(([id]) => id),
      target: target.items.map((item) => [item.id, item.startTime]),
    }).toEqual({ source: ['A', 'B', 'D'], target: [['C', 0]] });
  });
});
