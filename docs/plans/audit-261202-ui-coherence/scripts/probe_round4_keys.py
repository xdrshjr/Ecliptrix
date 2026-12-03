# -*- coding: utf-8 -*-
"""Round-4 confirmation probe: which audit-remediation i18n keys are declared but never rendered?"""
import re
from pathlib import Path

KEYS = [
    'estimatedDuration', 'actualDuration', 'estimatedTotal', 'notOnTimeline',
    'comingSoonBadge', 'transitionsShortcut', 'transitionsRequireSelection',
    'sampleBadge', 'clearSample', 'startFromSample', 'sortLabel', 'clearSearch',
    'scriptNotOnTimeline', 'dismissHint', 'segmentsCount', 'sentencesCount',
]

src = []
for root in ('src/components', 'src/app', 'src/hooks', 'src/lib'):
    p = Path(root)
    if p.exists():
        for f in p.rglob('*.ts*'):
            if f.suffix in ('.ts', '.tsx') and '__tests__' not in f.parts and '.test.' not in f.name:
                src.append(f)

blobs = {f: f.read_text(encoding='utf-8', errors='replace') for f in src}

print('%-28s %-8s %s' % ('key', 'render#', 'files'))
print('-' * 78)
for k in KEYS:
    pat = re.compile(r'\.' + re.escape(k) + r'\b')
    users = [str(f).replace('\\\\', '/') for f, t in blobs.items() if pat.search(t)]
    print('%-28s %-8d %s' % (k, len(users), ', '.join(u.split('/')[-1] for u in users[:4])))

print()
print('--- duration rendering in the two panels ---')
for f in ('src/components/video/ScriptPanel.tsx',
          'src/components/video/timeline/TimelinePanel.tsx',
          'src/components/video/timeline/TrackBar.tsx',
          'src/components/video/components/SegmentCard/SegmentCard.tsx'):
    p = Path(f)
    if not p.exists():
        print('%-62s MISSING' % f)
        continue
    ls = p.read_text(encoding='utf-8').splitlines()
    hits = [(i, l.strip()) for i, l in enumerate(ls, 1)
            if ('toFixed(1)' in l and 's' in l) or 'formatDuration' in l or '\.s`' in l]
    print('%-62s %d hit(s)' % (f, len(hits)))
    for i, t in hits[:6]:
        print('     %5d| %s' % (i, t[:120]))
