/**
 * @vitest-environment node
 *
 * WP-B：死键删除的**双向**钉子（审计 #12 / #21 收口，spec §2.2 / AC-B1–B5）。
 *
 * 这里同时钉住两件事，缺一不可：
 *
 * 1. 三个消费者为 0 的键彻底消失（`en` / `zh` / 类型接口三处）；
 * 2. `workbench.segmentRefusals.notOnTimeline` 与 `timeline.toolbar.comingSoonBadge`
 *    **必须仍然存在**。
 *
 * 第 2 条是本轮评审的核心教训（P0-1）：v1 曾把 `notOnTimeline` 判成死键并计划删除，
 * 但它在 `useSegmentCommands.ts:180-181` 经局部别名 `refusals[...]` 被运行时读取，
 * `:250/300/309` 把它的文案弹成 toast——删掉就是渲染 `undefined`。
 * 扫描器的假阳性不能靠「删掉它」来消除。
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = process.cwd();
const i18nText = readFileSync(resolve(ROOT, 'src/lib/i18n.ts'), 'utf-8');
const commandsText = readFileSync(
  resolve(ROOT, 'src/components/video/hooks/useSegmentCommands.ts'),
  'utf-8',
);

/** 按行统计一个字面键出现的次数（避免注释里的同名提及影响判定）。 */
function countKey(source: string, key: string): number {
  const re = new RegExp(`^\\s*${key}\\s*:`, 'gm');
  return (source.match(re) ?? []).length;
}

describe('AC-B1–B3：三个消费者为 0 的死键已从字典与类型中删除', () => {
  it('AC-B3：timeline.shortcuts.transitionsShortcut 全无残留', () => {
    // 值为 'T'，但全仓无任何 T 键处理器——渲染一个不生效的快捷键比不渲染更糟。
    expect(i18nText).not.toContain('transitionsShortcut');
  });

  it('AC-B1：scriptPanel.header.segmentsCount 全无残留', () => {
    expect(i18nText).not.toContain('segmentsCount');
  });

  it('AC-B2：scriptPanel.header.sentencesCount 全无残留', () => {
    expect(i18nText).not.toContain('sentencesCount');
  });
});

describe('AC-B4：活键不得被误删（评审 P0-1 的反向钉子）', () => {
  it('workbench.segmentRefusals.notOnTimeline 三处仍在：类型 + en + zh', () => {
    // 类型接口声明 1 处 + en 字典 1 处 + zh 字典 1 处。
    expect(countKey(i18nText, 'notOnTimeline')).toBe(3);
  });

  it('该键仍能在类型接口里取到（删除类型会让 useSegmentCommands 失去保护）', () => {
    expect(i18nText).toContain('notOnTimeline: string;');
  });

  it('运行时读取路径仍然成立：别名表映射 + 局部变量下标读取', () => {
    // 别名表把 'not-on-timeline' 映射到 'notOnTimeline'
    expect(commandsText).toContain("'not-on-timeline': 'notOnTimeline'");
    // 读取点：先取整棵子树给局部变量，再用变量下标取值
    expect(commandsText).toMatch(
      /const refusals = tRef\.current\.workbench\.segmentRefusals/,
    );
    expect(commandsText).toMatch(/refusals\[REFUSAL_KEYS\[reason\]\]/);
  });

  it('timeline.toolbar.comingSoonBadge 三处仍在：类型 + en + zh（本轮已接到转场按钮）', () => {
    expect(countKey(i18nText, 'comingSoonBadge')).toBe(3);
    expect(i18nText).toContain('comingSoonBadge: string;');
  });
});

describe('WP-A：时长双口径的两个键都在，且措辞可区分', () => {
  it('duration 保持裸值，estimatedDuration 带预估语义（en / zh 各一处）', () => {
    expect(countKey(i18nText, 'duration')).toBeGreaterThanOrEqual(2);
    expect(countKey(i18nText, 'estimatedDuration')).toBeGreaterThanOrEqual(2);

    // 片段卡片的两个键：裸值键与预估键必须可区分（审计 #21 / AC-A3）。
    expect(i18nText).toMatch(/estimatedDuration: 'Est\. \{value\}s'/);
    expect(i18nText).toMatch(/estimatedDuration: '预估 \{value\}s'/);
    // 实测口径键不得被改成带预估语义，否则「两侧可区分」立刻失效。
    expect(i18nText).toMatch(/^\s*duration: '\{value\}s',$/m);
  });

  it('estimatedDuration 已声明在类型接口上（否则 tsc 会红）', () => {
    expect(i18nText).toContain('estimatedDuration: string;');
  });
});
