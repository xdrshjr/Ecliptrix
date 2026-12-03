/**
 * @vitest-environment node
 *
 * 审计 #12 守卫（spec v2 §3.4 F1，AC-F1 / AC-F2）。
 *
 * `#12` 的功能**已经是对的**：`E` 独占特效、转场声明 `comingSoon`。
 * 真正残留的是**没有守卫**——删掉注册点或 ref 赋值，既有
 * `TimelineToolbar.comingSoon.test.ts` 依然全绿（它断言的是 tooltip 文案，
 * 不问这个键有没有处理器）。
 *
 * 所以本文件断言的是**注册点**，那个文件断言的是**文案**；两者刻意分开，
 * 且**不得改写那个文件**（第 4 轮放行条件 C2，AC-F4 以 `git diff` 为空判定）。
 *
 * 全部为源码结构断言：jsdom 里键盘事件无法证明「特效面板真的打开了」
 * （`getBoundingClientRect` 恒 0、面板宿主在 portal 里），结构断言是唯一
 * 可执行的判据（spec R-8 已登记该限制）。行为由人工冒烟补一次。
 *
 * 可逆性：本文件每条断言都做过「临时删掉实现 → 变红 → 恢复」的反向验证，
 * 结果记录在 `docs/plans/audit-261202-interaction-contract-closure/acceptance.md`。
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const SHORTCUTS = resolve(__dirname, '..', 'shortcutOwnership.ts');
const PANEL = resolve(__dirname, '..', 'TimelinePanel.tsx');
const TOOLBAR = resolve(__dirname, '..', 'TimelineToolbar.tsx');

const shortcutsSrc = readFileSync(SHORTCUTS, 'utf-8');
const panelSrc = readFileSync(PANEL, 'utf-8');
const toolbarSrc = readFileSync(TOOLBAR, 'utf-8');

/** `BARE_LETTER_SHORTCUTS` 对象字面量的正文（到配对的 `};` 为止）。 */
const bareLetterBlock = shortcutsSrc
  .split('const BARE_LETTER_SHORTCUTS')[1]
  .split('};')[0];

/** `case 'effect':` 分支正文（到下一个 `case ` 为止）。 */
const effectCase = panelSrc.split("case 'effect':")[1].split('case ')[0];

/**
 * 从 `marker` 起向前扫配对花括号，返回**恰好一个对象字面量**。
 *
 * 为什么不用 `split`：`transitions` 条目是数组的最后一项，它后面没有兄弟
 * 标记可当终止符，`split("id: 'transitions'")[1]` 会一路吃到文件尾（评审实测
 * 6454 字符，含整个 `tooltipText`、`renderIconButton` 与默认导出）。于是
 * 「这段里有 comingSoon / disabled」就可能被文件里**任何**后续代码点亮——
 * 平凡为真，不是守卫。这里改为按花括号配平，切出真正的对象体。
 */
const objectAt = (source: string, marker: string): string => {
  const at = source.indexOf(marker);
  if (at === -1) throw new Error(`slice marker not found: ${marker}`);
  let depth = 0;
  for (let i = at; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      if (depth === 0) return source.slice(at, i + 1);
      depth -= 1;
    }
  }
  throw new Error(`object not closed for marker: ${marker}`);
};

/** `transitions` 工具栏条目（数组最后一项，必须以配平方式切）。 */
const transitionsEntry = objectAt(toolbarSrc, "id: 'transitions'");

describe('#12 守卫 · E 键三处联动（AC-F1）', () => {
  it('shortcutOwnership 把裸字母 e 映射到 effect 行为枚举', () => {
    // 有人删掉键位映射 → E 不再触发任何东西。
    // 注意匹配的是**行为枚举** `'effect'`，不是 i18n 文案键 `effectsShortcut`：
    // 第 5 轮 P0-1 就是拿文案键去搜处理器而误判为「无处理器」。
    expect(bareLetterBlock).toMatch(/\be:\s*'effect',/);
  });

  it('TimelinePanel 的 case \'effect\' 分支真的转发到 handleAddEffectRef', () => {
    // 有人把 effect 短路成空操作（return 前不调用）→ E 静默失效。
    expect(effectCase).toContain('e.preventDefault()');
    expect(effectCase).toContain('handleAddEffectRef.current()');
  });

  it('handleAddEffectRef 被赋值为 handleAddEffect', () => {
    // 忘了给 ref 赋值 → E 变成静默空转，且 panel 里任何一条其它断言都不会红。
    expect(panelSrc).toMatch(/handleAddEffectRef\.current\s*=\s*handleAddEffect;/);
  });

  it('handleAddEffect 在有选中条目时打开特效面板（走 onOpenEffects）', () => {
    const handler = panelSrc
      .split('const handleAddEffect =')[1]
      .split('const handleAddTransition')[0];
    expect(handler).toContain('onOpenEffects?.(id)');
  });
});

describe('#12 守卫 · 转场不得重新借用 E（AC-F2）', () => {
  it('effects 工具栏条目声明 effectsShortcut 文案', () => {
    const effectsEntry = toolbarSrc
      .split("id: 'effects'")[1]
      .split("id: 'transitions'")[0];
    expect(effectsEntry).toContain('t.timeline.shortcuts.effectsShortcut');
  });

  it('transitions 条目声明 shortcut: undefined + comingSoon + disabled', () => {
    expect(transitionsEntry).toMatch(/shortcut:\s*undefined/);
    expect(transitionsEntry).toMatch(/comingSoon:\s*true,/);
    expect(transitionsEntry).toMatch(/disabled:\s*true,/);
  });

  it('切片自证：transitionsEntry 恰好是那个条目，没有溢出到文件尾', () => {
    // 上面三条「片段内包含」断言的前提。切片一旦退化，任意后续代码里的
    // `disabled: true,` 都能把它们点亮（第 6 轮评审实测过的形态）。
    expect(transitionsEntry.length).toBeLessThan(1200);
    expect(transitionsEntry).toContain("id: 'transitions'");
    expect(transitionsEntry).toContain('onClick: onAddTransition');
    expect(transitionsEntry).not.toContain('tooltipText');
    expect(transitionsEntry).not.toContain('renderIconButton');
  });
});
