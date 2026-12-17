import { describe, expect, it } from 'vitest';
import {
  classifyThinkingFailure,
  isReasoningModel,
  parseThinkingOverride,
  resolveThinkingOutputBudget,
  THINKING_OUTPUT_CAP,
  thinkingTimeoutMs,
} from '../thinkingBudget';

describe('thinkingBudget（思考阶段输出预算纯函数）', () => {
  // T1：普通模型 128k 窗口 → 2048，明确不再是旧值 800。
  it('T1 普通模型 128k 窗口输出上限为 2048（不是 800）', () => {
    const budget = resolveThinkingOutputBudget({ windowTokens: 128000, model: 'gpt-4o' });
    expect(budget).toMatchObject({
      maxTokens: 2048,
      desired: 2048,
      reasoning: false,
      constrainedBy: 'none',
    });
    expect(budget.maxTokens).not.toBe(800);
  });

  // T2：推理模型识别（it.each）。
  it.each([
    'deepseek-reasoner',
    'deepseek-r1-0528',
    'deepseek-flash',
    'o3-mini',
    'kimi-k2-thinking',
    'qwq-32b',
    'gpt-5',
    'Qwen3-235B',
  ])('T2 推理模型 %s 识别为推理模型且 128k 下 maxTokens=4096', model => {
    expect(isReasoningModel(model)).toBe(true);
    expect(resolveThinkingOutputBudget({ windowTokens: 128000, model }))
      .toMatchObject({ maxTokens: 4096, desired: 4096, reasoning: true, constrainedBy: 'none' });
  });

  // T3：窗口封顶。
  it('T3 16384 窗口下普通 2048/none，推理 2048/desired=4096/window', () => {
    expect(resolveThinkingOutputBudget({ windowTokens: 16384, model: 'gpt-4o' }))
      .toMatchObject({ maxTokens: 2048, desired: 2048, constrainedBy: 'none' });
    expect(resolveThinkingOutputBudget({ windowTokens: 16384, model: 'deepseek-reasoner' }))
      .toMatchObject({ maxTokens: 2048, desired: 4096, constrainedBy: 'window' });
  });

  // T4：override 只改 maxTokens/constrainedBy，不改 desired（RV-01）。
  it('T4 override 生效但不改 desired；越界被忽略；窗口优先', () => {
    expect(resolveThinkingOutputBudget({ windowTokens: 128000, model: 'gpt-4o', override: 1024 }))
      .toMatchObject({ maxTokens: 1024, desired: 2048, constrainedBy: 'override' });
    expect(resolveThinkingOutputBudget({ windowTokens: 128000, model: 'deepseek-reasoner', override: 1024 }))
      .toMatchObject({ maxTokens: 1024, desired: 4096, constrainedBy: 'override' });
    // override 只是上限，不抬高模型目标值
    expect(resolveThinkingOutputBudget({ windowTokens: 128000, model: 'gpt-4o', override: 4096 }))
      .toMatchObject({ maxTokens: 2048, desired: 2048, constrainedBy: 'none' });
    // 越界/非法被忽略
    expect(resolveThinkingOutputBudget({ windowTokens: 128000, model: 'gpt-4o', override: 99999 }))
      .toMatchObject({ constrainedBy: 'none' });
    expect(resolveThinkingOutputBudget({ windowTokens: 128000, model: 'gpt-4o', override: 1 }))
      .toMatchObject({ constrainedBy: 'none' });
    // 窗口优先于 override
    expect(resolveThinkingOutputBudget({ windowTokens: 16384, model: 'deepseek-reasoner', override: 4096 }))
      .toMatchObject({ maxTokens: 2048, desired: 4096, constrainedBy: 'window' });
  });

  // T5：极小窗口只测 resolveThinkingOutputBudget（budgetThinkingMessages 在此窗口会抛错）。
  it('T5 极小窗口 512 时 maxTokens 落在地板 512 并标 window', () => {
    expect(resolveThinkingOutputBudget({ windowTokens: 512, model: 'gpt-4o' }))
      .toMatchObject({ maxTokens: 512, constrainedBy: 'window' });
  });

  // T6：超大窗口不得越过硬上限。
  it('T6 1048576 窗口推理模型封顶在 THINKING_OUTPUT_CAP', () => {
    expect(resolveThinkingOutputBudget({ windowTokens: 1048576, model: 'deepseek-reasoner' }).maxTokens)
      .toBe(THINKING_OUTPUT_CAP);
    expect(THINKING_OUTPUT_CAP).toBe(4096);
  });

  // T7：超时随预算缩放。
  it('T7 thinkingTimeoutMs 随预算缩放，非法入参回落默认', () => {
    expect(thinkingTimeoutMs(2048)).toBe(75_000);
    expect(thinkingTimeoutMs(4096)).toBe(105_000);
    expect(thinkingTimeoutMs(512)).toBe(45_000);
    expect(thinkingTimeoutMs(0)).toBe(75_000);
    expect(thinkingTimeoutMs(Number.NaN)).toBe(75_000);
  });

  // T8：截断归因 + override 解析。
  it('T8 classifyThinkingFailure 区分 cap_too_small 与 model_truncated；parseThinkingOverride 合法值', () => {
    expect(classifyThinkingFailure('LLM_OUTPUT_TRUNCATED', { maxTokens: 2048, desired: 4096 }))
      .toBe('cap_too_small');
    expect(classifyThinkingFailure('LLM_OUTPUT_TRUNCATED', { maxTokens: 4096, desired: 4096 }))
      .toBe('model_truncated');
    expect(classifyThinkingFailure('LLM_OUTPUT_TRUNCATED', { maxTokens: 1024, desired: 2048 }))
      .toBe('cap_too_small');
    expect(classifyThinkingFailure('LLM_TIMEOUT', { maxTokens: 4096, desired: 4096 })).toBe('timeout');
    expect(classifyThinkingFailure('LLM_NETWORK_ERROR', { maxTokens: 4096, desired: 4096 })).toBe('other');
    expect(parseThinkingOverride('2048')).toBe(2048);
    expect(parseThinkingOverride(' 4096 ')).toBe(4096);
    expect(parseThinkingOverride('abc')).toBeUndefined();
    expect(parseThinkingOverride('100')).toBeUndefined();
    expect(parseThinkingOverride('99999')).toBeUndefined();
    expect(parseThinkingOverride(undefined)).toBeUndefined();
  });
});
