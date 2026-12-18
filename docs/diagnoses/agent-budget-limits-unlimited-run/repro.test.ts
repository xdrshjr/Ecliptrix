// @vitest-environment node
/**
 * 回归用例：AI Agent 剪辑预算/次数/时长硬限制解除后的正确行为。
 *
 * 本文件原为「复现当前缺陷」（限制存在并会触发）；修复（方案 A′）之后，
 * 每条断言都反向改为「限制已解除，真实保护仍在」：
 *   - 工具调用 / 模型调用不再有 40 / 80 次上限；
 *   - 工具 schema 不再有 48 KiB 硬门与 12 个按需上限；
 *   - 没有 2 小时硬运行上限；空闲看门狗大幅放宽；
 *   - 研究小队 / 研究 run 次数与寿命上限解除；
 *   - 真实上下文窗口保护（context_budget_exceeded）仍然保留。
 */
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Type, streamSimple, createAssistantMessageEventStream } from '@mariozechner/pi-ai';
import type { AssistantMessage, Context } from '@mariozechner/pi-ai';
import { ToolRegistry } from '@/lib/video-editing-agent/registry/ToolRegistry';
import { ToolActivationState } from '@/lib/video-editing-agent/registry/ToolActivationState';
import { createVideoEditingAgent } from '@/lib/video-editing-agent/agent';
import { createDefaultAgentTimelineState } from '@/lib/video-editing-agent/defaultTimeline';
import { buildAllAgentTools } from '@/lib/video-editing-agent/tools';
import { createToolRegistry } from '@/lib/video-editing-agent/tools';
import { budgetModelContext } from '@/lib/video-editing-agent/modelContextBudget';
import * as timeouts from '@/lib/video-editing-agent/timeouts';
import { MAX_MODEL_CALLS, MAX_TOOL_CALLS } from '@/lib/video-editing-agent/crew/createCrewMember';
import {
  MAX_CREW_CALLS,
  MAX_CREW_MODEL_CALLS,
  MAX_CREW_TOOL_CALLS,
} from '@/lib/video-editing-agent/crew/runCrew';
import { normalizePlanSteps } from '@/lib/video-editing-agent/tools/planTool';

vi.mock('@mariozechner/pi-ai', async importOriginal => {
  const original = await importOriginal<typeof import('@mariozechner/pi-ai')>();
  return { ...original, streamSimple: vi.fn() };
});

describe('回归：AI Agent 剪辑预算与次数上限已解除', () => {
  it('R1：工具调用没有 80 次上限，第 81 次仍然执行', async () => {
    const execute = vi.fn().mockResolvedValue({ content: [], details: { success: true } });
    const registry = new ToolRegistry();
    registry.registerCategory({
      id: 'core', name: 'core', description: '', alwaysAvailable: true,
      tools: [{ name: 'edit', label: '', description: '', parameters: Type.Object({}), execute }],
    });
    const state = new ToolActivationState(registry, ['edit', 'explore_tools']);
    state.offer();
    const tool = buildAllAgentTools(registry, state)[0];
    for (let i = 0; i < 80; i++) await tool.execute(String(i), {});
    const result = await tool.execute('81', {});
    expect(execute).toHaveBeenCalledTimes(81);
    expect(JSON.stringify(result)).not.toContain('tool_call_limit');
  });

  it('R2：模型调用没有 40 次上限，第 41 次仍请求供应商', async () => {
    let modelCalls = 0;
    vi.mocked(streamSimple).mockImplementation((model) => {
      modelCalls += 1;
      // 前 40 次都要求调用工具；第 41 次正常结束。若仍有 40 次上限，
      // 第 41 次会直接返回 model_call_limit 而不会走到这里。
      const message: AssistantMessage = {
        role: 'assistant', api: model.api, provider: model.provider, model: model.id,
        timestamp: Date.now(), stopReason: modelCalls <= 40 ? 'toolUse' : 'stop',
        content: modelCalls <= 40
          ? [{ type: 'toolCall', id: `c${modelCalls}`, name: 'update_plan',
              arguments: { steps: [{ title: '一步', status: 'in_progress' }] } }]
          : [{ type: 'text', text: 'done' }],
        usage: { input: 0, output: 0, totalTokens: 0, cacheRead: 0, cacheWrite: 0,
          cost: { input: 0, output: 0, total: 0, cacheRead: 0, cacheWrite: 0 } },
      };
      const stream = createAssistantMessageEventStream();
      if (message.stopReason === 'stop') {
        stream.push({ type: 'done', reason: 'stop', message });
      } else {
        stream.push({ type: 'done', reason: 'toolUse', message });
      }
      stream.end(message);
      return stream;
    });
    const { agent } = createVideoEditingAgent({
      llmApiUrl: 'https://example.com', llmApiKey: 'fake', llmModel: 'fake',
      apiBaseUrl: 'http://127.0.0.1:9', materials: [],
      timelineState: createDefaultAgentTimelineState(), conversationHistory: [],
    });
    await agent.prompt('一直更新计划');
    expect(modelCalls).toBe(41);
    const messages = agent.state.messages as Array<{ role: string; stopReason?: string; errorMessage?: string }>;
    const errored = messages.filter(m => m.role === 'assistant' && m.stopReason === 'error');
    expect(errored.some(m => (m.errorMessage ?? '').includes('model_call_limit'))).toBe(false);
  });

  it('R3：工具 schema 不再有 48 KiB 硬门；窗口真的装不下才报 context_budget_exceeded', () => {
    const big = (name: string) => ({
      name, label: name, description: 'x'.repeat(2000), parameters: Type.Object({}),
      execute: async () => ({ content: [], details: {} }),
    });
    const tools = Array.from({ length: 30 }, (_, i) => big(`t${i}`));
    const context: Context = { systemPrompt: 'safe', messages: [
      { role: 'user', content: 'hi', timestamp: 1 },
    ], tools };
    // 128k 窗口装得下：不再抛 tool_schema_budget。
    expect(() => budgetModelContext(context, 128000)).not.toThrow('tool_schema_budget');
    // 16k 窗口确实装不下：仍由真实窗口拒绝（错误码不是 tool_schema_budget）。
    expect(() => budgetModelContext(context, 16384)).toThrow('context_budget_exceeded');
  });

  it('R4：按需工具不再有 12 个上限；窗口额度足够时全部保留，额度不足时驱逐/拒绝', () => {
    const registry = new ToolRegistry();
    registry.registerCategory({
      id: 'web', name: 'Web', description: '', alwaysAvailable: false,
      tools: Array.from({ length: 16 }, (_, i) => ({
        name: `web_${i}`, label: '', description: 'Read public data',
        parameters: Type.Object({}), execute: async () => ({ content: [], details: {} }),
      })),
    });
    const state = new ToolActivationState(registry, []);
    for (let i = 0; i < 16; i += 4) {
      state.load('web', Array.from({ length: 4 }, (_, j) => `web_${i + j}`));
    }
    // 16 个按需工具全部保留（不再被 12 截断）。
    expect(state.offer()).toHaveLength(16);
    // 4 个巨大 schema 一次加载且无旧工具可驱逐时，仍会在额度不足时拒绝。
    const huge = new ToolRegistry();
    huge.registerCategory({
      id: 'huge', name: 'Huge', description: '', alwaysAvailable: false,
      tools: Array.from({ length: 4 }, (_, i) => ({
        name: `h${i}`, label: '', description: 'x'.repeat(30000),
        parameters: Type.Object({}), execute: async () => ({ content: [], details: {} }),
      })),
    });
    const hugeState = new ToolActivationState(huge, []);
    hugeState.setSchemaBudget(0);
    expect(() => hugeState.load('huge')).toThrow('tool_schema_budget');
  });

  it('R5：没有 2 小时硬运行上限；空闲看门狗放宽到 24 小时', () => {
    expect('AGENT_MAX_DURATION_MS' in timeouts).toBe(false);
    expect(timeouts.AGENT_IDLE_TIMEOUT_MS).toBe(86_400_000);
  });

  it('R6：研究小队成员与整轮均不设次数上限', () => {
    expect(MAX_MODEL_CALLS).toBe(Number.POSITIVE_INFINITY);
    expect(MAX_TOOL_CALLS).toBe(Number.POSITIVE_INFINITY);
    expect(MAX_CREW_CALLS).toBe(Number.POSITIVE_INFINITY);
    expect(MAX_CREW_TOOL_CALLS).toBe(Number.POSITIVE_INFINITY);
    expect(MAX_CREW_MODEL_CALLS).toBe(Number.POSITIVE_INFINITY);
  });

  it('R7：研究 run 不再有 80 个 call id 与 2 小时寿命硬上限', () => {
    const source = readFileSync(
      resolve(process.cwd(), 'backend-services/basic-service/app/services/web_research/run_registry.py'),
      'utf-8',
    );
    expect(source).not.toContain('len(identifiers) >= 80');
    expect(source).not.toContain('min(remaining_ms, 7200000)');
  });

  it('R8：计划上限改为 schema 声明的 20 步', () => {
    const raw = Array.from({ length: 20 }, (_, i) => ({
      title: `第 ${i + 1} 步`, status: i === 0 ? 'in_progress' : 'pending',
    }));
    const { steps } = normalizePlanSteps(raw);
    expect(steps).toHaveLength(20);
  });

  it('R9：真注册表测量：常驻 core schema 与全部 92 个工具 schema 字节数', () => {
    const { toolContext } = createVideoEditingAgent({
      llmApiUrl: 'https://example.com', llmApiKey: 'fake', llmModel: 'fake',
      apiBaseUrl: 'http://127.0.0.1:9', materials: [],
      timelineState: createDefaultAgentTimelineState(), conversationHistory: [],
    });
    const registry = createToolRegistry(toolContext);
    const all = registry.getAllTools();
    const wire = (tools: typeof all) => new TextEncoder().encode(JSON.stringify(
      tools.map(({ name, description, parameters }) => ({ name, description, parameters })),
    )).length;
    const core = [...registry.getAlwaysAvailableTools(),
      ...all.filter(t => ['search_video', 'materialize_video', 'search_image', 'search_audio',
        'generate_ai_image', 'generate_ai_video', 'generate_tts', 'batch_generate_tts',
        'generate_video_script', 'expand_video_script', 'generate_storyboard',
        'describe_storyboard', 'batch_storyboard_video', 'compose_storyboard',
        'add_material_to_library', 'bash', 'read_file', 'write_file',
        'http_request', 'download_url', 'diagnose_url'].includes(t.name))];
    const uniqCore = Array.from(new Map(core.map(t => [t.name, t])).values());
    console.log(`[repro] total=${all.length} tools ${wire(all)} bytes; core=${uniqCore.length} tools ${wire(uniqCore)} bytes`);
    expect(wire(all)).toBeGreaterThan(48 * 1024);
    expect(wire(uniqCore)).toBeLessThan(48 * 1024);
  });

  it('R10：装载全部按需类别后，工具 schema 不再触发 48 KiB 硬门（超过 12 个也保留）', () => {
    const { toolContext } = createVideoEditingAgent({
      llmApiUrl: 'https://example.com', llmApiKey: 'fake', llmModel: 'fake',
      apiBaseUrl: 'http://127.0.0.1:9', materials: [],
      timelineState: createDefaultAgentTimelineState(), conversationHistory: [],
    });
    const registry = createToolRegistry(toolContext);
    const isYolo = false;
    const coreNames = [
      ...registry.getAlwaysAvailableTools().map(t => t.name),
      ...['update_plan', 'ask_user', 'check_timeline', 'use_skill', 'search_video',
        'materialize_video', 'search_image', 'search_audio', 'generate_ai_image',
        'generate_ai_video', 'generate_tts', 'batch_generate_tts',
        'generate_video_script', 'expand_video_script', 'generate_storyboard',
        'describe_storyboard', 'batch_storyboard_video', 'compose_storyboard',
        'add_material_to_library'].filter(n => !isYolo || n !== 'ask_user'),
      ...['bash', 'read_file', 'write_file', 'http_request', 'download_url', 'diagnose_url'],
      'explore_tools',
    ];
    const activation = new ToolActivationState(registry, coreNames);
    // 默认不呼叫 setSchemaBudget 时不设上限（实际请求里由 agent.ts 按窗口派生）。
    const categories = registry.getCategorySummaries()
      .filter(c => !c.alwaysAvailable).map(c => c.id);
    let hitLoadBudget = false;
    for (const categoryId of categories) {
      const tools = registry.getCategoryTools(categoryId).map(t => t.name);
      for (let i = 0; i < tools.length; i += 4) {
        try {
          activation.load(categoryId, tools.slice(i, i + 4));
        } catch (error) {
          if (error instanceof Error && error.message === 'tool_schema_budget') {
            hitLoadBudget = true;
            break;
          }
        }
      }
      if (hitLoadBudget) break;
    }
    const offered = activation.offer();
    const explore = buildAllAgentTools(registry, activation).find(t => t.name === 'explore_tools')!;
    const requestTools = [...offered, explore].map(({ name, description, parameters }) => ({
      name, description, parameters,
    }));
    const requestBytes = new TextEncoder().encode(JSON.stringify(requestTools)).length;
    console.log(`[repro] offered=${offered.length}, requestBytes=${requestBytes}, hitLoadBudget=${hitLoadBudget}`);
    expect(hitLoadBudget).toBe(false);
    expect(offered.length).toBeGreaterThan(40);
    // 128k 窗口下，即便工具条数很多（超过 12 个）也不再抛 tool_schema_budget。
    const context = { systemPrompt: 'safe', tools: requestTools,
      messages: [{ role: 'user' as const, content: 'hi', timestamp: 1 }] };
    expect(() => budgetModelContext(context, 128000)).not.toThrow('tool_schema_budget');
  });
});
