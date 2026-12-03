/**
 * audit-261202-remediation §7.2 A-FE-1 / A-FE-2 / A-FE-3.
 *
 * The bug being pinned: the backend used to emit "2026-12-03T02:16:54" with no
 * offset, and `Date.parse` reads such a string as LOCAL time. Under GMT-0500 a
 * UTC 02:16 therefore rendered as "5 hours from now" (audit #2).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  formatAbsoluteDateTime,
  formatRelativeTime,
  parseApiTimestamp,
  relativeSortValue,
} from '../apiTime';
import { translations } from '../i18n';

const t = translations['en'];
const tZh = translations['zh-CN'];

describe('parseApiTimestamp', () => {
  it('treats an offset-less value as UTC, never local', () => {
    // A-FE-1
    expect(parseApiTimestamp('2026-12-03T02:16:54')).toBe(
      Date.parse('2026-12-03T02:16:54Z'),
    );
  });

  it('honours an explicit trailing Z', () => {
    expect(parseApiTimestamp('2026-12-03T02:16:54Z')).toBe(
      Date.parse('2026-12-03T02:16:54Z'),
    );
  });

  it('honours an explicit numeric offset', () => {
    expect(parseApiTimestamp('2026-12-03T10:16:54+08:00')).toBe(
      Date.parse('2026-12-03T02:16:54Z'),
    );
  });

  it('returns null for empty or unparseable input', () => {
    expect(parseApiTimestamp('')).toBeNull();
    expect(parseApiTimestamp(null)).toBeNull();
    expect(parseApiTimestamp(undefined)).toBeNull();
    expect(parseApiTimestamp('not-a-date')).toBeNull();
  });

  it('relativeSortValue falls back to 0 so sorting never yields NaN', () => {
    expect(relativeSortValue(null)).toBe(0);
    expect(relativeSortValue('2026-12-03T02:16:54Z')).toBeGreaterThan(0);
  });
});

describe('formatRelativeTime', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('never renders a future time as "N later" (audit #2 acceptance)', () => {
    // A-FE-2: system clock at 21:19 local; the value is 5 hours ahead.
    vi.setSystemTime(new Date('2026-12-02T21:19:00Z'));
    const future = new Date(Date.now() + 5 * 3600_000).toISOString();
    const out = formatRelativeTime(future, 'en', t);
    expect(out).toBe(t.common.relativeTime.justNow);
    expect(out).not.toMatch(/later/i);
    expect(out).not.toMatch(/后/);
  });

  it('renders "3 minutes ago" for a value three minutes in the past', () => {
    vi.setSystemTime(new Date('2026-12-02T21:19:00Z'));
    const past = new Date(Date.now() - 3 * 60_000).toISOString();
    expect(formatRelativeTime(past, 'en', t)).toMatch(/3 minutes ago/);
  });

  it('falls back to the caller placeholder for a missing value', () => {
    expect(formatRelativeTime(null, 'en', t, 'never')).toBe('never');
  });
});

describe('formatAbsoluteDateTime', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('prefixes the current day with "Today" / "今天" (audit #14)', () => {
    // A-FE-3
    vi.setSystemTime(new Date('2026-12-02T21:19:00Z'));
    const sameDay = new Date('2026-12-02T10:00:00Z').toISOString();
    expect(formatAbsoluteDateTime(sameDay, 'en', t)).toMatch(/Today /);
    expect(formatAbsoluteDateTime(sameDay, 'zh-CN', tZh)).toMatch(/今天 /);
  });

  it('includes the year for a different year', () => {
    vi.setSystemTime(new Date('2026-12-02T21:19:00Z'));
    const lastYear = new Date('2025-03-04T10:00:00Z').toISOString();
    expect(formatAbsoluteDateTime(lastYear, 'en', t)).toMatch(/2025/);
  });
});
