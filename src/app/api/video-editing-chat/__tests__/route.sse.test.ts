/**
 * @vitest-environment node
 *
 * `/api/video-editing-chat` 服务端 SSE 转发解码测试（AC-R2-13，评审 RV3-01）。
 *
 * 用 mock 上游 fetch 返回分片的 ReadableStream：把「你」的 3 个 UTF-8 字节
 * 拆到两块、最后一行无 `\n` 结尾，验证转发出的 SSE 文本不含 U+FFFD 且不丢末行。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '../route';

const encoder = new TextEncoder();
const enc = (text: string) => encoder.encode(text);

function request(body: unknown) {
  return new NextRequest('http://localhost:3000/api/video-editing-chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function upstreamStream(chunks: Uint8Array[]) {
  let i = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (i >= chunks.length) {
        controller.close();
        return;
      }
      controller.enqueue(chunks[i++]);
    },
  });
}

/** 在字节流中查找 needle 首次出现的下标。 */
function indexOfBytes(haystack: Uint8Array, needle: Uint8Array): number {
  for (let i = 0; i <= haystack.length - needle.length; i += 1) {
    let match = true;
    for (let j = 0; j < needle.length; j += 1) {
      if (haystack[i + j] !== needle[j]) { match = false; break; }
    }
    if (match) return i;
  }
  return -1;
}

describe('POST /api/video-editing-chat — SSE 转发解码 (AC-R2-13)', () => {
  beforeEach(() => {
    process.env.LLM_API_KEY = 'sk-test';
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('汉字跨块不产生 U+FFFD，末行无换行时不丢，: stream-start 仍转发', async () => {
    const full = enc(
      `data: {"choices":[{"delta":{"content":"你"}}]}\n` +
      `data: {"choices":[{"delta":{"content":"好"}}]}` // 末行无换行
    );
    const cut = indexOfBytes(full, encoder.encode('你')) + 2; // 拆在「你」的第 2 字节后
    expect(cut).toBeGreaterThan(2);
    const chunks = [full.slice(0, cut), full.slice(cut)];

    vi.stubGlobal('fetch', vi.fn(async () => new Response(upstreamStream(chunks), {
      status: 200,
      headers: { 'content-type': 'text/event-stream' },
    })));

    const res = await POST(request({
      taskId: 't1',
      messages: [{ id: 'm1', role: 'user', content: '你好', timestamp: new Date().toISOString() }],
    }));
    expect(res.status).toBe(200);
    const text = await res.text();

    expect(text).toContain(': stream-start');
    expect(text).toContain('data: {"content":"你"}');
    expect(text).toContain('data: {"content":"好"}');
    expect(text).not.toContain('\uFFFD');
  });

  it('上游 [DONE] 原样转发，且 data: 无空格前缀同样被识别', async () => {
    const full = enc(
      'data:{"choices":[{"delta":{"content":"A"}}]}\n' +
      'data:[DONE]\n'
    );
    vi.stubGlobal('fetch', vi.fn(async () => new Response(
      upstreamStream([full]), { status: 200 })));

    const res = await POST(request({
      taskId: 't2',
      messages: [{ id: 'm1', role: 'user', content: 'hi', timestamp: new Date().toISOString() }],
    }));
    const text = await res.text();
    expect(text).toContain('data: {"content":"A"}');
    expect(text).toContain('data: [DONE]');
  });
});
