# -*- coding: utf-8 -*-
"""Round-4 dead-i18n-key scan (v4, reproducible).

Why this exists
---------------
Every previous round of the 261202 audit added i18n keys and added tests that assert
*key presence* (`expect(t.x.y).toBeTruthy()`). Presence is not rendering: a key can be
declared in `en`, mirrored in `zh`, typed in the interface, asserted by a test -- and
still be read by no component.

v3 collected every `.identifier` token used in production source once and set-intersected,
and treated a namespace consumed as `x[code]` as consuming all its members.

v4 adds D3 (spec §2.4 / review P0-2): a namespace can ALSO be consumed through an alias
-- `const refusals = tRef.current.workbench.segmentRefusals; refusals[key]`. The bracket
identifier is then the alias, not the namespace, so v3 reported the whole subtree dead.
That false positive is what made review round 4 want to delete a live key.

Usage:  python -X utf8 scan_dead_i18n_keys.py
Read-only, no arguments, stdlib only. Windows needs `-X utf8` or a GBK console raises
UnicodeEncodeError on the Chinese values.
"""
import re
from pathlib import Path

I18N = Path('src/lib/i18n.ts')
ROOTS = ('src/components', 'src/app', 'src/hooks', 'src/lib')

lines = I18N.read_text(encoding='utf-8').splitlines()

OPEN = re.compile(r'^(\s*)([A-Za-z_][A-Za-z0-9_]*)\s*:\s*\{\s*$')
ENTRY = re.compile(r"^(\s*)([A-Za-z_][A-Za-z0-9_]*)\s*:\s*['\"`]")

# Namespace attribution follows leading indentation, exactly as v3 did. `i18n.ts`
# mixes indent widths, so this re-parents some blocks (a known, documented
# limitation of the baseline, see spec §1.2) -- changing it would move the whole
# baseline and make the ratchet incomparable across rounds.
stack = []       # [(indent, name)]
entries = []     # [(key, parent_tuple)]
for l in lines:
    o = OPEN.match(l)
    if o:
        ind = len(o.group(1))
        while stack and stack[-1][0] >= ind:
            stack.pop()
        stack.append((ind, o.group(2)))
        continue
    e = ENTRY.match(l)
    if e:
        ind = len(e.group(1))
        while stack and stack[-1][0] >= ind:
            stack.pop()
        entries.append((e.group(2), tuple(n for _, n in stack)))
        continue
    s = l.strip()
    if s.startswith('}') or s.startswith('},'):
        ind = len(l) - len(l.lstrip())
        while stack and stack[-1][0] >= ind:
            stack.pop()

counts = {}
for key, parent in entries:
    counts[(key, parent)] = counts.get((key, parent), 0) + 1

# ---- one pass over production source: collect `.<ident>` tokens and `ns[` uses ----
used = set()
computed_ns = set()
IDENT = re.compile(r'\.([A-Za-z_][A-Za-z0-9_]*)')
BRACKET = re.compile(r'([A-Za-z_][A-Za-z0-9_]*)\s*\[')

# D3: `const|let|var <alias> = <t-chain>` where `<alias>` is bracket-indexed in
# the SAME file also consumes every member of that chain. File-scoped on
# purpose: a generic alias name (`t`, `copy`) means different namespaces in
# different files, so pooling corpus-wide would exempt unrelated subtrees.
ALIAS = re.compile(r'\b(?:const|let|var)\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*([^;\n]*)')
TCHAIN = re.compile(r'\b(?:t|tr|translate|tRef\.current)\.((?:[A-Za-z_][A-Za-z0-9_]*\.)*[A-Za-z_][A-Za-z0-9_]*)')

# Measurement switch: False reproduces the pre-D3 count. AC-D5 compares both
# sides; never leave it False in a committed run.
D3_ALIAS_ENABLED = True

files = 0
for root in ROOTS:
    p = Path(root)
    if not p.exists():
        continue
    for f in p.rglob('*.ts*'):
        if f.suffix not in ('.ts', '.tsx'):
            continue
        if '__tests__' in f.parts or '.test.' in f.name or '.spec.' in f.name:
            continue
        files += 1
        t = f.read_text(encoding='utf-8', errors='replace')
        used.update(IDENT.findall(t))
        names = BRACKET.findall(t)
        computed_ns.update(names)
        if D3_ALIAS_ENABLED:
            bracket_here = set(names)
            for alias, rhs in ALIAS.findall(t):
                if alias not in bracket_here:
                    continue
                chain = TCHAIN.search(rhs)
                if chain:
                    # Last segment only: this deliberately matches the
                    # indentation-based attribution above, which files the
                    # `workbench` block under `scriptGenerationModal.workbench`.
                    computed_ns.add(chain.group(1).split('.')[-1])

dead = []
for (key, parent), n in counts.items():
    if n < 2 or not parent:
        continue
    if parent[-1] in computed_ns:
        continue
    if key in used:
        continue
    dead.append((key, '.'.join(parent)))

dead.sort()
print('translated-twice entries : %d' % sum(1 for v in counts.values() if v >= 2))
print('production files scanned : %d' % files)
print('distinct identifiers used: %d' % len(used))
print('DEAD (translated, unread): %d' % len(dead))
print()
for key, path in dead:
    print('  %-34s %s' % (key, path))
