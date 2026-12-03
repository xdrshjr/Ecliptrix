# -*- coding: utf-8 -*-
"""Round-4 focused probe: pin down the residual gaps that the coarse scan left open."""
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


dump('src/components/video/projects/ProjectEmptyState.tsx', 60, 95)
dump('src/components/auth/AccountMenu.tsx', 125, 145)
dump('src/styles/globals.css', 405, 445)
