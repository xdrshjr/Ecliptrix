// @vitest-environment node
/**
 * Regression coverage for the AbortSignal listener leak
 * (docs/plans/agent-abort-signal-listener-leak/spec.md §7.1, T0–T9):
 * shared long-lived signals must end a request with 0 abort listeners left.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getEventListeners, getMaxListeners, setMaxListeners } from 'node:events';
import {
  abortableDelay,
  combineSignals,
  perRequestSignal,
  runTurnCleanups,
  trackAbortListener,
  withIsolatedSignal,
} from '../abortSignals';
import { toolFetch } from '../tools/apiHelper';
import type { ToolContext } from '../types';

type AnySignal = { any?: unknown };

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const abortListenerCount = (signal: AbortSignal): number =>
  getEventListeners(signal, 'abort').length;

/** Stand-in for the openai / @anthropic-ai SDK behaviour: adds a listener, never removes it. */
function fakeSdkCall(signal: AbortSignal | undefined): void {
  signal?.addEventListener('abort', () => undefined, { once: true });
}

describe('abort signal listener leak (T0–T9)', () => {
  it('T0 runtime capability: AbortSignal.any exists', () => {
    expect(typeof (AbortSignal as unknown as AnySignal).any).toBe('function');
  });

  it('T1 perRequestSignal leaves zero listeners on the shared signal but still propagates abort', () => {
    const shared = new AbortController();
    const derived = Array.from({ length: 20 }, () => perRequestSignal(shared.signal)!);
    expect(abortListenerCount(shared.signal)).toBe(0);
    expect(derived.every(signal => signal !== shared.signal)).toBe(true);

    shared.abort();
    expect(derived.every(signal => signal.aborted)).toBe(true);
  });

  it('T2 withIsolatedSignal keeps SDK listeners off the shared signal and keeps the other fields', () => {
    const shared = new AbortController();
    const options = { signal: shared.signal, maxTokens: 321, temperature: 0.2 };
    for (let i = 0; i < 15; i += 1) {
      const isolated = withIsolatedSignal(options);
      expect(isolated.signal).not.toBe(shared.signal);
      expect(isolated).toMatchObject({ maxTokens: 321, temperature: 0.2 });
      fakeSdkCall(isolated.signal);
    }
    // Main assertion: the shared long-lived signal is untouched (RV-02: not the warning).
    expect(abortListenerCount(shared.signal)).toBe(0);
    // The input object was not mutated.
    expect(options.signal).toBe(shared.signal);
    shared.abort();
  });

  it('T2b withIsolatedSignal does not add a signal key when options.signal is undefined (RV-09)', () => {
    const result = withIsolatedSignal<{ maxTokens: number; signal?: AbortSignal }>({ maxTokens: 7 });
    expect('signal' in result).toBe(false);
    expect(result.maxTokens).toBe(7);
  });

  it('T3 control: without isolation the shared signal trips the MaxListeners warning at threshold 10', async () => {
    const shared = new AbortController();
    const previous = getMaxListeners(shared.signal);
    setMaxListeners(10, shared.signal);
    const warnings: string[] = [];
    const onWarning = (warning: Error) => warnings.push(`${warning.name}: ${warning.message}`);
    process.on('warning', onWarning);
    try {
      for (let i = 0; i < 15; i += 1) fakeSdkCall(shared.signal);
      // Node emits process warnings asynchronously.
      await new Promise(resolve => setTimeout(resolve, 20));
    } finally {
      process.off('warning', onWarning);
      setMaxListeners(previous, shared.signal);
    }
    expect(abortListenerCount(shared.signal)).toBe(15);
    expect(warnings.some(message => /abort listeners added/.test(message))).toBe(true);
  });

  it('T4 trackAbortListener pairs each listener with a cleanup and runTurnCleanups clears them', () => {
    const controller = new AbortController();
    const previous = getMaxListeners(controller.signal);
    setMaxListeners(20, controller.signal);
    const cleanups: Array<() => void> = [];
    let calls = 0;
    try {
      for (let i = 0; i < 15; i += 1) {
        trackAbortListener(controller.signal, () => { calls += 1; }, cleanups);
      }
      expect(abortListenerCount(controller.signal)).toBe(15);
      expect(cleanups).toHaveLength(15);

      const context = { turnCleanups: cleanups };
      runTurnCleanups(context);
      expect(abortListenerCount(controller.signal)).toBe(0);
      expect(cleanups).toHaveLength(0);
      // Idempotent and safe with missing context.
      runTurnCleanups(context);
      runTurnCleanups(null);
      runTurnCleanups(undefined);
      runTurnCleanups({});

      controller.abort();
      expect(calls).toBe(0);
    } finally {
      setMaxListeners(previous, controller.signal);
    }
  });

  it('T5 trackAbortListener calls fn immediately (once) on an already-aborted signal', () => {
    const signal = AbortSignal.abort();
    const cleanups: Array<() => void> = [];
    let calls = 0;
    trackAbortListener(signal, () => { calls += 1; }, cleanups);
    expect(calls).toBe(1);
    expect(cleanups).toHaveLength(0);
    expect(abortListenerCount(signal)).toBe(0);
  });

  it('T6 abortableDelay removes its abort listener when the timer resolves normally', async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const pending = abortableDelay(50, controller.signal);
    expect(abortListenerCount(controller.signal)).toBe(1);
    await vi.advanceTimersByTimeAsync(50);
    await expect(pending).resolves.toBeUndefined();
    expect(abortListenerCount(controller.signal)).toBe(0);
    // Aborting after completion must not reject anything.
    controller.abort();
  });

  it('T7 abortableDelay rejects with AbortError when aborted', async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const pending = abortableDelay(50, controller.signal);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    await expect(abortableDelay(10, AbortSignal.abort()))
      .rejects.toMatchObject({ name: 'AbortError' });
  });

  it('T8 toolFetch never hands the shared context signal to fetch (RV-11: small timeout)', async () => {
    const controller = new AbortController();
    const context = { apiBaseUrl: 'http://agent.test', abortSignal: controller.signal } as unknown as ToolContext;
    const fetchMock = vi.fn(async () => new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    for (let i = 0; i < 15; i += 1) {
      await toolFetch(context, '/x', { timeout: 10, retry: false });
    }
    expect(fetchMock).toHaveBeenCalledTimes(15);
    for (const call of fetchMock.mock.calls as unknown as Array<[string, RequestInit]>) {
      expect(call[1].signal).not.toBe(controller.signal);
    }
    expect(abortListenerCount(controller.signal)).toBe(0);
  });

  it('T9 fallback runtime (no AbortSignal.any) still cleans up on turn end and preserves abort propagation', () => {
    const original = (AbortSignal as unknown as AnySignal).any;
    try {
      delete (AbortSignal as unknown as AnySignal).any;
      expect('any' in AbortSignal).toBe(false);

      // Batch A: abort propagation still works on the relay.
      const first = new AbortController();
      const cleanupsA: Array<() => void> = [];
      const derivedA = Array.from({ length: 15 }, () =>
        withIsolatedSignal({ maxTokens: 1, signal: first.signal }, cleanupsA).signal!);
      expect(abortListenerCount(first.signal)).toBe(15);
      first.abort();
      expect(derivedA.every(signal => signal.aborted)).toBe(true);
      expect(abortListenerCount(first.signal)).toBe(0);

      // Batch B: normal completion cleans the source listeners through cleanups.
      const second = new AbortController();
      const cleanupsB: Array<() => void> = [];
      for (let i = 0; i < 15; i += 1) {
        withIsolatedSignal({ maxTokens: 1, signal: second.signal }, cleanupsB);
      }
      expect(abortListenerCount(second.signal)).toBe(15);
      runTurnCleanups({ turnCleanups: cleanupsB });
      expect(abortListenerCount(second.signal)).toBe(0);

      // Duplicate references are deduped (RV-06): one listener, not two.
      const third = new AbortController();
      const cleanupsC: Array<() => void> = [];
      combineSignals([third.signal, third.signal], cleanupsC);
      expect(abortListenerCount(third.signal)).toBe(1);
      runTurnCleanups({ turnCleanups: cleanupsC });
      expect(abortListenerCount(third.signal)).toBe(0);
    } finally {
      if (original !== undefined) (AbortSignal as unknown as AnySignal).any = original;
    }
  });
});
