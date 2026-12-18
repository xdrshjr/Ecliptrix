/**
 * timeouts.ts — agent run timeouts shared by the chat route and the client
 * stream manager, so both sides agree on what "no progress" means.
 *
 * There is NO hard cap on how long one run may take: editing an hours-long
 * video can legitimately run for hours, so the run ends only when the task
 * completes, the user stops it, or the circuit breaker trips.
 *
 * The server watchdog resets on ANY agent progress (tool activity, text or
 * thinking deltas, message lifecycle) and ends a genuinely stalled run with
 * an `error { code: 'server_timeout' }` event. The client waits a grace
 * period longer: if both timers expired together the client could abort the
 * connection before that error arrived, and the user would see a generic
 * timeout instead of the server's explanation.
 */

/** A run with no progress at all for this long is stopped by the server
 *  (24 h — the watchdog guards against a hung run, not journey length). */
export const AGENT_IDLE_TIMEOUT_MS = 86_400_000;

/** Extra time the client waits after the server's idle timeout. */
export const CLIENT_IDLE_GRACE_MS = 60_000;
