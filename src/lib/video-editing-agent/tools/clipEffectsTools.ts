import { Type, type Static, type TSchema } from '@mariozechner/pi-ai';
import type { AgentTool } from '@mariozechner/pi-agent-core';
import type {
  CameraEasing,
  CameraKeyframe,
  CameraKeyframeStop,
  CameraMotion,
  ClipTransition,
  UpdateClipEffectsOperation,
} from '@/types';
import { applyPreset, CAMERA_PRESETS, findPreset } from '@/components/video/playback/camera/cameraPresets';
import { expandStops } from '@/components/video/playback/camera/keyframes';
import {
  CAMERA_INTENSITY_RANGE,
  CAMERA_MAX_KEYFRAMES,
  CAMERA_RANGES,
  DEFAULT_KEYFRAME,
  KEYFRAME_EPSILON,
  MIN_WINDOW,
} from '@/components/video/playback/camera/types';
import { sanitizeCameraMotion } from '@/components/video/playback/camera/wire';
import type { ToolContext } from '../types';
import { findLockedTrackId, validateOperationTargets } from '../operationGuards';
import { findClipWithTrack } from '../clipEffectsOperation';
import { summarizeCameraMotion } from './cameraSummary';
import { toolErrorResponse, type ToolErrorResult } from './index';

/**
 * `clip_effects` category: parameter-type effects on clips already on the
 * timeline. Camera motion, fade/dissolve and opacity cost nothing to render —
 * preview and export read the same clip fields — so they are NOT Remotion
 * templates (effects_tools). Every tool ends in one `update_clip_effects`
 * operation per clip and puts the whole array in `result.operations`: a single
 * `updateTimeline` call is last-wins per toolCallId, which would drop every
 * clip but the last one.
 */

const MAX_CLIPS_PER_CALL = 12;
const CAMERA_EASINGS: readonly CameraEasing[] = ['linear', 'easeIn', 'easeOut', 'easeInOut'];
const TRANSITION_TYPES: readonly ClipTransition['type'][] = ['fade', 'dissolve'];
const THREE_D_KEYS: Array<keyof CameraKeyframe> = ['rotateX', 'rotateY', 'dolly'];

/** `presetId` values come from the preset table itself, never a hand copy. */
const PRESET_IDS = ['none', ...CAMERA_PRESETS.map(preset => preset.id), 'custom'];
/** Valid list for `unknown_camera_preset` — only real preset ids plus `'none'`. */
const REAL_PRESET_IDS = ['none', ...CAMERA_PRESETS.map(preset => preset.id)];

const MODE_VALUES = ['2d', '3d'] as const;

function literalUnion(values: readonly string[]): TSchema {
  return Type.Union(values.map(value => Type.Literal(value)));
}

/** One stop component's schema, bounds derived from `CAMERA_RANGES` (no hand numbers). */
const STOP_COMPONENT_SCHEMAS: Record<string, TSchema> = Object.fromEntries(
  (Object.entries(CAMERA_RANGES) as Array<[keyof CameraKeyframe, { min: number; max: number }]>)
    .map(([key, range]) => [
      key,
      Type.Optional(Type.Number({ minimum: range.min, maximum: range.max })),
    ]),
);

const keyframeStopSchema = Type.Object({
  at: Type.Number({ minimum: 0, maximum: 1 }),
  easing: Type.Optional(Type.Unsafe<CameraEasing>({
    ...literalUnion(CAMERA_EASINGS),
  })),
  ...STOP_COMPONENT_SCHEMAS,
}, { additionalProperties: false });

const cameraParameters = Type.Object({
  clipIds: Type.Array(Type.String(), {
    minItems: 1,
    maxItems: MAX_CLIPS_PER_CALL,
    description: 'IDs of the video/image clips (from get_timeline) to move the camera on.',
  }),
  presetId: Type.Unsafe<string>({
    ...literalUnion(PRESET_IDS),
    description: 'Camera move; "none" clears; "custom" + keyframes = curve.',
  }),
  intensity: Type.Optional(Type.Number({
    minimum: CAMERA_INTENSITY_RANGE.min,
    maximum: CAMERA_INTENSITY_RANGE.max,
    description: 'Strength multiplier 0-2 (default 1; 0 holds the start frame).',
  })),
  easing: Type.Optional(Type.Unsafe<CameraEasing>({
    ...literalUnion(CAMERA_EASINGS),
    description: 'Speed curve (default easeInOut).',
  })),
  startOffset: Type.Optional(Type.Number({
    minimum: 0,
    description: 'Motion window start in clip seconds (e.g. hold 1s then push: 1).',
  })),
  duration: Type.Optional(Type.Number({
    minimum: MIN_WINDOW,
    description: 'Motion window length in seconds; omit for the rest of the clip.',
  })),
  mode: Type.Optional(Type.Unsafe<'2d' | '3d'>({
    ...literalUnion(MODE_VALUES),
    description: 'Only with keyframes or to override the preset mode.',
  })),
  keyframes: Type.Optional(Type.Array(keyframeStopSchema, {
    minItems: 2,
    maxItems: CAMERA_MAX_KEYFRAMES,
    description: 'Custom curve stops; replaces start/end; at is 0..1 in the window.',
  })),
}, { additionalProperties: false });

const transitionSchema = Type.Union([
  Type.Object({
    type: Type.Unsafe<ClipTransition['type']>(literalUnion(TRANSITION_TYPES)),
    duration: Type.Number({ description: 'Seconds, > 0; capped at half of each clip.' }),
  }, { additionalProperties: false }),
  Type.Null(),
], { description: 'Object to set, null to clear, omit to leave unchanged.' });

const transitionParameters = Type.Object({
  clipIds: Type.Array(Type.String(), {
    minItems: 1,
    maxItems: MAX_CLIPS_PER_CALL,
    description: 'IDs of the video/image clips (from get_timeline) to fade in/out.',
  }),
  transitionIn: Type.Optional(transitionSchema),
  transitionOut: Type.Optional(transitionSchema),
}, { additionalProperties: false });

const opacityParameters = Type.Object({
  clipIds: Type.Array(Type.String(), {
    minItems: 1,
    maxItems: MAX_CLIPS_PER_CALL,
    description: 'IDs of the video/image clips (from get_timeline) to change opacity on.',
  }),
  opacity: Type.Number({
    minimum: 0,
    maximum: 1,
    description: 'Clip opacity 0..1: 1 = opaque (default), 0.5 = half-transparent overlay, 0 = hidden picture (audio still plays).',
  }),
}, { additionalProperties: false });

type CameraParams = Static<typeof cameraParameters>;
type TransitionParams = Static<typeof transitionParameters>;
type OpacityParams = Static<typeof opacityParameters>;
type KeyframeStopInput = Partial<CameraKeyframeStop> & { at: number };
type KeyframeComponentInput = Partial<CameraKeyframe>;

interface Refusal { clipId: string; reason: string }

const REFUSAL_TEXT: Record<string, string> = {
  'clip-not-found': 'clip not found on the timeline',
  'track-not-found': 'track not found',
  'target-track-missing': 'only clips on a video track can take clip effects',
  'invalid-time': 'invalid effect values',
  'locked-track': 'the track is locked; ask the user to unlock it',
};

function textResponse(result: object) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(result) }], details: result };
}

/**
 * Every clip_effects refusal carries the class at the top level AND under
 * `error_details.failure_class` — `agent.ts` reads only the nested one, and a
 * one-step self-correction must not count toward the circuit breaker.
 */
function refusalEnvelope(
  failureClass: 'user_input' | 'validation',
  payload: { error_code: string; error: string; next_step?: string },
) {
  return toolErrorResponse({
    success: false,
    ...payload,
    failureClass,
    error_details: { failure_class: failureClass, retryable: false },
  });
}

/**
 * Check every operation against the live timeline with the SAME guards the
 * server mirror and the browser applier run, so nothing is applied when any
 * clip would be refused (all-or-nothing, like the client batch).
 */
function findRefusals(context: ToolContext, operations: UpdateClipEffectsOperation[]): Refusal[] {
  const refusals: Refusal[] = [];
  for (const operation of operations) {
    const validation = validateOperationTargets(context.timelineState, operation);
    if (!validation.ok) {
      refusals.push({ clipId: operation.clipId, reason: REFUSAL_TEXT[validation.reason] ?? validation.reason });
      continue;
    }
    if (findLockedTrackId(context.timelineState, operation) !== null) {
      refusals.push({ clipId: operation.clipId, reason: REFUSAL_TEXT['locked-track'] });
    }
  }
  return refusals;
}

/** Apply the checked operations to the local mirror; the batch rides in `result.operations`. */
function commit(
  context: ToolContext,
  toolCallId: string,
  operations: UpdateClipEffectsOperation[],
): ToolErrorResult | null {
  for (const operation of operations) {
    const receipt = context.updateTimeline(toolCallId, operation);
    if (receipt && !receipt.applied) {
      return refusalEnvelope('validation', {
        error_code: 'clip_effects_apply_refused',
        error: `The timeline refused the change to ${operation.clipId} (${receipt.reason}). Call get_timeline and retry.`,
      }).details;
    }
  }
  return null;
}

function refusalResponse(refusals: Refusal[]) {
  return refusalEnvelope('user_input', {
    error_code: 'clip_effects_refused',
    error: `No clip was changed: ${refusals.map(item => `${item.clipId} (${item.reason})`).join('; ')}.`,
    next_step: 'Fix or drop the listed clips (get_timeline shows ids, track types and locks), then call again.',
  });
}

/** True when any stop carries a non-zero 3D component (drives the mode default). */
function hasNonZero3d(stops: readonly KeyframeComponentInput[] | undefined): boolean {
  if (!stops || stops.length === 0) return false;
  return stops.some(stop => THREE_D_KEYS.some(key => {
    const value = stop[key];
    return typeof value === 'number' && Math.abs(value) > KEYFRAME_EPSILON;
  }));
}

function stopInputs(params: CameraParams): KeyframeStopInput[] | undefined {
  return params.keyframes as unknown as KeyframeStopInput[] | undefined;
}

/** Runtime re-check of the window fields (the schema already enforces the same bounds). */
function windowProblem(params: CameraParams): string | null {
  if (params.startOffset !== undefined
    && (!Number.isFinite(params.startOffset) || params.startOffset < 0)) {
    return 'startOffset must be a finite number of seconds >= 0.';
  }
  if (params.duration !== undefined
    && (!Number.isFinite(params.duration) || params.duration < MIN_WINDOW)) {
    return `duration must be a finite number of seconds >= ${MIN_WINDOW}.`;
  }
  return null;
}

/** Build a custom-curve motion through the single write gate (`sanitizeCameraMotion`). */
function buildCustomMotion(params: CameraParams, mode: '2d' | '3d'): CameraMotion | undefined {
  const raw = {
    version: 1,
    mode,
    presetId: 'custom',
    intensity: params.intensity ?? 1,
    easing: params.easing ?? 'easeInOut',
    startOffset: params.startOffset,
    duration: params.duration,
    start: { ...DEFAULT_KEYFRAME },
    end: { ...DEFAULT_KEYFRAME },
    keyframes: params.keyframes,
  };
  return sanitizeCameraMotion(raw);
}

/** Build a preset motion with optional intensity/easing/window overrides. */
function buildPresetMotion(params: CameraParams, presetId: string, mode: '2d' | '3d'): CameraMotion | undefined {
  const motion = applyPreset(presetId, mode);
  motion.mode = mode;
  if (params.intensity !== undefined) motion.intensity = params.intensity;
  if (params.easing !== undefined) motion.easing = params.easing;
  if (params.startOffset !== undefined) motion.startOffset = params.startOffset;
  if (params.duration !== undefined) motion.duration = params.duration;
  return sanitizeCameraMotion(motion);
}

interface MotionError { error_code: string; error: string }

type MotionDecision =
  | { ok: true; motion: CameraMotion | null; usedKeyframes: boolean; zeroed3d: boolean }
  | { ok: false; error: MotionError };

/**
 * Decision table (§2.2.2), fixed order: none → custom → findPreset → unknown.
 * `mode` has ONE rule: explicit mode → non-zero 3D stop → preset mode → '2d'.
 */
function decideCameraMotion(params: CameraParams): MotionDecision {
  const windowIssue = windowProblem(params);
  if (windowIssue) {
    return { ok: false, error: { error_code: 'invalid_camera_motion', error: windowIssue } };
  }
  if (params.presetId === 'none') {
    const extra = params.keyframes !== undefined || params.startOffset !== undefined
      || params.duration !== undefined || params.mode !== undefined;
    if (extra) {
      return { ok: false, error: {
        error_code: 'invalid_camera_motion',
        error: 'presetId "none" clears the motion; do not send keyframes/startOffset/duration/mode with it. To clear and also set a mode, call set_camera_motion again without mode.',
      } };
    }
    return { ok: true, motion: null, usedKeyframes: false, zeroed3d: false };
  }
  const stops = stopInputs(params);
  const hasCurve = params.keyframes !== undefined;
  if (params.presetId === 'custom') {
    if (!hasCurve) {
      return { ok: false, error: {
        error_code: 'invalid_camera_motion',
        error: 'presetId "custom" requires keyframes (2-8 stops).',
      } };
    }
    const mode: '2d' | '3d' = params.mode ?? (hasNonZero3d(stops) ? '3d' : '2d');
    const motion = buildCustomMotion(params, mode);
    if (!motion) {
      return { ok: false, error: { error_code: 'invalid_camera_motion', error: 'Camera motion could not be built.' } };
    }
    return { ok: true, motion, usedKeyframes: true, zeroed3d: mode === '2d' && hasNonZero3d(stops) };
  }
  const preset = findPreset(params.presetId);
  if (!preset) {
    return { ok: false, error: {
      error_code: 'unknown_camera_preset',
      error: `Unknown presetId "${params.presetId}". Valid: ${REAL_PRESET_IDS.join(', ')}.`,
    } };
  }
  if (hasCurve) {
    const mode: '2d' | '3d' = params.mode ?? (hasNonZero3d(stops) ? '3d' : preset.mode);
    const motion = buildCustomMotion(params, mode);
    if (!motion) {
      return { ok: false, error: { error_code: 'invalid_camera_motion', error: 'Camera motion could not be built.' } };
    }
    return { ok: true, motion, usedKeyframes: true, zeroed3d: mode === '2d' && hasNonZero3d(stops) };
  }
  const mode: '2d' | '3d' = params.mode ?? preset.mode;
  const motion = buildPresetMotion(params, preset.id, mode);
  if (!motion) {
    return { ok: false, error: { error_code: 'invalid_camera_motion', error: 'Camera motion could not be built.' } };
  }
  const zeroed3d = mode === '2d' && preset.mode === '3d'
    && hasNonZero3d([preset.start ?? {}, preset.end ?? {}] as KeyframeComponentInput[]);
  return { ok: true, motion, usedKeyframes: false, zeroed3d };
}

interface WindowClamp {
  motion: CameraMotion;
  clamped: boolean;
  startOffset: number;
  duration: number;
}

/** Window seconds are kept at microsecond precision so 3 − 2.8 reads 0.2, not 0.20000000000000018. */
function roundSeconds(value: number): number {
  return Math.floor(value * 1e6 + 0.5) / 1e6;
}

/**
 * Per-clip window clamp (§2.2.2 step 5): clips in one call have different
 * durations, so the same requested window can be legal on one and too long on
 * another. `duration` is only clamped when the caller gave one explicitly —
 * otherwise it stays undefined so `resolveWindow` uses each clip's remainder.
 */
function clampWindowForClip(motion: CameraMotion, clipDuration: number): WindowClamp {
  const maxStart = Math.max(0, clipDuration - MIN_WINDOW);
  const startOffset = roundSeconds(motion.startOffset !== undefined
    ? Math.min(Math.max(motion.startOffset, 0), maxStart)
    : 0);
  const remaining = Math.max(MIN_WINDOW, clipDuration - startOffset);
  const duration = motion.duration !== undefined
    ? roundSeconds(Math.min(Math.max(motion.duration, MIN_WINDOW), remaining))
    : roundSeconds(remaining);
  const clamped = (motion.startOffset !== undefined && Math.abs(startOffset - motion.startOffset) > 1e-9)
    || (motion.duration !== undefined && Math.abs(duration - motion.duration) > 1e-9);
  const next: CameraMotion = { ...motion };
  if (motion.startOffset !== undefined) next.startOffset = startOffset;
  if (motion.duration !== undefined) next.duration = duration;
  return { motion: next, clamped, startOffset, duration };
}

interface WindowPlan {
  operations: UpdateClipEffectsOperation[];
  clampedNotes: string[];
}

function planWindowOperations(
  context: ToolContext,
  clipIds: string[],
  motion: CameraMotion,
): WindowPlan {
  const plan: WindowPlan = { operations: [], clampedNotes: [] };
  for (const clipId of clipIds) {
    const clipDuration = findClipWithTrack(context.timelineState, clipId)?.item.duration ?? 0;
    const clamp = clampWindowForClip(motion, clipDuration);
    plan.operations.push({ type: 'update_clip_effects', clipId, cameraMotion: clamp.motion });
    if (clamp.clamped) {
      plan.clampedNotes.push(`${clipId} startOffset=${clamp.startOffset} duration=${clamp.duration}`);
    }
  }
  return plan;
}

function createSetCameraMotionTool(context: ToolContext): AgentTool<typeof cameraParameters> {
  return {
    name: 'set_camera_motion',
    label: 'Set Camera Motion',
    description:
      'Instant, no render: give up to 12 existing video/image clips a camera move (push, pull, pan, 3D orbit/dolly/tilt). ' +
      'Optional startOffset/duration (motion window in clip seconds, e.g. hold 1s then push) and keyframes (2-8 custom stops; presetId "custom") for curves. ' +
      'presetId "none" clears it. All-or-nothing: if any clip is refused (missing, locked, audio/subtitle) none changes. ' +
      'Does not move or resize clips. Do it after the cut is final and after apply_effect.',
    parameters: cameraParameters,

    execute: async (toolCallId: string, params: CameraParams) => {
      const clipIds = Array.from(new Set(params.clipIds));
      const decision = decideCameraMotion(params);
      if (!decision.ok) {
        return refusalEnvelope('user_input', decision.error);
      }
      const cameraMotion = decision.motion;
      let operations: UpdateClipEffectsOperation[];
      const notes: string[] = [];
      if (cameraMotion === null) {
        operations = clipIds.map((clipId): UpdateClipEffectsOperation =>
          ({ type: 'update_clip_effects', clipId, cameraMotion: null }));
      } else {
        const plan = planWindowOperations(context, clipIds, cameraMotion);
        operations = plan.operations;
        if (plan.clampedNotes.length > 0) {
          notes.push(`Window clamped: ${plan.clampedNotes.join('; ')}.`);
        }
        if (decision.zeroed3d) notes.push('3D components were zeroed by mode "2d".');
      }

      const refusals = findRefusals(context, operations);
      if (refusals.length > 0) return refusalResponse(refusals);
      const failure = commit(context, toolCallId, operations);
      if (failure) return toolErrorResponse(failure);

      const message = cameraMotion === null
        ? `Camera move cleared on ${clipIds.length} clip(s).`
        : decision.usedKeyframes
          ? `Custom camera curve (${expandStops(cameraMotion).length} stops) set on ${clipIds.length} clip(s); presetId is stored as "custom".`
          : `Camera move "${params.presetId}" set on ${clipIds.length} clip(s); preview and export both use it.`;

      return textResponse({
        success: true,
        operations,
        clips: clipIds.map(id => ({ id, name: findClipWithTrack(context.timelineState, id)?.item.name })),
        camera: cameraMotion ? summarizeCameraMotion(cameraMotion) : 'cleared',
        ...(notes.length > 0 ? { note: notes.join(' ') } : {}),
        message,
      });
    },
  };
}

/** Transition capped to half the clip, as the export (`_effective_transition_duration`) does. */
function clampTransition(transition: ClipTransition | null | undefined, clipDuration: number) {
  if (!transition) return { value: transition, clamped: false };
  const cap = clipDuration / 2;
  const duration = Math.min(transition.duration, cap);
  return {
    value: { type: transition.type, duration } satisfies ClipTransition,
    clamped: duration < transition.duration,
  };
}

interface TransitionPlan {
  operations: UpdateClipEffectsOperation[];
  clampedClipIds: string[];
}

/**
 * One operation per clip. The cap is half of EACH clip's own duration, so it is
 * computed per clip; a clip that is not on the timeline gets no cap here and is
 * rejected by `findRefusals` before anything is built into a result.
 */
function planTransitions(context: ToolContext, clipIds: string[], params: TransitionParams): TransitionPlan {
  const plan: TransitionPlan = { operations: [], clampedClipIds: [] };
  for (const clipId of clipIds) {
    const duration = findClipWithTrack(context.timelineState, clipId)?.item.duration ?? 0;
    const transitionIn = clampTransition(params.transitionIn, duration);
    const transitionOut = clampTransition(params.transitionOut, duration);
    plan.operations.push({
      type: 'update_clip_effects',
      clipId,
      ...(transitionIn.value !== undefined ? { transitionIn: transitionIn.value } : {}),
      ...(transitionOut.value !== undefined ? { transitionOut: transitionOut.value } : {}),
    });
    if (transitionIn.clamped || transitionOut.clamped) plan.clampedClipIds.push(clipId);
  }
  return plan;
}

function describeTransition(value: ClipTransition | null | undefined) {
  return value === undefined ? 'unchanged' : (value ?? 'cleared');
}

function createSetClipTransitionTool(context: ToolContext): AgentTool<typeof transitionParameters> {
  return {
    name: 'set_clip_transition',
    label: 'Set Clip Transition',
    description:
      'Instant, no render: fade or dissolve up to 12 existing video/image clips in and/or out in one call ' +
      '(transitionIn / transitionOut = {type: fade|dissolve, duration}; null clears; omitted stays; the same values apply to every clip). ' +
      'Both types ramp only the alpha of the clip itself at its start/end: neighbours on the same track never overlap, so this is NOT a cross-dissolve between two clips. ' +
      'Duration is capped at half of each clip. All-or-nothing: if any clip is refused (missing, locked, audio/subtitle) none changes.',
    parameters: transitionParameters,

    execute: async (toolCallId: string, params: TransitionParams) => {
      if (params.transitionIn === undefined && params.transitionOut === undefined) {
        return refusalEnvelope('user_input', {
          error_code: 'clip_effects_empty',
          error: 'Give transitionIn and/or transitionOut ({type, duration} to set, null to clear).',
        });
      }
      const clipIds = Array.from(new Set(params.clipIds));
      const { operations, clampedClipIds } = planTransitions(context, clipIds, params);

      const refusals = findRefusals(context, operations);
      if (refusals.length > 0) return refusalResponse(refusals);
      const failure = commit(context, toolCallId, operations);
      if (failure) return toolErrorResponse(failure);

      return textResponse({
        success: true,
        operations,
        clips: clipIds.map(id => {
          const found = findClipWithTrack(context.timelineState, id);
          return { id, name: found?.item.name, duration: found?.item.duration };
        }),
        transitionIn: describeTransition(params.transitionIn),
        transitionOut: describeTransition(params.transitionOut),
        ...(clampedClipIds.length > 0
          ? { note: `Duration was capped at half the clip length on: ${clampedClipIds.join(', ')}.` } : {}),
      });
    },
  };
}

function createSetClipOpacityTool(context: ToolContext): AgentTool<typeof opacityParameters> {
  return {
    name: 'set_clip_opacity',
    label: 'Set Clip Opacity',
    description:
      'Instant, no render: set the opacity of up to 12 existing video/image clips (0..1; 1 = opaque, 0.5 = see-through overlay for double-exposure, 0 = hidden picture; audio still plays). ' +
      'Opacity multiplies with fade/dissolve transitions. ' +
      'All-or-nothing: if any clip is refused (missing, locked, audio/subtitle) none changes. Does not move or resize clips.',
    parameters: opacityParameters,

    execute: async (toolCallId: string, params: OpacityParams) => {
      const opacity = params.opacity;
      if (typeof opacity !== 'number' || !Number.isFinite(opacity) || opacity < 0 || opacity > 1) {
        return refusalEnvelope('user_input', {
          error_code: 'invalid_clip_opacity',
          error: 'opacity must be a number between 0 and 1.',
        });
      }
      const clipIds = Array.from(new Set(params.clipIds));
      const operations = clipIds.map((clipId): UpdateClipEffectsOperation =>
        ({ type: 'update_clip_effects', clipId, opacity }));

      const refusals = findRefusals(context, operations);
      if (refusals.length > 0) return refusalResponse(refusals);
      const failure = commit(context, toolCallId, operations);
      if (failure) return toolErrorResponse(failure);

      return textResponse({
        success: true,
        operations,
        clips: clipIds.map(id => ({ id, name: findClipWithTrack(context.timelineState, id)?.item.name })),
        opacity,
        message: `Opacity ${opacity} set on ${clipIds.length} clip(s); preview and export both use it.`,
      });
    },
  };
}

/** The three `clip_effects` tools. */
export function createClipEffectsTools(context: ToolContext) {
  return [
    createSetCameraMotionTool(context),
    createSetClipTransitionTool(context),
    createSetClipOpacityTool(context),
  ];
}
