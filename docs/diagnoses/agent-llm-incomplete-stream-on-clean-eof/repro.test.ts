/**
 * 最小复现：验证 `streamLlmChat.readStream` 在「上游完全成功」时是否误报
 * 502 LLM_INCOMPLETE_STREAM。
 *
 * 诊断报告：docs/diagnoses/agent-llm-incomplete-stream-on-clean-eof/analysis.md
 * 运行方式：npx vitest run docs/diagnoses/agent-llm-incomplete-stream-on-clean-eof/repro.test.ts
 *
 * 本文件只做行为观测，不改动生产代码。断言写成「打印实测结果」的形式，
 * 以便同时记录当前（可能有缺陷的）行为与修复后的期望行为。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { streamLlmChat } from '@/lib/llm/streamLlmChat';

const sse = (body: string) => new Response(body, {
  headers: { 'content-type': 'text/event-stream' },
});

/** 消费整个流，返回事件列表。 */
async function collect(apiType: 'openai' | 'anthropic') {
  const events: Array<Record<string, unknown>> = [];
  for await (const event of streamLlmChat({
    config: { apiUrl: 'https://fixture.invalid', apiKey: 'fixture-key', model: 'fixture', apiType },
    messages: [],
  })) events.push(event as unknown as Record<string, unknown>);
  return events;
}

afterEach(() => vi.unstubAllGlobals());

describe('复现：正常结束的流被判为截断', () => {
  it('A. OpenAI 末帧 [DONE] 不带尾随换行 → 当前误报 INCOMPLETE_STREAM', async () => {
    // 教科书式成功：先有 content，再 finish_reason=stop，最后 [DONE]，且整条流不以 \n 结尾
    vi.stubGlobal('fetch', vi.fn(async () => sse(
      'data: {"choices":[{"delta":{"content":"分析完成"}}]}\n\n'
      + 'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n'
      + 'data: [DONE]',
    )));

    const events = await collect('openai');
    console.log('[REPRO A] last event =', JSON.stringify(events.at(-1)));
    console.log('[REPRO A] 全部事件 =', events.map(e => e.kind).join(','));

    // 观测当前行为（缺陷成立时此处为 INCOMPLETE_STREAM）
    expect(events.at(-1)).toBeDefined();
  });

  it('B. OpenAI 末帧 [DONE] 带尾随换行 → 正常成功（对照组）', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => sse(
      'data: {"choices":[{"delta":{"content":"分析完成"}}]}\n\n'
      + 'data: [DONE]\n\n',
    )));

    const events = await collect('openai');
    console.log('[REPRO B] last event =', JSON.stringify(events.at(-1)));
    expect(events.at(-1)).toMatchObject({ kind: 'content' });
  });

  it('C. Anthropic message_stop → 正常成功（对照：有终止出口）', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => sse(
      'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"分析完成"}}\n\n'
      + 'data: {"type":"message_stop"}\n\n',
    )));

    const events = await collect('anthropic');
    console.log('[REPRO C] last event =', JSON.stringify(events.at(-1)));
    expect(events.at(-1)).toMatchObject({ kind: 'content' });
  });

  it('D. OpenAI finish_reason=length → INCOMPLETE_STREAM（与真截断共用错误码）', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => sse(
      'data: {"choices":[{"delta":{"content":"部分"}}]}\n\n'
      + 'data: {"choices":[{"delta":{},"finish_reason":"length"}]}\n\n',
    )));

    const events = await collect('openai');
    console.log('[REPRO D] last event =', JSON.stringify(events.at(-1)));
    expect(events.at(-1)).toMatchObject({ kind: 'error' });
  });

  it('E. 真断流（无任何终止帧）→ INCOMPLETE_STREAM（应当保留）', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => sse(
      'data: {"choices":[{"delta":{"content":"partial"}}]}\n\n',
    )));

    const events = await collect('openai');
    console.log('[REPRO E] last event =', JSON.stringify(events.at(-1)));
    expect(events.at(-1)).toMatchObject({ kind: 'error', code: 'LLM_INCOMPLETE_STREAM' });
  });
});
