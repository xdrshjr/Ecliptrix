/**
 * 实时性三条规则（spec AC-10 / AC-11 / AC-13）。
 *
 * 先红后绿的证据：本文件在规则未接入时 `checked_rules` 只有 16 条、
 * `realtime_material_missing` 不存在，两条阻断项断言必然失败。
 */
import { describe, expect, it } from 'vitest';
import type { MaterialItem, TimelineState } from '@/types';
import { LINT_RULE_CODES, lintTimeline } from '../tools/qualityLint';

const TARGET = { targetWidth: 1920, targetHeight: 1080 };

function webMaterial(id: string, provenance: Record<string, unknown>): MaterialItem {
  return {
    id, name: `素材 ${id}`, type: 'video', format: 'mp4', size: 1024,
    url: `https://cdn.test/${id}.mp4`, createdAt: new Date('2026-11-27T00:00:00Z'),
    metadata: { source: 'web', provenance: provenance as never },
  };
}

function timeline(materialId: string): TimelineState {
  return {
    currentTime: 0, totalDuration: 5, zoomLevel: 1, selectedItems: [],
    playbackRate: 1, isPlaying: false, snapToGrid: false, gridSize: 0.1, scrollLeft: 0,
    tracks: [{
      id: 'video-1', type: 'video', name: 'V1', isLocked: false, isMuted: false,
      isHidden: false, volume: 100,
      items: [{ id: 'clip-1', materialId, name: '素材', type: 'video',
        startTime: 0, duration: 5, trimStart: 0, trimEnd: 5 }],
    } as never],
  };
}

/** 库存替代（没有申报理由）。 */
const SILENT_STOCK = webMaterial('stock-1', {
  source_page_url: 'https://unsplash.com/p/1', final_url: 'https://cdn.test/stock-1.mp4',
  title: 'stock', license_status: 'unknown', retrieved_at: '2026-11-27T00:00:00Z',
  sha256: 'a'.repeat(64), capture_mode: 'stock_search',
});

/** 真实页面抓取。 */
const REAL = webMaterial('real-1', {
  source_page_url: 'https://news.test/a', final_url: 'https://news.test/a.mp4',
  title: '现场', license_status: 'unknown', retrieved_at: '2026-11-27T00:00:00Z',
  sha256: 'b'.repeat(64), capture_mode: 'browser_session',
  captured_at: '2026-11-27T00:00:00Z', source_kind: 'news', realtime_verified: true,
});

function lint(material: MaterialItem, tier: 'realtime' | 'evergreen' | 'unspecified') {
  return lintTimeline({
    timelineState: timeline(material.id), materials: [material],
    ...TARGET, sourcingTier: tier,
  });
}

describe('规则条数 16 → 19（P1-10）', () => {
  it('lists 19 rules and keeps the first 16 in place', () => {
    expect(LINT_RULE_CODES).toHaveLength(19);
    expect(LINT_RULE_CODES.slice(0, 16)).toEqual([
      'missing_material', 'clip_bounds', 'item_overlap', 'subtitle_overflow',
      'subtitle_overlap', 'subtitle_style_drift', 'track_hidden', 'audio_gap',
      'volume_out_of_range', 'upscale_blur', 'static_image_too_long', 'timeline_gap',
      'cover_not_applied', 'duration_mismatch', 'timeline_empty',
      'web_material_license_unknown',
    ]);
    expect(LINT_RULE_CODES.slice(16)).toEqual([
      'realtime_material_missing', 'stock_substitute_unlabeled', 'capture_time_missing',
    ]);
  });

  it('echoes all 19 codes in checked_rules', () => {
    expect(lint(REAL, 'realtime').checked_rules).toEqual([...LINT_RULE_CODES]);
  });
});

describe('realtime_material_missing（AC-10）', () => {
  it('blocks a pure-stock timeline under realtime intent', () => {
    const report = lint(SILENT_STOCK, 'realtime');
    const codes = report.issues.map(issue => issue.code);
    expect(codes).toContain('realtime_material_missing');
    expect(report.issues.find(issue => issue.code === 'realtime_material_missing')?.severity)
      .toBe('blocker');
    expect(report.ok).toBe(false);
  });

  it('clears once one real capture is on the timeline', () => {
    const report = lint(REAL, 'realtime');
    expect(report.issues.map(issue => issue.code)).not.toContain('realtime_material_missing');
  });

  it('stays silent when the intent is not realtime', () => {
    expect(lint(SILENT_STOCK, 'unspecified').issues.map(issue => issue.code))
      .not.toContain('realtime_material_missing');
    expect(lint(SILENT_STOCK, 'evergreen').issues.map(issue => issue.code))
      .not.toContain('realtime_material_missing');
  });
});

describe('stock_substitute_unlabeled（AC-11）', () => {
  it('blocks a stock substitute that carries no fallback reason', () => {
    const report = lint(SILENT_STOCK, 'realtime');
    expect(report.issues.map(issue => issue.code)).toContain('stock_substitute_unlabeled');
    expect(report.ok).toBe(false);
  });

  it('passes once the reason is recorded', () => {
    const labeled = webMaterial('stock-2', {
      source_page_url: 'https://unsplash.com/p/2', final_url: 'https://cdn.test/stock-2.mp4',
      title: 'stock', license_status: 'unknown', retrieved_at: '2026-11-27T00:00:00Z',
      sha256: 'c'.repeat(64), capture_mode: 'stock_search',
      stock_fallback: 'browser_blocked',
    });
    expect(lint(labeled, 'realtime').issues.map(issue => issue.code))
      .not.toContain('stock_substitute_unlabeled');
  });
});

describe('capture_time_missing（warning）', () => {
  it('warns when a browser capture has no captured_at', () => {
    const noTime = webMaterial('real-2', {
      source_page_url: 'https://news.test/b', final_url: 'https://news.test/b.mp4',
      title: '现场', license_status: 'unknown', retrieved_at: '2026-11-27T00:00:00Z',
      sha256: 'd'.repeat(64), capture_mode: 'browser_session',
    });
    const report = lint(noTime, 'unspecified');
    const issue = report.issues.find(item => item.code === 'capture_time_missing');
    expect(issue?.severity).toBe('warning');
  });

  it('does not warn when captured_at is present', () => {
    expect(lint(REAL, 'unspecified').issues.map(issue => issue.code))
      .not.toContain('capture_time_missing');
  });
});
