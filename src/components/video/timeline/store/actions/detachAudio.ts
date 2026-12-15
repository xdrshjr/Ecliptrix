/**
 * detachAudio — Orchestrated action for audio detach (音画分离, spec 01 §2.4).
 *
 * The has-audio decision lives here (NOT in the pure domain): the caller
 * passes the live material's audio-stream signal, and the action no-ops
 * without recording history when the clip cannot be detached. Otherwise it
 * records a 'DETACH_AUDIO' entry, runs the domain detach, autoOrganizes, and
 * schedules the after-snapshot capture so undo/redo treat it atomically.
 */

import type { TimelineStore } from '../useTimelineStore';
import { isEditLocked } from '../editLock';
import type { MaterialType } from '../../domain';

/**
 * Audio-stream signal pulled from the live MaterialItem by the caller. Kept
 * minimal so the action stays decoupled from the full material interface.
 */
export interface DetachAudioMaterialInfo {
  type: MaterialType;
  /**
   * Whether the source media carries an audio stream. `undefined` means
   * "unknown" — treated as detachable for video materials, since most videos
   * carry audio and a redundant silent audio item is harmless. An explicit
   * `false` (e.g. ffprobe found no audio stream) blocks the detach.
   */
  hasAudio?: boolean;
}

/** Why a detach request did not create an audio item (UI maps each to a warning). */
export type DetachAudioFailureReason =
  | 'no-material-audio'
  | 'edit-locked'
  | 'not-found'
  | 'not-eligible'
  | 'track-locked'
  | 'domain-rejected';

/** Structured result of detachAudioAction so callers can give visible feedback. */
export type DetachAudioOutcome =
  | { ok: true; audioItemId: string; targetTrackId: string }
  | { ok: false; reason: DetachAudioFailureReason };

/**
 * Whether a clip is eligible for audio detach given its material info. Only
 * video materials with a (possibly unknown) audio stream qualify.
 */
function canDetachAudio(material: DetachAudioMaterialInfo): boolean {
  return material.type === 'video' && material.hasAudio !== false;
}

/**
 * Detach a video item's embedded audio into an independent audio-track item.
 *
 * @param get       Zustand get accessor.
 * @param itemId    The video item to detach audio from.
 * @param material  Live material audio-stream info for the has-audio gate.
 * @returns Structured outcome; failures never leave an open history entry.
 */
export function detachAudioAction(
  get: () => TimelineStore,
  itemId: string,
  material: DetachAudioMaterialInfo,
): DetachAudioOutcome {
  if (!canDetachAudio(material)) {
    return { ok: false, reason: 'no-material-audio' };
  }

  const state = get();
  if (isEditLocked(state)) return { ok: false, reason: 'edit-locked' };
  const found = state._aggregate.findItem(itemId);
  if (!found) return { ok: false, reason: 'not-found' };
  // Pre-flight the domain no-op conditions so we never record an empty entry.
  // Image-derived stills also have item.type === 'video', so exclude them here
  // (the menu filter at TimelineItem.tsx:833 is UI-only and not a guarantee).
  if (
    found.item.type !== 'video' ||
    found.item.originalMaterialType === 'image' ||
    found.item.audioDetached === true
  ) {
    return { ok: false, reason: 'not-eligible' };
  }
  // Pre-flight the locked source track so we never record an empty entry:
  // the domain would throw TrackLockedError and the slice would return null.
  if (found.track.isLocked) return { ok: false, reason: 'track-locked' };

  state.recordAction('DETACH_AUDIO', { itemId });

  const result = state.detachAudio(itemId);
  if (!result) {
    // Defensive: domain rejected after pre-flight — withdraw the open history
    // entry (restores the redo branch the add truncated) so undo stays clean.
    state.rollbackLastAction();
    return { ok: false, reason: 'domain-rejected' };
  }

  get().autoOrganize();

  get().captureNextState();
  return {
    ok: true,
    audioItemId: result.audioItemId,
    targetTrackId: result.targetTrackId,
  };
}
