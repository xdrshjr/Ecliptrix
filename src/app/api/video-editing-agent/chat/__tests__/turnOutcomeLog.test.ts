// @vitest-environment node
/**
 * chat route — 熔断/终态 SSE `error` 事件后不再打印「Agent completed successfully」
 * （docs/plans/circuit-breaker-turn-outcome/spec.md §7.2 (3) / AC-4 / AC-5）。
 *
 * 行为测试：mock 依赖后真实 POST，让 subscribeAgentEvents 发出 tool_failures
 * 终态 error 事件，断言响应含该 error 与 [DONE]，且收尾日志走 warn 分支；
 * 对照组（无 error 事件）仍打成功日志。
 *
 * 注：`ResearchRunClient.close` 必须返回 Promise —— route.ts 在 finally 里是
 * `await researchRun.close().catch(() => undefined)`，返回 undefined 会令 .catch 抛 TypeError。
 * Node 22 全局 `crypto.randomUUID` 可用，不需要额外 mock。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  close: vi.fn(async () => undefined),
  subscribeAgentEvents: vi.fn(),
}));

vi.mock('@/lib/server/researchRunClient', () => ({
  ResearchRunClient: class {
    controller = new AbortController();
    close = mocks.close;
  },
  researchSnapshot: async () => ({ contextWindow: 128_000, capabilities: null }),
}));

const fakeAgent = {
  subscribe: () => () => undefined,
  abort: () => undefined,
  prompt: async () => undefined,
  setSteeringMode: () => undefined,
  steer: () => undefined,
};

vi.mock('@/lib/video-editing-agent/agent', () => ({
  createVideoEditingAgent: () => ({
    agent: fakeAgent,
    toolContext: { operations: new Map() },
  }),
  formatErrorDetail: String,
  subscribeAgentEvents: mocks.subscribeAgentEvents,
}));

vi.mock('@/lib/llm/streamLlmChat', () => ({
  normalizeApiType: () => 'openai',
  streamLlmChat: async function* () { /* 空跑 */ },
}));

vi.mock('@/app/api/video-editing-agent/chat/thinkingPhase', () => ({
  performThinkingPhase: async () => undefined,
}));

vi.mock('@/lib/video-editing-agent/skillContext', () => ({
  loadSkillIndex: async () => [],
  buildUserPrompt: () => 'p',
  loadSkillForTurn: async () => ({ ok: false, reason: 'not_found' }),
  sanitizeMentions: () => [],
}));

vi.mock('@/lib/video-editing-agent/crewSettingsLoader', () => ({
  loadCrewSettings: async () => ({ enabled: false, maxParallel: 1, memberTimeoutSeconds: 10 }),
}));

vi.mock('@/lib/server/agentHostSnapshot', () => ({
  agentHostSnapshot: async () => null,
}));

vi.mock('@/lib/server/agentVisionSnapshot', () => ({
  agentVisionLimits: async () => null,
}));

import { POST } from '@/app/api/video-editing-agent/chat/route';

const COMPLETED_LOG = '[VideoEditingAgent] Agent completed successfully';
const FAILED_LOG = '[VideoEditingAgent] Agent ended with an error event — not a successful completion';

async function postTurn() {
  return POST(new NextRequest('http://localhost:3000/api/video-editing-agent/chat', {
    method: 'POST',
    body: JSON.stringify({ messages: [{ role: 'user', content: 'go', timestamp: 1 }] }),
  }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

function stubFetch() {
  vi.stubGlobal('fetch', vi.fn(async (input: unknown) => {
    const url = typeof input === 'string' ? input : String(input);
    if (url.includes('/api/model-settings/resolve/chat')) {
      return Response.json({ success: true, api_key: 'k', api_url: 'http://x', model_name: 'm' });
    }
    return new Response('', { status: 500 });
  }));
}

describe('chat route — 熔断回合日志与终态', () => {
  it('发过 tool_failures error 事件的回合不再打印成功日志，改打 warn', async () => {
    mocks.subscribeAgentEvents.mockImplementation((_agent: unknown, _ctx: unknown, send: (e: unknown) => void) => {
      send({
        type: 'error',
        code: 'tool_failures',
        message: '连续 5 次工具调用失败，已停止。请查看失败步骤的具体原因。',
      });
      return () => undefined;
    });
    stubFetch();
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    const res = await postTurn();
    const text = await res.text();

    expect(text).toContain('"code":"tool_failures"');
    expect(text).toContain('[DONE]');
    expect(log.mock.calls.map(call => call[0])).not.toContain(COMPLETED_LOG);
    expect(warn.mock.calls.flat().join(' ')).toContain(FAILED_LOG);
    expect(mocks.close).toHaveBeenCalledOnce();
  });

  it('无 error 事件的正常回合仍打印成功日志（对照）', async () => {
    mocks.subscribeAgentEvents.mockImplementation(() => () => undefined);
    stubFetch();
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    const res = await postTurn();
    const text = await res.text();

    expect(text).toContain('[DONE]');
    expect(log.mock.calls.map(call => call[0])).toContain(COMPLETED_LOG);
    expect(warn.mock.calls.flat().join(' ')).not.toContain(FAILED_LOG);
  });
});
