/**
 * S3 兜底闸门矩阵（spec AC-2 / AC-3 / AC-4 / AC-18）。
 *
 * 矩阵覆盖「意图 × 浏览器可用 × 是否带理由」三轴，并分别验证四个工具都接上了
 * 同一份实现——只测 `stockFallback` 本身无法证明工具真的调用了它。
 */
import { describe, expect, it, vi } from 'vitest';
import type { AgentTool } from '@mariozechner/pi-agent-core';
import type { ToolContext, WebCapabilitySnapshot } from '../types';
import type { SourcingIntent } from '../sourcingIntent';
import {
  REALTIME_SOURCE_NEXT_STEP, STOCK_FALLBACK_REASONS, decideStockFallback,
  markBrowserAttempted,
} from '../tools/stockFallback';
import { createSearchImageTool } from '../tools/searchImage';
import { createSearchVideoTool } from '../tools/searchVideo';
import { createWebTools } from '../tools/webTools';

const toolFetch = vi.hoisted(() => vi.fn());
vi.mock('../tools/apiHelper', () => ({ toolFetch }));

const REALTIME: SourcingIntent = {
  tier: 'realtime', need: 'news', reasons: ['今天', '新闻'],
  browserRequired: true, stockAllowed: false, decidedAt: '2026-11-27T00:59:00.000Z',
};

function intent(tier: SourcingIntent['tier']): SourcingIntent {
  return tier === 'realtime' ? REALTIME : {
    ...REALTIME, tier, browserRequired: false, stockAllowed: true, reasons: [],
  };
}

/** 浏览器可用：工作台开着。 */
const BROWSER_ON = {
  search: { available: true }, downloads: { available: true },
  browser: { available: true, enabled: true },
  workspace_browser: { available: true, enabled: true },
} as WebCapabilitySnapshot;

/** 浏览器整段不可用：两条通道都关。 */
const BROWSER_OFF = {
  search: { available: true }, downloads: { available: true },
  browser: { available: false, enabled: false },
  workspace_browser: { available: false, enabled: false },
} as WebCapabilitySnapshot;

function context(extra: Partial<ToolContext> = {}): ToolContext {
  return {
    timelineState: {} as never, materials: [], apiBaseUrl: 'http://127.0.0.1:3000',
    operations: new Map(), updateTimeline: () => ({ applied: true as const }),
    recordOperation: () => undefined, turnState: {}, callBudget: { used: 0 },
    webCapabilities: BROWSER_ON, ...extra,
  };
}

describe('decideStockFallback 矩阵（AC-2 / AC-3 / AC-4）', () => {
  it('lets an unspecified intent through without a reason', () => {
    const decision = decideStockFallback(context({ sourcingIntent: intent('unspecified') }));
    expect(decision.allowed).toBe(true);
    expect(decision.captureMode).toBe('stock_search');
    expect(decision.stockFallback).toBeUndefined();
  });

  it('lets an evergreen intent through without a reason', () => {
    expect(decideStockFallback(context({ sourcingIntent: intent('evergreen') })).allowed).toBe(true);
  });

  it('rejects a realtime call with no fallback_reason', () => {
    const decision = decideStockFallback(context({ sourcingIntent: REALTIME }));
    expect(decision.allowed).toBe(false);
    expect(decision.rejection?.error_code).toBe('realtime_source_required');
    expect(decision.rejection?.next_step).toBe(REALTIME_SOURCE_NEXT_STEP);
    expect(decision.rejection?.sourcing).toMatchObject({ tier: 'realtime', need: 'news' });
  });

  it('still rejects a reason-less realtime call when the browser is available', () => {
    // 浏览器可用即「除非申报，否则必须先用」——这是主诉那条路径。
    const decision = decideStockFallback(context({ sourcingIntent: REALTIME,
      browserAttempted: true }));
    expect(decision.rejection?.error_code).toBe('realtime_source_required');
  });

  it('rejects a claimed reason when the browser was never opened (AC-3)', () => {
    const decision = decideStockFallback(context({ sourcingIntent: REALTIME,
      browserAttempted: false }), 'browser_blocked');
    expect(decision.allowed).toBe(false);
    expect(decision.rejection?.error_code).toBe('stock_fallback_unearned');
  });

  it('allows a claimed reason after browser_open succeeded', () => {
    const decision = decideStockFallback(context({ sourcingIntent: REALTIME,
      browserAttempted: true }), 'not_found_after_browser');
    expect(decision.allowed).toBe(true);
    expect(decision.stockFallback).toBe('not_found_after_browser');
    expect(decision.userApproved).toBe(false);
  });

  it('allows browser_unavailable when the browser segment is closed (AC-4)', () => {
    const decision = decideStockFallback(context({ sourcingIntent: REALTIME,
      webCapabilities: BROWSER_OFF }));
    expect(decision.allowed).toBe(true);
    expect(decision.stockFallback).toBe('browser_unavailable');
  });

  it('lets user_approved_stock through without a browser attempt', () => {
    const decision = decideStockFallback(context({ sourcingIntent: REALTIME }), 'user_approved_stock');
    expect(decision.allowed).toBe(true);
    expect(decision.userApproved).toBe(true);
  });

  it('treats an unknown reason string as no reason at all', () => {
    const decision = decideStockFallback(context({ sourcingIntent: REALTIME }), 'because');
    expect(decision.rejection?.error_code).toBe('realtime_source_required');
  });

  it('keeps exactly the four documented reasons (AC-18 next_step contract)', () => {
    expect([...STOCK_FALLBACK_REASONS]).toEqual(['browser_unavailable', 'browser_blocked',
      'not_found_after_browser', 'user_approved_stock']);
  });
});

describe('browserAttempted 语义（spec §3.4 两个边界）', () => {
  it('flips once and never reverts', () => {
    const context0 = context();
    expect(context0.browserAttempted).toBeUndefined();
    markBrowserAttempted(context0);
    expect(context0.browserAttempted).toBe(true);
    markBrowserAttempted(context0);
    expect(context0.browserAttempted).toBe(true);
  });

  it('is NOT set by extract_web_images (the closed-set bypass)', async () => {
    // extract_web_images 用 session_id 捞候选不算「试过浏览器」。
    toolFetch.mockReset();
    toolFetch.mockImplementation(async () => Response.json({ success: true, data: { images: [] } }));
    const context0 = context({ sourcingIntent: REALTIME, researchRun: {
      lostReason: null, markLost: vi.fn(), headers: async () => ({}),
      cancelCall: vi.fn(), controller: new AbortController() } as never });
    const tool = createWebTools(context0).find(item => item.name === 'extract_web_images')!;
    await tool.execute('c1', { session_id: '123e4567-e89b-42d3-a456-426614174000' } as never);
    expect(context0.browserAttempted).toBeUndefined();
  });
});

/** 四个图库/直链工具：实时意图 + 无理由必须一律拒绝，且 **0 次网络请求**。 */
const FOUR: ReadonlyArray<{ name: string; make: (context: ToolContext) => AgentTool }> = [
  { name: 'search_image', make: createSearchImageTool as never },
  { name: 'search_video', make: createSearchVideoTool as never },
  { name: 'fetch_web_image', make: (context) => createWebTools(context)
    .find(tool => tool.name === 'fetch_web_image')! },
  { name: 'download_web_media', make: (context) => createWebTools(context)
    .find(tool => tool.name === 'download_web_media')! },
];

describe('四工具同闸门（AC-2）', () => {
  for (const tool of FOUR) {
    it(`${tool.name} answers realtime_source_required with no network call`, async () => {
      toolFetch.mockReset();
      const context0 = context({ sourcingIntent: REALTIME, researchRun: {
        lostReason: null, markLost: vi.fn(), headers: async () => ({}),
        cancelCall: vi.fn(), controller: new AbortController() } as never });
      const result = await tool.make(context0).execute('c1',
        { query: 'today news', url: 'https://a.com/x.mp4' } as never);
      expect((result.details as { error_code?: string }).error_code)
        .toBe('realtime_source_required');
      expect(toolFetch).not.toHaveBeenCalled();
    });
  }

  for (const tool of FOUR) {
    it(`${tool.name} still runs for an unspecified intent`, async () => {
      toolFetch.mockReset();
      toolFetch.mockImplementation(async () => Response.json({ success: false,
        error_code: 'research_disabled' }));
      const context0 = context({ sourcingIntent: intent('unspecified'), researchRun: {
        lostReason: null, markLost: vi.fn(), headers: async () => ({}),
        cancelCall: vi.fn(), controller: new AbortController() } as never });
      await tool.make(context0).execute('c1',
        { query: 'cats', url: 'https://a.com/x.mp4' } as never);
      // 放行即意味着走到了请求层（被 mock 的 research_disabled 拦下是另一回事）。
      expect(toolFetch).toHaveBeenCalled();
    });
  }
});
