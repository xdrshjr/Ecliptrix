"""Reviewer experiment 4: check the facts the spec asserts about specific files.

- Do every ALLOW row point at a real file?
- Does the component that gets a new `formatAbsoluteDateTime(x, locale, t, ...)`
  call actually have `locale` / `t` in scope?
- How many hand-written "append Z when no offset" sites exist (spec claims 3)?
"""
import io
import re
import sys

sys.stdout.reconfigure(encoding='utf-8')

ALLOW_FILES = [
    'src/lib/apiTime.ts',
    'src/lib/utils/dateFormat.ts',
    'src/lib/utils/localAudioManager.ts',
    'src/hooks/useTasks.ts',
    'src/components/video/ScriptPanel.tsx',
    'src/components/video/cover/coverResourceUtils.ts',
    'src/components/video/components/VideoChatWindow/ContextRing.tsx',
    'src/components/video/components/VideoSearchModal/VideoSearchModal.tsx',
    'src/components/video/services/youtubeVideoSearchService.ts',
    'src/components/video/services/imageSearchService.ts',
    'src/components/video/hooks/materialManagement/useMaterialGeneration.ts',
    'src/components/video/components/VideoChatWindow/timeline/utils.ts',
]

import os

print('--- ALLOW file existence')
for f in ALLOW_FILES:
    print('   %-5s %s' % ('OK' if os.path.exists(f) else 'MISS', f))

print()
print('--- locale/t in scope for each component getting a new call')
TARGETS = [
    'src/components/auth/AccountMenu.tsx',
    'src/components/settings/YouTubeSettingsPanel.tsx',
    'src/components/video/components/StoryboardScriptTab/PackSelector.tsx',
    'src/components/video/components/MyMaterialsModal/MyMaterialsModal.tsx',
    'src/components/video/components/VideoAnalysisModal/VideoAnalysisModal.tsx',
    'src/components/video/cover/CoverRevisionHistory.tsx',
    'src/components/video/workbench/SaveStatusIndicator.tsx',
    'src/components/video/projects/VideoEditorContainer.tsx',
]
for f in TARGETS:
    text = io.open(f, encoding='utf-8').read()
    uses_hook = 'useLocale()' in text
    gets_locale = bool(re.search(r'const\s*\{[^}]*\blocale\b[^}]*\}\s*=\s*useLocale\(\)', text))
    gets_t = bool(re.search(r'const\s*\{[^}]*\bt\b[^}]*\}\s*=\s*useLocale\(\)', text))
    print('   %-70s hook=%-5s destructures locale=%-5s t=%s'
          % (f, uses_hook, gets_locale, gets_t))

print()
print('--- hand-written "append Z when no offset" sites (production src)')
ZRULE = re.compile(r'\$\{[^}]*\}\s*Z`|`\$\{[^`]*\}\s*Z`|\)\s*\?\s*[^:\n]+\s*:\s*`\$\{')
import subprocess
FILES = [
    f for f in subprocess.run(['git', 'ls-files', 'src'], capture_output=True, text=True).stdout.split('\n')
    if f.endswith(('.ts', '.tsx')) and '__tests__' not in f and not re.search(r'\.test\.tsx?$', f)
]
n = 0
for f in FILES:
    for i, line in enumerate(io.open(f, encoding='utf-8').read().splitlines()):
        s = line.lstrip()
        if s.startswith('*') or s.startswith('//'):
            continue
        if re.search(r'\}\s*Z`', line):
            n += 1
            print('   %s:%d | %s' % (f, i + 1, line.strip()[:90]))
print('   total:', n)
