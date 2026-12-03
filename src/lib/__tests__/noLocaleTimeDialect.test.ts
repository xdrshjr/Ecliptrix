/**
 * @vitest-environment node
 *
 * audit-261202-time-dialect-closure §2.2 R-3 / T-FE-13 — the locale-dialect ratchet.
 *
 * Audit #6: after switching the interface language, already-rendered copy did not
 * follow. Audit #14: the list and the editor disagreed about the same fact. Both
 * survive wherever a component formats a time with `.toLocaleString()` directly:
 * the language of a timestamp then depends on the browser, not on `locale`.
 *
 * `formatAbsoluteDateTime` from `@/lib/apiTime` derives every displayed time from
 * `locale` and `t`, so "switch the language → the time copy follows" becomes
 * structural instead of a per-component `useEffect`.
 *
 * The allowlist may deliberately be LARGER than today's hit set: `dateFormat.ts`
 * and the five "number" files do not currently format a time, and leaving them
 * here is active protection — the next person to add real time formatting there
 * must delete a row and be seen in review. Unlike the main ratchet's `T-FE-12`,
 * this allowlist only checks that the FILE exists, never that it hits.
 */

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const LOCALE_CALL = /\.toLocale(?:String|TimeString|DateString)\(/;

const ALLOW: Record<string, string> = {
  'src/lib/apiTime.ts': 'the single formatter itself',
  'src/lib/utils/dateFormat.ts': 'locale arrives as an argument; caller decides',
  'src/components/video/components/VideoChatWindow/ContextRing.tsx': 'a NUMBER (token percentage)',
  'src/components/video/components/VideoSearchModal/VideoSearchModal.tsx': 'a NUMBER (view count)',
  'src/components/video/services/youtubeVideoSearchService.ts': 'a NUMBER (view count)',
  'src/components/video/services/imageSearchService.ts': 'a NUMBER (size)',
  'src/components/video/hooks/materialManagement/useMaterialGeneration.ts':
    'in-process createdAt used to NAME a file, never displayed',
  'src/components/video/components/VideoChatWindow/timeline/utils.ts:57':
    'receives a Date built in-process; renders a session clock with no date, outside #14',
};

const isTest = (path: string) => path.includes('__tests__') || /\.test\.tsx?$/.test(path);

/** 0-based indices of lines that are pure comments (never code). */
function commentLines(lines: string[]): Set<number> {
  const out = new Set<number>();
  let inBlock = false;
  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (inBlock) {
      out.add(index);
      if (trimmed.includes('*/')) inBlock = false;
      return;
    }
    if (trimmed.startsWith('/*')) {
      out.add(index);
      if (!trimmed.includes('*/')) inBlock = true;
      return;
    }
    if (trimmed.startsWith('*') || trimmed.startsWith('//')) out.add(index);
  });
  return out;
}

const stripTrailingComment = (line: string): string =>
  line.replace(/\/\/.*$/, '').replace(/\/\*.*?\*\//g, '');

describe('the three migrated components (T-FE-16 / 17 / 18)', () => {
  /** Read a production source file for a source-level assertion. */
  const source = (file: string): string => readFileSync(file, 'utf8');

  it('AccountMenu formats through apiTime and has no bare parse or dialect (T-FE-16)', () => {
    const text = source('src/components/auth/AccountMenu.tsx');
    expect(text).toContain('formatAbsoluteDateTime(');
    expect(text).not.toMatch(/Date\.parse\(/);
    expect(text).not.toMatch(/\.toLocaleString\(/);
  });

  it('PackSelector has no hand-written locale map and no clock-only format (T-FE-17)', () => {
    const text = source('src/components/video/components/StoryboardScriptTab/PackSelector.tsx');
    expect(text).toContain('formatAbsoluteDateTime(');
    expect(text).not.toMatch(/\.toLocaleTimeString\(/);
    expect(text).not.toContain("'zh-CN'");
  });

  it("MyMaterialsModal no longer hard-codes the Chinese locale (T-FE-18)", () => {
    const text = source('src/components/video/components/MyMaterialsModal/MyMaterialsModal.tsx');
    expect(text).toContain('formatAbsoluteDateTime(');
    expect(text).not.toMatch(/toLocaleString\('zh-CN'/);
  });
});

describe('locale time dialects go through apiTime', () => {
  it('no production file formats a time with toLocale* outside the allowlist (T-FE-13)', () => {
    const files = execFileSync('git', ['ls-files', 'src'], { encoding: 'utf8' })
      .split('\n')
      .filter((file) => (file.endsWith('.ts') || file.endsWith('.tsx')) && !isTest(file));

    const offenders: string[] = [];
    for (const file of files) {
      const lines = readFileSync(file, 'utf8').split('\n');
      const skip = commentLines(lines);
      lines.forEach((line, index) => {
        if (skip.has(index)) return;
        if (!LOCALE_CALL.test(stripTrailingComment(line))) return;
        // A block-level key exempts only the line it names.
        const key = `${file}:${index + 1}`;
        if (file in ALLOW || key in ALLOW) return;
        offenders.push(`${key}: ${line.trim()}`);
      });
    }

    expect(
      offenders,
      'These lines format a time with the browser locale. Use '
        + '`formatAbsoluteDateTime` from `@/lib/apiTime` instead:\n'
        + offenders.join('\n'),
    ).toEqual([]);
  });

  it('every allowlist row still names a real file or a real line', () => {
    for (const key of Object.keys(ALLOW)) {
      const [file, line] = [key.split(':')[0], key.split(':')[1]];
      expect(() => readFileSync(file, 'utf8'), `${key} is stale`).not.toThrow();
      if (line === undefined) continue;
      const lines = readFileSync(file, 'utf8').split('\n');
      expect(Number(line), `${key} points past end of file`).toBeLessThanOrEqual(lines.length);
      expect(LOCALE_CALL.test(lines[Number(line) - 1]), `${key} no longer formats a time`).toBe(
        true,
      );
    }
  });
});
