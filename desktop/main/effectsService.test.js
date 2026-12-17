'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const path = require('node:path')
const { createEffectsDescriptor, createEffectsRuntimeEnv,
  createEffectsSupervisor, startParentHeartbeat } = require('./effectsService')

/** 记录所有结构化与 raw 输出的假 logger。 */
function createRecordingLogger() {
  const infos = []
  const warns = []
  const raws = []
  return {
    infos, warns, raws,
    info: (category, message) => infos.push({ category, message }),
    warn: (category, message) => warns.push({ category, message }),
    error: (category, message) => warns.push({ category, message }),
    debug: () => {},
    attachChild() {},
    raw: (category, text) => raws.push({ category, text }),
  }
}

/** 假 ManagedService：由每个用例控制 waitHealthy 的结算方式。 */
function createFakeService(overrides = {}) {
  const service = {
    startCalls: 0,
    stopCalls: 0,
    start() { this.startCalls += 1 },
    async stop() { this.stopCalls += 1 },
    async waitHealthy() { return undefined },
    isRunning() { return this.startCalls > this.stopCalls },
    lastProbe: null,
    attempts: 1,
    getStderrTail() { return '' },
    ...overrides,
  }
  return service
}

function createSupervisor(service, logger, extra = {}) {
  const options = {
    resourceRoot: 'M:/effects-root',
    storageRoot: 'M:/storage',
    electronExecPath: 'electron.exe',
    effectsPort: 18399,
    runtimeToken: 'secret-token-should-never-appear-in-logs',
    logger,
    serviceFactory: () => service,
    ...extra,
  }
  return createEffectsSupervisor(options)
}

const flush = () => new Promise((resolve) => setImmediate(resolve))

test('特效进程使用独立 IPC、固定鉴权和 resources 外置目录', () => {
  const descriptor = createEffectsDescriptor({ resourcesPath: 'M:/应用 路径',
    storageRoot: 'M:/用户 数据', electronExecPath: 'electron.exe',
    effectsPort: 18323, runtimeToken: 'private-token', parentNonce: 'nonce' })
  assert.equal(descriptor.args[0], path.join('M:/应用 路径/effects/runtime/server.js'))
  assert.equal(descriptor.stdio[3], 'ipc')
  assert.equal(descriptor.env.ELECTRON_RUN_AS_NODE, '1')
  assert.equal(descriptor.env.EFFECTS_RUNTIME_PORT, '18323')
  assert.equal(descriptor.env.EFFECTS_PARENT_NONCE, 'nonce')
  assert.deepEqual(descriptor.healthHeaders, { Authorization: 'Bearer private-token' })
  assert.equal(descriptor.env.EFFECTS_PROJECTS_ROOT,
    path.join('M:/用户 数据', 'effects', 'projects'))
  assert.equal(Object.keys(createEffectsRuntimeEnv({ storageRoot: 'M:/数据' }))
    .some(key => key.startsWith('NEXT_PUBLIC')), false)
})

test('心跳绑定当前 nonce，退出清理且不再向断开的 IPC 发送', t => {
  t.mock.timers.enable({ apis: ['setInterval'] })
  const child = new EventEmitter()
  child.connected = true
  const received = []
  child.send = message => received.push(message)
  const cleanup = startParentHeartbeat(child, 'current-owner')
  assert.deepEqual(received, [{ type: 'heartbeat', nonce: 'current-owner' }])
  t.mock.timers.tick(2000)
  assert.equal(received.length, 2)
  child.connected = false
  t.mock.timers.tick(2000)
  assert.equal(received.length, 2)
  child.emit('exit', 0)
  t.mock.timers.tick(10000)
  assert.equal(received.length, 2)
  cleanup()
})

test('descriptor_requires_ready_true', () => {
  const descriptor = createEffectsDescriptor({ resourceRoot: 'M:/effects-root',
    storageRoot: 'M:/storage', electronExecPath: 'electron.exe',
    effectsPort: 18323, runtimeToken: 'token' })
  assert.equal(descriptor.isHealthy({ ready: false }), false)
  assert.equal(descriptor.isHealthy({ ready: true }), true)
  assert.equal(descriptor.isHealthy(null), false)
})

test('start_returns_before_health_settles', async () => {
  const logger = createRecordingLogger()
  let releaseHealth
  const pending = new Promise((resolve) => { releaseHealth = resolve })
  const service = createFakeService({ waitHealthy: () => pending })
  const supervisor = createSupervisor(service, logger)
  const startedPromise = supervisor.start()
  // start() 同步完成 spawn 并返回；首次健康等待挂起期间 phase 仍为 starting。
  assert.equal(service.startCalls, 1)
  assert.equal(supervisor.state().phase, 'starting')
  releaseHealth()
  const result = await startedPromise
  assert.equal(result.healthy, true)
  assert.equal(supervisor.state().phase, 'ready')
  await supervisor.close()
})

test('timeout_writes_diagnostics_into_effects_log', async () => {
  const logger = createRecordingLogger()
  const diagnostics = {
    name: 'effects',
    healthUrl: 'http://127.0.0.1:18323/v1/health',
    timeoutMs: 30000,
    elapsedMs: 30003,
    attempts: 30,
    lastProbe: {
      at: new Date().toISOString(), statusCode: 200, ok: false, error: null,
      errorCode: 'EFFECT_RUNTIME_MISMATCH', ready: false,
      errorDetail: { stage: 'missing', path: 'runtime/payload.bin', fileCode: 'ENOENT' },
    },
    stderrTail: '[effects-runtime] payload verification failed {"stage":"missing","path":"runtime/payload.bin"}',
  }
  const service = createFakeService({
    waitHealthy: () => new Promise((_, reject) => {
      setTimeout(() => reject(Object.assign(
        new Error('effects did not become healthy within 30s'), { diagnostics })), 20)
    }),
  })
  const supervisor = createSupervisor(service, logger)
  const result = await supervisor.start()
  assert.equal(result.healthy, false)
  assert.equal(supervisor.state().phase, 'degraded')
  const rawText = logger.raws.map(entry => entry.text).join('')
  assert.equal(logger.raws[0].category, 'effects')
  assert.match(rawText, /trigger=startup-health-timeout/)
  assert.match(rawText, /EFFECT_RUNTIME_MISMATCH/)
  assert.match(rawText, /"stage":"missing"/)
  assert.match(rawText, /"path":"runtime\/payload\.bin"/)
  assert.match(rawText, /payload verification failed/)
  assert.match(rawText, /stderrTail/)
  assert.ok(logger.warns.some(entry => entry.message.includes('Effects unavailable:')))
  assert.ok(!rawText.includes('secret-token-should-never-appear-in-logs'))
  assert.ok(!logger.warns.some(entry => entry.message.includes('secret-token-should-never-appear-in-logs')))
  await supervisor.close()
})

test('diagnostics_fallback_without_error_diagnostics', async () => {
  const logger = createRecordingLogger()
  const service = createFakeService({
    lastProbe: { at: new Date().toISOString(), statusCode: null, ok: false, error: 'ECONNREFUSED' },
    getStderrTail: () => 'spawn failure stderr text',
    waitHealthy: () => new Promise((_, reject) => {
      setTimeout(() => reject(new Error('effects failed to spawn (code=ENOENT)')), 10)
    }),
  })
  const supervisor = createSupervisor(service, logger)
  await supervisor.start()
  const rawText = logger.raws.map(entry => entry.text).join('')
  assert.match(rawText, /trigger=startup-health-timeout/)
  assert.match(rawText, /lastProbe=/)
  assert.match(rawText, /spawn failure stderr text/)
  assert.match(rawText, /ECONNREFUSED/)
  await supervisor.close()
})

test('degraded_phase_does_not_restart_verifying_worker', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] })
  const logger = createRecordingLogger()
  const service = createFakeService({
    waitHealthy: () => Promise.reject(new Error('effects did not become healthy within 30s')),
  })
  let probeCalls = 0
  const healthProbe = () => {
    probeCalls += 1
    if (probeCalls <= 2) {
      const error = new Error('Effects health ECONNREFUSED')
      error.restartRequired = false
      return Promise.reject(error)
    }
    return Promise.resolve({ ready: true })
  }
  const supervisor = createSupervisor(service, logger, { healthProbe })
  await supervisor.start()
  assert.equal(supervisor.state().phase, 'degraded')
  t.mock.timers.tick(4000)
  await flush()
  t.mock.timers.tick(4000)
  await flush()
  assert.equal(service.stopCalls, 0)
  assert.equal(service.startCalls, 1)
  assert.equal(supervisor.state().phase, 'degraded')
  t.mock.timers.tick(4000)
  await flush()
  assert.equal(supervisor.state().phase, 'ready')
  assert.ok(logger.infos.some(entry => entry.message.includes('effects available after')))
  await supervisor.close()
})

test('ready_phase_restarts_on_health_loss', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] })
  const logger = createRecordingLogger()
  const service = createFakeService({
    waitHealthy: () => Promise.resolve(),
  })
  let probeCalls = 0
  const healthProbe = () => {
    probeCalls += 1
    return Promise.reject(new Error('Effects health down'))
  }
  const supervisor = createSupervisor(service, logger, { healthProbe })
  await supervisor.start()
  assert.equal(supervisor.state().phase, 'ready')
  t.mock.timers.tick(4000)
  await flush()
  await flush()
  assert.equal(probeCalls >= 1, true)
  assert.equal(service.stopCalls >= 1, true)
  assert.equal(service.startCalls >= 2, true)
  await supervisor.close()
})

test('close_during_starting_suppresses_warnings', async () => {
  const logger = createRecordingLogger()
  let rejectHealth
  const pending = new Promise((_, reject) => { rejectHealth = reject })
  const service = createFakeService({
    waitHealthy: () => pending,
    stop: async function () {
      this.stopCalls += 1
      rejectHealth(new Error('effects exited before becoming healthy — see logs'))
    },
  })
  const supervisor = createSupervisor(service, logger)
  void supervisor.start()
  assert.equal(supervisor.state().phase, 'starting')
  await supervisor.close()
  assert.equal(supervisor.state().phase, 'closing')
  await flush()
  assert.equal(logger.warns.length, 0)
  assert.equal(logger.raws.length, 0)
})

test('recovered_after_timeout_logs_available_and_clears_diagnostics', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] })
  const logger = createRecordingLogger()
  const service = createFakeService({
    waitHealthy: () => Promise.reject(new Error('effects did not become healthy within 30s')),
  })
  let probeCalls = 0
  const healthProbe = () => {
    probeCalls += 1
    return Promise.resolve({ ready: true })
  }
  const supervisor = createSupervisor(service, logger, { healthProbe })
  await supervisor.start()
  assert.equal(supervisor.state().phase, 'degraded')
  t.mock.timers.tick(4000)
  await flush()
  assert.equal(supervisor.state().phase, 'ready')
  assert.match(logger.infos.map(entry => entry.message).join('\n'), /effects available after \d+s/)
  await supervisor.close()
})
