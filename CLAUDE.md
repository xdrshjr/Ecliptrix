# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Ecliptrix is an AI-powered content creation platform combining video editing, voice synthesis, material management and AI generation. It ships as a **single-user Electron desktop app**: the main process launches a local FastAPI backend (SQLite) and a Next.js standalone server, both bound to `127.0.0.1`, and the renderer loads the local page. The shipped app boots into an in-process login gate (see **Desktop identity gate** below) and has no multi-tenancy; its business tables keep `user_id = LOCAL_OWNER_ID` — `npm run dev` in a browser exists only as a debugging path for the same product.

Identity is delegated to a **separate, independently deployed** account server in `webserver/` (see **Account server** below): the desktop app authenticates against it, while a break-glass `admin` account stays local. `webserver/` is a self-contained npm project — it shares the design language, not the code.

## Commands

### Frontend (from repo root)

```bash
npm run dev          # Dev server on :3000
npm run build        # Production build (ESLint errors ignored)
npm start            # Production server
npm run lint         # ESLint
npm run type-check   # TypeScript check (tsc --noEmit)
```

### Backend (from `backend-services/basic-service/` with venv activated)

```bash
# On Windows: source venv/Scripts/activate
# On Linux/Mac: source venv/bin/activate
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000  # Dev server on :8000
python run.py                                                # Alternative start
pytest tests/ -v                                             # Run tests
pytest tests/test_specific.py -v                             # Single test file
pytest tests/ --cov=app --cov-report=html                    # Coverage report
```

There are no migration commands: the schema is created by `create_all` at
startup (see **Database** below).

### Desktop (from `desktop/`)

```bash
npm run dev        # Electron + backend + Next dev server, all wired together
npm run build      # Package the installer (prepare-frontend → prepare-backend →
                   # prepare-ffmpeg → prepare-env → electron-builder)
npm run build:dir  # Unpacked build, for the smoke test
node scripts/smoke-test.js      # End-to-end gate on the packaged app
node main/window-state.test.js  # Main-process unit tests
```

### System Dependencies

- **Node.js** 18+ and **npm** for the frontend
- **Python** 3.10+ for the backend
- **FFmpeg** (required for video composition, cutting, watermark removal, and audio processing)

## Architecture

### Frontend + Backend Stack

- **Frontend** (Next.js 15, App Router): `src/` — TypeScript + React 19 + Tailwind CSS 3
- **Backend** (FastAPI): `backend-services/basic-service/` — Python async with SQLAlchemy, port 8000

The frontend has 70+ Next.js API routes in `src/app/api/` that follow **two patterns**:
1. **Backend proxy** (most routes): Read `process.env.BACKEND_URL` and forward requests to the FastAPI backend. Example: `video-search/route.ts` proxies to `${BACKEND_URL}/api/video/search`.
2. **Direct LLM call** (chat routes): Read `process.env.LLM_API_URL` and `LLM_API_KEY` to call OpenAI-compatible APIs directly, bypassing the backend. Example: `chat/route.ts`.

`BACKEND_URL` is server-side only (no `NEXT_PUBLIC_` prefix). Most backend routes are mounted under `/api` prefix, except `video_export_router` and `intent_detection_router`, which mount at root.

### Frontend Structure

- **Path alias**: `@/*` maps to `./src/*`
- **State management**: React Context API — `src/contexts/` has NotificationContext, LocaleContext
- **API clients**: `src/lib/api/` — typed service clients (storage, tts, videoComposition, material, llm, etc.), all going through the `http-client` wrapper
- **Components by feature**: `src/components/video/` (30+ components + `timeline/`, `hooks/`, `components/` subdirs), `src/components/chat/`, `src/components/settings/` (the settings centre), `src/components/shell/` (title bar + its action cluster), `src/components/ui/` (shadcn-style)
- **i18n**: Single large translation file at `src/lib/i18n.ts`. **Declaring a key is not shipping it**: a copy key must have a render site, a `freeze` ledger entry, or a `live` ledger entry (scanner false positive) — a mere `expect(t.x.y).toBeTruthy()` test does NOT count as coverage, because it stays green while nothing renders the string. The dead-key ratchet `src/lib/__tests__/noDeadI18nKeys.test.ts` (`I18N_DEAD_CEILING`) may only go DOWN; lowering it means editing `src/lib/__tests__/__fixtures__/i18n-dead-baseline.json` in the same commit. A `live` entry must keep failing in reverse: delete that key and the test goes red. The Node scanner and `docs/plans/audit-261202-ui-coherence/scripts/scan_dead_i18n_keys.py` must stay isomorphic — including alias resolution (`const x = t.a.b; x[k]` reads the whole `a.b` subtree). Duration labels follow source, never one wording: measured (timeline range) renders bare, estimates (script field / voice-over) say `预估` / `Est.`.
- **Shell**: `app/page.tsx` renders title bar + task bar + workspace and opens a video-editing task straight away. Tasks are single-instance per type (at most one AI chat and one video-editing task; `useTasks.openTask` switches to / reopens the existing one, and legacy multi-task state is collapsed on load by `hooks/taskSingleton.ts`). `Container`'s empty state and the task bar's single "+" menu (`shell/NewTaskMenu`) are the ONLY ways to open a task — do not remove them.
- **First-run setup wizard**: on every launch `useSetupStatus` reads `GET /api/config/capability-status` (backend `setup_status_service`, secret-free; 14 capabilities — core = chat/fast/video_cut/vision; extended = research/web_search plus the credential-backed tts/asr/voice_clone/ai_image/ai_video/video_library/image_library/audio_library) and `page.tsx` opens `components/Onboarding/SetupWizard` when a core capability — or an extended one the user did not opt out of — has no usable config. Steps: overview → provider → models → voice → generation → media → search → done (each only when it has a gap). Model/search steps write through the SAME endpoints as the settings panel (`lib/api/modelSettings.ts`); the voice/generation/media steps and settings → 服务与素材库 share `components/integrations/IntegrationCard` and write through `lib/api/integrations.ts` → `/api/integrations`. Every write path calls `notifySetupConfigUpdated()` (event `ecliptrix-llm-config-updated`); settings → General re-runs the wizard in manual mode, and `openSetupWizard(focus)` (event `ecliptrix-open-setup-wizard`, used by `ConfigureCta`) opens it on a specific integration. Never fill a slot that is already `ready` (auto mode). Every "get a key" link comes from the static registry `lib/credentialLinks.ts` rendered ONLY by `GetCredentialLink` (https + host allowlist; Electron would otherwise navigate the app window away).
- **External credentials**: TTS / subtitle ASR / voice clone / Ark (Seedream, Seedance) / Pexels / Unsplash / Freesound keys live in the `integration_credentials` table and are read ONLY through `app/services/integration_credentials_service.py` (`integration_credentials.value()/values()`, `ark_image_api_key()`, `ark_video_api_key()`, or the `credential_property` descriptor on service classes) — never `settings.<x>_api_key` or `os.getenv("<X>_API_KEY")` in `services/` or `routers/` (`tests/test_no_direct_credential_reads.py` enforces it from the registry `app/services/integration_registry.py`, the single source of truth for fields, capabilities and the frontend fixture `src/lib/api/__fixtures__/integrations-schema.json`). Resolution order: app database > `.env` > code default; template placeholders (`your_*_here`, shared predicate `secret_values.is_usable_secret`) count as unset. Missing keys answer HTTP 409 `credential_not_configured`; media credential load failure answers 503 `integration_load_failed` and invalid video model configuration answers 422 `invalid_model_configuration`.
- **Capability source (SkillRouter gateway)**: besides hand-configuring each service, the wizard (`source` → `router` → `routerModels` → `manualOnly` steps) and settings → 能力来源 let the user paste ONE `ar-…` key from https://www.skillrouter.net and route 11 capabilities (the five LLM slots, tts, ai_image, ai_video, video/image/audio library) through it; web_search, asr and voice_clone stay manual (`MANUAL_ONLY`). Backend: `app/services/skillrouter/` (`config.is_routed(cap)` is the ONLY routing decision — seams never read the mode themselves; `client.py` is the only HTTP exit; `llm_overlay.py` is consulted first by `model_settings_service`; adapters per capability), state lives in the internal `skillrouter` row of `integration_credentials` (`IntegrationSpec.internal=True`: not in `/api/integrations*` or the frontend fixture; only `/api/skillrouter*` writes it). Three invariants — breaking one is a defect: (1) mode is an OVERLAY — switching never deletes/rewrites manual config, `manual` is the default and existing users are unchanged; (2) routing decided only by `is_routed`; `SKILLROUTER_ENABLED=0` is the emergency valve; (3) the `ar-` key never appears in any new endpoint/log/audit/status/frontend storage (only `keyHint` = last 4; the loopback `resolve` channel still returns it to the Next server like every LLM key), paid POSTs are never auto-retried and never silently fall back to manual keys. Loopback gateways bypass system proxies (`client.env_kwargs`). Spec: `docs/plans/skillrouter-capability-gateway/spec.md`.
- **图片／视频独立配置**：`ark_image` 只负责 `ai_image`，`ark_video` 只负责 `ai_video`。旧数据库 `ark.api_key` 仅一次事务迁移到图片，不能覆盖已有图片数据库配置或有效新图片环境变量；`ARK_API_KEY` 仅保留为图片环境兼容来源，永不用于视频。旧 `ark` 写入／清除／测试接口返回 410。视频提交必须经 `resolve_video_config()` 获取不可变快照，显式覆盖只接受预置或已保存 custom；模型和 Key 不能在入队后重读。models 接口返回不含秘密的不透明 `config_revision`；客户端创建请求发送 `expected_config_revision`，409 配置变化不得自动再次 POST。详细契约见 `docs/plans/ai-media-generation-credentials/spec.md`。
- **Types**: Centralized in `src/types/index.ts`
- **Dark mode**: Class-based (`darkMode: ["class"]` in Tailwind config), colors use CSS variables
- **UI components**: shadcn/ui (style: "new-york", RSC enabled) — see `components.json`
- **Comment language**: Mixed English and Chinese throughout frontend and backend code

### Backend Structure

- **Entry point**: `app/main.py` — registers 31 routers, CORS middleware, exception handlers, static file mounts
- **Configuration**: `app/config.py` — manual `get_settings()` function that reads `.env` via python-dotenv then YAML from `config/`. Note: `llm_api_key` and `llm_api_url` are required with no defaults — app won't start without them.
- **Database**: `app/database.py` — async SQLAlchemy engine with `create_all` plus an idempotent `UPDATE` that claims any pre-refactor rows for `LOCAL_OWNER_ID`. No destructive DDL, ever.
- **Pattern**: Router → Service → (LLM/DB/External API). Each feature has a router in `app/routers/`, a service in `app/services/`, and models in `app/models/`
- **Queue system**: `QueueManager` provides async semaphore-based concurrency limiting; `@with_simple_queue` decorator for simpler cases

### Agent host layer (general-purpose capabilities)

The video-editing agent is a **general assistant plus editing expertise**. Two extra
tool categories back that claim, both served by `app/services/agent_host/` through
`/api/agent-host/*` (BFF: `src/app/api/agent-host/[...path]/route.ts`):

- `host_tools` — `bash`, `read_file`, `write_file`, `edit_file`, `list_dir`, `glob`,
  `grep` (`shell_runner.py`, `fs_tools.py`). `bash` is **full-permission local code
  execution, not a sandbox**; `shell_scope` only decides the default cwd, and
  `host_read_roots` / `host_write_roots` default to the project workspace + storage
  root (never `~`).
- `egress_tools` — `http_request` (GET/HEAD only), `download_url` (image/media; writes
  real bytes and refuses `size = 0`), `diagnose_url` (explains a refusal layer by
  layer). Tier-2 has **no research run**, so `run_closed` cannot happen; the frontend
  adapter (`tools/hostToolAdapter.ts`) never touches `context.researchRun`.

Egress decisions live in exactly one place:
`app/services/web_research/egress_policy.py` (pure functions — modes
`strict | balanced | open`, precise `reason` codes, `sticky` semantics);
`safe_http_client.py` only delegates to it. Settings are the `agent_host` category
(18 keys, `config/agent-host-config.yaml`), registered in five places — the
`system_settings_router.CATEGORY_METADATA` entry is the one that, if forgotten, makes
the settings panel silently 404. Blueprint:
`docs/plans/agent-general-assistant/spec.md`.

### Agent browser workspace (`desktop/main/browserWorkspace/`)

A real, visible, login-persistent browser for the Agent: the Electron main process hosts `WebContentsView` tabs (partition `persist:wb-<profileId>`, one per user profile) and drives them over in-process CDP. The Dock lives in the editor (footer's first button "浏览器"). Chain: Next Agent loop → FastAPI `app/services/browser_workspace/` → main-process loopback control server (Bearer token). The model keeps ONE tool set (`browser_open/read/act/close` + `browser_request_user`); `dispatch.pick_mode` routes to `workspace` or falls back to the hidden `isolated` browser (dev, disabled, no consent, YOLO without consent, gate locked, crew members). Blueprint: `docs/plans/agent-browser-workspace/spec.md` (v2) — read its 「实施过程发现的方案缺陷」 before changing behaviour; acceptance record in `acceptance.md`.

Invariants — breaking one is a defect:

1. **Authorization lives only in the main process, per user** (`profiles.json` → `agentConsentAt`). Never persist it in `system_settings`/backend/renderer: the local backend is unauthenticated and an Agent with `bash` could self-grant. `confirm_risky_actions` / `agent_deny_hosts` / `agent_allow_private_network` are user preferences, not security boundaries.
2. **The control token never leaves the main process → backend env.** Not in Next, renderer, logs, audit, any response; `shell_runner` strips `BROWSER_WORKSPACE_CONTROL_TOKEN` from `bash` children; `browserWorkspaceEnv` is spread AFTER `...userEnv`.
3. **Native views sit above the DOM.** Any new portal overlay over the Dock MUST carry `role="dialog|menu|listbox|tooltip"` or `data-native-occluder` (in-flow bars use `data-native-inflow`); occlusion is decided by geometry (`computeOcclusion`), the view is swapped for a frozen frame. The ratchet test in `src/components/browser/__tests__` lists known offenders — do not grow it.
4. **Hidden-state execution:** commands never run on a 0×0 or invisible view; the main process parks agent views inside the window (1 px) — `x=-32000` does NOT work for `WebContentsView`. Page scripts must not wait on rAF.
5. **Identity gate:** `authController` not "passed" ⇒ `setLocked(true)` (views detached, approvals cancelled, control server answers 423 `workspace_locked`).
6. **Timeout chain:** `browser_open/act/request_user` backend 135 s / Next `140000` ms (they may wait on a human); `read`/`close` unchanged. Change both ends together.
7. `hardening.js` registers each `webRequest` event once per session (Electron keeps one listener); `navigationGuard.js` mirrors `egress_policy` and both consume `__fixtures__/url-guard-vectors.json`.
8. `browser_workspace` settings category has FIVE registration points (YAML, `system_settings_service`, `system_settings_models`, `CATEGORY_METADATA`, frontend panel/sidebar) — missing `CATEGORY_METADATA` silently 404s the panel. Workspace-sourced artifacts use `retention_days=1`.
9. **Cookie values never leave the main process.** The login-completion suggestion (`loginHeuristics.js`) reads only `name|domain|path` + flags, only while a `login:` handoff is pending, and only ever SUGGESTS (`approval.suggestComplete`) — it never completes an approval. `isLoginHandoff` (`reason.startsWith('login:')`) is the single parse point and is pinned from both ends (`loginHeuristics.test.js`, backend `test_handoff_reason_prefix_is_the_login_contract`).
10. **The L0 prompt ceiling is derived, never typed.** `L0_PROMPT_CHAR_CEILING` (19 800) MUST equal `L0_NO_INDEX_CHAR_MAX` (18 500) + `SKILL_INDEX_TOTAL_MAX_CHARS` (1 300). `promptBudgetRatchet.test.ts` asserts that identity and ratchets 12 prompt segments plus 12 hard-constraint rule anchors, so a prompt edit either stays inside its own segment or fails by name. Do not hand-write a new ceiling. After `buildSystemPrompt` returns, anything appended to the L0 system prompt (script snapshot / explored-history hint / editing goal) MUST go through `systemPromptTail.assembleL0SystemPrompt` — and the base ladder (full → no-memory → no-plan-memory) is the only permitted way to shrink plan/memory for the L0 ceiling. Direct concatenation in agent.ts or a second ceiling bypasses invariant 10. The same test caps `BROWSER_WORKSPACE_GUIDANCE` (L1) at 1 200 bytes; it sits at 1 059, so an L1 edit has ~141 bytes of room and must pay for itself by compressing existing wording.
11. **Page images travel over `image_id`, never a URL.** `browser_read {images:true}`
    returns candidates registered in `TabEntry.images` (`i1`…`i99`); `browser_save_image`
    accepts only that closed set, and bytes are fetched through the tab's partition session
    (`resourceFetch.js`) before the usual magic-number/size checks and the
    `cached_materials` commit. A bare URL would turn the backend into an arbitrary-URL
    fetch proxy, so schema `pattern`, the backend closed set and the main-process URL guard
    are three independent layers - do not remove one because another exists. The three
    fetch timeouts (frontend 60 000 ms, `driver.FETCH_TIMEOUT_S` 55 s, `resourceFetch.js`
    55 000 ms) change together. Logic lives in `images.py`; `service.py`/`dispatch.py`
    only delegate, because `tests/test_line_budgets_bw.py` caps them at 350/200 lines.
    **Videos follow the same three-layer rule one tier up** (agent-realtime-material-sourcing
    spec §3.3.2): `browser_read {media:true}` registers `m1`…`m99` in `TabEntry.media`,
    `browser_save_video` accepts only that closed set, and bytes go through the SAME
    `resourceFetch.js` channel with the tab session cookie + `Referer` (never a second
    fetcher). The media ceiling is 100 MiB in all three places (`resources.LIMITS`,
    `media.py`, `download_material`). This is a fourth chain, **T5**, and it moves as one
    unit: frontend `BROWSER_MEDIA_SAVE_TIMEOUT_MS` 190 000 ms / `driver.SAVE_MEDIA_TIMEOUT_S`
    185 s / `resourceFetch.js` `timeout_ms` 185 000 ms. `FETCH_TIMEOUT_S` stays 55 —
    raising it to 185 breaks the T4 image chain, so media passes its own `timeout_s`/
    `timeout_ms` argument instead. Logic lives in `media.py` (≤260 lines).

12. **Packaged evidence requires a fresh package.** `desktop/scripts/lib/assert-fresh-build.js` runs FIRST in `browser-workspace-smoke.js` and aborts on a stale or incomplete `win-unpacked` tree: main modules present inside `app.asar`, renderer newer than `src/`, payload list matching disk in both directions, no control-token literal. A smoke pass on an old package proves nothing.

```bash
# from desktop/
npm run test:browser     # 16 suites / 130 checks, pure node (fake Electron + jsdom)
npm run spike:browser    # real Electron (unset ELECTRON_RUN_AS_NODE first)
npm run test:browser:e2e # real Electron + real backend (isolated tmp userData/DB/STORAGE); not in test:browser
# backend:  pytest tests -k "browser or workspace" --ignore=data
```

### Multi-LLM Configuration

The backend uses multiple independent LLM configurations, all using OpenAI-compatible API format:

| Env prefix | Purpose |
|------------|---------|
| `LLM_*` | General chat, workflow, intent detection |
| `FAST_LLM_*` | Quick operations (translation, search queries) |
| `VIDEO_CUT_LLM_*` | AI mixed editing |
| `VL_LLM_*` | Video frame analysis (vision-language) |
| `AGENT_LLM_API_XX_*` | Dynamic numbered configs (01, 02, ...) for the video-editing agent |

### Database

- SQLite with async SQLAlchemy + aiosqlite. There is no PostgreSQL and no Alembic: the desktop app owns its own database file, so the schema is built by `Base.metadata.create_all` on startup and evolved with additive changes only.
- **Never add destructive DDL to startup** (`DROP TABLE` / `DROP COLUMN` / `ALTER … DROP`). Two production incidents came from "self-healing" DDL at boot. Removing a model is done by dropping it from the ORM and leaving the table behind as inert data.
- ORM models in `app/models/db_models.py`. Every business table keeps a `user_id` column, but it is no longer an identity: it always holds `LOCAL_OWNER_ID` (see Auth below).
- Default connection: `sqlite+aiosqlite:///./data/ecliptrix.db`. `app/database.py` rewrites a legacy PostgreSQL DSN to the SQLite path rather than failing, so an old `.env` still boots.
- **Tests use SQLite in-memory** (`sqlite+aiosqlite:///:memory:`), not PostgreSQL
- **API docs**: Available at `http://localhost:8000/docs` (Swagger) and `/redoc` when backend is running

### Account server (`webserver/`)

A **separate, independently deployable** Next.js 15 subproject that owns user
identity for the desktop app. It is a standalone npm project: do not import `@/*`
from the root `src/`, do not add root dependencies to it, and do not build the
root project to deploy it. Blueprint: `docs/plans/webserver-user-management/spec.md`
— read its tail sections 「实施过程发现的方案缺陷」 and 「代码评审」 before changing
behaviour; they record every deliberate deviation from that design.

```bash
# from webserver/
npm run dev          # :8787
npm run build        # standalone output
npm run type-check   # tsc --noEmit
npm run lint         # eslint . --max-warnings 0
npm test             # vitest: unit + integration, a real SQLite file per case
npm run db:migrate   # idempotent; also runs at boot when AUTO_MIGRATE=true
npm run db:prune -- --dry-run              # retention: audit / outbox / tokens
npm run accounts:sweep -- --dry-run        # execute deletions past their grace period
npm run user:verify -- --all-unverified [--dry-run]   # pre-flight for the verification gate
npm run account:confirm-deletion -- --email a@b.c     # break-glass deletion confirmation
npm run user:create -- --email a@b.c --password '…' --role admin
npm run user:reset  -- --email a@b.c --password '…'   # break-glass
node scripts/smoke.mjs   # 109 end-to-end assertions against a RUNNING server
```

- **Stack**: Next.js App Router + TypeScript + React 19 + Tailwind 3, SQLite via
  `better-sqlite3` (WAL), hand-written migrations, opaque tokens (**no JWT**),
  scrypt passwords. No Prisma/Drizzle/NextAuth.
- **Layering is enforced**: `app/**/page.tsx` (RSC) calls `server/services/*`
  directly and never fetches its own API; `app/api/v1/**/route.ts` only parses,
  `zod`-validates, takes a guard and calls a service; SQL exists only in
  `server/db/repositories/*`. Server Components pass `locale` (a serialisable
  string) to client components, never a translation function — a function prop
  throws at render time and 500s the whole page.
- **Two guards, one place**: admin routes call `requireAdminWrite()`
  (permission → CSRF → `admin:write` budget) or `requireAdminRead()`
  (permission → `read:user` budget) from `server/auth/guards.ts`. Never hand-roll
  that sequence in a route; the one route that did shipped without CSRF.
- **Bearer vs cookie**: the desktop sends `Authorization: Bearer` and is exempt from
  CSRF; the browser uses the `ecs_session` cookie plus a double-submit
  `X-CSRF-Token`. Choose the response shape from the **token carrier**, not from a
  request header.
- **Owner protection**: an `owner`-role account cannot be suspended, demoted or
  deleted through the API, nobody can delete themselves, and `?hard=true`
  additionally requires the owner role. Break-glass for a self-inflicted lockout is
  the offline CLI (`user:reset`), never an API exception.
- **Deployment**: `Dockerfile`, `docker-compose.yml` and
  `deploy/{nginx.conf.example,webserver.service}`. Single writer only — scaling out
  requires PostgreSQL.

**Mail is a pipeline, not a function.** `server/mail/mailer.ts` is only the SMTP
transport (`isMailEnabled()` + `sendRaw()`), and it sets all three nodemailer timeouts
from `MAIL_SEND_TIMEOUT_MS` — without them the default socketTimeout is one hour and a
dead SMTP host hangs whatever awaited it. `mailService.queue()` is the single exit:
render → insert the outbox row (tokens already `token=***`) → one bounded attempt →
write the outcome back. User-facing paths fire it without awaiting; only
`/admin/mail/{id}/retry` waits, because the administrator asked "tell me now". "No
SMTP" is a supported deployment mode (`captured` rows, no error), and the only actions
answering `503 mail_disabled` are the ones that are *impossible* without mail (resend
verification, change the address, mail a reset link).

**Three partial unique indexes carry invariants — read the predicate before touching
the code that writes them:**
- `idx_email_action_live (user_id, purpose) WHERE used_at IS NULL` does **not**
  consider `expires_at`, so issuing a token must invalidate *every* unused row (expired
  included) in the same transaction, before the insert;
- `idx_deletion_live (user_id) WHERE status IN ('awaiting_confirmation','scheduled')`
  means "re-request" must cancel the old row *before* inserting the new one;
- `account_deletion_requests.token_hash` is nullable on purpose: the no-SMTP path mails
  no link, and writing `''` would collide on the second request.

**Deletion anonymises, never deletes.** `users` keeps the row (`status='deleted'`,
tombstone address, random password hash) so `audit_events` and role history stay
intact. `users.last_exported_at` — not the audit log — drives the export cooldown,
because `auditService.record` is best-effort and audit rows are pruned.

### Desktop identity gate (`desktop/main/auth*.js`)

The Electron window is gated before the workspace mounts. Tokens never leave the
main process; the renderer only ever sees a redacted `AuthStatus`. Blueprint:
`docs/plans/desktop-account-login-gate/spec.md` (v2) — read its R.1 block (the four
P0s) and its 「实施过程发现的方案缺陷」 before changing behaviour.

```
desktop/main/authConfig.js       config + env → AuthConfig, deriveDeviceKey(), resolveGate()
desktop/main/authPolicy.js       decideStartup() 12-row table, graceDeadline(), nextTimerDelay()
desktop/main/authSessionStore.js safeStorage envelope → userData/auth-session.json (epoch ms)
desktop/main/authHttp.js         the ONLY account-server HTTP client (Bearer, never Cookie)
desktop/main/localAdmin.js       break-glass compare (timingSafeEqual) + failure lock
desktop/main/authController.js   state machine, single-flight refresh, heartbeat, auth:changed
desktop/main/authBridge.js       14 ipcMain.handle channels + structured input validation
src/lib/api/authBridge.ts        typed IPC wrapper (window.ecliptrixDesktop.auth)
src/contexts/SessionContext.tsx  SessionProvider / useSession() — status, onChanged, actions
src/components/auth/*            SessionGate, LoginScreen, AccountMenu, AuthBlocker,
                                 AccountCentreDialog, …
```

**Account centre (migration 0005).** Four extra channels — `auth:me`,
`auth:update-profile`, `auth:activity`, `auth:resend-verification` — so a user can
manage their own record inside the app instead of being bounced to a browser.
`mustChangePassword` now narrows to **six** channels (`auth:me` is the sixth; a
read-only call that lets the forced-change screen say who it is changing).

Two boundaries that are defects if broken:
- **IP masking happens in the main process.** `/me/activity` returns the real `ip`
  (the account holder's own data); `authController.activity()` converts it to
  `ipMasked`, and the renderer never sees a full address.
- **Capability detection is per METHOD** (`typeof bridge.me === 'function'`), not per
  bridge: an older main process ships the bridge without these four, and a missing one
  must hide its control rather than throw at click time.

`accountCenterUrl(status.server.baseUrl)` prefers the runtime origin, falls back to
`NEXT_PUBLIC_ACCOUNT_SERVER_URL`, and answers `null` when neither is known (the button
is then disabled). The old build-time default sent a self-hosted user to the vendor.

A revoked session reports its cause in `error.details.reason`; `account_deleted` and
`deleted` both become `account-deleted`. The **login screen deliberately has no
"account deleted" copy**: a deleted account still answers `invalid_credentials`, and a
dedicated message would be a "this address existed" oracle.

Three invariants — breaking one is a defect, not a refactor:

1. **Tokens only in the main process.** No `auth:*` channel returns `accessToken`
   or `refreshToken`, and the renderer never calls the account server directly.
2. **`localAdmin` only in `desktop-config.json`.** The break-glass account defaults
   to `admin` / `adminjr`, is compared with `crypto.timingSafeEqual`, and never
   touches the network. Change it in the file and restart; a release build must change
   the default password first.
3. **Business `user_id` stays `LOCAL_OWNER_ID`.** The gate decides *who sees the
   window*; it is not data access control (`backend-services/` still has no auth
   dependency). Never write the account server's `user.id` into a local business row.

```bash
# from desktop/
npm run test:auth                     # 7 suites / 143 checks, pure node, no Electron
node scripts/auth-smoke.js            # 22 end-to-end assertions against a fake account server
ECLIPTRIX_AUTH_GATE=off npm run dev   # emergency valve: gate disabled, red strip
```

`userData/desktop-config.json` is authoritative for `auth.accountServerUrl`.
`userData/.env` is a *child-process* environment; a **packaged** main process merges it
for the two optional overrides (`ACCOUNT_SERVER_URL`, `ACCOUNT_OFFLINE_GRACE_DAYS`) and for
`ECLIPTRIX_AUTH_GATE`, while `desktop/ npm run dev` ignores it (otherwise a packaged
`ECLIPTRIX_AUTH_GATE=on` in `%APPDATA%` would silently gate the dev loop — D-07). Any change
to this contract must be written back to `webserver/docs/desktop-integration.md` (v2).

### Service Configuration

Complex services load YAML configs from `backend-services/basic-service/config/`:
- `batch_tts_config.yaml` — TTS batching/concurrency
- `youtube.yaml` — Download/upload settings
- `video-analysis-config.yaml` — Analysis queue management
- `upload-config.yaml` — File upload limits
- `watermark_removal_config.yaml` — Watermark removal
- `video-download.yaml` — Video download settings
- `storyboard-config.yaml` — AI storyboard video generation queue (max_concurrent, 10-min timeout, poll interval). Overridable via `STORYBOARD_VIDEO_MAX_CONCURRENT`, `STORYBOARD_VIDEO_TIMEOUT_SECONDS`, etc. Legacy `STORYBOARD_MAX_CONCURRENT_VIDEO` is honoured for backward compatibility. NOTE: on local timeout, we do NOT call ARK cancel (ARK SDK has no cancel method); the remote task runs to completion on its own and its result is discarded.

### External API Integrations

The backend integrates with numerous external services, each requiring its own API key in `.env`:

| Service | Env Key(s) | Purpose |
|---------|-----------|---------|
| Pexels | `PEXELS_API_KEY` | Video search |
| Unsplash | `UNSPLASH_ACCESS_KEYS` | Image search |
| Tavily | `TAVILY_API_KEYS` | Web search |
| Seedream 图片生成 | `ARK_IMAGE_API_KEY` | 普通图片、角色／场景图、分镜图和 AI 封面 |
| Seedance 视频生成 | `ARK_VIDEO_API_KEY`、`ARK_VIDEO_MODEL` | 独立视频凭证与默认模型 |
| Volcano TTS | `VOLCANO_TTS_*` | Text-to-speech (100+ voices) |
| Freesound | `FREESOUND_API_KEY` | Audio search |

视频模型默认 `doubao-seedance-2-0-260128`，预置白名单另含 `doubao-seedance-2-0-fast-260128`、`doubao-seedance-2-0-mini-260615`。应用支持列表不等于账户授权；“Seedance 2.0 lite”尚未确认，不自动映射。自定义配置为 `ARK_VIDEO_MODEL=custom`、`ARK_VIDEO_CUSTOM_MODEL`（合法 `doubao-seedance-` 或 `ep-` ID）和 `ARK_VIDEO_CUSTOM_PROFILE`（`text_only`／`first_frame`／`seedance_2`）。能力由后端 `ark_video_profiles.py` 统一定义，前端读取 `/api/ark-video/models`，禁止另建 TS 能力表。`text_only` 不能静默丢弃分镜首帧。连接测试只做任务列表鉴权，模型权限在真实生成时验证；不得自动更换模型试探。

YouTube download/upload uses `yt-dlp` (no API key needed for downloads).

### Storage

**Primary**: Local filesystem (replaced Supabase). Root at `STORAGE_ROOT` env var (default: `static/uploads`). Static files served via FastAPI mounts at `/api/storage/files`, `/api/audio/generated`, `/api/audio/subtitles`, `/static/timeline_exports`. Directory structure created by the Electron main process (`initUserData()` in `desktop/main/config.js`) on first launch: `data/` (SQLite), `storage/` (injected to the backend as `STORAGE_ROOT`), `logs/`, plus `desktop-config.json` and a first-run `.env` copied from the bundled template. The backend creates its own subdirectories at startup: uploads/cache/preview-proxy dirs under `STORAGE_ROOT`, and `static/audio/{generated,subtitles}` + `static/timeline_exports` relative to its cwd (which the launcher sets to the userData dir), so those also live under userData rather than in the install directory. As a self-contained local desktop app, all material uploads and generated artifacts are saved local-only — there is no "upload to server" / cloud-object-storage step.

**Cached remote materials** (`cached_materials/<source>/<file>`): Remote video assets (Pexels, ARK, etc.) are pre-downloaded into `STORAGE_ROOT/cached_materials/<source>/<source_id>.<ext>` and tracked in the `cached_materials` table. They're served via the existing `/api/storage/files` mount — no separate static mount.

The frontend reads `local_url` from `/api/material/{ingest,lookup}` responses; the rule is `"/api/storage/files/cached_materials/" + source + "/" + basename(local_path)`. Preview/scrub paths use `selectPlaybackUrl(material, { purpose: 'preview' })` to swap to the cacheUrl when available. Desktop export paths use `selectPlaybackUrl(material, { purpose: 'export' })` to prefer backend-resolvable same-origin local storage/cache references, falling back to `serverUrl || url` only for legacy remote materials. Preview-only blob URLs, media-proxy URLs, and preview-proxy URLs must not be embedded in composition requests.

`MATERIAL_DOWNLOAD_MAX_CONCURRENT` (default 4) caps the background download semaphore. ARK / Storyboard generated videos write back via `material_svc.store_external_download_async(..., source='ark', source_id=<task_id>)` so the editor can preview them via the same-origin path immediately.

## Key Conventions

- **ESLint**: `prefer-const: error`, `no-explicit-any: warn`, `exhaustive-deps: warn`. ESLint errors are ignored during production builds (`next.config.js`).
- **Backend error responses**: All exceptions return `ErrorResponse` model with `success`, `message`, `error_code`, `error_details` fields. Base response shape: `BaseResponse` with `success`, `message`, `timestamp`, `data`.
- **Async everywhere**: Backend uses `async/await` throughout — async DB sessions via `get_db_session()` dependency, async HTTP clients (httpx), async file I/O (aiofiles).
- **Git commit style**: Messages prefixed with `[add]`, `[modify]`, `[update]`, `[refactor]`, `[fix]`.
- **Environment files**: Frontend uses `.env.local`, backend uses `.env` in its own directory. Templates are `env.template` in each location.
- **No auth in the local backend**: the FastAPI service still has no user system, session or RBAC — the Electron window is gated by the desktop identity gate (above), which decides who sees the app, not who may read local data. The backend binds to `127.0.0.1` and has exactly one owner, represented by the compile-time constants `LOCAL_OWNER_ID` / `LOCAL_OWNER_NAME` in `app/constants.py`, mirrored in `src/lib/localOwner.ts` (the two `LOCAL_OWNER_ID` values MUST stay identical). Routes take no auth dependency; `http-client` injects no credentials; the proxy in `src/lib/api/server/backend-proxy.ts` forwards none. `RateLimitError` / HTTP 429 handling IS still live — `media_proxy_service` keeps its own per-IP download throttle — so do not remove it while removing "auth-looking" code.
- **Stage precisely**: `.gitignore` covers the usual build output, but `__pycache__/`, `*.pyc`, `tsconfig.tsbuildinfo`, `.next/` and `.idea/` still surface as modified from time to time. Prefer `git add <path>` over `git add -A`, and check `git status --porcelain` before committing.
- **Preview flags**: the playback-v2 flag is gone — the multi-track canvas compositor is the SOLE preview path. What remains in `@/lib/playbackFlags` are two independent, default-ON flags gating the preview-proxy and local-download optimizations for remote material. Spec: `docs/plans/local-video-editing-refactor/`.

## Project Index

This project has a pre-generated index for quick codebase understanding.

- **Location:** `.claude-index/index.md`
- **Last Updated:** 2026-11-22
- **Contents:** Project overview, feature map, file index, exported symbols, module dependencies
- **Machine-readable graph:** `.claude-index/graph.json` — modules, components and relations, rendered by the desktop app as an interactive architecture / UML view
- **Freshness:** a snapshot of disk at the date above (2,605 source files, 140 Next.js API routes, 43 `*.py` files in `app/routers/`, 22 ORM tables, 212 backend tests, 650 frontend tests). Regenerate after structural change instead of trusting a stale count.

**Usage:** Read `.claude-index/index.md` to quickly understand the project structure before making changes. The index provides a navigation map of the codebase without needing to explore every file.

**Regenerate:** Say "regenerate index" or "更新索引" to update the index after major changes.

## Clean Code Guidelines

<!-- project-indexer:cleancode:begin v1.2.0 -->
> Maintained by `project-indexer` from `.claude-index/config.md` — last refreshed 2026-11-22 against disk. Preset `strict`, intersected with this repo's primary languages (TypeScript + Python), so the block is never looser than the language baseline: files ≤ **800**, methods ≤ **50**, params ≤ **5**, cyclomatic ≤ **10**, lines ≤ **80** columns, nesting ≤ **4**. Google-style thresholds, not lint config — exceed one only with a comment saying why. Do not hand-edit between the markers: say "regenerate index" to refresh.

### 1. Overview

Read this before writing or changing any code in this repo. The rules exist so that code written by humans and code written by agents sits on the same measurable floor: no thousand-line files, no hundred-line methods, no swallowed errors, no missing tests. Every threshold below can be changed — but only by editing `.claude-index/config.md` and saying so in review, never by quietly ignoring the number.

### 2. File and function size

- Files ≤ **800** lines. Past that, split by responsibility into a new module.
- Functions / methods ≤ **50** lines. If it feels like it is growing, extract.
- Parameters ≤ **5** — beyond that take an options object, a dataclass, or a named struct. Never stack positional arguments.
- Cyclomatic complexity ≤ **10** — extract a function or introduce a lookup table.
- Lines ≤ **80** columns. Judgement is simple: over the threshold is debt; fix it before committing.

### 3. Naming

- Functions start with a verb (`loadConfig`, `parseToken`); queries may be nouns or `get`/`find`.
- Booleans and predicates start with `is`, `has`, `should`, `can`.
- Constants in UPPER_SNAKE, classes and interfaces in PascalCase, variables in camelCase (TS) or snake_case (Python) — consistently.
- Do not abbreviate domain words; five more letters is cheaper than a reader's guess.
- Ban contentless names: `data`, `info`, `temp`, `obj`. Use the domain noun.

### 4. Comments and docs

- Comments explain *why*, not *what* — the code is the truth about what.
- Every public API gets a docstring/JSDoc: parameters, return value, thrown errors.
- Delete commented-out code and zombie comments; git remembers it. A surviving `TODO` carries an owner and a date.
- Line-level comments are precious — do not stack one per line.
- Business rules, past incidents and workarounds must state the reason and the condition under which they can be reverted.

### 5. Error handling

- Propagate errors explicitly. Never swallow an exception or return `null` as if nothing happened.
- Validate external input once, at the boundary; trust internal data afterwards — no repeated re-validation.
- Do not write defensive `try/except` for branches that "cannot happen"; that is noise.
- Error messages must carry location clues: where, which inputs, what the caller should do.
- At IO, network and subprocess boundaries use a structured wrapper with timeout and retry, not a bare call.
- Keep catch scopes narrow; handle only the error kinds you can actually act on.
- Exposed error codes and exception classes are API — renaming one is a breaking change and belongs in the changelog.

### 6. Complexity and nesting

- Nesting ≤ **4** levels; deep nesting is the precursor of a long function.
- Prefer guard clauses over `else` ladders.
- More than three boolean conditions in one expression → extract a well-named helper.
- Complex branching inside a loop usually wants a lookup table or a strategy object.
- One function, one job. If describing its responsibility needs "and", "also" or "then", split it.

### 7. Tests

- Fixing a bug starts with a test that reproduces it, then the fix.
- Public behaviour needs a normal-path test and at least one failure-path test.
- Test names describe the behaviour, not the implementation (`rejects_expired_token`).
- Do not mock high-risk paths (schema creation, FFmpeg invocation, the timeline aggregate) — use real integration tests.
- Tests must be fast and repeatable; isolate external dependencies, never depend on shared environment state.
- Every regression found gets its own test, so the old pit becomes a permanent guardrail.

### 8. Review checklist

Before calling work done, all 8 must hold:

1. Names are self-explanatory and free of meaningless abbreviations.
2. File, method, parameter, nesting and complexity thresholds are all respected.
3. Errors propagate explicitly; boundary validation is in place.
4. Comments explain only *why*; no dead code, no orphan TODOs.
5. Tests cover normal and failure paths and pin any bug that was fixed.
6. New dependencies are necessary and carry no security/licence risk.
7. No secrets, personal data or internal links leaked into code, logs or fixtures.
8. Consistent with the existing architecture and naming — no new island.

### 9. Language notes

Primary languages: **TypeScript, Python** (76% / 19.5% of 2,605 source files). JavaScript/ESM is 4% — below the 10% threshold, so it contributes no override; the `desktop/` and build scripts still follow the same rules.

- TypeScript: Prefer `interface` over `type` for public APIs.
- Python: PEP 8 + Google docstrings.
- Project TypeScript: use `unknown` over `any` (ESLint warns); keep bindings `const` — `prefer-const` is an *error* here; `exhaustive-deps` is a warning, so honour it rather than silence it.
- Project Python: type-hint every public signature; keep `async`/`await` end-to-end (`get_db_session`, httpx, aiofiles); no import cycles between `routers/`, `services/` and `models/`.
- Cross-language: the camera-motion math in `src/components/video/playback/camera/` and `app/services/composition/camera_motion.py` is mirrored 1:1 — change both, and keep the golden vectors passing.

### 10. Meta

Template and marker version match. Say "regenerate index" or "更新索引" to rebuild this section; say "disable cleancode" to drop it.
<!-- project-indexer:cleancode:end -->

## 特效工作台开发约定

共享目录 `src/lib/effects/catalog.json` 是 12 库 / 24 模板的唯一来源，
runtime build 导出后端 `catalog.generated.json`；不得手改生成副本。
前端 / runtime 共用 compositions 与离线字体，严格区分草稿可保存和可渲染。
独立 `effects-runtime/tsconfig.json` 检查 worker，根项目排除其构建目录。
依赖锁定 Remotion 4.0.544 / React 19.1.1，开发先 `npm run effects:prepare`。

effects 正式资产不可被普通素材删除或通用 GC 物理回收；所有输出播放身份
从新 asset 重建，不能复制源片缓存。应用走同步 planner / store action，
保留源空间区间、校验不可变 provenance 与最新目标指纹，一次历史事务。
Agent 应用必须复用 eventChain、有效回合租约和真实客户端回执；unknown
时阻止后续时间线修改。runtime token 不进入客户端或持久用户配置。
任务与发行验收记录在 `docs/plans/remotion-effects-studio/acceptance.md`。

文字规则以 `src/lib/effects/textLayout.json` 为唯一参数表；build 原字节导出
后端 `text-layout.generated.json` 与资源包 `runtime/text-layout.json`，三端
SHA-256 必须等于 manifest.textLayoutHash。只在展示视图解释 CR/LF/tab，
不能改持久文档、请求散列或恢复冻结体。Python 仅预检必然超高的显式行；
真实折行由共享 EffectText 的源像素 DOM 守卫判断，溢出保留稳定错误码。

四套离线字体来自 `public/effects/fonts/source-lock.json`；原六个资源只
使用仓库原字节，新 Noto Emoji 的 TTF/OFL/元数据使用锁内官方完整提交。
prepare 只能校验锁，禁止从本地损坏字节重写锁或使用 main/latest 下载。
CSS/canvas/加载统一使用 fontResources.ts 定义的正文→sans→emoji 链；
字体失败可显式重试，不能依赖系统字体。包内 frontend/public 与 effects
两份字体资源必须逐字节相同。报告根对象 v2 覆盖 AC-01–66，附件 envelope
和独占预留仍为 v1；源码测试或开发 payload 不能替代最终安装包 all 门禁。
