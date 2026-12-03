/**
 * @vitest-environment node
 *
 * 审计 #21 守卫（spec v2 §3.4 F2，AC-F3）。
 *
 * 需求第 697 行要的是「出现**一次可关闭的**引导提示」。这个功能**已经成立**：
 * `TimelinePanel.tsx` 有 `dismissScriptHint` 与可见文字关闭按钮。残留的是
 * **没有守卫**——把关闭按钮拿掉，仓库里没有任何测试会红（这份提示从未被测过）。
 *
 * 因此本文件只钉住**已验收的语义**，不引入任何新机制。明确**不做**的事
 * （spec §3.4 末段，防止实施轮扩大范围）：
 *   - 不做脚本指纹（「首句变了就复活提示」会在每次自动保存后骚扰用户）；
 *   - 不改 `localStorage`（按项目、按会话是 `:194-196` 注释里刻意声明的选择：
 *     guidance, not a preference）；
 *   - 不改提示的触发条件与文案。
 *
 * 可逆性：以下每条断言都做过「临时删掉实现 → 变红 → 恢复」的反向验证，
 * 结果记录在 `docs/plans/audit-261202-interaction-contract-closure/acceptance.md`。
 *
 * 切片纪律（第 6 轮评审修正）：断言「某片段里有 X」时，必须先证明**片段本身
 * 没有退化成整个文件**。源码是 CRLF，用 `split(')}\n')` 之类的字符串标记会永远
 * 失配，切片于是静默变成「文件剩余全部」，让块外任意一处 `role="status"`
 * 都能把断言点亮——那是平凡为真，不是守卫。这里改用**按行**定位块尾，
 * 并由 `切片没有溢出到块外` 那条用例自证。
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const PANEL = resolve(__dirname, '..', 'TimelinePanel.tsx');
const panelSrc = readFileSync(PANEL, 'utf-8');

/** 提示状态初始化 + dismiss 定义这一段。 */
const hintState = panelSrc
  .split('const hintKey =')[1]
  .split('const materialsRef =')[0];

/**
 * 提示的 JSX 分支：从 `showScriptHint && (` 那一行起，到**缩进相同**的 `)}` 行为止。
 *
 * 按行配对而不是按 `)}\n` 之类的字符串切片：仓库源码是 CRLF，任何写死 `\n`
 * 的标记都会失配（评审实测 `)}\n` 在 `TimelinePanel.tsx` 中 0 命中，切片因此
 * 吞掉文件剩余的 4330 字符）。
 */
const hintRender = (() => {
  const lines = panelSrc.split(/\r?\n/);
  const start = lines.findIndex((line) => line.includes('showScriptHint && ('));
  if (start === -1) throw new Error('TimelinePanel: script-hint branch not found');
  const indent = lines[start].match(/^\s*/)![0].length;
  const closeMarker = `${' '.repeat(indent)})}`;
  for (let i = start + 1; i < lines.length; i += 1) {
    if (lines[i].trimEnd() === closeMarker) {
      return lines.slice(start, i + 1).join('\n');
    }
  }
  throw new Error('TimelinePanel: script-hint branch is not closed');
})();

describe('#21 守卫 · 引导提示真的可关闭（AC-F3）', () => {
  it('定义了 dismissScriptHint 并写入「已关闭」标记', () => {
    // 拿掉这个函数 → 提示退回「常驻 span」，用户无法关闭。
    expect(panelSrc).toMatch(/const dismissScriptHint = useCallback\(/);
    expect(hintState).toContain('sessionStorage.setItem(hintKey,');
  });

  it('关闭按钮把 onClick 接在 dismissScriptHint 上', () => {
    // 函数还在但没人调用，是这个 bug 最容易复发的一种形态。
    expect(hintRender).toContain('onClick={() => dismissScriptHint()}');
  });

  it('关闭按钮渲染可见文字（dismissHint），不是只有图标', () => {
    expect(hintRender).toContain('{t.timeline.trackBar.dismissHint}');
    expect(hintRender).toContain('<button');
  });

  it('提示容器带 role="status"（无障碍语义不得被删）', () => {
    expect(hintRender).toContain('role="status"');
  });

  it('提示正文仍是 scriptNotOnTimeline（触发理由不得被改写）', () => {
    expect(hintRender).toContain('{t.timeline.trackBar.scriptNotOnTimeline}');
  });

  it('「已关闭」标记按项目隔离：键里嵌 projectId，且不进 localStorage', () => {
    // sessionStorage 而非 localStorage：per-project、per-session（:194-196）。
    expect(hintState).toContain('window.sessionStorage.getItem(hintKey)');
    expect(hintState).not.toContain('localStorage');
    // 键名必须随 project 变化，否则「关闭一次，所有项目都不再提示」。
    expect(panelSrc).toMatch(
      /const hintKey = `ecliptrix-hint-dismissed:\$\{projectId \?\? taskId\}:script-not-on-timeline`/,
    );
  });

  it('提示只在「脚本有时长、时间轴为空」时出现', () => {
    expect(panelSrc).toContain('scriptHasSegments && clipCount === 0 && showScriptHint');
  });

  it('切片自证：hintRender 恰好是提示块，没有溢出成整个文件', () => {
    // 这条不是凑数：它是上面几条「片段内包含」断言的前提。切片一旦退化，
    // 前面几条会在块外任意一处同名字符上点亮（第 6 轮评审实测过的形态）。
    expect(hintRender).toContain('showScriptHint && (');
    expect(hintRender).toContain('role="status"');
    expect(hintRender).not.toContain('DragTimeBadge');
    expect(hintRender).not.toContain('createPortal');
    // 提示块本身只有十几行；放宽到 2000 字符足以容纳排版变化，又远小于整文件。
    expect(hintRender.length).toBeLessThan(2000);
  });
});
