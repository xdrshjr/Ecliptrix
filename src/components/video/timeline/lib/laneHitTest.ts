/**
 * laneHitTest — which lane is the pointer over, during a drag (fix B5).
 *
 * Every POINTER_MOVE used to answer that with `document.elementFromPoint`,
 * which forces the browser to flush pending style and layout before it can
 * hit-test, so each frame added a synchronous layout on top of the frame's
 * React work. Here the rows are measured ONCE when the gesture starts and
 * every later hit test is arithmetic: zero forced layouts for the whole drag.
 *
 * Geometry is kept in CONTENT coordinates (relative to the scrollable content
 * origin), so scrolling only rewrites `scrollTop` and never invalidates the
 * rows already collected.
 */

/** A lane row's vertical extent, in content coordinates. */
export interface LaneRect {
  trackId: string;
  /** Inclusive top edge (px, content coordinates). */
  top: number;
  /** Exclusive bottom edge (px, content coordinates). */
  bottom: number;
}

/** The scroll container's box in the viewport, used to turn clientX/clientY into content coordinates. */
export interface ViewportBox {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** The hit-test snapshot fixed for one drag gesture. */
export interface LaneHitSnapshot {
  lanes: LaneRect[];
  box: ViewportBox;
  /** The container's scrollTop when captured; the scroll listener updates it in place. */
  scrollTop: number;
}

/**
 * Resolve which lane row the viewport point (clientX, clientY) is over.
 *
 * Deliberately mirrors the old `elementFromPoint` + `closest('[data-track-id]')`
 * semantics: null when the pointer is outside the container's box at all (a
 * release over the toolbar below the lanes is not a lane), and null when it is
 * inside the box but between/after the rows. Horizontal position is not
 * narrowed to the content column, because a row spans the full width including
 * its sticky header — in the old implementation the header resolved to the
 * same lane.
 */
export function resolveLaneAt(
  clientX: number,
  clientY: number,
  snapshot: LaneHitSnapshot | null,
): string | null {
  if (!snapshot) return null;
  const { lanes, box, scrollTop } = snapshot;
  if (clientX < box.left || clientX > box.right) return null;
  // The box check is load-bearing on both edges: rows scrolled out of view sit
  // outside `[top, bottom]`, and without it a release over the footer would
  // resolve to a lane the user cannot even see.
  if (clientY < box.top || clientY > box.bottom) return null;
  const contentY = clientY - box.top + scrollTop;
  for (const lane of lanes) {
    if (contentY >= lane.top && contentY < lane.bottom) return lane.trackId;
  }
  return null;
}

/**
 * Capture the geometry snapshot at gesture start. Layout is read once, here,
 * and every later hit test reuses it (`updateSnapshotScroll` keeps the scroll
 * offset current).
 *
 * Row height is the element's real height, so a collapsed empty lane
 * (`EmptyTrackStrip`) is covered without a separate copy of its height.
 */
export function readLaneGeometry(scrollEl: HTMLElement | null): LaneHitSnapshot | null {
  if (!scrollEl) return null;
  const scrollRect = scrollEl.getBoundingClientRect();
  const scrollTop = scrollEl.scrollTop;
  const lanes = Array.from(
    scrollEl.querySelectorAll<HTMLElement>('[data-track-id]'),
  ).map((el) => {
    // Both edges are taken relative to the container box, so any content
    // padding above the first row is included for free.
    const rect = el.getBoundingClientRect();
    return {
      trackId: el.getAttribute('data-track-id') as string,
      top: rect.top - scrollRect.top + scrollTop,
      bottom: rect.bottom - scrollRect.top + scrollTop,
    };
  });
  if (lanes.length === 0) return null;
  return {
    lanes,
    box: {
      left: scrollRect.left,
      right: scrollRect.right,
      top: scrollRect.top,
      bottom: scrollRect.bottom,
    },
    scrollTop,
  };
}

/** Keep the snapshot's scrollTop current after a scroll, without re-reading layout. */
export function updateSnapshotScroll(snapshot: LaneHitSnapshot | null, scrollTop: number): void {
  if (snapshot) snapshot.scrollTop = scrollTop;
}
