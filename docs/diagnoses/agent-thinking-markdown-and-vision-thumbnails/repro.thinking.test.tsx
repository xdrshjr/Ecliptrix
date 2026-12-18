/**
 * 最小复现件 · Bug 1（DOM 环境）— 思考过程 Markdown 渲染。
 *
 * 修复前：断言「结构缺失 + 标记裸露」通过（复现缺陷）。
 * 修复后（本文件现状）：断言反转为期望行为——两个分支都渲染出
 * `h3` / `ul` / `strong` / `code`，不再出现裸 Markdown 标记。
 *
 * 运行：
 *   npx vitest run --config docs/diagnoses/agent-thinking-markdown-and-vision-thumbnails/repro.config.ts
 */
import React from 'react';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { getTranslations } from '@/lib/i18n';
import * as motion from 'framer-motion';
import MarkdownRenderer from '@/components/chat/MarkdownRenderer';
import {
  compileComponent, reactModules, localeContextModule,
} from '@/components/video/timeline/__tests__/test-utils/compileComponent';
// @ts-expect-error -- Vite raw source loader
import thinkingSource from '@/components/video/components/VideoChatWindow/timeline/AgentThinkingNode.tsx?raw';
// @ts-expect-error -- Vite raw source loader
import iconSource from '@/components/video/components/VideoChatWindow/timeline/TimelineNodeIcon.tsx?raw';
import * as animations from '@/components/video/components/VideoChatWindow/timeline/animations';
import * as timelineUtils from '@/components/video/components/VideoChatWindow/timeline/utils';
import type { AgentThinkingNodeData } from '@/components/video/components/VideoChatWindow/timeline/types';
import VisionObservationCard from '@/components/video/components/VideoChatWindow/VisionObservationCard';

vi.mock('@/contexts/LocaleContext', () => ({
  useLocale: () => ({ t: getTranslations('zh-CN'), locale: 'zh-CN' }),
}));

afterEach(cleanup);

const THINK_MD = [
  '### 标题',
  '',
  '- **第一步**：搜索素材 `search_video`',
  '- *第二步*：放到轨道',
].join('\n');

const thinkingModules = {
  ...reactModules(),
  ...localeContextModule(() => 'zh-CN'),
  'framer-motion': motion,
  './animations': animations,
  './utils': timelineUtils,
  '@/components/chat/MarkdownRenderer': {
    __esModule: true,
    default: MarkdownRenderer,
  },
};

const AgentThinkingNode = compileComponent<{ node: AgentThinkingNodeData }>(
  String(thinkingSource),
  {
    ...thinkingModules,
    './TimelineNodeIcon': compileComponent(String(iconSource), thinkingModules),
  },
);

describe('Bug 1（修复后）— 思考过程按 Markdown 渲染', () => {
  it.each([true, false])('isThinkingPhase=%s：渲染出 h3/ul/strong/code，标记不再裸露', (phase) => {
    const { container } = render(
      <AgentThinkingNode node={{
        kind: 'thinking', id: 'thinking', timestamp: new Date(0),
        content: THINK_MD, isThinkingPhase: phase, isStreaming: false,
      }} />,
    );
    const text = container.textContent ?? '';
    expect(container.querySelector('h3')).not.toBeNull();
    expect(container.querySelector('ul')).not.toBeNull();
    expect(container.querySelector('strong')).not.toBeNull();
    expect(container.querySelector('code')).not.toBeNull();
    expect(text).toContain('标题');
    expect(text).not.toContain('### 标题');
    expect(text).not.toContain('**第一步**');
    expect(text).not.toContain('`search_video`');
  });
});

describe('Bug 2 的卡片侧对照（DOM）', () => {
  it('VisionObservationCard 收到 details.ui.thumbs 时能正常渲染 <img>（证明卡片本身没问题）', () => {
    const thumb = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
    const view = render(
      <VisionObservationCard toolCall={{
        id: 'call-x', name: 'view_image', params: {}, status: 'completed',
        result: {
          success: true, ok: true, verdict: 'concern', summary: '水印',
          issues: [], images: 1, cached: false, observation_id: 'obs_1',
          ui: { thumbs: [thumb], source_labels: ['素材：pic.png'], model: {}, elapsed_ms: 10 },
        },
      }} />,
    );
    expect(screen.getByText(getTranslations('zh-CN').agentVision.visionTitle)).toBeTruthy();
    expect(view.container.querySelector('img')).not.toBeNull();
    expect(view.container.querySelector('img')!.getAttribute('src')).toBe(thumb);
  });

  it('VisionObservationCard 收到空 thumbs 时只剩占位符 ▤（兜底路径不变）', () => {
    const view = render(
      <VisionObservationCard toolCall={{
        id: 'call-y', name: 'view_image', params: {}, status: 'completed',
        result: {
          success: true, ok: true, verdict: 'concern', summary: '水印',
          issues: [], images: 1, cached: false, observation_id: 'obs_1',
          ui: { thumbs: [''], source_labels: ['素材：pic.png'], model: {}, elapsed_ms: 10 },
        },
      }} />,
    );
    expect(view.container.querySelector('img')).toBeNull();
    expect(view.container.textContent).toContain('▤');
  });
});
