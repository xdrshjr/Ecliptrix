/**
 * @vitest-environment node
 *
 * audit-261202-time-dialect-closure §6.2 T-FE-21 — D-8's guard.
 *
 * `convertToAgentMessages` used to stamp every message with
 * `new Date(msg.timestamp).getTime()`. `ChatMessage.timestamp` is typed `Date`,
 * but historical conversations come back from localStorage as strings, and
 * `new Date('2026-12-03T02:16:54')` reads an offset-less value as LOCAL time —
 * audit #2 in its original form. Seven call sites made that seven chances to
 * regress, so D-8 funnelled them through one `toEpochMs` that delegates to
 * `parseApiTimestamp`.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import type { ChatMessage } from '@/types';
import { convertToAgentMessages } from '../messageConverter';

const OFFSET_LESS = '2026-12-03T02:16:54';
const SAME_INSTANT_UTC = '2026-12-03T02:16:54Z';

/** A historical message whose `timestamp` is a string, not a `Date`. */
const legacy = (timestamp: unknown): ChatMessage => ({
  id: 'u1', role: 'user', content: 'go', timestamp: timestamp as Date,
});

const onlyTimestamp = (message: unknown): number => {
  const [converted] = convertToAgentMessages([legacy(message)]);
  return (converted as { timestamp: number }).timestamp;
};

describe('message times go through apiTime (T-FE-21)', () => {
  it('reads an offset-less stored time as UTC, never as local', () => {
    // On a UTC+8 box the old code moved this instant eight hours; the value
    // must equal the same instant written with an explicit `Z`.
    expect(onlyTimestamp(OFFSET_LESS)).toBe(Date.parse(SAME_INSTANT_UTC));
    expect(onlyTimestamp(SAME_INSTANT_UTC)).toBe(Date.parse(SAME_INSTANT_UTC));
  });

  it('accepts the Date form too, and both forms agree', () => {
    const epoch = Date.parse(SAME_INSTANT_UTC);
    expect(onlyTimestamp(new Date(epoch))).toBe(epoch);
    expect(onlyTimestamp(epoch)).toBe(epoch);
  });

  it('keeps the old 0 fallback for an unparseable time', () => {
    expect(onlyTimestamp('yesterday')).toBe(0);
    expect(onlyTimestamp(undefined)).toBe(0);
  });

  it('has no bare new Date(msg.timestamp) left in the converter', () => {
    const source = readFileSync('src/lib/video-editing-agent/messageConverter.ts', 'utf8');
    expect(source).not.toMatch(/new Date\(msg\.timestamp\)/);
    // Seven call sites (`:67 :100 :122 :140 :160 :206 :227` before D-8) plus
    // the `pushSteers` fallback, all on the one helper.
    expect(source.match(/toEpochMs\(msg\.timestamp\)/g) ?? []).toHaveLength(7);
  });
});
