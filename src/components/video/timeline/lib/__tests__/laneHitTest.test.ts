/**
 * @vitest-environment node
 *
 * Fix B5 regression tests: the lane under the pointer is resolved by pure
 * arithmetic, so a whole drag never calls `document.elementFromPoint` (the
 * per-frame forced synchronous layout).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  readLaneGeometry,
  resolveLaneAt,
  updateSnapshotScroll,
  type LaneHitSnapshot,
} from '../laneHitTest';

/** Three rows: video 0–80, audio 80–160, subtitle 160–240 (content coordinates). */
function snapshot(overrides: Partial<LaneHitSnapshot> = {}): LaneHitSnapshot {
  return {
    lanes: [
      { trackId: 'video-track-1', top: 0, bottom: 80 },
      { trackId: 'audio-track-1', top: 80, bottom: 160 },
      { trackId: 'subtitle-track-1', top: 160, bottom: 240 },
    ],
    box: { left: 100, right: 900, top: 50, bottom: 650 },
    scrollTop: 0,
    ...overrides,
  };
}

describe('resolveLaneAt', () => {
  it('resolves the row under the pointer', () => {
    const hit = resolveLaneAt(400, 50 + 100, snapshot()); // content y=100 → second row
    expect(hit).toBe('audio-track-1');
  });

  it('treats the bottom edge as exclusive so adjacent rows never overlap', () => {
    const top = resolveLaneAt(400, 50 + 79, snapshot());
    const edge = resolveLaneAt(400, 50 + 80, snapshot());
    expect({ top, edge }).toEqual({
      top: 'video-track-1',
      edge: 'audio-track-1',
    });
  });

  it('returns null outside the container box or without rows', () => {
    const outsideLeft = resolveLaneAt(99, 150, snapshot());
    const outsideRight = resolveLaneAt(901, 150, snapshot());
    const aboveBox = resolveLaneAt(400, 49, snapshot());
    const noLanes = resolveLaneAt(400, 150, snapshot({ lanes: [] }));
    const noSnapshot = resolveLaneAt(400, 150, null);
    expect({ outsideLeft, outsideRight, aboveBox, noLanes, noSnapshot }).toEqual({
      outsideLeft: null,
      outsideRight: null,
      aboveBox: null,
      noLanes: null,
      noSnapshot: null,
    });
  });

  it('returns null below the container box even though the rows extend there', () => {
    // A release over the footer sits below the scroll container, but the row
    // rects still cover that y in content coordinates. elementFromPoint would
    // resolve it to the footer, never to a lane, so the arithmetic must refuse
    // it too — otherwise a drag released outside the lanes transfers the clip.
    const snap = snapshot({
      box: { left: 100, right: 900, top: 50, bottom: 200 },
    });
    const inside = resolveLaneAt(400, 50 + 100, snap);
    const below = resolveLaneAt(400, 50 + 200, snap);
    expect({ inside, below }).toEqual({ inside: 'audio-track-1', below: null });
  });

  it('still resolves the right row after scrolling, without re-reading layout', () => {
    const snap = snapshot({ scrollTop: 80 }); // already scrolled past row one
    const first = resolveLaneAt(400, 50 + 40, snap); // content y=120 → second row
    updateSnapshotScroll(snap, 0); // scrolled back to the top
    const second = resolveLaneAt(400, 50 + 40, snap); // content y=40 → first row
    expect({ first, second }).toEqual({
      first: 'audio-track-1',
      second: 'video-track-1',
    });
  });

  it('resolves a collapsed empty lane by its real height', () => {
    const snap = snapshot({
      lanes: [
        { trackId: 'video-track-1', top: 0, bottom: 80 },
        { trackId: 'image-track-1', top: 80, bottom: 100 }, // collapsed: 20px
        { trackId: 'audio-track-1', top: 100, bottom: 180 },
      ],
    });
    const folded = resolveLaneAt(400, 50 + 90, snap);
    const after = resolveLaneAt(400, 50 + 150, snap);
    expect({ folded, after }).toEqual({
      folded: 'image-track-1',
      after: 'audio-track-1',
    });
  });
});

/** Minimal DOM stub exposing only the two layout reads `readLaneGeometry` needs. */
function fakeScrollEl(rows: Array<{ id: string; top: number; height: number }>): HTMLElement {
  const scrollRect = { left: 100, right: 900, top: 50, bottom: 650 };
  return {
    scrollTop: 0,
    getBoundingClientRect: () => scrollRect,
    querySelectorAll: () =>
      rows.map((row) => ({
        getAttribute: (name: string) => (name === 'data-track-id' ? row.id : null),
        getBoundingClientRect: () => ({
          ...scrollRect,
          top: scrollRect.top + row.top,
          bottom: scrollRect.top + row.top + row.height,
        }),
      })),
  } as unknown as HTMLElement;
}

describe('readLaneGeometry', () => {
  it('converts rows to content coordinates and keeps the container box', () => {
    const snap = readLaneGeometry(
      fakeScrollEl([
        { id: 'video-track-1', top: 0, height: 80 },
        { id: 'audio-track-1', top: 80, height: 80 },
      ]),
    );
    expect(snap && { lanes: snap.lanes, box: snap.box }).toEqual({
      lanes: [
        { trackId: 'video-track-1', top: 0, bottom: 80 },
        { trackId: 'audio-track-1', top: 80, bottom: 160 },
      ],
      box: { left: 100, right: 900, top: 50, bottom: 650 },
    });
  });

  it('keeps content coordinates correct when already scrolled', () => {
    const el = fakeScrollEl([{ id: 'audio-track-1', top: 80, height: 80 }]);
    el.scrollTop = 80;
    const snap = readLaneGeometry(el)!;
    // Viewport top=130 (=50+80) maps to content y=160 (=80+80) → lower half of the row.
    expect(resolveLaneAt(400, 130, snap)).toBe('audio-track-1');
  });

  it('returns null without rows or without a container', () => {
    expect({
      noRows: readLaneGeometry(fakeScrollEl([])),
      noElement: readLaneGeometry(null),
    }).toEqual({ noRows: null, noElement: null });
  });
});

describe('a drag no longer flushes layout', () => {
  it('TimelinePanel never calls document.elementFromPoint', () => {
    const panel = readFileSync(
      resolve(__dirname, '../../TimelinePanel.tsx'),
      'utf-8',
    );
    // Allowed only in explanatory comments, never as a real call.
    expect(panel.includes('document.elementFromPoint')).toBe(false);
    expect(panel).toMatch(/readLaneGeometry\(trackScrollRef\.current\)/);
  });

  it('Track no longer subscribes to the global dragPreview (dead code)', () => {
    const track = readFileSync(resolve(__dirname, '../../Track.tsx'), 'utf-8');
    expect(track.includes('dragPreview')).toBe(false);
  });
});
