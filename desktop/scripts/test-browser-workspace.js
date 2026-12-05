'use strict'

// Runs the browser-workspace unit/integration suites in one process (spec agent-browser-workspace
// §8.2). Pure node, no Electron: `npm run test:browser` works on every platform. jsdom is read from
// the repo-root node_modules; without it the page-script and integration suites report a skip.

const LOADERS = {
  navigationGuard: () => require('../main/browserWorkspace/navigationGuard.test.js'),
  core: () => require('../main/browserWorkspace/core.test.js'),
  cookiePersister: () => require('../main/browserWorkspace/cookiePersister.test.js'),
  hardening: () => require('../main/browserWorkspace/hardening.test.js'),
  pageScripts: () => require('../main/browserWorkspace/pageScripts/pageScripts.test.js'),
  article: () => require('../main/browserWorkspace/pageScripts/article.test.js'),
  // 页面侧视频候选脚本（spec agent-realtime-material-sourcing §3.3.1）：四来源采集、
  // 去重与 progressive 判定；m 编号归后端，脚本只回数组。
  mediaCandidates: () => require('../main/browserWorkspace/pageScripts/mediaCandidates.test.js'),
  // resourceFetch 的媒体增量（§3.3.2）：timeout_ms 入参、Range/206 续传、
  // content-length 预检与超限；图片链的既有行为由 misc 套件继续守着。
  resourceFetchMedia: () => require('../main/browserWorkspace/resourceFetch.media.test.js'),
  cdpEngine: () => require('../main/browserWorkspace/cdpEngine.test.js'),
  control: () => require('../main/browserWorkspace/control.test.js'),
  controlServer: () => require('../main/browserWorkspace/controlServer.test.js'),
  misc: () => require('../main/browserWorkspace/misc.test.js'),
  loginHeuristics: () => require('../main/browserWorkspace/loginHeuristics.test.js'),
  integration: () => require('../main/browserWorkspace/integration.test.js'),
  // Settings-freshness pin for agent `open` (packaged smoke ②): the main-process
  // guard must not decide on a 30 s stale cache while the backend reads live values.
  actionsRefresh: () => require('../main/browserWorkspace/actionsRefresh.test.js'),
  // Packaged-build freshness gate (spec agent-browser-workspace-r3 §3.2):
  // proves the package under test is complete and newer than src/, so the
  // smoke can never again report a pass on a stale win-unpacked tree.
  assertFreshBuild: () => require('./lib/assert-fresh-build.test.js'),
  // Leak predicate behind smoke check ① (spec agent-browser-workspace §8.3): pins
  // that a HEALTHY `/capabilities` body — which legitimately echoes
  // `limits.context_window_tokens` — is not a control-token leak, while the token's
  // name/shape still fails. Without this, the gate's false positive comes back.
  controlTokenLeak: () => require('./lib/control-token-leak.test.js'),
  // Walkthrough-evidence gate (spec agent-browser-workspace-r3 §3.3): validates
  // the I2-8 table's column names, ①–⑪ rows, three-tier prefixes and tally.
  checkWalkthroughTable: () => require('./check-walkthrough-table.test.js'),
}

async function main() {
  const totals = []
  for (const [name, load] of Object.entries(LOADERS)) {
    process.stdout.write(`\n[test-browser] ── ${name} ──\n`)
    // eslint-disable-next-line no-await-in-loop
    totals.push({ name, count: await load().run() })
  }
  const total = totals.reduce((sum, entry) => sum + entry.count, 0)
  console.log(`\n[test-browser] PASS — ${totals.map((e) => `${e.name}=${e.count}`).join(' ')} (total ${total})`)
  process.exit(0)
}

main().catch((err) => {
  console.error(`[test-browser] FAIL: ${(err && err.stack) || err}`)
  process.exit(1)
})
