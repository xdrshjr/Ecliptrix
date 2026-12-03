/**
 * @vitest-environment node
 *
 * audit-261202-residual-hardening §2.1 T-3 — the account-centre ratchet.
 *
 * Why a separate ratchet: the main scan in
 * `src/lib/__tests__/noDirectApiTimestampParse.test.ts` only flags a bare
 * `new Date(...)` / `Date.parse(...)` **on a line that also names an API field**.
 * `AccountCentreDialog`'s old hand-rolled `relative()` was
 *
 *     const at = Date.parse(iso);
 *
 * — no field name on that line — so the main scan could never see it, even
 * though it was the second dialect of relative time in the tree (RH-4). This
 * file pins the component directly instead of widening the shared regex.
 */

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = readFileSync(resolve(__dirname, '..', 'AccountCentreDialog.tsx'), 'utf-8');

describe('AccountCentreDialog — relative time comes from apiTime', () => {
  it('does not hand-roll relative time', () => {
    // The local `relative()` dialect is gone.
    expect(src).not.toMatch(/\bDate\.parse\(/);
    // The shared helper is used instead.
    expect(src).toMatch(/formatRelativeTime\(/);
  });

  it('passes the FULL translations object, not the `auth` subtree', () => {
    // P0-2: `formatRelativeTime` reads `t.common.relativeTime.*`, which does not
    // exist under `translations[locale].auth`. Handing it the subtree throws a
    // TypeError for any value under 60 s (or in the future).
    expect(src).toMatch(/const full = translations\[locale\];/);
    expect(src).toMatch(/formatRelativeTime\([^)]*\bfull\)/);
    // The subtree stays for copy only; it must never reach the helper.
    expect(src).not.toMatch(/formatRelativeTime\([^)]*,\s*t\)/);
  });
});
