// @vitest-environment node
/**
 * 回归：画面审阅缩略图全链路（agent-thinking-markdown-and-vision-thumbnails）。
 *
 * 后端真实回包形状是 `data.details.ui`（agent_vision_router.py:272-275
 * `_details()`；test_agent_vision_router.py:187-189 钉死 `data["details"]["ui"]`）。
 * `visionResult()` 把它归一为 `details.ui`，经 `AgentStateManager` 存储后
 * 缩略图仍在，`VisionObservationCard` 渲染 <img> 且 alt 来自 source_labels[0]。
 */
import React from 'react';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { getTranslations } from '@/lib/i18n';
import type { MaterialItem, TimelineState } from '@/types';
import type { ToolContext } from '../types';
import { AgentStateManager } from '../AgentStateManager';
import { STORED_THUMBNAIL_CHARS } from '../compactToolResult';

const THUMB = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/yQALCAABAAEBAREA/8wABgAQEAX/2gAIAQEAAD8A0s8g/9k=';

const BACKEND_DATA = {
  ok: true, verdict: 'concern', summary: '画面右下角有残留水印',
  observations: [{ region: 'bottom', text: 'watermark' }],
  issues: [{ code: 'watermark', severity: 'warning', note: 'faint logo' }],
  text_lines: ['ACME'], images: 1, cached: false, observation_id: 'obs_1',
  details: {
    ui: {
      thumbs: [THUMB], source_labels: ['素材：pic.png'],
      model: { provider: 'openai', model: 'qwen-vl-plus', source: 'database' },
      elapsed_ms: 1200,
    },
  },
};

vi.mock('@/contexts/LocaleContext', () => ({
  useLocale: () => ({ t: getTranslations('zh-CN'), locale: 'zh-CN' }),
}));

const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

function context(): ToolContext {
  const timelineState: TimelineState = {
    currentTime: 0, totalDuration: 0, zoomLevel: 1, selectedItems: [],
    tracks: [], playbackRate: 1, isPlaying: false, snapToGrid: false,
    gridSize: 0.1, scrollLeft: 0,
  };
  return {
    timelineState, materials: [] as MaterialItem[],
    apiBaseUrl: 'http://127.0.0.1:3000', operations: new Map(),
    updateTimeline: vi.fn(), recordOperation: vi.fn(),
    turnState: {}, callBudget: { used: 0 },
  };
}

function respond(data: unknown): void {
  fetchMock.mockResolvedValue(new Response(JSON.stringify({
    success: true, message: 'ok', data,
  }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
}

describe('vision thumbnail envelope regression', () => {
  it('flattens backend details.ui into details.ui without leaking details to the model', { timeout: 20_000 }, async () => {
    const { createViewImageTool } = await import('../tools/visionTools');
    respond(BACKEND_DATA);
    const result = await createViewImageTool(context()).execute('call-1', {
      images: [{ source: 'cover' }], question: 'watermark?',
    }) as unknown as { content: Array<{ text: string }>; details: Record<string, unknown> };

    expect((result.details.ui as { thumbs: string[] }).thumbs).toEqual([THUMB]);
    expect(result.details).not.toHaveProperty('details');
    expect(result.content[0].text).not.toContain('"details"');
    expect(result.content[0].text).not.toContain('elapsed_ms');
    expect(result.content[0].text).not.toContain('data:image');
  });

  it('keeps thumbnails through AgentStateManager and renders <img> in VisionObservationCard', { timeout: 20_000 }, async () => {
    const { createViewImageTool } = await import('../tools/visionTools');
    const { default: VisionObservationCard } = await import(
      '@/components/video/components/VideoChatWindow/VisionObservationCard'
    );
    respond(BACKEND_DATA);
    const raw = await createViewImageTool(context()).execute('call-2', {
      images: [{ source: 'cover' }], question: 'watermark?',
    }) as unknown as { content: unknown; details: Record<string, unknown> };
    const manager = new AgentStateManager('msg-1');
    manager.addToolCall({ id: 'call-2', name: 'view_image', params: {}, status: 'executing' });
    manager.updateToolStatus('call-2', 'completed', raw.details);
    const stored = manager.getSnapshot().toolCalls[0].result as Record<string, unknown>;
    expect((stored.ui as { thumbs: string[] }).thumbs).toEqual([THUMB]);

    const html = renderToStaticMarkup(React.createElement(VisionObservationCard, {
      toolCall: { id: 'call-2', name: 'view_image', params: {}, status: 'completed', result: stored },
    }));
    expect(html).toMatch(/<img\b/);
    expect(html).toContain(`src="${THUMB}"`);
    expect(html).toContain('alt="素材：pic.png"');
  });

  it('keeps a backend-max thumbnail (<= STORED_THUMBNAIL_CHARS) and drops oversized ones', async () => {
    const { compactToolResult } = await import('../compactToolResult');
    expect(STORED_THUMBNAIL_CHARS).toBe(28_000);
    const large = `data:image/jpeg;base64,${'A'.repeat(26_000)}`;
    const kept = compactToolResult(
      { details: { ui: { thumbs: [large] } } }, 0, { keepThumbnails: true }) as
      { details: { ui: { thumbs: string[] } } };
    expect(kept.details.ui.thumbs).toEqual([large]);
    const oversized = `data:image/jpeg;base64,${'A'.repeat(STORED_THUMBNAIL_CHARS)}`;
    const dropped = compactToolResult(
      { details: { ui: { thumbs: [oversized] } } }, 0, { keepThumbnails: true }) as
      { details: { ui: { thumbs: string[] } } };
    expect(dropped.details.ui.thumbs).toEqual(['']);
  });
});
