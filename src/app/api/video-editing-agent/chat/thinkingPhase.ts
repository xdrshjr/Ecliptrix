/**
 * thinkingPhase.ts — 从 chat/route.ts 逐字迁出的思考阶段（buildThinkingPrompt /
 * performThinkingPhase），接线思考输出预算、随预算缩放的超时与结构化失败归因日志。
 * 设计基线：docs/plans/thinking-phase-output-budget/spec.md（§3.4）
 *
 * 迁移说明：本文件的函数体与 route.ts:50-172 逐字一致，仅改三处——
 *   1) 预算由 budgetThinkingMessages(…, { model, override }) 推导；
 *   2) 墙钟超时由 thinkingTimeoutMs(budget.maxTokens) 推导，abort 原因为 TimeoutError；
 *   3) 失败日志在保留原前缀的前提下追加 cause=/maxTokens=/desired= 等字段。
 * 不重构、不拆函数，避免行为漂移。
 */

import { budgetThinkingMessages } from '@/lib/video-editing-agent/modelContextBudget';
import {
  classifyThinkingFailure,
  parseThinkingOverride,
  thinkingTimeoutMs,
} from '@/lib/video-editing-agent/thinkingBudget';
import { streamLlmChat, type LlmApiType } from '@/lib/llm/streamLlmChat';
import { combineSignals } from '@/lib/video-editing-agent/abortSignals';
import {
  appendEditorContext,
  type EditorContextPayload,
} from '@/lib/video-editing-agent/editorContextPrompt';
import type { SSEEvent } from '@/lib/video-editing-agent/types';
import type { ChatMessage, TimelineState, MaterialItem } from '@/types';

const THINKING_HEARTBEAT_INTERVAL = 15_000;

export interface ThinkingPhaseConfig {
  apiUrl: string;
  apiKey: string;
  model: string;
  providerType?: string;
  apiType: LlmApiType;
}

/** 与现 route.ts:50-87 逐字一致，不改提示词（含「no more than 300 characters」）。 */
export function buildThinkingPrompt(
  userMessage: string,
  timelineState: TimelineState | null,
  materials: MaterialItem[],
  editorContext: EditorContextPayload | null = null,
): string {
  const trackSummary = timelineState?.tracks?.map(t => {
    const itemCount = t.items?.length ?? 0;
    return `${t.name} (${t.type}): ${itemCount} clips`;
  }).join('\n') ?? 'No tracks';

  const materialSummary = materials.length > 0
    ? materials.slice(0, 20).map(m => `- ${m.name} (${m.type}, ${m.format}${m.duration ? `, ${m.duration.toFixed(1)}s` : ''})`).join('\n')
    : 'No materials';

  const totalDuration = timelineState?.totalDuration ?? 0;

  const prompt = `You are a professional video editing assistant. Before executing the user's editing task, analyze the request and plan the execution approach.

## Current Project State
- Timeline tracks:
${trackSummary}
- Materials library:
${materialSummary}
- Total duration: ${totalDuration.toFixed(1)}s

## User Request
${userMessage}

## Please Consider
1. What is the user's goal?
2. How many steps are needed? Which tools for each step?
3. Are there any constraints to be aware of?

Output your analysis concisely in bullet points, no more than 300 characters.`;
  // R2 §3.12: the selected segment follows the timeline state; absent → unchanged.
  return appendEditorContext(prompt, editorContext, `- Total duration: ${totalDuration.toFixed(1)}s`);
}

/** 让思考阶段的超时 abort 以 TimeoutError 作为 reason，
 *  streamLlmChat.ts:85 据此产出 LLM_TIMEOUT 而不是 LLM_CANCELLED。 */
function thinkingTimeoutReason(): Error {
  return typeof DOMException === 'function'
    ? new DOMException('thinking_timeout', 'TimeoutError')
    : Object.assign(new Error('thinking_timeout'), { name: 'TimeoutError' });
}

export async function performThinkingPhase(
  send: (data: SSEEvent | string) => void,
  encoder: TextEncoder,
  controller: ReadableStreamDefaultController,
  userMessage: string,
  conversationHistory: ChatMessage[],
  timelineState: TimelineState | null,
  materials: MaterialItem[],
  config: ThinkingPhaseConfig,
  signal: AbortSignal,
  editorContext: EditorContextPayload | null = null,
  // v2 R-V2-04：兜底默认与 agent.ts 被替代的硬编码 128000 持平；
  // 实际值优先来自后端 web_research.context_window_tokens 设置。
  contextWindowTokens = 128000,
): Promise<void> {
  let thinkingHeartbeatId: ReturnType<typeof setInterval> | null = null;

  try {
    send({ type: 'thinking_start' });

    thinkingHeartbeatId = setInterval(() => {
      try {
        controller.enqueue(encoder.encode(': heartbeat\n\n'));
      } catch {
        if (thinkingHeartbeatId !== null) {
          clearInterval(thinkingHeartbeatId);
          thinkingHeartbeatId = null;
        }
      }
    }, THINKING_HEARTBEAT_INTERVAL);

    const recentHistory = conversationHistory.slice(-6, -1);
    const thinkingPrompt = buildThinkingPrompt(userMessage, timelineState, materials, editorContext);
    const budget = budgetThinkingMessages(
      [
        { role: 'system', content: thinkingPrompt },
        ...recentHistory.map(m => ({ role: m.role, content: m.content })),
        { role: 'user', content: userMessage },
      ],
      contextWindowTokens,
      {
        model: config.model,
        override: parseThinkingOverride(process.env.THINKING_PHASE_MAX_TOKENS),
      },
    );

    const thinkingController = new AbortController();
    const timeoutId = setTimeout(
      () => thinkingController.abort(thinkingTimeoutReason()),
      thinkingTimeoutMs(budget.maxTokens),
    );

    // 复用既有 abortSignals.combineSignals（d4e22734 新增）：引用去重 +
    // AbortSignal.any 特性检测 + 旧运行时回退分支成对清理监听，不再手写 any 强转。
    // cleanups 仅在无 AbortSignal.any 的回退分支被写入，流结束后统一移除监听。
    const signalCleanups: Array<() => void> = [];
    const combinedSignal = combineSignals([thinkingController.signal, signal], signalCleanups);

    let answerChars = 0;
    let reasoningChars = 0;

    try {
      for await (const event of streamLlmChat({
        config: {
          apiUrl: config.apiUrl,
          apiKey: config.apiKey,
          model: config.model,
          apiType: config.apiType,
        },
        messages: budget.messages,
        maxTokens: budget.maxTokens,
        signal: combinedSignal,
      })) {
        if (event.kind === 'error') {
          const cause = classifyThinkingFailure(event.code ?? event.message, budget);
          // 前缀 '[ThinkingPhase] LLM call failed:' 保持原样（既有日志检索依赖它），
          // 追加字段让「模型真的截断」与「上限被压小」在日志里可区分。
          console.warn(
            '[ThinkingPhase] LLM call failed:',
            event.status,
            event.message,
            `cause=${cause} maxTokens=${budget.maxTokens} desired=${budget.desired}` +
            ` window=${budget.windowTokens} constrainedBy=${budget.constrainedBy}` +
            ` reasoning=${budget.reasoning} model=${config.model}` +
            ` answerChars=${answerChars} reasoningChars=${reasoningChars}`,
          );
          break;
        }
        if (event.kind === 'content') {
          answerChars += event.text.length;
          send({ type: 'thinking_delta', content: event.text });
        } else if (event.kind === 'reasoning') {
          // 推理通道的思考正文仍不展示给用户，只计数用于诊断。
          reasoningChars += event.text.length;
        }
      }
    } finally {
      clearTimeout(timeoutId);
      for (const cleanup of signalCleanups.splice(0)) {
        try { cleanup(); } catch { /* cleanup must not throw */ }
      }
    }

    send({ type: 'thinking_end' });
  } catch (error) {
    console.warn('[ThinkingPhase] Error (continuing to execution):', error);
    try { send({ type: 'thinking_end' }); } catch { /* already closed */ }
  } finally {
    if (thinkingHeartbeatId !== null) {
      clearInterval(thinkingHeartbeatId);
    }
  }
}
