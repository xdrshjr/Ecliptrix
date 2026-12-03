# -*- coding: utf-8 -*-
"""Round-4 residual probe: the five items whose coarse signal was ambiguous."""
from pathlib import Path


def grep(path, *needles, limit=40):
    p = Path(path)
    if not p.exists():
        print('MISSING', path)
        return
    ls = p.read_text(encoding='utf-8').splitlines()
    print('== %s (%d lines)' % (path, len(ls)))
    n = 0
    for i, l in enumerate(ls, 1):
        if all(x in l for x in needles):
            print('%5d| %s' % (i, l.strip()[:150]))
            n += 1
            if n >= limit:
                break
    if n == 0:
        print('     (no hit for %r)' % (_needles := needles,))
    print()


# #1 stale selectedProjectId self-heal
grep('src/components/Container.tsx', 'NotFound')
grep('src/components/Container.tsx', 'selectedProjectId')
grep('src/components/video/projects/VideoProjectListView.tsx', 'notFound')
grep('src/components/video/projects/VideoProjectListView.tsx', 'onProjectDeleted')

# #5 empty project semantics
grep('src/components/video/VideoEditingInterface.tsx', '2220')
grep('src/components/video/ScriptPanel.tsx', 'segments.length')
grep('src/components/video/ScriptPanel.tsx', 'noScript')

# #7 toolbar primary degrade
grep('src/components/video/projects/VideoProjectListView.tsx', 'newProject')

# #21 estimated duration label
grep('src/lib/i18n.ts', 'estimatedDuration')

# #17 新建分类 hit area
grep('src/components/video/projects/ProjectSidebar.tsx', 'newCategory')

# #5 sample badge
grep('src/lib/i18n.ts', 'sampleBadge')
grep('src/lib/i18n.ts', 'isPlaceholderScript')
