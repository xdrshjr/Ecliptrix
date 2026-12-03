"""Pin down the exact block accounting for v2 §2.2 / §10.

Reuses the SAME corrected splitter as _rev_probe_final.py, then classifies every
hit block as ALLOW (would be exempted) or FIX (must be edited), so the document's
"22 blocks = N fix + M allow" statement is measured, not estimated.
"""
import io
import re
import subprocess
import sys

sys.stdout.reconfigure(encoding='utf-8')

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

FILES = [
    f
    for f in subprocess.run(['git', 'ls-files', 'src'], capture_output=True, text=True).stdout.split('\n')
    if f.endswith(('.ts', '.tsx')) and '__tests__' not in f and not re.search(r'\.test\.tsx?$', f)
]

FILE_ALLOW = {
    'src/lib/apiTime.ts',
    'src/lib/utils/dateFormat.ts',
    'src/lib/utils/localAudioManager.ts',
    'src/hooks/useTasks.ts',
    'src/components/video/ScriptPanel.tsx',
    'src/components/video/cover/coverResourceUtils.ts',
}
BLOCK_ALLOW = {
    'src/components/video/cover/coverTimeline.ts:44',
    'src/components/video/effects/effectsTimeline.ts:25',
    'src/components/video/lib/segments/segmentLinks.ts:158',
    'src/lib/video-editing-agent/tools/webToolAdapter.ts:164',
    'src/lib/video-editing-agent/tools/workspaceTools.ts:78',
    'src/components/video/cover/CoverCandidates.tsx:8',
    'src/components/video/components/MyMaterialsModal/MyMaterialsModal.tsx:16',
    'src/components/video/cover/CoverRevisionHistory.tsx:14',
}


def blocks(path):
    lines = io.open(path, encoding='utf-8').read().splitlines()
    start, name, body, depth = 0, '<module>', [], 0
    for i, line in enumerate(lines):
        head = FUNC_HEAD.match(line) or ARROW_HEAD.match(line)
        if depth == 0 and head:
            if body:
                yield start + 1, name, body
            body, start, name = [], i, head.group(1)
        body.append((i + 1, line))
        depth += line.count('{') - line.count('}')
    if body:
        yield start + 1, name, body


hits, allow, fix = 0, [], []
for f in FILES:
    for start, name, body in blocks(f):
        joined = '\n'.join(t for _, t in body)
        if PARSING.search(joined) and API_ISH.search(joined):
            hits += 1
            key = '%s:%d' % (f, start)
            if f in FILE_ALLOW or key in BLOCK_ALLOW:
                allow.append((key, name))
            else:
                fix.append((key, name))

print('total hit blocks:', hits)
print('ALLOW (exempted) :', len(allow))
for k, n in allow:
    print('    ALLOW  %-72s %s' % (k, n))
print('FIX (must edit)  :', len(fix))
for k, n in fix:
    print('    FIX    %-72s %s' % (k, n))
print()
print('check: %d + %d = %d (must equal %d)' % (len(allow), len(fix), len(allow) + len(fix), hits))
