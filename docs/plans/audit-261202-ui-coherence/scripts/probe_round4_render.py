# -*- coding: utf-8 -*-
"""Round-4 final probe: are the four PARTIAL items actually RENDERED, not just present in i18n?"""
from pathlib import Path


def grep(path, *needles, limit=30):
    p = Path(path)
    if not p.exists():
        print('MISSING', path)
        return 0
    ls = p.read_text(encoding='utf-8').splitlines()
    hits = []
    for i, l in enumerate(ls, 1):
        if all(x in l for x in needles):
            hits.append((i, l.strip()[:160]))
    print('== %s (%d lines) -> %d hit(s) for %r' % (path, len(ls), len(hits), needles))
    for i, t in hits[:limit]:
        print('%5d| %s' % (i, t))
    print()
    return len(hits)


# --- #21: are 预估 / 实际 duration labels RENDERED anywhere? ---
grep('src/components/video/ScriptPanel.tsx', 'estimatedDuration')
grep('src/components/video/timeline/TimelinePanel.tsx', 'actualDuration')
grep('src/components/video/ScriptPanel.tsx', 'duration')
for f in ('src/components/video/ScriptPanel.tsx',
          'src/components/video/timeline/TimelinePanel.tsx',
          'src/components/video/components/SegmentCard/SegmentCardList.tsx',
          'src/components/video/components/SegmentCard/SegmentCard.tsx'):
    grep(f, 'estimatedDuration')
    grep(f, 'actualDuration')

# --- #5: sample badge + clear-sample actually rendered? ---
for f in ('src/components/video/ScriptPanel.tsx',
          'src/components/video/components/SegmentCard/SegmentCardList.tsx',
          'src/components/video/components/SegmentCard/SegmentCard.tsx'):
    grep(f, 'sampleBadge')
    grep(f, 'clearSample')

# --- #7: toolbar primary button degrade ---
grep('src/components/video/projects/VideoProjectListView.tsx', 'newProject')
grep('src/components/video/projects/VideoProjectListView.tsx', 'isFiltering')
grep('src/components/video/projects/VideoProjectListView.tsx', 'total')

# --- #17: 新建分类 hit area ---
grep('src/components/video/projects/ProjectSidebar.tsx', 'newCategory')
grep('src/components/video/projects/ProjectSidebar.tsx', 'w-4 h-4')
