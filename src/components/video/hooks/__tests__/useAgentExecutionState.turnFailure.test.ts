/**
 * useAgentExecutionState — 熔断/终态 SSE `error` 事件的回合终态分类
 * （docs/plans/circuit-breaker-turn-outcome/spec.md §7.2 (1) / AC-1 / AC-5 / AC-6）。
 *
 * 协议约定：收到过服务端 SSE `error` 的一次执行，即使流随后以 onComplete 正常收尾，
 * 终态也必须是 `error`（且 `error` 字段保持 null，错误文案已在助手消息正文里）。
 * 同时钉住三点清零：startExecution / onRestart / resetState。
 */
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SSEStreamManagerConfig } from '@/lib/video-editing-agent/SSEStreamManager';
import { useAgentExecutionState } from '../useAgentExecutionState';

const stream = vi.hoisted(() => ({
  config: null as SSEStreamManagerConfig | null,
  manager: null as { isRunning: boolean } | null,
}));
vi.mock('@/lib/video-editing-agent/SSEStreamManager', () => ({
  SSEStreamManager: class {
    isRunning = true;
    constructor(config: SSEStreamManagerConfig) {
      stream.config = config;
      stream.manager = this;
    }
    start() { return new Promise<void>(() => undefined); }
    cancel() { this.isRunning = false; }
  },
}));

afterEach(cleanup);

const TOOL_FAILURES = {
  type: 'error' as const,
  code: 'tool_failures' as const,
  message: '连续 5 次工具调用失败，已停止。请查看失败步骤的具体原因。',
};

describe('SSE error 事件决定回合终态', () => {
  it('error 事件本身不终结执行，随后的 onComplete 把终态置为 error 且 error 为 null', async () => {
    const { result } = renderHook(() => useAgentExecutionState());
    act(() => result.current.startExecution({ body: {} }));
    act(() => stream.config!.onEvent(TOOL_FAILURES));
    expect(result.current.getStatusNow()).toBe('executing');
    await act(async () => stream.config!.onComplete());
    expect(result.current.state.status).toBe('error');
    expect(result.current.state.error).toBeNull();
  });

  it('无 error 事件的流正常收尾仍为 completed（对照）', async () => {
    const { result } = renderHook(() => useAgentExecutionState());
    act(() => result.current.startExecution({ body: {} }));
    await act(async () => stream.config!.onComplete());
    expect(result.current.state.status).toBe('completed');
  });

  it('error 之后再来事件不会清掉失败标记', async () => {
    const { result } = renderHook(() => useAgentExecutionState());
    act(() => result.current.startExecution({ body: {} }));
    act(() => stream.config!.onEvent(TOOL_FAILURES));
    act(() => stream.config!.onEvent({ type: 'thinking_start' }));
    expect(result.current.state.isThinking).toBe(true);
    await act(async () => stream.config!.onComplete());
    expect(result.current.state.status).toBe('error');
  });

  it('onRestart（重连重跑）清零失败标记，新尝试正常收尾为 completed', async () => {
    const onRestart = vi.fn();
    const { result } = renderHook(() => useAgentExecutionState());
    act(() => result.current.startExecution({ body: {}, onRestart }));
    act(() => stream.config!.onEvent(TOOL_FAILURES));
    act(() => stream.config!.onRestart?.(1));
    expect(onRestart).toHaveBeenCalledOnce();
    await act(async () => stream.config!.onComplete());
    expect(result.current.state.status).toBe('completed');
  });

  it('resetState 同步清零失败标记，随后 onComplete 不继承旧 error', async () => {
    const { result } = renderHook(() => useAgentExecutionState());
    act(() => result.current.startExecution({ body: {} }));
    act(() => stream.config!.onEvent(TOOL_FAILURES));
    act(() => result.current.resetState());
    expect(result.current.getStatusNow()).toBe('idle');
    await act(async () => stream.config!.onComplete());
    expect(result.current.state.status).not.toBe('error');
  });

  it('新一次 startExecution 清零失败标记（上一次 error 不污染新执行）', async () => {
    const { result } = renderHook(() => useAgentExecutionState());
    act(() => result.current.startExecution({ body: {} }));
    act(() => stream.config!.onEvent(TOOL_FAILURES));
    await act(async () => stream.config!.onComplete());
    expect(result.current.state.status).toBe('error');
    stream.manager!.isRunning = false; // 真实 manager 在流结束后不再 isRunning

    act(() => result.current.startExecution({ body: {} }));
    await act(async () => stream.config!.onComplete());
    expect(result.current.state.status).toBe('completed');
  });
});
