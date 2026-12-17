/**
 * useAgentExecution — 熔断（tool_failures）回合的终态与 YOLO 自动续跑否决
 * （docs/plans/circuit-breaker-turn-outcome/spec.md §7.2 (2) / AC-1 / AC-2 / AC-3 / AC-5）。
 *
 * 熔断发过 SSE `error` 事件后，即使流正常收尾：
 *   executionState.status === 'error'  （不是 completed）
 *   lastTurnEnd.reason === 'error'      （followUpSent === false）
 *   shouldAutoContinue(...) === false   （YOLO 不发 YOLO_CONTINUE_PROMPT）
 * 对照组：无 error 事件的回合仍为 completed。
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useCallback, useState } from 'react';
import type { ChatMessage, Conversation, TimelineState } from '@/types';
import type { AgentPlan } from '@/types/agentToolkit';
import type { SSEStreamManagerConfig } from '@/lib/video-editing-agent/SSEStreamManager';
import { createDefaultAgentTimelineState } from '@/lib/video-editing-agent/defaultTimeline';
import { shouldAutoContinue } from '@/lib/video-editing-agent/yoloAutonomy';
import { useAgentExecution } from '../useAgentExecution';

const streams = vi.hoisted(() => ({
  managers: [] as Array<{ config: SSEStreamManagerConfig; isRunning: boolean }>,
}));

vi.mock('@/lib/video-editing-agent/SSEStreamManager', () => ({
  SSEStreamManager: class {
    readonly config: SSEStreamManagerConfig;
    isRunning = false;
    constructor(config: SSEStreamManagerConfig) {
      this.config = config;
      streams.managers.push(this);
    }
    start(): Promise<void> {
      this.isRunning = true;
      return new Promise<void>(() => undefined);
    }
    cancel(): void {
      this.isRunning = false;
    }
  },
}));

vi.mock('@/contexts/LocaleContext', async () => {
  const { getTranslations } = await import('@/lib/i18n');
  const t = getTranslations('en');
  return { useLocale: () => ({ locale: 'en', setLocale: () => undefined, t }) };
});

const OPEN_PLAN: AgentPlan = {
  planId: 'p1',
  steps: [
    { index: 0, title: '写脚本', status: 'completed' },
    { index: 1, title: '生成配音', status: 'pending' },
  ],
  activeStep: 1,
  doneCount: 1,
  total: 2,
};

function renderAgent(initial: { yolo?: boolean } = {}) {
  const writes: ChatMessage[][] = [];
  const hook = renderHook((props: { yolo?: boolean }) => {
    const [timelineState, setTimelineState] = useState<TimelineState | null>(
      () => createDefaultAgentTimelineState());
    const [conversations, setConversations] = useState<Conversation[]>(() => [{
      id: 'c1', title: 'Chat', messages: [], createdAt: new Date(0), updatedAt: new Date(0),
    }]);
    const updateConversationMessages = useCallback(
      (conversationId: string, messages: ChatMessage[]) => {
        writes.push(messages);
        setConversations(previous =>
          previous.map(c => (c.id === conversationId ? { ...c, messages } : c)));
      },
      [],
    );
    const agent = useAgentExecution({
      conversations, updateConversationMessages, activeConversationId: 'c1',
      timelineState, setTimelineState, materials: [],
      agentMode: true, setAgentMode: () => undefined,
      yolo: props.yolo,
    });
    return { agent };
  }, { initialProps: initial });
  return { ...hook, writes };
}

async function startTurn(result: ReturnType<typeof renderAgent>['result']) {
  await act(async () => {
    await result.current.agent.sendAgentMessage('做一条 60 秒资讯视频');
  });
  return streams.managers[streams.managers.length - 1];
}

function completeStream(stream: { config: SSEStreamManagerConfig; isRunning: boolean }) {
  stream.config.onComplete();
  stream.isRunning = false;
}

beforeEach(() => {
  streams.managers.length = 0;
  vi.useFakeTimers({
    toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'Date'],
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useAgentExecution — 熔断回合终态', () => {
  it('熔断发过 error 事件后，回合终态是 error 且 YOLO 不自动续跑', async () => {
    const { result } = renderAgent({ yolo: true });
    const stream = await startTurn(result);

    await act(async () => {
      stream.config.onEvent({
        type: 'error', code: 'tool_failures',
        message: '连续 5 次工具调用失败，已停止。请查看失败步骤的具体原因。',
      });
      completeStream(stream);
      await vi.advanceTimersByTimeAsync(50);
    });

    expect({
      status: result.current.agent.executionState.status,
      reason: result.current.agent.lastTurnEnd?.reason,
      followUpSent: result.current.agent.lastTurnEnd?.followUpSent,
      autoContinue: shouldAutoContinue({
        lastTurnEnd: result.current.agent.lastTurnEnd,
        plan: OPEN_PLAN, continueCount: 0, activeConversationId: 'c1',
      }),
    }).toEqual({ status: 'error', reason: 'error', followUpSent: false, autoContinue: false });
  });

  it('无 error 事件的回合仍为 completed（对照）', async () => {
    const { result } = renderAgent({ yolo: true });
    const stream = await startTurn(result);

    await act(async () => {
      completeStream(stream);
      await vi.advanceTimersByTimeAsync(50);
    });

    expect(result.current.agent.executionState.status).toBe('completed');
    expect(result.current.agent.lastTurnEnd?.reason).toBe('completed');
  });
});
