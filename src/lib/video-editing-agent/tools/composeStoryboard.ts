import { Type, type Static } from '@mariozechner/pi-ai';
import type { AgentTool } from '@mariozechner/pi-agent-core';
import type { ToolContext, TimelineOperation } from '../types';
import type { MaterialItem, Track } from '@/types';
import {
  findTrack,
  getDefaultTrackForType,
  getTrackEndTime,
  generateClipId,
  materialTrackMismatchError,
  toAgentClipMaterial,
  toolErrorResponse,
  applyTimelineOrRefuse,
  timelineApplyRefusal,
  checkTrackDurationConstraint,
  formatDurationWarning,
  runOverlapPostCheck,
  formatOverlapWarning,
} from './index';
import { findLockedTrackId, validateOperationTargets } from '../operationGuards';
import { checkStillGuard, STILL_NEEDS_CONVERSION, type StillGuardRejection } from './stillGuard';

// ---------------------------------------------------------------------------
// Parameters
// ---------------------------------------------------------------------------

const parameters = Type.Object({
  storyboard_id: Type.String({ description: 'The storyboard pack ID whose videos to compose onto the timeline.' }),
  video_materials: Type.Array(
    Type.Object({
      scene_id: Type.String({ description: 'Storyboard scene ID' }),
      material_id: Type.String({ description: 'Material ID in the library for this scene' }),
    }),
    { description: 'Mapping of storyboard scene IDs to their video material IDs in the library.' },
  ),
  include_transitions: Type.Optional(
    Type.Boolean({
      description:
        'Accepted for compatibility and has no effect: clips on a video track sit end to end, ' +
        'so no gap or transition is inserted between scenes.',
    }),
  ),
});

type Params = Static<typeof parameters>;

/** A scene the tool could not place, reported back to the model. */
interface SkippedScene {
  scene_id: string;
  material_id: string;
  reason: string;
  /** Present when the still-image guard refused the scene. */
  error_code?: typeof STILL_NEEDS_CONVERSION;
  next_step?: StillGuardRejection['next_step'];
}

/** Target track; `isNew` tracks join the timeline only once a clip is accepted. */
interface StoryboardTrack {
  track: Track;
  isNew: boolean;
}

function resolveStoryboardTrack(context: ToolContext): StoryboardTrack {
  const existingId = getDefaultTrackForType(context.timelineState, 'video');
  const existing = existingId ? findTrack(context.timelineState, existingId) : undefined;
  if (existing) return { track: existing, isNew: false };
  return {
    isNew: true,
    track: {
      id: `video-track-auto-${Date.now()}`,
      name: 'Video Track',
      type: 'video',
      height: 80,
      isLocked: false,
      isMuted: false,
      isVisible: true,
      volume: 100,
      order: context.timelineState.tracks.length,
      items: [],
    },
  };
}

function buildSceneOperation(material: MaterialItem, trackId: string, startTime: number): TimelineOperation {
  const duration = material.duration || 5;
  return {
    type: 'add_clip',
    clip: {
      id: generateClipId(),
      materialId: material.id,
      trackId,
      startTime,
      duration,
      clipStart: 0,
      clipEnd: duration,
      // Stills have no source length; 0 means "absent" to both appliers.
      originalDuration: material.type === 'image' ? 0 : duration,
      volume: 1.0,
    },
    material: toAgentClipMaterial(material),
  };
}

function textResponse(error: Record<string, unknown>) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(error) }], details: error };
}

/** First reason the batch would be rejected by the shared guards; null when valid. */
function findBatchRejection(context: ToolContext, operations: TimelineOperation[]): string | null {
  for (const operation of operations) {
    const validation = validateOperationTargets(context.timelineState, operation);
    if (!validation.ok) return validation.reason;
    if (findLockedTrackId(context.timelineState, operation) !== null) return 'locked-track';
  }
  return null;
}

/** Remove an auto-created track the client never received. */
function removeTrack(context: ToolContext, trackId: string): void {
  const idx = context.timelineState.tracks.findIndex(t => t.id === trackId);
  if (idx !== -1) context.timelineState.tracks.splice(idx, 1);
}

// ---------------------------------------------------------------------------
// Tool factory
// ---------------------------------------------------------------------------

export function createComposeStoryboardTool(context: ToolContext): AgentTool<typeof parameters> {
  return {
    name: 'compose_storyboard',
    label: 'Compose Storyboard',
    description:
      'Compose all storyboard scene videos onto the timeline in sequence. Scenes whose material is missing ' +
      'or cannot sit on a video track are skipped and listed in `skipped`. The agent must provide a mapping ' +
      'of scene IDs to material IDs.',
    parameters,

    execute: async (toolCallId, params: Params) => {
      const packId = params.storyboard_id?.trim();
      if (!packId) return textResponse({ success: false, error: 'storyboard_id is required' });
      if (!params.video_materials || params.video_materials.length === 0) {
        return textResponse({
          success: false,
          error: 'video_materials array is required. Provide the mapping of scene IDs to material IDs.',
        });
      }

      const { track, isNew } = resolveStoryboardTrack(context);
      const skipped: SkippedScene[] = [];
      const allOperations: TimelineOperation[] = [];
      let currentStartTime = getTrackEndTime(track);

      for (const mapping of params.video_materials) {
        const material = context.materials.find(m => m.id === mapping.material_id);
        const stillRejection = material
          ? checkStillGuard(material, { turnState: context.turnState })
          : null;
        if (material && stillRejection) {
          skipped.push({
            scene_id: mapping.scene_id,
            material_id: mapping.material_id,
            reason: stillRejection.error,
            error_code: stillRejection.error_code,
            next_step: stillRejection.next_step,
          });
          continue;
        }
        const reason = !material
          ? `Material not found: ${mapping.material_id}`
          : materialTrackMismatchError(track, material.type)?.error;
        if (!material || reason) {
          skipped.push({ scene_id: mapping.scene_id, material_id: mapping.material_id, reason: reason ?? '' });
          continue;
        }
        const operation = buildSceneOperation(material, track.id, currentStartTime);
        allOperations.push(operation);
        currentStartTime += material.duration || 5;
      }

      if (allOperations.length === 0) {
        // Only a purely guard-caused failure carries the code that the circuit
        // breaker exempts; a mix with "not found" stays an ordinary failure.
        const onlyStills = skipped.length > 0 && skipped.every(s => s.error_code === STILL_NEEDS_CONVERSION);
        return textResponse({
          success: false,
          error: onlyStills
            ? 'Every scene is a still image. Convert them with batch_image_to_video, then compose again with the returned video materialIds.'
            : 'Failed to add any clips to the timeline. Check that scene videos are in the material library.',
          ...(onlyStills ? { error_code: STILL_NEEDS_CONVERSION } : {}),
          ...(skipped.length > 0 ? { skipped } : {}),
        });
      }

      // Receipt contract (agent-subtitles spec D-4 / P0-2): the local mirror
      // refuses the whole batch before anything is written — the browser
      // applier's applyBatch is all or nothing — and a refused call reports
      // success:false without `operations` (AgentEventRouter applies
      // result.operations regardless of success).
      if (context.abortSignal?.aborted) {
        return toolErrorResponse(timelineApplyRefusal('cancelled'));
      }
      // Validate the whole batch on the current state before it joins; a refused
      // call creates no track the client never received.
      const batchRejection = findBatchRejection(context, allOperations);
      if (batchRejection) return toolErrorResponse(timelineApplyRefusal(batchRejection));
      // An auto-created track joins the timeline only with its first clip.
      if (isNew) context.timelineState.tracks.push(track);
      let appliedCount = 0;
      for (const operation of allOperations) {
        const refusal = applyTimelineOrRefuse(context, toolCallId, operation);
        if (refusal) {
          // Defensive: the pre-check passed, so a mid-batch refusal means the
          // local mirror changed under us. Report failure without `operations`,
          // and drop the operation this call registered so agent.ts does not
          // forward a partial batch to the client as a single operation.
          context.operations.delete(toolCallId);
          if (isNew && appliedCount === 0) removeTrack(context, track.id);
          return toolErrorResponse({
            ...refusal,
            ...(appliedCount > 0 ? { applied_count: appliedCount } : {}),
          });
        }
        appliedCount++;
      }

      const clipsAdded = allOperations.length;
      // Reconcile packs the track, so read the real end instead of the requested cursor.
      const totalDuration = getTrackEndTime(track);
      const warning = formatDurationWarning(checkTrackDurationConstraint(context.timelineState));
      const overlapReports = runOverlapPostCheck(context.timelineState, [track.id]);
      const overlapWarning = formatOverlapWarning(overlapReports);

      const result = {
        success: true,
        storyboard_id: packId,
        clips_added: clipsAdded,
        total_scenes: params.video_materials.length,
        skipped_scenes: params.video_materials.length - clipsAdded,
        ...(skipped.length > 0 ? { skipped } : {}),
        total_duration: totalDuration,
        include_transitions: params.include_transitions ?? false,
        operations: allOperations,
        message: `Added ${clipsAdded}/${params.video_materials.length} scene clips to the timeline. Total duration: ${totalDuration.toFixed(1)}s.`,
        ...(warning ? { warning } : {}),
        ...(overlapWarning ? { overlapWarning, overlapCount: overlapReports.length } : {}),
      };

      return textResponse(result);
    },
  };
}
