/**
 * Shared streaming LLM client that dispatches between OpenAI- and Anthropic-
 * compatible SSE formats. Consumers (src/app/api/chat/route.ts,
 * src/app/api/video-editing-agent/chat/route.ts) pass in the resolved config
 * (including api_type from /api/model-settings/resolve/chat) and receive a
 * flat async iterator of normalized events. They wrap those events in
 * whatever outer SSE envelope their client expects, so the public contract
 * with the browser stays unchanged.
 *
 * Why dispatch at this layer: OpenAI emits `data: {choices:[{delta:{content}}]}`
 * terminated by `data: [DONE]`, while Anthropic emits event-named SSE with
 * payloads like `data: {type:"content_block_delta", delta:{type:"text_delta",
 * text}}` terminated by `event: message_stop`. Doing the branch once, in one
 * place, keeps every caller's SSE parser trivial.
 */

export type LlmApiType = 'openai' | 'anthropic'

export interface StreamLlmConfig {
  apiUrl: string
  apiKey: string
  model: string
  apiType: LlmApiType
}

export interface StreamLlmOptions {
  config: StreamLlmConfig
  messages: { role: string; content: string | unknown }[]
  temperature?: number
  maxTokens?: number
  signal?: AbortSignal
  timeoutMs?: number
}

export type StreamLlmEvent =
  | { kind: 'content'; text: string }
  | { kind: 'reasoning'; text: string }
  | { kind: 'error'; status: number; message: string; code?: string }

export function normalizeApiType(value: string | null | undefined): LlmApiType {
  const v = (value ?? '').trim().toLowerCase()
  return v === 'anthropic' ? 'anthropic' : 'openai'
}

/**
 * Partition system-role messages out of the flat message list — Anthropic's
 * `/v1/messages` wants system prompts at the top level rather than inline.
 */
function splitSystemMessages(
  messages: StreamLlmOptions['messages'],
): { system: string | undefined; rest: StreamLlmOptions['messages'] } {
  const systemChunks: string[] = []
  const rest: StreamLlmOptions['messages'] = []
  for (const m of messages) {
    if (m.role === 'system' && typeof m.content === 'string' && m.content.length > 0) {
      systemChunks.push(m.content)
    } else {
      rest.push(m)
    }
  }
  return {
    system: systemChunks.length > 0 ? systemChunks.join('\n\n') : undefined,
    rest,
  }
}

function stripTrailingSlash(url: string): string {
  return url.endsWith('/') ? url.slice(0, -1) : url
}

export async function* streamLlmChat(opts: StreamLlmOptions): AsyncGenerator<StreamLlmEvent> {
  const { config, messages, temperature = 0.7, maxTokens } = opts
  const signal = AbortSignal.any([AbortSignal.timeout(opts.timeoutMs ?? 120_000), ...(opts.signal ? [opts.signal] : [])])
  if (!config.apiKey || !config.apiUrl) {
    throw new Error('streamLlmChat: apiKey and apiUrl are required')
  }

  try {
    if (config.apiType === 'anthropic') {
      yield* streamAnthropic({ config, messages, temperature, maxTokens, signal })
    } else {
      yield* streamOpenAI({ config, messages, temperature, maxTokens, signal })
    }
  } catch {
    const code = signal.aborted ? (signal.reason?.name === 'TimeoutError' ? 'LLM_TIMEOUT' : 'LLM_CANCELLED') : 'LLM_NETWORK_ERROR'
    yield { kind: 'error', code, status: code === 'LLM_TIMEOUT' ? 504 : code === 'LLM_CANCELLED' ? 499 : 502, message: code }
  }
}

async function* streamOpenAI(opts: StreamLlmOptions): AsyncGenerator<StreamLlmEvent> {
  const { config, messages, temperature, maxTokens, signal } = opts
  const url = `${stripTrailingSlash(config.apiUrl)}/chat/completions`
  const body: Record<string, unknown> = {
    model: config.model,
    messages,
    stream: true,
    temperature,
  }
  if (maxTokens) body.max_tokens = maxTokens

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify(body),
    signal,
  })

  yield* readStream(response, 'openai', signal)
}

async function* streamAnthropic(opts: StreamLlmOptions): AsyncGenerator<StreamLlmEvent> {
  const { config, messages, temperature, maxTokens, signal } = opts
  const url = `${stripTrailingSlash(config.apiUrl)}/v1/messages`
  const { system, rest } = splitSystemMessages(messages)
  const body: Record<string, unknown> = {
    model: config.model,
    messages: rest,
    stream: true,
    temperature,
    max_tokens: maxTokens ?? 4096,
  }
  if (system) body.system = system

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      // Dual-header: native Anthropic uses x-api-key; Zhipu's compat endpoint
      // uses `Authorization: Bearer`. Sending both is safe — each server
      // consumes the one it knows and ignores the other.
      'x-api-key': config.apiKey,
      Authorization: `Bearer ${config.apiKey}`,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify(body),
    signal,
  })

  yield* readStream(response, 'anthropic', signal)
}

function streamError(status: number, code?: string): StreamLlmEvent {
  code ??= status === 401 || status === 403 ? 'LLM_AUTHENTICATION_ERROR'
    : status === 429 ? 'LLM_RATE_LIMITED' : 'LLM_UPSTREAM_ERROR'
  return { kind: 'error', status, code, message: code }
}

async function* readStream(response: Response, apiType: LlmApiType, signal?: AbortSignal): AsyncGenerator<StreamLlmEvent> {
  if (!response.ok) {
    await response.body?.cancel()
    yield streamError(response.status)
    return
  }
  if (!response.headers.get('content-type')?.toLowerCase().includes('text/event-stream')) {
    await response.body?.cancel()
    yield streamError(502, 'LLM_PROTOCOL_ERROR')
    return
  }
  if (!response.body) { yield streamError(502, 'LLM_EMPTY_OUTPUT'); return }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let sawText = false
  // Protocol-level completion (`data: [DONE]`, a `finish_reason`, or
  // `message_stop`) — as opposed to transport-level completion. A stream that
  // reached a terminal frame is complete even when the socket closes right
  // after it with no trailing newline.
  let sawTerminal = false
  // Set when a frame already decided the outcome, so the EOF reconciliation
  // below stays silent instead of appending a second, contradictory error.
  let settled = false
  const abort = () => { void reader.cancel().catch(() => undefined) }
  signal?.addEventListener('abort', abort, { once: true })

  /**
   * Parse one SSE line. Returns the events to emit plus whether reading must
   * stop. The per-chunk loop and the EOF drain both go through this single
   * function, so a frame split across reads is never handled two different ways.
   */
  function handleLine(rawLine: string): { events: StreamLlmEvent[]; stop: boolean } {
    const line = rawLine.trim()
    if (!line || !line.startsWith('data:')) return { events: [], stop: false }
    const data = line.slice(5).trim()
    if (!data) return { events: [], stop: false }
    if (apiType === 'openai' && data === '[DONE]') {
      sawTerminal = true
      return { events: [], stop: true }
    }
    let parsed: unknown
    try {
      parsed = JSON.parse(data)
    } catch {
      settled = true
      return { events: [streamError(502, 'LLM_PROTOCOL_ERROR')], stop: true }
    }
    if (!parsed || typeof parsed !== 'object') {
      settled = true
      return { events: [streamError(502, 'LLM_PROTOCOL_ERROR')], stop: true }
    }
    const p = parsed as {
      type?: string
      delta?: { type?: string; text?: string; thinking?: string; stop_reason?: string }
      error?: { type?: string; code?: string; status?: number }
      choices?: Array<{ delta?: { content?: string; reasoning_content?: string }; finish_reason?: string }>
    }
    // Anthropic states in `message_delta.stop_reason` the same two facts that
    // OpenAI states in `finish_reason`, so both protocols must be judged by ONE
    // rule: judging only the OpenAI side leaves this identical defect live on
    // the Anthropic path.
    const stopReason = apiType === 'anthropic' && p.type === 'message_delta'
      ? p.delta?.stop_reason
      : undefined
    if (stopReason === 'max_tokens') {
      // Really hit the output cap — the Anthropic spelling of OpenAI's
      // `finish_reason: 'length'`, so it shares that code instead of claiming
      // the stream was cut off mid-frame.
      settled = true
      return { events: [streamError(502, 'LLM_OUTPUT_TRUNCATED')], stop: true }
    }
    if (stopReason) {
      // `end_turn` / `stop_sequence` / `tool_use` / `refusal`: upstream has
      // declared the turn over. Keep reading — a `message_stop` may still
      // follow, and closing right here is complete all the same.
      sawTerminal = true
    }
    if (p.error || p.type === 'error') {
      const type = p.error?.type ?? p.error?.code ?? ''
      const status = /rate_limit|quota/.test(type) ? 429 : /authentication|permission/.test(type) ? 401
        : /overloaded/.test(type) ? 503 : p.error?.status ?? 502
      settled = true
      return { events: [streamError(status)], stop: true }
    }
    if (apiType === 'openai') {
      const choice = p.choices?.[0]
      const events: StreamLlmEvent[] = []
      if (choice?.delta?.content) { sawText = true; events.push({ kind: 'content', text: choice.delta.content }) }
      if (choice?.delta?.reasoning_content) events.push({ kind: 'reasoning', text: choice.delta.reasoning_content })
      const finish = choice?.finish_reason
      if (finish === 'length') {
        // The reply really hit the token cap: a genuine truncation, but a
        // separate and actionable condition from a stream that never
        // terminated, so it must not reuse the "incomplete stream" code.
        settled = true
        events.push(streamError(502, 'LLM_OUTPUT_TRUNCATED'))
        return { events, stop: true }
      }
      // Any other non-empty finish_reason IS the protocol's completion signal.
      // Keep reading anyway: a trailing `data: [DONE]` may still follow, and if
      // the upstream closes here the stream is complete all the same.
      if (finish) sawTerminal = true
      return { events, stop: false }
    }
    if (p.type === 'content_block_delta') {
      const events: StreamLlmEvent[] = []
      if (p.delta?.type === 'text_delta' && p.delta.text) {
        sawText = true
        events.push({ kind: 'content', text: p.delta.text })
      } else if (p.delta?.type === 'thinking_delta' && p.delta.thinking) {
        events.push({ kind: 'reasoning', text: p.delta.thinking })
      }
      return { events, stop: false }
    }
    if (p.type === 'message_stop') {
      sawTerminal = true
      return { events: [], stop: true }
    }
    return { events: [], stop: false }
  }

  /** Append a decoded chunk and parse every complete line it contains. */
  function consume(chunk: string): { events: StreamLlmEvent[]; stop: boolean } {
    buffer += chunk
    if (buffer.length > 2_000_000) {
      settled = true
      return { events: [streamError(502, 'LLM_PROTOCOL_ERROR')], stop: true }
    }
    const lines = buffer.split('\n')
    buffer = lines.pop() ?? ''
    const events: StreamLlmEvent[] = []
    for (const rawLine of lines) {
      const result = handleLine(rawLine)
      events.push(...result.events)
      if (result.stop) return { events, stop: true }
    }
    return { events, stop: false }
  }

  try {
    while (true) {
      signal?.throwIfAborted()
      const { done, value } = await reader.read()
      signal?.throwIfAborted()
      if (done) {
        // Flush what the decoder still holds (a multi-byte character split
        // across reads) and drain the residual line, so a final `data: [DONE]`
        // or `message_stop` sent without a trailing newline is still parsed
        // instead of being dropped on the floor.
        const flushed = consume(decoder.decode())
        for (const event of flushed.events) yield event
        if (flushed.stop) break
        const residual = buffer
        buffer = ''
        if (residual) {
          const result = handleLine(residual)
          for (const event of result.events) yield event
          if (result.stop) break
        }
        break
      }
      const chunk = consume(decoder.decode(value, { stream: true }))
      for (const event of chunk.events) yield event
      if (chunk.stop) break
    }
    // Reconcile against protocol state, not transport state: the connection
    // closing is not by itself a failure. Only a stream that never emitted a
    // terminal frame is actually incomplete.
    if (settled) return
    if (!sawTerminal) { yield streamError(502, 'LLM_INCOMPLETE_STREAM'); return }
    if (!sawText) yield streamError(502, 'LLM_EMPTY_OUTPUT')
  } finally {
    signal?.removeEventListener('abort', abort)
    await reader.cancel().catch(() => undefined)
    try {
      reader.releaseLock()
    } catch {
      // reader already released
    }
  }
}
