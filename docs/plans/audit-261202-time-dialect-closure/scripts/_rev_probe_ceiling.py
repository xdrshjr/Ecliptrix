"""Reviewer experiment 2: exact occurrence counts (findall, not per-line) so the
`ISOFORMAT_CEILING = 51` claim can be pinned without an implementation surprise.
"""
import io
import re
import subprocess
import sys

sys.stdout.reconfigure(encoding='utf-8')

PY = subprocess.run(
    ['git', 'ls-files', 'backend-services/basic-service/app'], capture_output=True, text=True
).stdout.split('\n')
PY = [f for f in PY if f.endswith('.py')]

occurrences = 0
lines_with = 0
for f in PY:
    text = io.open(f, encoding='utf-8').read()
    n = len(re.findall(r'\.isoformat\(\)', text))
    occurrences += n
    for line in text.splitlines():
        if re.search(r'\.isoformat\(\)', line):
            lines_with += 1

print('occurrences (findall, what the test counts):', occurrences)
print('lines containing .isoformat():              ', lines_with)
print('ceiling proposed by spec:', 51)
print('after removing the 6 forbidden forms -> occurrences:', occurrences - 6)
