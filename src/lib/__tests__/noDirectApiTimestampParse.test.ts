/**
 * @vitest-environment node
 *
 * audit-261202-residual-hardening §2.1 T-3 — the ratchet for audit #2.
 *
 * The parser is `@/lib/apiTime`. Files that parse a timestamp field with a bare
 * `new Date(...)` / `Date.parse(...)` re-open the original defect: an
 * offset-less value is read as LOCAL time, so a UTC 02:16 renders as "5 hours
 * from now" (audit #2). This test turns "remember to use apiTime" into CI red.
 *
 * Scope: production `.ts`/`.tsx` under `src` only. Test files are excluded —
 * they build timestamps on purpose. Adding an ALLOW row is a code-review
 * decision and must state why `apiTime` cannot be used; never widen the regex.
 */

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

/**
 * Files allowed to parse a timestamp field directly, each with a REASON.
 * Adding a row is a code review decision: the reason must say why apiTime
 * cannot be used, never "it was inconvenient".
 */
const ALLOW: Record<string, string> = {
  'src/lib/apiTime.ts': 'the single parser itself',
  'src/components/video/cover/coverResourceUtils.ts': 'parseCoverCreatedAt, same UTC rule',
  'src/hooks/useTasks.ts':
    'reads localStorage it wrote itself via toISOString(), so values always carry Z',
  'src/components/video/ScriptPanel.tsx':
    'sorts an in-memory MaterialItem.createdAt that is already a Date; wrapping is idempotent',
};

const DIRECT_PARSE =
  /new Date\(\s*[A-Za-z_$][\w$.]*\.(created_at|updated_at|deleted_at|last_opened_at|createdAt|updatedAt)\b/;
const DATE_PARSE = /Date\.parse\(/;
const API_NAME =
  /\b(created_at|updated_at|deleted_at|last_opened_at|createdAt|updatedAt)\b/;

const isTest = (path: string) => path.includes('__tests__') || /\.test\.tsx?$/.test(path);

describe('API timestamps go through apiTime', () => {
  it('no production file parses an API timestamp with a bare new Date() / Date.parse()', () => {
    const files = execFileSync('git', ['ls-files', 'src'], { encoding: 'utf8' })
      .split('\n')
      .filter((file) => (file.endsWith('.ts') || file.endsWith('.tsx')) && !isTest(file));

    const offenders: string[] = [];
    for (const file of files) {
      if (file in ALLOW) continue;
      readFileSync(file, 'utf8')
        .split('\n')
        .forEach((line, index) => {
          if (DIRECT_PARSE.test(line) || (DATE_PARSE.test(line) && API_NAME.test(line))) {
            offenders.push(`${file}:${index + 1}: ${line.trim()}`);
          }
        });
    }

    expect(offenders).toEqual([]);
  });

  it('every ALLOW row still matches a real file', () => {
    for (const file of Object.keys(ALLOW)) {
      expect(() => readFileSync(file, 'utf8'), `${file} is stale`).not.toThrow();
    }
  });
});
