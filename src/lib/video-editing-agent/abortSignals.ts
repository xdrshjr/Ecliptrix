/**
 * AbortSignal helpers for the video-editing agent.
 *
 * Design: docs/plans/agent-abort-signal-listener-leak/spec.md (v2).
 *
 * Long-lived signals (`ToolContext.abortSignal`, `agent.abortController.signal`,
 * a crew member's `this.signal`) must never be handed directly to `fetch` or a
 * provider SDK: those attach `addEventListener('abort', …)` and do not remove
 * it when the request finishes normally, so listeners pile up on the shared
 * signal until Node prints `MaxListenersExceededWarning`.
 *
 * Two shapes are provided instead:
 *  - per-request derived signals (`combineSignals` / `perRequestSignal` /
 *    `withIsolatedSignal`): `AbortSignal.any([source])` puts no listener on the
 *    source; the derived signal is short-lived and collected with the request.
 *  - explicit registration (`trackAbortListener` + `runTurnCleanups`): for
 *    listeners that must outlive the tool call, registered into a per-turn
 *    cleanup list executed by the chat route's `finally`.
 *
 * Do NOT raise the listener cap with `events.setMaxListeners()` — that only
 * hides the leak.
 */

/** The subset of a tool context this module needs to run turn cleanups. */
export interface TurnCleanupOwner {
  turnCleanups?: Array<() => void>;
}

type AnySignalFn = (signals: AbortSignal[]) => AbortSignal;

function anySignalFn(): AnySignalFn | undefined {
  const fn = (AbortSignal as unknown as { any?: AnySignalFn }).any;
  return typeof fn === 'function' ? fn : undefined;
}

/**
 * Combine several signals into one.
 *
 * - Reference-deduped first (callers often pass the same signal twice).
 * - Empty input → a fresh signal that never aborts.
 * - `AbortSignal.any` where available: zero listeners on the source signals.
 * - Fallback (runtime without `AbortSignal.any`): a manual relay that removes
 *   every source listener as soon as one fires, and pushes each listener's
 *   remover into `cleanups` (when given) so the caller can release them on
 *   normal completion too.
 */
export function combineSignals(
  signals: readonly AbortSignal[],
  cleanups?: Array<() => void>,
): AbortSignal {
  const unique = Array.from(new Set(signals));
  if (unique.length === 0) return new AbortController().signal;
  const any = anySignalFn();
  if (any) return any(unique);

  const relay = new AbortController();
  const relayed: Array<{ signal: AbortSignal; listener: () => void }> = [];
  const removeAll = () => {
    for (const entry of relayed) entry.signal.removeEventListener('abort', entry.listener);
    relayed.length = 0;
  };
  for (const signal of unique) {
    if (signal.aborted) {
      removeAll();
      relay.abort(signal.reason);
      break;
    }
    const listener = () => {
      removeAll();
      relay.abort(signal.reason);
    };
    relayed.push({ signal, listener });
    signal.addEventListener('abort', listener, { once: true });
    cleanups?.push(() => signal.removeEventListener('abort', listener));
  }
  return relay.signal;
}

/**
 * Derive a short-lived signal for ONE model/HTTP call. `undefined` in →
 * `undefined` out. The result must not be cached or reused across calls.
 * `cleanups` is only written on the fallback path (no `AbortSignal.any`).
 */
export function perRequestSignal(
  source: AbortSignal | undefined,
  cleanups?: Array<() => void>,
): AbortSignal | undefined {
  if (source === undefined) return undefined;
  return combineSignals([source], cleanups);
}

/**
 * Shallow-copy an options object (e.g. for `streamSimple`) with `signal`
 * replaced by a per-request derived signal. Keeps every other field intact.
 * When `options.signal` is `undefined` the copy is returned without adding a
 * `signal` key.
 */
export function withIsolatedSignal<T extends { signal?: AbortSignal }>(
  options: T,
  cleanups?: Array<() => void>,
): T {
  if (options.signal === undefined) return { ...options };
  return {
    ...options,
    signal: perRequestSignal(options.signal, cleanups) as AbortSignal,
  };
}

/**
 * Register an abort listener that must be removed in pairs.
 *
 * - `signal.aborted` is already true → `fn` runs synchronously right away (no
 *   listener is attached, nothing is pushed to `cleanups`).
 * - Otherwise attaches `{ once: true }` and pushes the matching
 *   `removeEventListener` into `cleanups` (when given).
 */
export function trackAbortListener(
  signal: AbortSignal | undefined,
  fn: () => void,
  cleanups?: Array<() => void>,
): void {
  if (!signal) return;
  if (signal.aborted) {
    fn();
    return;
  }
  const listener = () => fn();
  signal.addEventListener('abort', listener, { once: true });
  cleanups?.push(() => signal.removeEventListener('abort', listener));
}

/**
 * Run and clear every cleanup registered for this turn/member. Each entry is
 * executed in try/catch so one failure cannot block the rest; idempotent, and
 * safe with null / undefined / `{}`.
 */
export function runTurnCleanups(context?: TurnCleanupOwner | null): void {
  const cleanups = context?.turnCleanups;
  if (!cleanups || cleanups.length === 0) return;
  for (const cleanup of cleanups.splice(0)) {
    try {
      cleanup();
    } catch {
      /* a failing cleanup must not block the rest */
    }
  }
}

/**
 * Cancelable delay: resolves when the timer fires and removes the abort
 * listener; rejects with `AbortError` when the signal aborts first.
 */
export function abortableDelay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const onAbort = () => {
      clearTimeout(id);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    const id = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}
