// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  agentVisionLimits,
  normalizeVisionLimits,
} from '../agentVisionSnapshot';

/**
 * 视觉限额快照（docs/plans/vision-image-limit-sync/spec.md §6-1）。
 *
 * 锁死两件事：
 *   1. `normalizeVisionLimits(raw)` 的 `raw` 是响应信封的 **`data` 节点**
 *      （整信封传进来 → `null`，防“永远回落 4”的实现错误）；
 *   2. `agentVisionLimits()` 任何失败都降级 `null`，绝不拖垮本回合。
 */

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('normalizeVisionLimits', () => {
  it('reads data.limits.max_images_per_call into the camelCase snapshot', () => {
    expect(normalizeVisionLimits({
      limits: { max_images_per_call: 4 },
    })).toEqual({ maxImagesPerCall: 4 });
    expect(normalizeVisionLimits({
      limits: { max_images_per_call: 6 },
    })).toEqual({ maxImagesPerCall: 6 });
  });

  it('clamps out-of-range values to [1, 6]', () => {
    expect(normalizeVisionLimits({
      limits: { max_images_per_call: 99 },
    })?.maxImagesPerCall).toBe(6);
    expect(normalizeVisionLimits({
      limits: { max_images_per_call: 0 },
    })?.maxImagesPerCall).toBe(1);
    expect(normalizeVisionLimits({
      limits: { max_images_per_call: -3 },
    })?.maxImagesPerCall).toBe(1);
  });

  it('returns null for a non-number, a missing limits block or null data', () => {
    expect(normalizeVisionLimits({
      limits: { max_images_per_call: '4' },
    })).toBeNull();
    expect(normalizeVisionLimits({
      limits: { max_images_per_call: Number.NaN },
    })).toBeNull();
    expect(normalizeVisionLimits({})).toBeNull();
    expect(normalizeVisionLimits(null)).toBeNull();
    expect(normalizeVisionLimits(undefined)).toBeNull();
  });

  it('returns null when given the whole response envelope (contract lock)', () => {
    // P1-2 的入参契约：把整信封传进 normalizeVisionLimits 必须得到 null，
    // 否则实现者误传信封会 `raw?.limits` 恒 undefined → 永远回落 4。
    expect(normalizeVisionLimits({
      success: true,
      data: { limits: { max_images_per_call: 4 } },
    })).toBeNull();
  });
});

describe('agentVisionLimits', () => {
  it('fetches /api/agent-vision/capabilities and returns the data snapshot', async () => {
    fetchMock.mockResolvedValue(jsonResponse({
      success: true,
      data: { limits: { max_images_per_call: 5 } },
    }));
    await expect(agentVisionLimits()).resolves.toEqual({ maxImagesPerCall: 5 });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('/api/agent-vision/capabilities');
    expect(init.cache).toBe('no-store');
    expect(init.signal).toBeDefined();
  });

  it('degrades to null on a non-2xx response', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ detail: 'boom' }, 500));
    await expect(agentVisionLimits()).resolves.toBeNull();
  });

  it('degrades to null when fetch throws a TypeError', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    await expect(agentVisionLimits()).resolves.toBeNull();
  });

  it('degrades to null when the request is aborted by the 1.5s timeout', async () => {
    fetchMock.mockRejectedValue(new DOMException('timed out', 'TimeoutError'));
    await expect(agentVisionLimits()).resolves.toBeNull();
  });
});
