import { createScriptTools } from './scriptTools';
import type { AgentTool } from '@mariozechner/pi-agent-core';
import type { TimelineState, Track, TimelineItem, MaterialItem, AgentMaterialData } from '@/types';
import { isInlineMediaUrl } from '@/lib/inlineUrl';
import type { ToolContext, TimelineOperation } from '../types';
import type { ToolActivationState } from '../registry/ToolActivationState';
import { createWebTools } from './webTools';
import { createAcquireWebMaterialsTool } from './acquireWebMaterials';
import { createDelegateResearchTools } from './delegateResearch';
import { createBrowserTools } from './browserTools';
import { createResearchArtifactTool } from './researchArtifactTool';
import { ToolRegistry, CATEGORY_IDS, createDefaultCategories } from '../registry';
import { createGetTimelineTool } from './getTimeline';
import { createListMaterialsTool } from './listMaterials';
import { createSearchMaterialsTool } from './searchMaterials';
import { createAddToTrackTool } from './addToTrack';
import { createTrimClipTool } from './trimClip';
import { createDeleteClipTool } from './deleteClip';
import { createMoveClipTool } from './moveClip';
import { createResizeClipTool } from './resizeClip';
import { createExploreToolsTool } from './exploreTools';
import { createSearchVideoTool } from './searchVideo';
import { createMaterializeVideoTool } from './materializeVideo';
import { createSearchImageTool } from './searchImage';
import { createSearchAudioTool } from './searchAudio';
import { createAddMaterialToLibraryTool } from './addMaterialToLibrary';
import { createRemoveMaterialTool } from './removeMaterial';
import { createGenerateTtsTool, createListTtsVoicesTool } from './generateTts';
import { createBatchGenerateTtsTool } from './batchGenerateTts';
import { createGenerateVideoScriptTool } from './generateVideoScript';
import { createExpandVideoScriptTool } from './expandVideoScript';
import { createUnderstandVideoScriptTool } from './understandVideoScript';
import { createGenerateAiImageTool } from './generateAiImage';
import {
  createGetVideoCoverTool, createCreateVideoCoverTool,
  createUpdateVideoCoverTool, createApplyVideoCoverTool,
} from './coverTools';
import { createGenerateAiVideoTool } from './generateAiVideo';
import { createEffectsCatalogTools } from './effectsCatalogTools';
import { createEffectsDraftTools } from './effectsDraftTools';
import { createEffectsDraftQueryTools } from './effectsDraftQueryTools';
import { createEffectsJobTools } from './effectsJobTools';
import { createEffectsApplyTools } from './effectsApplyTool';
import { createClipEffectsTools } from './clipEffectsTools';
import { createImageToVideoTool } from './imageToVideo';
import { createBatchImageToVideoTool } from './batchImageToVideo';
import { createGenerateStoryboardTool } from './generateStoryboard';
import { createDescribeStoryboardTool } from './describeStoryboard';
import { createBatchStoryboardVideoTool } from './batchStoryboardVideo';
import { createComposeStoryboardTool } from './composeStoryboard';
import { createCheckOverlapsTool, summarizeOverlapReport } from './checkOverlaps';
import { createPlanTool } from './planTool';
import { createAskUserTool } from './askUserTool';
import { createCheckTimelineTool } from './qualityTool';
import { createSkillTool } from './skillTools';
import { createBuildCreditsTool } from './creditsTool';
import { createViewImageTool, createReviewFramesTool } from './visionTools';
import { createInspectExportTool } from './exportInspectTool';
import { createWorkspaceTools } from './workspaceTools';
import { createDocumentTools } from './documentTool';
import { createAnalysisTools } from './analysisTool';
import { createMemoryTools } from './memoryTools';
import { createHostTools } from './hostTools';
import { createEgressTools } from './egressTools';
import { createAutoFixOverlapsTool } from './autoFixOverlaps';
import { createAddSubtitlesTool } from './addSubtitles';
import { ItemPlacementService, type OverlapReport } from '@/components/video/timeline/domain/services/ItemPlacementService';
import { TrackTypeUtils } from '@/components/video/timeline/domain/value-objects/TrackType';
import { isReorganisable } from '../reconcile';

// --- Shared helpers used by tools ---

export function findMaterial(materials: MaterialItem[], id: string): MaterialItem | undefined {
  return materials.find(m => m.id === id);
}

export function findTrack(timelineState: TimelineState, trackId: string): Track | undefined {
  return timelineState.tracks.find(t => t.id === trackId);
}

export function findClip(
  timelineState: TimelineState,
  clipId: string
): { item: TimelineItem; trackId: string } | null {
  for (const track of timelineState.tracks) {
    for (const item of track.items) {
      if (item.id === clipId) {
        return { item, trackId: track.id };
      }
    }
  }
  return null;
}

/** Still image clip: tagged by `originalMaterialType`, or backed by an image material. */
export function isStillClip(item: TimelineItem, materials: MaterialItem[]): boolean {
  if (item.originalMaterialType === 'image') return true;
  return item.materialId ? findMaterial(materials, item.materialId)?.type === 'image' : false;
}

export function getDefaultTrackForType(
  timelineState: TimelineState,
  type: string
): string | null {
  // First unlocked track that accepts this material type: images go on any
  // video track, videos skip image-tracks (which refuse them).
  const track = timelineState.tracks.find(
    t => !t.isLocked && TrackTypeUtils.canAcceptMaterial(t.type, type, t.id)
  );
  return track?.id ?? null;
}

/** Structured failure returned by an editing tool. */
export interface ToolErrorResult {
  error_code?: string;
  failureClass?: string;
  reason?: string;
  error_details?: Record<string, unknown>;
  next_step?: unknown;
  success: false;
  error: string;
}

/** Wrap a tool failure in the AgentTool result envelope. */
export function toolErrorResponse(error: ToolErrorResult) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(error) }],
    details: error,
  };
}

/**
 * Failure envelope for a timeline operation the local mirror refused
 * (`TimelineApplyReceipt` with `applied: false`). The tool must return this
 * instead of a `success: true` payload: a tool that reports success while the
 * operation never reached the timeline is the F-AIEDIT-RV02 failure shape.
 *
 * `failure_class` is written at the top level and under `error_details`
 * (`agent.ts` reads only the nested one). `cancelled` and `validation` are
 * both exempt from the consecutive-failure breaker as classified failures.
 */
export function timelineApplyRefusal(reason: string): ToolErrorResult {
  const cancelled = reason === 'cancelled';
  const failureClass = cancelled ? 'cancelled' : 'validation';
  return {
    success: false,
    error_code: cancelled ? 'cancelled' : 'timeline_apply_refused',
    failureClass,
    reason,
    error: cancelled
      ? 'The turn stopped before the timeline change was written; the timeline is unchanged.'
      : `The timeline refused the change (${reason}). Call get_timeline, fix the target (clip/track/lock/time), then retry once.`,
    next_step: cancelled
      ? 'Stop and tell the user the turn was cancelled; do not retry.'
      : 'Call get_timeline to refresh ids and lock state; retry once; if it repeats, report the reason to the user.',
    error_details: { failure_class: failureClass, retryable: false, reason },
  };
}

/**
 * Apply one timeline operation to the local mirror and consume its receipt
 * (agent-subtitles spec D-4 / P0-2). Returns null when the operation was
 * applied; otherwise the refusal the tool must return.
 */
export function applyTimelineOrRefuse(
  context: ToolContext,
  toolCallId: string,
  operation: TimelineOperation,
): ToolErrorResult | null {
  const receipt = context.updateTimeline(toolCallId, operation);
  if (!receipt.applied) return timelineApplyRefusal(receipt.reason);
  return null;
}

/** Why a track cannot be edited (missing or locked); null when it can. */
export function trackEditError(state: TimelineState, trackId: string): ToolErrorResult | null {
  const track = findTrack(state, trackId);
  if (!track) return { success: false, error: `Track not found: ${trackId}` };
  if (track.isLocked) {
    return { success: false, error: `Track is locked: ${trackId}. Ask the user to unlock it first.` };
  }
  return null;
}

/** Error when a `materialType` clip cannot sit on `track`; null when it can. */
export function materialTrackMismatchError(
  track: Track,
  materialType: string,
): ToolErrorResult | null {
  if (TrackTypeUtils.canAcceptMaterial(track.type, materialType, track.id)) return null;
  // The model reads this text, so keep it grammatical ("an audio clip").
  const article = /^[aeiou]/i.test(materialType) ? 'An' : 'A';
  return {
    success: false,
    error: `${article} ${materialType} clip cannot be placed on ${track.id} (${track.type} track).`,
  };
}

export function getTrackEndTime(track: Track): number {
  if (track.items.length === 0) return 0;
  let maxEnd = 0;
  for (const item of track.items) {
    const end = item.startTime + item.duration;
    if (end > maxEnd) maxEnd = end;
  }
  return maxEnd;
}

export function getVideoTrackMaxDuration(state: TimelineState): number {
  return Math.max(
    ...state.tracks
      .filter(t => t.type === 'video')
      .map(t => getTrackEndTime(t)),
    0
  );
}

export function getNonVideoTrackMaxDuration(state: TimelineState): number {
  return Math.max(
    ...state.tracks
      .filter(t => t.type !== 'video')
      .map(t => getTrackEndTime(t)),
    0
  );
}

export function checkTrackDurationConstraint(state: TimelineState) {
  const videoDuration = getVideoTrackMaxDuration(state);
  const violatingTracks: Array<{ trackId: string; type: string; duration: number }> = [];

  for (const track of state.tracks) {
    if (track.type === 'video') continue;
    const duration = getTrackEndTime(track);
    if (duration > videoDuration && duration > 0) {
      violatingTracks.push({ trackId: track.id, type: track.type, duration });
    }
  }

  return {
    valid: violatingTracks.length === 0,
    videoDuration,
    maxOtherDuration: getNonVideoTrackMaxDuration(state),
    violatingTracks,
  };
}

/**
 * Overlaps an edit should warn about: only on the tracks it touched
 * (`trackIds`, all tracks when omitted) and only where auto_fix_overlaps can
 * repair them. An unrelated subtitle or locked-track overlap used to ride
 * along on every edit and sent the model into an auto_fix loop it could not
 * finish. Pure: does not mutate state.
 */
export function runOverlapPostCheck(
  state: TimelineState,
  trackIds?: readonly string[],
): OverlapReport[] {
  const tracks = state.tracks.filter(
    track => isReorganisable(track) && (!trackIds || trackIds.includes(track.id)),
  );
  return ItemPlacementService.findAllOverlaps(tracks);
}

/** Whether auto_fix_overlaps can repair the overlap (video / audio, unlocked). */
export function isOverlapAutoFixable(state: TimelineState, report: OverlapReport): boolean {
  const track = findTrack(state, report.trackId);
  return track ? isReorganisable(track) : false;
}

/** Every same-track overlap, as get_timeline and check_timeline_overlaps list it. */
export function describeOverlaps(state: TimelineState, reports: readonly OverlapReport[]) {
  return reports.map(report => ({
    trackId: report.trackId,
    trackType: report.trackType,
    clipAId: report.a.clipId,
    clipBId: report.b.clipId,
    overlapStart: report.overlapStart,
    overlapEnd: report.overlapEnd,
    autoFixable: isOverlapAutoFixable(state, report),
  }));
}

/**
 * Format the overlap reports for inclusion in a tool result. Returns null
 * when no overlaps were detected so callers can spread the value
 * conditionally without producing an empty `overlapWarning` field.
 */
export function formatOverlapWarning(reports: OverlapReport[]): string | null {
  if (reports.length === 0) return null;
  const lines = reports.map(summarizeOverlapReport);
  return `⚠️ 时间线出现 ${reports.length} 处同轨重叠：\n${lines.join('\n')}\n请调用 auto_fix_overlaps 自动修复，或使用 move_clip / resize_clip / trim_clip 手动调整，然后再次调用 check_timeline_overlaps 直至 valid=true。`;
}

export function formatDurationWarning(check: ReturnType<typeof checkTrackDurationConstraint>): string | null {
  if (check.valid) return null;
  const tracks = check.violatingTracks
    .map(t => `${t.type}轨道(${t.duration.toFixed(1)}s)`)
    .join(', ');
  return `⚠️ 约束违规：${tracks} 超过了视频轨道时长(${check.videoDuration.toFixed(1)}s)。请缩短超出的轨道或补充视频素材，确保视频轨道是所有轨道中最长的。`;
}

export function generateClipId(): string {
  return `clip-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Where a clip sits, keyed by clip id in `collectClipStarts`. */
export interface ClipPosition {
  trackId: string;
  startTime: number;
}

export interface ShiftedClip {
  clipId: string;
  from: number;
  to: number;
}

/**
 * Positions closer than this are the same place: float noise, neither a
 * shifted clip nor a repositioned one.
 */
export const POSITION_EPSILON = 1e-6;

/** Start time of every clip on the given tracks. */
export function collectClipStarts(
  state: TimelineState,
  trackIds: readonly string[],
): Map<string, ClipPosition> {
  const positions = new Map<string, ClipPosition>();
  for (const track of state.tracks) {
    if (!trackIds.includes(track.id)) continue;
    for (const item of track.items) {
      positions.set(item.id, { trackId: track.id, startTime: item.startTime });
    }
  }
  return positions;
}

/**
 * Clips (other than the one the tool operated on) whose start time changed,
 * so the model learns what the reconcile pass moved on its behalf.
 */
export function diffClipStarts(
  before: ReadonlyMap<string, ClipPosition>,
  after: ReadonlyMap<string, ClipPosition>,
  excludeClipId: string,
): ShiftedClip[] {
  const shifted: ShiftedClip[] = [];
  after.forEach((position, clipId) => {
    if (clipId === excludeClipId) return;
    const previous = before.get(clipId);
    if (!previous) return;
    if (Math.abs(previous.startTime - position.startTime) <= POSITION_EPSILON) return;
    shifted.push({ clipId, from: previous.startTime, to: position.startTime });
  });
  return shifted;
}

/**
 * Material snapshot for an agent `add_clip`: the same playback fields a
 * manual drop copies onto a clip (`toMaterialData`), without inline media.
 */
export function toAgentClipMaterial(material: MaterialItem): AgentMaterialData {
  const metadata = material.metadata;
  const storageMetadata: AgentMaterialData['metadata'] = {
    ...(metadata?.storageKind ? { storageKind: metadata.storageKind } : {}),
    ...(metadata?.storageKey ? { storageKey: metadata.storageKey } : {}),
    ...(metadata?.localResolvedUrl ? { localResolvedUrl: metadata.localResolvedUrl } : {}),
    ...Object.fromEntries(['segment_id', 'linkedSegmentId', 'segment_text_hash', 'segment_assigned_at',
      'voice_type', 'voice_speed'].filter(key => metadata?.[key] !== undefined).map(key => [key, metadata![key]])),
  };
  return {
    id: material.id,
    name: material.name,
    type: material.type,
    ...(material.thumbnailUrl && !isInlineMediaUrl(material.thumbnailUrl)
      ? { thumbnailUrl: material.thumbnailUrl }
      : {}),
    ...(material.url ? { url: material.url } : {}),
    ...(material.serverUrl ? { serverUrl: material.serverUrl } : {}),
    ...(material.cacheUrl ? { cacheUrl: material.cacheUrl } : {}),
    ...(material.storageKey ? { storageKey: material.storageKey } : {}),
    ...(Object.keys(storageMetadata).length > 0 ? { metadata: storageMetadata } : {}),
    ...(material.sentenceSegments ? { sentenceSegments: structuredClone(material.sentenceSegments) } : {}),
  };
}

/**
 * Material as the model sees it. Inline `data:` / `blob:` thumbnails are left
 * out: one would bloat every tool result and every replayed turn.
 */
export function materialAvailability(m: MaterialItem) {
  if (m.metadata?.materialized === true) {
    return { materialized: true, availability: 'materialized' };
  }
  if (m.metadata?.candidate === true) {
    return { materialized: false, availability: 'candidate' };
  }
  const urls = [m.cacheUrl, m.serverUrl, m.url];
  const materialized = !!m.storageKey || urls.some(url =>
    !!url && /^(?:\/api\/(?:storage\/files|audio\/generated)\/|blob:|data:)/.test(url));
  return { materialized, availability: materialized ? 'materialized'
    : 'unverified' };
}

export function serializeMaterial(m: MaterialItem) {
  return {
    id: m.id,
    name: m.name,
    type: m.type,
    format: m.format,
    duration: m.duration,
    width: m.width,
    height: m.height,
    size: m.size,
    ...materialAvailability(m),
    description: m.description,
    tags: m.tags,
    ...(isInlineMediaUrl(m.thumbnailUrl) ? {} : { thumbnailUrl: m.thumbnailUrl }),
    sentenceSegments: m.sentenceSegments ? {
      segment_id: m.sentenceSegments.segment_id,
      total_duration: m.sentenceSegments.total_duration,
      sentences: m.sentenceSegments.sentences.map(s => ({
        text: s.text,
        start_time: s.start_time,
        end_time: s.end_time,
      })),
    } : undefined,
    analysisStatus: m.analysisResult?.status,
    analysis: m.analysisResult?.analysis,
  };
}

// --- Tool Registry setup ---

/**
 * Create and populate a ToolRegistry with all category definitions and
 * the currently available tools (query + editing).
 *
 * On-demand categories (search, ai_gen, still, tts, script, storyboard, material)
 * are registered with empty tools arrays. Phase 2+ agents populate them
 * via registry.registerToolsForCategory().
 */
export function createToolRegistry(context: ToolContext): ToolRegistry {
  const registry = new ToolRegistry();

  // Register every category first (metadata only, tools arrays empty)
  for (const category of createDefaultCategories()) {
    registry.registerCategory(category);
  }

  registry.registerToolsForCategory(CATEGORY_IDS.WEB_TOOLS,
    [...createWebTools(context), createAcquireWebMaterialsTool(context)]);
  registry.registerToolsForCategory(CATEGORY_IDS.BROWSER_TOOLS, createBrowserTools(context));
  registry.registerToolsForCategory(CATEGORY_IDS.RESEARCH_TOOLS,
    [createResearchArtifactTool(context), ...createDelegateResearchTools(context)]);

  // Populate query_tools category
  registry.registerToolsForCategory(CATEGORY_IDS.QUERY_TOOLS, [
    createGetTimelineTool(context),
    createListMaterialsTool(context),
    createSearchMaterialsTool(context),
    createCheckOverlapsTool(context),
  ]);

  // Populate editing_tools category
  registry.registerToolsForCategory(CATEGORY_IDS.EDITING_TOOLS, [
    createAddToTrackTool(context),
    // 字幕与 resize_clip 同级高频，且 explore_tools 会白费一整个回合（D-1）：
    // 用户日志里 Agent 正是因为「工具面上没有字幕入口」才只能写 SRT 让用户手动导入。
    createAddSubtitlesTool(context),
    createTrimClipTool(context),
    createDeleteClipTool(context),
    createMoveClipTool(context),
    createResizeClipTool(context),
    createAutoFixOverlapsTool(context),
  ]);

  // Populate search_tools category
  registry.registerToolsForCategory(CATEGORY_IDS.SEARCH_TOOLS, [
    createSearchVideoTool(context),
    createMaterializeVideoTool(context),
    createSearchImageTool(context),
    createSearchAudioTool(context),
  ]);

  // Populate ai_gen_tools category
  registry.registerToolsForCategory(CATEGORY_IDS.AI_GEN_TOOLS, [
    createGenerateAiImageTool(context),
    createGenerateAiVideoTool(context),
  ]);

  // Populate still_tools category (image -> video clip, before add_to_track)
  registry.registerToolsForCategory(CATEGORY_IDS.STILL_TOOLS, [
    createImageToVideoTool(context),
    createBatchImageToVideoTool(context),
  ]);

  // Populate tts_tools category
  registry.registerToolsForCategory(CATEGORY_IDS.TTS_TOOLS, [
    createListTtsVoicesTool(context),
    createGenerateTtsTool(context),
    createBatchGenerateTtsTool(context),
  ]);

  // Populate script_tools category
  registry.registerToolsForCategory(CATEGORY_IDS.SCRIPT_TOOLS, [
    ...createScriptTools(context),
    createGenerateVideoScriptTool(context),
    createExpandVideoScriptTool(context),
    createUnderstandVideoScriptTool(context),
  ]);

  // Populate storyboard_tools category
  registry.registerToolsForCategory(CATEGORY_IDS.STORYBOARD_TOOLS, [
    createGenerateStoryboardTool(context),
    createDescribeStoryboardTool(context),
    createBatchStoryboardVideoTool(context),
    createComposeStoryboardTool(context),
  ]);

  // Populate material_tools category
  registry.registerToolsForCategory(CATEGORY_IDS.COVER_TOOLS, [
    createGetVideoCoverTool(context), createCreateVideoCoverTool(context),
    createUpdateVideoCoverTool(context), createApplyVideoCoverTool(context),
  ]);
  registry.registerToolsForCategory(CATEGORY_IDS.EFFECTS_TOOLS, [
    ...createEffectsCatalogTools(context), ...createEffectsDraftTools(context),
    ...createEffectsDraftQueryTools(context),
    ...createEffectsJobTools(context), ...createEffectsApplyTools(context),
  ]);
  registry.registerToolsForCategory(
    CATEGORY_IDS.CLIP_EFFECTS, createClipEffectsTools(context));

  registry.registerToolsForCategory(CATEGORY_IDS.MATERIAL_TOOLS, [
    createAddMaterialToLibraryTool(context),
    createRemoveMaterialTool(context),
    createBuildCreditsTool(context),
  ]);

  // Agent general toolkit (docs/plans/agent-general-toolkit/spec.md §3.2):
  // 1 always-available category + 4 on-demand categories, 12 tools total.
  // workflow_tools is alwaysAvailable, so its three tools reach the model without
  // explore_tools; they are also listed in CORE_TOOLKIT_TOOL_NAMES so
  // formatCoreToolkit renders their parameters in the L0 prompt.
  // YOLO（docs/plans/agent-yolo-autonomous-mode/spec.md §4.4）：提问权限整类
  // 移除。不是「拦截」而是「不存在」——注册表里没有，offer() 就不会发
  // schema，explore_tools 也列不出来，load() 会 invalid_tool_selection。
  const isYolo = context.autonomy === 'yolo';
  registry.registerToolsForCategory(CATEGORY_IDS.WORKFLOW_TOOLS, [
    createPlanTool(context),
    ...(isYolo ? [] : [createAskUserTool(context)]),
    createCheckTimelineTool(context),
    // use_skill reads the registry lazily (at call time) to map a skill's tools to categories.
    createSkillTool(context, registry),
  ]);
  registry.registerToolsForCategory(
    CATEGORY_IDS.WORKSPACE_TOOLS, createWorkspaceTools(context));
  registry.registerToolsForCategory(
    CATEGORY_IDS.DOCUMENT_TOOLS, createDocumentTools(context));
  registry.registerToolsForCategory(
    CATEGORY_IDS.ANALYSIS_TOOLS, createAnalysisTools(context));
  registry.registerToolsForCategory(
    CATEGORY_IDS.MEMORY_TOOLS, createMemoryTools(context));

  // 通用层（agent-general-assistant spec §4.7）：本机命令/文件 7 个，tier-2
  // 通用出口 3 个。顺序固定（MEMORY 之后、REVIEW 之前），便于快照测试。
  registry.registerToolsForCategory(
    CATEGORY_IDS.HOST_TOOLS, createHostTools(context));
  registry.registerToolsForCategory(
    CATEGORY_IDS.EGRESS_TOOLS, createEgressTools(context));

  // Visual review (agent-visual-review §4.2): one on-demand category with the
  // three tools that need explore_tools first — view_image, review_frames and
  // inspect_export.
  registry.registerToolsForCategory(CATEGORY_IDS.REVIEW_TOOLS, [
    createViewImageTool(context),
    createReviewFramesTool(context),
    createInspectExportTool(context),
  ]);

  const timelineWriters = new Set(['add_to_track', 'trim_clip', 'delete_clip',
    'move_clip', 'resize_clip', 'compose_storyboard', 'auto_fix_overlaps',
    'add_subtitles', 'create_video_cover', 'apply_video_cover', 'apply_effect',
    'set_camera_motion', 'set_clip_transition', 'set_clip_opacity']);
  for (const tool of registry.getAllTools()) {
    if (!timelineWriters.has(tool.name)) continue;
    const execute = tool.execute;
    tool.execute = async (...args: Parameters<typeof execute>) => {
      if (context.effectsApplyUncertain) return toolErrorResponse({
        success: false, error_code: 'EFFECT_TIMELINE_RESYNC_REQUIRED',
        error: 'EFFECT_TIMELINE_RESYNC_REQUIRED' });
      return execute(...args);
    };
  }
  return registry;
}

/**
 * Build the complete tool array for the Agent.
 *
 * Method C: all tools from all categories are included, plus explore_tools.
 * The system prompt only shows category summaries (L0). The LLM calls
 * explore_tools to get detailed descriptions before using advanced tools.
 *
 * @param registry - A fully populated ToolRegistry
 * @returns Array of all tools to register with the Agent
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function buildAllAgentTools(registry: ToolRegistry, activation?: ToolActivationState): AgentTool<any>[] {
  const allTools = registry.getAllTools();
  const exploreTool = createExploreToolsTool(registry, activation);
  return [...allTools, exploreTool].map(tool => ({ ...tool,
    execute: async (...args: Parameters<typeof tool.execute>) => {
      if (activation && !activation.canExecute(tool.name)) {
        return toolErrorResponse({ success: false,
          error_code: 'tool_not_loaded', failureClass: 'user_input',
          next_step: `Load ${tool.name} with explore_tools, then call it on the next response.`,
          error: 'tool_not_loaded: load with explore_tools, then call on the next response.' });
      }
      // No tool-call ceiling: a long editing run takes as many tool calls as
      // it needs. The failure circuit breaker and the user's Stop still bound
      // a runaway loop.
      return tool.execute(args[0], args[1], args[2], args[3]);
    },
  }));
}
