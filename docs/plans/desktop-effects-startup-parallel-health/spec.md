# 桌面端 Effects 运行时并行启动与可诊断健康检查 — 设计文档

> Feature: `desktop-effects-startup-parallel-health`
> Date: 2026-12-16
> Version: **v2**（2026-12-17 设计评审修订，修订项与 P0/P1/P2 清单见「评审记录」）
> 上游 Bug：桌面启动串行等待 Effects 运行时健康检查整整 30 秒：32 次启动里 9 次超时，且 effects.log 无任何子进程 stderr，失败原因不可查
> 涉及模块：`desktop/main/`（主进程进程托管与日志）、`desktop/scripts/dev.js`（开发启动器）、`effects-runtime/src/server.ts`（Remotion worker）

---

## 评审记录（Review Notes）

> 评审对象：v1（2026-12-16）；评审基准：`desktop/main/index.js`、`desktop/main/effectsService.js`、`desktop/main/processManager.js`、`desktop/main/logger.js`、`desktop/scripts/dev.js`、`desktop/scripts/effects-acceptance.js`、`effects-runtime/src/server.ts` 当前源码及 `CLAUDE.md` 约定。
> 结论：P0 = 0；P1 = 12 项（R-01 ~ R-12）**均已在正文对应处修复**，文档版本升至 v2；P2 为建议项。

### P0
- 无。核心方案（并行启动 + 显式 phase 状态机 + `probeHttp`/`stderrTail` 诊断 + worker 里程碑 stderr）与现有代码结构、后端 5s 自动恢复机制一致，可行。

### P1（已在正文修复）
| # | 位置 | 问题 | 处理（正文位置） |
|---|---|---|---|
| R-01 | §2.4.1 / §2.4.2 / §2.4.4 | `probeHttp.ok` 定义为「2xx」，而现 `httpOk` 是「2xx–3xx」。若 `httpOk` 简单包成 `probeHttp(...).then(p => p.ok)`，frontend `/`、`browserHost` 等既有调用方的健康判定会被悄悄收紧（3xx 会被判不健康）；且 `httpOk(url, timeoutMs, headers)` 的 headers 参数未说明是否向下转发 | 正文把 `ok` 定义为 `200 <= statusCode < 400`（与旧 `httpOk` 逐字等价），`httpOk` 兼容包装必须原样转发三个参数；effects 仍由 `isHealthy(body)`（要求 `ready === true`）把关（3xx/HTML/截断时 `body === null` → 不健康）。另补：响应体超过 16 KiB 上限时 `response.destroy()` 并置 `truncated:true`/`body:null`，不得挂起连接；响应流错误也 resolve `{ok:false,…}` 永不 reject |
| R-02 | §2.3 `health()` / `tick()` | 只说 `health()`「要求 `response.ok && body.ready === true`」，没有说清不满足时是抛错还是返回。按 v1 的 `tick()` 伪代码，`phase === 'degraded'` 时只要 `health()` resolve 就会置 `ready` 并日志「effects available after Ns」——而 `/v1/health` 在 payload gate 拒绝时是 HTTP 200 + `ready:false`，会误报已恢复；`restartRequired` 也只在 resolve 分支检查，catch 分支不检查 | 明确 `healthProbe()` 只在 `response.ok && body.ready === true` 时 resolve `body`；否则 reject 带 `{statusCode, errorCode, errorDetail, restartRequired}` 的 Error。`tick()` 的 `.then` 只处理真正 ready；`.catch` 中 `error.restartRequired === true` 或 `phase === 'ready'` 才 `restart()`，`degraded` 保持轮询 |
| R-03 | §2.3 `close()` / §6.1 测试 5 | §4.3 的 `state()` 声明了 `closing` 阶段且测试断言 `state().phase === 'closing'`，但 `close()` 伪代码没有置 `phase`；`await` 之后未重新检查 `closing` | `close()` 第一行改为 `closing = true; phase = 'closing'; clearInterval(timer)`；规定 `runInitialHealth`/`tick`/`restart` 在每个 `await` 之后重新检查 `closing`，`closing` 后不写诊断、不 `warn`、不改 `phase` |
| R-04 | §2.3 / §4.3 `start()` | 「`start()` 立即返回 Promise」与「`runInitialHealth` 是后台任务」措辞冲突：`start()` 返回的就是 `runInitialHealth()` 的 Promise（最长 ~34s 才 settle，永不 reject），只是调用方不 `await`；`restart()` 必须 `await` 它 | 明确：`start()` **同步**完成 spawn + 定时器注册后返回该 Promise；所有调用点（`index.js`、`dev.js`）以 `void` 调用、禁止 `await`；`restart()` 内部 `await runInitialHealth('restart-health-timeout')` |
| R-05 | §2.3 `tick()` 的 `startedAt` | `runInitialHealth` 里声明了局部 `const startedAt`，`tick()` 却引用未定义的 `startedAt`，「effects available after Ns」会取错值或 ReferenceError | 监督器级 `firstStartedAt = Date.now()` 在 `start()` 里赋值；`runInitialHealth` 用局部 `waitStartedAt`；`tick()` 换算 `Date.now() - firstStartedAt` |
| R-06 | §4.3 测试注入 | `tick()` 调用未注入的 `health()`（真实 `fetch`），§6.1 测试 3/4 要求「`health()` 抛 ECONNREFUSED」/「返回 ready:true」，无注入点就只能碰真实网络，测试不确定且慢 | `createEffectsSupervisor` 选项新增 `healthProbe?: () => Promise<body>`（默认实现为带 3s `AbortSignal.timeout` 的 fetch 探测）；`tick()` 走该注入点 |
| R-07 | §2.4.4 / §2.5 / §4.2 `lastProbe` 形状 | §2.4.4 的 `this.lastProbe` 含嵌套 `body`，§2.5 诊断行与 §4.2 `SafeProbe` 却是平铺字段（`errorCode/errorDetail/ready/restartRequired`）；三种形状并存，实现会各写一套，测试断言（`stage":"missing"`）也不稳定。`attempts` 也未说明在哪里累加 | 统一为 §4.2 的平铺 `SafeProbe`（新增 `truncated?`）；删除 `lastProbe.body`；§2.4.5 的诊断后缀改读 `lastProbe.errorCode/errorDetail`；§2.4.4 明确 `this.attempts` 每次探测递增、`elapsedMs = Date.now() - startedAt` |
| R-08 | §2.5 `writeDiagnostics` 输入 | 只按 `error.diagnostics` 组装；spawn 失败（`recordSpawnError` 的 `spawnError`）与 `restart()` 中 `service.stop()` 抛错都没有 `.diagnostics`，会把 `undefined` 写进 effects.log 或抛 TypeError——而 `runInitialHealth` 约定「永不 reject」 | 规定 `writeDiagnostics(trigger, error, startedAt)` 用 `const d = error?.diagnostics ?? { name, healthUrl: descriptor.healthUrl, timeoutMs: 30000, elapsedMs: Date.now() - startedAt, attempts: 0, lastProbe: service.lastProbe ?? null, stderrTail: service.getStderrTail?.() ?? '' }`，整段 `try/catch` 吞掉写入异常（失败只 `warn` 一行） |
| R-09 | §2.6 `verifyManifest` | 只写「增加可选参数 `onChecked`」「`bytes` 为 `<sum of file.bytes>`」，未给出签名与非法 `bytes`（`declared-size` 失败路径）的处理；progress 行里的 `trigger` 从何而来未说明 | 明确签名 `verifyManifest(root: string, onProgress?: (checked: number, total: number) => void)`（既有单参调用零改动）；`bytes` 用 `manifest.files.reduce((n, f) => n + (Number.isSafeInteger(f.bytes) && f.bytes > 0 ? f.bytes : 0), 0)`；`started`/`progress`/`verified` 三行只由 `loadResources` 在回调里拼装（带 `trigger`），`finally` 清定时器，失败只留既有的 `payload verification failed` 行；`EFFECTS_VERIFY_PROGRESS_MS` 非法或 < 50 时回落 5000 |
| R-10 | §3 #11 / §6.1 / AC-8 | 测试指令与实现矛盾：测试 1 说「`start()` 立即返回的 Promise 在微任务内 resolve」但真实契约是等到首次健康等待结算；`processManager.spawn-error.test.js` 与 `test-logger.js` 都是**脚本式**（非 `node:test`，无 `test()` 注册），AC-8 让它们走 `node --test`、§3 #11 又把 `test-logger.js` 加进 `effects-acceptance.js` 的 `node --test … junit` 清单，会得到一个无断言统计的伪用例 | §6.1 测试 1/3/4 改为用 `serviceFactory` + `healthProbe` 注入、只断言 `start()` 同步返回与 `phase`，不等待其 settle；AC-8 明确 `spawn-error` 用 `node desktop/main/processManager.spawn-error.test.js`、`test-logger.js` 用 `npm --prefix desktop run test:logger`；§3 #11 只把 `processManager.health.test.js` 加入 `desktop-tests`；`manifestGate` 运行前需 `npm --prefix effects-runtime run build` |
| R-11 | §2.3 `restart()` 的 `finally` | v1 的 `finally` 读取 `lastResult.healthy`，但 `service.stop()` 抛错时 `lastResult` 未定义会二次抛出；`phase='restarting'` 从未被赋值；`closing` 时 `warn` 仍会写 | 正文给出完整 `restart()` 结构：先置 `phase = 'restarting'`，`try` 内 `stop` → `if (closing) return` → `phase='starting'` → `service.start()` → `await runInitialHealth('restart-health-timeout')`；`catch` 在 `!closing` 时 `phase='degraded'` + `writeDiagnostics('restart-failure', …)` + `warn`；`finally { restarting = false; if (!closing && phase === 'restarting') phase = 'degraded' }` |
| R-12 | §3 #12 / `desktop/README.md` | README「日志」表里目前**没有 `effects.log` 这一行**（只有 error/process/config/main/backend/frontend/ipc），设计只说「补充诊断块格式」，实现可能只写段落不加表行，排查者仍找不到文件 | §3 #12 明确：日志表新增 `effects.log` 行（Remotion worker 原始 stdout/stderr + 健康诊断块），并写明「超时先看 `effects.log` 的 `lastProbe`/`stderrTail`」 |

### P2（建议项，不阻塞实现）
- `Logger.raw(category, text)` 应校验 `category`（如 `/^[a-z0-9_-]+$/`），防止调用方拼出目录穿越的非法文件名。
- `starting` 阶段子进程异常退出会经 `onUnexpectedExit` 触发 `restart()`，可能与在途的 `runInitialHealth()` 形成两个同时 `waitHealthy()` 的等待；可加 `generation` 计数器让过期等待不再改 `phase`/写诊断。
- effects 监督器的 `healthProbe` 默认实现用全局 `fetch`，而 §2.4 已有 `probeHttp`；若统一走 `probeHttp` 可共享 3s 超时与白名单（可选）。
- `stderrTail` 只捕获 stderr、不捕获 stdout；worker 里程碑全部走 `console.error`，符合当前约定，在 README/注释里写清即可。
- §6.2 AC-2 提到的实机人工验收记录 `acceptance.md` 属于实现节点产物；本评审按约束只改 `spec.md`。
- `verifyManifest` 现在会向 stderr 打印里程碑，直接调用它的既有单测（`stopReason.test.mjs`、`manifestGate.test.mjs`）会多出几行输出，属预期，不改断言。

---

## 1. Overview（概述）

桌面端启动时，`desktop/main/index.js` 的 `startServices()` 在 537 行 `await state.effects.start()`，把 Effects（Remotion）运行时放在后端、前端之前**串行**等待。`effectsService.js` 90-101 行的 `start()` 先 `service.start()` 再 `await service.waitHealthy()`，而 `createEffectsDescriptor` 给的健康超时是 `healthTimeoutMs: 30000`。一旦 worker 在 30 秒内没有在 `127.0.0.1:<effectsPort>/v1/health` 上给出可接受应答，`waitHealthy()` 抛出「effects did not become healthy within 30s」，`start()` 只 `warn` 一下就继续——但这 30 秒已经白白消耗在启动关键路径上。历史 `process.log` 中 `starting effects` 共 32 次、`effects healthy` 19 次、`did not become healthy within 30s` 9 次，单次从 main 启动到窗口可见可达 58 秒。

另一个同等严重的问题是**失败原因完全不可查**。`effects.log` 仅由 `Logger.attachChild()`（`logger.js:124-137`）把子进程的 stdout/stderr 原样追加进来，实测整份文件只有 `── effects stdout/stderr attached ──` 一行。Effects worker 在启动阶段做的 payload 完整性校验（`effects-runtime/src/server.ts:216-249` 的 `verifyManifest`，对 manifest 中所有文件并行 SHA-256 校验）期间**不打印任何进度**，失败时 `reportVerificationFailure()`（server.ts:104-109）才 `console.error` 一行；而 `waitHealthy()` 使用的 `httpOk()`（processManager.js:27-39）只返回布尔值，丢弃了 HTTP 状态码与 `/v1/health` 响应体中的 `errorCode` / `errorDetail`（`stage` / `path` / `fileCode`，server.ts:369-391），因此超时时 `process.log` 里只有一句「30s 没连上」，事后无法区分「payload 校验卡住 / 校验慢 / payload 被拒 / 进程根本没起来」。

本设计做三件事：(1) 让 Effects 运行时与后端/前端**并行启动**——`createEffectsSupervisor().env` 本来就是同步可得的（token、端口、资源路径不依赖健康检查），因此后端可以立刻拿到同一套 `EFFECTS_RUNTIME_*` 环境变量先启动，Effects 在后台完成首次健康等待，启动关键路径不再被 30 秒超时阻塞；(2) 修正监督状态机：首次等待超时后只把 phase 降级为 `degraded` 并继续轻量轮询，**不再**由 4 秒监控定时器把仍在进行 payload 校验的 worker 反复重启（当前实现超时后定时器第一次 `health()` 失败即 `restart()`，会不断打断校验、放大启动时延）；(3) 补全可诊断性：worker 在 payload 校验全程输出里程碑与进度 stderr，`ManagedService` 捕获 HTTP 探测详情与子进程 stderr 尾部，超时/失败时把具体 stage/path/errorCode 与 stderr 尾部写入 `effects.log`（原始 sink），并带进结构化 warn 行。

本设计不改变 `/v1/health` 协议结构、不改动 payload 校验规则（安全门禁保持同等严格）、不引入新依赖、不改动前端与后端业务逻辑；后端 `job_service` 已具备 effects 未就绪时标记 unavailable 并在 5 秒监控中恢复的既有能力（`backend-services/basic-service/app/services/effects/job_service.py:120-181`、`runtime_client.py:107-126`），因此提前启动后端在 effects 预热期间不会失败。

### 范围与非目标

- **在范围内**：`desktop/main/processManager.js`、`desktop/main/effectsService.js`、`desktop/main/index.js`、`desktop/main/logger.js`、`desktop/scripts/dev.js`、`effects-runtime/src/server.ts`，以及对应 node:test 单测与文档。
- **非目标**：不缩短或绕过 `verifyManifest` 的文件哈希范围（不引入缓存哈希）、不改 `effects-runtime` 的 HTTP/IPC 协议、不改后端 `runtime_client.py`、不新增用户可配置项（超时保持内部常量）。

---

## 2. Technical Design（技术设计）

### 2.1 现状时间线（复现）

```
17:31:09.717 main 启动
17:31:13.543 process starting effects: ...\resources\effects\runtime\server.js   (index.js:537 await effects.start())
              ├─ worker 进程中 verifyManifest() 对 manifest.files 全量并行 SHA-256（无任何 stderr）
              └─ waitHealthy() 每秒一次 httpOk(healthUrl)，期间 connect 被拒 → false
17:31:43.876 WARN Effects unavailable: effects did not become healthy within 30s   (effectsService.js:93)
              └─ start() 才注册 setInterval(health, 4000)（effectsService.js:95-101）
17:31:43.878 starting backend → 17:32:04.048 backend healthy（20s）→ frontend healthy → main window created → shown
```

问题点编号：

| # | 位置 | 问题 |
|---|---|---|
| D1 | `index.js:537` | `await state.effects.start()` 串行阻塞后端/前端启动 |
| D2 | `effectsService.js:92` + `processManager.js:122-136` | `start()` 返回前必须等满 30 秒健康超时，且失败只 warn，无降级返回值 |
| D3 | `effectsService.js:94-101` | 监控定时器在 `waitHealthy` 结算后才注册；若超时后 worker 仍在校验 payload，4 秒后 `health()` ECONNREFUSED → `restart()`，**杀掉仍在做校验的 worker 重新开始**，形成二次拖延 |
| D4 | `processManager.js:27-39,127` | `httpOk()` 只返回 `status 2xx` 布尔值，丢弃状态码与响应体；`/v1/health` 恒返回 HTTP 200（`server.ts:339-341`），`ready:false` 的 payload gate 拒绝也会被当成「healthy」 |
| D5 | `processManager.js:63-69`、`logger.js:124-137` | 子进程 stderr 直接写文件，超时错误对象里没有 stderr 尾部摘要；诊断只存在于文件里却无内容 |
| D6 | `effects-runtime/src/server.ts:216-249` | `verifyManifest` 校验期间零日志；冷启动 / 杀软扫描下无法判断「慢」还是「卡」 |
| D7 | `desktop/main/effectsService.js:90-101` | 首次超时后 worker 若在 30–60s 之间终于就绪，没有「已恢复」日志，后端 `Effects renderer available` 与桌面侧无关联证据 |

### 2.2 目标启动序列

```
main
 ├─ resolvePorts / browserHost / browserWorkspace （不变）
 └─ startServices()
     ├─ createEffectsSupervisor(...)；state.effects.env 同步可用
     ├─ state.effects.start()   // 不 await：spawn worker + 后台首次健康等待
     └─ 立即 windows.setSplashStatus('正在启动后端服务…')
        state.backend = new ManagedService(createBackendDescriptor({ ...effectsRuntimeEnv: state.effects.env }))
        backend.start() → await backend.waitHealthy()  // 与 effects 校验并行
        frontend.start() → await frontend.waitHealthy()
        createMainWindow()
           └─ [后台] effects start 的首次健康等待在 ≤30s 内结算：
                - 成功：process.log `effects healthy at ...`（沿用 waitHealthy 现有行），phase=ready
                - 超时：process.log/error.log 一行 WARN + effects.log 诊断块，phase=degraded
                - 之后监控每 4s 轻量轮询；一旦就绪 → INFO `effects available after Ns`
```

关键前提（已核实）：后端 `createBackendDescriptor` 的 `effectsRuntimeEnv` 只读取 `state.effects.env`（`index.js:549`），而 `effectsService.js:87-89` 的 `env` 在 `createEffectsSupervisor()` 返回时已同步生成（基于 `options.effectsPort` 与已生成的 `runtimeToken`），与 `start()` 无关。后端 `app/services/effects/job_service.py` 在 worker 尚未就绪时捕获 `EffectError` → `_mark_unavailable`，`_monitor_runtime` 每 5 秒 `refresh_runtime()` 自动恢复，故并行启动不会让后端崩溃或卡住。

### 2.3 监督状态机（effectsService.js）

引入显式 `phase`：`idle → starting → ready | degraded → restarting → starting …`，`closing` 独立布尔。

```
idle --start()--> starting（service.start()，同步返回；首次 waitHealthy 作为后台任务）
starting --http ready--> ready（沿用 `effects healthy` 日志）
starting --超时/失败--> degraded（warn + effects.log 诊断块）
degraded --health().ready--> ready（INFO `effects available after Ns`）
degraded --health() 失败--> 保持 degraded（不 restart；worker 可能仍在校验）
degraded --health().restartRequired--> restart()
ready --健康探测抛错--> restart()（保留既有行为）
ready --health().restartRequired--> restart()
任何非 closing 阶段 --child exit--> restart()（经 onUnexpectedExit，与现状一致）
任意阶段 --close()--> closing（清定时器、忽略在途结果、stop）
```

修改后的 `start()` 伪代码（精确到可照写；注入点 `healthProbe` 见 §4.3）：

```js
let closing = false, restarting = false, phase = 'idle'
let timer, firstStartedAt = 0

async function runInitialHealth(trigger = 'startup-health-timeout') {
  const waitStartedAt = Date.now()
  try {
    await service.waitHealthy()          // 内部使用 2.4 的探针，要求 isHealthy(body) 为真
    if (closing) return { healthy: false, elapsedMs: Date.now() - waitStartedAt }
    phase = 'ready'
    return { healthy: true, elapsedMs: Date.now() - waitStartedAt }
  } catch (error) {
    const elapsedMs = Date.now() - waitStartedAt
    if (closing) return { healthy: false, elapsedMs }
    phase = 'degraded'
    writeDiagnostics(trigger, error, waitStartedAt)  // 2.5，内部 try/catch，不抛
    warn(error)
    return { healthy: false, elapsedMs, error }
  }
}

function start() {
  closing = false
  if (!firstStartedAt) firstStartedAt = Date.now()
  phase = 'starting'
  try { service.start() } catch (error) { phase = 'degraded'; writeDiagnostics('spawn', error, Date.now()); warn(error) }
  if (timer) clearInterval(timer)
  timer = setInterval(tick, options.monitorIntervalMs ?? 4000)
  timer.unref()
  // 同步完成 spawn，然后返回首次健康等待的 Promise（最长 ~34s 才 settle，永不 reject）。
  // 调用方一律 `void effects.start()`，禁止 await（spec §2.2 / §2.7）。
  return runInitialHealth()
}

// 健康探测：只在 HTTP 2xx 且 body.ready === true 时 resolve(body)；
// 否则 reject 一个 Error，其上挂 { statusCode, errorCode, errorDetail, restartRequired }。
async function healthProbe() {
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

function tick() {
  if (closing || phase === 'starting' || phase === 'idle') return  // 首次等待在途：跳过
  if (restarting) return
  void (options.healthProbe || healthProbe)().then(() => {
    if (closing || phase !== 'degraded') return
    phase = 'ready'
    options.logger.info('process',
      `effects available after ${Math.round((Date.now() - firstStartedAt) / 1000)}s (recovered after initial timeout)`)
  }).catch((error) => {
    if (closing) return
    if (error?.restartRequired || phase === 'ready') return void restart()
    // degraded 且非 restartRequired：子进程仍存活，视为仍在校验/预热，保持轮询，不重启
  })
}
```

`restart()`（完整结构，不读未定义的 `lastResult`，`closing` 后不写日志）：

```js
async function restart() {
  if (closing || restarting) return
  restarting = true
  phase = 'restarting'
  try {
    await service.stop({ graceMs: 2000 })
    if (closing) return
    phase = 'starting'
    service.start()
    await runInitialHealth('restart-health-timeout')   // 失败写诊断，不无限重入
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
```

`close()`：第一行置 `closing = true; phase = 'closing'; clearInterval(timer)`（§4.3 `state().phase` 因此可见 `'closing'`）；在途的 `runInitialHealth()` 因 `service.stop()` 使 `assertChildRunning()` 抛错而结束，`closing` 检查阻止写诊断和 warn（§6.1 测试 5）。`runInitialHealth` / `tick` / `restart` 在**每个 `await` 之后**都重新检查 `closing`，为真则直接返回、不改 `phase`、不写日志。

> `startedAt` 区分两个名字：`firstStartedAt` 是监督器级（`start()` 时赋值一次，用于 `tick()` 的「effects available after Ns」）；`waitStartedAt` 是本次健康等待的局部起点（用于 `elapsedMs` 与诊断行）。不得在 `tick()` 里引用局部变量。

### 2.4 ManagedService 健康探针与诊断数据（processManager.js）

1. 新增并导出 `probeHttp(url, timeoutMs = 3000, headers = {})`，返回 `Promise<{ ok, statusCode, body, truncated?, error }>`：
   - 沿用 `http.get`，监听 `response`：累积响应体（上限 **16 KiB**；超过上限即 `response.destroy()`、停止累积并置 `truncated: true`、`body: null`，**不得**让连接挂起）；未超限时 `200 <= statusCode < 400` 才尝试 `JSON.parse`，解析失败 `body = null`；`/v1/health` 实际只有数百字节；
   - **`ok` 定义为 `200 <= statusCode < 400`**，与旧 `httpOk` 逐字等价（`browserHost`、`frontend` `/`、`backend` `/api/health` 等既有调用方行为不变）；
   - 网络错误 / 超时 / 响应流 `error` 返回 `{ ok:false, statusCode:null, body:null, error: error.code || 'timeout' }`，**Promise 永不 reject**；
   - 请求头只携带调用方传入的 `headers`（`descriptor.healthHeaders`），**绝不**把 headers 写进 `lastProbe` 或日志。
2. `httpOk(url, timeoutMs = 3000, headers = {})` 保留为 `probeHttp(url, timeoutMs, headers).then(p => p.ok)` 的兼容包装，三个参数必须原样转发（注意 `ok` 的 3xx 语义见上一条）。
3. `ManagedService.start()` 在 `attachChild` 之后追加只读监听捕获 stderr 尾部环形缓冲：`this.stderrTail` 字符串，上限 `descriptor.stderrTailBytes || 8192`，每次 `data` 追加并 `slice(-limit)`；提供 `getStderrTail()`（无子进程时返回 `''`）。不改变 stdout/stderr 流向，不影响 `attachChild` 的落盘。
4. `ManagedService.waitHealthy()` 在开始前 `this.attempts = 0`，循环调用 `probeHttp`，**每次探测后**递增 `this.attempts`，并写入**平铺的 `SafeProbe`**（唯一形状，见 §4.2；删除 v1 的 `lastProbe.body` 嵌套写法）：

```js
this.lastProbe = {
  at: new Date().toISOString(),
  statusCode: p.statusCode,                 // null | number
  ok: healthy,                              // 本次是否判定为健康（见下）
  error: p.error || null,                   // ECONNREFUSED | timeout | ...
  truncated: p.truncated || undefined,
  // 以下取自 p.body 的白名单字段（无则省略）：
  errorCode: p.body?.errorCode,
  errorDetail: p.body?.errorDetail,
  ready: p.body?.ready,
  restartRequired: p.body?.restartRequired,
}
```

   健康判定：`p.ok`（HTTP 2xx–3xx）**且** `descriptor.isHealthy ? descriptor.isHealthy(p.body) : true`。`effects` descriptor 新增 `isHealthy: body => Boolean(body && body.ready === true)`，因此 payload gate 拒绝（HTTP 200 + `ready:false`）、3xx 非 JSON、截断的 HTML 都会被判为不健康并继续轮询，响应体白名单字段保留用于诊断。
5. 超时抛出的 Error 保留原消息前缀 `${name} did not become healthy within ${seconds}s (${healthUrl})`（保持现有日志检索习惯），追加诊断后缀（字段缺失则省略）：
   `; last probe: status=200 errorCode=EFFECT_RUNTIME_MISMATCH stage=missing path=runtime/chrome/... fileCode=ENOENT`
   —— 读 `lastProbe.errorCode` 与 `lastProbe.errorDetail.{stage,path,fileCode}`；无 body 时写 `; last probe: status=none error=ECONNREFUSED`。并在 error 对象上挂
   `error.diagnostics = { name, healthUrl, timeoutMs, elapsedMs: Date.now() - waitStartedAt, attempts: this.attempts, lastProbe: this.lastProbe, stderrTail: this.getStderrTail() }`，供 effectsService 写诊断块。spawn 失败（`recordSpawnError` 的 `spawnError`）原样抛出、**不带** `diagnostics`（由 §2.5 的兜底分支处理）。
6. 只有白名单字段 `{ ready, errorCode, errorDetail, restartRequired, protocolVersion, engineVersion }` 允许从响应体进入 `lastProbe`；`lastProbe` 中不得出现 `catalogHash` 以外的无关文本，更不得出现任何请求头。

### 2.5 effects.log 诊断块（logger.js + effectsService.js）

现状 `Logger.emit()` 中未知类别（`effects`）会被 `resolveCategoryFile()` 映射到 `main.log`（logger.js:114-117），所以不能用 `logger.warn('effects', …)` 写 `effects.log`。新增 `Logger.raw(category, text)` 公开方法（约 10 行）：先校验 `category`（`/^[a-z0-9_-]+$/`，不合法直接 return），再 `this.write(`${category}.log`, text)`，不做级别过滤、不加结构化前缀（调用方自带 `[ISO]` 行首），**不**镜像到 error.log（诊断块已通过 `logger.warn('process', …)` 进 error.log，避免重复噪声），**不** echo stdout；测试假 logger 可只实现 `raw` 并在缺失时回退 `logger.warn`。

`effectsService.js` 内 `writeDiagnostics(trigger, error, startedAt)`：先 `const d = error?.diagnostics ?? { name: descriptor.name, healthUrl: descriptor.healthUrl, timeoutMs: descriptor.healthTimeoutMs ?? 30000, elapsedMs: Date.now() - startedAt, attempts: service.attempts ?? 0, lastProbe: service.lastProbe ?? null, stderrTail: service.getStderrTail?.() ?? '' }`（**spawn 失败与 `restart()` 中 `service.stop()` 抛错都没有 `.diagnostics`，走此兜底**），整段包在 `try { … } catch (writeError) { warn(writeError) }` 里——**永不抛出**（`runInitialHealth` 约定不 reject）。组装文本后 `logger.raw?.('effects', text)`（`logger.raw` 缺失时退回 `logger.warn('process', text.split('\n')[0])`）。

```
[2026-12-16T17:31:43.876Z] [WARN] [effects] health check failed (trigger=startup-health-timeout, elapsedMs=30003, attempts=30, healthUrl=http://127.0.0.1:18323/v1/health, phase=degraded)
[2026-12-16T17:31:43.876Z] [effects] lastProbe={"at":"...","statusCode":200,"ok":false,"error":null,"errorCode":"EFFECT_RUNTIME_MISMATCH","errorDetail":{"stage":"missing","path":"runtime/chrome/...","fileCode":"ENOENT"},"ready":false}
[2026-12-16T17:31:43.876Z] [effects] lastProbe={"at":"...","statusCode":null,"ok":false,"error":"ECONNREFUSED"} （连接从未成功时）
[2026-12-16T17:31:43.876Z] [effects] stderrTail (last 8192 bytes):
<子进程 stderr 原文，逐行保留>
```

- `lastProbe` 行是 §4.2 `SafeProbe` 的 `JSON.stringify`（不是 v1 章节里带 `body` 的嵌套对象）；`ok` 是上一次探测的判定结果。
- 若 `lastProbe` 为 `null` 或 `statusCode === null` 且 `error` 是连接错误，则 `lastProbe` 行后追加一行 `hint: worker 尚未监听（可能仍在 payload 校验），见上方 stderrTail 里程碑`。
- `stderrTail` 为空时写 `(empty)`；非空时原样附上（只占 8 KiB 上限，且不含请求头）。
- `trigger` 取值：`startup-health-timeout`（首次等待）、`restart-health-timeout`（重启后的等待）、`restart-failure`（`restart()` 内 `stop()`/`spawn` 抛错）、`spawn`（`service.start()` 同步抛错）；`spawn` 失败（`recordSpawnError` 已在 `process.log` 写 ERROR）也走兜底组装并写 `stderrTail`。
- `lastDiagnosticAt`/签名去重（§5）：同一 `trigger + lastProbe.error + lastProbe.errorCode` 签名连续失败只写一次诊断块（首次必写）；签名变化或恢复后再次降级重写。
- 诊断中**不得**包含 `runtimeToken`、`Authorization` 头或 `healthHeaders`（校验：输出只取自白名单字段与 stderr 文本；stderr 的 `reportVerificationFailure` 行本身不含 token；测试 AC-7 断言）。

### 2.6 worker 启动期 stderr 里程碑（effects-runtime/src/server.ts）

不改动校验算法与 `RuntimeVerificationError` 语义，只增加 `console.error` 行（stderr 经 `attachChild` 自动进 `effects.log`，并由 `mirrorStderr` 镜像到 `error.log`）：

1. `verifyManifest(root: string, onProgress?: (checked: number, total: number) => void): Promise<RuntimeManifest>` —— 第二个参数**可选**，现有所有单参调用（`stopReason.test.mjs`、`manifestGate.test.mjs`、`loadResources`）零改动。`manifest` 解析并校验 `protocolVersion`/`engineVersion` 之后、任何内容校验之前输出
   `[effects-runtime] payload verification started {"files":<manifest.files.length>,"bytes":<sum>,"resourceRoot":<root>}`，
   其中 `bytes` 用安全求和 `manifest.files.reduce((n, f) => n + (Number.isSafeInteger(f.bytes) && f.bytes > 0 ? f.bytes : 0), 0)`（非法 `bytes` 走既有 `declared-size` 拒绝路径，不在这里抛）。`verifyManifestFiles(root, files, onProgress)` 在 `run()` 循环里每**成功**完成一个文件调用 `onProgress?.(++checked, files.length)`（计数只用于进度展示，失败不回调）。
2. `loadResources(trigger)`（`trigger` 为 `'startup'` 或 `'reset'`，只在这里拼装 `trigger`）：
   - 调用 `verifyManifest(this.options.resourceRoot, (checked, total) => { holder.checked = checked; holder.total = total })` 前用 `holder = { checked: 0, total: 0 }` 记录进度，并 `setInterval` 每 `EFFECTS_VERIFY_PROGRESS_MS || 5000` 毫秒（`.unref()`）输出
     `[effects-runtime] payload verification progress {"trigger":trigger,"checked":<holder.checked>,"total":<holder.total>,"elapsedMs":<n>}`；
   - 成功时 `console.error('[effects-runtime] payload verified', JSON.stringify({ trigger, files: manifest.files.length, elapsedMs }))`；
   - 失败时**只**保留既有的 `reportVerificationFailure` 一行（`payload verification failed`，已含 `code/stage/path/fileCode`），不再加 verified 行；
   - `finally { clearInterval(progressTimer) }`。
3. `EffectsRuntimeController.start()` 在 `server.listen` 回调之后、`process.send('listening')` 之前输出
   `[effects-runtime] listening {"port":<options.port>,"instanceId":<instanceId>}`（不含 token）。
4. 进度间隔读 `Number(process.env.EFFECTS_VERIFY_PROGRESS_MS)`，非有限数或 `< 50` 时回落 5000；仅供单测缩短时长，不写入文档/用户配置。
5. 既有直接调用 `verifyManifest` 而不传 `onProgress` 的单测（`stopReason.test.mjs`、`manifestGate.test.mjs`）会多出 `started`/`verified` 两行 stderr，属预期，不改断言。

### 2.7 index.js 与 dev.js 的并行化改动

- `desktop/main/index.js` `startServices()`（525-571 行）：第 537 行 `await state.effects.start()` 改为

  ```js
  // 不 await：effects 首次健康等待最长 30s，不得阻塞后端/前端启动（spec §2.2）。
  state.effects.start()
  ```

  `createEffectsSupervisor` 之后、`state.effects.start()` 之前加一行 `state.logger.info('process', 'starting effects in parallel (non-blocking)')` 便于在 `process.log` 里目测 `starting effects` 与 `starting backend` 的毫秒级间隔。其余行（backend 构造、`effectsRuntimeEnv: state.effects.env`、frontend、splash 文案）不变。`start()` 约定永不 reject，故无需 `.catch`；仍建议 `void state.effects.start()` 表达意图（ESLint 无 no-floating-promises）。`restartServices()`（693-714 行）同样经 `startServices()` 获得并行语义：`stopChildren()` 已先 `effects.close()`，旧 supervisor 清定时器后再建新的。
- `desktop/scripts/dev.js:199`：`await effectsService.start()` 改为 `void effectsService.start()`（`startDevEffects` 已是 async，可保持函数签名），`effectsRuntimeEnv = { ...effectsService.env, STORAGE_ROOT }` 在 198 行已经同步取值，受影响为零。`shutdown()` 的 `drain`/`close` 不变。
- `desktop/scripts/smoke-test.js` 等其它调用方不直接使用 `effectsService.start()`；`effects-acceptance.js` 的测试清单追加新测试文件 `desktop/main/processManager.health.test.js`（若清单为显式枚举，需同步加入）。

---

## 3. File / Module Change Plan（文件变更计划）

| # | 文件 | 动作 | 一行意图 |
|---|---|---|---|
| 1 | `desktop/main/processManager.js` | 修改 | 新增 `probeHttp`（带状态码/JSON 体/错误）、stderr 尾部环形缓冲、`lastProbe`、`isHealthy` 判定与带诊断的 `waitHealthy` 超时错误 |
| 2 | `desktop/main/logger.js` | 修改 | 新增 `Logger.raw(category, text)` 写原始 `<category>.log` sink（供 effects 诊断块使用），并补充单测断言 |
| 3 | `desktop/main/effectsService.js` | 修改 | `start()` 非阻塞 + phase 状态机（starting/ready/degraded/restarting/closing）、`isHealthy` 要求 `ready===true`、`writeDiagnostics` 写 `effects.log`、监控在 starting/degraded 不重启、超时后恢复日志 |
| 4 | `desktop/main/index.js` | 修改 | `startServices()` 去掉 `await state.effects.start()`，Effects 与后端/前端并行启动，加一行 'starting effects in parallel' 日志 |
| 5 | `desktop/scripts/dev.js` | 修改 | `startDevEffects()` 不再 await Effects 健康，与后端并行 |
| 6 | `effects-runtime/src/server.ts` | 修改 | payload 校验开始/每 5 秒进度/完成/监听 的 stderr 里程碑日志，进度回调，不改门禁语义 |
| 7 | `desktop/main/effectsService.test.js` | 修改 | 新增：start 不等待健康即返回、超时诊断写入 effects.log、degraded 不重启、恢复后 ready 日志、ready 后失联重启、close 期间不刷 warn、无 token 泄漏；保留既有 2 条测试 |
| 8 | `desktop/main/processManager.health.test.js` | 新建 | 真实本地 http server 驱动：`probeHttp` 返回状态码/体/错误、`isHealthy` 判 `ready:false` 超时、超时错误含 stage/path、stderr 尾部捕获、大响应体 16 KiB 截断 |
| 9 | `desktop/scripts/test-logger.js` | 修改 | 补充 `Logger.raw` 写入 `<category>.log` 且不写 error.log/不受 minLevel 影响 的断言 |
| 10 | `effects-runtime/tests/manifestGate.test.mjs` | 修改 | 断言启动 stderr 含 `payload verification started` 与 `payload verified`（或失败含 stage/path）；保留 `health_reports_the_gate_reason_and_reset_reverifies` |
| 11 | `desktop/scripts/effects-acceptance.js` | 修改 | 在第 137 行 `desktop-tests` 的 `node --test … junit` 显式清单里追加 `desktop/main/processManager.health.test.js`（`node:test` 文件）。**不要**把 `desktop/scripts/test-logger.js` 加进去——它是脚本式（无 `test()` 注册，手动 `console.log('PASS')`），走 `node --test` 只会得到 0 个用例；同理 `processManager.spawn-error.test.js` 不在该清单内 |
| 12 | `desktop/README.md` | 修改 | 「日志」表新增 `effects.log` 行（Remotion worker 原始 stdout/stderr + 健康诊断块；目前表里没有它），并写「Effects 超时先看 `effects.log` 的 `lastProbe`/`stderrTail`」；「特效运行资源与验证」节写明 Effects 与后端并行启动、健康超时只降级不阻塞 |

**不得修改**：`backend-services/**`（后端无需任何改动）、`src/**`（渲染层无感）、`effects-runtime/src/protocol.ts`（协议不变）、`desktop/main/backendService.js`（env 注入契约不变）。

---

## 4. Interface Design（接口设计）

### 4.1 `ManagedService` 新增描述符字段（全部可选，向后兼容）

```ts
interface ManagedServiceDescriptor {
  // ...既有 name/command/args/cwd/env/stdio/healthUrl/healthHeaders/healthTimeoutMs/onSpawn
  /** 2xx/3xx 响应的 JSON 体判定为健康的附加谓词；缺省仅看 HTTP 状态码（ok 语义见 §2.4） */
  isHealthy?: (body: unknown) => boolean
  /** stderr 尾部缓冲上限，默认 8192 字节 */
  stderrTailBytes?: number
}
```

### 4.2 `processManager.js` 导出

```js
// 新增导出
probeHttp(url: string, timeoutMs = 3000, headers = {})
  => Promise<{ ok: boolean, statusCode: number | null, body: any | null,
               truncated?: boolean, error: string | null }>
  // ok = 200 <= statusCode < 400（与旧 httpOk 等价）；永不 reject
// 原有导出保持不变：ManagedService, killTree, httpOk, sleep
//   httpOk(url, timeoutMs = 3000, headers = {}) 现在 = probeHttp(...).then(p => p.ok)
// ManagedService 新方法/属性：
//   service.getStderrTail(): string
//   service.lastProbe: SafeProbe | null       （平铺形状，唯一形状，见下）
//   service.attempts: number                  （本次 waitHealthy 的探测次数）
//   HealthTimeoutError（Error 子类或普通 Error）
//     .message = "<name> did not become healthy within <n>s (<url>); last probe: ..."
//     .diagnostics = { name, healthUrl, timeoutMs, elapsedMs, attempts,
//                      lastProbe: SafeProbe | null, stderrTail: string }
```

```ts
interface SafeProbe {
  at: string                 // ISO
  statusCode: number | null
  ok: boolean                // 该次探测是否判定健康（p.ok && isHealthy(body)）
  error: string | null       // 'ECONNREFUSED' | 'timeout' | ...（HTTP 有响应但未健康时为 null）
  truncated?: boolean        // 响应体超过 16 KiB 上限
  errorCode?: string         // health 体 errorCode
  errorDetail?: { stage?: string; path?: string; fileCode?: string }
  ready?: boolean
  restartRequired?: boolean
}
```

### 4.3 `createEffectsSupervisor(options)` 契约

```ts
createEffectsSupervisor({
  resourceRoot?, resourcesPath?, storageRoot, electronExecPath,
  effectsPort: number, runtimeToken: string, logger: LoggerLike,
  // 可选（主要供测试/调优，不来自用户配置）
  healthTimeoutMs = 30000, monitorIntervalMs = 4000,
  serviceFactory = (descriptor, hooks) => new ManagedService(descriptor, hooks),
  healthProbe = defaultHealthProbe,   // () => Promise<body>；仅 HTTP 2xx 且 body.ready===true 才 resolve，
                                      // 否则 reject Error（挂 statusCode/errorCode/errorDetail/restartRequired）
}) => {
  env: Record<string, string>,                 // 同步可得，与现状完全一致
  start(): Promise<{ healthy: boolean, elapsedMs: number, error?: Error }>,
  //   同步完成 spawn + 定时器注册后返回首次健康等待的 Promise（最长 ~34s 才 settle）。
  //   永不 reject。调用方一律 `void supervisor.start()`，禁止 await。
  close(): Promise<void>,
  drain(backendUrl: string): Promise<void>,
  state(): { phase: 'idle'|'starting'|'ready'|'degraded'|'restarting'|'closing' },
}
```

`LoggerLike` 扩展可选 `raw(category: string, text: string): void`；`createEffectsDescriptor(options)` 返回对象新增 `isHealthy: (body) => Boolean(body && body.ready === true)`，其余字段（`healthUrl`、`healthHeaders`、`healthTimeoutMs: 30000`、`stdio`）保持不变。`healthProbe` 与 `serviceFactory` 一样只用于测试注入（`tick()` 走它），默认实现用带 3s `AbortSignal.timeout` 的 `fetch` 并在不可用时抛错（见 §2.3）。

### 4.4 `Logger.raw`

```js
logger.raw('effects', '[2026-...] [WARN] [effects] health check failed ...\n')
// → 追加写入 <logsDir>/effects.log；不过滤级别、不写 error.log、不 echo stdout
```

### 4.5 effects-runtime stderr 行契约（供日志消费与测试匹配）

```
[effects-runtime] payload verification started {"files":N,"bytes":B,"resourceRoot":"..."}
[effects-runtime] payload verification progress {"trigger":"startup","checked":K,"total":N,"elapsedMs":T}
[effects-runtime] payload verified {"trigger":"startup","files":N,"elapsedMs":T}
[effects-runtime] payload verification failed {"resourceRoot":"...","trigger":"startup","code":"EFFECT_RUNTIME_MISMATCH","stage":"missing","path":"runtime/...","fileCode":"ENOENT"}
[effects-runtime] listening {"port":18323,"instanceId":"..."}
```

`/v1/health` HTTP 响应结构（`ready/errorCode/errorDetail`）**不变**。

---

## 5. Data Model（内存数据结构，无 DB 变更）

- **审计/数据库：无变更**（无新表、无新列、无迁移）。
- 主进程内存：`state.effects` 新增 `phase`（见 §2.3）、`firstStartedAt`（首次 `start()` 时刻，用于「effects available after Ns」；即 §2.3 伪代码中的同名变量）、`lastDiagnosticAt` / 最近一次诊断签名（防止同一失败每 4 秒重复写诊断块：同一 `trigger + lastProbe.error + lastProbe.errorCode` 只在状态变化时写一次，更早的重复仅记 debug）。`ManagedService`：`lastProbe`（§4.2 平铺 `SafeProbe`，**无嵌套 `body`**）、`attempts`（本次 `waitHealthy` 已探测次数）、`stderrTail`（≤8 KiB 字符串）、`diagnostics`（挂在超时 Error 上，不入全局 state）。效果诊断块格式见 §2.5。

---

## 6. Testing & Acceptance Criteria（测试与验收标准）

### 6.1 自动化测试

**`desktop/main/processManager.health.test.js`（node:test，默认 `node --test` 可直接执行）**
- 启动一个本地 `http.createServer`，路径 `/v1/health`：
  - 返回 `200 {"ready":false,"errorCode":"EFFECT_RUNTIME_MISMATCH","errorDetail":{"stage":"missing","path":"runtime/payload.bin","fileCode":"ENOENT"}}`，descriptor 带 `isHealthy: b => b?.ready === true`，`healthTimeoutMs` 取 1000-1500ms → `waitHealthy()` 在超时后 reject，message 含 `did not become healthy within`、`EFFECT_RUNTIME_MISMATCH`、`stage=missing`、`path=runtime/payload.bin`；`error.diagnostics.lastProbe.statusCode === 200` 且 `errorCode/errorDetail` 完整；
  - 服务器一直不监听（用关闭后的端口）→ `lastProbe.statusCode === null`，`error` 为连接错误；
  - 请求需 `Authorization` 头的服务器 → 断言 `httpOk`/`probeHttp` 会带 `healthHeaders`，且 `lastProbe` 中不含 `authorization`/`token` 字段；
  - 子进程向 stderr 打印 12 KiB 文本后存活 → `getStderrTail()` 长度 ≤ 8192 且以最新内容结尾；
  - 响应体 32 KiB → `probeHttp` 返回 `truncated: true` 且 `body === null`（不阻塞事件循环）；
  - 3xx 响应的服务器 → `probeHttp.ok === true` 且 `statusCode` 为 3xx（`httpOk` 语义与旧版等价，R-01）；`isHealthy` 为真的 descriptor 遇到 3xx 非 JSON 仍判不健康。
- 失败路径：无 `isHealthy` 时 200 仍算健康（向后兼容）。

**`desktop/main/effectsService.test.js`（node:test；保留现有 2 条，新增）**
> 所有新增测试通过 `serviceFactory`（假 ManagedService）和 `healthProbe`（假探测）注入，**不碰真实网络、不真等 30s**。
1. `start_returns_before_health_settles` — `serviceFactory` 返回的假 `waitHealthy` 挂在一个测试控制、不自动 resolve 的 Promise 上。断言调用 `start()` 后同步即可继续执行（相同微任务内），`state().phase === 'starting'`；**不要** `await start()` 的返回值，也不要断言它会在微任务内 resolve —— 按契约它会一直挂到 `waitHealthy` 结算（R-04）。测试末尾由测试手动 resolve 并 `await` 收尾。
2. `timeout_writes_diagnostics_into_effects_log` — 假 `waitHealthy` 在 20ms 后 reject（error 带 `diagnostics.lastProbe` 平铺含 `errorCode/stage/path`、`stderrTail` 含 `payload verification failed ... path`）；断言假 logger 的 `raw` 被以 `'effects'` 调用，文本包含 `trigger=startup-health-timeout`、`EFFECT_RUNTIME_MISMATCH`、`"stage":"missing"`、`"path":"runtime/payload.bin"`、`stderrTail` 内容；`warn` 行仍含 `Effects unavailable:`。断言输出不含注入的 `runtimeToken` 字符串。另加一条无 `diagnostics` 的 reject（spawn 失败形状）→ `raw` 仍被调用且文本含 `stderrTail`/`lastProbe` 行（R-08 兜底）。
3. `degraded_phase_does_not_restart_verifying_worker` — `t.mock.timers` 只 mock `setInterval`（`enable({ apis: ['setInterval'] })`，不要 mock `Date`/`setTimeout` 以免打断 `sleep`）。注入的 `healthProbe` 先 reject ECONNREFUSED 两次（`error.restartRequired = false`）→ 断言 `service.stop` 未被调用、`service.start` 只调用 1 次；随后 `healthProbe` resolve `{ ready: true }` → `state().phase === 'ready'`，日志出现 `effects available after`（R-02/R-06）。
4. `ready_phase_restarts_on_health_loss` — 先 healthy 到 ready（`waitHealthy` resolve），之后 `healthProbe` reject 一个普通错误 → 断言 `service.stop` 与 `service.start` 各被调用（回归现有行为）。
5. `close_during_starting_suppresses_warnings` — 在首次 `waitHealthy` 挂起时调用 `close()`（假 service 的 `stop` 使 `waitHealthy` reject）→ 断言不调用 `logger.warn`/`raw`，`state().phase === 'closing'`（R-03）。
6. `descriptor_requires_ready_true` — `createEffectsDescriptor(...).isHealthy({ ready: false }) === false`、`isHealthy({ ready: true }) === true`。
7. 既有「描述符 IPC/环境」「心跳 nonce」两条保持通过。
8. 既有直接调用 `effectsService.start()` 的脚本（`dev.js`）不在此测试覆盖范围：`start()` 不阻塞的行为由测试 1 与 `index.js` 无 `await` 的代码检查（AC-1）共同保证。

**`desktop/scripts/test-logger.js`（脚本式，非 node:test）**：新增断言 `raw('effects', 'x\n')` 写入 `effects.log`、未写入 `error.log`、`minLevel` 更高时不丢 raw、未知 category 仍落 `<cat>.log`、非法 category（含 `/` 或 `..`）被拒且不写文件。运行方式：`npm --prefix desktop run test:logger`（或 `node desktop/scripts/test-logger.js`），**不要**用 `node --test` 跑它。

**`effects-runtime/tests/manifestGate.test.mjs`**（运行前先 `npm --prefix effects-runtime run build`）：现有 `health_reports_the_gate_reason_and_reset_reverifies` 增补（或新增测试）断言 `startController` 捕获的 stderr 含 `payload verification started`、`payload verification failed` 且带 `"path":"runtime/payload.bin"`；新增正常 fixture 测试断言 stderr 含 `payload verified` 与 `listening`。进度行存在性用 `EFFECTS_VERIFY_PROGRESS_MS=50` 缩短 fixture 的校验窗口来断言（可选，若窗口太短无法稳定捕获则只断言 started/verified/listening）。

### 6.2 验收标准（与 Bug 的 Acceptance criteria 对应）

| AC | 判据 | 验证方式 |
|---|---|---|
| AC-1 | `startServices()` 不再 `await` Effects 健康检查；Effects 与后端并行 | 代码检查 `index.js` 无 `await state.effects.start()`；`effectsService.test.js` 的 `start_returns_before_health_settles` 通过 |
| AC-2 | 超时（30s）内后端已启动，窗口启动时间不再含 30s 串行等待 | 实机/冒烟运行一次，`process.log` 中 `starting backend` 与 `starting effects` 间隔 < 1s（人工验收记录写入本目录 `acceptance.md`）；不要求本次设计文档运行 Electron |
| AC-3 | 健康超时/失败时 `effects.log` 有子进程 stderr 或 payload 校验失败的具体 stage/path | `timeout_writes_diagnostics_into_effects_log` 与 `processManager.health.test.js` 通过；实机 `effects.log` 诊断块含 `lastProbe`（`statusCode/errorCode/stage/path`）+ `stderrTail` |
| AC-4 | payload 校验期间有可查 stderr 进度，能区分「慢」与「校验失败」 | `manifestGate.test.mjs` 断言 start/verified/progress 行存在 |
| AC-5 | 超时后不重启仍在校验的 worker | `degraded_phase_does_not_restart_verifying_worker` 通过；稍后就绪时输出 `effects available after Ns` |
| AC-6 | 已就绪后失联仍按既有逻辑重启 | `ready_phase_restarts_on_health_loss` 通过 |
| AC-7 | 诊断不泄漏 token/Authorization；`/v1/health` 协议不变 | 测试断言 `runtimeToken` 不出现在 raw/warn 输出；`runtime_client.py` 无改动、现有效果后端测试保持通过 |
| AC-8 | 单测全绿 | `node --test desktop/main/effectsService.test.js desktop/main/processManager.health.test.js desktop/main/backendService.test.js` 通过（node:test 文件）；`node desktop/main/processManager.spawn-error.test.js` 通过（脚本式，非 node:test）；`npm --prefix desktop run test:logger` 通过（脚本式）；`npm --prefix effects-runtime run build` 后 `node --test effects-runtime/tests/manifestGate.test.mjs` 通过（或 `npm --prefix effects-runtime test`） |

预期日志样例（超时场景）：

```
process.log: [..] [INFO] [process] starting effects in parallel (non-blocking)
process.log: [..] [INFO] [process] starting effects: ...\resources\effects\runtime\server.js
process.log: [..] [INFO] [process] starting backend: ...\python.exe -B -X utf8 ...\run.py
effects.log: [..] ── effects stdout/stderr attached ──
effects.log: [effects-runtime] payload verification started {"files":512,...}
effects.log: [effects-runtime] payload verification progress {"trigger":"startup","checked":128,"total":512,"elapsedMs":5012}
process.log: [..] [WARN] [process] Effects unavailable: effects did not become healthy within 30s (http://127.0.0.1:18323/v1/health); last probe: status=200 errorCode=EFFECT_RUNTIME_MISMATCH stage=missing path=runtime/x fileCode=ENOENT
effects.log: [..] [WARN] [effects] health check failed (trigger=startup-health-timeout, elapsedMs=30003, ...)
effects.log: [..] [effects] lastProbe={...}
effects.log: [..] [effects] stderrTail (last 8192 bytes):
<... original stderr ...>
```

---

## 7. Risks & Mitigations（风险与缓解）

| 风险 | 可能后果 | 缓解 |
|---|---|---|
| 并行后后端在 Effects 未就绪时收到渲染请求 | 首次生成返回 `EFFECT_RUNTIME_UNAVAILABLE` | 后端 `job_service` 既有 `_mark_unavailable` + 5s `_monitor_runtime` 自动恢复；`Effects renderer available` 日志衔接；超时降级与原先 effects 失败后的行为一致，只是窗口更短 |
| 首次超时后不重启 → 若 worker 真死锁（一直不监听）无人发现 | 特效一直不可用 | `phase='degraded'` 持续每 4s 轮询；UI 已有「重试渲染组件」走 `/v1/reset`；`onUnexpectedExit` 仍触发 `restart()`；后续可加 degraded 持续 > N 分钟的二次重启（非本期范围，记录为后续项） |
| degraded 无限轮询日志刷屏 | effects.log 膨胀（5 MB × 3 轮转有上限） | 同一 `lastProbe` 签名只写一次诊断块；恢复后只写一行 INFO；轮询本身不写日志 |
| `probeHttp` 读取响应体导致慢/内存占用 | 健康探测卡住 | 16 KiB 上限 + 3s 超时；`/v1/health` 仅数百字节 |
| `stderrTail` 环形缓冲内存 | 每子进程上限 8 KiB（仅 ManagedService，最多 4 个子进程 = 32 KiB） | 上限硬编码，字符串 `slice` 维持 |
| 日志泄漏 `EFFECTS_RUNTIME_TOKEN` | token 进日志/工单 | `lastProbe` 白名单字段、不记录请求头；`health()` 的 fetch 头不进日志；测试 AC-7 断言 |
| `Logger.raw` 绕过级别过滤 | 可能误用于业务日志 | 仅作为 `effectsService` 诊断出口并有注释；单测固定其「不过滤、不进 error.log」语义 |
| 现有测试/脚本匹配旧日志文案 | 回归 | 保留 `effects did not become healthy within Ns (url)` 前缀与 `Effects unavailable:` warn；新增内容仅作后缀 |
| worker 校验期间 stderr 输出频率 | 略微增加 stderr 写入 | 5 秒一次（可 `EFFECTS_VERIFY_PROGRESS_MS` 调整）；`mirrorStderr` 会进 error.log，单行 JSON 很小 |
| dev 启动器不再等 effects | 开发时立刻开编辑器可能特效暂不可用 | 与打包态一致的后端 5s 恢复；dev 日志继续实时 tee stderr |
| `effects-acceptance.js` 的 junit 清单遗漏新测试文件 | 验收报告漏跑 | 变更计划第 11 项显式加入 `desktop/main/processManager.health.test.js`；**不要**加入脚本式 `test-logger.js`（`node --test` 会得到 0 用例）；运行 `node desktop/scripts/effects-acceptance.js` 对应 desktop 场景确认 |
| `README.md` 日志表缺 `effects.log` 行（现状就没有） | 排查时仍找不到诊断块所在文件 | 变更计划第 12 项明确要求在日志表新增 `effects.log` 行并写排查指引 |

---

## 评审结论（Review Verdict）

**有条件通过**（approved with conditions）。

- 无 P0 遗留；12 项 P1（R-01 ~ R-12）已全部在正文对应位置修复，文档版本标记为 **v2**。
- 评审确认的方向与边界：并行启动 + phase 状态机 + `probeHttp`/`stderrTail` 诊断 + worker 校验期 stderr 里程碑，均与当前代码（`desktop/main/*`、`desktop/scripts/dev.js`、`effects-runtime/src/server.ts`）及 `CLAUDE.md` 的特效约定一致；不碰 `src/**`、`backend-services/**`、`effects-runtime/src/protocol.ts`、`desktop/main/backendService.js`，不改变 `/v1/health` 协议与校验门禁，范围合适，无过度设计。

### 汇入实现阶段必须满足的条件
1. `probeHttp.ok` 保持 `200 <= statusCode < 400`（与旧 `httpOk` 等价），`httpOk` 原样转发 `(url, timeoutMs, headers)` 三个参数；effects 的 `isHealthy` 必须要求 `body.ready === true`。
2. `effectsService` 的 `healthProbe` / `tick` 只在 HTTP 2xx 且 `ready === true` 时判为恢复；`degraded` 阶段非 `restartRequired` 的失败不得触发 `restart()`；`close()` 必须把 `phase` 置为 `'closing'` 且后续不写日志。
3. `SafeProbe` 采用 §4.2 的平铺形状（无嵌套 `body`）；`writeDiagnostics` 对无 `diagnostics` 的 error（spawn 失败、`stop()` 抛错）走兜底并 `try/catch` 永不抛；输出不得含 `runtimeToken` / `Authorization` / `healthHeaders`。
4. 调用点 `index.js` 与 `dev.js` 一律 `void supervisor.start()`、不得 `await`；`start()` 永不 reject。
5. `createEffectsSupervisor` 暴露 `serviceFactory` 与 `healthProbe` 两个测试注入点；`effectsService.test.js` 新增用例不碰真实网络、不真等 30s。
6. 测试运行方式按 AC-8：`node:test` 文件走 `node --test`，脚本式 `processManager.spawn-error.test.js` / `test-logger.js` 走 `node` 直接执行或 `npm --prefix desktop run test:logger`；`effects-acceptance.js` 只追加 `processManager.health.test.js`；`manifestGate.test.mjs` 运行前先 `npm --prefix effects-runtime run build`。
7. `desktop/README.md` 的日志表必须新增 `effects.log` 行并写排查指引（`lastProbe` / `stderrTail`）。
8. AC-2 的实机验证记录（`process.log` 中 `starting effects` 与 `starting backend` 间隔 < 1s）在实现节点写入同目录 `acceptance.md`。

### 建议（不阻塞）
- 采纳 P2 建议项的 `Logger.raw` category 校验、`starting` 阶段 `onUnexpectedExit` 与在途 `waitHealthy` 并发时的 generation 计数、默认 `healthProbe` 复用 `probeHttp` 的统一。
