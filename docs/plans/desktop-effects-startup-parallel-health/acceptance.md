# 桌面端 Effects 并行启动与可诊断健康检查 — 实现验收记录

> 方案文档：`spec.md`（v2）
> 实施日期：2026-12-17
> 说明：本节点只做源码落地与自动化验证，未运行 Electron 桌面实机（AC-2 的实机时间线留待发布前人工补验，见下）。

## 变更文件（与 spec §3 一一对应）

| # | 文件 | 状态 |
|---|---|---|
| 1 | `desktop/main/processManager.js` | `probeHttp` 导出、`httpOk` 兼容包装、stderr 尾部环形缓冲、`lastProbe` / `attempts` / 诊断超时错误 |
| 2 | `desktop/main/logger.js` | 新增 `Logger.raw(category, text)`（校验 category，无级别过滤、不镜像 error.log） |
| 3 | `desktop/main/effectsService.js` | phase 状态机、非阻塞 `start()`、`isHealthy` 要求 `ready === true`、`writeDiagnostics` 写 `effects.log`、`serviceFactory` / `healthProbe` 注入点 |
| 4 | `desktop/main/index.js` | 去 `await state.effects.start()`，改 `void`，加 `starting effects in parallel (non-blocking)` 日志 |
| 5 | `desktop/scripts/dev.js` | `void effectsService.start()`，不再 await |
| 6 | `effects-runtime/src/server.ts` | payload 校验 started / progress / verified 里程碑 + `listening` 行；`verifyManifest` 增加可选 `onProgress` |
| 7 | `desktop/main/effectsService.test.js` | 保留原 2 条 + 新增 8 条注入式单测 |
| 8 | `desktop/main/processManager.health.test.js` | 新建，10 条真实本地 HTTP server 单测 |
| 9 | `desktop/scripts/test-logger.js` | 新增 `Logger.raw` 三条断言（共 12 项 PASS） |
| 10 | `effects-runtime/tests/manifestGate.test.mjs` | 断言 started / failed(stage/path)；新增 `startup_verification_milestones_reach_stderr` |
| 11 | `desktop/scripts/effects-acceptance.js` | `desktop-tests` 清单追加 `desktop/main/processManager.health.test.js` |
| 12 | `desktop/README.md` | 日志表新增 `effects.log` 行 + 排查指引 + 「Effects 与后端/前端并行启动」说明 |

## 自动化验证结果

| AC | 命令 | 结果 |
|---|---|---|
| AC-1 / AC-5 / AC-6 / AC-7 | `node --test desktop/main/effectsService.test.js` | 10 项通过（`start_returns_before_health_settles`、`timeout_writes_diagnostics_into_effects_log`、`degraded_phase_does_not_restart_verifying_worker`、`ready_phase_restarts_on_health_loss`、`close_during_starting_suppresses_warnings`、`descriptor_requires_ready_true` 等） |
| AC-3 | `node --test desktop/main/processManager.health.test.js` | 10 项通过（`probeHttp` 200 body / 3xx ok / 连接错误 / headers 不泄漏 / 32 KiB 截断；`ready:false` 超时含 `stage=missing path=runtime/payload.bin`；`stderrTail` ≤8192） |
| AC-8 | `node --test desktop/main/effectsService.test.js desktop/main/processManager.health.test.js desktop/main/backendService.test.js` | 23 项通过 |
| AC-8 | `node desktop/main/processManager.spawn-error.test.js` | 通过（脚本式） |
| AC-8 | `npm --prefix desktop run test:logger` | 12 项 PASS |
| AC-4 | `npm --prefix effects-runtime run build` → `node --test effects-runtime/tests/manifestGate.test.mjs` | 4 项通过（含 started / verified / listening 里程碑断言） |
| — | `npm --prefix effects-runtime run type-check` | 通过（tsc 0 错误） |

## AC-2 实机验证（待人工补做）

本节点未启动 Electron 窗口，因此 `process.log` 中 `starting effects` 与
`starting backend` 的实际间隔需在发布前人工冒烟确认。预期：

```
[..] [INFO] [process] starting effects in parallel (non-blocking)
[..] [INFO] [process] starting effects: ...\resources\effects\runtime\server.js
[..] [INFO] [process] starting backend: ...\python.exe ...
```

判据：两行（`starting effects` 与 `starting backend`）在 `process.log` 中时间差 < 1s；
若 effects 健康探测超时，`effects.log` 应出现
`[effects] health check failed (trigger=startup-health-timeout, ...)`、
`[effects] lastProbe={...}`、`[effects] stderrTail (last 8192 bytes):` 诊断块。
