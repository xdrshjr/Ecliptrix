// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createVideoEditingAgent } from '../agent';
import type { TimelineState } from '@/types';
import {
  VISION_DEFAULT_MAX_IMAGES,
  VISION_MAX_IMAGES_CEILING,
} from '@/types/agentVision';

/**
 * `visionLimits` 注入链（docs/plans/vision-image-limit-sync/spec.md §6-3）。
 *
 * 锁死：`createVideoEditingAgent({ visionLimits })` → `ToolContext.visionLimits`
 * → 注册表里 `view_image` 的 `images.maxItems` 全程一致；缺省回落后端出厂值 4。
 */

function emptyTimeline(): TimelineState {
  return {
    currentTime: 0, totalDuration: 0, zoomLevel: 1, selectedItems: [],
    tracks: [{ id: 'video-track-1', name: 'video', type: 'video', height: 80,
      isLocked: false, isMuted: false, isVisible: true, volume: 100, order: 0,
      items: [] }],
    playbackRate: 1, isPlaying: false, snapToGrid: false, gridSize: 1,
    scrollLeft: 0,
  };
}

function build(visionLimits?: { maxImagesPerCall: number } | null) {
  return createVideoEditingAgent({
    llmApiUrl: 'http://localhost:9999',
    llmApiKey: 'sk-test',
    llmModel: 'gpt-4o-mini',
    timelineState: emptyTimeline(),
    materials: [],
    conversationHistory: [
      { id: 'u1', role: 'user', content: '看看这几张图', timestamp: new Date() },
    ],
    apiBaseUrl: 'http://localhost:3088',
    visionLimits,
  });
}

function maxItemsOf(
  tool: { parameters?: unknown } | undefined,
): number | undefined {
  const properties = (tool?.parameters as {
    properties?: { images?: { maxItems?: number } };
  } | undefined)?.properties;
  return properties?.images?.maxItems;
}

describe('createVideoEditingAgent visionLimits wiring', () => {
  it('carries visionLimits into the tool context and the view_image schema', () => {
    const { toolContext, registry } = build({ maxImagesPerCall: 2 });
    expect(toolContext.visionLimits?.maxImagesPerCall).toBe(2);
    expect(maxItemsOf(registry.getTool('view_image'))).toBe(2);
  });

  it('falls back to 4 when visionLimits is omitted or null', () => {
    const omitted = build();
    expect(maxItemsOf(omitted.registry.getTool('view_image'))).toBe(4);
    const nulled = build(null);
    expect(maxItemsOf(nulled.registry.getTool('view_image'))).toBe(4);
    expect(nulled.toolContext.visionLimits).toBeUndefined();
  });

  it('keeps the two limit constants single-sourced from @/types/agentVision', () => {
    expect(VISION_MAX_IMAGES_CEILING).toBe(6);
    expect(VISION_DEFAULT_MAX_IMAGES).toBe(4);
  });
});
