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
- Generated: 2026-11-27
- Project Root: M:/takoAI/Ecliptrix
- Index Version: 3.2
- Environments Configured: No

> Regeneration notes (2026-11-27): refreshed end-to-end against disk. Counts now
> recorded in `index.md`: **2,809** source files, **141** Next.js API routes under
> `src/app/api`, **43** feature modules in `app/routers/` behind **43**
> `include_router` calls + 1 `register(app)`, **22** ORM tables across 5 model
> modules, **178** `*.py` in `app/services/` (77 top-level + 9 subpackages), **673**
> frontend test files under `src/`, **223** backend `test_*.py`, **35** `webserver/`
> test files, **16** service YAML configs, **93** plan folders under `docs/plans/`.
>
> Areas added or rewritten since the 2026-11-22 build: **Agent browser workspace**
> (frontend `src/components/browser/` 30 files, main process
> `desktop/main/browserWorkspace/` 44 files, backend `app/services/browser_workspace/`
> 11 modules, `browser_workspace_router.py`, `browser-workspace-config.yaml`),
> a `### Measurement Basis` table in `index.md` recording every count that drifted,
> and the effects/agent sections re-verified against the new tool catalog
> (**91 tool names across 23 categories**, 71 files under `tools/`).
>
> Caveat recorded deliberately: the working tree contains a *stale full snapshot*
> of an older checkout at `backend-services/basic-service/data/ark-video-acceptance/
> review-index-20261105/`. It is excluded here, and any scan that reports ~4,700
> source files instead of ~2,800 is reading that copy instead of the tree.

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
> = 80. Language mix at this build: TypeScript 2,087 files (~74.3%), Python 541
> (~19.3%), JavaScript/ESM 181 (~6.4%). JavaScript stays below the 10% threshold,
> so it does not contribute to the merge.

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
- Measured: 42739 chars / 44744 bytes / 503 lines / 7 top-level units (2026-11-27, before this run's edits)
- Tier: watch (lean <= 40000 < watch <= 60000 < over)
- Compaction: Enabled (nothing compacted — `watch` changes nothing by design)
- Largest units: `## Architecture` 29,740 chars · `### Frontend Structure` 5,931 · `### Agent browser workspace (desktop/main/browserWorkspace/)` 5,596 · `### Account server (webserver/)` 4,834 · `### Desktop identity gate (desktop/main/auth*.js)` 4,343
- Note: the 43,241-char figure in the launch prompt was measured before this run; the
  measurement above is this run's own reading of the file, taken before the two
  managed sections were rewritten.
