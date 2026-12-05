'use strict'

// pageScripts/mediaCandidates.js — 页面侧视频候选脚本（spec §3.3.1 / §4.3）。
//
// 与 snapshot.js 的 collectImages 同构：本函数会被 `Function.prototype.toString()`
// 序列化后注入页面的 isolated world `ecx` 执行，所以**必须完全自包含**——不得闭包引用
// 模块级变量（注入后那些名字都不存在）。因此所有辅助函数都嵌在函数体内。
// `m1…m99` 的编号由后端（`browser_workspace/media.py`）负责登记，本脚本**只回数组**，
// 不产出 `video_id`，也不做 `media_max` 截断（截断发生在后端归一化阶段）。

/**
 * 采集渐进式视频候选（`<video>` / `<video><source>` / `og:video` / JSON-LD `contentUrl`）。
 * 按绝对 URL 去重后返回；`progressive=false` 的候选必带 `unsupported_reason`
 * 且不会进入可保存闭集（本轮不支持分段流 / DRM，spec §3.3.1 + 风险 R-3）。
 * @param {{ limit?: number }} [opts]
 * @returns {Array<object>}
 */
function collectMedia(opts) {
  const cfg = opts || {}
  const limit = Math.max(1, Math.min(100, Number(cfg.limit) || 100))
  const pageUrl = String(location.href || '')
  /** @type {Map<string, object>} 绝对 URL → 候选（去重） */
  const seen = new Map()

  const abs = (raw) => {
    if (!raw) return ''
    const text = String(raw).trim()
    if (!text) return ''
    try { return new URL(text, pageUrl).href } catch { return '' }
  }
  // 容器 → MIME 的后备推断：`<video src>` 没有 type 属性，只能看扩展名。
  const MIME_BY_EXT = {
    mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', ogv: 'video/ogg',
    mkv: 'video/x-matroska', m3u8: 'application/x-mpegurl', mpd: 'application/dash+xml',
    mp3: 'audio/mpeg', m4a: 'audio/mp4', oga: 'audio/ogg', wav: 'audio/wav',
  }
  const mimeOf = (url, declared) => {
    const given = String(declared || '').split(';')[0].trim().toLowerCase()
    if (given) return given
    let path = ''
    try { path = new URL(url).pathname } catch { path = String(url) }
    const m = /\.([a-z0-9]{2,5})$/i.exec(path)
    return (m && MIME_BY_EXT[m[1].toLowerCase()]) || ''
  }
  // 站点比较用最后两段做粗粒度同站判断（不需要完整 PSL：只决定要不要带会话 Cookie）。
  const siteOf = (url) => {
    try {
      const parts = String(new URL(url).hostname).toLowerCase().split('.').filter(Boolean)
      return parts.slice(-2).join('.')
    } catch { return '' }
  }
  /**
   * 非渐进式判定：命中即返回原因，否则返回空串。
   * blob: → 依赖页面存活；m3u8/mpegurl → HLS；mpd/dash → DASH；drm 关键字 → 加密流。
   */
  const nonProgressive = (url, mime) => {
    const probe = `${url} ${mime}`.toLowerCase()
    if (/^blob:/i.test(url)) return 'blob_inline'
    if (/\.m3u8($|[?#])/i.test(url) || /mpegurl/.test(probe)) return 'hls'
    if (/\.mpd($|[?#])/i.test(url) || /\bdash\b/.test(probe)) return 'dash'
    if (/\bdrm\b|widevine|playready|fairplay/.test(probe)) return 'drm'
    return ''
  }
  const seconds = (value) => {
    const num = Number(value)
    return Number.isFinite(num) && num > 0 ? Math.round(num * 10) / 10 : null
  }
  // ISO 8601 时长（JSON-LD 的 duration 常见写法）：PT42S / PT1M2.5S / PT1H2M3S。
  const isoSeconds = (value) => {
    const m = /^P(?:T(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?)$/i.exec(String(value || '').trim())
    if (!m) return null
    const total = (Number(m[1]) || 0) * 3600 + (Number(m[2]) || 0) * 60 + (Number(m[3]) || 0)
    return total > 0 ? Math.round(total * 10) / 10 : null
  }

  /**
   * 去重加入。同一 URL 命中多条时保留元数据更全的一条：
   * `video_tag`（元素级 duration/尺寸/音轨）优先于 `source_tag`，`og_video`/`jsonld`
   * 只在 URL 尚不存在时补位。空值不覆盖已有值。
   */
  function add(rawUrl, source, extra) {
    const url = abs(rawUrl)
    if (!url) return
    // data: 视频没有来源页、provenance 不可信，直接忽略；blob: 保留但要标不可保存。
    if (/^data:/i.test(url)) return
    if (!/^https?:/i.test(url) && !/^blob:/i.test(url)) return
    const mime = mimeOf(url, (extra && extra.mime) || '')
    const reason = nonProgressive(url, mime)
    const entry = {
      media_url: url,
      source,
      mime,
      width: null,
      height: null,
      duration_s: null,
      has_audio: null,
      progressive: reason === '',
      poster_url: '',
      needs_session: siteOf(url) !== '' && siteOf(url) === siteOf(pageUrl),
      ...(extra || {}),
    }
    if (!entry.mime) entry.mime = mime
    if (reason) {
      entry.progressive = false
      entry.unsupported_reason = reason
    } else {
      delete entry.unsupported_reason
    }
    const prev = seen.get(url)
    if (!prev) { seen.set(url, entry); return }
    const merged = { ...prev }
    const rank = (s) => (s === 'video_tag' ? 3 : s === 'source_tag' ? 2 : 1)
    if (rank(entry.source) > rank(merged.source)) merged.source = entry.source
    for (const key of Object.keys(entry)) {
      const value = entry[key]
      const empty = merged[key] === null || merged[key] === undefined || merged[key] === ''
      if (empty && value !== null && value !== undefined && value !== '') merged[key] = value
    }
    if (reason) { merged.progressive = false; merged.unsupported_reason = reason }
    seen.set(url, merged)
  }

  // 1. `<video>` 元素本身（currentSrc 是浏览器实际选中的那条）
  for (const video of document.querySelectorAll('video')) {
    const poster = abs(video.poster || video.getAttribute('poster') || '')
    // 音轨只能尽力探测：不同内核暴露的字段不同（Chromium 不实现 audioTracks，
    // Firefox 给 mozHasAudio），探测不到一律按「未知」处理。**不能**把「探测不到」
    // 说成「没有音轨」——那会让模型错误地决定要不要配音。
    let hasAudio = null
    try {
      if (typeof video.mozHasAudio === 'boolean') hasAudio = video.mozHasAudio
      else if (video.audioTracks && video.audioTracks.length > 0) hasAudio = true
      else if (typeof video.webkitAudioDecodedByteCount === 'number' && video.webkitAudioDecodedByteCount > 0) hasAudio = true
    } catch { hasAudio = null }
    const width = Number(video.videoWidth) || Number(video.getAttribute('width')) || null
    const height = Number(video.videoHeight) || Number(video.getAttribute('height')) || null
    const duration = Number(video.duration)
    add(video.currentSrc || video.getAttribute('src') || '', 'video_tag', {
      mime: video.getAttribute('type') || '',
      width, height, duration_s: Number.isFinite(duration) ? seconds(duration) : null,
      has_audio: hasAudio, poster_url: poster,
    })
    // 2. `<video><source>` 子元素（多码率时 currentSrc 只覆盖一条）
    for (const source of video.querySelectorAll('source[src]')) {
      add(source.getAttribute('src') || '', 'source_tag', {
        mime: source.getAttribute('type') || '', width, height,
        duration_s: Number.isFinite(duration) ? seconds(duration) : null, has_audio: hasAudio, poster_url: poster,
      })
    }
  }

  // 3. `og:video` 元信息（含 secure_url / type / width / height / duration）
  const metaContent = (property) => {
    const el = document.querySelector(`meta[property="${property}"]`)
    return el ? String(el.getAttribute('content') || '').trim() : ''
  }
  const ogVideoUrl = metaContent('og:video:secure_url') || metaContent('og:video:url') || metaContent('og:video')
  if (ogVideoUrl) {
    add(ogVideoUrl, 'og_video', {
      mime: metaContent('og:video:type'),
      width: Number(metaContent('og:video:width')) || null,
      height: Number(metaContent('og:video:height')) || null,
      duration_s: seconds(metaContent('og:video:duration')),
      poster_url: abs(metaContent('og:image') || metaContent('og:image:secure_url')),
    })
  }

  // 4. JSON-LD 的 contentUrl（VideoObject 常见，可能出现在 @graph 数组里）
  const jsonLd = []
  const walkJson = (node, found) => {
    if (!node || typeof node !== 'object') return
    if (Array.isArray(node)) {
      for (const item of node) walkJson(item, found)
      return
    }
    for (const key of Object.keys(node)) {
      const value = node[key]
      if (key === 'contentUrl') {
        for (const url of [].concat(value)) {
          if (typeof url !== 'string' || !url) continue
          found.push({
            url,
            mime: String(node.encodingFormat || node.fileFormat || ''),
            width: Number(node.width) || null,
            height: Number(node.height) || null,
            duration_s: seconds(node.duration) || isoSeconds(node.duration),
            poster_url: [].concat(node.thumbnailUrl || node.thumbnail || '')[0] || '',
          })
        }
      } else {
        walkJson(value, found)
      }
    }
  }
  for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
    let parsed = null
    try { parsed = JSON.parse(String(script.textContent || '')) } catch { parsed = null }
    if (parsed) walkJson(parsed, jsonLd)
  }
  for (const item of jsonLd) {
    add(item.url, 'jsonld', {
      mime: item.mime, width: item.width, height: item.height, duration_s: item.duration_s,
      poster_url: abs(item.poster_url || ''),
    })
  }

  // 可保存的（渐进式）候选排在前面，其余保持文档顺序：后端按数组顺序编号 m1…m99，
  // 模型最先看到的就是最能落地的那几条。
  const all = [...seen.values()]
  const ordered = [...all.filter((item) => item.progressive), ...all.filter((item) => !item.progressive)]
  return ordered.slice(0, limit)
}

module.exports = { collectMedia }
