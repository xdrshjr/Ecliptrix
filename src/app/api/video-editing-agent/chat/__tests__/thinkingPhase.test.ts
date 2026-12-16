// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChatMessage } from '@/types';
import type { SSEEvent } from '@/lib/video-editing-agent/types';

const mocks = vi.hoisted(() => ({ streamLlmChat: vi.fn() }));

vi.mock('@/lib/llm/streamLlmChat', () => ({
  streamLlmChat: mocks.streamLlmChat,
}));

import { performThinkingPhase, type ThinkingPhaseConfig } from '../thinkingPhase';

const config: ThinkingPhaseConfig = {
  apiUrl: 'https://fixture.invalid',
  apiKey: 'key',
  model: 'deepseek-reasoner',
  apiType: 'openai',
};

/** 把 mock 的 yield 事件包装成 AsyncGenerator（streamLlmChat 的真实形态）。 */
function generatorOf(events: unknown[]) {
  return async function* () {
    for (const event of events) yield event;
  };
}

function makeSend() {
  const events: SSEEvent[] = [];
  const send = (data: SSEEvent | string) => {
    if (typeof data !== 'string') events.push(data);
  };
  return { events, send };
}

function run(options: {
  model?: string;
  contextWindowTokens?: number;
  events: unknown[];
}) {
  const { events, send } = makeSend();
  const encoder = new TextEncoder();
  const controller = { enqueue: () => undefined } as unknown as ReadableStreamDefaultController;
  const history: ChatMessage[] = [{ role: 'user', content: '上一轮' } as ChatMessage];
  return {
    events,
    promise: performThinkingPhase(
      send,
      encoder,
      controller,
      '把开头剪掉',
      history,
      null,
      [],
      { ...config, model: options.model ?? config.model },
      new AbortController().signal,
      null,
      options.contextWindowTokens ?? 128000,
    ),
  };
}

function warnTexts(calls: unknown[][]) {
  return calls.map(args => args.map(String).join(' '));
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe('performThinkingPhase（思考阶段预算接线）', () => {
  // T9：推理模型 128k，先 part 内容再 502 截断 → maxTokens 4096，日志 cause=model_truncated。
  it('T9 推理模型 128k 发送 maxTokens=4096，截断归因 model_truncated', async () => {
    mocks.streamLlmChat.mockImplementation(generatorOf([
      { kind: 'content', text: '计划' },
      { kind: 'error', status: 502, code: 'LLM_OUTPUT_TRUNCATED', message: 'LLM_OUTPUT_TRUNCATED' },
    ]));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { events, promise } = run({ model: 'deepseek-reasoner', contextWindowTokens: 128000, events: [] });
    await promise;

    expect(mocks.streamLlmChat).toHaveBeenCalledTimes(1);
    expect(mocks.streamLlmChat.mock.calls[0][0]).toMatchObject({ maxTokens: 4096 });
    const text = warnTexts(warn.mock.calls as unknown[][]).join('\n');
    expect(text).toContain('[ThinkingPhase] LLM call failed:');
    expect(text).toContain('cause=model_truncated');
    expect(text).toContain('maxTokens=4096');
    expect(events.map(e => e.type)).toEqual(['thinking_start', 'thinking_delta', 'thinking_end']);
  });

  // T10：16384 窗口下推理模型被窗口封顶到 2048 → cause=cap_too_small。
  it('T10 16384 窗口下推理模型 maxTokens=2048，日志 cap_too_small / constrainedBy=window', async () => {
    mocks.streamLlmChat.mockImplementation(generatorOf([
      { kind: 'error', status: 502, code: 'LLM_OUTPUT_TRUNCATED', message: 'LLM_OUTPUT_TRUNCATED' },
    ]));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { promise } = run({ model: 'deepseek-reasoner', contextWindowTokens: 16384, events: [] });
    await promise;

    expect(mocks.streamLlmChat.mock.calls[0][0]).toMatchObject({ maxTokens: 2048 });
    const text = warnTexts(warn.mock.calls as unknown[][]).join('\n');
    expect(text).toContain('cause=cap_too_small');
    expect(text).toContain('constrainedBy=window');
  });

  // T11：普通模型 128k 正常两块内容 → 两次 thinking_delta，结尾 thinking_end。
  it('T11 普通模型 128k 发送 maxTokens=2048，正常结束时事件序列完整', async () => {
    mocks.streamLlmChat.mockImplementation(generatorOf([
      { kind: 'content', text: '分析' },
      { kind: 'content', text: '总结' },
    ]));
    const { events, promise } = run({ model: 'gpt-4o', contextWindowTokens: 128000, events: [] });
    await promise;

    expect(mocks.streamLlmChat.mock.calls[0][0]).toMatchObject({ maxTokens: 2048 });
    expect(events.map(e => e.type)).toEqual([
      'thinking_start',
      'thinking_delta',
      'thinking_delta',
      'thinking_end',
    ]);
  });

  // T11b：env override 压低上限 → cap_too_small / constrainedBy=override。
  it('T11b THINKING_PHASE_MAX_TOKENS=1024 生效，截断归因 cap_too_small', async () => {
    vi.stubEnv('THINKING_PHASE_MAX_TOKENS', '1024');
    mocks.streamLlmChat.mockImplementation(generatorOf([
      { kind: 'error', status: 502, code: 'LLM_OUTPUT_TRUNCATED', message: 'LLM_OUTPUT_TRUNCATED' },
    ]));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { promise } = run({ model: 'gpt-4o', contextWindowTokens: 128000, events: [] });
    await promise;

    expect(mocks.streamLlmChat.mock.calls[0][0]).toMatchObject({ maxTokens: 1024 });
    const text = warnTexts(warn.mock.calls as unknown[][]).join('\n');
    expect(text).toContain('cause=cap_too_small');
    expect(text).toContain('constrainedBy=override');
    expect(text).toContain('desired=2048');
  });
});
