/**
 * 最小复现（诊断件，不改生产代码）：同一特效错误反馈链路的 5 项问题。
 *
 * 运行：
 *   npx vitest run --config docs/diagnoses/effects-error-feedback-chain/repro.config.ts
 *
 * 复现 1：图片片段走 get_effect_target 得到误导性的 EFFECT_SOURCE_RANGE_INVALID
 * 复现 2：clip_effects / effects_tools 的「一步自纠」拒绝没有 error_details.failure_class，
 *        连续 5 次会把整轮熔断器打掉（agent.ts:614-617 只读嵌套字段）
 * 复现 3：后端 409 EFFECT_DRAFT_INCOMPLETE 的 error_details.fields 在 effectRequest 被丢弃
 * 复现 4：5 个 render job 错误码在 en/zh effects.errors 中不存在（界面只显示 Failed）
 * 复现 5：CLIP_EFFECTS usage hint 的 in/out 与实 schema transitionIn/transitionOut 不一致，
 *        且 AJV 在 execute 之前直接判 Validation failed
 */
import { describe, expect, it, vi, afterEach } from 'vitest';
import { validateToolArguments } from '@mariozechner/pi-ai';
import type { Agent, AgentEvent } from '@mariozechner/pi-agent-core';
import type { SSEEvent, ToolContext } from '@/lib/video-editing-agent/types';
import { createVideoEditingAgent, subscribeAgentEvents } from '@/lib/video-editing-agent/agent';
import { createDefaultAgentTimelineState } from '@/lib/video-editing-agent/defaultTimeline';
import { createToolRegistry } from '@/lib/video-editing-agent/tools';
import { createClipEffectsTools } from '@/lib/video-editing-agent/tools/clipEffectsTools';
import { effectRequest } from '@/lib/video-editing-agent/tools/effectsCatalogTools';
import { getCategoryUsageHints } from '@/lib/video-editing-agent/promptParts';
import { translations } from '@/lib/i18n';

afterEach(() => { vi.unstubAllGlobals(); });

function contextWithImage() {
  const state = createDefaultAgentTimelineState();
  state.tracks[0].items.push({
    id: 'img-clip', name: '图片片段', type: 'video', startTime: 0, duration: 4,
    trackId: 'video-track-1', color: '#000', materialId: 'img-material',
    clipStart: 0, clipEnd: 4, originalMaterialType: 'image',
  } as never);
  return createVideoEditingAgent({
    projectId: 'p', timelineState: state,
    materials: [{ id: 'img-material', type: 'image', name: '图',
      url: '/api/storage/files/image.png' } as never],
    apiBaseUrl: 'http://agent.test', llmApiUrl: 'http://llm.test',
    llmApiKey: 'test', llmModel: 'gpt-4o-mini', conversationHistory: [],
  }).toolContext;
}

const ASSET_ID = '440b733a-6096-452d-85ac-24d9633d8883';
const DRAFT_ID = '6dd20780-9649-4238-9110-76605edc0b70';

const outputAsset = () => ({
  asset_id: ASSET_ID, project_id: 'p', kind: 'output-video',
  sha256: 'a'.repeat(64), url: '/api/storage/files/effects/projects/p/outputs/j/video.mp4',
  storage_key: 'effects/projects/p/outputs/j/video.mp4', bytes: 1024,
  width: 1080, height: 1920, duration_seconds: 4,
  created_at: '2026-12-17T00:00:00+00:00',
});

function subscribeToFakeAgent() {
  let listener: ((event: AgentEvent) => void) | null = null;
  const agent = {
    subscribe: (fn: (event: AgentEvent) => void) => {
      listener = fn;
      return () => undefined;
    },
    abort: () => undefined,
  } as unknown as Agent;
  const sent: SSEEvent[] = [];
  const toolContext = { operations: new Map() } as unknown as ToolContext;
  subscribeAgentEvents(agent, toolContext, event => sent.push(event));
  return {
    emit: (event: Record<string, unknown>) => listener?.(event as unknown as AgentEvent),
    errors: () => sent.filter(event => event.type === 'error'),
  };
}

describe('复现 1：图片片段只支持新轨插入，get_effect_target 却报源范围错误', () => {
  it('get_effect_target(targetClipId=图片片段) 返回 EFFECT_TARGET_IMAGE_INSERT_ONLY，带 next_step', async () => {
    vi.stubGlobal('fetch', vi.fn(async () =>
      Response.json({ success: true, data: outputAsset() })));
    const ctx = contextWithImage();
    const tool = createToolRegistry(ctx).getAllTools()
      .find(item => item.name === 'get_effect_target')!;
    const result = await tool.execute('call', { assetId: ASSET_ID, targetClipId: 'img-clip' });
    const details = result.details as Record<string, unknown>;
    console.log('[REPRO 1] get_effect_target(image clip) details =', JSON.stringify(details));
    expect(details).toMatchObject({ success: false, error_code: 'EFFECT_TARGET_IMAGE_INSERT_ONLY',
      failureClass: 'user_input' });
    expect(details.error_details).toMatchObject({ failure_class: 'user_input', retryable: false });
    expect(String(details.next_step)).toContain("mode:'insert'");
  });
});

describe('复现 2：结构化拒绝缺 error_details.failure_class，连续 5 次触发熔断', () => {
  it('clip_effects 拒绝在顶层与 error_details 都带 failure_class', async () => {
    const ctx = contextWithImage();
    const tool = createClipEffectsTools(ctx).find(item => item.name === 'set_clip_transition')!;
    const result = await tool.execute('call', {
      clipIds: ['ghost'], transitionIn: { type: 'fade', duration: 0.5 },
    } as never);
    const details = result.details as Record<string, unknown>;
    console.log('[REPRO 2a] clip_effects refusal details =', JSON.stringify(details));
    expect(details).toMatchObject({ success: false, error_code: 'clip_effects_refused',
      failureClass: 'user_input' });
    expect(details.error_details).toMatchObject({ failure_class: 'user_input', retryable: false });
  });

  it('5 次 clip_effects 拒绝不再触发熔断（分类豁免）', async () => {
    const ctx = contextWithImage();
    const tool = createClipEffectsTools(ctx).find(item => item.name === 'set_clip_transition')!;
    const refusal = (await tool.execute('call', {
      clipIds: ['ghost'], transitionIn: { type: 'fade', duration: 0.5 },
    } as never)).details;
    const run = subscribeToFakeAgent();
    for (let i = 0; i < 5; i += 1) {
      run.emit({ type: 'tool_execution_end', toolCallId: `r-${i}`,
        toolName: 'set_clip_transition', isError: false,
        result: { content: [{ type: 'text', text: '{}' }], details: refusal } });
    }
    console.log('[REPRO 2b] errors after 5 clip_effects refusals =',
      JSON.stringify(run.errors()));
    expect(run.errors()).toEqual([]);
  });

  it('effects_tools 的 makeEffectTool 错误结果在顶层与 error_details 都带 failure_class', async () => {
    const ctx = contextWithImage();
    const tool = createToolRegistry(ctx).getAllTools()
      .find(item => item.name === 'list_effect_templates')!;
    const result = await tool.execute('call', { limit: 13 });
    const details = result.details as Record<string, unknown>;
    console.log('[REPRO 2c] makeEffectTool ZodError details =', JSON.stringify(details));
    expect(details).toMatchObject({ success: false, error_code: 'EFFECT_INVALID_ARGUMENT',
      failureClass: 'validation',
      error_details: { failure_class: 'validation', retryable: false } });
  });

  it('5 次 effects_tools 参数拒绝不再触发熔断', async () => {
    const ctx = contextWithImage();
    const tool = createToolRegistry(ctx).getAllTools()
      .find(item => item.name === 'list_effect_templates')!;
    const refusal = (await tool.execute('call', { limit: 13 })).details;
    const run = subscribeToFakeAgent();
    for (let i = 0; i < 5; i += 1) {
      run.emit({ type: 'tool_execution_end', toolCallId: `e-${i}`,
        toolName: 'list_effect_templates', isError: false,
        result: { content: [{ type: 'text', text: '{}' }], details: refusal } });
    }
    console.log('[REPRO 2d] errors after 5 effects_tools refusals =',
      JSON.stringify(run.errors()));
    expect(run.errors()).toEqual([]);
  });
});

describe('复现 3：EFFECT_DRAFT_INCOMPLETE 的 error_details.fields 被丢弃', () => {
  it('effectRequest 抛出的 EffectRequestError 带 message 与白名单 details', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({
      success: false, message: '草稿尚未完成', error_code: 'EFFECT_DRAFT_INCOMPLETE',
      error_details: { fields: [{ path: 'content.title', code: 'EFFECT_DRAFT_INCOMPLETE' }] },
    }, { status: 409 })));
    const ctx = contextWithImage();
    ctx.projectId = 'p';
    try {
      await effectRequest(ctx, '/projects/p/drafts');
      throw new Error('expected effectRequest to throw');
    } catch (error) {
      const err = error as { code?: string; message?: string; status?: number;
        details?: unknown };
      console.log('[REPRO 3a] EffectRequestError =', JSON.stringify({
        code: err.code, status: err.status, message: err.message, details: err.details }));
      expect(err.code).toBe('EFFECT_DRAFT_INCOMPLETE');
      expect(err.status).toBe(409);
      expect(err.message).toBe('草稿尚未完成');
      expect(err.details).toEqual({ fields: [{ path: 'content.title',
        code: 'EFFECT_DRAFT_INCOMPLETE' }] });
    }
  });

  it('create_effect_draft 回 {success:false, error_code, failureClass, error_details.fields}', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({
      success: false, message: '草稿尚未完成', error_code: 'EFFECT_DRAFT_INCOMPLETE',
      error_details: { fields: [{ path: 'content.title', code: 'EFFECT_DRAFT_INCOMPLETE' }] },
    }, { status: 409 })));
    const ctx = contextWithImage();
    const tool = createToolRegistry(ctx).getAllTools()
      .find(item => item.name === 'create_effect_draft')!;
    const result = await tool.execute('call', { templateId: 'title-rise', draftId: DRAFT_ID });
    const details = result.details as Record<string, unknown>;
    console.log('[REPRO 3b] create_effect_draft details =', JSON.stringify(details));
    expect(details).toMatchObject({ success: false, error_code: 'EFFECT_DRAFT_INCOMPLETE',
      error: '草稿尚未完成', failureClass: 'validation',
      error_details: { failure_class: 'validation', retryable: false,
        fields: [{ path: 'content.title', code: 'EFFECT_DRAFT_INCOMPLETE' }] } });
  });
});

describe('复现 4：5 个 render job 错误码在 en/zh effects.errors 中缺失', () => {
  const missing = ['EFFECT_MEDIA_DECODE_FAILED', 'EFFECT_INPUT_TOO_LARGE',
    'EFFECT_RENDER_INTERRUPTED', 'EFFECT_RENDER_TIMEOUT', 'EFFECT_PROJECT_CLOSING'];

  it.each(missing)('%s 在 en 与 zh-CN 的 effects.errors 中均存在且非空', code => {
    const en = translations.en.effects.errors;
    const zh = translations['zh-CN'].effects.errors;
    console.log(`[REPRO 4] ${code} en=`, en[code], 'zh=', zh[code]);
    expect(String(en[code]).length).toBeGreaterThan(0);
    expect(String(zh[code]).length).toBeGreaterThan(0);
  });
});

describe('复现 5：CLIP_EFFECTS usage hint 与 clipEffectsTools schema 不一致', () => {
  it('hint 写 transitionIn/transitionOut，与 schema 一致', () => {
    const hint = getCategoryUsageHints('clip_effects');
    console.log('[REPRO 5a] hint transition fragment =',
      hint.slice(hint.indexOf('set_clip_transition'), hint.indexOf('set_clip_transition') + 100));
    expect(hint).toContain('transitionIn?/transitionOut?');
    expect(hint).not.toContain('in?/out?');
    const ctx = contextWithImage();
    const tool = createClipEffectsTools(ctx).find(item => item.name === 'set_clip_transition')!;
    const schema = JSON.stringify(tool.parameters);
    expect(schema).toContain('transitionIn');
    expect(schema).toContain('transitionOut');
    expect(schema).toContain('"additionalProperties":false');
  });

  it('旧的 in/out 写法仍被 AJV 拒，hint 的 transitionIn 写法通过', () => {
    const ctx = contextWithImage();
    const tool = createClipEffectsTools(ctx).find(item => item.name === 'set_clip_transition')!;
    let validationError = '';
    try {
      validateToolArguments(tool as never, {
        type: 'toolCall', id: 'tc', name: 'set_clip_transition',
        arguments: { clipIds: ['img-clip'], in: { type: 'fade', duration: 0.5 } },
      });
    } catch (error) {
      validationError = error instanceof Error ? error.message : String(error);
    }
    console.log('[REPRO 5b] AJV error =', validationError.slice(0, 300));
    expect(validationError).toContain('Validation failed');
    // 正确字段不会抛
    expect(() => validateToolArguments(tool as never, {
      type: 'toolCall', id: 'tc', name: 'set_clip_transition',
      arguments: { clipIds: ['img-clip'], transitionIn: { type: 'fade', duration: 0.5 } },
    })).not.toThrow();
  });
});
