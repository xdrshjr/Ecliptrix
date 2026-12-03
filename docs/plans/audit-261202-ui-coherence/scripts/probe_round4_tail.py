# -*- coding: utf-8 -*-
"""Round-4 tail probe: #17 close-tab / 项目操作 hit areas, #21 segment duration wording."""
import re
from pathlib import Path


def show(path, needles, width=150):
    p = Path(path)
    if not p.exists():
        print('MISSING', path)
        return
    ls = p.read_text(encoding='utf-8').splitlines()
    print('== %s (%d lines)' % (path, len(ls)))
    n = 0
    for i, l in enumerate(ls, 1):
        if any(x in l for x in needles):
            print('%5d| %s' % (i, l.strip()[:width]))
            n += 1
    if n == 0:
        print('     (none)')
    print()


show('src/components/VerticalTaskbar.tsx', ['close', 'Close'])
show('src/components/video/projects/ProjectCard.tsx', ['w-6 h-6', 'menu', 'Menu', 'aria-label'])
show('src/components/video/components/SegmentCard/SegmentCard.tsx', ['duration', 'toFixed'])
print('--- i18n: workbench.segmentCard.duration ---')
ls = Path('src/lib/i18n.ts').read_text(encoding='utf-8').splitlines()
for i, l in enumerate(ls, 1):
    if 'segmentCard' in l and 'duration' in l:
        print('%5d| %s' % (i, l.strip()[:140]))
