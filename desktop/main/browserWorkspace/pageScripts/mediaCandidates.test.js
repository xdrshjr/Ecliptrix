'use strict'

// jsdom 测试：页面侧视频候选脚本 collectMedia（spec agent-realtime-material-sourcing §3.3.1）。
//
// 与 pageScripts.test.js 同一套做法：脚本经 buildCall 序列化后在 jsdom 窗口里求值，
// 就是它在页面 isolated world 里的真实运行方式。**不测 m 编号**——编号由后端
// `browser_workspace/media.py` 登记，本脚本只回数组（spec §3.3.1）。

const assert = require('assert')
const { buildCall, collectMedia } = require('./index')
const { createRunner, main, makeJsdomWindow } = require('../testkit')

let JSDOM = null
try { ({ JSDOM } = require('jsdom')) } catch { JSDOM = null }

const HTML = `<!doctype html><html><head><title>现场</title>
<meta property="og:video" content="https://cdn.example/og.mp4">
<meta property="og:video:type" content="video/mp4">
<meta property="og:video:width" content="1280">
<meta property="og:video:height" content="720">
<meta property="og:video:duration" content="61">
<meta property="og:image" content="https://cdn.example/poster.jpg">
<script type="application/ld+json">
{"@context":"https://schema.org","@graph":[
 {"@type":"VideoObject","contentUrl":"https://cdn.example/jsonld.mp4","encodingFormat":"video/mp4",
  "width":1920,"height":1080,"duration":"PT1M2.5S","thumbnailUrl":"https://cdn.example/jl.jpg"},
 {"@type":"VideoObject","contentUrl":"https://cdn.example/live.m3u8","encodingFormat":"application/x-mpegURL"}
]}
</script>
</head><body>
<video id="v1" src="https://cdn.example/direct.mp4" poster="/p1.jpg" width="640" height="360"></video>
<video id="v2">
  <source src="https://cdn.example/sd.mp4" type="video/mp4">
  <source src="https://cdn.example/hd.webm" type="video/webm">
</video>
<video id="v3" src="https://other.example/dash.mpd" type="application/dash+xml"></video>
<video id="v4" src="blob:https://news.example/abc"></video>
<video id="v5" src="https://cdn.example/direct.mp4"></video>
</body></html>`

const exec = (w, arg) => w.eval(buildCall(collectMedia, arg))

async function run() {
  const t = createRunner()
  if (!JSDOM) {
    console.log('  skip - jsdom 未安装（仓库根 node_modules），collectMedia 未执行')
    return 0
  }

  await t.test('collectMedia: 四个来源都采到，且按绝对 URL 去重（同 URL 只留一条，元数据取更全的）', () => {
    const w = makeJsdomWindow(HTML, 'https://news.example/live')
    const media = exec(w, { limit: 100 })
    const urls = media.map((m) => m.media_url)
    assert.ok(urls.includes('https://cdn.example/direct.mp4'))
    assert.ok(urls.includes('https://cdn.example/sd.mp4'))
    assert.ok(urls.includes('https://cdn.example/hd.webm'))
    assert.ok(urls.includes('https://cdn.example/og.mp4'))
    assert.ok(urls.includes('https://cdn.example/jsonld.mp4'))
    // v1 与 v5 是同一个 URL：去重后只剩一条
    assert.strictEqual(urls.filter((u) => u === 'https://cdn.example/direct.mp4').length, 1)
    // 四条来源都出现过
    const sources = new Set(media.map((m) => m.source))
    for (const s of ['video_tag', 'source_tag', 'og_video', 'jsonld']) assert.ok(sources.has(s), s)
  })

  await t.test('collectMedia: progressive 判定 —— m3u8/mpd/blob:/DRM 一律 false 且必带 unsupported_reason', () => {
    const w = makeJsdomWindow(HTML, 'https://news.example/live')
    const media = exec(w, { limit: 100 })
    const byUrl = (u) => media.find((m) => m.media_url === u)
    const hls = byUrl('https://cdn.example/live.m3u8')
    assert.strictEqual(hls.progressive, false)
    assert.strictEqual(hls.unsupported_reason, 'hls')
    const dash = byUrl('https://other.example/dash.mpd')
    assert.strictEqual(dash.progressive, false)
    assert.strictEqual(dash.unsupported_reason, 'dash')
    const blob = byUrl('blob:https://news.example/abc')
    assert.strictEqual(blob.progressive, false)
    assert.strictEqual(blob.unsupported_reason, 'blob_inline')
    // 渐进式的那几条**不得**带这个字段（否则后端会误以为不可保存）
    for (const m of media.filter((x) => x.progressive)) assert.ok(!('unsupported_reason' in m), m.media_url)
    // DRM：mime 里出现 widevine 直接判不可保存
    w.document.body.insertAdjacentHTML('beforeend',
      '<video src="https://cdn.example/drm.mp4" type="video/mp4; widevine"></video>')
    const drm = exec(w, { limit: 100 }).find((m) => m.media_url === 'https://cdn.example/drm.mp4')
    assert.strictEqual(drm.progressive, false)
    assert.strictEqual(drm.unsupported_reason, 'drm')
  })

  await t.test('collectMedia: 字段形状正确（mime/宽高/时长/poster/needs_session），且不产出 video_id', () => {
    const w = makeJsdomWindow(HTML, 'https://news.example/live')
    const media = exec(w, { limit: 100 })
    const og = media.find((m) => m.media_url === 'https://cdn.example/og.mp4')
    assert.strictEqual(og.source, 'og_video')
    assert.strictEqual(og.mime, 'video/mp4')
    assert.strictEqual(og.width, 1280)
    assert.strictEqual(og.height, 720)
    assert.strictEqual(og.duration_s, 61)
    assert.strictEqual(og.poster_url, 'https://cdn.example/poster.jpg')
    const json = media.find((m) => m.media_url === 'https://cdn.example/jsonld.mp4')
    assert.strictEqual(json.duration_s, 62.5, 'ISO 8601 时长要换算成秒')
    assert.strictEqual(json.width, 1920)
    const direct = media.find((m) => m.media_url === 'https://cdn.example/direct.mp4')
    assert.strictEqual(direct.poster_url, 'https://news.example/p1.jpg', '相对 poster 要绝对化')
    assert.strictEqual(direct.width, 640)
    // source 标签自己有 type，而 video 元素没有：mime 由 <source type> 决定
    assert.strictEqual(media.find((m) => m.media_url === 'https://cdn.example/hd.webm').mime, 'video/webm')
    // 同站 → 带会话才有意义；跨站 → 会话 Cookie 不在这个 partition 里
    assert.strictEqual(direct.needs_session, false)
    // 编号是后端的职责：脚本一个都不能给
    for (const m of media) assert.ok(!('video_id' in m), m.media_url)
    // 固定字段集（字段名是 spec §3.3.1 的契约）
    const keys = ['media_url', 'source', 'mime', 'width', 'height', 'duration_s', 'has_audio', 'progressive', 'poster_url', 'needs_session']
    assert.deepStrictEqual(Object.keys(og).filter((k) => keys.includes(k)).sort(), [...keys].sort())
  })

  await t.test('collectMedia: needs_session 由同站判定；limit 截断且渐进式排在前面', () => {
    const w = makeJsdomWindow(HTML, 'https://news.example/live')
    // cdn.example 与 news.example 不同站 → false；把 video 换成同站 URL 后变 true
    w.document.body.insertAdjacentHTML('beforeend', '<video src="https://news.example/same.mp4"></video>')
    const media = exec(w, { limit: 100 })
    assert.strictEqual(media.find((m) => m.media_url === 'https://news.example/same.mp4').needs_session, true)
    const first = exec(w, { limit: 2 })
    assert.strictEqual(first.length, 2)
    assert.ok(first.every((m) => m.progressive), '可保存的候选必须排在前两条')
  })

  await t.test('collectMedia: 空页面回空数组，不抛异常（data: 与非常规 URL 已剔除）', () => {
    const w = makeJsdomWindow('<!doctype html><html><body><p>没有视频</p></body></html>', 'https://news.example/empty')
    // jsdom 求值出来的数组属于另一个 realm，deepStrictEqual 会因原型不同而失败，故比 JSON。
    assert.strictEqual(JSON.stringify(exec(w, { limit: 100 })), '[]')
    w.document.body.insertAdjacentHTML('beforeend', '<video src="data:video/mp4;base64,AAAA"></video>')
    assert.strictEqual(JSON.stringify(exec(w, { limit: 100 })), '[]', 'data: 视频没有来源页，必须忽略')
    // 函数必须自包含：序列化后的源码里不能出现模块级引用
    const source = collectMedia.toString()
    assert.ok(!/require\(/.test(source) && !/module\./.test(source))
  })

  return t.count()
}

if (require.main === module) main('mediaCandidates', run)
module.exports = { run }
