// @vitest-environment node
/**
 * 最小复现件 · Bug 2（Node 环境）— 画面审阅缩略图经适配层→存储→卡片全链路保留。
 *
 * 修复前：断言「details.ui 缺失 + 缩略图被抹成占位符 + 卡片只有 ▤」通过（复现缺陷）。
 * 修复后（本文件现状）：断言反转为期望行为——后端真实回包形状
 * （`data.details.ui.thumbs`，agent_vision_router.py:272-275）经
 * `visionResult()` 信封归一后提升到 `details.ui.thumbs` 并以原 data URL 保留，
 * 经 `AgentStateManager` 存储后仍在，`VisionObservationCard` 渲染出 `<img>`
 * 且 `alt` 来自 `source_labels[0]`；模型可见文本不再含 `details` / `elapsed_ms`。
 *
 * 运行：
 *   npx vitest run --config docs/diagnoses/agent-thinking-markdown-and-vision-thumbnails/repro.config.ts
 */
import React from 'react';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { getTranslations } from '@/lib/i18n';
import type { MaterialItem, TimelineState } from '@/types';
import type { ToolContext } from '@/lib/video-editing-agent/types';
import { AgentStateManager } from '@/lib/video-editing-agent/AgentStateManager';

const THUMB = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/yQALCAABAAEBAREA/8wABgAQEAX/2gAIAQEAAD8A0s8g/9k=';

// 后端 `/describe` 的真实回包形状：ui 嵌在 details 下
const BACKEND_DATA = {
  ok: true,
  verdict: 'concern',
  summary: '画面右下角有残留水印',
  observations: [{ region: 'bottom', text: 'watermark' }],
  issues: [{ code: 'watermark', severity: 'warning', note: 'faint logo' }],
  text_lines: ['ACME'],
  images: 1,
  cached: false,
  observation_id: 'obs_1',
  details: {
    ui: {
      thumbs: [THUMB],
      source_labels: ['素材：pic.png'],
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

describe('Bug 2（修复后）— 画面审阅缩略图保留全链路', () => {
  it('visionTools.view_image 把后端 details.ui 归一为 details.ui，模型可见文本无 details 噪声', async () => {
    const { createViewImageTool } = await import('@/lib/video-editing-agent/tools/visionTools');
    respond(BACKEND_DATA);
    const result = await createViewImageTool(context()).execute('call-1', {
      images: [{ source: 'cover' }], question: 'watermark?',
    }) as unknown as { content: Array<{ text: string }>; details: Record<string, unknown> };

    const ui = result.details.ui as { thumbs: string[]; source_labels: string[] };
    expect(ui.thumbs).toEqual([THUMB]);
    expect(ui.source_labels).toEqual(['素材：pic.png']);
    // 模型可见文本：无 details 信封、无 elapsed_ms / model 噪声、无 data:image
    expect(result.content[0].text).not.toContain('"details"');
    expect(result.content[0].text).not.toContain('elapsed_ms');
    expect(result.content[0].text).not.toContain('data:image');
    expect(result.details).not.toHaveProperty('details');
  });

  it('review_frames 走同一通道同样保留缩略图与 skipped 卡片字段', async () => {
    const { createReviewFramesTool } = await import('@/lib/video-editing-agent/tools/visionTools');
    respond({
      ...BACKEND_DATA,
      sheet: { frame_count: 4, start: 1, end: 9 },
      details: {
        ui: {
          thumbs: [THUMB],
          source_labels: ['抽帧：material m_1'],
          model: { provider: 'openai', model: 'qwen-vl-plus', source: 'database' },
          elapsed_ms: 900,
          skipped: [],
        },
      },
    });
    const result = await createReviewFramesTool(context()).execute('call-2', {
      source: { kind: 'material', id: 'm_1' },
    }) as unknown as { content: Array<{ text: string }>; details: Record<string, unknown> };
    const ui = result.details.ui as { thumbs: string[]; skipped: unknown[] };
    expect(ui.thumbs).toEqual([THUMB]);
    expect(ui.skipped).toEqual([]);
    // 卡片专用字段不进模型可见文本
    expect(result.content[0].text).not.toContain('skipped');
    expect(result.content[0].text).not.toContain('elapsed_ms');
  });

  it('经 AgentStateManager 存储后缩略图仍在（不再变成空串）', async () => {
    const { createViewImageTool } = await import('@/lib/video-editing-agent/tools/visionTools');
    respond(BACKEND_DATA);
    const raw = await createViewImageTool(context()).execute('call-3', {
      images: [{ source: 'cover' }], question: 'watermark?',
    }) as unknown as { content: unknown; details: Record<string, unknown> };
    // 生产路径：agent.ts:617 把 `event.result.details` 作为 tool_result.result 发给渲染器。
    const manager = new AgentStateManager('msg-1');
    manager.addToolCall({ id: 'call-3', name: 'view_image', params: {}, status: 'executing' });
    manager.updateToolStatus('call-3', 'completed', raw.details);
    const stored = manager.getSnapshot().toolCalls[0].result as Record<string, unknown>;
    const storedUi = stored.ui as { thumbs: string[] };
    expect(storedUi.thumbs).toEqual([THUMB]);
  });

  it('VisionObservationCard 渲染 <img> 且 alt 来自 source_labels[0]', async () => {
    const { createViewImageTool } = await import('@/lib/video-editing-agent/tools/visionTools');
    const { default: VisionObservationCard } = await import(
      '@/components/video/components/VideoChatWindow/VisionObservationCard'
    );
    respond(BACKEND_DATA);
    const raw = await createViewImageTool(context()).execute('call-4', {
      images: [{ source: 'cover' }], question: 'watermark?',
    }) as unknown as { details: Record<string, unknown> };
    const manager = new AgentStateManager('msg-1');
    manager.addToolCall({ id: 'call-4', name: 'view_image', params: {}, status: 'executing' });
    manager.updateToolStatus('call-4', 'completed', raw.details);
    const stored = manager.getSnapshot().toolCalls[0].result;

    const html = renderToStaticMarkup(React.createElement(VisionObservationCard, {
      toolCall: { id: 'call-4', name: 'view_image', params: {}, status: 'completed', result: stored },
    }));
    expect(html).toContain(getTranslations('zh-CN').agentVision.visionTitle);
    expect(html).toMatch(/<img\b/);
    expect(html).toContain(`src="${THUMB}"`);
    expect(html).toContain('alt="素材：pic.png"');
    expect(html).not.toContain('▤');
  });
});
