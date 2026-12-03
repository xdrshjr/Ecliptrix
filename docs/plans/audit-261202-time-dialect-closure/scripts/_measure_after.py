"""List RULE A hits and RULE B hit blocks with their measured start lines.

Mirrors the ratchet in src/lib/__tests__/noDirectApiTimestampParse.test.ts so the
allowlist keys are taken from measurement, never from memory.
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
PARSING = re.compile(r'new Date\(\s*[^)\s]|Date\.parse\(')
API_ISH = re.compile(
    r'\b(created_at|updated_at|deleted_at|last_opened_at|last_checked_at|last_updated_at'
    r'|checked_at|upload_time|exported_at|exportedAt|lastSeenAt|lastVerifiedAt|createdAt'
    r'|updatedAt|publishedAt|appliedVoiceAt|mtime|isoStr|savedAt|lastSavedAt|iso)\b'
)
FUNC_HEAD = re.compile(r'^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)')
ARROW_HEAD = re.compile(
    r'^\s*(?:export\s+)?const\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:async\s*)?'
    r'(?:function\b|\([^)]*\)\s*(?::[^=]+)?=>|[A-Za-z_$][\w$]*\s*=>|\()'
)


def comment_lines(lines):
    out, in_block = set(), False
    for i, line in enumerate(lines):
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


def strip_tail(line):
    return re.sub(r'//.*$', '', re.sub(r'/\*.*?\*/', '', line))


def blocks(lines):
    out, start, name, body, depth = [], 0, '<module>', [], 0
    for i, line in enumerate(lines):
        head = FUNC_HEAD.match(line) or ARROW_HEAD.match(line)
        if depth == 0 and head:
            if body:
                out.append((start + 1, name, body))
            body, start, name = [], i, head.group(1)
        body.append(line)
        depth += line.count('{') - line.count('}')
    if body:
        out.append((start + 1, name, body))
    return out


a_hits, b_hits = [], []
for f in FILES:
    lines = io.open(f, encoding='utf-8').read().splitlines()
    skip = comment_lines(lines)
    for i, line in enumerate(lines):
        if i in skip:
            continue
        if DATE_PARSE.search(strip_tail(line)):
            a_hits.append((f, i + 1, line.strip()[:100]))
    for start, name, body in blocks(lines):
        code = '\n'.join(strip_tail(l) for i, l in enumerate(body) if start - 1 + i not in skip)
        if PARSING.search(code) and API_ISH.search(code):
            b_hits.append((f, start, name))

print('=== RULE A hits: %d lines / %d files' % (len(a_hits), len({h[0] for h in a_hits})))
for f, ln, text in a_hits:
    print('   %s:%d | %s' % (f, ln, text))
print()
print('=== RULE B hit blocks: %d / %d files' % (len(b_hits), len({h[0] for h in b_hits})))
for f, start, name in b_hits:
    print('   %s:%d  %s' % (f, start, name))
