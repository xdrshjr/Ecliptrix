/**
 * @vitest-environment node
 *
 * audit-261202-time-dialect-closure §2.2 / R-1′ — the ratchet for audit #2.
 *
 * `@/lib/apiTime` is the ONE place an API timestamp is parsed. Two independent
 * rules, BOTH of which must stay green:
 *
 *  RULE A (line level, unconditional) — a bare `Date.parse(` in production code.
 *    `Date.parse` has exactly one meaning and no legitimate use on an API value
 *    outside `apiTime`. This is what catches `formatPublished` / `readIsoTime` /
 *    `JobElapsed`, whose parameters carry no API-ish name for a co-occurrence
 *    rule to latch onto (the residual-hardening round's `T-3` missed all three).
 *
 *  RULE B (block level) — a function body that parses AND mentions an API field.
 *    Kept as a second net so a future `new Date(row.created_at)` cannot slip
 *    through RULE A's line focus (`new Date` with no `Date.parse`).
 *
 * Neither rule alone is sufficient: RULE A cannot see `new Date(row.created_at)`,
 * RULE B cannot see `Date.parse(value)`. That is why the design keeps both
 * (spec §2.2 R-1″).
 *
 * Scope: production `.ts`/`.tsx` under `src` only. Test files are excluded — they
 * build timestamps on purpose. Adding an ALLOW row is a code-review decision and
 * must state why `apiTime` cannot be used; never widen a regex instead.
 */

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

/** RULE A — `Date.parse()` is the defect in its purest form. */
const DATE_PARSE = /Date\.parse\(/;

/** RULE B — a body that parses a value AND names an API field. */
const PARSING = /new Date\(\s*[^)\s]|Date\.parse\(/;
const API_ISH =
  /\b(created_at|updated_at|deleted_at|last_opened_at|last_checked_at|last_updated_at|checked_at|upload_time|exported_at|exportedAt|lastSeenAt|lastVerifiedAt|createdAt|updatedAt|publishedAt|appliedVoiceAt|mtime|isoStr|savedAt|lastSavedAt|iso)\b/;

const FUNC_HEAD = /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/;
/**
 * The head must PROVE it is a function: `function`, a complete `(…) =>`, a single
 * arrow parameter, or the opening of a parameter list (`= ({` for a component
 * declared over several lines). The previous splitter ended in
 * `/=\s*(?:async\s*)?$/`, which matched EVERY `const x = ...` line and cut
 * bodies into one-line fragments — that is why the three real defects scored 0.
 */
const ARROW_HEAD =
  /^\s*(?:export\s+)?const\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:async\s*)?(?:function\b|\([^)]*\)\s*(?::[^=]+)?=>|[A-Za-z_$][\w$]*\s*=>|\()/;

/**
 * RULE A allowlist — each row states why `apiTime` cannot be used.
 */
const RULE_A_ALLOW: Record<string, string> = {
  'src/lib/apiTime.ts': 'the single parser itself',
  'src/components/video/cover/coverResourceUtils.ts':
    'parseCoverCreatedAt: same UTC rule, covered by mergeCoverAssets unit tests',
  'src/lib/api/http-client.ts': 'parses the HTTP `Date` header, not a JSON field',
  'src/lib/video-editing-agent/tools/hostToolAdapter.ts':
    'parses a human-typed duration argument from the model, not a timestamp',
};

/**
 * RULE B allowlist — file-level keys exempt a whole file; block-level keys are
 * `path:startLine` of the corrected splitter (measured, see spec §1.5).
 */
const RULE_B_ALLOW: Record<string, string> = {
  // file level
  'src/lib/apiTime.ts': 'the single parser/formatter itself',
  'src/lib/utils/dateFormat.ts': 'generic Date|string|number helper; carries no API knowledge',
  'src/lib/utils/localAudioManager.ts':
    'localFile bookkeeping; every timestamp is created in-process',
  'src/hooks/useTasks.ts': 'reads localStorage it wrote itself via toISOString(), so values carry Z',
  'src/components/video/ScriptPanel.tsx': 'in-memory MaterialItem.createdAt is already a Date',
  'src/components/video/cover/coverResourceUtils.ts': 'parseCoverCreatedAt applies the same UTC rule',
  // block level
  'src/components/video/cover/coverTimeline.ts:44':
    'consumes parseCoverCreatedAt() output (epoch number), not a raw API string',
  'src/components/video/effects/effectsTimeline.ts:25':
    'consumes parseApiTimestamp() output (epoch number), not a raw API string',
  'src/components/video/lib/segments/segmentLinks.ts:159':
    'new Date(0) is a producer/placeholder, not a parse of an API value',
  'src/lib/video-editing-agent/tools/webToolAdapter.ts:164':
    'already routes through parseApiTimestamp; the Date wrap is the material shape',
  'src/lib/video-editing-agent/tools/workspaceTools.ts:78':
    'already routes through parseApiTimestamp; the Date wrap is the material shape',
  'src/components/video/projects/VideoEditorContainer.tsx:115':
    'legacy lastModified rehydrate: already parseApiTimestamp() -> epoch; the Date wrap is the field type',
  'src/components/video/cover/CoverRevisionHistory.tsx:15':
    'timestamp is an epoch number from parseCoverCreatedAt, never a raw API string',
};

/** Files allowed to hand-patch a missing `Z` onto a timestamp string. */
const HAND_PATCHED_Z: Record<string, string> = {
  'src/lib/apiTime.ts': 'the single parser itself (HAS_OFFSET branch)',
  'src/components/video/cover/coverResourceUtils.ts':
    'parseCoverCreatedAt: pure function with its own unit tests',
};

const isTest = (path: string) => path.includes('__tests__') || /\.test\.tsx?$/.test(path);

const sourceFiles = (): string[] =>
  execFileSync('git', ['ls-files', 'src'], { encoding: 'utf8' })
    .split('\n')
    .filter((file) => (file.endsWith('.ts') || file.endsWith('.tsx')) && !isTest(file));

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

// A trailing line comment or inline block comment carries no code either.
const stripTrailingComment = (line: string): string =>
  line.replace(/\/\/.*$/, '').replace(/\/\*.*?\*\//g, '');

type Block = { start: number; name: string; lines: [number, string][] };

/**
 * Split a file into top-level function blocks. A block opens ONLY at brace depth
 * 0 AND on a line that proves it is a function, and an open body is never cut.
 */
function splitBlocks(lines: string[]): Block[] {
  const out: Block[] = [];
  let start = 0;
  let name = '<module>';
  let body: [number, string][] = [];
  let depth = 0;
  lines.forEach((line, index) => {
    const head = FUNC_HEAD.exec(line) ?? ARROW_HEAD.exec(line);
    if (depth === 0 && head) {
      if (body.length) out.push({ start: start + 1, name, lines: body });
      body = [];
      start = index;
      name = head[1];
    }
    body.push([index + 1, line]);
    depth += (line.match(/\{/g) ?? []).length - (line.match(/\}/g) ?? []).length;
  });
  if (body.length) out.push({ start: start + 1, name, lines: body });
  return out;
}

/** The block's CODE only: comment lines, JSDoc and trailing comment tails. */
const codeOf = (block: Block, skip: Set<number>): string =>
  block.lines
    .filter(([no]) => !skip.has(no - 1))
    .map(([, text]) => stripTrailingComment(text))
    .join('\n');

describe('RULE A — no production file calls Date.parse() outside apiTime', () => {
  it('every bare Date.parse() is allowlisted with a reason (T-FE-23)', () => {
    const offenders: string[] = [];
    for (const file of sourceFiles()) {
      if (file in RULE_A_ALLOW) continue;
      const lines = readFileSync(file, 'utf8').split('\n');
      const skip = commentLines(lines);
      lines.forEach((line, index) => {
        if (skip.has(index)) return;
        if (DATE_PARSE.test(stripTrailingComment(line))) {
          offenders.push(`${file}:${index + 1}: ${line.trim()}`);
        }
      });
    }
    expect(
      offenders,
      'File on the left parsed a timestamp by hand. Use `parseApiTimestamp` / '
        + '`formatAbsoluteDateTime` from `@/lib/apiTime`:\n' + offenders.join('\n'),
    ).toEqual([]);
  });
});

describe('RULE B — no production function parses an API timestamp itself', () => {
  it('every parsing body that names an API field is allowlisted (T-FE-12)', () => {
    const offenders: string[] = [];
    for (const file of sourceFiles()) {
      if (file in RULE_B_ALLOW) continue;
      const lines = readFileSync(file, 'utf8').split('\n');
      const skip = commentLines(lines);
      for (const block of splitBlocks(lines)) {
        const code = codeOf(block, skip);
        if (!PARSING.test(code) || !API_ISH.test(code)) continue;
        const key = `${file}:${block.start}`;
        if (key in RULE_B_ALLOW) continue;
        offenders.push(`${key} (${block.name})`);
      }
    }
    expect(
      offenders,
      'These function bodies parse a timestamp by hand. Route the parse through '
        + '`parseApiTimestamp` from `@/lib/apiTime`:\n' + offenders.join('\n'),
    ).toEqual([]);
  });

  it('the corrected splitter keeps a whole function together (T-FE-24)', () => {
    // Regression pin for the splitter bug: `const active = ...` used to open a
    // new block, so `JobElapsed` was chopped into one-line fragments and its
    // `Date.parse` never joined an API name. The block must span the whole
    // function — from its `function` line to its closing brace — and must still
    // contain both the `const` declaration and the `return`, which is exactly
    // what the old splitter cut apart. (Keys are derived, not hard-coded, so a
    // new import above the function cannot make this row lie.)
    const file = 'src/components/video/cover/CoverCandidates.tsx';
    const lines = readFileSync(file, 'utf8').split('\n');
    const blocks = splitBlocks(lines);
    const jobElapsed = blocks.find((block) => block.name === 'JobElapsed');

    expect(jobElapsed, 'JobElapsed block not found — splitter regressed').toBeDefined();
    const declaredAt = lines.findIndex((line) => /^function JobElapsed\b/.test(line)) + 1;
    expect(jobElapsed!.start).toBe(declaredAt);

    const body = jobElapsed!.lines.map(([, text]) => text).join('\n');
    expect(body).toMatch(/const active = isCoverJobActive\(job\)/);
    expect(body).toMatch(/return <span className="cover-muted">/);
    expect(body.trimEnd().endsWith('}')).toBe(true);
  });

  it('every RULE B allowlist row still points at a live block (T-FE-12)', () => {
    const cache = new Map<string, Block[]>();
    for (const key of Object.keys(RULE_B_ALLOW)) {
      const file = key.split(':')[0];
      expect(() => readFileSync(file, 'utf8'), `${file} is stale`).not.toThrow();
      if (!key.includes(':')) continue;
      if (!cache.has(file)) cache.set(file, splitBlocks(readFileSync(file, 'utf8').split('\n')));
      const start = Number(key.split(':')[1]);
      const matches = cache.get(file)!.filter((block) => block.start === start);
      expect(matches.length, `${key} no longer starts a block — delete the stale row`).toBe(1);
    }
  });
});

describe('the two bypasses RULE A cannot name (T-FE-25 / 26)', () => {
  it('segmentMenuExtras routes its epoch stamp through apiTime (T-FE-25)', () => {
    const text = readFileSync('src/components/video/components/SegmentCard/segmentMenuExtras.ts', 'utf8');
    expect(text).toContain('parseApiTimestamp(');
    expect(text).not.toMatch(/new Date\(stamp\)/);
  });

  it('authBridge countdowns no longer parse by hand (T-FE-26)', () => {
    const text = readFileSync('src/lib/api/authBridge.ts', 'utf8');
    expect(text).toContain('parseApiTimestamp(');
    expect(text).not.toMatch(/Date\.parse\(/);
  });
});

describe('RULE A allowlist hygiene', () => {
  it('every RULE A allowlist row still matches a real file', () => {
    for (const file of Object.keys(RULE_A_ALLOW)) {
      expect(() => readFileSync(file, 'utf8'), `${file} is stale`).not.toThrow();
    }
  });

  it('hand-writing a missing Z is confined to the two parsers (T-FE-22)', () => {
    // `CoverCandidates` used to append `Z` by hand (`? job.createdAt : `${x}Z``),
    // which is exactly what `HAS_OFFSET` inside `parseApiTimestamp` is for. That
    // live bypass is gone; only the parser itself and its sibling pure helper
    // may still do it.
    const HAND_PATCH = /\$\{[^}]*\}Z`|\+\s*['"]Z['"]/;
    const offenders: string[] = [];
    for (const file of sourceFiles()) {
      if (file in HAND_PATCHED_Z) continue;
      const lines = readFileSync(file, 'utf8').split('\n');
      const skip = commentLines(lines);
      lines.forEach((line, index) => {
        if (skip.has(index)) return;
        if (HAND_PATCH.test(stripTrailingComment(line))) {
          offenders.push(`${file}:${index + 1}: ${line.trim()}`);
        }
      });
    }
    expect(
      offenders,
      'These lines hand-patch a UTC marker onto a timestamp. Use `parseApiTimestamp` '
        + 'from `@/lib/apiTime`, which owns the "no offset means UTC" rule:\n'
        + offenders.join('\n'),
    ).toEqual([]);
  });
});
