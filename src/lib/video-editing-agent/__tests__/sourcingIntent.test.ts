/**
 * S1 意图闸门单测（spec AC-1）。
 *
 * 判定是纯函数，所以这里逐条断言 `tier` 与 `reasons`——`reasons` 是审计依据，
 * 只断言 tier 会让「为什么判成 realtime」在回归时无从追溯。
 */
import { describe, expect, it } from 'vitest';
import {
  detectSourcingIntent, formatSourcingNow, sourcingRuleLine,
} from '../sourcingIntent';

/** 固定时刻，时区偏移由运行环境决定（`formatSourcingNow` 的断言因此按形状比对）。 */
const NOW = new Date('2026-11-27T09:59:00+09:00');

describe('detectSourcingIntent — realtime（AC-1 正例）', () => {
  it('treats 「今天的新闻」 as realtime news', () => {
    const intent = detectSourcingIntent('帮我做一条今天的新闻播报', NOW);
    expect(intent.tier).toBe('realtime');
    expect(intent.need).toBe('news');
    expect(intent.browserRequired).toBe(true);
    expect(intent.stockAllowed).toBe(false);
    expect(intent.reasons).toContain('今日'.length ? '今天' : '今天');
    expect(intent.decidedAt).toBe(NOW.toISOString());
  });

  it('treats 「最新热点」 as realtime', () => {
    const intent = detectSourcingIntent('找点最新热点的画面', NOW);
    expect(intent.tier).toBe('realtime');
    expect(intent.reasons).toEqual(expect.arrayContaining(['最新', '热点']));
  });

  it('treats 「真实照片，不要库存图」 as realtime real_photo', () => {
    const intent = detectSourcingIntent('我要真实照片，不要库存图', NOW);
    expect(intent.tier).toBe('realtime');
    // 「真实照片」把 need 定成 real_photo（词元决定 need，不因「不要库存图」改写）。
    expect(intent.need).toBe('real_photo');
    expect(intent.browserRequired).toBe(true);
  });

  it('accepts English realtime tokens', () => {
    const intent = detectSourcingIntent('give me the latest breaking news footage', NOW);
    expect(intent.tier).toBe('realtime');
    expect(intent.need).toBe('news');
  });

  it('treats a time anchor plus an event noun as realtime even without a bare token', () => {
    const intent = detectSourcingIntent('this week launch event 的实拍', NOW);
    expect(intent.tier).toBe('realtime');
    expect(intent.reasons).toContain('time_anchor+event');
  });
});

describe('detectSourcingIntent — evergreen（AC-1 反例）', () => {
  it('treats 「随便配个图」 as evergreen', () => {
    const intent = detectSourcingIntent('随便配个图就行', NOW);
    expect(intent.tier).toBe('evergreen');
    expect(intent.reasons).toContain('negated');
    expect(intent.stockAllowed).toBe(true);
    expect(intent.browserRequired).toBe(false);
  });

  it('lets the negation win over a bare realtime token', () => {
    const intent = detectSourcingIntent('不用实时，库存图就行，找点新闻画面', NOW);
    expect(intent.tier).toBe('evergreen');
    expect(intent.reasons).toContain('negated');
  });

  it('treats 「素材而已」 as evergreen', () => {
    expect(detectSourcingIntent('素材而已，随便找', NOW).tier).toBe('evergreen');
  });
});

describe('detectSourcingIntent — unspecified', () => {
  it('stays unspecified for a neutral request', () => {
    const intent = detectSourcingIntent('帮我剪一条 30 秒的产品介绍', NOW);
    expect(intent.tier).toBe('unspecified');
    expect(intent.reasons).toEqual([]);
    expect(intent.stockAllowed).toBe(true);
  });

  it('does not treat an empty message as realtime', () => {
    expect(detectSourcingIntent('', NOW).tier).toBe('unspecified');
  });
});

describe('formatSourcingNow（P2-7 本地时区，不硬编码 +08:00）', () => {
  it('renders YYYY-MM-DD HH:mm ±HH:MM', () => {
    expect(formatSourcingNow(NOW)).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2} [+-]\d{2}:\d{2}$/);
  });

  it('follows the runtime offset rather than a fixed +08:00', () => {
    const offsetMinutes = -NOW.getTimezoneOffset();
    const sign = offsetMinutes < 0 ? '-' : '+';
    const expected = `${sign}${String(Math.abs(Math.trunc(offsetMinutes / 60))).padStart(2, '0')}`;
    expect(formatSourcingNow(NOW)).toContain(expected);
  });
});

describe('sourcingRuleLine（并入既有 rules 段，不新增第 13 段）', () => {
  it('names the browser-first order when realtime', () => {
    const line = sourcingRuleLine(detectSourcingIntent('今天的新闻', NOW), NOW);
    expect(line).toContain('素材顺序');
    expect(line).toContain('浏览器');
    expect(line).toContain('fallback_reason');
    // 压缩后措辞是「未取到就在终态说明」，语义仍是「不得静默替代」。
    expect(line).toContain('未取到');
    expect(line).toContain('不得静默替代');
  });

  it('lets the model go straight to the library when evergreen', () => {
    const line = sourcingRuleLine(detectSourcingIntent('随便配个图', NOW), NOW);
    expect(line).toContain('search_video');
    expect(line).not.toContain('实时素材未取到');
  });

  it('probes with web_search when unspecified', () => {
    expect(sourcingRuleLine(detectSourcingIntent('剪个视频', NOW), NOW)).toContain('web_search');
  });
});
