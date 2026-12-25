# Index Configuration

## Excluded Directories
- node_modules
- .git
- dist
- build
- __pycache__
- .venv
- venv
- vendor
- coverage
- .next
- .nuxt
- .cache
- target
- bin
- obj
- .idea
- logs
- temp
- release
- out
- .pytest_cache
- static/uploads
- desktop/build
- desktop/release
- desktop/cache
- backend-services/basic-service/data
- .agentmesh
- .baseline-check
- .bug-diagnosis
- .web-debugger
- .pytest-workspace-import

## Priority Directories
- src/components/video/
- src/components/video/workbench/
- src/components/video/components/SegmentCard/
- src/components/video/components/SegmentDialogs/
- src/components/video/cover/
- src/components/video/timeline/
- src/components/video/playback/
- src/components/video/effects/
- src/components/browser/
- src/components/skillrouter/
- src/components/chat/
- src/components/settings/
- src/components/Onboarding/
- src/lib/api/
- src/lib/video-editing-agent/
- src/lib/effects/
- src/app/api/
- src/contexts/
- src/types/
- src/stores/
- backend-services/basic-service/app/routers/
- backend-services/basic-service/app/services/
- backend-services/basic-service/app/models/
- effects-runtime/
- desktop/main/
- desktop/main/browserWorkspace/

## Tech Stack
- Frontend: Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS 3
- Backend: FastAPI, Python 3.10+, async SQLAlchemy + aiosqlite
- Desktop: Electron (electron-builder), Node child processes for backend + Next standalone + effects worker + agent browser host
- Account server: separate Next.js 15 project in `webserver/` (better-sqlite3, opaque tokens, scrypt)
- Effects: Remotion 4.0.544 + React 19.1.1 in `effects-runtime/` (worker bundle)
- Database: SQLite (aiosqlite); schema via `create_all`, no migrations; SQLite in-memory for tests
- UI: shadcn/ui (new-york style)
- State: React Context API + Zustand stores
- Testing: Vitest (frontend, 673 test files under `src/`), pytest (backend, 223 `test_*.py`),
  35 `webserver/` test files, 15 `desktop/main` node:test suites, packaged-app smoke test

## Index Settings
- Generated: 2026-12-16
- Project Root: M:/takoAI/Ecliptrix
- Index Version: 3.4
- Environments Configured: No

> Regeneration notes (2026-12-16): refreshed end-to-end against disk. Counts now
> recorded in `index.md`: **2,809** application source files (`.ts` 1,504, `.tsx` 606,
> `.py` 535, `.js` 147, `.mjs` 17), **142** Next.js API routes under `src/app/api`,
> **43** feature modules in `app/routers/` (44 `*.py` incl. `__init__.py`) behind **43**
> `include_router` calls + 1 `register(app)`, **22** ORM tables across 5 model
> modules, **180** `*.py` in `app/services/` (79 top-level + 9 subpackages), **704**
> frontend `*.test.*` / `*.spec.*` files under `src/` (716 files inside `__tests__/`),
> **228** backend `test_*.py` (242 `*.py` total), **39** `webserver/` test files,
> **16** service YAML configs, **96** plan folders under `docs/plans/` (91 with a
> `spec.md`), **88** diagnosis folders under `docs/diagnoses/`, **30** `*.test.js`
> under `desktop/main/` (15 top-level + 15 in `browserWorkspace/`).
>
> Drift since the 2026-12-06 build: application source files 2,798 -> 2,809;
> frontend tests 695 -> 704; backend tests 227 -> 228; `src/components/video/`
> source 1,005 -> 1,014; `desktop/main/browserWorkspace/` files 46 -> 47;
> `docs/plans/` folders 98 -> 96 (git shows 95 tracked folders at `3ed7dbc9` and 96 at
> `HEAD` — +1 `timeline-detach-audio-entry`, nothing deleted — so the earlier 98 used a
> different counting basis);
> JavaScript/ESM share 6.1% -> 5.8% (still below the 10% override threshold).
> Unchanged: routes 142, routers 43 modules (+`__init__`), ORM tables 22, service
> YAML 16, `include_router` 43, `app/services/` 180, `app/models/` 42, `webserver/`
> 314 files / 53 routes / 25 pages / 7 migrations / 39 tests.
>
> Structural changes this build: the indexed browser in-editor panel
> `src/components/video/browser/` and `workbench/useBrowserWiring.ts` recorded on
> 2026-12-06 **no longer exist on disk**. The browser panel state now lives in
> `src/contexts/BrowserWorkspaceContext.tsx` (139 lines; `BrowserWorkspaceProvider`,
> `useBrowserWorkspace`, `useBrowserDockActions`, `useBrowserBridge`) and is rendered
> by `workbench/EditorWorkbench.tsx` (`<BrowserDock />`) + `workbench/FooterToolbar.tsx`
> (`<BrowserFooterButton />`); a dedicated BFF catch-all
> `src/app/api/browser-workspace/[...path]/route.ts` exists. `src/hooks/` now holds
> `useSetupStatus` + `useOpenSettingsEvent` (the indexed `useLlmConfigStatus` is gone).
> Nine commits (`3ed7dbc9..990a726a`, all 2026-12-15) landed since the last build:
> detach-audio entry wiring, playback end-state, export gate/diagnostics, cut & watermark
> space-toggle, uncategorised project save, reload recovery, timeline JSON export
> passthrough, script async write-back — see `## Current Branch Context` in `index.md`.
>
> **Basis note.** All figures come from a disk walk on 2026-12-16 with this file's
> exclusion list applied (`backend-services/basic-service/data` holds 51,709 files
> and `static` 1,143, incl. 1,066 vendored `yt_dlp` files — all excluded). A raw walk
> that skips these exclusions reports ~4,000+ files — a different measurement basis.
> `desktop/` is counted excluding `node_modules/`, `build/`, `release/`, `cache/`,
> `logs/` (159 files, 145 source).

## Clean Code Settings
- Enabled: Yes
- Preset: strict
- MAX_FILE_LINES: 800
- MAX_METHOD_LINES: 50
- MAX_FUNCTION_PARAMS: 5
- MAX_CYCLOMATIC: 10
- MAX_LINE_LENGTH: 80
- MAX_NESTING_DEPTH: 4

> Preset `strict` (1000 / 60 / 5 / 10) intersected with the language-aware
> minimum for the detected primary languages, so the block in `CLAUDE.md` is
> never looser than the language baseline: Python caps files at 800 and methods
> at 50, and the polyglot `MAX_LINE_LENGTH` is `min(TypeScript 100, Python 80)`
> = 80. Language mix at this build (2026-12-16): TypeScript 2,110 files (~75.1%),
> Python 535 (~19.0%), JavaScript/ESM 164 (~5.8%) of 2,809 application source files.
> JavaScript stays below the 10% threshold, so it does not contribute to the merge.
> The block was refreshed in place: version marker unchanged at v1.2.0, one begin
> marker and one end marker present, no `{{placeholder}}` left in the rendered text.

## Scratch & Run Settings
- Enabled: Yes (directories not present yet)
- Runs Dir: runs/
- Scratch Dir: .scratch/
- Keep Runs: 10
- Gitignore: not-applicable (neither `runs/` nor `.scratch/` exists, and `git ls-files` finds nothing inside them)
- Gitignore Block: absent
- Temp Patterns: *.tmp, *.temp, *~, *.bak, *.orig, *.rej, _patch*.json, _patch*.py, _fix_*.py, tmp_*.py, debug_*.py, scratch_*, *.log (outside runs/), *.out, *.dump, core.*, .DS_Store, Thumbs.db, desktop.ini, test_output*, tmp/**, temp/**, out/**
- Report File: .claude-index/hygiene-report.md
- Baseline: .claude-index/hygiene-baseline.json
- Last Audit: 2026-11-27T05:12:20-05:00
- Last Audit Result: 0 leftovers found, 0 removed (informational only)

## Agent Mirror Settings
- Enabled: No
- Target: AGENTS.md
- Strategy: byte-identical
- EOL Attr: missing (no AGENTS.md; `.gitattributes` pins no `-text` rule for it)
- Conflict Policy: backup
- Conflict Policy Source: Q6-A (unattended default)
- Last Synced: never
- Mirror Status: disabled
- Degraded: no

> No `AGENTS.md` exists in this repo and no `.claude-index/agents-sync.json` state
> file is present. The unattended run does not create a file the project has not
> asked for, so the mirror stays disabled here. Saying "sync agents" creates
> `AGENTS.md` (with a backup + `-text` rule) so Codex / Cursor / Gemini CLI read
> the same rules as Claude Code.

## CLAUDE.md Budget
- Measured: 45,221 chars (44,709 normalized, LF) / 47,241 bytes / 512 lines / 7 top-level units, 19 split units (2026-12-16, after this run's two managed-section edits)
- Tier: watch (lean <= 40000 < watch <= 60000 < over)
- Compaction: Enabled (nothing compacted — `watch` changes nothing by design)
- Gate check: `git check-ignore -q .claude-index/notes/.keep` exits 1 (not ignored) — irrelevant this run because the `watch` tier runs no compaction pass
- Largest units: `### Frontend Structure` 6,847 · `### Agent browser workspace (desktop/main/browserWorkspace/)` 6,464 · `## Clean Code Guidelines` 5,961 (Tier A: managed marker) · `### Account server (webserver/)` 4,834 · `### Desktop identity gate (desktop/main/auth*.js)` 4,343
- Note: the launch prompt measured 45,221 chars / 47,241 bytes / 512 lines / 19 units;
  this run re-read the file after its own edits and measures the same (every replacement
  kept its length). Both readings are `watch`, so the tier decision is identical and
  the figure above is the post-edit one for the next build. Nothing was compacted and
  no notes file was written (`.claude-index/notes/` does not exist).
