// @vitest-environment node
/**
 * Provider rate limits (429 -> provider_rate_limited / transient) clear on their
 * own: five in a row must neither trip the circuit breaker nor reset a real
 * failure streak. All other transient failures still count as before.
 */
import { describe, expect, it, vi } from 'vitest';
import type { Agent, AgentEvent } from '@mariozechner/pi-agent-core';
import { subscribeAgentEvents } from '../agent';
import type { SSEEvent, ToolContext } from '../types';

const RATE_LIMIT = {
  success: false, error_code: 'provider_rate_limited',
  error_details: { failure_class: 'transient', retryable: true, retry_after_seconds: 30 },
};
const HARD_FAILURE = { success: false, error: 'boom' };
const PROVIDER_ERROR = {
  success: false, error_code: 'provider_error',
  error_details: { failure_class: 'transient' },
};

function runAgent() {
  let callback: (event: AgentEvent) => void = () => undefined;
  const abort = vi.fn();
  const agent = {
    subscribe: (listener: typeof callback) => {
      callback = listener;
      return () => undefined;
    },
    abort,
  } as unknown as Agent;
  const events: SSEEvent[] = [];
  subscribeAgentEvents(agent, { operations: new Map() } as ToolContext, event => events.push(event));
  const result = (details: unknown, toolName = 'generate_ai_video') =>
    callback({
      type: 'tool_execution_end', toolCallId: `call-${events.length}`,
      toolName, result: { details }, isError: false,
    } as unknown as AgentEvent);
  const tripped = () => events.some(event => event.type === 'error');
  return { result, tripped, abort };
}

describe('circuit breaker and provider rate limits', () => {
  it('does not trip on five consecutive provider_rate_limited failures', () => {
    const run = runAgent();
    for (let index = 0; index < 6; index++) run.result(RATE_LIMIT);
    expect(run.tripped()).toBe(false);
    expect(run.abort).not.toHaveBeenCalled();
  });

  it('does not reset a real failure streak (rate limits neither count nor reset)', () => {
    const run = runAgent();
    for (let index = 0; index < 4; index++) {
      run.result(HARD_FAILURE);
      run.result(RATE_LIMIT);
    }
    expect(run.tripped()).toBe(false);
    run.result(HARD_FAILURE);
    expect(run.tripped()).toBe(true);
    expect(run.abort).toHaveBeenCalledOnce();
  });

  it('still trips on five other transient provider errors (only provider_rate_limited is exempt)', () => {
    const run = runAgent();
    for (let index = 0; index < 5; index++) run.result(PROVIDER_ERROR);
    expect(run.tripped()).toBe(true);
  });

  it('still trips on five unclassified failures', () => {
    const run = runAgent();
    for (let index = 0; index < 5; index++) run.result(HARD_FAILURE);
    expect(run.tripped()).toBe(true);
  });
});
