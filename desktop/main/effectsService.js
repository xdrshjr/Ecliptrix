'use strict'

const path = require('node:path')
const { randomBytes } = require('node:crypto')
const { ManagedService } = require('./processManager')

/** Private backend-only runtime configuration; never inject into Next. */
function createEffectsRuntimeEnv({ runtimeUrl, token, resourceRoot, storageRoot }) {
  return {
    EFFECTS_RUNTIME_URL: runtimeUrl,
    EFFECTS_RUNTIME_TOKEN: token,
    EFFECTS_RESOURCE_ROOT: resourceRoot,
    EFFECTS_PROJECTS_ROOT: path.join(storageRoot, 'effects', 'projects'),
  }
}

/** Start a nonce-bound IPC lease; clean it on either exit or managed stop. */
function startParentHeartbeat(child, nonce) {
  const beat = () => {
    if (child.connected) child.send({ type: 'heartbeat', nonce }, () => {})
  }
  beat()
  const timer = setInterval(beat, 2000)
  timer.unref()
  const cleanup = () => clearInterval(timer)
  child.once('exit', cleanup)
  return cleanup
}

/** Descriptor compatible with ManagedService's optional IPC hooks. */
function createEffectsDescriptor(options) {
  const resourceRoot = options.resourceRoot
    || path.join(options.resourcesPath, 'effects')
  const nonce = options.parentNonce || randomBytes(32).toString('hex')
  const runtimeUrl = `http://127.0.0.1:${options.effectsPort}`
  return {
    name: 'effects', command: options.electronExecPath,
    args: [path.join(resourceRoot, 'runtime', 'server.js')],
    cwd: path.join(resourceRoot, 'runtime'),
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      ...createEffectsRuntimeEnv({ runtimeUrl, token: options.runtimeToken,
        resourceRoot, storageRoot: options.storageRoot }),
      EFFECTS_RUNTIME_PORT: String(options.effectsPort),
      EFFECTS_PARENT_NONCE: nonce,
    },
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    healthUrl: `${runtimeUrl}/v1/health`,
    healthHeaders: { Authorization: `Bearer ${options.runtimeToken}` },
    healthTimeoutMs: options.healthTimeoutMs ?? 30000,
    // `/v1/health` answers HTTP 200 even when the payload gate rejects
    // (`ready:false`); only ready===true means the runtime can render.
    isHealthy: (body) => Boolean(body && body.ready === true),
    onSpawn: (child) => startParentHeartbeat(child, nonce),
  }
}

module.exports = {
  createEffectsDescriptor, createEffectsRuntimeEnv, startParentHeartbeat,
}

/** Independent supervision never makes ordinary editing depend on effects. */
function createEffectsSupervisor(options) {
  let closing = false
  let restarting = false
  let phase = 'idle'
  let timer
  let firstStartedAt = 0
  // Guards in-flight waitHealthy results against a newer start/restart cycle.
  let generation = 0
  let lastDiagnosticSignature = null
  let lastDiagnosticAt = 0

  const descriptor = createEffectsDescriptor(options)
  const serviceFactory = options.serviceFactory
    || ((serviceDescriptor, hooks) => new ManagedService(serviceDescriptor, hooks))
  const service = serviceFactory(descriptor, { logger: options.logger,
    onUnexpectedExit: () => { void restart() } })

  const warn = (error) => {
    if (closing) return
    options.logger.warn('process', `Effects unavailable: ${error.message}`)
  }

  /** Default tick probe: only HTTP 2xx and body.ready===true resolves. */
  const defaultHealthProbe = async () => {
    const response = await fetch(descriptor.healthUrl, {
      headers: descriptor.healthHeaders, signal: AbortSignal.timeout(3000),
    })
    const body = await response.json().catch(() => null)
    if (!response.ok || !body || body.ready !== true) {
      const error = new Error(`Effects health ${response.status} ready=${body?.ready}`)
      error.statusCode = response.status
      error.errorCode = body?.errorCode
      error.errorDetail = body?.errorDetail
      error.restartRequired = Boolean(body?.restartRequired)
      throw error
    }
    return body
  }

  /**
   * Append one diagnostic block to effects.log (raw sink). Never throws and
   * never includes request headers/tokens — only whitelisted probe fields and
   * the child's own stderr tail. Repeated identical failures write once.
   */
  function writeDiagnostics(trigger, error, startedAt) {
    try {
      const d = error?.diagnostics ?? {
        name: descriptor.name,
        healthUrl: descriptor.healthUrl,
        timeoutMs: descriptor.healthTimeoutMs ?? 30000,
        elapsedMs: Date.now() - startedAt,
        attempts: service.attempts ?? 0,
        lastProbe: service.lastProbe ?? null,
        stderrTail: service.getStderrTail?.() ?? '',
      }
      const signature = `${trigger}|${d.lastProbe?.error || ''}|${d.lastProbe?.errorCode || ''}`
      if (signature === lastDiagnosticSignature) {
        options.logger.debug?.('process', `effects diagnostic suppressed (duplicate) trigger=${trigger} ` +
          `lastAt=${new Date(lastDiagnosticAt).toISOString()}`)
        return
      }
      lastDiagnosticSignature = signature
      lastDiagnosticAt = Date.now()
      const stamp = new Date().toISOString()
      const lines = []
      lines.push(`[${stamp}] [WARN] [effects] health check failed (trigger=${trigger}, ` +
        `elapsedMs=${d.elapsedMs}, attempts=${d.attempts}, healthUrl=${d.healthUrl}, phase=${phase})`)
      lines.push(`[${stamp}] [effects] lastProbe=${JSON.stringify(d.lastProbe)}`)
      if (!d.lastProbe || (d.lastProbe.statusCode === null && d.lastProbe.error)) {
        lines.push(`[${stamp}] [effects] hint: worker 尚未监听（可能仍在 payload 校验），见上方 stderrTail 里程碑`)
      }
      const stderrTail = typeof d.stderrTail === 'string' ? d.stderrTail : ''
      lines.push(`[${stamp}] [effects] stderrTail (last 8192 bytes):`)
      lines.push(stderrTail || '(empty)')
      const text = `${lines.join('\n')}\n`
      if (typeof options.logger.raw === 'function') options.logger.raw('effects', text)
      else options.logger.warn('process', lines[0])
    } catch (writeError) {
      try { warn(writeError) } catch { /* diagnostics must never throw */ }
    }
  }

  async function runInitialHealth(trigger = 'startup-health-timeout', gen = generation) {
    const waitStartedAt = Date.now()
    try {
      await service.waitHealthy()
      if (closing || gen !== generation) {
        return { healthy: false, elapsedMs: Date.now() - waitStartedAt }
      }
      phase = 'ready'
      lastDiagnosticSignature = null
      return { healthy: true, elapsedMs: Date.now() - waitStartedAt }
    } catch (error) {
      const elapsedMs = Date.now() - waitStartedAt
      if (closing || gen !== generation) return { healthy: false, elapsedMs }
      phase = 'degraded'
      writeDiagnostics(trigger, error, waitStartedAt)
      warn(error)
      return { healthy: false, elapsedMs, error }
    }
  }

  function tick() {
    if (closing || phase === 'starting' || phase === 'idle') return
    if (restarting) return
    const probe = options.healthProbe || defaultHealthProbe
    void probe().then(() => {
      if (closing || phase !== 'degraded') return
      phase = 'ready'
      lastDiagnosticSignature = null
      options.logger.info('process',
        `effects available after ${Math.round((Date.now() - firstStartedAt) / 1000)}s (recovered after initial timeout)`)
    }).catch((error) => {
      if (closing) return
      if (error?.restartRequired || phase === 'ready') return void restart()
      // degraded 且非 restartRequired：子进程仍存活，视为仍在校验/预热，保持轮询，不重启
    })
  }

  function start() {
    closing = false
    if (!firstStartedAt) firstStartedAt = Date.now()
    generation += 1
    const gen = generation
    phase = 'starting'
    try {
      service.start()
    } catch (error) {
      phase = 'degraded'
      writeDiagnostics('spawn', error, Date.now())
      warn(error)
    }
    if (timer) clearInterval(timer)
    timer = setInterval(tick, options.monitorIntervalMs ?? 4000)
    timer.unref()
    // 同步完成 spawn，然后返回首次健康等待的 Promise（最长 ~34s 才 settle，永不 reject）。
    // 调用方一律 `void effects.start()`，禁止 await（spec §2.2 / §2.7）。
    return runInitialHealth('startup-health-timeout', gen)
  }

  async function restart() {
    if (closing || restarting) return
    restarting = true
    phase = 'restarting'
    try {
      await service.stop({ graceMs: 2000 })
      if (closing) return
      generation += 1
      const gen = generation
      phase = 'starting'
      service.start()
      await runInitialHealth('restart-health-timeout', gen)
    } catch (error) {
      if (closing) return
      phase = 'degraded'
      writeDiagnostics('restart-failure', error, Date.now())
      warn(error)
    } finally {
      restarting = false
      if (!closing && phase === 'restarting') phase = 'degraded'
    }
  }

  return {
    env: createEffectsRuntimeEnv({ ...options,
      runtimeUrl: `http://127.0.0.1:${options.effectsPort}`,
      token: options.runtimeToken }),
    start,
    async close() {
      closing = true
      phase = 'closing'
      clearInterval(timer)
      try {
        if (service.isRunning()) await fetch(
          `http://127.0.0.1:${options.effectsPort}/v1/reset`, {
            method: 'POST', headers: descriptor.healthHeaders,
            signal: AbortSignal.timeout(3000),
          })
      } catch (error) {
        if (!closing) warn(error)
      }
      await service.stop({ graceMs: 2000 })
    },
    async drain(backendUrl) {
      if (!backendUrl) return
      try {
        await fetch(`${backendUrl}/api/effects-internal/drain`, {
          method: 'POST', body: '{}', signal: AbortSignal.timeout(10000),
          headers: { Authorization: `Bearer ${options.runtimeToken}`,
            'Content-Type': 'application/json' },
        })
      } catch (error) { warn(error) }
    },
    state() {
      return { phase }
    },
  }
}

module.exports.createEffectsSupervisor = createEffectsSupervisor
