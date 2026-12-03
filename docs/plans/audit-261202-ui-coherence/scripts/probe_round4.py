# -*- coding: utf-8 -*-
"""Round-4 evidence probe for docs/reqs/261202 (22 findings).

Read-only. Prints one line per audit item with the concrete file/line signal
that decides FIXED / RESIDUAL. Nothing here mutates the working tree.
"""
from pathlib import Path

ROOT = Path('.')


def lines(path):
    p = ROOT / path
    if not p.exists():
        return None
    return p.read_text(encoding='utf-8').splitlines()


def find(path, *needles):
    """Return [(lineno, text)] for lines containing every needle in `needles`."""
    ls = lines(path)
    if ls is None:
        return None
    out = []
    for i, l in enumerate(ls, 1):
        if all(n in l for n in needles):
            out.append((i, l.strip()))
    return out


def report(tag, path, hits, limit=4):
    if hits is None:
        print('%-5s MISSING %s' % (tag, path))
        return
    print('%-5s %s -> %d hit(s)' % (tag, path, len(hits)))
    for i, t in hits[:limit]:
        print('        %d: %s' % (i, t[:150]))


# ---- #1 stale selectedProjectId self-heal -------------------------------
report('#1a', 'src/components/Container.tsx', find('src/components/Container.tsx', 'selectedProjectId'))
report('#1b', 'src/components/video/projects/VideoProjectListView.tsx',
       find('src/components/video/projects/VideoProjectListView.tsx', 'onProjectMissing') or [])
report('#1c', 'src/components/video/projects/VideoProjectListView.tsx',
       find('src/components/video/projects/VideoProjectListView.tsx', 'retry'))

# ---- #2/#3 time dialect (closed in round 2/3) --------------------------
report('#2', 'src/lib/apiTime.ts', find('src/lib/apiTime.ts', 'parseApiTimestamp'))

# ---- #4 banner occlusion ----------------------------------------------
report('#4a', 'src/app/page.tsx', find('src/app/page.tsx', 'GateNotices'))
report('#4b', 'src/components/auth/SessionGate.tsx', find('src/components/auth/SessionGate.tsx', 'fixed'))

# ---- #5 sample script injected into new projects ----------------------
report('#5a', 'src/components/video/VideoEditingInterface.tsx',
       find('src/components/video/VideoEditingInterface.tsx', 'MockScriptSegments'))
report('#5b', 'src/components/video/ScriptPanel.tsx',
       find('src/components/video/ScriptPanel.tsx', 'isEmpty'))

# ---- #6 locale snapshot (closed round 2) ------------------------------
report('#6', 'src/lib/resolveI18nKey.ts', find('src/lib/resolveI18nKey.ts', 'export'))

# ---- #7 duplicate primary button --------------------------------------
report('#7a', 'src/components/video/projects/VideoProjectListView.tsx',
       find('src/components/video/projects/VideoProjectListView.tsx', 'variant'))
report('#7b', 'src/components/video/projects/ProjectEmptyState.tsx',
       find('src/components/video/projects/ProjectEmptyState.tsx', 'Button'))

# ---- #8 clear search ---------------------------------------------------
report('#8', 'src/components/video/projects/VideoProjectListView.tsx',
       find('src/components/video/projects/VideoProjectListView.tsx', 'clearSearch'))

# ---- #9 sort/filter duplicate wording ---------------------------------
report('#9a', 'src/components/video/projects/VideoProjectListView.tsx',
       find('src/components/video/projects/VideoProjectListView.tsx', 'sortLabel'))
report('#9b', 'src/lib/i18n.ts', find('src/lib/i18n.ts', 'sortRecent'))

# ---- #10 narrow viewport ------------------------------------------------
report('#10', 'src/components/video/projects/VideoProjectListView.tsx',
       find('src/components/video/projects/VideoProjectListView.tsx', 'sm:w-64'))

# ---- #11 settings searchable -------------------------------------------
report('#11', 'src/components/settings/SettingsSidebar.tsx',
       find('src/components/settings/SettingsSidebar.tsx', 'searchRef'))

# ---- #12 transitions coming-soon ---------------------------------------
report('#12', 'src/components/video/timeline/TimelineToolbar.tsx',
       find('src/components/video/timeline/TimelineToolbar.tsx', 'comingSoon'))

# ---- #13 undo delete / trash -------------------------------------------
report('#13a', 'src/lib/api/videoProjects.ts', find('src/lib/api/videoProjects.ts', 'restore'))
report('#13b', 'src/components/video/projects/VideoProjectListView.tsx',
       find('src/components/video/projects/VideoProjectListView.tsx', 'undo'))
report('#13c', 'backend-services/basic-service/app/services/trash_purge.py',
       find('backend-services/basic-service/app/services/trash_purge.py', 'def '))

# ---- #15 search a11y name ----------------------------------------------
report('#15', 'src/components/video/projects/VideoProjectListView.tsx',
       find('src/components/video/projects/VideoProjectListView.tsx', 'videoProjects.search'))

# ---- #16 gate-disabled leak --------------------------------------------
report('#16', 'src/components/auth/AccountMenu.tsx',
       find('src/components/auth/AccountMenu.tsx', 'gate-disabled'))
report('#16b', 'src/components/auth/AccountMenu.tsx',
       find('src/components/auth/AccountMenu.tsx', 'localOnly') or [])

# ---- #17 hit areas ------------------------------------------------------
report('#17a', 'src/styles/globals.css', find('src/styles/globals.css', '.taskbar-tab'))
report('#17b', 'src/styles/globals.css', find('src/styles/globals.css', 'min-height: 24px'))

# ---- #18 save status three states --------------------------------------
report('#18', 'src/components/video/workbench/SaveStatusIndicator.tsx',
       find('src/components/video/workbench/SaveStatusIndicator.tsx', 'isIdle') or
       find('src/components/video/workbench/SaveStatusIndicator.tsx', 'idle'))

# ---- #19 empty state sample entry --------------------------------------
report('#19', 'src/components/video/projects/ProjectEmptyState.tsx',
       find('src/components/video/projects/ProjectEmptyState.tsx', 'Sample') or
       find('src/components/video/projects/ProjectEmptyState.tsx', 'sample'))

# ---- #20 category grouping ---------------------------------------------
report('#20', 'src/components/video/projects/ProjectSidebar.tsx',
       find('src/components/video/projects/ProjectSidebar.tsx', 'aria-expanded'))

# ---- #21 estimated vs actual duration ----------------------------------
report('#21a', 'src/components/video/ScriptPanel.tsx',
       find('src/components/video/ScriptPanel.tsx', 'stimated'))
report('#21b', 'src/components/video/timeline/TimelinePanel.tsx',
       find('src/components/video/timeline/TimelinePanel.tsx', 'ctual'))

# ---- #22 chat empty state ----------------------------------------------
report('#22', 'src/components/chat/ChatInterface.tsx',
       find('src/components/chat/ChatInterface.tsx', 'onUsePreset'))

print()
print('--- i18n key presence (en vs zh must both exist) ---')
ls = lines('src/lib/i18n.ts') or []
for key in ('startFromSample', 'sortLabel', 'clearSearch', 'searchSettings',
            'featureComingSoon', 'sampleContent', 'estimatedDuration',
            'actualDuration', 'retryLoadProjects', 'localOnlyAccount',
            'searchProjects'):
    n = sum(1 for l in ls if key + ':' in l)
    print('%-24s %d occurrence(s)' % (key, n))
