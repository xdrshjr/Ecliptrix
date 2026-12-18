/**
 * @vitest-environment node
 *
 * Regression guard for the grey horizontal bar under the rail icons: the
 * collapsed 48px rail could not fit the 40px tab hit area, so WebKit rendered a
 * 6px horizontal scrollbar. The fix is CSS-only — assert the source so the
 * overflow cannot silently come back.
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(__dirname, '../../..');
const CSS = readFileSync(resolve(ROOT, 'src/styles/globals.css'), 'utf-8');
const TASKBAR = readFileSync(resolve(ROOT, 'src/components/VerticalTaskbar.tsx'), 'utf-8');

function ruleBlock(source: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = source.match(new RegExp(`(^|\\n)\\s*${escaped}\\s*\\{([^}]*)\\}`));
  return match ? match[2] : '';
}

describe('VerticalTaskbar — 横条清除（无横向滚动条）', () => {
  it('.tabs-container 禁止横向溢出', () => {
    const block = ruleBlock(CSS, '.tabs-container');
    expect(block).toMatch(/overflow-x:\s*hidden/);
    expect(block).toMatch(/overflow-y:\s*auto/);
  });

  it('48px 导轨作用域内横向滚动条高度为 0', () => {
    expect(CSS).toMatch(/\.vertical-taskbar\s+::-webkit-scrollbar:horizontal\s*\{[^}]*height:\s*0/);
  });

  it('折叠态 taskbar-section 水平内边距为 3px，可用宽 41px ≥ tab 最小命中宽 40px', () => {
    const block = ruleBlock(CSS, '.taskbar-section');
    const padding = block.match(/padding:\s*12px\s+(\d+)px\s+0\s+(\d+)px/);
    expect(padding).not.toBeNull();
    const left = Number(padding![1]);
    const right = Number(padding![2]);
    expect(left).toBe(3);
    expect(right).toBe(3);
    // 48px 外宽 − 1px border-right = 47px 内容宽；两侧各 3px → 41px。
    const innerWidth = 48 - 1 - left - right;
    expect(innerWidth).toBe(41);
    const tabMinWidth = Number(
      ruleBlock(CSS, '.taskbar-tab').match(/min-width:\s*(\d+)px/)?.[1],
    );
    expect(tabMinWidth).toBe(40);
    expect(innerWidth).toBeGreaterThanOrEqual(tabMinWidth);
  });

  it('展开态 taskbar-section 恢复 8px 水平内边距', () => {
    const block = ruleBlock(CSS, '.vertical-taskbar.expanded .taskbar-section');
    expect(block).toMatch(/padding-left:\s*8px/);
    expect(block).toMatch(/padding-right:\s*8px/);
  });

  it('tab 命中区仍是 40×40', () => {
    const block = ruleBlock(CSS, '.taskbar-tab');
    expect(block).toMatch(/min-width:\s*40px/);
    expect(block).toMatch(/min-height:\s*40px/);
  });

  it('没有缩放手柄（resize / separator / ew-resize）', () => {
    const page = readFileSync(resolve(ROOT, 'src/app/page.tsx'), 'utf-8');
    for (const text of [TASKBAR, CSS, page]) {
      expect(text).not.toMatch(/ew-resize/);
      expect(text).not.toMatch(/role="separator"/);
    }
    expect(TASKBAR).not.toMatch(/onPointerDown/);
  });
});
