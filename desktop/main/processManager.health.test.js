'use strict'

// Real local HTTP server driven tests for the diagnostic health probe:
// probeHttp status/body/error, isHealthy gate (`ready:false` must not count as
// healthy), timeout diagnostics (stage/path/errorCode), stderr tail capture and
// the 16 KiB response body truncation (spec §6.1).

const { test } = require('node:test')
const assert = require('node:assert/strict')
const http = require('node:http')
const { ManagedService, probeHttp, httpOk } = require('./processManager')

function createRecordingLogger() {
  const lines = []
  const record = (level) => (category, message) => {
    lines.push({ level, category, message })
  }
  return {
    lines,
    info: record('INFO'),
    warn: record('WARN'),
    error: record('ERROR'),
    debug: record('DEBUG'),
    attachChild() {},
  }
}

/** Start a local server; resolves { url, port, close }. */
function startServer(handler) {
  return new Promise((resolve) => {
    const server = http.createServer(handler)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      resolve({
        url: `http://127.0.0.1:${port}`,
        port,
        close: () => new Promise((done) => server.close(done)),
      })
    })
  })
}

/** Reserve then release a local port so nothing is listening there. */
function closedPort() {
  return new Promise((resolve) => {
    const server = http.createServer()
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
  })
}

function createService(descriptor, logger) {
  return new ManagedService({
    name: 'effects',
    command: process.execPath,
    args: ['-e', 'setInterval(() => {}, 1000)'],
    cwd: process.cwd(),
    env: process.env,
    healthTimeoutMs: 1200,
    ...descriptor,
  }, { logger, onUnexpectedExit() {} })
}

test('probeHttp returns status code and JSON body for 200', async () => {
  const server = await startServer((request, response) => {
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify({ ready: false, errorCode: 'EFFECT_RUNTIME_MISMATCH',
      errorDetail: { stage: 'missing', path: 'runtime/payload.bin', fileCode: 'ENOENT' } }))
  })
  try {
    const probe = await probeHttp(`${server.url}/v1/health`)
    assert.equal(probe.ok, true)
    assert.equal(probe.statusCode, 200)
    assert.equal(probe.body.ready, false)
    assert.equal(probe.body.errorCode, 'EFFECT_RUNTIME_MISMATCH')
    assert.equal(probe.error, null)
  } finally {
    await server.close()
  }
})

test('probeHttp treats 3xx as ok (same semantics as old httpOk)', async () => {
  const server = await startServer((request, response) => {
    response.writeHead(302, { Location: 'http://127.0.0.1:1/other' })
    response.end('<html>moved</html>')
  })
  try {
    const probe = await probeHttp(`${server.url}/v1/health`)
    assert.equal(probe.ok, true)
    assert.equal(probe.statusCode, 302)
    assert.equal(probe.body, null)
    assert.equal(await httpOk(`${server.url}/v1/health`), true)
  } finally {
    await server.close()
  }
})

test('probeHttp returns connection error when nothing listens', async () => {
  const port = await closedPort()
  const probe = await probeHttp(`http://127.0.0.1:${port}/v1/health`, 1000)
  assert.equal(probe.ok, false)
  assert.equal(probe.statusCode, null)
  assert.equal(probe.body, null)
  assert.ok(typeof probe.error === 'string' && probe.error.length > 0)
})

test('probeHttp forwards headers and never leaks them in the result', async () => {
  let seenAuthorization = null
  const server = await startServer((request, response) => {
    seenAuthorization = request.headers.authorization || null
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify({ ready: true }))
  })
  try {
    const probe = await probeHttp(`${server.url}/v1/health`, 1000,
      { Authorization: 'Bearer test-token-value' })
    assert.equal(seenAuthorization, 'Bearer test-token-value')
    assert.equal(probe.ok, true)
    const serialized = JSON.stringify(probe)
    assert.ok(!serialized.includes('test-token-value'))
    assert.ok(!/authorization/i.test(serialized))
    assert.equal(await httpOk(`${server.url}/v1/health`, 1000,
      { Authorization: 'Bearer test-token-value' }), true)
  } finally {
    await server.close()
  }
})

test('probeHttp truncates a 32 KiB body and resolves without hanging', async () => {
  const server = await startServer((request, response) => {
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end(Buffer.alloc(32 * 1024, 0x7b)) // 32 KiB of '{'
  })
  try {
    const probe = await probeHttp(`${server.url}/v1/health`, 2000)
    assert.equal(probe.truncated, true)
    assert.equal(probe.body, null)
    assert.equal(probe.ok, true)
  } finally {
    await server.close()
  }
})

test('waitHealthy judges ready:false as unhealthy and names stage/path on timeout', async () => {
  const server = await startServer((request, response) => {
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify({ ready: false, errorCode: 'EFFECT_RUNTIME_MISMATCH',
      errorDetail: { stage: 'missing', path: 'runtime/payload.bin', fileCode: 'ENOENT' } }))
  })
  const logger = createRecordingLogger()
  const service = createService({
    healthUrl: `${server.url}/v1/health`,
    isHealthy: (body) => Boolean(body && body.ready === true),
    healthTimeoutMs: 1200,
  }, logger)
  service.start()
  try {
    let error = null
    try {
      await service.waitHealthy()
    } catch (caught) {
      error = caught
    }
    assert.ok(error, 'waitHealthy must reject for ready:false')
    assert.match(error.message, /did not become healthy within/)
    assert.match(error.message, /EFFECT_RUNTIME_MISMATCH/)
    assert.match(error.message, /stage=missing/)
    assert.match(error.message, /path=runtime\/payload\.bin/)
    assert.equal(error.message.includes('test-token'), false)
    const { diagnostics } = error
    assert.equal(diagnostics.lastProbe.statusCode, 200)
    assert.equal(diagnostics.lastProbe.errorCode, 'EFFECT_RUNTIME_MISMATCH')
    assert.deepEqual(diagnostics.lastProbe.errorDetail,
      { stage: 'missing', path: 'runtime/payload.bin', fileCode: 'ENOENT' })
    assert.equal(diagnostics.lastProbe.ok, false)
    assert.equal(diagnostics.attempts >= 1, true)
    assert.equal(typeof diagnostics.stderrTail, 'string')
    assert.ok(diagnostics.elapsedMs >= 1000)
  } finally {
    await service.stop({ graceMs: 1000 }).catch(() => {})
    await server.close()
  }
})

test('waitHealthy rejects without isHealthy (200 still healthy, backward compatible)', async () => {
  const server = await startServer((request, response) => {
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify({ ready: false }))
  })
  const logger = createRecordingLogger()
  const service = createService({
    healthUrl: `${server.url}/v1/health`,
    healthTimeoutMs: 1500,
  }, logger)
  service.start()
  try {
    await service.waitHealthy()
    assert.ok(logger.lines.some((line) => line.message.includes('healthy at')))
  } finally {
    await service.stop({ graceMs: 1000 }).catch(() => {})
    await server.close()
  }
})

test('waitHealthy on a closed port records statusCode null and a connection error', async () => {
  const port = await closedPort()
  const logger = createRecordingLogger()
  const service = createService({
    healthUrl: `http://127.0.0.1:${port}/v1/health`,
    healthTimeoutMs: 1100,
  }, logger)
  service.start()
  try {
    let error = null
    try {
      await service.waitHealthy()
    } catch (caught) {
      error = caught
    }
    assert.ok(error)
    assert.equal(error.diagnostics.lastProbe.statusCode, null)
    assert.ok(typeof error.diagnostics.lastProbe.error === 'string'
      && error.diagnostics.lastProbe.error.length > 0)
    assert.match(error.message, /status=none error=/)
  } finally {
    await service.stop({ graceMs: 1000 }).catch(() => {})
  }
})

test('isHealthy rejects a 3xx non-JSON response', async () => {
  const server = await startServer((request, response) => {
    response.writeHead(302, { Location: 'http://127.0.0.1:1/' })
    response.end('not json')
  })
  const logger = createRecordingLogger()
  const service = createService({
    healthUrl: `${server.url}/v1/health`,
    isHealthy: (body) => Boolean(body && body.ready === true),
    healthTimeoutMs: 1100,
  }, logger)
  service.start()
  try {
    await assert.rejects(() => service.waitHealthy(), /did not become healthy within/)
    assert.equal(service.lastProbe.statusCode, 302)
    assert.equal(service.lastProbe.ok, false)
  } finally {
    await service.stop({ graceMs: 1000 }).catch(() => {})
    await server.close()
  }
})

test('getStderrTail keeps the latest 8 KiB of child stderr', async () => {
  const logger = createRecordingLogger()
  const script = [
    'const chunk = "x".repeat(1024) + "\\n"',
    'for (let i = 0; i < 12; i++) process.stderr.write(chunk)',
    'process.stderr.write("TAIL-MARKER\\n")',
    'setInterval(() => {}, 1000)',
  ].join('; ')
  const service = new ManagedService({
    name: 'stderr-tail-test',
    command: process.execPath,
    args: ['-e', script],
    cwd: process.cwd(),
    env: process.env,
    healthUrl: 'http://127.0.0.1:1/never',
    healthTimeoutMs: 1000,
  }, { logger, onUnexpectedExit() {} })
  service.start()
  try {
    const deadline = Date.now() + 5000
    while (!service.getStderrTail().includes('TAIL-MARKER') && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 25))
    }
    const tail = service.getStderrTail()
    assert.ok(tail.length > 0)
    assert.ok(tail.length <= 8192, `stderrTail must stay capped, got ${tail.length}`)
    assert.ok(tail.endsWith('TAIL-MARKER\n'), 'stderrTail must end with the newest output')
  } finally {
    await service.stop({ graceMs: 1000 }).catch(() => {})
  }
})
