/**
 * @vitest-environment node
 *
 * ChatBubbleList / AssistantWelcome 的 CSS 源码契约与尺寸断言
 * （AC-R2-01 的 CSS 部分 + AC-R2-08；评审 RV3-04：jsdom 读不到 CSS Modules，
 * 沿用本仓库对 CSS 的既有源码断言约定）。
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const DIR = resolve(__dirname, '..');
const bubbleCss = readFileSync(resolve(DIR, 'ChatBubbleList.module.css'), 'utf-8');
const welcomeTsx = readFileSync(resolve(DIR, 'AssistantWelcome.tsx'), 'utf-8');
const welcomeCss = readFileSync(resolve(DIR, 'AssistantWelcome.module.css'), 'utf-8');

function rule(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = css.match(new RegExp(`(^|\\n)${escaped}\\s*\\{([^}]*)\\}`));
  return m ? m[2] : '';
}

describe('ChatBubbleList.module.css — 样式契约 (AC-R2-01)', () => {
  it('rowUser 右对齐、rowAssistant 左对齐', () => {
    expect(rule(bubbleCss, '.rowUser')).toContain('justify-content: flex-end');
    expect(rule(bubbleCss, '.rowAssistant')).toContain('justify-content: flex-start');
  });

  it('bubbleUser 用 --primary / --primary-foreground', () => {
    expect(rule(bubbleCss, '.bubbleUser')).toContain('var(--primary)');
    expect(rule(bubbleCss, '.bubbleUser')).toContain('var(--primary-foreground)');
  });

  it('actions 默认 opacity: 0，:hover / :focus-within 时显示为 1', () => {
    expect(rule(bubbleCss, '.actions')).toContain('opacity: 0');
    expect(bubbleCss).toMatch(
      /\.bubbleAssistant:hover \.actions,[\s\S]*?:focus-within \.actions\s*\{\s*opacity:\s*1;/);
  });

  it('prefers-reduced-motion 下禁用过渡', () => {
    expect(bubbleCss).toMatch(
      /@media \(prefers-reduced-motion: reduce\)\s*\{[\s\S]*?transition: none;/);
  });
});

describe('AssistantWelcome — 尺寸对齐参考图 (AC-R2-08)', () => {
  it('品牌标 width/height 48', () => {
    expect(welcomeTsx).toContain('width={48} height={48}');
  });

  it('.mark 48px、.title 30px / 38px、compact 24px / 30px', () => {
    expect(rule(welcomeCss, '.mark')).toMatch(/width:\s*48px;[^}]*height:\s*48px;/);
    expect(rule(welcomeCss, '.title')).toContain('font-size: 30px; line-height: 38px');
    expect(welcomeCss).toMatch(
      /:global\(\[data-compact="true"\]\) \.title \{\s*font-size: 24px; line-height: 30px; \}/);
  });
});
