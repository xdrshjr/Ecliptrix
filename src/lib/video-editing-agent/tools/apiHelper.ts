import type { ToolContext } from '../types';
import { combineSignals, runTurnCleanups } from '../abortSignals';

/**
 * Construct an absolute URL for internal API calls from the server-side agent context.
 * Uses `context.apiBaseUrl` which is the loopback URL for the local Next.js
 * process (see `src/app/api/video-editing-agent/chat/route.ts` →
 * `resolveAgentLoopbackUrl`). Loopback is used — not the incoming request
 * origin — so tool fetches don't hairpin through public nginx/HTTPS, which
 * was the root cause of the 2026-04-07 `fetch failed` production incident.
 */
export function apiUrl(context: ToolContext, path: string): string {
  return `${context.apiBaseUrl}${path}`;
}

// ---------------------------------------------------------------------------
// toolFetch — shared fetch wrapper for all agent tools
// ---------------------------------------------------------------------------

export interface ToolFetchOptions {
  /** Timeout in ms. Default 30000 */
  timeout?: number;
  /** Whether to retry on network errors. Default true */
  retry?: boolean;
  /** Max retry attempts. Default 1 */
  maxRetries?: number;
}

/** Delay helper for retry back-off. */
function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Shared fetch wrapper for all agent tools.
 *
 * - Applies `AbortSignal.timeout()` for automatic timeout
 * - Retries once on network errors (`TypeError`) only
 * - Does NOT retry on timeout (`TimeoutError`) or caller cancellation (`AbortError`) or HTTP 4xx/5xx
 * - Automatically sets `Content-Type: application/json`
 * - Uses `context.apiBaseUrl` for URL construction
 */
export async function toolFetch(
  context: ToolContext,
  path: string,
  init?: RequestInit & ToolFetchOptions,
): Promise<Response> {
  const {
    timeout = 30_000,
    retry = true,
    maxRetries = 1,
    signal: callerSignal,
    headers: callerHeaders,
    ...restInit
  } = init ?? {};

  // Build the abort signal: always include a timeout signal, combine with
  // any caller-provided signal AND the route-wide context.abortSignal so any
  // of {caller signal, per-request timeout, route-wide abort} can short-
  // circuit the fetch. AbortSignal.any is feature-detected — on older Node
  // (< 19) we fall back to relaying manually via a fresh AbortController so
  // a cancel from any input still aborts the underlying fetch.
  // 不得把 `context.abortSignal` 直接传给 `fetch`：共享长生命周期信号上的
  // abort 监听不会被 fetch/undici 摘除，每次调用都会 +1
  // （docs/plans/agent-abort-signal-listener-leak/spec.md §3.4.5）。
  const timeoutSignal = AbortSignal.timeout(timeout);
  const signals: AbortSignal[] = [timeoutSignal];
  if (callerSignal) signals.push(callerSignal);
  if (context.abortSignal) signals.push(context.abortSignal);
  // 旧运行时的回退 relay 会给源信号挂监听：挂到回合级清理数组上；没有回合
  // 上下文（单测直接构造 context）时用局部数组，并在本函数 finally 中执行。
  // `AbortSignal.any` 的特性检测集中在 combineSignals（spec §3.3），主路径
  // 不向 cleanups 写任何东西。
  const localCleanups: Array<() => void> = [];
  const signal: AbortSignal = signals.length === 1
    ? signals[0]
    : combineSignals(signals, context.turnCleanups ?? localCleanups);

  // Merge headers — ensure Content-Type defaults to application/json but
  // callers can override by passing their own Content-Type. Normalise the
  // three HeadersInit shapes (Headers / array / record / undefined) into a
  // plain object before spreading so the auth-injection step below can do
  // simple key lookups. Parens around the ternary make the `?? {}` apply to
  // the whole conditional, not just its last branch.
  const normalizedCallerHeaders: Record<string, string> =
    (callerHeaders instanceof Headers
      ? Object.fromEntries(callerHeaders.entries())
      : Array.isArray(callerHeaders)
        ? Object.fromEntries(callerHeaders)
        : (callerHeaders as Record<string, string> | undefined)) ?? {};

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...normalizedCallerHeaders,
  };

  const url = apiUrl(context, path);
  const fetchInit: RequestInit = { ...restInit, headers, signal };

  try {
    const maxAttempts = retry ? 1 + maxRetries : 1;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const response = await fetch(url, fetchInit);
        // Return on any HTTP response — even 4xx/5xx. The caller decides how to
        // handle non-ok statuses. We do NOT retry on HTTP errors because those
        // are deterministic backend responses, not transient network issues.
        return response;
      } catch (error: unknown) {
        // TimeoutError (from AbortSignal.timeout()) or AbortError (from caller
        // cancellation) — never retry either case.
        if (
          error instanceof DOMException &&
          (error.name === 'TimeoutError' || error.name === 'AbortError')
        ) {
          throw error;
        }

        // TypeError indicates a network-level failure (DNS, connection refused,
        // etc.). Retry if we have attempts remaining.
        if (error instanceof TypeError && attempt < maxAttempts) {
          await delay(1_000);
          continue;
        }

        // Out of retries or non-retryable error — propagate.
        throw error;
      }
    }

    // TypeScript exhaustiveness — the loop always returns or throws.
    throw new Error('toolFetch: unexpected end of retry loop');
  } finally {
    if (localCleanups.length) runTurnCleanups({ turnCleanups: localCleanups });
  }
}

// ---------------------------------------------------------------------------
// parseToolResponse — safe JSON parse for tool responses
// ---------------------------------------------------------------------------

/**
 * Safely parse a `Response` body as JSON.
 *
 * Returns the parsed object on success. On JSON parse failure, returns
 * `{ success: false, error: 'Invalid JSON response' }` so that callers can
 * treat it uniformly without try/catch at every call site.
 */
export async function parseToolResponse<T = Record<string, unknown>>(
  response: Response,
): Promise<T | { success: false; error: string }> {
  try {
    return (await response.json()) as T;
  } catch {
    return { success: false, error: 'Invalid JSON response' };
  }
}

/** 固定的服务端能力；未生效的模型参数不得创建新的探测名额。 */
export const GENERATION_CAPABILITIES = {
  video: 'ark_video:contents/generations/tasks',
  image: 'ark:images/generations:doubao-seedream-5-0-260128',
} as const;

type RecoveryContext = ToolContext & {
  recoveryScope?: string;
  generationConfigRevision?: string;
  recoveryReset?: boolean;
};
export interface CapabilityFailureRecord {
  capability: string;
  scope: string;
  revision: string;
  expiresAt: number;
  failure: GenerationFailure;
}
export interface GenerationFailure {
  success: false;
  error_code: string;
  error: string;
  failureClass: string;
  next_step: string;
  error_details: Record<string, unknown>;
  capability_failure?: CapabilityFailureRecord;
}
const failures = new WeakMap<ToolContext, Map<string, CapabilityFailureRecord>>();
const pending = new WeakMap<ToolContext, Set<string>>();
const FAILURE_TTL_MS = 10 * 60_000;
const FAILURE_CLASSES = new Set([
  'configuration', 'validation', 'user_input', 'policy', 'cancelled',
  'transient', 'internal', 'blocked',
]);
const GENERATION_ERROR_CODES = new Set([
  'provider_unavailable', 'credential_not_configured', 'provider_authentication',
  'provider_rate_limited', 'provider_validation', 'provider_error',
  'generation_submission_unknown', 'invalid_response', 'cancelled',
  'video_configuration_changed', 'invalid_model_configuration', 'video_parameters_unsupported',
  'integration_load_failed', 'video_task_capacity',
]);

/** 只接受同任务、同配置且未过期的已执行工具事实，不重放操作。 */
export function restoreCapabilityFailures(
  context: RecoveryContext, values: unknown[],
): void {
  if (!context.recoveryScope || context.recoveryReset) return;
  const records = new Map<string, CapabilityFailureRecord>();
  for (const value of values) {
    if (!value || typeof value !== 'object') continue;
    const item = value as Record<string, unknown>;
    const record = item.capability_failure as CapabilityFailureRecord | undefined;
    if (record?.scope === context.recoveryScope &&
        (record.capability === GENERATION_CAPABILITIES.video || record.revision === (context.generationConfigRevision ?? '')) &&
        record.expiresAt > Date.now() &&
        Object.values(GENERATION_CAPABILITIES).includes(record.capability as never) &&
        record.failure?.success === false) records.set(record.capability, record);
    const cleared = item.capability_recovery as Record<string, unknown> | undefined;
    if (cleared?.scope === context.recoveryScope &&
        cleared.revision === records.get(String(cleared.capability))?.revision) {
      records.delete(String(cleared.capability));
    }
  }
  failures.set(context, records);
}

export function generationFailure(
  code: string, failureClass: string, details: Record<string, unknown> = {},
): GenerationFailure {
  return {
    success: false, error_code: code, error: code, failureClass,
    next_step: code === 'cancelled' ? '本轮已取消；停止执行。'
      : code === 'capability_probe_pending' ? '等待当前能力探测完成后再提交下一镜头。'
        : code === 'provider_rate_limited' ? '等待 retry_after_seconds 后显式重试一次；每个能力本回合最多重试一次。'
          : failureClass === 'validation' ? '修正请求参数后再调用。'
            : '停止此生成分支；使用现有素材或独立能力。确认配置或受理状态后由用户明确重试。',
    error_details: { failure_class: failureClass, retryable: false,
      sticky: !['validation', 'transient'].includes(failureClass), ...details },
  };
}

/** 首次探测在任何 await 前占位；成功后的不同镜头仍可逐次提交。 */
export function acquireGeneration(context: RecoveryContext, key: string, revision = context.generationConfigRevision ?? '') {
  if (context.abortSignal?.aborted) return generationFailure('cancelled', 'cancelled');
  const record = failures.get(context)?.get(key);
  if (record && record.expiresAt > Date.now() &&
      record.revision === revision) {
    return { ...record.failure, capability_failure: record };
  }
  const active = pending.get(context) ?? new Set<string>();
  if (active.has(key)) return generationFailure('capability_probe_pending', 'blocked');
  active.add(key);
  pending.set(context, active);
  return null;
}

export function finishGeneration(
  context: RecoveryContext, key: string, failure?: GenerationFailure, revision = context.generationConfigRevision ?? '',
) {
  pending.get(context)?.delete(key);
  if (!failure) {
    failures.get(context)?.delete(key);
    return { capability_recovery: { capability: key, scope: context.recoveryScope ?? '',
      revision } };
  }
  // Transient failures (429 rate limits, network jitter) must not stick for the
  // 10-minute TTL: one 429 used to lock the capability for 10 minutes and keep
  // re-counting as a hard failure on every local probe. They DO honor an
  // explicit provider retry_after window (never shorter); without one, no record.
  if (['validation', 'user_input', 'cancelled'].includes(failure.failureClass)) return failure;
  const retryAfter = Number(failure.error_details.retry_after_seconds ?? 0);
  const retryDelayMs = Number.isFinite(retryAfter)
    ? Math.max(0, retryAfter) * 1000 : 0;
  if (failure.failureClass === 'transient' && retryDelayMs <= 0) return failure;
  const record: CapabilityFailureRecord = {
    capability: key, scope: context.recoveryScope ?? '',
    revision,
    // A cache expiry must not shorten the provider's requested wait; transient
    // failures keep only the provider's own window instead of the 10-min TTL.
    expiresAt: Date.now() + (failure.failureClass === 'transient'
      ? retryDelayMs : Math.max(FAILURE_TTL_MS, retryDelayMs)), failure,
  };
  const records = failures.get(context) ?? new Map();
  records.set(key, record);
  failures.set(context, records);
  return { ...failure, capability_failure: record };
}

/** 不把供应商正文/HTML、凭据或带签名的 URL 写入历史。 */
export function parseGenerationFailure(status: number, value: unknown): GenerationFailure {
  const body = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const raw = (body.error_details && typeof body.error_details === 'object'
    ? body.error_details : {}) as Record<string, unknown>;
  const suppliedCode = String(body.error_code ?? '');
  const code = GENERATION_ERROR_CODES.has(suppliedCode) ? suppliedCode
    : status === 429 ? 'provider_rate_limited'
      : status === 401 || status === 403 ? 'provider_authentication'
        : status === 400 || status === 422 ? 'provider_validation' : 'provider_error';
  const inferred = ['provider_validation', 'video_configuration_changed', 'video_parameters_unsupported'].includes(code) ? 'validation'
    : ['provider_unavailable', 'provider_authentication', 'credential_not_configured', 'invalid_model_configuration', 'integration_load_failed'].includes(code)
      ? 'configuration' : 'transient';
  const failureClass = FAILURE_CLASSES.has(String(raw.failure_class))
    ? String(raw.failure_class) : inferred;
  const details: Record<string, unknown> = { local_status: status };
  // Preserve the backend's own retryable flag, and mark a 429 as retryable
  // (the next_step asks for one explicit retry after the window).
  if (typeof raw.retryable === 'boolean') details.retryable = raw.retryable;
  else if (code === 'provider_rate_limited') details.retryable = true;
  for (const name of ['upstream_status', 'proxy_status', 'retry_after_seconds']) {
    if (typeof raw[name] === 'number' && Number.isFinite(raw[name])) details[name] = raw[name];
  }
  for (const name of ['request_id', 'provider_request_id']) {
    if (typeof raw[name] === 'string' && /^[\w.-]{1,128}$/.test(raw[name])) details[name] = raw[name];
  }
  // The gateway's own reason (e.g. "unsupported media type in size 1024x1024")
  // must reach the model instead of being stripped by the whitelist above.
  if (typeof raw.gateway_code === 'string' && /^[\w.-]{1,80}$/.test(raw.gateway_code)) {
    details.gateway_code = raw.gateway_code;
  }
  if (typeof raw.gateway_message === 'string') {
    const message = raw.gateway_message
      .replace(/<[^>]*>/g, '').replace(/\bar-[A-Za-z0-9_-]{6,}/g, 'ar-***')
      .replace(/Bearer\s+\S+/gi, 'Bearer ***').replace(/[\x00-\x1f\x7f]/g, ' ')
      .trim().slice(0, 300);
    if (message) details.gateway_message = message;
  }
  return generationFailure(code, failureClass, details);
}
