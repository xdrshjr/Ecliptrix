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
import { formatRelativeTime as viaForwardingShell } from '../relativeTime';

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

  it('accepts a Date as well as an ISO string', () => {
    // `MaterialItem.createdAt` is typed `Date` but persisted rows come back as
    // ISO strings, so both reach this parser. Taking the union keeps one
    // entry point instead of pushing callers back to a bare `new Date()`.
    const iso = '2026-12-03T02:16:54Z';
    expect(parseApiTimestamp(new Date(iso))).toBe(Date.parse(iso));
    expect(parseApiTimestamp(new Date('not-a-date'))).toBeNull();
  });

  it('warns in development when the producer forgot the offset (RH-2)', () => {
    // The warning is what surfaces "producer still emits local wall clock";
    // absorbing the symptom silently is what let the defect survive round one.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      parseApiTimestamp('2026-12-03T02:16:54');
      expect(warn).toHaveBeenCalledWith(
        '[apiTime] offset-less timestamp assumed UTC:',
        '2026-12-03T02:16:54',
      );
      warn.mockClear();
      // A value that already carries an offset must NOT warn.
      parseApiTimestamp('2026-12-03T02:16:54Z');
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  // audit-261202-time-dialect-closure §4.1 / T-FE-14: epoch MILLISECONDS are a
  // first-class input. `SaveStatusIndicator.lastSavedAt` and `SegmentCard`'s
  // `appliedVoiceAt` are already millisecond numbers, and without this branch
  // each call site keeps a bare `new Date(n)` of its own.
  it('accepts epoch milliseconds unchanged (T-FE-14)', () => {
    expect(parseApiTimestamp(1712345678000)).toBe(1712345678000);
    expect(relativeSortValue(1712345678000)).toBe(1712345678000);
  });

  it('rejects a non-finite number rather than propagating NaN (T-FE-14)', () => {
    expect(parseApiTimestamp(NaN)).toBeNull();
    expect(parseApiTimestamp(Infinity)).toBeNull();
    expect(relativeSortValue(NaN)).toBe(0);
  });

});

describe('formatRelativeTime', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('never renders a future time as "N later" (audit #2 acceptance / T-FE-15)', () => {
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

describe('editor and list point at the same instant (T-FE-3)', () => {
  it('resolves one updated_at to one epoch along both display paths', () => {
    // audit #14's second half: the editor top bar and the project card must
    // refer to the SAME moment. They differ in FORMAT (the editor is absolute,
    // the card is relative), so comparing rendered strings is unreachable -
    // the contract is that both resolve to the same epoch.
    const updatedAt = '2026-12-03T02:16:54';

    // Editor path: absolute format (formatAbsoluteDateTime is built on this).
    const fromEditor = parseApiTimestamp(updatedAt);
    // List path: ProjectCard -> @/lib/relativeTime (a forwarding shell) ->
    // formatRelativeTime, which parses with the same rule.
    const sortValueFromList = relativeSortValue(updatedAt);

    expect(fromEditor).not.toBeNull();
    expect(sortValueFromList).toBe(fromEditor);
    // The forwarding shell really is the same function, not a second dialect.
    expect(viaForwardingShell).toBe(formatRelativeTime);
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

  // audit-261202-time-dialect-closure T-FE-14: the number branch must reach the
  // formatter too (D-6 feeds it `lastSavedAt`, a millisecond number).
  it('formats epoch milliseconds without throwing (T-FE-14)', () => {
    vi.setSystemTime(new Date('2026-12-02T21:19:00Z'));
    const epochMs = Date.parse('2026-12-02T10:00:00Z');
    expect(() => formatAbsoluteDateTime(epochMs, 'en', t)).not.toThrow();
    expect(formatAbsoluteDateTime(epochMs, 'en', t)).toMatch(/Today /);
  });

  it('carries the date for a different day, not just a clock time (audit #14)', () => {
    vi.setSystemTime(new Date('2026-12-02T21:19:00Z'));
    const twoDaysAgo = new Date('2026-11-30T10:00:00Z').toISOString();
    const out = formatAbsoluteDateTime(twoDaysAgo, 'en', t);
    expect(out).not.toMatch(/Today /);
    expect(out).toMatch(/\d{1,2}/);
  });

});
