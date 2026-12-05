/* eslint-disable @typescript-eslint/no-require-imports -- Electron uses CommonJS. */
'use strict'

const fs = require('fs')
const path = require('path')
const { spawn, spawnSync } = require('child_process')

const { parseArgs, resolveUrls, runPreflight } = require('./preflight')
const { prepareFrontend } = require('./prepare-frontend')
const { prepareBackend } = require('./prepare-backend')
const { prepareFfmpeg } = require('./prepare-ffmpeg')
const { prepareEffects } = require('./prepare-effects')
const {
  prepareEnv,
  formatSecretFindings,
  isBundleSecretsOptedIn,
} = require('./prepare-env')
const { findSecretShapedPairs } = require('./lib/secret-shape')
const { sha256File } = require('./lib/download')
const { processesUnder, killPids } = require('./lib/process-cleanup')
const { checkPayloads, formatMissingPayloads } =
  require('./lib/build-payload-checks')
const { verifyPayload, formatFailure } =
  require('./effects-payload-verify')
const { createPackageManifest } = require('./lib/research-release-evidence')

const DESKTOP_ROOT = path.resolve(__dirname, '..')
const BUILD_DIR = path.join(DESKTOP_ROOT, 'build')
const RELEASE_DIR = path.join(DESKTOP_ROOT, 'release')
const UNPACKED_DIR = path.join(RELEASE_DIR, 'win-unpacked')
const BUILD_LOG_DIR = path.join(DESKTOP_ROOT, 'cache', 'build-logs')

// Two distinct Windows file-lock failure modes are retried here:
//   1. electron-builder's final step (addWinAsarIntegrity) reads then rewrites
//      the freshly-copied 188MB Ecliptrix.exe. Defender / third-party AV / the
//      search indexer open new executables on creation, briefly holding an
//      exclusive handle, so that rewrite intermittently fails with EBUSY/EPERM/
//      EACCES — see docs/diagnoses/desktop-build-asar-integrity-writefile-lock/.
//   2. electron-builder's FIRST step (EnsureEmptyDir while unpacking Electron)
//      cannot delete a win-unpacked/*.dll (e.g. d3dcompiler_47.dll) still held
//      by a leftover packaged Ecliptrix.exe instance from a prior launch. The
//      Go app-builder emits "remove ...: Access is denied." + an EnsureEmptyDir
//      stack frame. killResidualUnpackedProcesses() below pre-empts the common
//      case; this regex makes a lock that reappears mid-build retryable too.
const BUILDER_MAX_ATTEMPTS = 3
const BUILDER_RETRY_BACKOFF_MS = 5000
// taskkill /F returns before Windows finishes tearing the process down and
// releasing its file handles, so deleting/emptying win-unpacked immediately
// after a kill can still race the cleanup and hit the same lock. Wait briefly
// once after killing so the next EnsureEmptyDir/rm sees the handles gone.
const HANDLE_RELEASE_SETTLE_MS = 1000
// Only these transient-lock signatures are retried; any other non-zero exit is
// a deterministic failure and propagates immediately (no blind retry loops).
// NOTE: we match step-specific *stack frames* (addWinAsarIntegrity on the exe
// rewrite, EnsureEmptyDir on the unpack clear) and the EBUSY/EPERM/EACCES codes
// — deliberately NOT the "updating asar integrity" success log line, which
// would falsely flag a later-step (e.g. NSIS) deterministic failure as
// transient and waste retries.
const TRANSIENT_LOCK_RE = /EBUSY|EPERM|EACCES|addWinAsarIntegrity|EnsureEmptyDir/i

// Existence of these proves each prepare step actually produced its payload
// (spec §6.1) — fail loudly here instead of shipping a broken installer.
//
// These are the GENERATED runtime payloads, all owned by build/. They enter the
// package as extraResources (frontend/, backend/, python/, ffmpeg/) or are
// copied into the asar from build/ (env.template.desktop).
const BUILD_PAYLOADS = [
  'effects/manifest.json',
  'effects/catalog.json',
  'effects/runtime/server.js',
  'effects/runtime/renderChild.js',
  'effects/runtime/node_modules/@remotion/renderer',
  'effects/browser/chrome-headless-shell.exe',
  'effects/native/remotion.exe',
  'effects/fonts/manifest.json',
  'effects/bundle/index.html',
  'frontend/server.js',
  'frontend/.next/static',
  'frontend/node_modules/@mariozechner',
  'backend/run.py',
  'backend/app/main.py',
  'python/python.exe',
  'python/Lib/site-packages/fastapi',
  'python/Lib/site-packages/playwright/driver/node.exe',
  'python/Lib/site-packages/playwright/driver/package/browsers.json',
  'backend/app/services/web_research/smoke.py',
  'ffmpeg/ffmpeg.exe',
  'ffmpeg/ffprobe.exe',
  // First-run env template — generated into build/ by prepare-env.js:
  // placeholders only unless ECLIPTRIX_BUNDLE_SECRETS opts in; the content
  // ships publicly (see assertEnvTemplateIsPublicSafe) and electron-builder.yml
  // maps it into the asar.
  'env.template.desktop',
]

// App-shell payloads are committed SOURCE under desktop/ that electron-builder
// packs into app.asar via its files: globs — build/ never contains them, so
// they must be checked against DESKTOP_ROOT. Regression: asserting
// main/agentBrowserHost.js against build/ failed every build from commit
// 3b7b6ac6 ("feat: 为剪辑 Agent 补齐通用网络能力") onwards.
// main/browserWorkspace/** is the Agent browser workspace (spec agent-browser-workspace
// §5.1): the same trap as agentBrowserHost.js — app-shell source, never in build/. Every
// runtime module is listed so a forgotten file fails the build, not the user's first launch.
const BROWSER_WORKSPACE_MODULES = [
  'index', 'profiles', 'tabs', 'viewHost', 'hardening', 'navigationGuard', 'cookiePersister', 'cdpEngine',
  'actions', 'inputEvents', 'approvalGate', 'risk', 'approvals', 'control', 'stateStore', 'settings',
  'loginHeuristics',
  'controlServer', 'resourceFetch', 'bridge', 'workspaceApi', 'viewShortcuts', 'contextMenu',
  'pageScripts/index', 'pageScripts/snapshot', 'pageScripts/act', 'pageScripts/overlay', 'pageScripts/sentinel',
  'pageScripts/article', 'pageScripts/mediaCandidates',
].map((name) => `main/browserWorkspace/${name}.js`)

const APP_PAYLOADS = [
  'main/effectsService.js',
  'main/agentBrowserHost.js',
  ...BROWSER_WORKSPACE_MODULES,
  'preload/preload.js',
  'assets/icon.ico',
]

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function timestamp() {
  const d = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  return (
    `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}` +
    `-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`
  )
}

/**
 * Run a command, streaming its stdout/stderr live to the console while also
 * capturing the combined text (for retry decisions) and tee-ing it to a log
 * file (observability — the PS transcript never captures child-process output).
 *
 * @returns {Promise<{status:number|null, error:Error|null, output:string}>}
 */
function runCaptured(command, args, options, logStream) {
  console.log(`  $ ${command} ${args.join(' ')}`)
  return new Promise((resolve) => {
    const child = spawn(command, args, { ...options, stdio: ['inherit', 'pipe', 'pipe'] })
    let output = ''
    const tee = (target) => (chunk) => {
      const text = chunk.toString()
      output += text
      target.write(text)
      if (logStream) logStream.write(text)
    }
    child.stdout.on('data', tee(process.stdout))
    child.stderr.on('data', tee(process.stderr))
    child.on('error', (error) => resolve({ status: null, error, output }))
    child.on('close', (status) => resolve({ status, error: null, output }))
  })
}

/**
 * Remove a failed attempt's partial (and possibly locked) win-unpacked/ tree so
 * the retry rebuilds from a clean slate and no leftover handle blocks the exe
 * rewrite. Runs only between retries — the first attempt lets electron-builder
 * manage its own output dir, exactly as before this fix.
 */
async function cleanReleaseDir() {
  if (!fs.existsSync(UNPACKED_DIR)) return
  try {
    // Async rm: the tree is thousands of files (embedded Python) and GBs on a
    // possibly-mapped drive — a sync rmSync would block the event loop for
    // minutes and stall the live build output / log.
    await fs.promises.rm(UNPACKED_DIR, { recursive: true, force: true })
  } catch {
    // Still held by a leftover Ecliptrix.exe instance. Enumerating every
    // process is costly, so we only pay it on this rare failure path: kill
    // whatever runs under the dir, then delete again.
    const residual = processesUnder(UNPACKED_DIR)
    if (residual.length > 0) {
      console.log(`  [cleanup] killing residual processes under win-unpacked: ${residual.join(', ')}`)
      killPids(residual)
      await sleep(HANDLE_RELEASE_SETTLE_MS)
    }
    await fs.promises.rm(UNPACKED_DIR, { recursive: true, force: true })
  }
}

/**
 * Force-kill any leftover app instances still running out of the previous
 * build's win-unpacked/ BEFORE the first packaging attempt. A packaged
 * Ecliptrix.exe (and its embedded python.exe backend) left running from a prior
 * launch / smoke test holds exclusive handles on win-unpacked/*.dll and the exe
 * itself, so electron-builder's first step (EnsureEmptyDir while unpacking
 * Electron) dies with "remove ...\d3dcompiler_47.dll: Access is denied." You
 * cannot repackage an app while a copy of it runs from the output dir, so
 * clearing these is always correct — and pre-empting here means the common case
 * never even reaches the retry loop.
 */
async function killResidualUnpackedProcesses() {
  if (process.platform !== 'win32') return
  if (!fs.existsSync(UNPACKED_DIR)) return
  const residual = processesUnder(UNPACKED_DIR)
  if (residual.length === 0) return
  console.log(
    `  [cleanup] killing ${residual.length} leftover process(es) running under ` +
      `win-unpacked before packaging: ${residual.join(', ')}`
  )
  killPids(residual)
  await sleep(HANDLE_RELEASE_SETTLE_MS)
}

/**
 * Run electron-builder with bounded retries for transient Windows file locks.
 * Only EBUSY/EPERM/EACCES-class failures are retried (limited, with backoff),
 * and each retry first clears the failed attempt's win-unpacked. On a
 * deterministic failure or after exhausting retries the real error is
 * re-thrown — never swallowed. Full child output is tee'd to a build log.
 */
async function runElectronBuilder(builderArgs) {
  fs.mkdirSync(BUILD_LOG_DIR, { recursive: true })
  const logPath = path.join(BUILD_LOG_DIR, `electron-builder-${timestamp()}.log`)
  const logStream = fs.createWriteStream(logPath, { flags: 'a' })
  console.log(`[electron-builder] full output → ${logPath}`)
  // Pre-empt the leftover-instance lock (the EnsureEmptyDir "Access is denied"
  // failure) before the first attempt rather than only reacting on retry.
  await killResidualUnpackedProcesses()
  try {
    for (let attempt = 1; attempt <= BUILDER_MAX_ATTEMPTS; attempt++) {
      if (attempt > 1) {
        await cleanReleaseDir()
        console.log(`[electron-builder] retry ${attempt}/${BUILDER_MAX_ATTEMPTS}`)
      }
      const result = await runCaptured(
        'npx',
        builderArgs,
        { cwd: DESKTOP_ROOT, shell: process.platform === 'win32' },
        logStream
      )
      if (result.error) throw result.error // spawn failure (e.g. npx not found) — not a lock
      if (result.status === 0) return

      const isTransient = TRANSIENT_LOCK_RE.test(result.output)
      if (attempt < BUILDER_MAX_ATTEMPTS && isTransient) {
        console.warn(
          `[electron-builder] transient file lock on attempt ${attempt} ` +
            `(exit ${result.status}); backing off ${BUILDER_RETRY_BACKOFF_MS / 1000}s before retry...`
        )
        await sleep(BUILDER_RETRY_BACKOFF_MS)
        continue
      }
      throw new Error(
        `electron-builder exited with ${result.status} after ${attempt} attempt(s)` +
          (isTransient
            ? ' — transient file lock persisted (see full output above and in the log)'
            : ' — see full output above and in the log')
      )
    }
  } finally {
    logStream.end()
  }
}

/**
 * Verify every declared payload exists under the directory that owns it:
 * generated runtime payloads under build/, app-shell sources under desktop/.
 * Each miss is reported with the root it was expected under, so the message
 * says immediately where the file belongs.
 */
function assertBuildOutputs() {
  console.log('[assert] verifying build/ payloads...')
  const missing = checkPayloads({
    buildDir: BUILD_DIR,
    appRoot: DESKTOP_ROOT,
    buildPayloads: BUILD_PAYLOADS,
    appPayloads: APP_PAYLOADS,
    existsSync: fs.existsSync,
  })
  if (missing.length > 0) {
    throw new Error(
      'missing required payloads (build/ = generated runtime payloads, ' +
        'desktop/ = app-shell files packed into app.asar):\n' +
        formatMissingPayloads(missing)
    )
  }
  console.log('[assert] all payloads present')
}

/**
 * Fail the build when the generated first-run template carries real
 * credentials.
 *
 * build/env.template.desktop is packed into app.asar as
 * scripts/env.template.desktop and copied to %APPDATA%\Ecliptrix\.env on first
 * run, so everything in it ships to every downloader — the v1.0.0 readiness
 * audit found the maintainer's live keys there (cache/release-prep/readiness.md
 * B1). prepare-env.js now defaults to placeholders; this assertion makes that
 * default impossible to regress, exactly like BUILD_PAYLOADS makes a missing
 * payload impossible to ship. Only KEY NAMES and value lengths are printed,
 * never the values.
 *
 * @param {object} [options] Overrides, so tests never need a packaging build.
 * @param {string} [options.templatePath] File to inspect; defaults to the
 *   generated build/env.template.desktop.
 * @param {Record<string, string|undefined>} [options.env] Environment read for
 *   the opt-in flag; defaults to process.env.
 * @returns {void}
 * @throws {Error} When the template is missing, or when it holds a
 *   secret-shaped non-placeholder pair and bundling real values was not
 *   explicitly opted into.
 */
function assertEnvTemplateIsPublicSafe(options = {}) {
  const templatePath =
    options.templatePath || path.join(BUILD_DIR, 'env.template.desktop')
  const env = options.env || process.env
  const displayPath = options.templatePath
    ? templatePath
    : 'build/env.template.desktop'
  console.log(`[assert] checking ${displayPath} for secrets...`)
  if (isBundleSecretsOptedIn(env)) {
    console.warn(
      '[assert] skipped — ECLIPTRIX_BUNDLE_SECRETS is set: this package ' +
        'carries REAL credentials and must never be published'
    )
    return
  }
  if (!fs.existsSync(templatePath)) {
    throw new Error(
      `missing first-run env template: ${templatePath} ` +
        '(scripts/prepare-env.js must run before this check)'
    )
  }
  const findings = findSecretShapedPairs(
    fs.readFileSync(templatePath, 'utf-8')
  )
  if (findings.length > 0) {
    throw new Error(
      'build/env.template.desktop contains secret-shaped values that would ' +
        'ship in app.asar (scripts/env.template.desktop) and be copied to ' +
        '%APPDATA%\\Ecliptrix\\.env on first run. Names only, values never ' +
        'printed:\n' +
        formatSecretFindings(findings) +
        '\nECLIPTRIX_BUNDLE_SECRETS is not set, so a public-safe template ' +
        '(placeholders only) was expected — regenerate it with ' +
        '`node scripts/prepare-env.js` (see scripts/prepare-env.js).'
    )
  }
  console.log('[assert] env.template.desktop: 0 secret-shaped values')
}

const EFFECTS_PAYLOAD_DIR = path.join(BUILD_DIR, 'effects')
const EFFECTS_BACKEND_DIR = path.join(BUILD_DIR, 'backend/app/services/effects')

/**
 * Fail the build when the effects payload cannot verify on a user machine.
 *
 * The runtime gate hashes every listed file before it accepts a job
 * (`effects-runtime/src/server.ts`). Nothing used to check that the manifest
 * only lists files packaging actually installs, so a single `.gitkeep` was
 * listed but never shipped: 特效 then answered EFFECT_RUNTIME_MISMATCH
 * ("渲染组件版本不符") on every install while dev stayed green.
 * `phase: 'packaged'` re-checks the copied tree, which is the only evidence
 * that matters; the source phase fails fast before a long build.
 *
 * @param {'source'|'packaged'} phase Which tree to verify.
 * @returns {Promise<void>} Resolves when the payload is self-consistent.
 * @throws {Error} On the first payload that does not verify.
 */
async function assertEffectsPayloadIdentity(phase) {
  const packaged = phase === 'packaged'
  const root = packaged ? path.join(UNPACKED_DIR, 'resources/effects')
    : EFFECTS_PAYLOAD_DIR
  const backendDir = packaged
    ? path.join(UNPACKED_DIR, 'resources/backend/app/services/effects')
    : EFFECTS_BACKEND_DIR
  console.log(`[assert] effects payload (${phase}): ${root}`)
  const result = await verifyPayload(root, { backendEffectsDir: backendDir })
  if (!result.ok) {
    const detail = result.error
      ? `manifest.json unreadable (${result.error})`
      : result.failures.map((item) => formatFailure(item)).join('\n')
    throw new Error(
      `effects payload does not verify (${phase}):\n${detail}`
    )
  }
  console.log(
    `[assert] effects payload identity ok (${result.checked} files)`
  )
}

function dirSizeBytes(dir) {
  let total = 0
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const entryPath = path.join(dir, entry.name)
    if (entry.isDirectory()) total += dirSizeBytes(entryPath)
    else if (entry.isFile()) total += fs.statSync(entryPath).size
  }
  return total
}

function gb(bytes) {
  return `${(bytes / 1024 ** 3).toFixed(2)}GB`
}

function printArtifacts() {
  console.log('[artifacts]')
  if (!fs.existsSync(RELEASE_DIR)) {
    console.warn('  release/ not found — electron-builder produced no output?')
    return
  }
  for (const name of fs.readdirSync(RELEASE_DIR)) {
    const artifactPath = path.join(RELEASE_DIR, name)
    const stat = fs.statSync(artifactPath)
    if (stat.isFile() && name.endsWith('.exe')) {
      console.log(`  ${name}  ${gb(stat.size)}  sha256=${sha256File(artifactPath)}`)
    } else if (stat.isDirectory() && name === 'win-unpacked') {
      console.log(`  win-unpacked/  ${gb(dirSizeBytes(artifactPath))}`)
    }
  }
}

function readPackagedRuntime() {
  const resources = path.join(UNPACKED_DIR, 'resources')
  for (const relative of ['backend/run.py',
    'backend/app/services/web_research/smoke.py',
    'python/Lib/site-packages/playwright/driver/node.exe',
    'python/Lib/site-packages/playwright/driver/package/browsers.json']) {
    if (!fs.statSync(path.join(resources, relative)).isFile()) {
      throw new Error(`最终包缺少研究资源: ${relative}`)
    }
  }
  const python = path.join(resources, 'python', 'python.exe')
  // CDP 方案（spec §3.6）：浏览器 = 应用自带的 Electron Chromium，
  // 不打包 playwright 浏览器二进制；只探测 pip 包与 node driver。
  const script = [
    'import json, sys',
    'from importlib.metadata import version',
    'import playwright.async_api, bs4',
    'print(json.dumps(dict(python=sys.version.split()[0], playwright=version("playwright"), bs4=version("beautifulsoup4"))))',
  ].join('\n')
  const result = spawnSync(python, ['-B', '-X', 'utf8', '-c', script], {
    cwd: path.resolve(DESKTOP_ROOT, '..'), windowsHide: true,
    encoding: 'utf8', timeout: 30000, maxBuffer: 1024 * 1024,
    env: { ...process.env, PYTHONNOUSERSITE: '1' },
  })
  if (result.status !== 0) throw new Error('包内研究运行时探测失败')
  const runtime = JSON.parse(result.stdout.trim())
  return { python: runtime.python, playwright: runtime.playwright,
    beautifulsoup: runtime.bs4,
    browser: 'embedded-electron-chromium (CDP)',
    ffmpeg: 'resources/ffmpeg/ffmpeg.exe', ffprobe: 'resources/ffmpeg/ffprobe.exe' }
}

async function writeResearchManifest(dirOnly, packagingStartedAt) {
  const workspaceRoot = path.resolve(DESKTOP_ROOT, '..')
  const git = args => {
    const result = spawnSync('git', args, { cwd: workspaceRoot,
      encoding: 'utf8', windowsHide: true, timeout: 10000 })
    if (result.status !== 0) throw new Error('无法读取构建源码身份')
    return result.stdout.trim()
  }
  const version = JSON.parse(fs.readFileSync(path.join(DESKTOP_ROOT, 'package.json'), 'utf8')).version
  // 与 electron-builder.yml 的 NSIS artifactName 精确对应，拒绝旧安装器。
  const installerPath = dirOnly ? null : path.join(RELEASE_DIR, `Ecliptrix-Setup-${version}.exe`)
  if (installerPath && fs.statSync(installerPath).mtimeMs < packagingStartedAt) {
    throw new Error('安装器不是本次打包产物')
  }
  const result = await createPackageManifest({ workspaceRoot,
    packageRoot: UNPACKED_DIR, releaseRoot: RELEASE_DIR,
    sourceHead: git(['rev-parse', 'HEAD']), dirty: !!git(['status', '--porcelain']),
    frontendBuildId: fs.readFileSync(path.join(UNPACKED_DIR,
      'resources/frontend/.next/BUILD_ID'), 'utf8').trim(),
    runtime: readPackagedRuntime(),
    installerPath: installerPath ? path.basename(installerPath) : null,
    onProgress: message => console.log('[research-manifest]', message),
  })
  if (!result.success) throw new Error(`研究包清单失败: ${result.errors.join('; ')}`)
  const target = path.join(RELEASE_DIR, 'research-build-manifest.json')
  const temporary = `${target}.${process.pid}.tmp`
  fs.writeFileSync(temporary, JSON.stringify(result.manifest, null, 2), { flag: 'wx' })
  fs.renameSync(temporary, target)
  console.log(`[research-manifest] package_id=${result.package_id}`)
}

async function main() {
  const args = parseArgs(process.argv.slice(2))

  if (args.clean) {
    fs.rmSync(BUILD_DIR, { recursive: true, force: true })
    fs.rmSync(RELEASE_DIR, { recursive: true, force: true })
    console.log('[clean] removed build/ and release/ (cache/ kept — downloads are the slow part)')
    return
  }

  const startedAt = Date.now()
  runPreflight(args)
  const urls = resolveUrls(args.cnMirror)
  prepareEffects()

  if (args.skipFrontend) console.log('[prepare-frontend] skipped (--skip-frontend)')
  else prepareFrontend()

  if (args.skipBackend) console.log('[prepare-backend] skipped (--skip-backend)')
  else await prepareBackend(urls)

  await prepareFfmpeg(urls)

  // Independent of the frontend/backend skip flags — reads the source .env
  // files (read-only) and emits a placeholder-only template unless
  // ECLIPTRIX_BUNDLE_SECRETS opts in, so it must run on every build to keep the
  // shipped key set in sync with the current .env.
  prepareEnv()
  // Security gate: build/env.template.desktop ships inside app.asar, so it
  // may only carry placeholders unless bundling secrets was explicitly opted
  // in (ECLIPTRIX_BUNDLE_SECRETS).
  assertEnvTemplateIsPublicSafe()

  assertBuildOutputs()
  await assertEffectsPayloadIdentity('source')

  console.log(`[electron-builder] packaging${args.dir ? ' (win-unpacked only)' : ' (NSIS + win-unpacked)'}...`)
  const builderArgs = ['electron-builder', '--win', '--x64', '--config', 'electron-builder.yml']
  if (args.dir) builderArgs.push('--dir')
  const packagingStartedAt = Date.now()
  await runElectronBuilder(builderArgs)
  await assertEffectsPayloadIdentity('packaged')
  await writeResearchManifest(args.dir, packagingStartedAt)

  printArtifacts()
  console.log(`[build] completed in ${((Date.now() - startedAt) / 60000).toFixed(1)} min`)
}

// Exported so the secret gate can be exercised on a synthetic template without
// running a packaging build (scripts/lib/secret-shape.test.js does exactly
// that); `npm run build` still goes through the require.main branch below.
module.exports = { assertEnvTemplateIsPublicSafe, APP_PAYLOADS }
// APP_PAYLOADS is exported for scripts/lib/assert-fresh-build.js, which compares
// the declared payload list against the files actually on disk (spec
// agent-browser-workspace-r3 §2.2 check 3): a whitelist alone can only prove
// "what is listed exists", never "what exists is listed".

if (require.main === module) {
  main().catch((err) => {
    console.error(`\n[build] FAILED: ${err.message}`)
    process.exit(1)
  })
}
