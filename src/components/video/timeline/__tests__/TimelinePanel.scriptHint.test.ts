/**
 * @vitest-environment node
 *
 * 审计 #21 守卫（spec v2 §3.4 F2，AC-F3）。
 *
 * 需求：「出现**一次可关闭的**引导提示」。多轮评审后最终形态（diagnosis
 * `editor-footer-hint-browser-dock`）：提示不再作为时间轴布局流里的内联横幅
 * 排在 Footer 之下，而是走应用级右上角 Toast（`ToastContainer` 固定
 * `fixed top-4 right-4`，`role="alert"`，按 duration 自动关闭）。
 *
 * 本文件钉住已验收的语义（改写自旧的内联横幅切片守卫）：
 *   - 触发条件不变：`scriptHasSegments && clipCount === 0`；
 *   - 文案 key 不变：`timeline.trackBar.scriptNotOnTimeline`，关闭按钮文案
 *     `dismissHint` 作为 toast 的 actionLabel 继续落地（死键棘轮不新增死键）；
 *   - 走 `showNotification` 通道、6000 ms 自动消失；
 *   - 按项目、按会话一次性：sessionStorage 键名不变，展示即写标记，
 *     `useRef` 守卫防 StrictMode 双调用；
 *   - 不再出现内联 `role="status"` 横幅（不占布局流、不出现在 Footer 之下）。
 *
 * 可逆性：下面每条断言都做过「临时删掉实现 → 变红 → 恢复」的反向验证。
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const PANEL = resolve(__dirname, '..', 'TimelinePanel.tsx');
const panelSrc = readFileSync(PANEL, 'utf-8');

/** 提示状态初始化 + 一次性守卫所在的这一段。 */
const hintState = panelSrc
  .split('const hintKey =')[1]
  .split('const materialsRef =')[0];

/** 触发 toast 的 effect 段：从 `scriptHintShownRef` 定义起，到守卫 effect 结束。 */
const hintEffect = (() => {
  const lines = panelSrc.split(/\r?\n/);
  const start = lines.findIndex((line) => line.includes('const scriptHintShownRef = useRef(false);'));
  if (start === -1) throw new Error('TimelinePanel: script-hint effect not found');
  // 以空行或 `// Fix C` 注释为界，截到该段结束。
  for (let i = start + 1; i < lines.length; i += 1) {
    if (lines[i].includes('// Fix C:')) {
      if (i <= start + 4) throw new Error('TimelinePanel: script-hint effect is unexpectedly short');
      return lines.slice(start, i).join('\n');
    }
  }
  throw new Error('TimelinePanel: script-hint effect is not closed');
})();

describe('#21 守卫 · 引导提示为右上角自动消失 Toast（AC-F3）', () => {
  it('调用通知通道 showNotification，文案 key 不变', () => {
    expect(hintEffect).toContain('showNotification(');
    expect(hintEffect).toContain("{ i18nKey: 'timeline.trackBar.scriptNotOnTimeline' }");
    expect(hintEffect).toContain("'info'");
    expect(hintEffect).toContain('6000');
  });

  it('保留「知道了」操作按钮：dismissHint 作为 actionLabel 继续落地（不做成新死键）', () => {
    expect(hintEffect).toContain("actionLabel: { i18nKey: 'timeline.trackBar.dismissHint' }");
    expect(hintEffect).toContain('onAction:');
  });

  it('按项目、按会话一次性：sessionStorage 写标记，且不进 localStorage', () => {
    expect(hintState).toContain('window.sessionStorage.getItem(hintKey)');
    expect(hintState).not.toContain('localStorage');
    expect(hintEffect).toContain('window.sessionStorage.setItem(hintKey,');
    expect(panelSrc).toMatch(
      /const hintKey = `ecliptrix-hint-dismissed:\$\{projectId \?\? taskId\}:script-not-on-timeline`/,
    );
  });

  it('一次性守卫：useRef 防 StrictMode/重渲染重复触发，触发后置 showScriptHint=false', () => {
    expect(hintEffect).toContain('const scriptHintShownRef = useRef(false);');
    expect(hintEffect).toContain('scriptHintShownRef.current = true');
    expect(hintEffect).toContain('if (!showScriptHint || scriptHintShownRef.current) return;');
    expect(hintEffect).toContain('setShowScriptHint(false);');
  });

  it('触发条件不变：脚本有分段且时间轴为空', () => {
    expect(hintEffect).toContain('scriptHasSegments && clipCount === 0');
  });

  it('不再渲染内联横幅：TimelinePanel 中没有任何 role="status" 提示块 / 关闭按钮', () => {
    expect(panelSrc).not.toContain('role="status"');
    expect(panelSrc).not.toContain('dismissScriptHint');
    expect(panelSrc).not.toContain('onClick={() => dismissScriptHint()}');
  });

  it('切片自证：hintEffect 恰好是提示 effect 段，没有溢出成整个文件', () => {
    expect(hintEffect).toContain('useEffect(() => {');
    expect(hintEffect).toContain('showNotification(');
    expect(hintEffect).not.toContain('DragTimeBadge');
    expect(hintEffect).not.toContain('createPortal');
    expect(hintEffect.length).toBeLessThan(2000);
  });
});
