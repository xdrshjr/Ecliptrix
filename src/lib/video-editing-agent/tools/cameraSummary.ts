/**
 * cameraSummary — the compact, model-facing summary of a `CameraMotion`.
 *
 * Shared by `get_timeline` (describeCameraMotion) and the `set_camera_motion`
 * receipt's `camera` field (agent-clip-motion-opacity §2.2.3 / §2.4), so both
 * surfaces always say the same thing.
 *
 * Kept in its own tiny module so `clipEffectsTools.ts` does not import
 * `getTimeline.ts` (which pulls in `ItemPlacementService` and the whole
 * query-side dependency graph).
 *
 * Pure: no React, DOM or store access.
 */

import type { CameraMotion } from '@/types';
import { expandStops, hasKeyframeCurve } from '@/components/video/playback/camera/keyframes';
import {
  DEFAULT_KEYFRAME,
  KEYFRAME_EPSILON,
  type CameraEasing,
  type CameraKeyframe,
  type CameraKeyframeStop,
  type CameraMotionMode,
} from '@/components/video/playback/camera/types';

export interface CameraMotionSummary {
  presetId: string;
  mode: CameraMotionMode;
  intensity: number;
  easing: CameraEasing;
  startOffset?: number;
  duration?: number;
  keyframeCount?: number;
  keyframes?: Array<Record<string, number | string>>;
}

/** A stop reduced to `at` + non-default framing components + its segment easing. */
export function compactStop(stop: CameraKeyframeStop): Record<string, number | string> {
  const out: Record<string, number | string> = { at: stop.at };
  if (stop.easing) out.easing = stop.easing;
  for (const key of Object.keys(DEFAULT_KEYFRAME) as Array<keyof CameraKeyframe>) {
    if (Math.abs(stop[key] - DEFAULT_KEYFRAME[key]) > KEYFRAME_EPSILON) out[key] = stop[key];
  }
  return out;
}

/**
 * Compact summary of a motion: scalars always, `startOffset` only when set and
 * non-zero, `duration` only when explicitly stored, and `keyframeCount` +
 * `keyframes` only for a real curve (> 2 stops; a 2-stop mirror was already
 * dropped by `normalizeCameraKeyframes`, D38).
 */
export function summarizeCameraMotion(motion: CameraMotion): CameraMotionSummary {
  const stops = expandStops(motion);
  return {
    presetId: motion.presetId,
    mode: motion.mode,
    intensity: motion.intensity,
    easing: motion.easing,
    ...(motion.startOffset !== undefined && motion.startOffset !== 0
      ? { startOffset: motion.startOffset }
      : {}),
    ...(motion.duration !== undefined ? { duration: motion.duration } : {}),
    ...(hasKeyframeCurve(motion)
      ? { keyframeCount: stops.length, keyframes: motion.keyframes!.map(compactStop) }
      : {}),
  };
}
