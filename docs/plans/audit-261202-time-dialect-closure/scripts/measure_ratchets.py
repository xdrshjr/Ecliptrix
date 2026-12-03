"""Measure the two ratchets proposed by audit-261202-time-dialect-closure.

Run from the repo root:  python docs/plans/audit-261202-time-dialect-closure/scripts/measure_ratchets.py

1. `body` ratchet: a block (function / arrow) that contains a *parsing* call and also
   mentions an API-ish identifier. Producer forms are excluded:
   `new Date()` (zero args), `new Date(0)`, `new Date().toISOString()`.
2. `locale` ratchet: production files calling toLocaleString / toLocaleTimeString /
   toLocaleDateString.
"""
import io
import re
import subprocess
import sys

sys.stdout.reconfigure(encoding='utf-8')

TS_FILES = [
    f
    for f in subprocess.run(['git', 'ls-files', 'src'], capture_output=True, text=True).stdout.split('\n')
    if f.endswith(('.ts', '.tsx')) and '__tests__' not in f and not re.search(r'\.test\.tsx?$', f)
]

# --- 1. body ratchet -------------------------------------------------------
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

BODY_ALLOW = {
    'src/lib/apiTime.ts': 'the single parser/formatter itself',
    'src/lib/utils/dateFormat.ts': 'generic Date|string|number helper, no API knowledge',
    'src/lib/utils/localAudioManager.ts': 'localFile bookkeeping, timestamps created in-process',
    'src/hooks/useTasks.ts': 'reads localStorage it wrote itself via toISOString()',
    'src/components/video/ScriptPanel.tsx': 'in-memory MaterialItem.createdAt already a Date',
    'src/components/video/cover/coverResourceUtils.ts': 'parseCoverCreatedAt, same UTC rule',
}


def blocks(path):
    """Yield (start_line, name, [(line_no, text)]) for each top-level block."""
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


body_hits = []
for f in TS_FILES:
    if f in BODY_ALLOW:
        continue
    for start, name, body in blocks(f):
        joined = '\n'.join(text for _, text in body)
        if not (PARSING.search(joined) and API_ISH.search(joined)):
            continue
        if not any(PARSING.search(text) for _, text in body):
            continue
        body_hits.append((f, start, name))

print('=== 1. body ratchet (ALLOW excluded)')
print('blocks:', len(body_hits), 'files:', len({h[0] for h in body_hits}))
for f, start, name in sorted(body_hits):
    print('   %s:%d  %s' % (f, start, name))

# --- 2. locale ratchet ----------------------------------------------------
LOCALE = re.compile(r'\.toLocale(?:String|TimeString|DateString)\(')
LOCALE_ALLOW = {
    'src/lib/apiTime.ts': 'the single formatter itself',
    'src/lib/utils/dateFormat.ts': 'generic helper, argument-supplied locale',
    'src/components/video/components/VideoChatWindow/ContextRing.tsx': 'number, not a timestamp',
    'src/components/video/components/VideoSearchModal/VideoSearchModal.tsx': 'number, not a timestamp',
    'src/components/video/services/youtubeVideoSearchService.ts': 'number, not a timestamp',
    'src/components/video/services/imageSearchService.ts': 'number, not a timestamp',
    'src/components/video/hooks/materialManagement/useMaterialGeneration.ts':
        'in-process createdAt used to NAME a file, never displays an API value',
}
locale_hits = []
for f in TS_FILES:
    if f in LOCALE_ALLOW:
        continue
    for i, line in enumerate(io.open(f, encoding='utf-8').read().splitlines()):
        if line.lstrip().startswith(('*', '//')):
            continue
        if LOCALE.search(line):
            locale_hits.append((f, i + 1, line.strip()[:110]))

print()
print('=== 2. locale ratchet (ALLOW excluded)')
print('lines:', len(locale_hits), 'files:', len({h[0] for h in locale_hits}))
for f, ln, text in sorted(locale_hits):
    print('   %s:%d | %s' % (f, ln, text))

# --- 3. backend producer forms -------------------------------------------
PY = subprocess.run(
    ['git', 'ls-files', 'backend-services/basic-service/app'], capture_output=True, text=True
).stdout.split('\n')
PY = [f for f in PY if f.endswith('.py')]
BAD = re.compile(r'isoformat\(\)\s*\+\s*["\']Z["\']|datetime\.now\(\)\.isoformat\(\)|fromtimestamp\([^)]*\)\.isoformat\(\)')
ISO = re.compile(r'\.isoformat\(\)')

bad_hits, iso_total = [], 0
for f in PY:
    for i, line in enumerate(io.open(f, encoding='utf-8').read().splitlines()):
        if line.lstrip().startswith('#'):
            continue
        if BAD.search(line):
            bad_hits.append((f, i + 1, line.strip()[:110]))
        if ISO.search(line):
            iso_total += 1

print()
print('=== 3. backend producer forms')
print('forbidden forms:', len(bad_hits), 'files:', len({h[0] for h in bad_hits}))
for f, ln, text in sorted(bad_hits):
    print('   %s:%d | %s' % (f, ln, text))
print('total .isoformat() occurrences (downward ratchet baseline):', iso_total)
