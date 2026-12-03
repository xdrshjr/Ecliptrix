"""Reviewer experiment: run the spec's R-1 'function-body co-occurrence' criterion
verbatim on the files the spec plans to fix, to see which fixes the guard actually covers.

Usage: python docs/plans/audit-261202-time-dialect-closure/scripts/_rev_probe_r1.py
"""
import io
import re
import sys

sys.stdout.reconfigure(encoding='utf-8')

FUNC_HEAD = re.compile(r'^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)')
ARROW_HEAD = re.compile(
    r'^\s*(?:export\s+)?const\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:async\s*)?'
)
PRODUCER = re.compile(r'new Date\(\s*\)|new Date\(\s*0\s*\)')
PARSING = re.compile(r'new Date\(\s*[^)\s]|Date\.parse\(')
API_ISH = re.compile(
    r'\b(created_at|updated_at|deleted_at|last_opened_at|last_checked_at|last_updated_at'
    r'|checked_at|upload_time|exported_at|exportedAt|lastSeenAt|lastVerifiedAt|createdAt'
    r'|updatedAt|publishedAt|appliedVoiceAt|mtime|isoStr|savedAt|lastSavedAt|iso)\b'
)

TARGETS = [
    'src/components/video/cover/CoverCandidates.tsx',
    'src/components/browser/AgentActivityRail.tsx',
    'src/components/video/lib/segments/segmentLinks.ts',
    'src/components/video/projects/VideoEditorContainer.tsx',
    'src/lib/api/authBridge.ts',
]


def blocks(path):
    lines = io.open(path, encoding='utf-8').read().splitlines()
    start, name, body, depth = 0, '<module>', [], 0
    for i, line in enumerate(lines):
        head = FUNC_HEAD.match(line) or ARROW_HEAD.match(line)
        if head and (name != '<module>' or body) and depth <= 1:
            yield start + 1, name, body
            body, start, name = [], i, head.group(1)
            depth = 0
        elif not body and head:
            start, name = i, head.group(1)
        body.append((i + 1, line))
        depth += line.count('{') - line.count('}')
        if body and depth <= 0 and line.strip().endswith('}'):
            yield start + 1, name, body
            body, name, start = [], '<module>', i + 1
    if body:
        yield start + 1, name, body


for path in TARGETS:
    print('=== %s' % path)
    total = 0
    for start, name, body in blocks(path):
        joined = '\n'.join(text for _, text in body)
        parsing = PARSING.search(joined)
        apish = API_ISH.search(joined)
        if parsing and apish:
            total += 1
            print('   HIT  block %s:%d  name=%s  (lines %d..%d)'
                  % (path, start, name, body[0][0], body[-1][0]))
    print('   hits:', total)
    # what the bare-parse rule would find instead
    bare = [
        (i + 1, line.strip())
        for i, line in enumerate(io.open(path, encoding='utf-8').read().splitlines())
        if 'Date.parse(' in line
    ]
    for ln, text in bare:
        print('   Date.parse at %d: %s' % (ln, text[:100]))
    print()
