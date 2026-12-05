'use strict'

// 假 Electron 测试：resourceFetch.js 的媒体增量（spec agent-realtime-material-sourcing §3.3.2）。
//
// 覆盖三处增量：① 可选 timeout_ms（缺省仍是 55 000，图片链不受影响）；
// ② kind='media' 带 `Range: bytes=0-`，206 按 Content-Range 续传拼接、200 整段收，
// 两条路都过同一个 maxBytes；③ content-length 预检超限即拒绝，一个字节不读。

const assert = require('assert')
const { EventEmitter } = require('events')
const { createResourceFetcher, resolveTimeoutMs, contentRangeTotal, FETCH_TIMEOUT_MS, MAX_TIMEOUT_MS } = require('./resourceFetch')
const { checkUrl } = require('./navigationGuard')
const { createRunner, main } = require('./testkit')

const TAB_URL = 'https://page.example/article'

/**
 * 假 electron.net：每个请求交给 `handler({ url, headers, index })` 决定怎么应答。
 * `step.noResponse` 用来模拟「服务端不说话」以验证超时。
 * @param {(ctx: { url: string, headers: object, index: number }) => object} handler
 */
function fakeNet(handler) {
  const requests = []
  return {
    requests,
    request({ url }) {
      const req = new EventEmitter()
      const headers = {}
      let record = null
      req.headers = headers
      req.setHeader = (key, value) => { headers[String(key).toLowerCase()] = value }
      req.abort = () => { req.aborted = true; if (record) record.aborted = true }
      req.followRedirect = () => { throw new Error('本套用例不应出现重定向') }
      req.end = () => {
        const index = requests.length
        record = { url, headers: { ...headers }, aborted: false, delivered: 0 }
        requests.push(record)
        const step = handler({ url, headers: { ...headers }, index })
        setImmediate(() => {
          if (req.aborted || !step || step.noResponse) return
          const response = new EventEmitter()
          response.statusCode = step.status || 200
          response.headers = step.headers || { 'content-type': step.type || 'video/mp4' }
          req.emit('response', response)
          for (const chunk of step.chunks || []) {
            if (req.aborted) return
            record.delivered += 1
            response.emit('data', Buffer.from(chunk))
          }
          if (!req.aborted) response.emit('end')
        })
      }
      return req
    },
  }
}

function makeFetcher(handler) {
  const tab = { id: 't1', owner: 'agent', url: TAB_URL }
  const net = fakeNet(handler)
  const fetcher = createResourceFetcher({
    net, sessionFor: () => ({}), tabs: { get: (id) => (id === 't1' ? tab : null), profileId: () => 'default' },
    profiles: { partitionFor: (id) => `persist:wb-${id}` }, cdp: {}, checkUrl: (u, actor) => checkUrl(u, { actor }),
  })
  return { fetcher, net }
}

async function run() {
  const t = createRunner()

  await t.test('timeout_ms：缺省仍是 55 000（图片链不变），非法值回落，超上界被夹', () => {
    assert.strictEqual(FETCH_TIMEOUT_MS, 55_000)
    assert.strictEqual(resolveTimeoutMs(undefined), 55_000)
    assert.strictEqual(resolveTimeoutMs(null), 55_000)
    assert.strictEqual(resolveTimeoutMs('abc'), 55_000)
    assert.strictEqual(resolveTimeoutMs(0), 55_000)
    assert.strictEqual(resolveTimeoutMs(-5), 55_000)
    // T5 档：browser_save_video 传的就是这个数
    assert.strictEqual(resolveTimeoutMs(185_000), 185_000)
    assert.strictEqual(resolveTimeoutMs(999_999), MAX_TIMEOUT_MS)
    assert.strictEqual(contentRangeTotal('bytes 0-99/1234').total, 1234)
    assert.strictEqual(contentRangeTotal('bytes 0-99/*').total, null)
    assert.strictEqual(contentRangeTotal('nonsense'), null)
  })

  await t.test('timeout_ms 真的生效：入参 60 ms 的沉默服务端按 upstream_timeout 收场', async () => {
    const { fetcher } = makeFetcher(() => ({ noResponse: true }))
    const startedAt = Date.now()
    await assert.rejects(
      fetcher.fetchResource({ tab_id: 't1', url: 'https://cdn.example/v.mp4', kind: 'media', timeout_ms: 60 }),
      { code: 'upstream_timeout' })
    const elapsed = Date.now() - startedAt
    assert.ok(elapsed < 3000, `超时必须按入参触发，实际等了 ${elapsed} ms`)
  })

  await t.test('kind=media 带 Range: bytes=0- 与 Referer；kind=image 不带 Range', async () => {
    const { fetcher, net } = makeFetcher(({ url }) =>
      (/.png$/.test(url) ? { type: 'image/png', chunks: ['ab'] } : { type: 'video/mp4', chunks: ['ab'] }))
    await fetcher.fetchResource({ tab_id: 't1', url: 'https://cdn.example/v.mp4', kind: 'media' })
    assert.strictEqual(net.requests[0].headers.range, 'bytes=0-')
    assert.strictEqual(net.requests[0].headers.referer, TAB_URL)
    await fetcher.fetchResource({ tab_id: 't1', url: 'https://cdn.example/a.png', kind: 'image' })
    assert.strictEqual(net.requests[1].headers.range, undefined, '图片链不得带 Range')
  })

  await t.test('206 分段：按 Content-Range 续传直到总量补齐，字节顺序与整段一致', async () => {
    const full = 'AAAABBBBCCCCDDDD'
    const { fetcher, net } = makeFetcher(({ headers }) => {
      const start = Number(/^bytes=(\d+)-$/.exec(headers.range)[1])
      const size = 4 // 服务端每次只给 4 字节，逼出续传
      const end = Math.min(start + size, full.length) - 1
      return { status: 206, type: 'video/mp4', headers: {
        'content-type': 'video/mp4', 'content-range': `bytes ${start}-${end}/${full.length}`, 'content-length': String(end - start + 1),
      }, chunks: [full.slice(start, end + 1)] }
    })
    const out = await fetcher.fetchResource({ tab_id: 't1', url: 'https://cdn.example/v.mp4', kind: 'media', max_bytes: 1000 })
    assert.strictEqual(out.body.toString(), full)
    assert.strictEqual(out.status, 200, '交出去的必须是完整资源，恒为 200')
    // 首段 bytes=0-，后续按已收字节继续
    assert.deepStrictEqual(net.requests.map((r) => r.headers.range), ['bytes=0-', 'bytes=4-', 'bytes=8-', 'bytes=12-'])
  })

  await t.test('206 总长在 Content-Range 里、且超过 max_bytes：一个字节都不读就拒绝', async () => {
    const { fetcher, net } = makeFetcher(() => ({ status: 206, type: 'video/mp4', headers: {
      'content-type': 'video/mp4', 'content-range': 'bytes 0-9/9999', 'content-length': '10',
    }, chunks: ['0123456789'] }))
    await assert.rejects(fetcher.fetchResource({ tab_id: 't1', url: 'https://cdn.example/v.mp4', kind: 'media', max_bytes: 100 }),
      { code: 'resource_too_large' })
    // 预检发生在 response 回调里、data 事件之前：请求被 abort，没有一个 data 被消费。
    assert.strictEqual(net.requests.length, 1)
    assert.strictEqual(net.requests[0].delivered, 0, '预检拒绝必须不读任何字节')
    assert.strictEqual(net.requests[0].aborted, true)
  })

  await t.test('200 整段收：content-length 预检超限即拒绝（不下载），未超限则整段通过', async () => {
    const big = makeFetcher(() => ({ status: 200, type: 'video/mp4', headers: {
      'content-type': 'video/mp4', 'content-length': '5000',
    }, chunks: ['x'.repeat(5000)] }))
    await assert.rejects(big.fetcher.fetchResource({ tab_id: 't1', url: 'https://cdn.example/v.mp4', kind: 'media', max_bytes: 1000 }),
      { code: 'resource_too_large' })
    const small = makeFetcher(() => ({ status: 200, type: 'video/mp4', headers: {
      'content-type': 'video/mp4', 'content-length': '4',
    }, chunks: ['wxyz'] }))
    const out = await small.fetcher.fetchResource({ tab_id: 't1', url: 'https://cdn.example/v.mp4', kind: 'media', max_bytes: 1000 })
    assert.strictEqual(out.body.toString(), 'wxyz')
  })

  await t.test('无 content-length 时靠流式累计兜底：读超 max_bytes 立即失败', async () => {
    const { fetcher } = makeFetcher(() => ({ status: 200, type: 'video/mp4', headers: { 'content-type': 'video/mp4' },
      chunks: ['a'.repeat(60), 'b'.repeat(60)] }))
    await assert.rejects(fetcher.fetchResource({ tab_id: 't1', url: 'https://cdn.example/v.mp4', kind: 'media', max_bytes: 100 }),
      { code: 'resource_too_large' })
  })

  await t.test('size=0：空体照原样返回空 Buffer（0 字节是否算失败由后端裁定，spec §3.3.2）', async () => {
    const { fetcher } = makeFetcher(() => ({ status: 200, type: 'video/mp4', headers: {
      'content-type': 'video/mp4', 'content-length': '0',
    }, chunks: [] }))
    const out = await fetcher.fetchResource({ tab_id: 't1', url: 'https://cdn.example/empty.mp4', kind: 'media', max_bytes: 1000 })
    assert.strictEqual(out.body.length, 0)
    assert.strictEqual(out.status, 200)
  })

  await t.test('206 一直补齐不了：超过续传上限按 upstream_error 上报，不无限重连', async () => {
    const { fetcher, net } = makeFetcher(({ headers }) => {
      const start = Number(/^bytes=(\d+)-$/.exec(headers.range)[1])
      return { status: 206, type: 'video/mp4', headers: {
        'content-type': 'video/mp4', 'content-range': `bytes ${start}-${start}/${start + 100}`, 'content-length': '1',
      }, chunks: ['x'] }
    })
    await assert.rejects(fetcher.fetchResource({ tab_id: 't1', url: 'https://cdn.example/v.mp4', kind: 'media', max_bytes: 1000 }),
      { code: 'upstream_error' })
    assert.ok(net.requests.length <= 9, `续传次数必须受限，实际 ${net.requests.length} 次`)
  })

  await t.test('媒体链仍是同一条守卫：非媒体 content-type 被拒', async () => {
    const { fetcher } = makeFetcher(() => ({ status: 200, type: 'text/html', chunks: ['<p>'] }))
    await assert.rejects(fetcher.fetchResource({ tab_id: 't1', url: 'https://cdn.example/v.mp4', kind: 'media' }),
      { code: 'resource_not_image' })
  })

  return t.count()
}

if (require.main === module) main('resourceFetch.media', run)
module.exports = { run }
