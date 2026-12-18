/**
 * setClipOpacity — orchestrated action for a clip's opacity from the timeline UI.
 *
 * Same shape as {@link setClipTransitionAction} (ONE history entry for the
 * whole batch) plus the three-channel gesture pattern of
 * {@link commitTrackVolumeAction} (live preview without history → one commit
 * that reverts to the pre-gesture value). Opacity is also written by the
 * editing agent (`set_clip_opacity`); this is the user's way to set it and to
 * see-and-revert that write.
 */

import type { TimelineStore } from '../useTimelineStore';
import { isEditLocked } from '../editLock';
import { canApplyCameraMotion } from '../../../playback/camera/eligibility';

const OPACITY_EPSILON = 1e-4;

function clampOpacity(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 1;
}

/**
 * Set every eligible item in `itemIds` to `opacity` as ONE undo step.
 *
 * Re-checks eligibility with the shared visual-clip predicate (locked tracks
 * and audio/subtitle clips refuse) and skips items already at the target, so a
 * redundant change never records an empty undo step. Refused while the agent
 * holds the external edit lock.
 *
 * @param get      Zustand get accessor.
 * @param itemIds  Target item ids.
 * @param opacity  Target opacity in [0, 1].
 * @returns whether any clip was changed.
 */
export function setClipOpacityAction(
  get: () => TimelineStore,
  itemIds: string[],
  opacity: number,
): boolean {
  if (!itemIds || itemIds.length === 0) return false;
  if (!Number.isFinite(opacity)) return false;

  const state = get();
  if (isEditLocked(state)) return false;
  const target = clampOpacity(opacity);

  const targets = itemIds.filter((id) => {
    const found = state._aggregate.findItem(id);
    if (!found) return false;
    if (!canApplyCameraMotion(found.item.toPlainObject(), found.track.toPlainObject())) return false;
    return Math.abs(found.item.opacity - target) > OPACITY_EPSILON;
  });
  if (targets.length === 0) return false;

  state.recordAction('UPDATE_ITEM', { itemIds: targets, kind: 'OPACITY' });
  targets.forEach((id) => get().updateItemOpacity(id, target));
  get().captureNextState();
  return true;
}

/**
 * Write a clip's opacity WITHOUT recording history (live preview while the
 * slider is dragged / keyboard-stepped). Refused while the agent holds the edit
 * lock. Callers MUST throttle (rAF) the call rate.
 */
export function setClipOpacityPreviewAction(
  get: () => TimelineStore,
  itemId: string,
  opacity: number,
): void {
  if (isEditLocked(get())) return;
  get().updateItemOpacity(itemId, clampOpacity(opacity));
}

/**
 * Commit a slider gesture as ONE undo entry that reverts to `preGestureOpacity`
 * (same pattern as `commitTrackVolumeAction`): restore the pre-gesture value
 * without history, then record the final value. A gesture the agent's edit lock
 * interrupted ends at the pre-gesture value with no history entry.
 */
export function commitClipOpacityAction(
  get: () => TimelineStore,
  itemId: string,
  preGestureOpacity: number,
  finalOpacity: number,
): void {
  get().updateItemOpacity(itemId, clampOpacity(preGestureOpacity));
  if (isEditLocked(get())) return;
  setClipOpacityAction(get, [itemId], finalOpacity);
}
