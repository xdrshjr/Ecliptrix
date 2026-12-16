# Agent AbortSignal 监听器泄漏（MaxListenersExceededWarning）修复设计

- 版本：**v2**（评审修订版：见文首「评审记录」与文末「评审结论」）
- 状态：待实现（design-only 交付；本节点只产出设计，不修改任何源代码）
- 目录：`docs/plans/agent-abort-signal-listener-leak/`
- 共享黑板定位：`plan/current = {path: "docs/plans/agent-abort-signal-listener-leak", slug: "agent-abort-signal-listener-leak", doc: "spec.md", deliverable: "docs/plans/agent-abort-signal-listener-leak/spec.md"}`
- 关联代码：`src/lib/video-editing-agent/`（Agent 主体与工具）、`src/app/api/video-editing-agent/chat/route.ts`（每回合信号源）、`src/lib/server/researchRunClient.ts`

---

## 评审记录（Review Notes）

评审对象：本设计 v1（2026-12-16）。评审方法：逐节对照源码、`node_modules` 内第三方 SDK 实现、Electron Node 20.18.3 / Node 22.18.0 双运行时实测与 `CLAUDE.md` 约定。结论：**无 P0**；**5 条 P1 已在 v2 正文直接修订**；**6 条 P2 记录在案**（不阻塞实现）。

### P0（0 条）

无。

### P1（5 条，均已在 v2 修正）

| ID | 维度 | 位置 | 问题 | v2 处理 |
|---|---|---|---|---|
| RV-01 | 可行性（测试环境） | §7.1 | `vitest.config.ts:27` 默认 `environment: 'jsdom'`；jsdom 的 `AbortSignal` 是 jsdom 自己的实现，`node:events.getEventListeners()` 对它抛 `ERR_INVALID_ARG_TYPE: ... Received an instance of AbortSignal`（已实测）。原计划在 `coverTools.test.ts` / `sseStreamManager.timeout.test.ts` 等默认 jsdom 套件里直接断言 `getEventListeners(shared,'abort')` 会失败。 | §7.1 改为：一切 `getEventListeners` 断言只放 `// @vitest-environment node` 文件（新文件已标注）；需改的 jsdom 套件要么先加 `// @vitest-environment node` 并验证整文件仍全绿，要么把监听计数断言搬进 `abortSignalListenerLeak.test.ts`。 |
| RV-02 | 完整性（测试有效性） | §7.1 T2/T3 | Node 22.18.0 的 `AbortSignal` `getMaxListeners() === 0`（不受上限约束，13 个监听也不告警）；Electron Node 20.18.3 才是 10 并打 `11 abort listeners added to [AbortSignal]`（均实测）。T2/T3 的「捕获不到警告」断言在开发机 Node 22 上恒真、证明力为零。 | §7.1 T2 主断言改为 `getEventListeners(shared,'abort').length === 0`；T3 对照在测试内 `setMaxListeners(10, shared)` 还原 Node 20 阈值（实测 Node 22 可复现 `[AbortSignal]` 文案），或仅在 Electron Node 20 下运行，并注明平台相关。 |
| RV-03 | 完整性（回退路径） | §3.3 / §5 / §8 R2 | `combineSignals` 回退（无 `AbortSignal.any`）只在 abort 时清源监听；正常完成后监听仍挂在共享源上——在旧运行时（Node < 20.3）与原 bug 形状相同，与「请求结束后监听为 0」的验收口径冲突。 | `perRequestSignal(source, cleanups?)` / `withIsolatedSignal(options, cleanups?)` 增加可选清理槽；回退时把 `removeEventListener` 推入调用方给的 `cleanups`（`agent.ts` 传 `toolContext.turnCleanups`），主路径（有 `AbortSignal.any`）不 push。§2 实测表与 §9 不变量补「支持运行时均具备 `AbortSignal.any`（已实测 Electron 20.18.3 / Node 22.18.0 / Vitest jsdom）」，新增 T0 能力断言与 T9 回退分支用例。 |
| RV-04 | 一致性（清理所有权） | §3.4.2 | `deriveMemberContext`（`crewTools.ts:63-79`）用 `{ ...parent }` 展开，会把 `turnCleanups` 数组**按引用**复制给成员。成员 `run()` 的 finally 执行 `runTurnCleanups` 会同时清掉父回合登记项（或父回合 finally 误清成员项），清理所有权不明确。 | §3.4.2 明确：`CrewMemberRun` 自持 `private readonly turnCleanups: Array<() => void> = []`，`deriveMemberContext` 显式写 `turnCleanups: []`（新数组，不继承父数组）；成员 `run()` 的 finally 只清自己的数组。父回合 `turnCleanups` 只由 chat 路由 finally 清理。 |
| RV-05 | 完整性（顺序未决） | §3.4.8 / R4 | v1 对 `runTurnCleanups` 与 `researchRun.close()` 的先后自相矛盾（正文写「放在 close 之前」，R4 又说「若担心可改到之后」）。 | 定死：`runTurnCleanups(refs.toolContext)` 放在 `researchRun.close()` **之前**，紧挨着执行。理由：cleanup 只摘本地 `abort` 监听，不撤销已经触发的 `triggerAbort` 状态机；`ResearchRunClient.close()` 自身也在关闭时摘自己的监听，两者互不依赖；若 `refs.toolContext` 为 `null`（思考阶段就 abort）`runTurnCleanups(null)` 安全跳过。R4 同步改为「已决策」。 |

### P2（6 条，记录在案，不阻塞）

| ID | 维度 | 位置 | 说明 | 建议 |
|---|---|---|---|---|
| RV-06 | 一致性 | §3.4.5 | `toolFetch` 里 `callerSignal` 与 `context.abortSignal` 常为同一对象（`toolkitAdapter.ts:225/321`、`visionAdapter.ts:293` 把 `context.abortSignal` 当 `callerSignal` 再传入），`signals` 数组会含重复项。`AbortSignal.any` 对重复项无害，但回退分支会给同一对象挂两份监听。 | `combineSignals` 先按引用去重（`Array.from(new Set(signals))`）。 |
| RV-07 | 完整性 | §8 R6 | pi-ai 的 `providers/google-gemini-cli.js:189` `sleep()` 的 `addEventListener('abort', …)` 无移除（潜在第三方泄漏）。本项目 `resolveModelFormat`（`src/lib/video-editing-agent/modelFormat.ts`）只产出 `openai-completions` / `anthropic-messages`，该 provider 不可达。 | 在 R6 注明已核对范围与不可达性；若未来接入 gemini-cli provider 需复查。 |
| RV-08 | 一致性 | §3.4.8 | `chat/route.ts:534` 的 `thinkingCombinedSignal` 手工 `AbortSignal.any` 与 `createCrewMember.anySignal` 各写一份，形态与新 `combineSignals` 重复（无泄漏问题）。 | 可选：实现时顺手改用 `combineSignals`；非必须。 |
| RV-09 | 完整性 | §3.3 | `withIsolatedSignal` 契约「`options.signal` 为 `undefined` 时不添加 signal 键」需写死实现方式，避免写成 `{ ...options, signal: undefined }` 反而新增键。 | 实现为：`options.signal === undefined` 时原样 `{ ...options }` 返回；否则 `{ ...options, signal: perRequestSignal(options.signal, cleanups) }`。 |
| RV-10 | 一致性（语义变更） | §3.4.3 | `trackAbortListener` 在 `signal.aborted` 已为真时「立即调用 fn」，旧代码 `addEventListener` 不会再触发。对 `coverTools` 而言这是更好的行为（已 abort 的回合立即取消 queued 任务），但属于可观察语义差异。 | §7.1 T5 已覆盖「只调用一次、无监听残留」；实现节点不要改成「静默忽略」。 |
| RV-11 | 可行性（测试） | §7.1 T8 | `toolFetch` 默认 `timeout: 30_000`，T8 连跑 15 次会在 node 环境里留下 15 个未到期定时器（`AbortSignal.timeout`），可能拖住测试进程/句柄。 | T8 显式传 `timeout: 10`（或 fake timers），并在结束时清理。 |
| RV-12 | 文档 | §9 #5 | §9 不变量第 5 条只描述 Subtask #0 的状态。 | v2 改为：Subtask #0 只新建 `spec.md`；本次评审节点仅修订 `spec.md`，均未改源码；`CLAUDE.md` 仍为可选。 |

核对过的其他候选点（不构成问题）：`effectApplyReceipts.ts:54-56`（cleanup 成对 remove）、`summarizeConversation.ts:99/113`（finally remove）、`streamLlmChat.ts:177/325`（finally remove）、`createCrewMember.ts:226-227`（dispose 成对）、`openai/client.js:387-413` 与 `@anthropic-ai/sdk/client.js:334-366` 确实只 `clearTimeout` 不 `removeEventListener`（与 v1 §2 一致）。

---

## 1. 概述（Overview）

问题现象：Electron 桌面端的 Next.js 前端进程（`ELECTRON_RUN_AS_NODE=1`，Node 20.18.3）在 stderr 打出
`MaxListenersExceededWarning: Possible EventTarget memory leak detected. 11 abort listeners added to [AbortSignal]. MaxListeners is 10.`。
触发时机稳定出现在「同一回合内第 11 个以上的工具调用轮次之后」（2026-12-16T17:36:29.682Z；2026-12-04T09:31:42 / 10:38:28 亦复现）。
这是 Node 对同一 `EventTarget` 上 `abort` 监听器超过 10 个的泄漏告警：某个**每回合共享的长生命周期 `AbortSignal`** 被逐个请求反复
`addEventListener('abort', …)`，请求正常结束后却没有成对移除，监听器连同闭包（请求体、消息历史等）一起被钉在该信号上，
直到回合被 abort 或进程退出。

本设计给出经**实测复现确认**的根因链，而不是仅凭候选清单猜测：

1. **直接触发点（第三方 SDK + 共享信号）**：`agent.ts` 的 `streamFn` 把 pi-agent-core 每回合的
   `agent.abortController.signal` 原样经 `{...options}` 传给 `@mariozechner/pi-ai` 的 `streamSimple`；
   pi-ai 又把它原样交给 `openai`（6.26.0）或 `@anthropic-ai/sdk`（0.73.0）的 SDK 客户端。
   这两个 SDK 的 `client.js::fetchWithTimeout()` 每次请求都会执行
   `signal.addEventListener('abort', abort, { once: true })`，但 **`finally` 里只 `clearTimeout`，从不 `removeEventListener`**
   （openai/client.js:387-413、@anthropic-ai/sdk/client.js:334-366 均无对应 remove）。`{ once: true }` 只在真正 abort 时才移除，
   回合正常结束时监听器一直挂在 `agent.abortController.signal` 上；**每进行一次模型调用（约等于每个工具调用轮次）就 +1 个**，
   第 11 次模型调用即触发 `11 abort listeners added to [AbortSignal]`，与日志时间点精确吻合。
2. **静默泄漏点（Node `undici` fetch）**：任何 `fetch(url, { signal: 共享信号 })` 同样在共享信号上挂监听且不主动移除
   （实测同一共享 `AbortSignal` 连续 12 次 `fetch` 后残留 12 个监听器）。当前 `toolFetch` 因为用 `AbortSignal.any([...])`
   派生信号而幸免（派生信号上的监听随请求对象一起 GC，共享源上监听数为 0——已实测），但仍存在直传共享信号/手写回退分支的风险。
3. **自有代码未配对点**：`tools/coverTools.ts:232` 在 queued 任务上挂 `abort` 监听、`once` 只在 abort 时移除，正常结束后永远残留；
   `SSEStreamManager.ts:132-144` 的 `delay()` 在定时器正常到点时没有摘掉 `abort` 监听；
   `crew/createCrewMember.ts:133` 挂在成员信号上的 `abort` 监听从未 dispose；`researchRunClient.ts:32` 挂的信号监听在 `close()` 时也未移除。

本设计的目标：**让每一个 `abort` 监听只挂在「请求级短命信号」上，或显式登记、在回合结束时成对移除**，从而在完整跑一轮 >10 次工具调用的
Agent 会话后，stderr 不再出现该警告，并且共享信号上的监听在请求结束后为 0。**明确禁止**用 `events.setMaxListeners()` 调高上限
掩盖症状——那只会把泄漏藏起来、让闭包继续泄漏内存。

---

## 2. 实测证据（Evidence，供评审复核）

运行环境对齐生产：Windows 上 `desktop/node_modules/electron/dist/electron.exe`（`ELECTRON_RUN_AS_NODE=1`，Node **20.18.3**，
就是 `desktop/main/frontendService.js` 启动 Next 服务的方式）与宿主 Node **22.18.0** 双跑：

| 探针 | Node 22.18.0 | Electron Node 20.18.3 |
|---|---|---|
| 同一共享 `AbortSignal` 连续 `fetch` ×15 | 共享信号残留 15 个 abort 监听器 | 残留 12 个（×12），**不触发** MaxListeners 警告（undici 内部路径不检查上限） |
| `AbortSignal.any([共享, timeout])` + `fetch` ×15 | 共享信号残留 **0** | 共享信号残留 **0** |
| `openai` SDK `chat.completions.create` ×12 + 共享信号 | 共享信号残留 12 | 共享信号残留 12，**触发** `11 abort listeners added to [AbortSignal]` |
| `@anthropic-ai/sdk` `messages.create` ×12 + 共享信号 | 累计残留（45 为 15+15+15 场景） | 同左 |
| **`pi-ai streamSimple` ×12 + 共享信号（与 `agent.ts:307` 同路径）** | 共享信号残留 12（文案为 `EventTarget`） | 共享信号残留 12，**精确复现原日志**：`11 abort listeners added to [AbortSignal]. MaxListeners is 10` |
| 修复形状：每次调用 `AbortSignal.any([共享])` 派生后再传给 SDK ×12 | 共享信号残留 **0**，无警告，**abort 仍能传播**（派生信号触发） | 同左 |

关键结论：
- 日志里 `[AbortSignal]` 这一措辞是 Node 20 的文案（Node 22 打的是 `EventTarget`），**证明来源就是桌面端以
  `ELECTRON_RUN_AS_NODE` 起来的 Next 前端进程**，与 `frontend:stderr` 前缀一致。
- 第 11 个监听器来自**每次模型调用**（SDK `fetchWithTimeout`），不是来自工具自身的 `toolFetch`（它已用 `AbortSignal.any` 隔离）。
  一次模型调用恰好对应一个工具调用轮次，所以日志表现为「第 11 个工具调用后」。
- `AbortSignal.any([共享])` 派生出的信号：对共享源不增加任何监听（0），且 abort 仍能沿派生链向下传播——这是修复形状的核心依据，
  已双运行时验证。

---

## 3. 技术设计（Technical design）

### 3.1 根因路径

```text
chat/route.ts 每回合创建 toolAbort = new AbortController()
  ├─ toolContext.abortSignal = toolAbort.signal            （共享长命信号 A，整回合存活）
  └─ agent.prompt(...)
       └─ pi-agent-core: this.abortController = new AbortController()   （每 prompt 共享长命信号 B）
            └─ agentLoop(..., signal=B)
                 ├─ streamAssistantResponse → streamFn(model, context, { ...options, signal: B })
                 │    └─ agent.ts:307 streamSimple(currentModel, budget.context, { ...options, maxTokens })
                 │         └─ pi-ai → openai SDK / @anthropic-ai/sdk
                 │              └─ fetchWithTimeout: B.addEventListener('abort', abort, { once: true })  ❌ 永不 remove
                 │                   → 第 11 次模型调用 → MaxListenersExceededWarning（11 abort listeners on [AbortSignal]）
                 └─ tool.execute(id, params, signal=B)
                      ├─ toolFetch → AbortSignal.any([timeout, caller?, toolContext.abortSignal?])  ✅ 监听落在派生信号
                      ├─ coverTools.ts:232: toolContext.abortSignal.addEventListener('abort', …)     ❌ 正常结束不摘
                      └─ 其他自建 addEventListener('abort', …) 逐个排查
```

### 3.2 修复原则

1. **请求级派生信号**：任何第三方 SDK / `fetch` 调用都不得直接拿到长生命周期共享信号。新增统一工具
   `perRequestSignal(source)`：返回 `AbortSignal.any([source])`（运行时不支持时回退到带清理的手工 relay）。派生信号是短命的——
   SDK / undici 往它上面挂的监听随请求对象一起回收，共享源上的监听恒为 0；abort 仍能沿链传播（已实测）。
2. **自有监听显式登记、回合结束统一释放**：`coverTools` 这类「工具早返回、监听须跨工具生命周期存活到回合结束」的场景，
   监听必须登记到 `ToolContext.turnCleanups`，由 chat 路由 `finally` 统一 dispose。
3. **修补自建的不配对点**：`SSEStreamManager.delay()`、`createCrewMember` 的构造函数监听、`researchRunClient` 构造监听、
   `apiHelper.toolFetch` 的旧运行时回退分支，都要在正常完成路径上 `removeEventListener`。
4. **不提高上限**：禁止 `events.setMaxListeners(...)`，不新增任何依赖。

### 3.3 新增公共模块 `src/lib/video-editing-agent/abortSignals.ts`

提供 6 个纯函数（无 `server-only` 依赖、无 I/O，可被 route / tools / crew 共享，也可直接单测）：

```ts
/** 组合信号：支持 AbortSignal.any 时直接用（对源信号零监听残留）；否则手工 relay 并在触发时清理监听。
 *  先按引用去重（RV-06）：AbortSignal.any 对重复项无害，但回退分支不能给同一对象挂两份监听。
 *  `cleanups`（RV-03）：回退分支里把每个源监听器的 removeEventListener 推入此数组，供调用方在回合/成员结束时
 *  统一移除；主路径（有 AbortSignal.any）不 push 任何东西。 */
export function combineSignals(
  signals: readonly AbortSignal[],
  cleanups?: Array<() => void>,
): AbortSignal
// - signals 去重后为空 → 返回一个永不 abort 的新 controller.signal
// - 'any' in AbortSignal → (AbortSignal as any).any(unique)   （实测对 source 监听数为 0）
// - 回退：relay = new AbortController(); 对每个 s：已 abort 则立即 relay.abort() 并 break；
//   否则 s.addEventListener('abort', onAbort, { once: true })；onAbort 里清掉所有监听后 relay.abort()；
//   若给了 cleanups，同时 push () => s.removeEventListener('abort', onAbort)

/** 为「一次模型/HTTP 调用」派生短命信号；源为 undefined 时返回 undefined。
 *  返回值只给这一次调用用，调用方不得缓存复用。
 *  cleanups（RV-03）：仅在 AbortSignal.any 不可用的回退运行时才会写入（推入 removeEventListener）。 */
export function perRequestSignal(
  source: AbortSignal | undefined,
  cleanups?: Array<() => void>,
): AbortSignal | undefined
// - undefined → undefined
// - 否则 combineSignals([source], cleanups)   （实测对 source 监听数为 0）

/** 给 streamSimple 一类的 options 对象做信号隔离：返回浅拷贝，signal 换成 perRequestSignal。
 *  其余字段（maxTokens / apiKey / temperature …）原样保留；options.signal 为 undefined 时不添加 signal 键。
 *  （RV-09）options.signal === undefined 时原样 { ...options } 返回，**不得**写成 { ...options, signal: undefined }
 *  那样会新增一个自有键。 */
export function withIsolatedSignal<T extends { signal?: AbortSignal }>(
  options: T,
  cleanups?: Array<() => void>,
): T
// 实现：
//   const signal = options.signal;
//   if (signal === undefined) return { ...options };
//   return { ...options, signal: perRequestSignal(signal, cleanups) as AbortSignal };

/** 在共享信号上登记一个 abort 监听，并登记一个「成对移除」的清理函数。
 *  调用方应在回合结束时统一执行 cleanups；signal 已 abort 时立即同步调用 fn（不再登记）。 */
export function trackAbortListener(
  signal: AbortSignal | undefined,
  fn: () => void,
  cleanups?: Array<() => void>,
): void

/** 可取消的延时：正常到点 resolve 时**移除** abort 监听；abort 时 clearTimeout 并 reject AbortError。
 *  从 SSEStreamManager.ts 的局部函数提升到此，供 SSEStreamManager 与单测共用。 */
export function abortableDelay(ms: number, signal?: AbortSignal): Promise<void>
// 实现要点：
//   if (signal?.aborted) return Promise.reject(new DOMException('Aborted', 'AbortError'));
//   const onAbort = () => { clearTimeout(id); reject(new DOMException('Aborted', 'AbortError')); };
//   const id = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, ms);
//   signal?.addEventListener('abort', onAbort, { once: true });
```

`cleanups` 执行策略：每个清理函数形如 `() => signal?.removeEventListener('abort', listener)`；`runTurnCleanups(context)` 逐个
`try/catch` 执行后清空数组，可重复调用（幂等）。

### 3.4 各调用点改动

#### 3.4.1 `src/lib/video-editing-agent/agent.ts`（主因修复）

当前第 286-308 行：

```ts
streamFn: (currentModel, context, options) => {
  ...
  const request = (window: number, outputCap?: number) => {
    ...
    return streamSimple(currentModel, budget.context, { ...options, maxTokens });
  };
```

改为：

```ts
return streamSimple(currentModel, budget.context,
  withIsolatedSignal({ ...options, maxTokens }, toolContext.turnCleanups));
```

`withIsolatedSignal` 把 `options.signal`（= pi-agent-core 的 `agent.abortController.signal`，每 prompt 共享）替换为
`AbortSignal.any([options.signal])`，SDK 的 `addEventListener('abort', …)` 落到派生信号上，主信号监听数恒为 0。
`retryOnContextOverflow` 的重试分支走同一个 `request(...)`，因此两处 streamSimple 调用自动一起修好。
**注意**：`options` 里其余字段（provider options、`maxTokens` 之外的调用方字段）必须原样透传；类型 `StreamFn` 的
`signal?: AbortSignal` 允许派生值。
**RV-03**：第二个参数 `toolContext.turnCleanups` 只在 `AbortSignal.any` 缺失的回退运行时才会被写入（推入源信号监听器的
`removeEventListener`），主路径不产生任何 cleanup 项；这样即使在旧运行时，回合结束时 `agent.abortController.signal` 上也不会残留监听。
`agent.ts` 构造 `toolContext` 时需初始化 `turnCleanups: []`（见 §3.4.7），因此传入的永远是数组而不是 `undefined`。

#### 3.4.2 `src/lib/video-editing-agent/crew/createCrewMember.ts`

- 第 70-78 行 `streamProvider`：改为 `streamSimple(model, budget.context, withIsolatedSignal({ ...options, maxTokens: … }))`；
  成员每 prompt 的 `abortController.signal` 同样会被 SDK 挂监听，一并隔离。
  `streamProvider` 是模块级函数、拿不到成员实例，回退运行的 cleanup 槽改为从 `CrewMemberRun` 传入（用成员自己的
  `turnCleanups`，见下条）；现网运行时均有 `AbortSignal.any`，回退槽只作兜底。
- 第 133 行 `this.signal.addEventListener('abort', () => this.agent.abort(), { once: true })`：成员结束（`run()` 的 `finally`）时
  必须移除；用 `trackAbortListener(this.signal, () => this.agent.abort(), this.turnCleanups)` 登记，`run()` 的 `finally` 里
  `runTurnCleanups({ turnCleanups: this.turnCleanups })` 执行同一套清理。
- **RV-04 清理所有权**：`CrewMemberRun` 自持 `private readonly turnCleanups: Array<() => void> = []`（新的独立数组）。
  `deriveMemberContext`（`crewTools.ts:63-79`）现在用 `{ ...parent }` 展开，会把父回合的 `turnCleanups` **按引用**复制给成员——
  必须显式改为 `turnCleanups: []`（成员私有的新数组），不得继承父数组；成员 `run()` 的 finally 只清自己的数组，
  父回合的 `turnCleanups` 只由 chat 路由 finally 清理。两侧互不干扰。
- 第 59-68 行 `anySignal`：改为调用 `combineSignals`（保留 `AbortSignal.any` 分支并补齐回退清理），删除本地重复实现。
  `combine(parent.abortSignal, own)` 的回退分支若产生源监听，可通过 `combineSignals(..., this.turnCleanups)` 纳入同一清理数组——
  注意此时 `this.turnCleanups` 需要在字段初始化顺序上先于 `this.signal` 的赋值可用（类字段初始化先于构造函数体，OK）。

#### 3.4.3 `src/lib/video-editing-agent/tools/coverTools.ts`

当前第 232-234 行：

```ts
context.abortSignal?.addEventListener('abort', () => {
  void cancelRequest(context, id);
}, { once: true });
```

改为：

```ts
trackAbortListener(context.abortSignal, () => { void cancelRequest(context, id); },
  context.turnCleanups);
```

语义保持：queued/running 任务在回合 abort 时仍会调用 `cancelRequest`；区别是正常结束后监听由 chat 路由 finally 成对移除。
若 `context.turnCleanups` 缺省（例如单测直接构造 context），`trackAbortListener` 仍登记 `once` 监听并返回清理函数，行为与旧版一致。

#### 3.4.4 `src/lib/video-editing-agent/SSEStreamManager.ts`

- 删除局部 `delay()`（第 131-144 行），改为从 `abortSignals.ts` 导入 `abortableDelay`，第 328 行调用
  `await abortableDelay(delayMs, delayController.signal)`。
- 说明：现有实现每次重试都新建 `delayController`（第 325 行），所以不会在同一信号上跨重试累积；泄漏的是「定时器正常到点后该监听仍挂在
  那个随后会被丢弃的 controller 上」——属于有界泄漏，但同样违反「请求结束即移除」的验收口径，一并修复。
- 行为保持不变：超时到点 resolve；abort 时 reject `AbortError`；`_isCancelled` 分支逻辑（第 329-332 行）不动。

#### 3.4.5 `src/lib/video-editing-agent/tools/apiHelper.ts`

- `AbortSignal.any` 分支（第 70-71 行）保持不变：派生信号隔离，实测共享源 0 监听。
- 第 72-82 行旧运行时回退分支：改为 `combineSignals(signals, cleanups)`，不再手写无清理的 `addEventListener`。
  `cleanups` 取 `context.turnCleanups`（有则传，无则一个局部数组，在 `toolFetch` 的 `finally` 里执行并清空）——
  这样在无 `AbortSignal.any` 的运行时，无论是 abort 还是正常完成，源信号上的监听都被移除（RV-03）。
  注意：`callerSignal` 与 `context.abortSignal` 常为同一对象（`toolkitAdapter.ts:225/321`、`visionAdapter.ts:293`），
  `combineSignals` 内部按引用去重（RV-06），回退分支不会给同一对象挂两份监听。
- 补充注释说明「不得把 `context.abortSignal` 直接传给 `fetch`」。

#### 3.4.6 `src/lib/server/researchRunClient.ts`

构造函数第 32 行：

```ts
options.signal?.addEventListener('abort', () => { void this.close(); }, { once: true });
```

改为保存 handler 引用，并在 `close()` 中 `removeEventListener('abort', handler)`（同时保留 `if (options.signal?.aborted) this.closed = true`
的语义）。这样每回合仅 1 个监听也不残留。

#### 3.4.7 `src/lib/video-editing-agent/types.ts`

`ToolContext` 新增可选字段：

```ts
/** 回合结束（chat 路由 finally）统一执行的清理函数（abort 监听 removeEventListener 等）。 */
turnCleanups?: Array<() => void>;
```

并在 `agent.ts` 构造 `toolContext` 时初始化 `turnCleanups: []`。

#### 3.4.8 `src/app/api/video-editing-agent/chat/route.ts`

`finally` 块（第 744-755 行）追加：

```ts
try { runTurnCleanups(refs.toolContext); } catch { /* 清理失败不阻断收尾 */ }
```

**顺序已决策（RV-05）**：`runTurnCleanups(refs.toolContext)` 放在 `researchRun.close()` **之前**，紧挨着
`await researchRun.close().catch(() => undefined);` 上一行。理由：cleanup 只摘本地 `abort` 监听，不撤销已经触发的
`triggerAbort` 状态机；`ResearchRunClient.close()` 自身也会摘自己的监听，两者互不依赖。
`refs.toolContext` 在思考阶段 abort 时为 `null`（`route.ts:469` 初值），`runTurnCleanups(null)` 必须安全跳过。
不在 `try/catch` 里也可以（`runTurnCleanups` 自身逐项 try/catch），但保留外层保护以不阻断收尾。`refs.toolContext` 为 null
时 `runTurnCleanups` 内部直接 `return`。

### 3.5 操作序列（修复后的单次模型调用）

1. `agent.prompt()` 创建 `abortController.signal`（信号 B）。
2. `streamFn` 取 `options.signal === B`，调用 `withIsolatedSignal({ ...options, maxTokens }, toolContext.turnCleanups)` →
   生成 `derived = AbortSignal.any([B])`（主路径；回退运行时 `combineSignals` 把源监听器移除函数 push 进 `turnCleanups`），SDK 拿到 `derived`。
3. SDK `fetchWithTimeout` 在 `derived` 上挂 `abort` 监听，请求结束时不摘 → 监听随 `derived` 一起被 GC；**B 上 0 新增监听**。
4. 用户点停止 / 超时：`agent.abort()` → `B.abort()` → `derived` 以原因为 AbortError 触发 → SDK 中止 fetch → pi-ai 产出 aborted 结果。
   链接行为不变。
5. 工具调用：`toolFetch` 走 `AbortSignal.any([timeout, caller?, toolContext.abortSignal?])`，同样隔离；`coverTools` 的跨工具监听
   登记到 `turnCleanups`。
6. 回合结束：chat 路由 `finally` 调 `runTurnCleanups(toolContext)` → coverTools 等已登记的监听成对 `removeEventListener`。
   此后 `toolAbort.signal` 上监听为 0。

---

## 4. 文件 / 模块变更计划（File / module change plan）

| # | 文件 | 动作 | 意图 |
|---|---|---|---|
| 1 | `src/lib/video-editing-agent/abortSignals.ts` | 新建 | `combineSignals` / `perRequestSignal` / `withIsolatedSignal` / `trackAbortListener` / `runTurnCleanups` / `abortableDelay` 统一工具 |
| 2 | `src/lib/video-editing-agent/agent.ts` | 修改 | `streamFn` 用 `withIsolatedSignal` 隔离每次模型调用的 `options.signal`；初始化 `toolContext.turnCleanups` |
| 3 | `src/lib/video-editing-agent/crew/createCrewMember.ts` | 修改 | `streamProvider` 同样隔离信号；`anySignal` 复用 `combineSignals`；第 133 行监听改为可清理 |
| 4 | `src/lib/video-editing-agent/tools/coverTools.ts` | 修改 | 第 232 行监听改用 `trackAbortListener(..., context.turnCleanups)` |
| 5 | `src/lib/video-editing-agent/SSEStreamManager.ts` | 修改 | 删除局部 `delay()`，改用 `abortableDelay`（正常到点摘监听） |
| 6 | `src/lib/video-editing-agent/tools/apiHelper.ts` | 修改 | 旧运行时回退分支改调 `combineSignals`，去掉裸 `addEventListener` |
| 7 | `src/lib/server/researchRunClient.ts` | 修改 | 构造时登记的 abort 监听在 `close()` 中移除 |
| 8 | `src/lib/video-editing-agent/types.ts` | 修改 | `ToolContext` 增加可选 `turnCleanups?: Array<() => void>` |
| 9 | `src/app/api/video-editing-agent/chat/route.ts` | 修改 | 回合 `finally` 中 `runTurnCleanups(refs.toolContext)` |
| 10 | `src/lib/video-editing-agent/__tests__/abortSignalListenerLeak.test.ts` | 新建 | 回归测试：共享信号监听数、警告不出现、abort 传播、清理语义（**文件首行 `// @vitest-environment node`**，RV-01） |
| 11 | `src/lib/video-editing-agent/__tests__/coverTools.test.ts` | 修改 | 新增 queued 任务监听在清理后归零、abort 时仍触发取消的用例（监听计数断言需先加 `// @vitest-environment node`，RV-01） |
| 12 | `src/lib/video-editing-agent/__tests__/sseStreamManager.timeout.test.ts` | 修改 | 新增 `abortableDelay` 正常到点后监听归零的用例（如未单独测；同样需 node env，RV-01） |
| 13 | `CLAUDE.md` | 可选（若实现节点认为值得） | 在 Agent 段补一行不变量：长生命周期 AbortSignal 不得直接交给 SDK/fetch，须派生或在 turnCleanups 登记 |
| 14 | `src/lib/video-editing-agent/crew/__tests__/createCrewMember.test.ts` | 修改 | 新增成员 `run()` 结束后成员信号监听归零的用例（已是 node env）；并验证父/成员 `turnCleanups` 独立（RV-04） |
| 15 | `src/lib/video-editing-agent/crew/crewTools.ts` | 修改 | `deriveMemberContext` 显式写 `turnCleanups: []`，避免 `{ ...parent }` 共享父数组（RV-04） |

无数据库、无 API 路由新增、无依赖新增。

---

## 5. 接口设计（Interface design）

无 REST / WebSocket / CLI 变化；涉及的是内部 TypeScript 接口：

```ts
// src/lib/video-editing-agent/abortSignals.ts
export function combineSignals(
  signals: readonly AbortSignal[],
  cleanups?: Array<() => void>,
): AbortSignal;
export function perRequestSignal(
  source: AbortSignal | undefined,
  cleanups?: Array<() => void>,
): AbortSignal | undefined;
export function withIsolatedSignal<T extends { signal?: AbortSignal }>(
  options: T,
  cleanups?: Array<() => void>,
): T;
export function trackAbortListener(
  signal: AbortSignal | undefined,
  fn: () => void,
  cleanups?: Array<() => void>,
): void;
export function runTurnCleanups(context?: { turnCleanups?: Array<() => void> } | null): void;
export function abortableDelay(ms: number, signal?: AbortSignal): Promise<void>;
```

```ts
// src/lib/video-editing-agent/types.ts（ToolContext 新增）
turnCleanups?: Array<() => void>;
```

行为契约（下游实施必须逐条满足）：
- `withIsolatedSignal(options)`：当 `options.signal` 存在时返回对象满足 `result.signal !== options.signal`，且
  `abort(options.signal) === true` 时 `result.signal.aborted === true`；`options.signal` 为 `undefined` 时不新增键。
- `withIsolatedSignal` 不得修改入参对象（返回浅拷贝）；不得丢失 `maxTokens` 等其余字段。
- `trackAbortListener`：若 `signal.aborted` 为真，立即调用 `fn()` 且不登记、不向 `cleanups` 添加项；
  否则注册 `{ once: true }` 并把移除函数 push 进 `cleanups`（若给出）。
- `runTurnCleanups`：按逆序或正序均可执行全部清理（实现取遍历执行），每项 `try/catch`，最后 `cleanups.length = 0`；可重复调用。
- `abortableDelay`：正常到点 resolve 后 `getEventListeners(signal, 'abort').length` 必须回落（净 0）；
  abort 时 reject `DOMException('Aborted', 'AbortError')`；`signal.aborted` 已为真时立即 reject。
- `combineSignals`：传入 `[]`（去重后为空）返回一个永不 abort 的 signal；`'any' in AbortSignal` 时委托 `AbortSignal.any`
  （行为、错误原因保持一致）。传入的 `signals` 先按引用去重（`Array.from(new Set(signals))`）。
  给出 `cleanups` 且走回退分支时，每个源信号监听器的 remove 函数被 push 进 `cleanups`；主路径不 push。
- `perRequestSignal(source, cleanups)` / `withIsolatedSignal(options, cleanups)`：透传 `cleanups` 给 `combineSignals`；
  `options.signal === undefined` 时返回 `{ ...options }`，**不得**新增值为 `undefined` 的 `signal` 键。
- `runTurnCleanups(null | undefined | {})` 安全返回；不抛异常。

---

## 6. 数据模型（Data model）

无数据库表变更、无持久化字段。内存形状仅新增 `ToolContext.turnCleanups?: Array<() => void>`（每回合新建，回合结束清空后随
`toolContext` 一起回收；不跨请求共享、不序列化进 SSE 事件、不出现在工具结果 JSON 中）。

依赖的运行时能力（已实测于 Node 20.18.3 / 22.18.0）：
- `AbortSignal.any(signals)`：Node 20.18 存在；对源信号不累积监听；abort 可传播。
- `node:events` 的 `getEventListeners(target, 'abort')`：**仅测试文件**用于断言监听数量，不得出现在生产代码。
  （当前 `src/` 中已确认无引用。）

---

## 7. 测试与验收标准（Testing & acceptance criteria）

### 7.1 自动化测试

**测试环境硬约束（RV-01）**：仓库 `vitest.config.ts:27` 默认 `environment: 'jsdom'`；jsdom 的 `AbortSignal` 是 jsdom 自己的实现，
`node:events.getEventListeners()` 对它抛 `ERR_INVALID_ARG_TYPE`（已实测）。因此：

- 任何使用 `getEventListeners` 的测试文件**必须**在文件首行（注释）声明 `// @vitest-environment node`。
- `coverTools.test.ts`、`sseStreamManager.timeout.test.ts`、`createCrewMember.test.ts` 的监听计数断言：若留在原文件，
  必须先在文件首行加 `// @vitest-environment node` 并跑整文件确认仍全绿（`coverTools.test.ts` 不依赖 `document`/`window`；
  `sseStreamManager.timeout.test.ts` 也不依赖 jsdom 全局）；否则把监听计数断言搬入 `abortSignalListenerLeak.test.ts`（node env）。
- 不要用 `AbortSignal` 做 jsdom 环境下的监听计数断言。

1. **`abortSignalListenerLeak.test.ts`**（文件首行 `// @vitest-environment node`）
   - `T0 运行时能力守卫`：断言 `'any' in AbortSignal` 为真（本仓库支持的运行时：Electron Node 20.18.3 / Node 22.18.0 / Vitest jsdom 均已实测有 `AbortSignal.any`）；
     否则回退用例 T9 必须跑。
   - `T1 perRequestSignal 零残留`：对同一 `AbortController.signal` 连续生成 20 个 `perRequestSignal`，断言
     `getEventListeners(shared.signal, 'abort').length === 0`；再 `shared.abort()`，断言已生成的派生信号 `aborted === true`
     （传播保留）。
   - `T2 修复形状对 SDK 监听器免疫`：用 stub 代替 SDK 行为——`fakeSdkCall(signal)` 执行
     `signal.addEventListener('abort', () => {}, { once: true })`（模拟 openai/anthropic SDK 不摘的行为），
     对共享信号循环 15 次 `withIsolatedSignal({ signal: shared.signal })` 并调用 `fakeSdkCall(result.signal)`；
     主断言：`getEventListeners(shared.signal, 'abort').length === 0`。
     （RV-02）Node 22.18.0 的 `AbortSignal` `getMaxListeners() === 0`，不会因 13 个监听打 `MaxListenersExceededWarning`，
     所以「捕获不到警告」在 Node 22 上恒真、不能作为唯一断言；警告断言只在 Electron Node 20.18.3 下附加验证（见手工验收 §7.2）。
   - `T3 对照：不隔离会触发警告`（可选守护，**平台相关**）：同一循环直接把 `shared.signal` 交给 `fakeSdkCall` 15 次；
     在 Node 22 上先 `setMaxListeners(10, shared.signal)`（实测可复现 `[AbortSignal]` 文案的 `MaxListenersExceededWarning`）
     再观察 `process.on('warning')`；在 Electron Node 20.18.3 下默认 10 即可复现。用 try/finally 还原 warning 监听与 maxListeners。
   - `T4 trackAbortListener 成对移除`：登记 15 个监听并收集 cleanups → 监听数 15（用独立信号并包 `setMaxListeners(20, ...)` 或先挂 warning 监听防噪）；
     `runTurnCleanups(ctx)` 后监听数 0；重复调用无异常；`runTurnCleanups(null)` 安全。
   - `T5 trackAbortListener 已 aborted 立即调用`：`AbortSignal.abort()` 上调用 → `fn` 同步被调用一次、无监听残留。
   - `T6 abortableDelay 正常到点后移除监听`：vi.useFakeTimers；`const p = abortableDelay(50, c.signal)`；推进 50ms；
     `await p` 成功；断言 `getEventListeners(c.signal, 'abort').length === 0`；随后 `c.abort()` 不引起未处理拒绝。
   - `T7 abortableDelay abort 时拒绝`：推进前 `c.abort()` → `await expect(p).rejects.toMatchObject({ name: 'AbortError' })`。
   - `T8 toolFetch 不把共享信号直接交给 fetch`：mock 全局 fetch，连续调用 `toolFetch(context, '/x', { timeout: 10, retry: false })` 15 次
     （**RV-11**：显式传小 `timeout` 防止 `AbortSignal.timeout(30_000)` 留下长定时器拖住测试进程）；
     断言每次传给 `fetch` 的 `init.signal !== context.abortSignal`，且 `getEventListeners(context.abortSignal, 'abort').length === 0`。
   - `T9 回退分支清理（RV-03）`：临时 `delete (AbortSignal as any).any`（try/finally 还原），
     调用 `combineSignals([shared], cleanups)` / `withIsolatedSignal({ maxTokens: 1, signal: shared }, cleanups)` 15 次，
     断言 `getEventListeners(shared, 'abort').length === 15`（回退分支会挂监听），执行 `runTurnCleanups({ turnCleanups: cleanups })` 后为 0；
     且 `abort(shared)` 仍能传播到派生 relay 信号。
2. **`coverTools.test.ts`**：`create_video_cover`（AI/mixed，模拟 job=queued）连续执行 12 次后，
   `getEventListeners(shared.signal, 'abort').length === 12`（或 ≤12，视每次是否登记一个）→ 调 `runTurnCleanups(context)` 后为 0；
   单独用例确认 abort 后 `cancelRequest` 仍被调用（保持原行为）。
   **注意**：断言监听计数需文件首行 `// @vitest-environment node`（见上「测试环境硬约束」）；不加则把这些断言搬到 `abortSignalListenerLeak.test.ts`。
3. **`createCrewMember.test.ts`**（已是 `// @vitest-environment node`）：成员 `run()` 结束后成员信号
   `getEventListeners(memberSignal, 'abort').length === 0`；并验证父回合 `turnCleanups` 不受成员 `run()` 影响（RV-04：
   成员与父回合各自持有独立 `turnCleanups` 数组）。
4. **`sseStreamManager.timeout.test.ts`**：保留现有超时/重试用例全绿；新增 `abortableDelay` 正常到点后监听归零断言（或并入 T6）。
   若加监听计数断言，文件首行补 `// @vitest-environment node` 并跑整文件确认全绿，否则并入 T6。
5. **门禁命令**（实施节点执行）：
   - `npx vitest run src/lib/video-editing-agent`（相关套件全绿）
   - `npm run type-check`
   - `npm run lint`

### 7.2 手工验收（对应任务 Acceptance criteria）

- 在桌面端（或 `ELECTRON_RUN_AS_NODE` 相当于 Node 20.18 的前端进程）完整跑一轮包含 **>10 次工具调用**的 Agent 会话。
- 检查 `desktop/logs/frontend.log`、对应 `error.log`、stderr：**不得再出现**
  `MaxListenersExceededWarning: Possible EventTarget memory leak detected. 11 abort listeners added to [AbortSignal]`。
- 运行中/结束后（可用临时插桩 `process.on('warning')` 或复跑 §2 的探针脚本方式）确认：
  回合结束后 `toolAbort.signal` 与 `agent.abortController.signal` 上 `abort` 监听数为 0；用户点“停止”仍能即时中断在途模型调用与工具请求（回归）。
- 对照验收：`coverTools` 触发的取消在 abort 时仍然生效（`cancelRequest` 被调用）。

---

## 8. 风险与缓解（Risks & mitigations）

| # | 风险 | 缓解 |
|---|---|---|
| R1 | `withIsolatedSignal` 改变了传给 SDK 的信号对象，若某些 SDK 代码用 `signal === 原对象` 做身份判断会失效 | SDK（openai/anthropic/pi-ai）只读 `.aborted` 与 `addEventListener/removeEventListener`，不比较身份；已实测 `AbortSignal.any` 派生信号下 abort 传播与流正常结束均正常。测试 T1/T2 覆盖。 |
| R2 | 某些环境（jsdom/vitest 或极旧浏览器）没有 `AbortSignal.any` 或 `AbortSignal.timeout` | `combineSignals` 保留 `'any' in AbortSignal` 特性检测并回退到带清理的 relay；`apiHelper` 原本已有 `hasAbortSignalAny` 检测，保持同一策略。**RV-03**：回退分支同样要把源监听器移除函数经可选 `cleanups` 参数交调用方（`agent.ts` 传 `toolContext.turnCleanups`），保证旧运行时正常结束后源监听也为 0。已实测 Electron Node 20.18.3 / Node 22.18.0 / Vitest jsdom 均有 `AbortSignal.any`，回退分支仅作兜底。 |
| R3 | `AbortSignal.any` 每次模型调用新建派生信号，可能被认为有分配开销 | 每次调用一个轻量 Signal 对象，远小于一次 LLM HTTP 请求的开销；且这是 Node/浏览器标准推荐模式。已实测派生信号可被 GC（FinalizationRegistry 100/100 回收，Node 20/22 均同），源信号 0 监听。 |
| R4 | 在 `chat/route.ts` finally 调用 cleanup 的顺序若早于 `researchRun.close()` 可能影响取消确认 | **已决策（RV-05）**：`runTurnCleanups(refs.toolContext)` 明确放在 `researchRun.close()` **之前**（见 §3.4.8）。cleanup 只摘本地 `abort` 监听，不影响已触发的 `triggerAbort`；`ResearchRunClient.close()` 自身也会摘自己的监听，两者互不依赖；`refs.toolContext` 为 `null` 时 `runTurnCleanups` 安全跳过。 |
| R5 | `coverTools` 监听提前被清导致 queued 任务不再随 abort 取消 | 清理只在回合结束（finally）执行，不在工具返回时执行；覆盖用例 T-cover 断言 abort（在回合内）仍触发 `cancelRequest`。 |
| R6 | 仍有未发现的第三方/自有监听累积点（如 pi-ai 某些 provider 内部自建 listener） | §2 探针表列出已核查的 openai / anthropic / pi-ai 路径；实施后可复跑「>10 次模型调用 + 共享信号」探针脚本及端到端验收；发现新点按同一原则（派生或登记清理）处理。**RV-07 已核**：pi-ai `providers/google-gemini-cli.js:189` 的 `sleep()` 有未移除的 `addEventListener('abort', …)`，但 `resolveModelFormat` 只产出 `openai-completions` / `anthropic-messages`，该 provider 在本项目不可达；若未来接入需复查。`openai/client.js:387-413`、`@anthropic-ai/sdk/client.js:334-366` 已确认只在 `finally` 里 `clearTimeout`、不 `removeEventListener`（与 §2 一致）。 |
| R7 | 有人为了“尽快消警告”改成 `events.setMaxListeners(50, signal)` | 设计明文禁止并在评审清单中列为拒绝项；验收以「监听数为 0」而非「无警告」为准。 |
| R8 | 修改 `agent.ts` 的 `streamFn` 影响现有依赖 `streamSimple` mock 的测试（`toolActivation.test.ts`、`clipEffects.agentLoop.test.ts` 断言 `options.maxTokens`） | `withIsolatedSignal({ ...options, maxTokens }, toolContext.turnCleanups)` 保留 `maxTokens` 等全部字段；若 mock 断言 `options.signal` 身份需同步更新测试（设计允许在实现节点调整对应断言，但不得削弱测试意图）。 |
| R9 | （RV-02）开发机 Node 22.18.0 上 `AbortSignal` 的 `getMaxListeners() === 0`，13 个监听也不会打 `MaxListenersExceededWarning`，导致「跑测试看没警告」在 Node 22 上无法发现回归 | 测试主断言改用 `getEventListeners(shared, 'abort').length === 0`；警告断言作为 Electron Node 20.18.3 下的附加验收（§7.2）；T3 对照在测试内 `setMaxListeners(10, shared.signal)` 还原 Node 20 阈值。 |

---

## 9. 约束与不变量（供评审与实现核对）

1. 长生命周期 `AbortSignal`（`toolContext.abortSignal` / `agent.abortController.signal` / 成员 `this.signal`）**不得**直接传给
   `fetch`、openai SDK、anthropic SDK 或 pi-ai `streamSimple`；一律经 `perRequestSignal` / `withIsolatedSignal` 派生，或经
   `trackAbortListener` 登记并纳入 `turnCleanups`。
2. 任何 `addEventListener('abort', …)` 必须有对应的「移除」路径：要么挂在派生短命信号上（随对象回收），要么登记到 `turnCleanups`，
   要么在同一函数 `finally` 中 `removeEventListener`。**（RV-03）**无 `AbortSignal.any` 的运行时的回退 relay 也必须经 `cleanups` 在
   回合/成员结束时移除源监听，不能只在 abort 时清。
3. 不新增依赖、不改动数据库 schema、不改动任何对外 HTTP 接口与 SSE 事件形状。
4. 取消（abort）语义不得回退：用户点停止 / 服务端超时 / 客户端断开仍须即时中断模型调用与工具请求。
5. **清理所有权隔离（RV-04）**：`turnCleanups` 每回合/每成员各自持有独立数组；`deriveMemberContext` 必须显式写 `turnCleanups: []`，
   不得通过 `{ ...parent }` 继承父数组；成员 `run()` 的 finally 只清自己的数组，父回合只由 chat 路由 finally 清理。
6. **支持运行时能力（RV-03）**：目标运行时（Electron Node 20.18.3、Node 22.18.0、Vitest jsdom）均已实测具备 `AbortSignal.any`；
   缺失时的回退路径只作兜底，且必须同样满足「请求结束后监听为 0」。
7. 本文件状态：Subtask #0（设计节点）只新增本 `spec.md`；本次评审节点仅修订 `spec.md`（未改源码、未 commit）；`CLAUDE.md` 仍为可选。

---

## 实施过程发现的方案缺陷

实现节点（2026-12-16）逐条落地本设计时，未发现会导致方案不可行的缺陷。以下为实现阶段对设计细节的补充/澄清（不改验收口径）：

1. **成员上下文的 `turnCleanups` 归属（§3.4.2 / RV-04）**：`deriveMemberContext` 按设计显式写 `turnCleanups: []`（不继承父数组）；`CrewMemberRun` 构造函数随后把成员私有数组 `this.turnCleanups` 赋给 `context.turnCleanups`，使成员工具（如 `web_fetch` 经 `toolFetch` 在回退运行时登记的清理项）也能在成员 `run()` 的 `finally` 中一并释放。该数组仍为成员私有，父回合数组不受影响；`deriveMemberContext` 单测断言的“新数组、不等于父数组”依然成立。
2. **`toolFetch` 回退运行时局部清理数组（§3.4.5）**：当 `context.turnCleanups` 缺省（单测直接构造 `ToolContext`）时使用局部数组，并在 `toolFetch` 的 `finally` 用 `runTurnCleanups` 执行；有回合上下文时挂到回合数组，由 chat 路由 finally 统一执行。
3. **测试环境（RV-01）**：`coverTools.test.ts` 与 `sseStreamManager.timeout.test.ts` 仅在文件首行补 `// @vitest-environment node`，整文件跑绿；新增 `abortSignalListenerLeak.test.ts` 覆盖 T0–T9。
4. **已知无关失败**：仓库内部分既有 jsdom 测试文件在 `node:` 内置模块导入处失败（`Error: No such built-in module: node:`）为本次改动前已存在，与本次修复无关（已用 git stash 对照确认）。

---

## 评审结论（Review Verdict）

**有条件通过**（approved with conditions）。

评审结论：v1 的根因定位（`openai` / `@anthropic-ai/sdk` 的 `fetchWithTimeout` 在共享 `AbortSignal` 上 `addEventListener('abort', …)`
但 `finally` 不 `removeEventListener`）经源码核对与 Electron Node 20.18.3 / Node 22.18.0 双运行时实测确认，与生产日志
`11 abort listeners added to [AbortSignal]. MaxListeners is 10` 精确吻合；修复方向（请求级派生信号 + 回合级 `turnCleanups`）
正确、范围适度、不新增依赖、不动对外接口。**无 P0**；5 条 P1 已全部在 v2 正文修订完毕（§3.4.1 / §3.4.2 / §3.4.5 / §3.4.8 / §7.1 / §8 / §9）。
可进入实现阶段，但须满足以下条件：

1. **测试环境（RV-01）**：任何使用 `node:events.getEventListeners` 的测试文件必须在文件首行声明 `// @vitest-environment node`
   （仓库默认 jsdom 的 `AbortSignal` 会让 `getEventListeners` 抛 `ERR_INVALID_ARG_TYPE`）；`coverTools.test.ts` / `sseStreamManager.timeout.test.ts`
   改环境后必须整文件跑绿，否则把监听计数断言搬入 `abortSignalListenerLeak.test.ts`。
2. **警告断言的平台性（RV-02 / R9）**：开发机 Node 22.18.0 上 `AbortSignal` 默认 `getMaxListeners() === 0`（13 个监听也不告警）；
   自动化测试主断言必须是 `getEventListeners(shared, 'abort').length === 0`，`MaxListenersExceededWarning` 的复现/消除只在
   Electron Node 20.18.3 下作为附加验收（T3 对照须在测试内 `setMaxListeners(10, shared.signal)` 还原阈值）。
3. **回退路径必须同样归零（RV-03）**：`combineSignals` / `perRequestSignal` / `withIsolatedSignal` 新增可选 `cleanups` 参数；
   无 `AbortSignal.any` 时把源监听器移除函数 push 进调用方给定的 `cleanups`（`agent.ts` 传 `toolContext.turnCleanups`、`toolFetch` 传
   `context.turnCleanups` 或局部数组并在 finally 执行）；补 T9 回退分支用例与 T0 运行时能力守卫。
4. **清理所有权隔离（RV-04）**：`CrewMemberRun` 自持独立 `turnCleanups` 数组；`deriveMemberContext` 必须显式写 `turnCleanups: []`，
   不得经 `{ ...parent }` 共享父回合数组；成员 `run()` 的 finally 只清自己的。
5. **顺序定死（RV-05）**：`runTurnCleanups(refs.toolContext)` 放在 `researchRun.close()` **之前**紧挨着执行，`refs.toolContext` 为 `null` 时安全跳过。

不阻塞实现的 P2（RV-06 ~ RV-12）已记录在文首「评审记录」中，实现节点应顺手采纳（去重 `signals`、`withIsolatedSignal` 的 `undefined` 契约写法、
T8 显式小 `timeout`、可选统一 `thinkingCombinedSignal`）。若实现过程中发现任何 P1 条件无法满足，须回到设计修订，不得降级验收口径
（尤其禁止 `events.setMaxListeners(...)` 掩盖症状）。


---

## 代码评审修复记录（Subtask #3）

评审对象：Subtask #2 的完整工作区 diff（15 个源码/测试文件 + 本 spec）。逐条对照 §4 文件变更计划、§5 接口契约与 §9 不变量：

- **覆盖度**：§4 的 15 项（#1~#12、#14、#15）全部落地；#13（`CLAUDE.md` 不变量）为可选项，本次未写入（`CLAUDE.md` 的现状改动来自无关的 index 刷新，不属于本特性，保持未暂存）。
- **实现核对**：`abortSignals.ts` 6 个导出函数签名与 §5 一致；`combineSignals` 先去重再判空、`AbortSignal.any` 主路径零监听、回退分支 push cleanups；`withIsolatedSignal` 在 `signal === undefined` 时 `{ ...options }` 不新增键；`trackAbortListener` 已 aborted 立即同步调用；`runTurnCleanups` splice 清空可重入；`abortableDelay` 正常到点摘监听。`agent.ts` / `createCrewMember.ts` 两处 `streamSimple` 均经 `withIsolatedSignal`，且成员 `turnCleanups` 与父回合隔离（RV-04）；`chat/route.ts` 的 `runTurnCleanups(refs.toolContext)` 在 `researchRun.close()` 之前（RV-05）；`researchRunClient.close()` 成对移除构造期监听；`SSEStreamManager` 局部 `delay` 已删除、无残留引用；`toolFetch` 回退分支已改 `combineSignals` 且 finally 执行局部清理。
- **本次评审修复（就地改源）**：
  - **RC-1** `tools/apiHelper.ts`：`toolFetch` 里仍保留了一份手写的 `hasAbortSignalAny` 特性检测 + `AbortSignal.any` 分支，与 `combineSignals` 重复（违背 §3.4.5「特性检测集中在 combineSignals」）。已收敛为单一 `combineSignals(signals, context.turnCleanups ?? localCleanups)` 调用，删掉 `hasAbortSignalAny` 分支；主路径（有 `AbortSignal.any`）仍不向 `turnCleanups` 写任何项，`signals.length === 1` 时直接复用源信号不变。
  - **RC-2** `crew/__tests__/crewTools.test.ts`：RV-04 用例 `expect(derived.turnCleanups).not.toBe(context.turnCleanups)` 在 `context.turnCleanups === undefined` 时恒真（`[] !== undefined`），证明力为零。已为父上下文显式赋 `context.turnCleanups = []`，使「新数组、不与父共享」断言真正生效。
- **回归风险**：改动未触及任何对外 HTTP / SSE 形状，未新增依赖，未用 `setMaxListeners` 掩盖；abort 传播与 `cancelRequest` 语义由 T1/T5/T7/T9 与 coverTools / createCrewMember 新用例覆盖。
- **验证结果**：`abortSignalListenerLeak.test.ts`(11) + `coverTools.test.ts`(13) + `sseStreamManager.timeout.test.ts`(2) + `createCrewMember.test.ts`(17) + `crewTools.test.ts`(9) 共 5 套件 52 测全绿；`crew/__tests__` + `researchRunClient.test.ts` 77 测全绿；`tsc --noEmit` 本次改动相关文件 0 错误；`next lint` 本次改动文件 0 error。仓库既有的 jsdom 套件 `Error: No such built-in module: node:` 为改动前就存在的基线失败，与本次无关。
