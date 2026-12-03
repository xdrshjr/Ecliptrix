"""Reviewer experiment 5 (consolidated, decides the v2 numbers).

Why: the spec's R-1 splitter cuts a function body at ANY `const x = ...` line
(`depth <= 1`), so a body that declares a variable after its parse call is
truncated BEFORE the parse call. Two of the four hand-written-`Z` bypasses the
spec promises to lock therefore score ZERO.

This script measures:
  RULE A  any production `Date.parse(` (line-level, comment-aware)  -> the strong rule
  RULE B  any `new Date(<non-empty arg>)` (line-level)               -> the weak rule

and, for reference, the spec's own R-1 with a CORRECTED splitter
(top-level heads only; arrow head must contain `=>` or `function`).
"""
import io
import re
import subprocess
import sys

sys.stdout.reconfigure(encoding='utf-8')

FILES = [
    f
    for f in subprocess.run(['git', 'ls-files', 'src'], capture_output=True, text=True).stdout.split('\n')
    if f.endswith(('.ts', '.tsx')) and '__tests__' not in f and not re.search(r'\.test\.tsx?$', f)
]

DATE_PARSE = re.compile(r'Date\.parse\(')
NEW_DATE_ARG = re.compile(r'new Date\(\s*[^)\s]')


def comment_lines(path):
    """Indices (0-based) of lines that are inside a block comment or are // lines."""
    out = set()
    in_block = False
    for i, line in enumerate(io.open(path, encoding='utf-8').read().splitlines()):
        s = line.strip()
        if in_block:
            out.add(i)
            if '*/' in s:
                in_block = False
            continue
        if s.startswith('/*'):
            out.add(i)
            if '*/' not in s:
                in_block = True
            continue
        if s.startswith('*') or s.startswith('//'):
            out.add(i)
    return out


def scan(pattern):
    hits = []
    for f in FILES:
        skip = comment_lines(f)
        for i, line in enumerate(io.open(f, encoding='utf-8').read().splitlines()):
            if i in skip:
                continue
            if pattern.search(line):
                hits.append((f, i + 1, line.strip()[:95]))
    return hits


for label, pat in (('RULE A  Date.parse(', DATE_PARSE), ('RULE B  new Date(<arg>)', NEW_DATE_ARG)):
    hits = scan(pat)
    print('=== %s' % label)
    print('    lines:', len(hits), ' files:', len({h[0] for h in hits}))
    for f, ln, text in hits:
        print('    %s:%d | %s' % (f, ln, text))
    print()

# --- reference: spec R-1 with a CORRECTED splitter -------------------------
FUNC_HEAD = re.compile(r'^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)')
ARROW_HEAD = re.compile(
    r'^\s*(?:export\s+)?const\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:async\s*)?'
    r'(?:function\b|\([^)]*\)\s*(?::[^=]+)?=>|[A-Za-z_$][\w$]*\s*=>|\()'
)
PARSING = re.compile(r'new Date\(\s*[^)\s]|Date\.parse\(')
API_ISH = re.compile(
    r'\b(created_at|updated_at|deleted_at|last_opened_at|last_checked_at|last_updated_at'
    r'|checked_at|upload_time|exported_at|exportedAt|lastSeenAt|lastVerifiedAt|createdAt'
    r'|updatedAt|publishedAt|appliedVoiceAt|mtime|isoStr|savedAt|lastSavedAt|iso)\b'
)


def blocks(path):
    lines = io.open(path, encoding='utf-8').read().splitlines()
    start, name, body, depth = 0, '<module>', [], 0
    for i, line in enumerate(lines):
        head = FUNC_HEAD.match(line) or ARROW_HEAD.match(line)
        # only start a new top-level block; never cut inside a body
        if depth == 0 and head:
            if body:
                yield start + 1, name, body
            body, start, name = [], i, head.group(1)
        body.append((i + 1, line))
        depth += line.count('{') - line.count('}')
    if body:
        yield start + 1, name, body


print('=== REFERENCE: spec R-1 with corrected splitter (API_ISH gate kept)')
tot = 0
for f in FILES:
    for start, name, body in blocks(f):
        joined = '\n'.join(t for _, t in body)
        if PARSING.search(joined) and API_ISH.search(joined):
            tot += 1
            print('    HIT %s:%d %s (lines %d..%d)' % (f, start, name, body[0][0], body[-1][0]))
print('    blocks:', tot)
