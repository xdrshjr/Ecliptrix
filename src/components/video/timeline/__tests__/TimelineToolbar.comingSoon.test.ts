/**
 * @vitest-environment node
 *
 * iter4 Bug #4: the timeline effects/transitions buttons are unimplemented and
 * must be marked Coming Soon — disabled and showing the existing
 * timeline.messages.featureComingSoon i18n string in their tooltip/aria-label.
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const TOOLBAR = resolve(__dirname, '..', 'TimelineToolbar.tsx');
const PANEL = resolve(__dirname, '..', 'TimelinePanel.tsx');

const toolbarSrc = readFileSync(TOOLBAR, 'utf-8');
const panelSrc = readFileSync(PANEL, 'utf-8');

describe('TimelineToolbar — coming-soon flag', () => {
  it('activates effects while preserving the live edit/gesture guard', () => {
    const effects = toolbarSrc.split("id: 'effects'")[1]
      .split("id: 'transitions'")[0];
    expect(effects).not.toContain('comingSoon: true');
    expect(effects).toContain('disabled: isEditLocked || isInteracting');
  });

  it('marks the transitions entry comingSoon + disabled', () => {
    expect(toolbarSrc).toMatch(/id:\s*'transitions',[\s\S]{0,800}?comingSoon:\s*true,/);
    expect(toolbarSrc).toMatch(/id:\s*'transitions',[\s\S]{0,800}?disabled:\s*true,/);
  });

  it('renderIconButton swaps title / aria-label to featureComingSoon', () => {
    expect(toolbarSrc).toMatch(/button\.comingSoon[\s\S]{0,200}?t\.timeline\.messages\.featureComingSoon/);
  });
});

describe('TimelinePanel — handler toast unifies on featureComingSoon', () => {
  it('handleAddEffect routes a validated selection to the effects studio', () => {
    const handler = panelSrc.split('const handleAddEffect =')[1]
      .split('const handleAddTransition')[0];
    expect(handler).toContain('onOpenEffects?.(id)');
    expect(handler).not.toContain('featureComingSoon');
  });

  it('handleAddTransition uses featureComingSoon', () => {
    expect(panelSrc).toMatch(/handleAddTransition[\s\S]{0,200}?featureComingSoon/);
  });
});

/**
 * 审计 #12 收口（第 4 轮）：可见文字角标。
 *
 * 之前的修法只让按钮 `disabled` 并压暗图标，用户必须 hover 才知道为什么点不动；
 * 而 `disabled` 的按钮不产生 hover 链，工具提示根本不会出现。字典里那个
 * 「即将推出」的可见角标键（`timeline.toolbar.comingSoonBadge`）早已存在，
 * 却从未被渲染。以下用例钉住它真的落地了。
 *
 * 全部为**结构断言**（读源码），因为 jsdom 的 `getBoundingClientRect` 恒返回 0，
 * 任何几何比较都会平凡通过、什么也没证明（spec AC-C3）。
 */
describe('TimelineToolbar — coming-soon 可见角标（审计 #12）', () => {
  /** 转场按钮条目：从 `id: 'transitions'` 到所在对象结束。 */
  const transitionsEntry = toolbarSrc.split("id: 'transitions'")[1];

  it('AC-C2：角标渲染 comingSoonBadge 的文案（不再是纯圆点）', () => {
    expect(toolbarSrc).toContain('t.timeline.toolbar.comingSoonBadge');
    // 角标必须落在 `badge === 'soon'` 分支内，而不是别处。
    const badgeBlock = toolbarSrc.split("button.badge === 'soon' && (")[1];
    expect(badgeBlock).toContain('t.timeline.toolbar.comingSoonBadge');
  });

  it('AC-C2：角标对辅助技术隐藏（语义已由 aria-label 完整给出）', () => {
    const badgeBlock = toolbarSrc.split("button.badge === 'soon' && (")[1];
    expect(badgeBlock).toContain('aria-hidden="true"');
    // 可见性由文字承担，语义由 aria-label 承担，二者不重复朗读。
    expect(toolbarSrc).toMatch(/button\.comingSoon[\s\S]{0,200}?t\.timeline\.messages\.featureComingSoon/);
  });

  it('AC-C3：角标不得负向外扩——按钮自带 overflow:hidden 会把它裁掉', () => {
    // 角标块是成对的 <span>，不能用 `/>` 收口——那会一路吞到文件末尾。
    const badgeBlock = toolbarSrc
      .split("button.badge === 'soon' && (")[1]
      .split('</span>')[0];
    for (const cls of ['-top-', '-right-', '-bottom-', '-left-']) {
      expect(badgeBlock, `角标用了负向外扩类 ${cls}，会被 .timeline-toolbar button 的 overflow:hidden 裁掉`)
        .not.toContain(cls);
    }
    expect(badgeBlock).not.toContain('overflow-visible');
    // 改用 padding box 内定位，才不会碰裁切边界。
    expect(badgeBlock).toContain('absolute inset-0');
  });

  it('AC-C1（不得回退）：转场按钮仍然 disabled + comingSoon', () => {
    expect(transitionsEntry).toMatch(/comingSoon:\s*true,/);
    expect(transitionsEntry).toMatch(/disabled:\s*true,/);
  });

  it('AC-C4：转场不得声明任何快捷键绑定（当前全仓无 T 键处理器）', () => {
    const entry = transitionsEntry.split('},\n  ];')[0];
    expect(entry).not.toContain('effectsShortcut');
    expect(entry).toContain('shortcut: undefined');
  });

  it('AC-C4：`E` 只属于特效按钮，转场不得借用', () => {
    const effectsEntry = toolbarSrc.split("id: 'effects'")[1].split("id: 'transitions'")[0];
    expect(effectsEntry).toContain('t.timeline.shortcuts.effectsShortcut');
  });
});
