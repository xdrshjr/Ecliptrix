// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '@/app/api/translate-search-query/route';

type FetchArgs = [RequestInfo | URL, RequestInit | undefined];

function makeRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/translate-search-query', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('/api/translate-search-query (F5b resolve/fast)', () => {
  it('routes through resolve/fast (OpenAI protocol) instead of dead env keys', async () => {
    const calls: FetchArgs[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      calls.push([url, init]);
      if (String(url).includes('/api/model-settings/resolve/fast')) {
        return Response.json({ success: true, api_url: 'https://gateway.example/v1',
          api_key: 'ar-test', model_name: 'deepseek-flash', api_type: 'openai' });
      }
      return Response.json({ choices: [{ message: { content: 'warm piano' } }] });
    }));
    const response = await POST(makeRequest({ query: '优雅温暖的钢琴', taskId: 't1' }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ translatedQuery: 'warm piano' });
    const llm = calls.find(([url]) => String(url).includes('gateway.example'));
    expect(llm).toBeDefined();
    expect(String(llm![0])).toBe('https://gateway.example/v1/chat/completions');
    expect(llm![1]?.headers).toMatchObject({ Authorization: 'Bearer ar-test' });
  });

  it('uses /v1/messages with anthropic headers when api_type is anthropic', async () => {
    const calls: FetchArgs[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      calls.push([url, init]);
      if (String(url).includes('/api/model-settings/resolve/fast')) {
        return Response.json({ success: true, api_url: 'https://gateway.example/api/anthropic',
          api_key: 'ar-anth', model_name: 'claude-x', api_type: 'anthropic' });
      }
      return Response.json({ content: [{ type: 'text', text: 'warm piano' }] });
    }));
    const response = await POST(makeRequest({ query: '优雅温暖的钢琴', taskId: 't2' }));
    expect(response.status).toBe(200);
    expect((await response.json()).translatedQuery).toBe('warm piano');
    const llm = calls.find(([url]) => String(url).includes('gateway.example'));
    expect(String(llm![0])).toBe('https://gateway.example/api/anthropic/v1/messages');
    expect(llm![1]?.headers).toMatchObject({ 'x-api-key': 'ar-anth' });
  });

  it('falls back to env config when resolve/fast fails, and does not crash', async () => {
    const originalKey = process.env.FAST_LLM_API_KEY;
    const originalUrl = process.env.FAST_LLM_API_URL;
    process.env.FAST_LLM_API_KEY = 'env-key';
    process.env.FAST_LLM_API_URL = 'https://env.example/v1';
    const calls: FetchArgs[] = [];
    try {
      vi.stubGlobal('fetch', vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
        calls.push([url, init]);
        if (String(url).includes('/api/model-settings/resolve/fast')) {
          throw new TypeError('backend down');
        }
        return Response.json({ choices: [{ message: { content: 'warm piano' } }] });
      }));
      const response = await POST(makeRequest({ query: '优雅温暖的钢琴', taskId: 't3' }));
      expect(response.status).toBe(200);
      const llm = calls.find(([url]) => String(url).includes('env.example'));
      expect(llm).toBeDefined();
    } finally {
      process.env.FAST_LLM_API_KEY = originalKey;
      process.env.FAST_LLM_API_URL = originalUrl;
    }
  });
});
