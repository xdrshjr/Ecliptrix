/**
 * @vitest-environment node
 */
/**
 * 回归用例（评审节点翻转为修复后期望行为）：Bug B
 * 时间线编辑工具必须消费 updateTimeline 返回的 TimelineApplyReceipt：
 * 本地副本拒绝（applied:false，如取消/锁定/越界）时工具结果不得返回 success:true，
 * 模型与界面状态必须一致。
 *
 * 运行：
 *   node node_modules/vitest/vitest.mjs run --config docs/diagnoses/async-script-timeline-state-sync/repro.config.ts --reporter=verbose --no-color
 */
import { describe, it, expect } from 'vitest';
import type { MaterialItem, TimelineItem, TimelineState, Track } from '@/types';
import { createVideoEditingAgent } from '@/lib/video-editing-agent/agent';
import { createAddToTrackTool } from '@/lib/video-editing-agent/tools/addToTrack';
import { createMoveClipTool } from '@/lib/video-editing-agent/tools/moveClip';
import { createTrimClipTool } from '@/lib/video-editing-agent/tools/trimClip';
import { createResizeClipTool } from '@/lib/video-editing-agent/tools/resizeClip';
import { createDeleteClipTool } from '@/lib/video-editing-agent/tools/deleteClip';
import { createComposeStoryboardTool } from '@/lib/video-editing-agent/tools/composeStoryboard';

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
  // 模拟用户在工具执行前/执行中点击「停止」（route.ts:603 把 toolAbort.signal 接到 toolContext.abortSignal）
  toolContext.abortSignal = AbortSignal.abort();
  return toolContext;
}

describe('Bug B：时间线编辑工具消费 updateTimeline 回执（修复后：拒绝不得 success:true）', () => {
  it('B1 add_to_track 取消后返回 success:false / cancelled 且本地未写入', async () => {
    const ctx = agentWithAbort([track('v1', 'video', [])], [material('m1')]);
    const before = JSON.stringify(ctx.timelineState);
    const result = await createAddToTrackTool(ctx).execute('tc-add', { materialId: 'm1', trackId: 'v1' });
    // 直接验证底层回执：本地副本确实拒绝了
    const receipt = ctx.updateTimeline('probe', {
      type: 'add_clip',
      clip: { id: 'probe-clip', materialId: 'm1', trackId: 'v1', startTime: 0, duration: 1,
        clipStart: 0, clipEnd: 1, originalDuration: 1, volume: 1 },
      material: { id: 'm1', name: 'm1', type: 'video', url: '' },
    });
    console.log('[REPRO B1] result =', JSON.stringify(result.details));
    console.log('[REPRO B1] receipt =', JSON.stringify(receipt), 'operations=', ctx.operations.size);
    expect(result.details).toMatchObject({
      success: false,
      error_code: 'cancelled',
      failureClass: 'cancelled',
      reason: 'cancelled',
      error_details: { failure_class: 'cancelled', retryable: false, reason: 'cancelled' },
    }); // 修复后：不得报成功
    expect(receipt).toEqual({ applied: false, reason: 'cancelled' });
    expect(ctx.operations.has('tc-add')).toBe(false);
    expect(JSON.stringify(ctx.timelineState)).toBe(before);
  });

  it('B2 move_clip / trim_clip / resize_clip / delete_clip / compose_storyboard 同样丢弃回执', async () => {
    const makeCtx = () => agentWithAbort(
      [track('v1', 'video', [clip('a', 'v1'), clip('b', 'v1', { startTime: 4 })])],
      [material('m1')],
    );
    const results: Record<string, unknown> = {};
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
      const details = r.details as { success: boolean; error_code?: string; operations?: unknown };
      results[name] = { success: details.success, error_code: details.error_code, operations: ctx.operations.size };
      expect(details.operations).toBeUndefined();
    }
    console.log('[REPRO B2]', JSON.stringify(results));
    for (const name of Object.keys(results)) {
      expect(results[name]).toMatchObject({ success: false, error_code: 'cancelled', operations: 0 });
    }
  });
});
