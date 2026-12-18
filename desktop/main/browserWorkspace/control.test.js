'use strict'

// Pure-node tests: control holder rules + viewHost layout computation + tabs model.

const assert = require('assert')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { EventEmitter } = require('events')
const { createControl } = require('./control')
const { computeLayout, scaleAndClip } = require('./viewHost')
const { createTabs, MAX_RUN_OPENS } = require('./tabs')
const { createProfiles } = require('./profiles')
const { checkUrl } = require('./navigationGuard')
const { createRunner, main } = require('./testkit')

function makeControl(overrides = {}) {
  let t = 1_000_000
  const released = []
  const ctl = createControl({
    now: () => t, getSettings: () => ({ idle_release_seconds: 45 }), hasPendingApproval: () => false,
    onChange: () => {}, onReleased: (r) => released.push(r), ...overrides,
  })
  return { ctl, released, advance: (ms) => { t += ms } }
}

const baseLayout = {
  views: [{ tabId: 'a', agentBusy: false }, { tabId: 'b', agentBusy: false }], activeTabId: 'a',
  dockRect: { x: 100, y: 50, width: 800, height: 600 }, dockVisible: true, occluded: false, locked: false,
  zoom: 1, contentBounds: { width: 1600, height: 900 }, lastViewport: { width: 800, height: 600 },
}

function fakeWc() {
  const wc = new EventEmitter()
  Object.assign(wc, {
    destroyed: false, url: '', isDestroyed() { return this.destroyed }, getURL() { return this.url }, getTitle: () => 't',
    isLoading: () => false, loadURL(u) { this.url = u; return Promise.resolve() }, setWindowOpenHandler(fn) { this.openHandler = fn },
    setBackgroundThrottling() {}, setAudioMuted() {}, isCurrentlyAudible: () => false, close() { this.destroyed = true },
    navigationHistory: { canGoBack: () => false, canGoForward: () => false },
  })
  return wc
}

function makeTabs(dir, settings = {}) {
  const created = []
  const viewHost = {
    create(id) { const wc = fakeWc(); created.push(id); return { wc } }, setActive() {}, destroy() {},
  }
  const profiles = createProfiles({ dir })
  const tabs = createTabs({
    viewHost, profiles, dir, getSettings: () => ({ max_tabs: 3, agent_max_tabs: 2, ...settings }),
    checkUrl: (u, actor) => checkUrl(u, { actor }), prepareSession() {}, onChange() {}, setTimer: () => ({}),
  })
  tabs.mountProfile('default')
  return { tabs, created }
}

async function run() {
  const t = createRunner()

  await t.test('control: acquire is single-run, idle→agent, other run gets browser_busy', () => {
    const { ctl } = makeControl()
    assert.deepStrictEqual(ctl.acquire('r1'), { ok: true })
    assert.strictEqual(ctl.holder(), 'agent')
    assert.strictEqual(ctl.acquire('r2').code, 'browser_busy')
    assert.deepStrictEqual(ctl.acquire('r1'), { ok: true })
  })

  await t.test('control: user input flips to user (not while acting / in 150ms tail) and refuses agent', () => {
    const { ctl, advance } = makeControl()
    ctl.acquire('r1')
    ctl.begin()
    ctl.userInput()
    assert.strictEqual(ctl.holder(), 'agent')
    ctl.end()
    advance(100)
    ctl.userInput()
    assert.strictEqual(ctl.holder(), 'agent')
    advance(100)
    ctl.userInput()
    assert.strictEqual(ctl.holder(), 'user')
    assert.strictEqual(ctl.acquire('r1').code, 'user_in_control')
  })

  await t.test('control: auto-return after 8s of no input; manual takeover stays until returned', () => {
    const { ctl, advance } = makeControl()
    ctl.acquire('r1')
    advance(500)
    ctl.userInput()
    advance(8001)
    ctl.tick()
    assert.strictEqual(ctl.holder(), 'agent')
    ctl.takeOver()
    advance(60_000)
    ctl.tick()
    assert.strictEqual(ctl.holder(), 'user')
    ctl.returnControl()
    assert.strictEqual(ctl.holder(), 'agent')
  })

  await t.test('control: idle release at 45s, not while approval pending or command in flight', () => {
    let pending = true
    const { ctl, released, advance } = makeControl({ hasPendingApproval: () => pending })
    ctl.acquire('r1')
    ctl.begin(); ctl.end()
    advance(46_000)
    ctl.tick()
    assert.strictEqual(ctl.holder(), 'agent')
    pending = false
    ctl.begin()
    advance(46_000)
    ctl.tick()
    assert.strictEqual(ctl.holder(), 'agent')
    ctl.end()
    advance(46_000)
    ctl.tick()
    assert.strictEqual(ctl.holder(), 'idle')
    assert.deepStrictEqual(released, ['r1'])
    assert.strictEqual(ctl.release('nope'), false)
  })

  await t.test('layout: active tab on screen with scaled+clipped bounds, others hidden', () => {
    const out = computeLayout({ ...baseLayout, zoom: 1.25 })
    assert.deepStrictEqual(out.get('a'), { visible: true, bounds: { x: 125, y: 63, width: 1000, height: 750 } })
    assert.strictEqual(out.get('b').visible, false)
    assert.deepStrictEqual(scaleAndClip({ x: 1500, y: 0, width: 400, height: 100 }, 1, { width: 1600, height: 900 }),
      { x: 1500, y: 0, width: 100, height: 100 })
  })

  await t.test('layout R1-3: dock closed / occluded / minimised never hides a busy agent view (parked inside the window)', () => {
    const busy = { ...baseLayout, views: [{ tabId: 'a', agentBusy: true }, { tabId: 'b', agentBusy: true }] }
    const parkedAt = { x: 1599, y: 899, width: 800, height: 600 } // last content pixel, full-size viewport
    assert.deepStrictEqual(computeLayout({ ...busy, dockVisible: false }).get('a'), { visible: true, bounds: parkedAt })
    assert.deepStrictEqual(computeLayout({ ...busy, occluded: true }).get('a').bounds, parkedAt)
    const inactive = computeLayout(busy)
    assert.deepStrictEqual(inactive.get('b').bounds, parkedAt)
    assert.ok(inactive.get('b').bounds.x < 1600 && inactive.get('b').bounds.width > 0 && inactive.get('b').bounds.height > 0)
    assert.strictEqual(computeLayout({ ...baseLayout, dockVisible: false }).get('a').visible, false)
  })

  await t.test('layout: locked hides everything even when agent busy (identity gate)', () => {
    const out = computeLayout({ ...baseLayout, locked: true, views: [{ tabId: 'a', agentBusy: true }] })
    assert.deepStrictEqual(out.get('a'), { visible: false, bounds: null })
  })

  await t.test('tabs: blank start tab, limits, agent ownership, adopt-on-release', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-tabs-'))
    const { tabs, created } = makeTabs(dir)
    assert.strictEqual(tabs.infos().length, 1)
    assert.strictEqual(created.length, 0)
    const a1 = tabs.open({ url: 'https://example.com/', owner: 'agent', runId: 'r1' })
    const a2 = tabs.open({ url: 'https://example.org/', owner: 'agent', runId: 'r1' })
    assert.ok(a1.ok && a2.ok)
    assert.strictEqual(tabs.open({ url: 'https://x.com/', owner: 'agent', runId: 'r1' }).code, 'tab_limit_reached')
    assert.strictEqual(tabs.agentTabFor('r1').id, a1.tab.id)
    tabs.adoptRun('r1')
    assert.strictEqual(tabs.get(a1.tab.id).owner, 'user')
    assert.strictEqual(tabs.get(a1.tab.id).origin, 'agent')
    assert.strictEqual(tabs.agentTabFor('r1'), null)
  })
  // 循环硬闸（spec agent-realtime-material-sourcing §3.4 / AC-18 / R-2）：
  // 「开浏览器 → 失败 → 再开」必须被确定性掐断，而不是靠提示词劝阻。
  await t.test('tabs: 同一 run 打开上限 6 次，第 7 次 browser_open_limit；计数按 run 独立且不持久化', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-open-limit-'))
    // 页签总量放宽到 12，保证被拦下来的只有 run 计数这一条
    const { tabs } = makeTabs(dir, { agent_max_tabs: 5, max_tabs: 12 })
    for (let i = 0; i < MAX_RUN_OPENS; i += 1) {
      const made = tabs.open({ url: 'https://example.com/', owner: 'agent', runId: 'r1' })
      assert.ok(made.ok, `第 ${i + 1} 次必须放行`)
      // 每开一次就关掉：证明拦的是「开过几次」而不是「同时开着几个」
      tabs.close(made.tab.id, { keepOne: false })
    }
    assert.strictEqual(tabs.runOpenCount('r1'), 6)
    assert.strictEqual(tabs.open({ url: 'https://example.com/', owner: 'agent', runId: 'r1' }).code, 'browser_open_limit')
    // 另一个 run 不受影响（按 runId 各自累计）
    assert.ok(tabs.open({ url: 'https://example.com/', owner: 'agent', runId: 'r2' }).ok)
    // 用户自己开的页签不计数（这是 agent 的闸门，不该误伤用户）
    for (let i = 0; i < 10; i += 1) {
      const made = tabs.open({ url: 'https://example.com/user', owner: 'user' })
      assert.ok(made.ok)
      tabs.close(made.tab.id, { keepOne: false })
    }
    // run 结束（adoptRun）后计数作废
    tabs.adoptRun('r2')
    assert.strictEqual(tabs.runOpenCount('r2'), 0)
    assert.ok(tabs.open({ url: 'https://example.com/', owner: 'agent', runId: 'r2' }).ok)
    // 不持久化：tabs-*.json 里只有 user 页签，没有计数表
    tabs.persistNow()
    const persisted = fs.readFileSync(path.join(dir, 'tabs-default.json'), 'utf8')
    assert.ok(!persisted.includes('runOpen') && !persisted.includes('"r1"'))
  })


  await t.test('tabs: navigate refuses dangerous schemes; persisted tabs restore dormant', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-tabs-'))
    const first = makeTabs(dir)
    const opened = first.tabs.open({ url: 'https://example.com/a' })
    assert.strictEqual(first.tabs.navigate(opened.tab, 'javascript:alert(1)').code, 'navigation_blocked')
    first.tabs.persistNow()
    const second = makeTabs(dir)
    assert.ok(second.tabs.infos().some((i) => i.url === 'https://example.com/a'))
    assert.ok(second.created.length <= 1) // only the active tab got a view
  })

  await t.test('tabs: closing the last tab leaves a blank one; agent tabs are not persisted', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-tabs-'))
    const { tabs } = makeTabs(dir)
    const agent = tabs.open({ url: 'https://example.com/', owner: 'agent', runId: 'r' })
    tabs.persistNow()
    const saved = JSON.parse(fs.readFileSync(path.join(dir, 'tabs-default.json'), 'utf8'))
    assert.ok(!saved.tabs.some((x) => x.id === agent.tab.id))
    for (const tab of tabs.list()) tabs.close(tab.id)
    assert.strictEqual(tabs.infos().length, 1)
    assert.strictEqual(tabs.infos()[0].url, '')
  })

  await t.test('tabs: project buckets isolate history (A tabs never show in B), adoptRun writes to its own bucket', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-tabs-scope-'))
    const { tabs } = makeTabs(dir)
    tabs.mountScope('default', 'project-a')
    // Agent 在项目 A 打开页面；run 结束后 adoptRun 转正并持久化到项目 A 桶。
    const agentTab = tabs.open({ url: 'https://example.com/a', owner: 'agent', runId: 'run-a' })
    assert.ok(agentTab.ok)
    tabs.adoptRun('run-a')
    tabs.persistNow()
    tabs.mountScope('default', 'project-b')
    assert.ok(!tabs.infos().some((i) => i.url === 'https://example.com/a'), 'B 不得看到 A 的页签')
    tabs.open({ url: 'https://example.org/b' })
    tabs.persistNow()
    // 返回 A：仍是 A 自己的记录
    tabs.mountScope('default', 'project-a')
    assert.ok(tabs.infos().some((i) => i.url === 'https://example.com/a'))
    assert.ok(!tabs.infos().some((i) => i.url === 'https://example.org/b'))
  })

  await t.test('tabs: legacy tabs-default.json only restores for the null bucket, never for a project bucket', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-tabs-legacy-'))
    const first = makeTabs(dir)
    first.tabs.open({ url: 'https://example.com/legacy' })
    first.tabs.persistNow()
    const legacy = JSON.parse(fs.readFileSync(path.join(dir, 'tabs-default.json'), 'utf8'))
    assert.ok(legacy.tabs.some((x) => x.url === 'https://example.com/legacy'))
    // 进入项目桶：不得回退读无项目桶
    const scoped = createTabs({
      viewHost: { create: () => ({ wc: fakeWc() }), setActive() {}, destroy() {} },
      profiles: createProfiles({ dir }),
      dir,
      getSettings: () => ({ max_tabs: 3, agent_max_tabs: 2 }),
      checkUrl: (u, actor) => checkUrl(u, { actor }), prepareSession() {}, onChange() {}, setTimer: () => ({}),
    })
    scoped.mountScope('default', 'project-x')
    assert.ok(!scoped.infos().some((i) => i.url === 'https://example.com/legacy'))
  })

  await t.test('tabs: unsafe project ids are hashed, not used as path segments', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-tabs-safe-'))
    const { tabs } = makeTabs(dir)
    tabs.mountScope('default', '../evil')
    tabs.open({ url: 'https://example.com/x' })
    tabs.persistNow()
    const files = fs.readdirSync(dir).filter((f) => f.startsWith('tabs-default-'))
    assert.strictEqual(files.length, 1)
    assert.ok(/^tabs-default-p[0-9a-f]{16}\.json$/.test(files[0]), files[0])
  })

  return t.count()
}

if (require.main === module) main('control', run)
module.exports = { run }
