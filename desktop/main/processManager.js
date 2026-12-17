'use strict'

const { spawn, spawnSync } = require('child_process')
const http = require('http')

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Kill a process AND its descendants. uvicorn and the Next server both spawn
 * grandchildren (ffmpeg, workers) that a plain kill() would orphan
 * (spec §2.2 step 9 / §7 risk 6).
 */
function killTree(pid) {
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true })
  } else {
    try {
      process.kill(pid, 'SIGKILL')
    } catch {
      // already gone
    }
  }
}

const PROBE_BODY_LIMIT_BYTES = 16 * 1024

/**
 * HTTP health probe that keeps the status code and a bounded JSON body instead
 * of a bare boolean: when a service answers 200 with `ready:false`, that body
 * carries the reason (errorCode / errorDetail.stage / path). Never rejects.
 */
function probeHttp(url, timeoutMs = 3000, headers = {}) {
  return new Promise((resolve) => {
    let settled = false
    const finish = (result) => {
      if (settled) return
      settled = true
      resolve(result)
    }
    const request = http.get(url, { timeout: timeoutMs, headers }, (response) => {
      const statusCode = response.statusCode ?? null
      const ok = statusCode !== null && statusCode >= 200 && statusCode < 400
      const chunks = []
      let bytes = 0
      let truncated = false
      response.on('data', (chunk) => {
        if (settled || truncated) return
        bytes += chunk.length
        if (bytes > PROBE_BODY_LIMIT_BYTES) {
          truncated = true
          chunks.length = 0
          // Settle BEFORE destroy(): the aborted stream may emit 'error' and must
          // not overwrite the truncated result (the settled guard keeps it stable).
          finish({ ok, statusCode, body: null, truncated: true, error: null })
          response.destroy()
          return
        }
        chunks.push(chunk)
      })
      response.on('end', () => {
        if (settled) return
        let body = null
        if (!truncated && ok) {
          try {
            body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
          } catch {
            body = null
          }
        }
        finish({ ok, statusCode, body, ...(truncated ? { truncated: true } : {}), error: null })
      })
      response.on('error', (error) => {
        finish({ ok: false, statusCode: null, body: null, error: error?.code || 'response-error' })
      })
    })
    request.on('timeout', () => {
      request.destroy()
      finish({ ok: false, statusCode: null, body: null, error: 'timeout' })
    })
    request.on('error', (error) => {
      finish({ ok: false, statusCode: null, body: null, error: error?.code || 'error' })
    })
  })
}

/** Back-compat boolean probe: identical 2xx/3xx semantics, forwards all args. */
function httpOk(url, timeoutMs = 3000, headers = {}) {
  return probeHttp(url, timeoutMs, headers).then((probe) => probe.ok)
}

/**
 * Supervises one local child service: spawn, HTTP health polling, stop with
 * tree-kill, and an unexpected-exit callback (spec §3.1 processManager).
 */
class ManagedService {
  constructor(descriptor, { logger, onUnexpectedExit }) {
    this.descriptor = descriptor
    this.logger = logger
    this.onUnexpectedExit = onUnexpectedExit
    this.child = null
    this.stopping = false
    this.spawnError = null
    this.spawnCleanup = null
    this.lastProbe = null
    this.attempts = 0
    this.stderrTail = ''
  }

  start() {
    const { name, command, args, cwd, env } = this.descriptor
    this.stopping = false
    this.spawnError = null
    // Supervision events all belong to the `process` category (the name is in
    // the message); `attachChild` keeps the child's raw output in its own sink.
    this.logger.info('process', `starting ${name}: ${command} ${args.join(' ')}`)
    this.child = spawn(command, args, {
      cwd,
      env,
      stdio: this.descriptor.stdio || ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    })
    this.logger.attachChild(this.child, name)
    // 只读环形缓冲：仅保留尾部 N 字节 stderr，供健康超时诊断块使用（不改变落盘流向）。
    this.stderrTail = ''
    this.child.stderr?.on('data', (chunk) => {
      const limit = this.descriptor.stderrTailBytes || 8192
      this.stderrTail = (this.stderrTail + chunk.toString()).slice(-limit)
    })
    this.spawnCleanup = this.descriptor.onSpawn?.(this.child) || null
    // ENOENT / EACCES / EPERM arrive as an async 'error' event and never as
    // 'exit', so without this listener a spawn that could not even start left
    // no trace at all and the health wait ran to its full timeout (incident:
    // agent-browser-host cwd inside app.asar). See recordSpawnError.
    this.child.on('error', (error) => this.recordSpawnError(error))
    this.child.on('exit', (code, signal) => {
      this.spawnCleanup?.()
      this.spawnCleanup = null
      this.child = null
      // A spawn failure already rejected waitHealthy() — never escalate twice.
      if (this.spawnError) return
      // Unexpected exits are escalated to error() by the index.js callback.
      this.logger.info('process', `${name} exited (code=${code}, signal=${signal})`)
      if (!this.stopping && this.onUnexpectedExit) {
        this.onUnexpectedExit(name, code)
      }
    })
    return this.child
  }

  /**
   * Record a spawn 'error' (ENOENT/EACCES/EPERM): log the command, args and cwd
   * at ERROR level — that triple is what makes a failed spawn diagnosable in
   * one line — and remember the failure so waitHealthy() rejects immediately
   * instead of polling until its timeout.
   * @param {Error & {code?: string}} error The payload Node emitted.
   */
  recordSpawnError(error) {
    this.spawnCleanup?.()
    this.spawnCleanup = null
    const { name, command, args, cwd } = this.descriptor
    const message =
      `${name} failed to spawn (code=${error.code || 'unknown'}): ${command} ` +
      `${args.join(' ')} (cwd=${cwd}) — ${error.message}`
    this.child = null
    this.spawnError = new Error(message, { cause: error })
    this.logger.error('process', message)
  }

  /** Throw if the child never started or has already exited. */
  assertChildRunning() {
    const { name } = this.descriptor
    if (this.spawnError) {
      throw this.spawnError
    }
    if (!this.child) {
      throw new Error(`${name} exited before becoming healthy — see logs`)
    }
  }

  /** Poll the descriptor's healthUrl once per second until OK or timeout. */
  async waitHealthy() {
    const { name, healthUrl, healthTimeoutMs } = this.descriptor
    const waitStartedAt = Date.now()
    const deadline = waitStartedAt + healthTimeoutMs
    this.attempts = 0
    while (Date.now() < deadline) {
      this.assertChildRunning()
      const probe = await probeHttp(healthUrl, 3000, this.descriptor.healthHeaders)
      this.attempts += 1
      const healthy = probe.ok
        && (this.descriptor.isHealthy ? this.descriptor.isHealthy(probe.body) : true)
      this.lastProbe = {
        at: new Date().toISOString(),
        statusCode: probe.statusCode,
        ok: healthy,
        error: probe.error || null,
        ...(probe.truncated ? { truncated: true } : {}),
        ...(probe.body && typeof probe.body === 'object' ? {
          ...(probe.body.errorCode !== undefined ? { errorCode: probe.body.errorCode } : {}),
          ...(probe.body.errorDetail !== undefined ? { errorDetail: probe.body.errorDetail } : {}),
          ...(probe.body.ready !== undefined ? { ready: probe.body.ready } : {}),
          ...(probe.body.restartRequired !== undefined ? { restartRequired: probe.body.restartRequired } : {}),
          ...(probe.body.protocolVersion !== undefined ? { protocolVersion: probe.body.protocolVersion } : {}),
          ...(probe.body.engineVersion !== undefined ? { engineVersion: probe.body.engineVersion } : {}),
        } : {}),
      }
      if (healthy) {
        this.logger.info('process', `${name} healthy at ${healthUrl}`)
        return
      }
      await sleep(1000)
    }
    throw this.healthTimeoutError(waitStartedAt)
  }

  /** Build the timeout Error with a diagnostic suffix and `.diagnostics`. */
  healthTimeoutError(waitStartedAt) {
    const { name, healthUrl, healthTimeoutMs } = this.descriptor
    const lastProbe = this.lastProbe
    const detail = lastProbe && lastProbe.errorDetail && typeof lastProbe.errorDetail === 'object'
      ? lastProbe.errorDetail : {}
    let suffix = '; last probe: '
    if (lastProbe && lastProbe.statusCode !== null && lastProbe.statusCode !== undefined) {
      suffix += `status=${lastProbe.statusCode}`
      if (lastProbe.errorCode) suffix += ` errorCode=${lastProbe.errorCode}`
      if (detail.stage) suffix += ` stage=${detail.stage}`
      if (detail.path) suffix += ` path=${detail.path}`
      if (detail.fileCode) suffix += ` fileCode=${detail.fileCode}`
    } else {
      suffix += `status=none error=${lastProbe?.error || 'unknown'}`
    }
    const error = new Error(
      `${name} did not become healthy within ${Math.round(healthTimeoutMs / 1000)}s (${healthUrl})${suffix}`
    )
    error.diagnostics = {
      name, healthUrl, timeoutMs: healthTimeoutMs,
      elapsedMs: Date.now() - waitStartedAt, attempts: this.attempts,
      lastProbe, stderrTail: this.getStderrTail(),
    }
    return error
  }


  async stop({ graceMs = 5000 } = {}) {
    const child = this.child
    if (!child) return
    this.stopping = true
    this.spawnCleanup?.()
    this.spawnCleanup = null
    const name = this.descriptor.name
    this.logger.info('process', `${name} stopping...`)
    const exited = new Promise((resolve) => child.once('exit', resolve))

    if (process.platform === 'win32') {
      // Windows has no graceful signal for console children — kill() is
      // already TerminateProcess but leaves grandchildren alive, so go
      // straight to the tree kill (spec §7 risk 6).
      killTree(child.pid)
    } else {
      child.kill('SIGTERM')
      const result = await Promise.race([exited, sleep(graceMs).then(() => 'timeout')])
      if (result === 'timeout') {
        this.logger.warn('process', `${name} grace period elapsed — force killing tree ${child.pid}`)
        killTree(child.pid)
      }
    }
    await exited
    this.child = null
    this.logger.info('process', `${name} stopped`)
  }

  /** 子进程 stderr 尾部（最多 stderrTailBytes 字节）；无子进程时为空串。 */
  getStderrTail() {
    return this.stderrTail || ''
  }

  isRunning() {
    return this.child !== null
  }
}

module.exports = { ManagedService, killTree, httpOk, probeHttp, sleep }
