// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ToolContext } from '../../types';
import { createGenerateAiImageTool } from '../generateAiImage';
import { parseGenerationFailure } from '../apiHelper';

const context = () => ({
  apiBaseUrl: 'http://127.0.0.1:3000', recordOperation: vi.fn(),
  materials: [], operations: new Map(), turnState: {}, callBudget: { used: 0 },
}) as unknown as ToolContext;

const okBody = { success: true, images: [
  { image_url: '/api/storage/files/images/a.png', local_url: '/api/storage/files/images/a.png', width: 2048, height: 2048 },
] };

function stubFetch() {
  const fetchStub = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => Response.json(okBody));
  vi.stubGlobal('fetch', fetchStub);
  return fetchStub;
}

afterEach(() => { vi.unstubAllGlobals(); });

describe('generate_ai_image size selection', () => {
  it('omits `size` when the caller gave no dimensions (server picks its default)', async () => {
    const fetchStub = stubFetch();
    await createGenerateAiImageTool(context()).execute('img', { prompt: 'puppy' });
    const body = JSON.parse(String(fetchStub.mock.calls[0][1]?.body));
    expect(body).toEqual({ prompt: 'puppy', count: 1 });
    expect('size' in body).toBe(false);
  });

  it('sends the mapped size only when explicit width/height are supplied', async () => {
    const fetchStub = stubFetch();
    await createGenerateAiImageTool(context()).execute('img', { prompt: 'puppy', width: 1280, height: 720 });
    expect(JSON.parse(String(fetchStub.mock.calls[0][1]?.body))).toMatchObject({ size: '1280x720' });
  });
});

describe('parseGenerationFailure gateway details', () => {
  it('keeps gateway_code and gateway_message (sanitized, <=300 chars) in error_details', () => {
    const failure = parseGenerationFailure(422, {
      success: false, error_code: 'router_invalid_request',
      error_details: {
        gateway_code: 'invalid_request',
        gateway_message: '<b>unsupported media type</b> in size 1024x1024' + 'x'.repeat(400),
        failure_class: 'validation',
      },
    });
    expect(failure.error_details.gateway_code).toBe('invalid_request');
    const msg = String(failure.error_details.gateway_message);
    expect(msg).toContain('unsupported media type in size 1024x1024');
    expect(msg).not.toContain('<b>');
    expect(msg.length).toBeLessThanOrEqual(300);
  });
});
