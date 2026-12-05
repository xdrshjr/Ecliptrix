'use strict'

// resourceFetch.js — fetch an image/media resource THROUGH a tab's session (spec §6.2).
//
// Why not let the backend download it:防盗链 / login-gated images only work with the
// tab's cookies and a matching Referer. Bytes come back to the backend, which still runs
// its own magic-number / size / dimension checks before anything enters the library.
// Every redirect hop is re-checked with the same URL guard as navigation.

const { WorkspaceError } = require('./approvalGate')
const scripts = require('./pageScripts')

const MAX_HOPS = 5
// 206 分段续传的次数上限：一个正常的 Range 应答最多再来几次就补齐了，超了就是
// 服务端在跟我们玩「每次只给一小段」，按错误上报而不是无限重连。
const MAX_SEGMENTS = 8
// 10 MiB 图片在慢网取回可能远超 30 s；三处必须成对（spec P0-5 / AC-I20）：
// 前端 browserTools 60 000 ms、backend driver.FETCH_TIMEOUT_S 55 s、这里 55 000 ms。
// 链路会被最小的一处掐断，且错误码伪装成 upstream_timeout。
// 这是 T4 档的默认值：**不要**为了媒体把它改大（spec §3.3.2 明确禁止），媒体走下面的入参。
const FETCH_TIMEOUT_MS = 55_000
// T5 档（browser_save_video）由后端逐次传入 timeout_ms = 185 000；这里只做上界夹取，
// 防止后端算错一个 0 就把主进程挂在一个永不返回的请求上。
const MAX_TIMEOUT_MS = 200_000
const KIND_PREFIXES = { image: ['image/'], media: ['image/', 'video/', 'audio/'] }

function acceptable(kind, contentType) {
  const type = String(contentType || '').toLowerCase()
  return (KIND_PREFIXES[kind] || []).some((p) => type.startsWith(p))
}

/** 把入参里的 timeout_ms 夹成一次合法超时；缺省/非法一律回 T4 的 55 000 ms。 */
function resolveTimeoutMs(value) {
  const num = Number(value)
  if (!Number.isFinite(num) || num <= 0) return FETCH_TIMEOUT_MS
  return Math.min(Math.round(num), MAX_TIMEOUT_MS)
}

/** 解析 `Content-Range: bytes 0-99/1234`；总长未知（`*`）时回 null。 */
function contentRangeTotal(raw) {
  const m = /^bytes\s+(\d+)-(\d+)\/(\d+|\*)$/i.exec(String(raw || '').trim())
  if (!m) return null
  return { start: Number(m[1]), end: Number(m[2]), total: m[3] === '*' ? null : Number(m[3]) }
}

/** Page-side reader for blob: URLs (runs in the isolated world; returns base64). */
async function readBlobInPage(arg) {
  const response = await fetch(arg.url)
  const blob = await response.blob()
  if (blob.size > arg.maxBytes) return { tooLarge: true }
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return { base64: btoa(binary), type: blob.type }
}

/**
 * @param {object} deps
 * @param {object} deps.net Electron `net`.
 * @param {(partition: string) => object} deps.sessionFor Electron session for the partition.
 * @param {object} deps.tabs
 * @param {object} deps.profiles
 * @param {object} deps.cdp
 * @param {(url: string, actor: 'user'|'agent') => { ok: boolean, url?: string, code?: string }} deps.checkUrl
 */
function createResourceFetcher(deps) {
  function readDataUrl(url, kind, maxBytes) {
    const match = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(url)
    if (!match) throw new WorkspaceError('invalid_argument', { field: 'url' })
    const type = match[1] || 'text/plain'
    if (!acceptable(kind, type)) throw new WorkspaceError('resource_not_image', { content_type: type })
    const body = match[2] ? Buffer.from(match[3], 'base64') : Buffer.from(decodeURIComponent(match[3]))
    if (body.length > maxBytes) throw new WorkspaceError('resource_too_large')
    return { status: 200, headers: { 'content-type': type, 'x-final-url': 'data:' }, body }
  }

  async function readBlob(tab, url, kind, maxBytes) {
    await deps.cdp.ensure(tab.id, tab.wc)
    const res = await deps.cdp.evalIsolated(tab.id, scripts.buildCall(readBlobInPage, { url, maxBytes }), { timeoutMs: 15_000 })
    if (res.tooLarge) throw new WorkspaceError('resource_too_large')
    if (!acceptable(kind, res.type)) throw new WorkspaceError('resource_not_image', { content_type: res.type })
    return { status: 200, headers: { 'content-type': res.type, 'x-final-url': 'blob:' }, body: Buffer.from(res.base64, 'base64') }
  }

  /**
   * 真实取字节（逐跳 checkUrl 守卫 + 会话 Cookie + Referer）。
   *
   * `kind='media'`（spec §3.3.2）：请求带 `Range: bytes=0-`；服务端回 206 就按
   * `Content-Range` 继续追加分段直到总量补齐，回 200 则整段收。两条路都过同一个
   * `maxBytes`；媒体分支先用 `content-length` / `Content-Range` 的总量做预检，
   * 超限**一个字节都不下**。返回体的 `status` 恒为 200，因为交出去的永远是完整资源
   * （分段是我们自己拼的，半截资源一律按错误上报，绝不冒充成功）。
   */
  function download(tab, url, kind, maxBytes, signal, timeoutMs) {
    const actor = tab.owner === 'agent' ? 'agent' : 'user'
    const session = deps.sessionFor(deps.profiles.partitionFor(deps.tabs.profileId()))
    const ranged = kind === 'media'
    return new Promise((resolve, reject) => {
      let hops = 0
      let request = null
      let segments = 0
      /** @type {Buffer[]} 已收下的分段（跨 206 续传累积） */
      const chunks = []
      let received = 0
      // 整条下载共用**一个**超时预算（续传不重置），否则一个慢服务端可以靠反复 206 无限续命。
      let timer = null
      // fail 必须自己清定时器：只 reject 不清定时器会让进程挂到超时（测试里尤其明显）。
      const fail = (err) => {
        if (timer) clearTimeout(timer)
        try { request && request.abort() } catch { /* already finished */ }
        reject(err)
      }
      timer = setTimeout(() => fail(new WorkspaceError('upstream_timeout')), timeoutMs || FETCH_TIMEOUT_MS)
      const done = (fn, value) => { clearTimeout(timer); fn(value) }
      if (signal) signal.addEventListener('abort', () => fail(new WorkspaceError('command_cancelled')))

      const start = (target, rangeStart) => {
        segments += 1
        if (segments > MAX_SEGMENTS) { fail(new WorkspaceError('upstream_error', { reason: 'range_incomplete' })); return }
        request = deps.net.request({ url: target, session, method: 'GET', redirect: 'manual', useSessionCookies: true })
        if (tab.url) request.setHeader('Referer', tab.url)
        if (ranged) request.setHeader('Range', rangeStart === null ? 'bytes=0-' : `bytes=${rangeStart}-`)
        request.on('redirect', (_status, _method, redirectUrl) => {
          hops += 1
          const verdict = deps.checkUrl(redirectUrl, actor)
          if (hops > MAX_HOPS || !verdict.ok) { fail(new WorkspaceError(verdict.code || 'navigation_blocked')); return }
          request.followRedirect()
        })
        request.on('error', (err) => done(reject, new WorkspaceError('upstream_error', { message: String(err.message).slice(0, 120) })))
        request.on('response', (response) => {
          const type = String(response.headers['content-type'] || '').split(';')[0].trim()
          if (response.statusCode >= 400) { fail(new WorkspaceError('upstream_error', { status: response.statusCode })); return }
          if (!acceptable(kind, type)) { fail(new WorkspaceError('resource_not_image', { content_type: type })); return }
          const range = response.statusCode === 206 ? contentRangeTotal(response.headers['content-range']) : null
          // 媒体分支的 content-length 预检：总量已知且超限就直接拒绝，一个字节不读。
          // 206 的 content-length 是**分段长度**，总量要看 Content-Range（未知记 `*`）。
          const declared = response.headers['content-length'] === undefined ? NaN : Number(response.headers['content-length'])
          const totalGuess = range && range.total !== null ? range.total : declared
          if (ranged && Number.isFinite(totalGuess) && totalGuess > maxBytes) { fail(new WorkspaceError('resource_too_large')); return }
          let size = 0
          response.on('data', (chunk) => {
            size += chunk.length
            received += chunk.length
            if (size > maxBytes || received > maxBytes) { fail(new WorkspaceError('resource_too_large')); return }
            chunks.push(chunk)
          })
          response.on('end', () => {
            // 服务端把整段切小了：按 Content-Range 的总量继续追加，直到补齐。
            if (range && range.total !== null && received < range.total) {
              // 只清掉这一次的超时占位，续传会重新挂；整条下载的总预算由 MAX_SEGMENTS 兜底。
              clearTimeout(timer)
              start(target, received)
              return
            }
            if (range && range.total !== null && received !== range.total) { fail(new WorkspaceError('upstream_error', { reason: 'range_mismatch' })); return }
            done(resolve, { status: 200, headers: { 'content-type': type, 'x-final-url': target }, body: Buffer.concat(chunks) })
          })
          response.on('error', () => fail(new WorkspaceError('upstream_error')))
        })
        request.end()
      }
      start(url, ranged ? null : undefined)
    })
  }

  /**
   * @param {{ tab_id: string, url: string, kind: 'image'|'media', max_bytes?: number, timeout_ms?: number }} body
   * @param {AbortSignal} [signal]
   * @returns {Promise<{ status: number, headers: object, body: Buffer }>}
   * @throws {WorkspaceError}
   */
  async function fetchResource(body, signal) {
    const tab = deps.tabs.get(body.tab_id)
    if (!tab) throw new WorkspaceError('browser_session_lost')
    const kind = body.kind === 'media' ? 'media' : 'image'
    const maxBytes = Math.min(Math.max(1, Number(body.max_bytes) || 20 * 1024 * 1024), 50 * 1024 * 1024)
    const url = String(body.url || '')
    // T4/T5 两档共用同一条链路，差别只在入参：图片链不传 → 仍是 55 000 ms（不受影响）。
    const timeoutMs = resolveTimeoutMs(body.timeout_ms)
    if (url.startsWith('data:')) return readDataUrl(url, kind, maxBytes)
    if (url.startsWith('blob:')) return readBlob(tab, url, kind, maxBytes)
    const verdict = deps.checkUrl(url, tab.owner === 'agent' ? 'agent' : 'user')
    if (!verdict.ok) throw new WorkspaceError(verdict.code)
    return download(tab, verdict.url, kind, maxBytes, signal, timeoutMs)
  }

  return { fetchResource }
}

module.exports = { createResourceFetcher, acceptable, resolveTimeoutMs, contentRangeTotal, FETCH_TIMEOUT_MS, MAX_TIMEOUT_MS }
