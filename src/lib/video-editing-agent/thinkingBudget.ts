/**
 * thinkingBudget.ts — 思考阶段输出预算、超时推导与失败归因的纯函数。
 * 设计基线：docs/plans/thinking-phase-output-budget/spec.md
 * 不读取 process.env，不做 I/O；环境变量由调用方解析后传入。
 */

/** 普通模型：思考提示词要求「<=300 字符」，2048 留了约 6 倍余量（旧值 800）。 */
export const THINKING_DEFAULT_OUTPUT_TOKENS = 2048;
/** 推理型模型：思考 token 与答案共享输出上限，给到与主循环相同的 4096。 */
export const THINKING_REASONING_OUTPUT_TOKENS = 4096;
/** 硬上限：与 budgetModelContext 在 128k 窗口下的 4096 上限一致。 */
export const THINKING_OUTPUT_CAP = 4096;
/** 极小窗口下的下限：宁可压缩输入，也不再退化成 800 以下。 */
export const THINKING_OUTPUT_FLOOR = 512;

/** 与 budgetModelContext 相同的输入保留区（原 2048 字面量）。 */
export const THINKING_INPUT_RESERVE_TOKENS = 2048;

const REASONING_MODEL_PATTERNS: readonly RegExp[] = [
  /deepseek[-_ ]?r\d/i,                 // deepseek-r1, deepseek-r1-distill-qwen
  /deepseek[-_ ]?reasoner/i,
  /deepseek[-_ ]?flash/i,               // deepseek-flash: outputs reasoning, shares output cap
  /reasoner/i,
  /qwq/i,
  /thinking/i,                          // kimi-k2-thinking, qwen3-*-thinking, claude-*-thinking
  /glm[-_ ]?z1/i,
  /minimax[-_ ]?m1/i,
  /qwen3/i,
  /(?:^|[-_/])o[1-4](?:$|[-_./])/i,     // o1, o3, o3-mini, o4-mini
  /gpt[-_ ]?5/i,
];

export function isReasoningModel(model?: string): boolean {
  if (!model) return false;
  return REASONING_MODEL_PATTERNS.some(pattern => pattern.test(model));
}

export interface ThinkingOutputBudget {
  /** 最终发给上游的 max_tokens：永远在 [FLOOR, CAP] 内。 */
  maxTokens: number;
  /**
   * 模型能力目标值：普通 2048 / 推理 4096。**不受 override 影响**——
   * override 是运维强制压低/抬高上限，不是模型能力。
   * classifyThinkingFailure 用 `maxTokens < desired` 区分「上限被压小」与「模型真的截断」。
   */
  desired: number;
  /** 是否识别为推理型模型。 */
  reasoning: boolean;
  /** 实际使用的窗口（无效值归一为 128000）。 */
  windowTokens: number;
  /** 限制来源：'window' = 被 floor(window/8) 封顶；'override' = 环境变量；'none'。 */
  constrainedBy: 'none' | 'window' | 'override';
}

export function resolveThinkingOutputBudget(params: {
  windowTokens: number;
  model?: string;
  override?: number;
}): ThinkingOutputBudget {
  const windowTokens =
    Number.isFinite(params.windowTokens) && params.windowTokens > 0
      ? Math.floor(params.windowTokens)
      : 128000;
  const reasoning = isReasoningModel(params.model);
  const desired = reasoning ? THINKING_REASONING_OUTPUT_TOKENS : THINKING_DEFAULT_OUTPUT_TOKENS;
  const overrideValid = params.override !== undefined &&
    params.override >= THINKING_OUTPUT_FLOOR &&
    params.override <= THINKING_OUTPUT_CAP;
  // override 只是上限，不抬高模型目标值（T4）：与 desired 取小，desired / maxTokens 均 ≤ CAP。
  const target = overrideValid ? Math.min(params.override!, desired) : desired;
  const windowCap = Math.max(THINKING_OUTPUT_FLOOR, Math.floor(windowTokens / 8));
  const maxTokens = Math.min(target, windowCap, THINKING_OUTPUT_CAP);
  // 归因优先级：真正压低 maxTokens 的那一层才是 constrainedBy。
  const constrainedBy: ThinkingOutputBudget['constrainedBy'] =
    maxTokens < target ? 'window'
      : overrideValid && maxTokens < desired ? 'override'
        : 'none';
  return { maxTokens, desired, reasoning, windowTokens, constrainedBy };
}

/** 解析 `THINKING_PHASE_MAX_TOKENS`：只接受 [FLOOR, CAP] 的整数，其余一律 undefined。 */
export function parseThinkingOverride(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const value = Number(raw.trim());
  return Number.isSafeInteger(value) &&
    value >= THINKING_OUTPUT_FLOOR && value <= THINKING_OUTPUT_CAP
    ? value : undefined;
}

export const THINKING_TIMEOUT_BASE_MS = 30_000;
export const THINKING_TIMEOUT_PER_1K_TOKENS_MS = 15_000;

/** 预算越大，允许的思考墙钟越长：2048→75s，4096→105s，512→45s。 */
export function thinkingTimeoutMs(maxTokens: number): number {
  const safe = Number.isFinite(maxTokens) && maxTokens > 0
    ? maxTokens : THINKING_DEFAULT_OUTPUT_TOKENS;
  return THINKING_TIMEOUT_BASE_MS + Math.ceil(safe / 1000) * THINKING_TIMEOUT_PER_1K_TOKENS_MS;
}

export type ThinkingFailureCause = 'model_truncated' | 'cap_too_small' | 'timeout' | 'other';

/**
 * 截断归因：maxTokens 小于模型能力目标值 desired（desired 恒为 2048 普通 / 4096 推理，
 * 不受 override 影响），说明是上限被窗口或 env 覆盖压小 → cap_too_small；
 * 相等则说明模型真的把宽裕上限用光了 → model_truncated。
 */
export function classifyThinkingFailure(
  code: string | undefined,
  budget: Pick<ThinkingOutputBudget, 'maxTokens' | 'desired'>,
): ThinkingFailureCause {
  if (code === 'LLM_OUTPUT_TRUNCATED') {
    return budget.maxTokens < budget.desired ? 'cap_too_small' : 'model_truncated';
  }
  if (code === 'LLM_TIMEOUT') return 'timeout';
  return 'other';
}
