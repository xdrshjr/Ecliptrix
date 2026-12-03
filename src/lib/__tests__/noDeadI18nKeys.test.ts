/**
 * @vitest-environment node
 *
 * 死文案键的向下棘轮（判据 D1）+ 断盲区规则（D2）+ 别名识别（D3）。
 *
 * 背景：前三轮每轮都在往 `i18n.ts` 加键，并加一条 `expect(t.x.y).toBeTruthy()`
 * 的「键存在性」测试。存在性不等于落地——一个键可以在 `en`/`zh` 各写一遍、
 * 在类型接口里声明、在测试里断言过，却没有任何组件渲染它。实测这样的键有
 * 数百个，而测试全绿。本棘轮就是让「新增了却不落地」立刻变红。
 *
 * D3（评审 P0-2）：扫描器原先只认 `.identifier` 与 `标识符[`，漏掉
 * `const refusals = t.workbench.segmentRefusals; refusals[key]` 这种
 * 「先赋给局部变量再下标」的读取，于是把活键报成死键，诱导后续轮次把它删掉
 * 而运行时渲染 `undefined`。Node 端与 `scripts/scan_dead_i18n_keys.py`
 * 必须同时实现 D3，否则两端计数永久漂移（spec §8 R-7）。
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import baseline from './__fixtures__/i18n-dead-baseline.json';

const ROOT = process.cwd();
const I18N_PATH = resolve(ROOT, 'src/lib/i18n.ts');
const SOURCE_ROOTS = ['src/components', 'src/app', 'src/hooks', 'src/lib'];

/** 只许降，不许升。降值必须同时更新 `i18n-dead-baseline.json` 的 keys。 */
const I18N_DEAD_CEILING = 200;

export interface DeadKey {
  key: string;
  namespace: string;
}

interface ScanInput {
  /** 默认读真实 `src/lib/i18n.ts`。 */
  i18nText?: string;
  /** 默认遍历 `SOURCE_ROOTS` 下的真实生产文件。 */
  files?: { path: string; text: string }[];
  /** 关掉即复现 D3 之前的口径，供 (c) 用例对照。 */
  d3?: boolean;
}

const OPEN_RE = /^(\s*)([A-Za-z_][A-Za-z0-9_]*)\s*:\s*\{\s*$/;
const ENTRY_RE = /^(\s*)([A-Za-z_][A-Za-z0-9_]*)\s*:\s*['"`]/;
const IDENT_RE = /\.([A-Za-z_][A-Za-z0-9_]*)/g;
const BRACKET_RE = /([A-Za-z_][A-Za-z0-9_]*)\s*\[/g;
const ALIAS_RE = /\b(?:const|let|var)\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*([^;\n]*)/g;
const TCHAIN_RE =
  /\b(?:t|tr|translate|tRef\.current)\.((?:[A-Za-z_][A-Za-z0-9_]*\.)*[A-Za-z_][A-Za-z0-9_]*)/;

function matchesAll(re: RegExp, text: string): string[] {
  const out: string[] = [];
  const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
  let m: RegExpExecArray | null;
  while ((m = g.exec(text)) !== null) out.push(m[1]);
  return out;
}

/** 按缩进归属每一个 `key: '...'` 条目——与 Python 端逐行同构。 */
function collectEntries(i18nText: string): Map<string, number> {
  const lines = i18nText.split(/\r?\n/);
  const stack: { indent: number; name: string }[] = [];
  const counts = new Map<string, number>();

  for (const line of lines) {
    const open = OPEN_RE.exec(line);
    if (open) {
      const indent = open[1].length;
      while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
      stack.push({ indent, name: open[2] });
      continue;
    }
    const entry = ENTRY_RE.exec(line);
    if (entry) {
      const indent = entry[1].length;
      while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
      const namespace = stack.map((s) => s.name).join('.');
      const id = `${namespace}.${entry[2]}`;
      counts.set(id, (counts.get(id) ?? 0) + 1);
      continue;
    }
    const trimmed = line.trim();
    if (trimmed.startsWith('}') || trimmed.startsWith('},')) {
      const indent = line.length - line.trimStart().length;
      while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
    }
  }
  return counts;
}

function listProductionFiles(): { path: string; text: string }[] {
  const files: { path: string; text: string }[] = [];
  for (const root of SOURCE_ROOTS) {
    let entries: string[];
    try {
      entries = readdirSync(resolve(ROOT, root), { recursive: true }) as string[];
    } catch {
      continue;
    }
    for (const rel of entries) {
      if (!rel.endsWith('.ts') && !rel.endsWith('.tsx')) continue;
      const normalised = rel.replace(/\\/g, '/');
      if (normalised.includes('__tests__')) continue;
      if (/\.test\.|\.spec\./.test(normalised)) continue;
      const abs = resolve(ROOT, root, rel);
      try {
        files.push({ path: relative(ROOT, abs).replace(/\\/g, '/'), text: readFileSync(abs, 'utf-8') });
      } catch {
        // A file that vanished mid-scan is not a failure of the ratchet.
      }
    }
  }
  return files;
}

/**
 * 与 `scripts/scan_dead_i18n_keys.py` 同构：译了两遍 + 无字面引用 +
 * 命名空间未被计算索引消费 + D3 别名读取。
 */
export function scanDeadKeys(input: ScanInput = {}): DeadKey[] {
  const i18nText = input.i18nText ?? readFileSync(I18N_PATH, 'utf-8');
  const files = input.files ?? listProductionFiles();
  const useD3 = input.d3 !== false;

  const counts = collectEntries(i18nText);

  const used = new Set<string>();
  const computedNs = new Set<string>();

  for (const file of files) {
    for (const id of matchesAll(IDENT_RE, file.text)) used.add(id);
    const bracketHere = new Set(matchesAll(BRACKET_RE, file.text));
    // Iterate via forEach: this project's tsconfig target has no
    // `downlevelIteration`, so `for...of` over a Set fails type-check.
    bracketHere.forEach((name) => computedNs.add(name));

    if (!useD3) continue;
    // 逐文件作用域：`t` / `copy` 这类通用别名在不同文件指向不同命名空间，
    // 汇成全局池会豁免掉无关子树。
    const aliasRe = new RegExp(ALIAS_RE.source, 'g');
    let m: RegExpExecArray | null;
    while ((m = aliasRe.exec(file.text)) !== null) {
      const alias = m[1];
      if (!bracketHere.has(alias)) continue;
      const chain = TCHAIN_RE.exec(m[2]);
      if (!chain) continue;
      const segments = chain[1].split('.');
      computedNs.add(segments[segments.length - 1]);
    }
  }

  const dead: DeadKey[] = [];
  // forEach, not for...of: `Map` iteration needs `downlevelIteration` here.
  counts.forEach((n, id) => {
    if (n < 2) return;
    const dot = id.lastIndexOf('.');
    if (dot <= 0) return;
    const namespace = id.slice(0, dot);
    const key = id.slice(dot + 1);
    if (computedNs.has(namespace.split('.').pop() as string)) return;
    if (used.has(key)) return;
    dead.push({ key, namespace });
  });
  dead.sort((a, b) => (a.namespace + a.key).localeCompare(b.namespace + b.key));
  return dead;
}

const label = (d: DeadKey) => `${d.namespace}.${d.key}`;

describe('D1 死键棘轮：不允许新增「声明了却不落地」的文案键', () => {
  it('扫描结果不超过台账基数，且未出现台账外的新死键', () => {
    const dead = scanDeadKeys();
    const known = new Set((baseline.keys as DeadKey[]).map(label));
    const added = dead.filter((d) => !known.has(label(d)));

    expect(
      added.map(label),
      `新增死键必须接线、登记 freeze，或属于 §1.2 的假阳性形态并登记 live：\n  ${added.map(label).join('\n  ')}`,
    ).toEqual([]);

    expect(
      dead.length,
      `死键数 ${dead.length} 超过棘轮上限 ${I18N_DEAD_CEILING}；只许降，降值须同步 i18n-dead-baseline.json`,
    ).toBeLessThanOrEqual(I18N_DEAD_CEILING);
  });

  it('台账自洽：ceiling === keys.length === 实测数', () => {
    expect(baseline.ceiling).toBe(baseline.keys.length);
    expect(scanDeadKeys().length).toBe(baseline.ceiling);
    expect(I18N_DEAD_CEILING).toBe(baseline.ceiling);
  });

  it('台账的每一条都仍是死键（台账过期会红，逼迫同步）', () => {
    const dead = new Set(scanDeadKeys().map(label));
    const stale = (baseline.keys as DeadKey[]).map(label).filter((k) => !dead.has(k));
    expect(stale, `台账里这些键已不再是死键，请把它从 keys 里删掉：\n  ${stale.join('\n  ')}`)
      .toEqual([]);
  });
});

describe('D3 别名识别：先赋给局部变量再下标也算「读了」', () => {
  it('AC-D5：Python 与 Node 两端都不再报 workbench.segmentRefusals.notOnTimeline', () => {
    const dead = scanDeadKeys().map(label);
    // 活键路径：真实命名空间下这个键必须被排除。
    expect(dead).not.toContain('workbench.segmentRefusals.notOnTimeline');
  });

  it('(c) 别名读取让整棵子树豁免；关掉 D3 则重新被报出', () => {
    // 与真实 `i18n.ts` 同形：同一个键在 en / zh 各写一遍，归属到同一命名空间
    // （locale 层被 `},` 弹出），因此 n = 2，构成「译了两遍」。
    const i18nText = [
      'export const translations = {',
      '  workbench: {',
      '    segmentRefusals: {',
      "      notOnTimeline: 'nope',",
      '    },',
      '  },',
      '  other: {',
      "    deadOne: 'x',",
      '  },',
      '  workbench: {',
      '    segmentRefusals: {',
      "      notOnTimeline: '没放到时间轴',",
      '    },',
      '  },',
      '  other: {',
      "    deadOne: '乙',",
      '  },',
      '};',
    ].join('\n');
    const files = [{
      path: 'fake.ts',
      text: [
        'const refusals = tRef.current.workbench.segmentRefusals;',
        'const label = refusals[REFUSAL_KEYS[reason]];',
      ].join('\n'),
    }];

    const withD3 = scanDeadKeys({ i18nText, files, d3: true }).map(label);
    const without = scanDeadKeys({ i18nText, files, d3: false }).map(label);

    expect(withD3).not.toContain('workbench.segmentRefusals.notOnTimeline');
    expect(without).toContain('workbench.segmentRefusals.notOnTimeline');
    // 别名只豁免它自己的子树，不豁免邻居。
    expect(withD3).toContain('other.deadOne');
  });
});

describe('D2 断盲区规则的扫描器判据', () => {
  const i18nText = [
    'export const translations = {',
    '  errors: {',
    "    codeA: 'a',",
    '  },',
    '  solo: {',
    "    onceOnly: 'only here',",
    '  },',
    '  dead: {',
    "    __probe_dead__: 'x',",
    '  },',
    '  errors: {',
    "    codeA: '甲',",
    '  },',
    '  solo: {',
    '    onceOnly: undefined as unknown as string,',
    '  },',
    '  dead: {',
    "    __probe_dead__: '乙',",
    '  },',
    '};',
  ].join('\n');

  it('(a) 译了两遍且无人读的假键会被扫出', () => {
    expect(scanDeadKeys({ i18nText, files: [{ path: 'fake.ts', text: 'const x = 1;' }] }).map(label))
      .toContain('dead.__probe_dead__');
  });

  it('(b) 被 t.errors[code] 直接消费的命名空间不被误报', () => {
    const files = [{ path: 'fake.ts', text: 'const msg = t.errors[code];' }];
    expect(scanDeadKeys({ i18nText, files }).map(label)).not.toContain('errors.codeA');
  });

  it('(d) 只译了一遍的键不纳入判定', () => {
    const files = [{ path: 'fake.ts', text: 'const x = 1;' }];
    // `solo.onceOnly` 在 zh 侧不是字面量条目 → 只有 1 条，不构成「译了两遍」。
    expect(scanDeadKeys({ i18nText, files }).map(label)).not.toContain('solo.onceOnly');
  });
});

describe('台账 dispositions 的约束（AC-D6 / C7）', () => {
  type Disposition = { key: string; action: 'wire' | 'delete' | 'freeze' | 'live'; reason: string };
  const dispositions = baseline.dispositions as Disposition[];

  it('wire / delete 的键不得留在 keys 里', () => {
    const keys = new Set((baseline.keys as DeadKey[]).map(label));
    const leaked = dispositions
      .filter((d) => d.action === 'wire' || d.action === 'delete')
      .map((d) => d.key)
      .filter((k) => keys.has(k));
    expect(leaked, `已裁决为 ${'wire/delete'} 的键不应再计入 keys：${leaked.join(', ')}`)
      .toEqual([]);
  });

  it('AC-D6：live 条目必须是「扫描器不报、但字典里仍在」', () => {
    const dead = new Set(scanDeadKeys().map(label));
    const i18nText = readFileSync(I18N_PATH, 'utf-8');
    for (const live of dispositions.filter((d) => d.action === 'live')) {
      const lastSegment = live.key.split('.').pop() as string;
      // 反向失败：若某轮真的把这个键删了，台账即为过期，这里必须红。
      expect(
        i18nText.includes(`${lastSegment}:`),
        `live 台账过期：${live.key} 已不在 i18n.ts 中。若确为误删请恢复，若确为废弃请改为 delete`,
      ).toBe(true);
      expect(dead.has(live.key), `${live.key} 被登记为 live，但扫描器仍把它报成死键`).toBe(false);
    }
  });

  it('freeze / live 的理由写了足够内容（>= 20 字符）', () => {
    for (const d of dispositions) {
      if (d.action !== 'freeze' && d.action !== 'live') continue;
      expect(d.reason.length, `${d.key} 的 reason 过短，无法供后续轮次判断`).toBeGreaterThanOrEqual(20);
    }
  });
});
