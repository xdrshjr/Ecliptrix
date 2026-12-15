/**
 * @vitest-environment node
 */
/**
 * Bug B 回归（docs/diagnoses/async-script-timeline-state-sync）：
 * 时间线编辑工具必须消费 updateTimeline 返回的 TimelineApplyReceipt；
 * 本地副本拒绝（applied:false，如取消/锁定/越界）时工具结果不得返回 success:true。
 */
import { describe, it, expect } from 'vitest';
import type { MaterialItem, TimelineItem, TimelineState, Track } from '@/types';
import type { ToolContext } from '../types';
import { createVideoEditingAgent } from '../agent';
import { createAddToTrackTool } from '../tools/addToTrack';
import { createMoveClipTool } from '../tools/moveClip';
import { createTrimClipTool } from '../tools/trimClip';
import { createResizeClipTool } from '../tools/resizeClip';
import { createDeleteClipTool } from '../tools/deleteClip';
import { createComposeStoryboardTool } from '../tools/composeStoryboard';
import { applyTimelineOrRefuse } from '../tools/index';

function clip(id: string, trackId: string, extra: Partial<TimelineItem> = {}): TimelineItem {
  return {
    id, name: id, type: 'video', startTime: 0, duration: 4, trackId, color: '#000',
    clipStart: 0, clipEnd: 4, originalDuration: 10, ...extra,
  };
}
function track(id: string, type: Track['type'], items: TimelineItem[], isLocked = false): Track {
  return {
    id, name: id, type, height: 80, isLocked, isMuted: false, isVisible: true,
    volume: 100, order: 0, items,
  };
}
function material(id: string, type: MaterialItem['type'] = 'video', duration = 3): MaterialItem {
  return { id, name: id, type, format: 'mp4', size: 1, url: `/${id}`, duration } as MaterialItem;
}
function makeState(tracks: Track[]): TimelineState {
  return {
    currentTime: 0, totalDuration: 10, zoomLevel: 1, selectedItems: [], tracks,
    playbackRate: 1, isPlaying: false, snapToGrid: false, gridSize: 1, scrollLeft: 0,
  };
}

function agentWithAbort(tracks: Track[], materials: MaterialItem[]) {
  const { toolContext } = createVideoEditingAgent({
    llmApiUrl: 'http://localhost:9999', llmApiKey: 'sk-test', llmModel: 'gpt-4o-mini',
    timelineState: makeState(tracks), materials,
    conversationHistory: [{ id: 'u1', role: 'user', content: 'hi', timestamp: new Date() }],
    apiBaseUrl: 'http://localhost:3088',
  });
  toolContext.abortSignal = AbortSignal.abort();
  return toolContext;
}

describe('时间线编辑工具消费 updateTimeline 回执（取消 → 不得 success:true）', () => {
  it('add_to_track 取消后返回 success:false / cancelled，本地未写入且不留自建空轨', async () => {
    const ctx = agentWithAbort([track('v1', 'video', [])], [material('m1')]);
    const before = JSON.stringify(ctx.timelineState);
    const result = await createAddToTrackTool(ctx).execute('tc-add', { materialId: 'm1', trackId: 'v1' });
    const details = result.details as Record<string, unknown>;
    expect(details).toMatchObject({
      success: false,
      error_code: 'cancelled',
      failureClass: 'cancelled',
      reason: 'cancelled',
      error_details: { failure_class: 'cancelled', retryable: false, reason: 'cancelled' },
    });
    expect(ctx.operations.has('tc-add')).toBe(false);
    expect(JSON.stringify(ctx.timelineState)).toBe(before);

    // 无可用轨时自动建轨，取消后该空轨必须被移除
    const bare = agentWithAbort([], [material('m1')]);
    const bareResult = await createAddToTrackTool(bare).execute('tc-add2', { materialId: 'm1' });
    expect((bareResult.details as { success: boolean }).success).toBe(false);
    expect(bare.timelineState.tracks).toEqual([]);
  });

  it('move_clip / trim_clip / resize_clip / delete_clip / compose_storyboard 取消后全部 success:false', async () => {
    const makeCtx = () => agentWithAbort(
      [track('v1', 'video', [clip('a', 'v1'), clip('b', 'v1', { startTime: 4 })])],
      [material('m1')],
    );
    const results: Record<string, { success: boolean; error_code?: string; operations: number }> = {};
    const calls: Array<[string, (c: ReturnType<typeof makeCtx>) => Promise<{ details: unknown }>]> = [
      ['move_clip', c => createMoveClipTool(c).execute('tc-move', { clipId: 'a', newStartTime: 0 })],
      ['trim_clip', c => createTrimClipTool(c).execute('tc-trim', { clipId: 'a', clipStart: 0, clipEnd: 2 })],
      ['resize_clip', c => createResizeClipTool(c).execute('tc-resize', { clipId: 'a', newDuration: 2 })],
      ['delete_clip', c => createDeleteClipTool(c).execute('tc-del', { clipId: 'a' })],
      ['compose_storyboard', c => createComposeStoryboardTool(c).execute('tc-sb', {
        storyboard_id: 'pack-1', video_materials: [{ scene_id: 's1', material_id: 'm1' }],
      })],
    ];
    for (const [name, run] of calls) {
      const ctx = makeCtx();
      const r = await run(ctx);
      const d = r.details as { success: boolean; error_code?: string; operations?: unknown };
      results[name] = { success: d.success, error_code: d.error_code, operations: ctx.operations.size };
      // 失败结果不得携带 operations（AgentEventRouter 不看 success 会批量应用）
      expect(d.operations).toBeUndefined();
    }
    for (const name of Object.keys(results)) {
      expect(results[name]).toMatchObject({ success: false, error_code: 'cancelled', operations: 0 });
    }
  });

  it('compose_storyboard 取消后不留自建空轨', async () => {
    const ctx = agentWithAbort([], [material('m1'), material('m2')]);
    const result = await createComposeStoryboardTool(ctx).execute('tc-sb', {
      storyboard_id: 'pack-1',
      video_materials: [{ scene_id: 's1', material_id: 'm1' }, { scene_id: 's2', material_id: 'm2' }],
    });
    const details = result.details as Record<string, unknown>;
    expect(details).toMatchObject({ success: false, error_code: 'cancelled' });
    expect(details.operations).toBeUndefined();
    expect(ctx.timelineState.tracks).toEqual([]);
    expect(ctx.operations.size).toBe(0);
  });

  it('共享守卫把非取消拒绝映射为 timeline_apply_refused / validation 并透传 reason', () => {
    const context = {
      updateTimeline: () => ({ applied: false as const, reason: 'locked-track' }),
    } as unknown as ToolContext;
    const refusal = applyTimelineOrRefuse(context, 'tc-1', {
      type: 'delete_clip', clipId: 'x', trackId: 'v1',
    });
    expect(refusal).toMatchObject({
      success: false,
      error_code: 'timeline_apply_refused',
      failureClass: 'validation',
      reason: 'locked-track',
      error_details: { failure_class: 'validation', retryable: false, reason: 'locked-track' },
    });
    expect(String(refusal?.error)).toContain('locked-track');
    expect(refusal?.next_step).toBeTruthy();
  });

  it('共享守卫在已应用时返回 null 并原样调用 updateTimeline', () => {
    const calls: Array<[string, unknown]> = [];
    const context = {
      updateTimeline: (id: string, op: unknown) => { calls.push([id, op]); return { applied: true as const }; },
    } as unknown as ToolContext;
    const op = { type: 'delete_clip' as const, clipId: 'x', trackId: 'v1' };
    expect(applyTimelineOrRefuse(context, 'tc-2', op)).toBeNull();
    expect(calls).toEqual([['tc-2', op]]);
  });
});
