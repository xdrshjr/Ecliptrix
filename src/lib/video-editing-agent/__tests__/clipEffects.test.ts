import { describe, expect, it, vi } from 'vitest';
import { validateToolArguments } from '@mariozechner/pi-ai';
import type { TimelineItem, TimelineState, Track, UpdateClipEffectsOperation } from '@/types';
import { createVideoEditingAgent } from '../agent';
import { AgentEventRouter } from '../AgentEventRouter';
import { AgentStateManager } from '../AgentStateManager';
import { OperationApplier } from '../OperationApplier';
import { createToolRegistry } from '../tools';
import { createClipEffectsTools } from '../tools/clipEffectsTools';
import { UNDOABLE_TOOL_NAMES } from '../trackPatch';
import { findLockedTrackId, validateOperationTargets } from '../operationGuards';
import { isClipEffectsEligible } from '../clipEffectsOperation';
import { CAMERA_PRESETS } from '@/components/video/playback/camera/cameraPresets';
import { canApplyCameraMotion } from '@/components/video/playback/camera/eligibility';
import type { ToolContext } from '../types';

/**
 * `clip_effects`：set_camera_motion / set_clip_transition → update_clip_effects。
 *
 * 评审 R-1..R-4 都是「工具回 success:true、时间线却没变 / 被重排」的静默失败，
 * tsc 发现不了，所以这里走真实路径：服务端本地副本、浏览器 applier、真实
 * AgentEventRouter，不 mock 守卫与 reconcile。
 */

function clip(id: string, startTime: number, duration: number, trackId: string,
  extra: Partial<TimelineItem> = {}): TimelineItem {
  return { id, name: id, type: 'video', startTime, duration, trackId, color: '#000',
    clipStart: 0, clipEnd: duration, originalDuration: 20, ...extra };
}

function track(id: string, type: Track['type'], items: TimelineItem[],
  isLocked = false): Track {
  return { id, name: id, type, height: 80, isLocked, isMuted: false, isVisible: true,
    volume: 100, order: 0, items };
}

/** v1 has a deliberate gap (3→6) and v2 overlays it: reconcile must not touch either. */
function makeState(): TimelineState {
  return {
    currentTime: 0, totalDuration: 9, zoomLevel: 1, selectedItems: [],
    tracks: [
      track('v1', 'video', [clip('a', 0, 3, 'v1'), clip('b', 6, 3, 'v1'),
        clip('img', 12, 4, 'v1', { originalMaterialType: 'image' })]),
      track('v2', 'video', [clip('overlay', 4, 2, 'v2')]),
      track('a1', 'audio', [clip('voice', 0, 5, 'a1', { type: 'audio' })]),
      track('locked', 'video', [clip('frozen', 0, 2, 'locked')], true),
    ],
    playbackRate: 1, isPlaying: false, snapToGrid: false, gridSize: 1, scrollLeft: 0,
  };
}

function newContext(state = makeState()): ToolContext {
  return createVideoEditingAgent({
    llmApiUrl: 'http://localhost:9999', llmApiKey: 'sk-test', llmModel: 'gpt-4o-mini',
    timelineState: state, materials: [], apiBaseUrl: 'http://localhost:3088',
    conversationHistory: [{ id: 'u1', role: 'user', content: '加运镜', timestamp: new Date() }],
  }).toolContext;
}

function toolOf(context: ToolContext, name: string) {
  return createClipEffectsTools(context).find(item => item.name === name)!;
}

function layout(state: TimelineState) {
  return state.tracks.map(t => t.items.map(i => [i.id, i.startTime, i.duration]));
}

function findItem(state: TimelineState, id: string): TimelineItem {
  return state.tracks.flatMap(t => t.items).find(i => i.id === id)!;
}

function makeApplier(state: { value: TimelineState }) {
  return new OperationApplier({
    getTimelineState: () => state.value,
    setTimelineState: next => { state.value = next; },
  });
}

const FADE = { type: 'fade', duration: 0.5 } as const;

describe('update_clip_effects — 服务端副本与浏览器 applier 一致', () => {
  const operation: UpdateClipEffectsOperation = {
    type: 'update_clip_effects', clipId: 'a', transitionIn: FADE,
    transitionOut: { type: 'dissolve', duration: 1 },
  };

  it('两端 tracks 完全一致，且所有片段 startTime/duration 逐位不变（R-1）', async () => {
    const context = newContext();
    const before = layout(makeState());
    expect(context.updateTimeline('tc-1', operation)).toEqual({ applied: true });

    const browser = { value: makeState() };
    expect(await makeApplier(browser).apply(operation, 'tc-1')).toEqual({ status: 'applied' });

    expect(context.timelineState.tracks).toEqual(browser.value.tracks);
    // 刻意留的空隙与叠加片段不得被 reconcile 紧凑排列挪动。
    expect(layout(context.timelineState)).toEqual(before);
    expect(layout(browser.value)).toEqual(before);
    expect(findItem(browser.value, 'a').transitionIn).toEqual(FADE);
  });

  it('null 清除，缺省字段保持不动', async () => {
    const state = { value: makeState() };
    const applier = makeApplier(state);
    await applier.apply(operation, 'tc-1');
    await applier.apply({ type: 'update_clip_effects', clipId: 'a', transitionIn: null }, 'tc-2');
    const item = findItem(state.value, 'a');
    expect(item.transitionIn).toBeUndefined();
    expect(item.transitionOut).toEqual({ type: 'dissolve', duration: 1 });
  });

  it('撤销该工具调用后还原（含 cameraMotion / transition 字段）', async () => {
    const state = { value: makeState() };
    const applier = makeApplier(state);
    const initial = JSON.stringify(state.value.tracks);
    await applier.apply(operation, 'tc-1');
    expect(applier.undoOperation('tc-1')).toEqual({ ok: true });
    expect(JSON.stringify(state.value.tracks)).toBe(initial);
  });

  it('撤销白名单登记了三个 clip_effects 工具', () => {
    expect(UNDOABLE_TOOL_NAMES.has('set_camera_motion')).toBe(true);
    expect(UNDOABLE_TOOL_NAMES.has('set_clip_transition')).toBe(true);
    expect(UNDOABLE_TOOL_NAMES.has('set_clip_opacity')).toBe(true);
  });
});

describe('update_clip_effects — 守卫（R-4）', () => {
  const base = { type: 'update_clip_effects' as const };

  it.each([
    ['clip 不存在', { ...base, clipId: 'nope', transitionIn: FADE }, 'clip-not-found'],
    ['音频轨上的片段', { ...base, clipId: 'voice', transitionIn: FADE }, 'target-track-missing'],
    ['没有任何效果字段', { ...base, clipId: 'a' }, 'invalid-time'],
    ['转场时长为 0', { ...base, clipId: 'a', transitionIn: { type: 'fade', duration: 0 } }, 'invalid-time'],
    ['转场时长 NaN', { ...base, clipId: 'a', transitionOut: { type: 'fade', duration: NaN } }, 'invalid-time'],
    ['未知转场类型', { ...base, clipId: 'a', transitionIn: { type: 'wipe', duration: 1 } }, 'invalid-time'],
    ['运镜结构非法', { ...base, clipId: 'a', cameraMotion: { version: 9 } }, 'invalid-time'],
  ])('拒绝 %s', (_label, op, reason) => {
    const result = validateOperationTargets(makeState(), op as unknown as UpdateClipEffectsOperation);
    expect(result).toMatchObject({ ok: false, reason });
  });

  it('锁定轨上的片段被识别并被 applier 跳过，内容不变', async () => {
    const op: UpdateClipEffectsOperation = { ...base, clipId: 'frozen', transitionIn: FADE };
    expect(findLockedTrackId(makeState(), op)).toBe('locked');
    const state = { value: makeState() };
    expect(await makeApplier(state).apply(op, 'tc-1'))
      .toMatchObject({ status: 'skipped', reason: 'locked-track' });
    expect(findItem(state.value, 'frozen').transitionIn).toBeUndefined();
  });

  it('可视性规则与 canApplyCameraMotion 同值（避免第二份规则漂移）', () => {
    const state = makeState();
    for (const t of state.tracks) {
      for (const item of t.items) {
        expect(isClipEffectsEligible(t, item)).toBe(canApplyCameraMotion(
          item as never, t as never));
      }
    }
  });
});

describe('set_camera_motion', () => {
  it('预设 enum 由 CAMERA_PRESETS 派生，并含 none', () => {
    const schema = JSON.stringify(createClipEffectsTools(newContext())[0].parameters);
    for (const preset of CAMERA_PRESETS) expect(schema).toContain(`"${preset.id}"`);
    expect(schema).toContain('"none"');
  });

  it('多 clip 进 result.operations 批次，本地副本全部落地，位置不变', async () => {
    const context = newContext();
    const before = layout(context.timelineState);
    const result = (await toolOf(context, 'set_camera_motion').execute('tc-1',
      { clipIds: ['a', 'b', 'img'], presetId: 'push-in', intensity: 1.5, easing: 'linear' } as never)).details as
      { success: boolean; operations: UpdateClipEffectsOperation[] };
    expect(result.success).toBe(true);
    expect(result.operations.map(op => op.clipId)).toEqual(['a', 'b', 'img']);
    for (const id of ['a', 'b', 'img']) {
      expect(findItem(context.timelineState, id).cameraMotion)
        .toMatchObject({ presetId: 'push-in', mode: '2d', intensity: 1.5, easing: 'linear' });
    }
    expect(layout(context.timelineState)).toEqual(before);
  });

  it('none 清除已有运镜', async () => {
    const context = newContext();
    const tool = toolOf(context, 'set_camera_motion');
    await tool.execute('tc-1', { clipIds: ['a'], presetId: 'orbit-left' } as never);
    expect(findItem(context.timelineState, 'a').cameraMotion?.mode).toBe('3d');
    const result = (await tool.execute('tc-2', { clipIds: ['a'], presetId: 'none' } as never)).details;
    expect(result).toMatchObject({ success: true, camera: 'cleared' });
    expect(findItem(context.timelineState, 'a').cameraMotion).toBeUndefined();
  });

  it('批内任一失败 → 整批不落地，返回结构化错误而不是 success:true', async () => {
    const context = newContext();
    const before = JSON.stringify(context.timelineState);
    for (const bad of ['voice', 'frozen', 'missing']) {
      const result = (await toolOf(context, 'set_camera_motion').execute('tc-1',
        { clipIds: ['a', bad], presetId: 'push-in' } as never)).details as Record<string, unknown>;
      expect(result).toMatchObject({ success: false, error_code: 'clip_effects_refused' });
      expect(String(result.error)).toContain(bad);
      expect(JSON.stringify(context.timelineState)).toBe(before);
      expect(context.operations.has('tc-1')).toBe(false);
    }
  });

  it('未知 presetId 报错，而不是静默得到中性运镜', async () => {
    const context = newContext();
    const result = (await toolOf(context, 'set_camera_motion').execute('tc-1',
      { clipIds: ['a'], presetId: 'whoosh' } as never)).details;
    expect(result).toMatchObject({ success: false, error_code: 'unknown_camera_preset' });
    expect(findItem(context.timelineState, 'a').cameraMotion).toBeUndefined();
  });

  it('intensity 被夹到 0..2（导入闸门）', async () => {
    const context = newContext();
    await toolOf(context, 'set_camera_motion').execute('tc-1',
      { clipIds: ['a'], presetId: 'push-in', intensity: 9 } as never);
    expect(findItem(context.timelineState, 'a').cameraMotion?.intensity).toBe(2);
  });

  it('真实 AgentEventRouter 路径：批次落进浏览器时间线并可整体撤销（R-2/R-3）', async () => {
    const context = newContext();
    const details = (await toolOf(context, 'set_camera_motion').execute('tc-1',
      { clipIds: ['a', 'b'], presetId: 'pan-left' } as never)).details;
    const state = { value: makeState() };
    const applier = makeApplier(state);
    const stateManager = new AgentStateManager('m');
    stateManager.addToolCall({ id: 'tc-1', name: 'set_camera_motion', params: {}, status: 'executing' });
    const onOperationApplied = vi.fn();
    const router = new AgentEventRouter({ stateManager, operationApplier: applier, onOperationApplied });
    const initial = layout(state.value);

    await router.handleEvent({ type: 'tool_result', toolCallId: 'tc-1', toolName: 'set_camera_motion',
      result: details, operation: context.operations.get('tc-1') } as never);

    expect(onOperationApplied).toHaveBeenCalled();
    expect(findItem(state.value, 'a').cameraMotion?.presetId).toBe('pan-left');
    expect(findItem(state.value, 'b').cameraMotion?.presetId).toBe('pan-left');
    expect(layout(state.value)).toEqual(initial);
    expect(applier.undoOperation('tc-1')).toEqual({ ok: true });
    expect(findItem(state.value, 'a').cameraMotion).toBeUndefined();
    expect(findItem(state.value, 'b').cameraMotion).toBeUndefined();
  });

  it('单条 operation 路径同样被路由（isTimelineOperation 名单）', async () => {
    const state = { value: makeState() };
    const stateManager = new AgentStateManager('m');
    stateManager.addToolCall({ id: 'tc-1', name: 'set_clip_transition', params: {}, status: 'executing' });
    const router = new AgentEventRouter({ stateManager, operationApplier: makeApplier(state) });
    await router.handleEvent({ type: 'tool_result', toolCallId: 'tc-1', toolName: 'set_clip_transition',
      result: { success: true },
      operation: { type: 'update_clip_effects', clipId: 'a', transitionIn: FADE } } as never);
    expect(findItem(state.value, 'a').transitionIn).toEqual(FADE);
  });
});

describe('set_clip_transition', () => {
  const transitionTool = (context: ToolContext) => toolOf(context, 'set_clip_transition');

  it('多 clip 一次设淡入淡出：result.operations 逐 clip 一个，位置/时长逐位不变', async () => {
    const context = newContext();
    const before = layout(context.timelineState);
    const result = (await transitionTool(context).execute('tc-1',
      { clipIds: ['a', 'b', 'img'], transitionIn: FADE, transitionOut: FADE } as never)).details as
      { success: boolean; operations: UpdateClipEffectsOperation[]; clips: { id: string }[] };
    expect(result.success).toBe(true);
    expect(result.operations.map(op => op.clipId)).toEqual(['a', 'b', 'img']);
    expect(result.clips.map(item => item.id)).toEqual(['a', 'b', 'img']);
    for (const id of ['a', 'b', 'img']) {
      expect(findItem(context.timelineState, id).transitionIn).toEqual(FADE);
      expect(findItem(context.timelineState, id).transitionOut).toEqual(FADE);
    }
    expect(layout(context.timelineState)).toEqual(before);
  });

  it('重复 clipId 去重，只产生一个 operation', async () => {
    const context = newContext();
    const result = (await transitionTool(context).execute('tc-1',
      { clipIds: ['a', 'a'], transitionIn: FADE } as never)).details as
      { operations: UpdateClipEffectsOperation[] };
    expect(result.operations).toHaveLength(1);
  });

  it('夹取按各 clip 自己的时长独立计算，并在 note 里点名被夹取的 clip', async () => {
    const context = newContext();
    // a: 3s (cap 1.5), img: 4s (cap 2) — 1.8s only exceeds a's cap.
    const result = (await transitionTool(context).execute('tc-1',
      { clipIds: ['a', 'img'], transitionIn: { type: 'fade', duration: 1.8 } } as never)).details as
      { success: boolean; note?: string };
    expect(result.success).toBe(true);
    expect(result.note).toContain('half');
    expect(result.note).toContain('on: a.');
    expect(result.note).not.toContain('img');
    expect(findItem(context.timelineState, 'a').transitionIn).toEqual({ type: 'fade', duration: 1.5 });
    expect(findItem(context.timelineState, 'img').transitionIn).toEqual({ type: 'fade', duration: 1.8 });
  });

  it('没有 clip 被夹取时回执不带 note', async () => {
    const context = newContext();
    const result = (await transitionTool(context).execute('tc-1',
      { clipIds: ['a', 'b'], transitionIn: FADE } as never)).details as object;
    expect(result).not.toHaveProperty('note');
  });

  it('null 清除、未给的一侧不变', async () => {
    const context = newContext();
    const tool = transitionTool(context);
    await tool.execute('tc-1', { clipIds: ['a'], transitionIn: FADE, transitionOut: FADE } as never);
    const result = (await tool.execute('tc-2', { clipIds: ['a'], transitionOut: null } as never)).details;
    expect(result).toMatchObject({ success: true, transitionIn: 'unchanged', transitionOut: 'cleared' });
    const item = findItem(context.timelineState, 'a');
    expect(item.transitionIn).toEqual(FADE);
    expect(item.transitionOut).toBeUndefined();
  });

  it('批内任一 clip 被拒 → 整批一个都不落地', async () => {
    for (const bad of ['voice', 'frozen', 'ghost']) {
      const context = newContext();
      const before = JSON.stringify(context.timelineState);
      const result = (await transitionTool(context).execute('tc-1',
        { clipIds: ['a', bad, 'b'], transitionIn: FADE } as never)).details;
      expect(result).toMatchObject({ success: false, error_code: 'clip_effects_refused' });
      expect(JSON.stringify(result)).toContain(bad);
      expect(JSON.stringify(context.timelineState)).toBe(before);
    }
  });

  it.each([
    ['两侧都没给', { clipIds: ['a'] }, 'clip_effects_empty'],
    ['时长为负', { clipIds: ['a'], transitionIn: { type: 'fade', duration: -1 } }, 'clip_effects_refused'],
    ['音频片段', { clipIds: ['voice'], transitionIn: FADE }, 'clip_effects_refused'],
    ['锁定轨', { clipIds: ['frozen'], transitionIn: FADE }, 'clip_effects_refused'],
    ['不存在的片段', { clipIds: ['ghost'], transitionIn: FADE }, 'clip_effects_refused'],
  ])('拒绝：%s', async (_label, params, code) => {
    const context = newContext();
    const before = JSON.stringify(context.timelineState);
    const result = (await transitionTool(context).execute('tc-1', params as never)).details;
    expect(result).toMatchObject({ success: false, error_code: code });
    expect(JSON.stringify(context.timelineState)).toBe(before);
  });

  describe('参数校验（agent 循环在 execute 之前跑的同一个校验器）', () => {
    const validate = (args: Record<string, unknown>) => validateToolArguments(
      transitionTool(newContext()) as never,
      { type: 'toolCall', id: 'tc', name: 'set_clip_transition', arguments: args });

    it('接受 1..12 个 clipIds', () => {
      expect(() => validate({ clipIds: ['a'], transitionIn: FADE })).not.toThrow();
      const twelve = Array.from({ length: 12 }, (_, i) => `c${i}`);
      expect(() => validate({ clipIds: twelve, transitionIn: FADE })).not.toThrow();
    });

    it('拒绝空 clipIds 与超过 12 个', () => {
      expect(() => validate({ clipIds: [], transitionIn: FADE })).toThrow();
      const thirteen = Array.from({ length: 13 }, (_, i) => `c${i}`);
      expect(() => validate({ clipIds: thirteen, transitionIn: FADE })).toThrow();
    });

    it('旧形状 {clipId} 被拒，并给出点名 clipIds 的可读错误', () => {
      expect(() => validate({ clipId: 'a', transitionIn: FADE })).toThrow(/clipIds/);
    });
  });
});

describe('与既有保护的交互', () => {
  it('effectsApplyUncertain 为 true 时两个工具被 EFFECT_TIMELINE_RESYNC_REQUIRED 拦截', async () => {
    const context = newContext();
    context.effectsApplyUncertain = true;
    const registry = createToolRegistry(context);
    for (const [name, params] of [
      ['set_camera_motion', { clipIds: ['a'], presetId: 'push-in' }],
      ['set_clip_transition', { clipIds: ['a'], transitionIn: FADE }],
      ['set_clip_opacity', { clipIds: ['a'], opacity: 0.5 }],
    ] as const) {
      const tool = registry.getAllTools().find(item => item.name === name)!;
      const result = (await tool.execute('tc-1', params as never)).details;
      expect(result).toMatchObject({ error_code: 'EFFECT_TIMELINE_RESYNC_REQUIRED' });
    }
    expect(findItem(context.timelineState, 'a').cameraMotion).toBeUndefined();
  });
});


describe('set_camera_motion — 窗口与自定义关键帧（agent-clip-motion-opacity）', () => {
  type Receipt = {
    success: boolean;
    operations: UpdateClipEffectsOperation[];
    camera: Record<string, unknown> | 'cleared';
    note?: string;
    message?: string;
    error_code?: string;
    error?: string;
  };
  const call = async (context: ToolContext, params: object) =>
    (await toolOf(context, 'set_camera_motion').execute('tc-1', params as never)).details as Receipt;

  it('① startOffset/duration 写入并原样落在 cameraMotion，layout 逐位不变', async () => {
    const context = newContext();
    const before = layout(context.timelineState);
    const result = await call(context, { clipIds: ['a'], presetId: 'push-in', startOffset: 1, duration: 2 });
    expect(result.success).toBe(true);
    const motion = findItem(context.timelineState, 'a').cameraMotion!;
    expect(motion).toMatchObject({ presetId: 'push-in', startOffset: 1, duration: 2 });
    expect(result.camera).toMatchObject({ presetId: 'push-in', mode: '2d', startOffset: 1, duration: 2 });
    expect(layout(context.timelineState)).toEqual(before);
  });

  it('② 窗口按各 clip 时长夹取，note 逐 clip 写出实际生效值', async () => {
    const context = newContext();
    const result = await call(context, {
      clipIds: ['a', 'img'], presetId: 'push-in', startOffset: 2.8, duration: 5,
    });
    expect(result.success).toBe(true);
    const a = findItem(context.timelineState, 'a').cameraMotion!;
    const img = findItem(context.timelineState, 'img').cameraMotion!;
    expect({ startOffset: a.startOffset, duration: a.duration }).toEqual({ startOffset: 2.8, duration: 0.2 });
    expect({ startOffset: img.startOffset, duration: img.duration }).toEqual({ startOffset: 2.8, duration: 1.2 });
    expect(result.note).toContain('Window clamped');
    expect(result.note).toContain('a startOffset=2.8 duration=0.2');
    expect(result.note).toContain('img startOffset=2.8 duration=1.2');
  });

  it('③ 自定义 3 点曲线经 normalize 落地：presetId custom、端点钉死、镜像 start/end、末帧无 easing', async () => {
    const context = newContext();
    const result = await call(context, {
      clipIds: ['a'], presetId: 'custom', mode: '2d',
      keyframes: [
        { at: 0, scale: 1, easing: 'easeOut' },
        { at: 0.5, scale: 1.4, easing: 'linear' },
        { at: 1, scale: 1.2 },
      ],
    });
    expect(result.success).toBe(true);
    const motion = findItem(context.timelineState, 'a').cameraMotion!;
    expect(motion.presetId).toBe('custom');
    expect(motion.keyframes).toHaveLength(3);
    expect(motion.keyframes![0].at).toBe(0);
    expect(motion.keyframes![2].at).toBe(1);
    expect(motion.keyframes![2].easing).toBeUndefined();
    expect(motion.start.scale).toBe(1);
    expect(motion.end.scale).toBe(1.2);
    expect((result.camera as Record<string, unknown>).keyframeCount).toBe(3);
    expect(result.message).toContain('presetId is stored as "custom"');
  });

  it('④ 2 点 keyframes 退化为 start/end 两点（D38）', async () => {
    const context = newContext();
    await call(context, {
      clipIds: ['a'], presetId: 'custom',
      keyframes: [{ at: 0, scale: 1 }, { at: 1, scale: 1.3 }],
    });
    const motion = findItem(context.timelineState, 'a').cameraMotion!;
    expect(motion.keyframes).toBeUndefined();
    expect(motion.start.scale).toBeCloseTo(1, 6);
    expect(motion.end.scale).toBeCloseTo(1.3, 6);
  });

  it('⑤ 3D keyframe 自动 mode 3d（RV-01: presetId push-in + rotateY 不被归零）；显式 2d 时 3D 归零并在 note 说明', async () => {
    const context = newContext();
    const auto = await call(context, {
      clipIds: ['a'], presetId: 'push-in',
      keyframes: [{ at: 0, rotateY: 0 }, { at: 0.5, rotateY: 8 }, { at: 1, rotateY: 0 }],
    });
    expect(auto.success).toBe(true);
    const motion = findItem(context.timelineState, 'a').cameraMotion!;
    expect(motion.mode).toBe('3d');
    expect(motion.keyframes![1].rotateY).toBe(8);

    const context2 = newContext();
    const forced = await call(context2, {
      clipIds: ['a'], presetId: 'push-in', mode: '2d',
      keyframes: [{ at: 0, rotateY: 0 }, { at: 0.5, rotateY: 8 }, { at: 1, rotateY: 0 }],
    });
    expect(forced.success).toBe(true);
    expect(findItem(context2.timelineState, 'a').cameraMotion!.keyframes![1].rotateY).toBe(0);
    expect(forced.note).toContain('3D components were zeroed');
  });

  it('⑥ intensity 不双乘：intensity 0.5 + 3 点曲线时存下的 stop 值等于输入', async () => {
    const context = newContext();
    await call(context, {
      clipIds: ['a'], presetId: 'custom', intensity: 0.5,
      keyframes: [{ at: 0, scale: 1 }, { at: 0.5, scale: 1.6 }, { at: 1, scale: 1 }],
    });
    const motion = findItem(context.timelineState, 'a').cameraMotion!;
    expect(motion.intensity).toBe(0.5);
    expect(motion.keyframes![1].scale).toBe(1.6);
  });

  it.each([
    ['none 带 startOffset', { clipIds: ['a'], presetId: 'none', startOffset: 1 }, 'invalid_camera_motion'],
    ['none 带 mode', { clipIds: ['a'], presetId: 'none', mode: '2d' }, 'invalid_camera_motion'],
    ['custom 无 keyframes', { clipIds: ['a'], presetId: 'custom' }, 'invalid_camera_motion'],
    ['startOffset 负值', { clipIds: ['a'], presetId: 'push-in', startOffset: -1 }, 'invalid_camera_motion'],
    ['duration 小于 0.05', { clipIds: ['a'], presetId: 'push-in', duration: 0.01 }, 'invalid_camera_motion'],
    ['未知 presetId', { clipIds: ['a'], presetId: 'whoosh' }, 'unknown_camera_preset'],
  ])('⑦ 拒绝：%s', async (_label, params, code) => {
    const context = newContext();
    const before = JSON.stringify(context.timelineState);
    const result = await call(context, params);
    expect(result).toMatchObject({ success: false, error_code: code });
    expect(JSON.stringify(context.timelineState)).toBe(before);
  });

  it('⑦ unknown_camera_preset 的 Valid 列表不含 custom（RV-07 回归钉）', async () => {
    const context = newContext();
    const result = await call(context, { clipIds: ['a'], presetId: 'whoosh' });
    expect(result.error_code).toBe('unknown_camera_preset');
    expect(result.error).not.toContain('custom');
  });

  describe('⑧ AJV 校验（validateToolArguments）', () => {
    const validate = (args: Record<string, unknown>) => validateToolArguments(
      toolOf(newContext(), 'set_camera_motion') as never,
      { type: 'toolCall', id: 'tc', name: 'set_camera_motion', arguments: args });

    it('合法 3 点 + startOffset 通过', () => {
      expect(() => validate({
        clipIds: ['a'], presetId: 'custom', startOffset: 1,
        keyframes: [{ at: 0 }, { at: 0.5, scale: 1.3 }, { at: 1, scale: 1.2 }],
      })).not.toThrow();
    });

    it('只给 at 的 stop 也通过（RV-06 回归钉）', () => {
      expect(() => validate({ clipIds: ['a'], presetId: 'custom', keyframes: [{ at: 0 }, { at: 1 }] }))
        .not.toThrow();
      expect(() => validate({ clipIds: ['a'], presetId: 'custom', keyframes: [{ at: 1, scale: 1.2 }, { at: 0 }] }))
        .not.toThrow();
    });

    it.each([
      ['keyframes 仅 1 项', { clipIds: ['a'], presetId: 'custom', keyframes: [{ at: 0 }] }],
      ['keyframes 9 项', {
        clipIds: ['a'], presetId: 'custom',
        keyframes: Array.from({ length: 9 }, (_, i) => ({ at: i / 8 })),
      }],
      ['at 越界', { clipIds: ['a'], presetId: 'custom', keyframes: [{ at: 0 }, { at: 1.5 }] }],
      ['scale 越界', { clipIds: ['a'], presetId: 'custom', keyframes: [{ at: 0 }, { at: 1, scale: 9 }] }],
      ['startOffset 负值', { clipIds: ['a'], presetId: 'push-in', startOffset: -1 }],
      ['duration 过小', { clipIds: ['a'], presetId: 'push-in', duration: 0.01 }],
    ])('非法参数被 schema 拒绝：%s', (_label, args) => {
      expect(() => validate(args)).toThrow();
    });
  });

  it('⑮ 既有 2 点预设回执不带窗口/关键帧字段，且含 easing 摘要', async () => {
    const context = newContext();
    const result = await call(context, { clipIds: ['a'], presetId: 'pan-left' });
    const motion = findItem(context.timelineState, 'a').cameraMotion!;
    expect(motion.startOffset).toBeUndefined();
    expect(motion.duration).toBeUndefined();
    expect(motion.keyframes).toBeUndefined();
    expect(result.camera).toMatchObject({ presetId: 'pan-left', mode: '2d', easing: 'easeInOut' });
    expect(result.camera as Record<string, unknown>).not.toHaveProperty('startOffset');
    expect(result.camera as Record<string, unknown>).not.toHaveProperty('duration');
    expect(result.camera as Record<string, unknown>).not.toHaveProperty('keyframes');
  });
});

describe('set_clip_opacity 与 update_clip_effects.opacity', () => {
  type OpacityReceipt = {
    success: boolean;
    operations: UpdateClipEffectsOperation[];
    clips?: { id: string; name?: string }[];
    opacity?: number;
    message?: string;
    error_code?: string;
  };
  const call = async (context: ToolContext, params: object) =>
    (await toolOf(context, 'set_clip_opacity').execute('tc-1', params as never)).details as OpacityReceipt;

  it('⑨ 多 clip 写入 0.5、operations 批次、layout 不变、两端 tracks 深等', async () => {
    const context = newContext();
    const before = layout(context.timelineState);
    const result = await call(context, { clipIds: ['a', 'overlay', 'img'], opacity: 0.5 });
    expect(result.success).toBe(true);
    expect(result.operations).toEqual([
      { type: 'update_clip_effects', clipId: 'a', opacity: 0.5 },
      { type: 'update_clip_effects', clipId: 'overlay', opacity: 0.5 },
      { type: 'update_clip_effects', clipId: 'img', opacity: 0.5 },
    ]);
    for (const id of ['a', 'overlay', 'img']) {
      expect(findItem(context.timelineState, id).opacity).toBe(0.5);
    }
    expect(layout(context.timelineState)).toEqual(before);
    expect(result).toMatchObject({ opacity: 0.5 });
    expect(result.message).toContain('Opacity 0.5 set on 3 clip(s)');

    const browser = { value: makeState() };
    const applier = makeApplier(browser);
    for (const op of result.operations) await applier.apply(op, 'tc-1');
    expect(context.timelineState.tracks).toEqual(browser.value.tracks);
  });

  it('⑩ 任一 clip 被拒（voice/frozen/ghost）→ 整批不落地', async () => {
    for (const bad of ['voice', 'frozen', 'ghost']) {
      const context = newContext();
      const before = JSON.stringify(context.timelineState);
      const result = await call(context, { clipIds: ['a', bad], opacity: 0.4 });
      expect(result).toMatchObject({ success: false, error_code: 'clip_effects_refused' });
      expect(JSON.stringify(result)).toContain(bad);
      expect(JSON.stringify(context.timelineState)).toBe(before);
    }
  });

  it('⑪ 参数校验：opacity 越界 / 缺省 / 13 个 clipIds / 空 clipIds 抛错', () => {
    const validate = (args: Record<string, unknown>) => validateToolArguments(
      toolOf(newContext(), 'set_clip_opacity') as never,
      { type: 'toolCall', id: 'tc', name: 'set_clip_opacity', arguments: args });
    expect(() => validate({ clipIds: ['a'], opacity: 0.5 })).not.toThrow();
    expect(() => validate({ clipIds: ['a'], opacity: -0.1 })).toThrow();
    expect(() => validate({ clipIds: ['a'], opacity: 1.1 })).toThrow();
    expect(() => validate({ clipIds: ['a'] })).toThrow();
    expect(() => validate({ clipIds: [], opacity: 0.5 })).toThrow();
    const thirteen = Array.from({ length: 13 }, (_, i) => `c${i}`);
    expect(() => validate({ clipIds: thirteen, opacity: 0.5 })).toThrow();
  });

  it('⑪b 运行时再拒（绕过 schema）：opacity 非有限/越界 → invalid_clip_opacity', async () => {
    for (const opacity of [-0.1, 1.1, NaN, '0.5' as unknown as number]) {
      const context = newContext();
      const result = await call(context, { clipIds: ['a'], opacity });
      expect(result).toMatchObject({ success: false, error_code: 'invalid_clip_opacity' });
    }
  });

  it('⑫ 守卫：opacity 2 / NaN / 字符串 → invalid-time；0.3 合法；空载荷仍 invalid-time', () => {
    const base = { type: 'update_clip_effects' as const, clipId: 'a' };
    expect(validateOperationTargets(makeState(), { ...base, opacity: 2 } as UpdateClipEffectsOperation))
      .toMatchObject({ ok: false, reason: 'invalid-time' });
    expect(validateOperationTargets(makeState(), { ...base, opacity: NaN } as UpdateClipEffectsOperation))
      .toMatchObject({ ok: false, reason: 'invalid-time' });
    expect(validateOperationTargets(makeState(), { ...base, opacity: '0.5' } as unknown as UpdateClipEffectsOperation))
      .toMatchObject({ ok: false, reason: 'invalid-time' });
    expect(validateOperationTargets(makeState(), { ...base, opacity: 0.3 } as UpdateClipEffectsOperation))
      .toEqual({ ok: true });
    expect(validateOperationTargets(makeState(), base as UpdateClipEffectsOperation))
      .toMatchObject({ ok: false, reason: 'invalid-time' });
  });

  it('⑬ 三态：缺省不动已有 0.3，null 清除字段，number 覆盖', async () => {
    const state = { value: makeState() };
    const applier = makeApplier(state);
    await applier.apply({ type: 'update_clip_effects', clipId: 'a', opacity: 0.3 }, 'tc-1');
    expect(findItem(state.value, 'a').opacity).toBe(0.3);
    await applier.apply({ type: 'update_clip_effects', clipId: 'a', cameraMotion: null }, 'tc-2');
    expect(findItem(state.value, 'a').opacity).toBe(0.3);
    await applier.apply({ type: 'update_clip_effects', clipId: 'a', opacity: 0.7 }, 'tc-3');
    expect(findItem(state.value, 'a').opacity).toBe(0.7);
    await applier.apply({ type: 'update_clip_effects', clipId: 'a', opacity: null }, 'tc-4');
    expect(findItem(state.value, 'a').opacity).toBeUndefined();
  });

  it('⑬b opacity 0 保留为 0（不被 ?? 兜成 1）', async () => {
    const context = newContext();
    const result = await call(context, { clipIds: ['a'], opacity: 0 });
    expect(result.success).toBe(true);
    expect(findItem(context.timelineState, 'a').opacity).toBe(0);
  });

  it('⑭ AgentEventRouter 单条 operation 路径写 opacity', async () => {
    const state = { value: makeState() };
    const stateManager = new AgentStateManager('m');
    stateManager.addToolCall({ id: 'tc-1', name: 'set_clip_opacity', params: {}, status: 'executing' });
    const router = new AgentEventRouter({ stateManager, operationApplier: makeApplier(state) });
    await router.handleEvent({ type: 'tool_result', toolCallId: 'tc-1', toolName: 'set_clip_opacity',
      result: { success: true },
      operation: { type: 'update_clip_effects', clipId: 'a', opacity: 0.5 } } as never);
    expect(findItem(state.value, 'a').opacity).toBe(0.5);
  });

  it('⑭b 批量结果经 AgentEventRouter 落地并可整体撤销', async () => {
    const context = newContext();
    const details = await call(context, { clipIds: ['a', 'b'], opacity: 0.5 });
    const state = { value: makeState() };
    const applier = makeApplier(state);
    const stateManager = new AgentStateManager('m');
    stateManager.addToolCall({ id: 'tc-1', name: 'set_clip_opacity', params: {}, status: 'executing' });
    const router = new AgentEventRouter({ stateManager, operationApplier: applier });
    await router.handleEvent({ type: 'tool_result', toolCallId: 'tc-1', toolName: 'set_clip_opacity',
      result: details, operation: context.operations.get('tc-1') } as never);
    expect(findItem(state.value, 'a').opacity).toBe(0.5);
    expect(findItem(state.value, 'b').opacity).toBe(0.5);
    expect(applier.undoOperation('tc-1')).toEqual({ ok: true });
    expect(findItem(state.value, 'a').opacity).toBeUndefined();
    expect(findItem(state.value, 'b').opacity).toBeUndefined();
  });
});
