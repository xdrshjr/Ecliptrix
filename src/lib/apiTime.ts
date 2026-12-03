/**
 * The ONE place API timestamps are parsed and formatted.
 *
 * Why this exists (audit #2 / #14): the backend used to emit timestamps with
 * no offset ("2026-12-03T02:16:54"). ECMAScript parses a date-time string
 * WITHOUT an offset as LOCAL time, so under GMT-0500 a UTC 02:16 read back as
 * local 02:16 — "上次打开：5小时后", a time in the future. The backend now
 * appends `Z`, and this module keeps a belt-and-braces rule: an offset-less
 * value is treated as UTC, never as local.
 *
 * Everything that displays or compares a project timestamp must come through
 * here. `@/lib/relativeTime` remains as a deprecated forwarding shell.
 */

import type { Translations, SupportedLocale } from './i18n';

const intlMap: Record<SupportedLocale, string> = { en: 'en', 'zh-CN': 'zh-CN' };

/** Matches a trailing `Z` or `±HH:MM` / `±HHMM` offset. */
const HAS_OFFSET = /(?:Z|[+-]\d{2}:?\d{2})$/;

/**
 * Everything this module accepts: an ISO string, **epoch milliseconds**, a
 * `Date`, or nothing.
 *
 * `number` is epoch MILLISECONDS, never seconds. `SaveStatusIndicator`'s
 * `lastSavedAt` and `SegmentCard`'s `appliedVoiceAt` are already millisecond
 * stamps, and without this branch each of those call sites would keep a bare
 * `new Date(n)` of its own — neither a parse defect nor a dialect defect, yet
 * enough to keep the ratchets arguing about allowlists forever.
 */
export type ApiTimestampInput = string | number | Date | null | undefined;

/**
 * Parse an API timestamp to epoch milliseconds.
 *
 * A value without an offset is UTC, never local. Returns `null` for an empty
 * or unparseable value so callers can fall back to their own placeholder.
 *
 * `Date` is accepted as well: `MaterialItem.createdAt` is declared as `Date`
 * but persisted materials come back from disk as ISO strings, so call sites
 * genuinely see both. Taking the union here keeps a single parser instead of
 * pushing each caller back to a bare `new Date()`.
 */
export function parseApiTimestamp(iso: ApiTimestampInput): number | null {
  if (iso === null || iso === undefined || iso === '') return null;
  if (typeof iso === 'number') return Number.isFinite(iso) ? iso : null;
  if (iso instanceof Date) {
    const time = iso.getTime();
    return Number.isNaN(time) ? null : time;
  }
  const trimmed = iso.trim();
  if (!trimmed) return null;
  const hasOffset = HAS_OFFSET.test(trimmed);
  if (!hasOffset && process.env.NODE_ENV !== 'production') {
    // RH-2: an offset-less value is ASSUMED UTC. That is right for SQLite
    // round-trips and wrong for datetime.now()/fromtimestamp(). Warn so the
    // producer gets fixed instead of the symptom being absorbed here.
    console.warn('[apiTime] offset-less timestamp assumed UTC:', trimmed);
  }
  const normalised = hasOffset ? trimmed : `${trimmed}Z`;
  const ms = Date.parse(normalised);
  return Number.isNaN(ms) ? null : ms;
}

/**
 * Sort key for timestamps. Always compare millisecond numbers, never the
 * formatted strings — formatting is locale-dependent and would reorder rows.
 */
export function relativeSortValue(iso: ApiTimestampInput): number {
  return parseApiTimestamp(iso) ?? 0;
}

/**
 * Human relative time ("3 minutes ago" / "3分钟前").
 *
 * A future timestamp falls back to `justNow`. The audit's acceptance criterion
 * is literally "relative time must never say 后/later", so this is a hard
 * constraint rather than a nicety: clock skew, a write from a machine whose
 * clock runs fast, or a slightly-ahead server would otherwise print an event
 * that has not happened yet.
 */
export function formatRelativeTime(
  iso: ApiTimestampInput,
  locale: SupportedLocale,
  t: Translations,
  fallback?: string,
): string {
  const ts = parseApiTimestamp(iso);
  if (ts === null) return fallback ?? '';

  const diffMs = Date.now() - ts;
  if (diffMs < 0) return t.common.relativeTime.justNow;

  const sec = Math.round(diffMs / 1000);
  if (sec < 60) return t.common.relativeTime.justNow;

  try {
    const rtf = new Intl.RelativeTimeFormat(intlMap[locale] ?? 'en', { numeric: 'auto' });
    const min = Math.round(sec / 60);
    if (min < 60) return rtf.format(-min, 'minute');
    const hr = Math.round(min / 60);
    if (hr < 24) return rtf.format(-hr, 'hour');
    const day = Math.round(hr / 24);
    if (day < 30) return rtf.format(-day, 'day');
  } catch {
    /* fall through to the absolute date */
  }
  return formatAbsoluteDateTime(iso, locale, t, fallback);
}

/**
 * Absolute, date-bearing time for places where "which day" matters.
 *
 * Audit #14: the editor used to show only `21:21:12`, so a project edited
 * yesterday was indistinguishable from one edited today. Rules: same calendar
 * day → "今天 HH:mm"; same year → "M月D日 HH:mm"; otherwise the full date.
 */
export function formatAbsoluteDateTime(
  iso: ApiTimestampInput,
  locale: SupportedLocale,
  t: Translations,
  fallback?: string,
): string {
  const ts = parseApiTimestamp(iso);
  if (ts === null) return fallback ?? '';

  const date = new Date(ts);
  const now = new Date();
  const tag = intlMap[locale] ?? 'en';

  const time = date.toLocaleTimeString(tag, { hour: '2-digit', minute: '2-digit' });
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  const today = t.common.relativeTime.today;
  if (sameDay) return `${today} ${time}`;

  if (date.getFullYear() === now.getFullYear()) {
    return `${date.toLocaleDateString(tag, { month: 'short', day: 'numeric' })} ${time}`;
  }
  return `${date.toLocaleDateString(tag, { year: 'numeric', month: 'short', day: 'numeric' })} ${time}`;
}
