import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getTranslations, type SupportedLocale } from '@/lib/i18n';
import type { ScriptSegment } from '@/types';
import type { SegmentStatus } from '../../../lib/segments/segmentLinks';
import {
  compileComponent, compileComponentModule, localeContextModule, reactModules,
} from '@/components/video/timeline/__tests__/test-utils/compileComponent';
// @ts-expect-error Vitest raw source loader for JSX-preserving projects.
import iconsSource from '../icons.tsx?raw';
// @ts-expect-error Vitest raw source loader for JSX-preserving projects.
import chipsSource from '../SegmentStatusChips.tsx?raw';
// @ts-expect-error Vitest raw source loader for JSX-preserving projects.
import menuSource from '../SegmentMoreMenu.tsx?raw';
// @ts-expect-error Vitest raw source loader for JSX-preserving projects.
import cardSource from '../SegmentCard.tsx?raw';
import type { SegmentCardProps } from '../SegmentCard';
import type { SegmentMenuItem } from '../SegmentMoreMenu';

/**
 * 审计 #21 残半：片段卡片的时长标注必须按「来源」分流。
 *
 * - 来源 = 时间轴实测区间 → 裸值 `15.0s`，与底栏「实际时长」同口径；
 * - 来源 = 脚本字段 / 配音长度 → `预估 15.0s`（en `Est. 15.0s`），
 *   不得让一个估计值冒充实测值。
 *
 * 本文件对应用户可见验收 AC-A1 / AC-A1b / AC-A3。
 */

const copyOf = (locale: SupportedLocale) => getTranslations(locale).workbench.segmentCard;

function buildCard(locale: () => SupportedLocale) {
  const base = { ...reactModules(), ...localeContextModule(locale) };
  const icons = compileComponentModule(iconsSource, base);
  const withIcons = { ...base, './icons': icons };
  const chips = compileComponentModule(chipsSource, withIcons);
  const menu = compileComponentModule(menuSource, withIcons);
  return compileComponent<SegmentCardProps>(cardSource, {
    ...withIcons,
    './SegmentStatusChips': chips,
    './SegmentMoreMenu': menu,
    '../MaterialsPanel/MaterialThumbnail': { default: () => React.createElement('span', null, 'thumb') },
  });
}

afterEach(() => cleanup());

const SEGMENT = {
  id: 'seg-1',
  title: '丝滑亮相',
  narrationText: '看这身如丝般顺滑的毛发',
  sentences: [{ id: 'seg-1-s1', text: '看这身如丝般顺滑的毛发' }],
} as unknown as ScriptSegment;

const STATUS: SegmentStatus = {
  visual: 'configured', voice: 'ready', voiceOnTimeline: 'current', subtitle: 'none',
  candidate: null,
};

const MENU_ITEM: SegmentMenuItem = {
  key: 'delete',
  label: '删除段落',
  onSelect: () => {},
  danger: true,
  separatorBefore: true,
};

function renderCard(
  locale: () => SupportedLocale,
  overrides: Partial<SegmentCardProps> = {},
) {
  const Card = buildCard(locale);
  const props: SegmentCardProps = {
    segment: SEGMENT,
    index: { segmentId: 'seg-1', ordinal: 1, title: '丝滑亮相', badge: '01', label: '01 丝滑亮相' },
    status: STATUS,
    durationSeconds: 15,
    state: {
      isSelected: false,
      isExpanded: false,
      isPlaying: false,
      isAuditioning: false,
      isPlaceholder: false,
      isHeaderTabStop: true,
      canAudition: true,
      replaceVisualBlockReason: null,
      isVoiceBusy: false,
    },
    actions: {
      onSelect: vi.fn(),
      onToggleExpanded: vi.fn(),
      onExpand: vi.fn(),
      onCollapse: vi.fn(),
      onNavigate: vi.fn(),
      onAudition: vi.fn(),
      onReplaceVisual: vi.fn(),
      onUpdateVoice: vi.fn(),
      registerHeader: vi.fn(),
      registerCard: vi.fn(),
    },
    menuItems: [MENU_ITEM],
    renderExpanded: () => React.createElement('textarea', { 'aria-label': 'narration' }),
    ...overrides,
  };
  render(React.createElement(Card, props));
}

/** The duration chip's text, found through the class the card already uses. */
function durationText(): string {
  const chip = document.querySelector('.segment-card__duration');
  if (!chip) throw new Error('no .segment-card__duration in the rendered card');
  return (chip.textContent ?? '').trim();
}

describe('SegmentCard — 时长按来源分流（审计 #21）', () => {
  it('AC-A1：估计来源的卡片带预估语义（zh）', () => {
    renderCard(() => 'zh-CN', { durationSeconds: 15, durationSource: 'estimate' });
    expect(durationText()).toMatch(/预估\s*15\.0s/);
    expect(durationText()).toBe(copyOf('zh-CN').estimatedDuration.replace('{value}', '15.0'));
  });

  it('AC-A1：估计来源的卡片带预估语义（en）', () => {
    renderCard(() => 'en', { durationSeconds: 15, durationSource: 'estimate' });
    expect(durationText()).toMatch(/Est\.\s*15\.0s/);
    expect(durationText()).toBe(copyOf('en').estimatedDuration.replace('{value}', '15.0'));
  });

  it('AC-A1b：实测来源必须是裸值，不得出现「预估」', () => {
    renderCard(() => 'zh-CN', { durationSeconds: 15, durationSource: 'timeline' });
    expect(durationText()).toBe('15.0s');
    expect(durationText()).not.toContain('预估');
  });

  it('AC-A1b：实测来源在 en 下也不得出现 Est.', () => {
    renderCard(() => 'en', { durationSeconds: 15, durationSource: 'timeline' });
    expect(durationText()).toBe('15.0s');
    expect(durationText()).not.toContain('Est.');
  });

  it('未传 durationSource 时按裸值渲染（向后兼容旧调用点）', () => {
    renderCard(() => 'zh-CN', { durationSeconds: 8.5 });
    expect(durationText()).toBe('8.5s');
  });

  it('AC-A3：两侧措辞可区分，片段侧不得自称「实际」', () => {
    const zhEstimate = copyOf('zh-CN').estimatedDuration.replace('{value}', '15.0');
    const zhActual = getTranslations('zh-CN').timeline.trackBar.actualDuration;
    expect(zhEstimate).toMatch(/预估/);
    expect(zhActual).toMatch(/实际/);
    expect(zhEstimate).not.toContain('实际');

    const enEstimate = copyOf('en').estimatedDuration.replace('{value}', '15.0');
    const enActual = getTranslations('en').timeline.trackBar.actualDuration;
    expect(enEstimate).toMatch(/Est\./);
    expect(enActual).toMatch(/Actual/);
    expect(enEstimate).not.toContain('Actual');
  });

  it('durationSeconds 为 null 时不渲染时长块', () => {
    renderCard(() => 'zh-CN', { durationSeconds: null });
    expect(document.querySelector('.segment-card__duration')).toBeNull();
  });
});
