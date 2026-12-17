/** @vitest-environment node */

/**
 * systemPromptTail 纯函数单测（T1–T11、T5b）。
 *
 * 设计基线：docs/plans/l0-system-prompt-tail-budget/spec.md v2 §7.2。
 * 运行：`npx vitest run --environment node src/lib/video-editing-agent/__tests__/systemPromptTail.test.ts`
 */

import { describe, expect, it } from 'vitest';
import {
  TAIL_SCRIPT_COMPACT_HEADER, TAIL_SCRIPT_IDS_HEADER,
  TAIL_SCRIPT_NOTICE, TAIL_SCRIPT_PREVIEW_CHARS, TAIL_SCRIPT_TITLE_CHARS,
  TAIL_SCRIPT_IDS_TITLE_CHARS,
  TAIL_EXPLORED_FULL_HEAD, TAIL_EXPLORED_FULL_TAIL,
  TAIL_EXPLORED_COMPACT_HEAD, TAIL_EXPLORED_COMPACT_TAIL,
  assembleL0SystemPrompt, assembleSystemPromptTail, fitExploredTail, fitScriptTail,
  formatGoalTail, formatTailLogFields,
} from '../systemPromptTail';
import { L0_PROMPT_CHAR_CEILING } from '../systemPrompt';
import { formatScriptSegments, type ScriptSegmentSnapshot } from '../editorContextPrompt';
import { createToolRegistry } from '../tools/index';
import type { CategoryId } from '../registry';
import type { EditingGoal } from '@/types/agentToolkit';
import {
  MAX_BASE_MEMORY, MAX_BASE_PLAN, MAX_INDEX, MAX_TAIL_EXPLORED_CATEGORIES,
  MAX_TAIL_GOAL, MAX_TAIL_SCRIPT_SEGMENTS, TIMELINE_STATE, legacyTail, makeContext,
  renderWorstCasePrompt,
} from './fixtures/promptBudget';

const CATS3 = ['script_tools', 'tts_tools', 'review_tools'] as CategoryId[];

function goalOf(overrides: Partial<EditingGoal> = {}): EditingGoal {
  return {
    taskId: 'task-1',
    sourceMessageId: 'c0ffee00-1111-2222-3333-444455556666',
    targetDurationSeconds: 180,
    fps: 30,
    commitments: ['editing', 'bgm', 'export', 'inspection'],
    ...overrides,
  };
}

function segOf(overrides: Partial<ScriptSegmentSnapshot> = {}): ScriptSegmentSnapshot {
  return {
    id: '段落-A',
    title: '清晨',
    narrationText: '清晨的阳光照亮山谷。 鸟儿开始歌唱。',
    sentences: [{ id: 's1', text: '清晨的阳光照亮山谷。' }, { id: 's2', text: '鸟儿开始歌唱。' }],
    ...overrides,
  };
}

/** 找到能产出指定档位的最小 room，返回该档结果（确定性、与具体长度无关）。 */
function findTier(
  segments: readonly ScriptSegmentSnapshot[],
  tier: 'compact' | 'ids' | 'notice',
): { text: string; tier: string } {
  const full = formatScriptSegments(segments).length;
  for (let room = full; room >= 0; room--) {
    const out = fitScriptTail(segments, room);
    if (out.tier === tier) return out;
  }
  throw new Error(`tier never reached: ${tier}`);
}

/** 旧探索提示模板（逐字节原文，供字节等价对照）。 */
function legacyExplored(categories: string[]): string {
  if (!categories.length) return '';
  return '\n## 已加载的高级工具（历史提示）\n'
    + categories.slice(-2).join(', ')
    + '：仅供回顾。历史不恢复工具授权；非核心工具须先 explore_tools 再在下一响应调用。';
}

/** 旧 goal 模板（逐字节原文）。 */
function legacyGoal(goal: EditingGoal): string {
  return `\n## 本任务验收目标\n用户消息 ${goal.sourceMessageId}：`
    + `${goal.targetDurationSeconds} 秒；${goal.fps}fps，容差一帧。`
    + `承诺：${goal.commitments.join(', ')}。仅用户新要求可修改，未兑现项保留 blocked。`;
}

describe('T1 无尾段', () => {
  it('空输入时 tail 为空串且三 tier 全 none、不截断', () => {
    const base = '基础提示词';
    const out = assembleSystemPromptTail({
      base, scriptSegments: [], exploredCategories: [], goal: undefined,
    });
    expect(out.tail).toBe('');
    expect(out.totalChars).toBe(base.length);
    expect(out.truncated).toBe(false);
    expect(out.scriptTier).toBe('none');
    expect(out.exploredTier).toBe('none');
    expect(out.goalTier).toBe('none');
    expect(out.room).toBe(L0_PROMPT_CHAR_CEILING - base.length);
  });
});

describe('T2 全量可容时逐字节等价', () => {
  it('1 小段脚本 + 1 类别 + goal 时 tail 与旧拼法逐字节相同且三 tier 均 full', () => {
    const segs = [segOf()];
    const goal = goalOf();
    const base = renderWorstCasePrompt();
    const out = assembleSystemPromptTail({
      base, scriptSegments: segs,
      exploredCategories: ['script_tools'] as CategoryId[], goal,
    });
    const expected = legacyTail({
      script: formatScriptSegments(segs),
      explored: legacyExplored(['script_tools']),
      goal: legacyGoal(goal),
    });
    expect(out.tail).toBe(expected);
    expect(out.truncated).toBe(false);
    expect(out.scriptTier).toBe('full');
    expect(out.exploredTier).toBe('full');
    expect(out.goalTier).toBe('full');
  });
});

describe('T3 渲染顺序 ≠ 分配优先级', () => {
  it('放得下时渲染顺序为 script → explored → goal', () => {
    const out = assembleSystemPromptTail({
      base: 'b', scriptSegments: [segOf()],
      exploredCategories: ['script_tools'] as CategoryId[], goal: goalOf(),
    });
    const iScript = out.tail.indexOf('脚本段落');
    const iExplored = out.tail.indexOf('已加载的高级工具');
    const iGoal = out.tail.indexOf('本任务验收目标');
    expect(iScript).toBeGreaterThanOrEqual(0);
    expect(iExplored).toBeGreaterThan(iScript);
    expect(iGoal).toBeGreaterThan(iExplored);
  });

  it('截断时 goal 仍取 full、script 被降级（goal 先分配）', () => {
    const base = 'x'.repeat(L0_PROMPT_CHAR_CEILING - 150);
    const out = assembleSystemPromptTail({
      base, scriptSegments: MAX_TAIL_SCRIPT_SEGMENTS,
      exploredCategories: CATS3, goal: goalOf(),
    });
    expect(out.goalTier).toBe('full');
    expect(out.scriptTier).not.toBe('full');
    expect(out.truncated).toBe(true);
    expect(out.totalChars).toBeLessThanOrEqual(L0_PROMPT_CHAR_CEILING);
  });
});

describe('T4 复现场景（满索引最坏 base + 12 段脚本 + 3 类别 + goal）', () => {
  it('旧拼法会越界，新装配 ≤ 19800 且 goal 保 full', () => {
    const base = renderWorstCasePrompt(MAX_INDEX);
    const goal = MAX_TAIL_GOAL;
    const legacy = base + formatScriptSegments(MAX_TAIL_SCRIPT_SEGMENTS)
      + legacyExplored(MAX_TAIL_EXPLORED_CATEGORIES) + legacyGoal(goal);
    expect(legacy.length).toBeGreaterThan(L0_PROMPT_CHAR_CEILING);

    const out = assembleSystemPromptTail({
      base, scriptSegments: MAX_TAIL_SCRIPT_SEGMENTS,
      exploredCategories: MAX_TAIL_EXPLORED_CATEGORIES, goal,
    });
    expect(out.totalChars).toBeLessThanOrEqual(L0_PROMPT_CHAR_CEILING);
    expect(out.goalTier).toBe('full');
    expect(['compact', 'ids', 'notice']).toContain(out.scriptTier);
    expect(out.truncated).toBe(true);
    expect(out.tail).toContain('get_video_script');
  });
});

describe('T5 脚本阶梯每档', () => {
  it('随 room 收紧依次走 full → compact → ids → notice → none，且每档 text.length ≤ room', () => {
    const segs = [segOf(), segOf({ id: '段落-B', title: '正午' })];
    const fullLen = formatScriptSegments(segs).length;
    const full = fitScriptTail(segs, fullLen);
    expect(full.tier).toBe('full');
    expect(full.text).toBe(formatScriptSegments(segs));

    const room = fullLen - 1;
    const compact = fitScriptTail(segs, room);
    expect(compact.tier).toBe('compact');
    expect(compact.text.length).toBeLessThanOrEqual(room);
    expect(compact.text.startsWith(TAIL_SCRIPT_COMPACT_HEADER)).toBe(true);
    for (const line of compact.text.slice(TAIL_SCRIPT_COMPACT_HEADER.length).split('\n')
      .filter(l => l.startsWith('- '))) {
      expect(line.startsWith('- 段落-')).toBe(true);
    }

    const idsRoom = TAIL_SCRIPT_COMPACT_HEADER.length + 10;
    const ids = fitScriptTail(segs, idsRoom);
    expect(ids.tier).toBe('ids');
    expect(ids.text.startsWith(TAIL_SCRIPT_IDS_HEADER)).toBe(true);
    expect(ids.text.length).toBeLessThanOrEqual(idsRoom);

    const notice = fitScriptTail(segs, TAIL_SCRIPT_NOTICE.length);
    expect(notice.tier).toBe('notice');
    expect(notice.text).toBe(TAIL_SCRIPT_NOTICE);

    expect(fitScriptTail(segs, TAIL_SCRIPT_NOTICE.length - 1).tier).toBe('none');
    expect(fitScriptTail([], 1000).tier).toBe('none');
  });

  it('每档行内 id 与输入全等', () => {
    const segs = [segOf({ id: 'very-unusual-id-0123456789-abcdefghij' })];
    for (const room of [100000, 260, 150, TAIL_SCRIPT_NOTICE.length]) {
      const out = fitScriptTail(segs, room);
      if (out.tier === 'full' || out.tier === 'none') continue;
      if (out.tier === 'notice') {
        expect(out.text).not.toContain('very-unusual-id');
        continue;
      }
      expect(out.text).toContain('very-unusual-id-0123456789-abcdefghij');
    }
  });
});

describe('T5b 页脚位数跨位（P1-1 回归）', () => {
  it('12 段短 id 的 compact 在 9→10 跨位处恒 text.length ≤ room', () => {
    const segs: ScriptSegmentSnapshot[] = Array.from({ length: 12 }, (_, i) =>
      segOf({ id: `s${i}`, title: 't', narrationText: '旁白' }));
    const lines = segs.map(seg => `\n- ${seg.id}｜t｜旁白`);
    const footer = (n: number) => `\n（其余 ${n} 段未列出；先 explore_tools("script_tools") 再 get_video_script 取全文。）`;
    // 找 room 使 header + 2 行 + footerOf(9) 放得下、but footerOf(10) 放不下
    // 实际剩余 = 12 - taken.length；跨位发生在 taken=2（remaining=10）与 taken=3（remaining=9）之间。
    const headLen = TAIL_SCRIPT_COMPACT_HEADER.length;
    const lineLen = lines[0].length;
    const roomFor9 = headLen + 3 * lineLen + footer(9).length;
    const roomFor10 = headLen + 2 * lineLen + footer(10).length;
    const target = Math.max(roomFor9, roomFor10) - 1;

    for (let room = target - 20; room <= target + 20; room++) {
      const out = fitScriptTail(segs, room);
      expect(out.text.length, `room=${room}`).toBeLessThanOrEqual(room);
      if (out.tier !== 'compact') continue;
      const taken = out.text.slice(headLen).split('\n').filter(l => l.startsWith('- ')).length;
      const remaining = segs.length - taken;
      if (remaining > 0) {
        expect(out.text.endsWith(footer(remaining)), `room=${room}`).toBe(true);
      }
      expect(out.text.length).not.toBe(room + 1);
    }
  });
});

describe('T6 旁白预览截断与空白折叠（P1-3 定稿）', () => {
  it('长旁白截到 60 码点 + … 共 61 码点；短旁白无 …；空白折叠为单空格', () => {
    const longText = '字'.repeat(80);
    const compact = findTier([segOf({ id: 'a', title: 't', narrationText: longText })], 'compact');
    const previewLine = compact.text.split('\n').find(l => l.startsWith('- a｜'));
    expect(previewLine).toBeDefined();
    const preview = previewLine!.split('｜').slice(2).join('｜');
    expect(Array.from(preview).length).toBe(TAIL_SCRIPT_PREVIEW_CHARS + 1);
    expect(preview.endsWith('…')).toBe(true);

    const short = findTier([segOf({ id: 'a', title: 't', narrationText: '短短一句' })], 'compact');
    const shortPreview = short.text.split('\n').find(l => l.startsWith('- a｜'))!.split('｜')[2];
    expect(shortPreview).toBe('短短一句');

    const collapse = findTier([segOf({ id: 'a', title: 't',
      narrationText: '第一行\n\n  第二行\t第三行' })], 'compact');
    const collapsed = collapse.text.split('\n').find(l => l.startsWith('- a｜'))!.split('｜')[2];
    expect(collapsed).toBe('第一行 第二行 第三行');
    expect(collapsed).not.toContain('\n');

    // 标题码点截断：30 + …
    const longTitle = findTier([segOf({ id: 'a', title: '题'.repeat(50) })], 'compact');
    const titleCell = longTitle.text.split('\n').find(l => l.startsWith('- a｜'))!.split('｜')[1];
    expect(Array.from(titleCell).length).toBe(TAIL_SCRIPT_TITLE_CHARS + 1);
    // ids 档标题：40 + …
    const longTitleIds = findTier([segOf({ id: 'a', title: '题'.repeat(50) })], 'ids');
    const idsTitle = longTitleIds.text.split('\n').find(l => l.startsWith('- a｜'))!.split('｜')[1];
    expect(Array.from(idsTitle).length).toBe(TAIL_SCRIPT_IDS_TITLE_CHARS + 1);
  });

  it('narrationText 缺失时按 sentences 顺序拼接，空 sentences 不抛错', () => {
    const fromSentences = findTier([{
      id: 'a', title: 't', sentences: [{ id: '1', text: '你好。' }, { id: '2', text: '世界。' }],
    }], 'compact');
    const preview = fromSentences.text.split('\n').find(l => l.startsWith('- a｜'))!.split('｜')[2];
    expect(preview).toBe('你好。 世界。');

    const empty = findTier([{ id: 'a', title: 't', sentences: [] }], 'compact');
    expect(empty.text).not.toContain('undefined');
    expect(empty.text.split('\n').find(l => l.startsWith('- a｜'))).toBeDefined();
  });
});

describe('T7 硬上界性质（确定性 fuzz，mulberry32 固定种子）', () => {
  function mulberry32(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  it('200 组随机输入下 totalChars ≤ 19800、无重复行、纯函数', () => {
    const rand = mulberry32(0x9e3779b9);
    for (let i = 0; i < 200; i++) {
      const baseLength = Math.floor(rand() * (L0_PROMPT_CHAR_CEILING + 1));
      const base = 'x'.repeat(baseLength);
      const segCount = Math.floor(rand() * 15);
      const segs: ScriptSegmentSnapshot[] = Array.from({ length: segCount }, (_, k) => ({
        id: `i${k}-${Math.floor(rand() * 1e6)}`,
        title: '题'.repeat(Math.floor(rand() * 60)),
        narrationText: '词'.repeat(Math.floor(rand() * 200)),
        sentences: [],
      }));
      const categoryCount = Math.floor(rand() * 4);
      const categories = CATS3.slice(0, categoryCount);
      const goal = rand() < 0.5 ? goalOf({
        sourceMessageId: 'm'.repeat(1 + Math.floor(rand() * 50)),
        targetDurationSeconds: Math.floor(rand() * 1e5),
        commitments: rand() < 0.5 ? [] : ['editing', 'bgm'],
      }) : undefined;

      const out = assembleSystemPromptTail({ base, scriptSegments: segs,
        exploredCategories: categories, goal });
      expect(out.totalChars).toBeLessThanOrEqual(L0_PROMPT_CHAR_CEILING);
      const lineCount = out.tail.split('\n').filter(l => l.startsWith('- ')).length;
      expect(lineCount).toBeLessThanOrEqual(segCount);

      const again = assembleSystemPromptTail({ base, scriptSegments: segs,
        exploredCategories: categories, goal });
      expect(again).toEqual(out);
    }
  });
});

describe('T8 base 超过 ceiling 的防御', () => {
  it('room=0、tail 为空、truncated=true、不裁剪 base', () => {
    const base = 'x'.repeat(L0_PROMPT_CHAR_CEILING + 50);
    const out = assembleSystemPromptTail({
      base, scriptSegments: [segOf()],
      exploredCategories: ['script_tools'] as CategoryId[], goal: goalOf(),
    });
    expect(out.room).toBe(0);
    expect(out.tail).toBe('');
    expect(out.truncated).toBe(true);
    expect(out.totalChars).toBe(base.length);
  });
});

describe('T9 goal 三档模板字面量（P1-2 定稿）', () => {
  it('full 与旧表达式逐字节相同（含 commitments 空数组）', () => {
    const goal = goalOf();
    expect(formatGoalTail(goal, 'full')).toBe(legacyGoal(goal));
    expect(formatGoalTail(goal, 'full').length).toBe(132);
    const empty = goalOf({ commitments: [] });
    expect(formatGoalTail(empty, 'full')).toBe(
      `\n## 本任务验收目标\n用户消息 ${empty.sourceMessageId}：180 秒；30fps，容差一帧。`
      + '承诺：。仅用户新要求可修改，未兑现项保留 blocked。');
    expect(formatGoalTail(empty, 'compact')).toBe(
      '\n## 本任务验收目标\n180 秒；30fps，容差一帧。承诺：。仅用户新要求可修改。');
  });

  it('compact 75 字符（spec 写 70，实测 75，见 spec 实施缺陷）、minimal 27 字符且不含承诺', () => {
    const goal = goalOf();
    expect(formatGoalTail(goal, 'compact')).toBe(
      '\n## 本任务验收目标\n180 秒；30fps，容差一帧。'
      + '承诺：editing, bgm, export, inspection。仅用户新要求可修改。');
    expect(formatGoalTail(goal, 'compact').length).toBe(75);
    expect(formatGoalTail(goal, 'minimal')).toBe('\n## 本任务验收目标\n目标 180 秒；30fps。');
    expect(formatGoalTail(goal, 'minimal').length).toBe(27);
    expect(formatGoalTail(goal, 'minimal')).not.toContain('承诺');
  });
});

describe('T10 explored 两档', () => {
  it('full 与旧表达式逐字节相同，compact 字面量 + names 只取 slice(-2)', () => {
    const cats = CATS3;
    expect(fitExploredTail(cats, 1000)).toEqual({
      text: legacyExplored(cats), tier: 'full',
    });
    expect(legacyExplored(cats)).toBe(
      TAIL_EXPLORED_FULL_HEAD + 'tts_tools, review_tools' + TAIL_EXPLORED_FULL_TAIL);
    const full = fitExploredTail(cats, 1000);
    expect(full.text.length).toBe(89);
    const compact = fitExploredTail(cats, full.text.length - 1);
    expect(compact.tier).toBe('compact');
    expect(compact.text).toBe(
      TAIL_EXPLORED_COMPACT_HEAD + 'tts_tools, review_tools' + TAIL_EXPLORED_COMPACT_TAIL);
    expect(compact.text).not.toContain('script_tools');
    expect(fitExploredTail(cats, 5)).toEqual({ text: '', tier: 'none' });
    expect(fitExploredTail([], 1000)).toEqual({ text: '', tier: 'none' });
  });
});

describe('T11 base 阶梯（P0-1 回归）', () => {
  const FIXED_NOW = new Date('2026-12-16T00:00:00.000Z');

  function boundedInput(extra: Partial<Parameters<typeof assembleL0SystemPrompt>[0]> = {}) {
    const context = makeContext();
    return {
      timelineState: TIMELINE_STATE,
      materials: [],
      registry: createToolRegistry(context),
      skillIndex: MAX_INDEX,
      plan: MAX_BASE_PLAN,
      memoryDigest: MAX_BASE_MEMORY,
      scriptSegments: MAX_TAIL_SCRIPT_SEGMENTS,
      exploredCategories: MAX_TAIL_EXPLORED_CATEGORIES,
      goal: MAX_TAIL_GOAL,
      now: FIXED_NOW,
      ...extra,
    } as Parameters<typeof assembleL0SystemPrompt>[0];
  }

  it('满索引 + 满计划 600 + 满记忆 800 → no-plan-memory 档，总长 ≤ 19800', () => {
    const out = assembleL0SystemPrompt(boundedInput());
    expect(out.systemPrompt.length).toBeLessThanOrEqual(L0_PROMPT_CHAR_CEILING);
    expect(['no-memory', 'no-plan-memory']).toContain(out.baseTier);
    expect(out.baseTier).toBe('no-plan-memory');
    expect(out.truncated).toBe(true);
    expect(out.systemPrompt).toBe(out.base + out.tail);
    expect(formatTailLogFields(out)).toContain('tiers=base:no-plan-memory');
    const again = assembleL0SystemPrompt(boundedInput());
    expect(again).toEqual(out);
  });

  it('YOLO 变体同样 ≤ 19800', () => {
    const out = assembleL0SystemPrompt(boundedInput({ autonomy: 'yolo' }));
    expect(out.systemPrompt.length).toBeLessThanOrEqual(L0_PROMPT_CHAR_CEILING);
    expect(out.baseTier).toBe('no-plan-memory');
    expect(out.truncated).toBe(true);
  });

  it('小输入 baseTier=full 时 systemPrompt 与旧拼接逐字节相同', () => {
    const context = makeContext();
    const registry = createToolRegistry(context);
    const goal = goalOf();
    const out = assembleL0SystemPrompt({
      timelineState: TIMELINE_STATE, materials: [], registry,
      exploredCategories: ['script_tools'] as CategoryId[],
      now: FIXED_NOW, scriptSegments: [segOf()], goal,
    });
    expect(out.baseTier).toBe('full');
    expect(out.truncated).toBe(false);
    expect(out.systemPrompt).toBe(out.base + formatScriptSegments([segOf()])
      + legacyExplored(['script_tools']) + legacyGoal(goal));
    expect(out.systemPrompt).not.toContain('本任务验收目标\n用户消息 x');
  });
});
