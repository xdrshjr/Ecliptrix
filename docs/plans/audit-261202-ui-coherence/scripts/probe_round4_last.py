# -*- coding: utf-8 -*-
"""Round-4 last probe: #7 toolbar degrade and #17 new-category hit area."""
from pathlib import Path


def dump(path, start, end):
    p = Path(path)
    if not p.exists():
        print('MISSING', path)
        return
    ls = p.read_text(encoding='utf-8').splitlines()
    print('== %s  %d..%d of %d' % (path, start, end, len(ls)))
    for i in range(start - 1, min(end, len(ls))):
        print('%5d| %s' % (i + 1, ls[i]))
    print()


dump('src/components/video/projects/VideoProjectListView.tsx', 396, 480)
dump('src/components/video/projects/ProjectSidebar.tsx', 160, 190)
