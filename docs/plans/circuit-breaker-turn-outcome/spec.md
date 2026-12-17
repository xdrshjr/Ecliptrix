# 熔断中止的回合不得被归类为「正常完成」

- **版本**：**v2**（评审修订版：见文首「评审记录」与文末「评审结论」）
- **状态**：设计稿（待实施）
- **日期**：2026-12-17
- **关联 spec**：`docs/plans/agent-yolo-autonomous-mode/spec.md`（§4.6 自动续跑 / AC-C6）、
  `docs/plans/agent-steering-and-skills/spec.md`、`docs/plans/agent-stop-and-resume/spec.md`
- **范围**：`src/lib/video-editing-agent/agent.ts`（只读核对，**无改动**）、
  `src/app/api/video-editing-agent/chat/route.ts`、
  `src/components/video/hooks/useAgentExecutionState.ts` 及对应测试。
- **不做**：不改 SSE 协议事件形状、不新增 i18n 文案键、不改 `yoloAutonomy.ts` 真值表、
  不改 `agent.ts` 的熔断判定逻辑。

---

## 评审记录（Review Notes）

评审对象：本设计 v1。评审基线：当前工作区 HEAD `dd9500bd`（已逐条对照真实源码核对全部行号：`agent.ts:540-548/652-677`、`route.ts:289/291-299/508/587-605/622-636`、`useAgentExecutionState.ts` 共 478 行及其 :196-200/:272-276/:360-371/:383-385/:402-407、`useAgentExecutionSteering.ts:71-74`、`useYoloAutoContinue.ts:81-111`、`yoloAutonomy.ts:49-58`、`SSEStreamManager.ts:241-245/407-412/578-584`、`TimelineChatPanel.tsx:543-544`、`types.ts:431-447/477-480/509-513`）。核对结论：**0 个 P0**；**4 个 P1** 已在 v2 正文直接修订；**5 个 P2** 记录在案（不阻塞实现）。实跑 `chatRoute.timeoutOrder.test.ts` + `chatRoute.researchCancellation.test.ts` → **4 passed**（支撑 R-5 与路由测试骨架可行性）。

### P0（0 条）

无。设计方向（以「是否发过 SSE `error`」作为终态失败的单一事实）与现有协议一致：全仓库生产代码中 `type: 'error'` 的发送点经 grep 复核确为 6 处（`agent.ts:484/503/545/662`、`route.ts:508/620`），`ToolSideEvent`（`types.ts:509-513`）不含 `error`，既有测试中也没有「发 `error` 后调 `onComplete` 且期望 `completed`」的用例；`agent.prompt()` 在 abort 后正常 resolve、`SSEStreamManager` 对 `agent_end`/`cancelled` 走 `onComplete` 两点也与源码一致。

### P1（4 条，均已 v2 修正）

| ID | 维度 | 位置 | 问题 | v2 处理 |
|---|---|---|---|---|
| RV-01 | 可行性（测试骨架 mock 返回值） | §7.2 (3) `ResearchRunClient` mock | v1 骨架写 `close = vi.fn()`，调用返回 `undefined`。而 `route.ts:635` 是 `await researchRun.close().catch(() => undefined)`——对 `undefined` 调 `.catch` 会在 `finally` 抛 `TypeError`，ReadableStream 被 error，`await res.text()` 直接 reject，行为测试拿不到任何 SSE 文本（实测 node：`start()` 内 throw 会让 Response body 报错，若已 `close()` 则文本仍可读，不可依赖这种偶然）。 | mock 改为 `close = vi.fn(async () => undefined)`，并在 §7.2 (3) 明确写明「`close` 必须返回 Promise」，同时注明 route 在此处对返回值调用 `.catch`。 |
| RV-02 | 完整性（失败标记置位时机） | §3.2 `send` 代码 | v1 在 `try` 的第一行、`controller.enqueue` **之前** 就置 `runFailed = true`。若 controller 已关闭导致 `enqueue` 抛错被吞，客户端其实从未收到该 `error` 事件，收尾却会打 «ended with an error event»——与不变量 1/6 的「向客户端发出过」不符，也会误导日志排查。 | 把置位挪到 `enqueue` 成功之后（v2 代码块），语义严格为「已经写进 SSE 流的 `error`」；`enqueue` 失败则不置位。 |
| RV-03 | 完整性（标记重置遗漏 `resetState`） | §3.3 / §6 / AC-6 | v1 只在 `startExecution` 与 `onRestart` 清零。`resetState()`（`dismissExecutionError`、切会话/卸载清理入口，`useAgentExecutionState.ts:460-468`）不清标记；若此后有一条被放弃的旧流送来迟到的 `onComplete`，`finishExecution` 读取 `executionIdRef.current`（resetState 已 +1，校验形同虚设）会拿到上一回合遗留的 `true` 把终态写成 `error`（跨执行的迟到回调是既有隐患，v1 只是把它从「写成 completed」变成「写成 error」，仍不对）。 | §3.3 新增 **(f) `resetState`：同步 `sawServerErrorRef.current = false`**（原 (f) 编号顺延为 (g)）；§4 行数估算、§6 生命周期表、AC-6 与 §7.2 (1) 测试要点同步补 resetState 用例；§8 新增 R-10 记录该路径与残留边界。 |
| RV-04 | 一致性（行数估算/改动量） | §4 表、§3.2 | v1 估 `route.ts` 666 → ≈672 行，但 §3.2 的方案正文含 5 行 JSDoc + 1 行 `let runFailed` + `send` 内 1 行注释 + 1 行置位 + 日志 1→5 行，实际约 +12 行（→ ≈678）；`useAgentExecutionState.ts` 同样因 RV-03 新增 1 行（→ ≈496）。数值虽都远低于 800 红线，但「预计」数字与正文方案对不上，下游验收时会产生无谓疑问。 | §4 表更新为实测估算值（`route.ts` 666 → ≈678、`useAgentExecutionState.ts` 478 → ≈496），并注明「含 v2 的 resetState 清零与 enqueue 后置位」。 |

### P2（5 条，记录在案，不阻塞实现）

| ID | 维度 | 位置 | 说明 | 建议 |
|---|---|---|---|---|
| RV-05 | 一致性（残留日志措辞） | `useAgentExecution.ts:516`（`onComplete` 内） | 熔断回合在客户端 `onComplete` 里仍会 `console.log('[useAgentExecution] Agent message completed', …)`。「completed」在这里是「消息已完成定稿」而非「回合成功」，与 AC 要求的 `Agent completed successfully` 不是同一字符串，但检索日志时易混淆。 | 本设计不改（超出 2 个源文件的声明范围，且不在 AC 内）；后续可改为按 `executionStatus` 分支或降为 `debug`。 |
| RV-06 | 完整性（端到端链的测试力度） | §7.1 AC-3 | AC-3 用纯函数 `shouldAutoContinue(...) === false` 证明 YOLO 不续跑；「`useYoloAutoContinue` 的 effect 会调用它且 `reason:'error'` 时不发」已有既有用例（`useYoloAutoContinue.test.tsx:160-168`）钉住。链条上已充分，但不是「`useAgentExecution` + `useYoloAutoContinue` 一起渲染」的端到端用例。 | 可选：若想更硬，再写一个同时渲染 `useAgentExecution` 与 `useYoloAutoContinue` 的用例断言 `YOLO_CONTINUE_PROMPT` 从未 `sendAgentMessage`；非必须。 |
| RV-07 | 一致性（协议注释位置） | §4 表 `types.ts` 行 / §5.1 | `AgentStreamErrorCode` 在 `types.ts:431-447`，`SSEEvent` 的 `error` 成员在 `:477-480`；注释属于「可选改动」，若实施时漏掉不影响功能。 | 实施时顺手补上；若不想扩大 diff 可只在 `useAgentExecutionState.ts` 的 `sawServerErrorRef` 注释里写契约（已写）。 |
| RV-08 | 完整性（D-3 的用户可发现性） | §3.4 / §5.2 | `status:'error'` + `error:null` 时 `TimelineChatPanel` 不显示错误卡（`showError` 要求 `error != null`，`TimelineChatPanel.tsx:543-544`），错误只出现在助手消息正文（`AgentEventRouter.setError`）与顶部通知（`onNotification('error')`）。这与任务描述里「用户看到错误提示」一致，但与传输层失败（有卡片 + 可能的重试入口）观感不对称。 | 保留 D-3；若日后要统一，应扩展 `StreamError` 携带 `AgentStreamErrorCode`，是另一个设计，不在本范围。 |
| RV-09 | 完整性（测试环境前提） | §7.2 (3) | 路由行为测试在 `// @vitest-environment node` 下真跑 `createRunHandle`，会调用 `crypto.randomUUID()`；Node 22（本机 v22.18.0）全局 `crypto.randomUUID` 可用，无需 mock。另外 `runTurnCleanups(null 或 {})` 安全跳过、`registerRun/unregisterRun` 写 `globalThis` 符号表不影响断言。 | 骨架中注明「不需要 mock `crypto` / `agentRunRegistry`」即可；若将来在更低 Node 版本跑测试才需注入。 |

核对过但不构成问题（v1 已正确）：`route.ts` 行号 `587-605` 实际是 `try {`（:587）到成功日志（:605），区间准确；`send` 是路由全部 SSE data 事件的唯一出口（心跳注释行写 `controller.enqueue` 直接写，不是事件）；`chatRoute.timeoutOrder.test.ts` 三个切片（watchdog、timeout catch 分支无 `send(`、else 分支含 `code:'agent_error'`）均不受「在 `try/finally` 之后、`catch` 之前插入日志分支」影响——已实跑 3 passed；`useAgentExecutionState.thinking.test.ts` 断言「`error` 事件后仍 `{status:'executing', isThinking:false}`」与 §3.3 (b) 一致；§4 声称「既有测试中没有 error 后 onComplete 期望 completed 的用例」经 grep 复核成立（`useAgentExecution.ordering.test.ts:512-528` 发 `error` 但不调 `onComplete`）；`agent.ts` 在 `runErrorSent`/`circuitBreakerTripped` 后不会再补发第二条 `error`（:544/:566），单条 `error` 足以让 `sawServerErrorRef` 为 true。

---

## 1. 概述（Overview）

视频编辑 Agent 在连续 5 次工具失败后会触发熔断（`agent.ts` 的 `MAX_CONSECUTIVE_TOOL_FAILURES = 5`）：
向客户端发送一条 `{ type: 'error', code: 'tool_failures', message: '连续 5 次工具调用失败，已停止。…' }`
SSE 事件并调用 `agent.abort()`。但 pi-agent-core 的 `agent.prompt()` 在 abort 后是**正常 resolve**，不是
reject；于是 `route.ts` 在 `await` 之后无条件打印 `[VideoEditingAgent] Agent completed successfully`，
`finally` 里照常 `send('[DONE]')` 并关闭流。客户端 `SSEStreamManager` 把「流正常结束」一律交给
`onComplete`，`useAgentExecutionState` 的 `onComplete` 又固定写入 `{ status: 'completed' }`，
`useAgentExecutionSteering.toReason` 把 `completed` 翻译成 `lastTurnEnd.reason = 'completed'`。
YOLO 自动续跑只看这一个事实（`shouldAutoContinue` 要求 `reason === 'completed'`），
于是立刻发出「继续：把计划里剩下的步骤自己做完…」，紧接着就是下一轮的模型失败。

本缺陷的本质不是熔断本身，而是**回合终态由「SSE 流是否正常关闭」推导，而不是由「服务端是否报告了终态失败」推导**。
`error` 事件已经在协议里承载了「本回合失败」这一事实：熔断（`tool_failures`）、模型供应商错误
（`provider_auth` / `provider_rate_limit` / `provider_error` / `context_overflow` 等）、空响应
（`empty_response`）、服务端超时（`server_timeout`）与路由兜底错误（`agent_error`）都会发它。
因此本设计用同一条规则同时修正两端：**一次回合中只要向客户端发出过 SSE `error` 事件，这个回合
就是失败的**——服务端不得再打「completed successfully」，客户端在流正常收尾时把
`executionStatus` 置为 `error`，`lastTurnEnd.reason` 随之成为 `error`，YOLO 续跑因此天然被拒。

本设计只做最小改动：不改 `agent.ts` 的熔断逻辑，不改 pi-agent-core，不新增协议事件，
不新增界面文案；改动集中在 2 个源文件 + 新增/扩展测试文件。`server_timeout`、空响应等
同族缺陷被顺带修正，行为变化在 §8 风险中逐条列出并给出回归验证方法。

---

## 2. 根因与证据链（现状）

复现日志（`frontend.log` 8429–8434；2026-12-04 8395–8397 同模式）：

```
[VideoEditingAgent] Starting agent for: "制作一个30S的抖音短视频…"
[VideoEditingAgent] Circuit breaker tripped after 5 consecutive tool failures — aborting agent.
[VideoEditingAgent] Agent completed successfully
[VideoEditingAgent] Starting agent for: "继续：把计划里剩下的步骤自己做完，不要提问；只报告结果与假设。"
[ThinkingPhase] LLM call failed: 502 LLM_OUTPUT_TRUNCATED
```

当前代码路径（行号以本设计撰写时的工作区为准）：

| # | 位置 | 现状行为 |
|---|---|---|
| 1 | `src/lib/video-editing-agent/agent.ts:652-677` | `tool_execution_end` 计数 ≥5 → 置 `circuitBreakerTripped = true`、`runErrorSent = true` → `console.error('…Circuit breaker tripped…')` → `send({ type:'error', code:'tool_failures', … })` → `agent.abort()` |
| 2 | 同上 `agent.ts:540-548` | 之后 pi 的 `agent_end` 到达：因 `runErrorSent` 已为 true，不再补发 error，只 `send({type:'agent_end'})` |
| 3 | `src/app/api/video-editing-agent/chat/route.ts:587-605` | `Promise.race([agent.prompt(turnPrompt), timeoutPromise, abortPromise…])`；`agent.prompt()` 正常 resolve 后**无条件** `console.log('[VideoEditingAgent] Agent completed successfully')` |
| 4 | `route.ts:622-636` | `finally`：`send('[DONE]')`、`controller.close()`，SSE 流正常收尾 |
| 5 | `src/lib/video-editing-agent/SSEStreamManager.ts:241-245, 407-412` | 见到 `agent_end` / `[DONE]` / reader done 都走 `this.config.onComplete()`（不是 `onError`） |
| 6 | `src/components/video/hooks/useAgentExecutionState.ts:383-385` | `onComplete: () => finishExecution(params.onComplete, { status: 'completed' }, …)` —— 终态写死 `completed` |
| 7 | `src/components/video/hooks/useAgentExecutionSteering.ts:71-74, 126-155` | 执行态空闲边沿：`toReason('completed') === 'completed'` → `lastTurnEnd.reason = 'completed'` |
| 8 | `src/components/video/hooks/useYoloAutoContinue.ts:81-111` + `src/lib/video-editing-agent/yoloAutonomy.ts:49-58` | `shouldAutoContinue` 的 C2 只看 `reason === 'completed'`、`finishingTimedOut === false`；计划仍有 pending → 发 `YOLO_CONTINUE_PROMPT` |

关键观察：**`error` SSE 事件在 `core` 层全部是终态事件**。全仓库 `type:'error'` 的产生点只有：

- `agent.ts:484`（`message_end` 中 `stopReason === 'error'` 的供应商错误）
- `agent.ts:503`（空响应 `empty_response`）
- `agent.ts:545`（`agent_end` 补报、请求未开始流式就失败）
- `agent.ts:662`（熔断 `tool_failures`）
- `route.ts:508`（看门狗 `server_timeout`，随后 `triggerAbort`）
- `route.ts:620`（竞速抛错兜底 `agent_error`）

没有任何「非终态、仅提示」的 `error` 事件；`ToolContext.emit` 的类型 `ToolSideEvent` 也不含 `error`。
因此「收到过 `error` ⇒ 本回合失败」是当前协议的真实契约，客户端尚未实现它。

---

## 3. 技术设计（Technical design）

### 3.1 不变量（实施时不得违反）

1. **终态唯一来源**：一个回合的成败由「本次执行（含其重连）是否收到过服务端 SSE `error` 事件」与
   传输层 `onError` / 本地 `cancel` 共同决定；`onComplete` 不得再无脑写 `completed`。
2. **单次执行隔离**：`error` 事件只影响**当前执行**。一次执行对象在 `startExecution` 与 `onRestart`
   （重连重跑）时都必须清零失败标记——上一次尝试的失败不得污染新尝试。
3. **不重复提示**：服务端 `error` 事件已通过 `AgentEventRouter.handleEvent('error')` 写入
   `AgentStateManager.setError(本地化文本)`（拼到助手消息正文）并触发 `onNotification('error', …)`。
   因此 `AgentExecutionState.status='error'` 时 **`error` 字段保持 `null`**（见 §3.4 D-3），
   `TimelineChatPanel` 不再叠一张泛化的红色错误卡（`showError` 要求 `error != null`）。
4. **YOLO 判定保持单一真相**：`yoloAutonomy.shouldAutoContinue` 不改；它已经拒绝
   `reason !== 'completed'`。修复靠 `lastTurnEnd.reason` 如实变成 `'error'`，不靠再加一个特判。
5. **协议零新增**：不新增 SSE 事件类型、不改既有事件的字段。`error` 的「终态」语义写进类型注释。
6. **日志如实**：只要本回合发出过 SSE `error`，收尾就不得出现
   `[VideoEditingAgent] Agent completed successfully`。

### 3.2 服务端改动：`route.ts` 记录「本回合已发 error」

在 `ReadableStream.start(controller)` 作用域内（`eventIdCounter` 声明旁，当前 `route.ts:289`）新增一个布尔标记，
并在统一的 `send` 出口设置它——路由的所有 SSE 输出（熔断/供应商错误/空响应/看门狗/兜底/思考阶段/工具侧事件）
都经由这一个 `send`（`route.ts:291-299`），无需在多个调用点重复判断。

```ts
let eventIdCounter = 0;
/**
 * 本回合是否已向客户端发出过 SSE `error` 事件（协议上的终态失败事实）。
 * 熔断(tool_failures)、供应商错误、空响应、server_timeout 与兜底 agent_error 都会经过这里；
 * 只要出现过一次，收尾就不能再记 “completed successfully”。
 */
let runFailed = false;

const send = (data: SSEEvent | string) => {
  try {
    const currentId = eventIdCounter++;
    const payload = typeof data === 'string' ? data : JSON.stringify(data);
    controller.enqueue(encoder.encode(`id: ${currentId}\ndata: ${payload}\n\n`));
    // 只在 enqueue 成功（客户端确实收到）之后置位：controller 已关闭时 enqueue 抛错被吞，
    // 客户端从未收到该 error 事件，不得据此把收尾日志写成失败。
    if (typeof data !== 'string' && data.type === 'error') runFailed = true;
  } catch {
    // Controller may be closed
  }
};
```

（v2 / RV-02：置位移到 `enqueue` 成功之后，语义严格是「已经写进 SSE 流的 `error`」；原 v1 在 `try` 第一行置位，`enqueue` 抛错时也会标记失败，与不变量 6 的「向客户端发出过」不符。）

在 `Promise.race` 的 `try/finally` 之后（当前 `route.ts:605`）把无条件成功日志改为二选一：

```ts
if (runFailed) {
  console.warn('[VideoEditingAgent] Agent ended with an error event — not a successful completion');
} else {
  console.log('[VideoEditingAgent] Agent completed successfully');
}
```

这样：熔断回合只会留下熔断自身的 `console.error('…Circuit breaker tripped…')` 与这条 `warn`，
**不再出现** `Agent completed successfully`；正常完成的回合仍打印原成功日志（既有日志检索不受影响）。

> 注意：`route.ts` 的 `catch` 分支（当前 606-621）因 `Promise.race` 抛错而永远不会执行到上述
> 分支，其行为（`Agent timeout` 只 `console.error`、`aborted_by_user` 只 `console.log`、
> 其它发 `code:'agent_error'`）全部不变；`finally` 的 `[DONE]` / `controller.close()` 顺序不变。
> `chatRoute.timeoutOrder.test.ts` 用源码切片断言 `catch` 分支内不含 `send(`，本改动位于 `try/finally`
> 之后，不进入它的切片范围（须运行该测试确认，见 §8 R-5）。

### 3.3 客户端改动：`useAgentExecutionState.ts` 跟踪 SSE `error` 并决定终态

`useAgentExecutionState` 是唯一同时看见「SSE 事件」和「流终态」的位置，也是 `onComplete` 固定写
`completed` 的位置；改动集中在此文件（当前 478 行，预计 +~18 行仍远低于 800 行；含 v2 的 `resetState` 清零后 ≈496）。

**(a) 新增执行级 ref（约在 `useAgentExecutionState.ts:196-200` 的 ref 区）**

```ts
// 本次执行是否收到过服务端 SSE `error` 事件（协议终态失败）。
// SSEStreamManager 在流正常收尾时仍然调 onComplete，不能用「流结束」当成功。
const sawServerErrorRef = useRef(false);
```

**(b) `handleEvent`：把 `error` 从 `thinking_end/agent_end` 组里拆出来（当前 272-276）**

```ts
case 'thinking_end':
case 'agent_end':
  updateState({ isThinking: false });
  break;

case 'error':
  // 协议约定：SSE `error` 是本回合的终态失败（见 types.ts AgentStreamErrorCode 注释）。
  // 流随后可能仍以 agent_end/[DONE] 正常收尾——记住它，让 onComplete 报 error。
  sawServerErrorRef.current = true;
  updateState({ isThinking: false });
  break;
```

`error` 事件到达时**不**改变 `status`（仍 `executing`），也不设置 `isThinking` 之外的状态——与现有
`useAgentExecutionState.thinking.test.ts` 的断言（`error` 事件后仍 `{status:'executing', isThinking:false}`）一致。

**(c) `startExecution`：每次新执行清零（当前 360-371 的 reset 区，紧跟 `accumulatedTextRef.current = ''`）**

```ts
accumulatedTextRef.current = '';
sawServerErrorRef.current = false;
```

**(d) `onRestart`：重连重跑同样清零（当前 402-407）**

```ts
onRestart: () => {
  // 重连会把整个回合从头重跑：被放弃那次的 error 事件不属于新尝试。
  sawServerErrorRef.current = false;
  accumulatedTextRef.current = '';
  updateState({ pendingMessage: '' });
  params.onRestart?.();
},
```

**(e) `onComplete`：按失败标记选择终态（当前 383-385）**

```ts
onComplete: () => {
  const terminal: Partial<AgentExecutionState> = sawServerErrorRef.current
    ? { status: 'error', error: null }
    : { status: 'completed' };
  void finishExecution(params.onComplete, terminal, params.onFinishingTimeout);
},
```

- `finishExecution` 的既有语义（先 `finishing` → 等 `params.onComplete` 回调链排空、有 15s 看门狗 →
  `onBeforeTerminal` → 写终态）完全不变，只换了终态对象。
- `status` 变为 `'error'` 后，既有派生逻辑自动给出正确结果：
  - `agentIsExecuting = isStreamLive || status === 'finishing'` → `false`，触发回合结束边沿；
  - `useAgentExecutionSteering.toReason('error') === 'error'` → `lastTurnEnd.reason = 'error'`；
  - `useYoloAutoContinue` → `shouldAutoContinue` C2 否决（`reason !== 'completed'`），不发送
    `YOLO_CONTINUE_PROMPT`；
  - `useContextMemory` 的自动压缩只在 `executionStatus === 'completed'` 触发 → 失败回合不自动压缩；
  - `sendAgentMessage` 的忙判据只含 `executing/retrying/finishing` → 失败后可立即手动重试；
  - `TimelineChatPanel.isAgentRunning('error') === false` → 不再显示执行中指示条，撤销按钮可用。
- 本地 `cancelExecution()` 路径仍写 `{status:'cancelled'}`（用户显式停止优先），不变。

**(f) `resetState`：同步清零（v2 / RV-03；当前 460-468 行）**

```ts
const resetState = useCallback(() => {
  if (managerRef.current?.isRunning) {
    managerRef.current.cancel();
  }
  managerRef.current = null;
  accumulatedTextRef.current = '';
  sawServerErrorRef.current = false;
  executionIdRef.current += 1;
  setState(INITIAL_STATE);
}, [setState]);
```

`resetState()` 是 `dismissExecutionError`（`useAgentExecution.ts:849-852`）与切会话/卸载清理（`useAgentExecution.ts:941-958`）的入口。
若不清零，被放弃的旧流若送来一次迟到的 `onComplete`，`finishExecution` 会读到本回合遗留的 `true` 把新终态写成 `error`
（`executionIdRef.current += 1` 做不到「拒绝迟到回调」——`finishExecution` 是在 `onComplete` 被调用时同步捕获 `executionId` 的，
校验只挡住「异步等待期间又发生了新一次执行」）。清零让迟到的 `onComplete` 退回既有行为（写 `completed`），
不引入新的错误分类。既有测试未覆盖该迟到路径，AC-6 增加 `resetState` 清零的单元断言。

**(g) 文档注释更新**：`AgentExecutionState.error` 的 JSDoc（当前 68-69 行）补一句：
「服务端报告的失败（SSE `error`，如 `tool_failures`）同样以 `status: 'error'` 结束，但此字段为 `null`：
助手消息正文已带本地化原因，`TimelineChatPanel` 不应再显示第二张泛化错误卡」。
`handleEvent` 头注释中「no execution-state changes needed」的 `error` 语义以本条为准。

### 3.4 为什么 `error` 字段保持 `null`（设计决策 D-3）

`TimelineChatPanel` 的错误卡条件是 `status === 'error' && error != null`，卡片文案经
`streamErrorMessageKey(executionState.error)` 取 `t.agentStream.errors.*`，其入参是传输层
`StreamError`（`StreamErrorType` 为 `server_error` 等），**无法**表达 `tool_failures` 的专用文案
（那是 `serverErrorMessageKey('tool_failures') === 'toolFailures'` / 带 `cause` 的 `toolFailuresWithCause`）。
若强行造一个 `StreamError{SERVER_ERROR}`，卡片会显示泛化的「服务端发生错误，请稍后重试。」，与消息正文里
已经正确显示的「连续 5 次工具调用失败，已停止。请查看失败步骤的具体原因。」**重复且更不准确**。
因此本设计让 `status='error'` 携带 `error=null`：失败提示仍由既有 `AgentEventRouter` 的
`setError(本地化文本)`（写入助手消息正文）+ `onNotification('error', …)`（全局错误通知）承担，
只把「终态分类」从 `completed` 纠正为 `error`。这样不新增文案键、不触碰 i18n 死键棘轮。

### 3.5 时序（修复后，熔断场景）

```
tool_execution_end ×5        (agent.ts)  consecutiveFailures >= 5
  ├─ console.error('Circuit breaker tripped …')
  ├─ send({type:'error', code:'tool_failures', …})   ──► SSE 到客户端
  │     ├─ useAgentExecutionState.handleEvent('error') → sawServerErrorRef = true; isThinking=false
  │     └─ AgentEventRouter.handleEvent('error')       → stateManager.setError(本地化文案); onNotification('error')
  └─ agent.abort() → pi 结束循环 → agent_end
  └─ send({type:'agent_end'})                        ──► SSE 到客户端（流终止事件）
route.ts:
  ├─ agent.prompt() resolve → runFailed === true → console.warn('…not a successful completion')
  └─ finally: send('[DONE]'), controller.close()
SSEStreamManager:
  └─ stream-end → onComplete
useAgentExecutionState.onComplete:
  └─ sawServerErrorRef === true → finishExecution(..., { status:'error', error:null })
  └─ status: finishing → error（边沿）
useAgentExecutionSteering（agentIsExecuting: true→false）:
  └─ toReason('error') === 'error' → lastTurnEnd = { autonomy:'yolo', reason:'error', … }
useYoloAutoContinue:
  └─ shouldAutoContinue → reason !== 'completed' → false → acknowledge(turnSeq)，不发送续跑
```

重连边界：若断线发生在首个工具调用之前（`SSEStreamManager` 允许的唯一重连窗口），
`onRestart` 清零 `sawServerErrorRef` 与新执行的 `accumulatedTextRef`，行为与现状一致。

### 3.6 被否决的替代方案

1. **让 `agent.prompt()` 在熔断时 reject / 在 route 里把熔断改走 `triggerAbort('server_timeout')`**：
   需要改 pi-agent-core 的语义或伪造一个用户可见的 `cancelled` 事件（会被记成「用户停止」或「服务端超时」，
   文案与原因都不对），且 `abortPromise` 腿会 `throw new Error('aborted_by_user:…')` 使路由落入
   `catch` 的 `aborted_by_user:` 分支（日志写成 Aborted），语义错误。否决。
2. **新增 SSE 事件（如 `{type:'turn_failed'}`）或给 `error` 加 `terminal: true` 字段**：
   协议已经用 `error` 表达终态失败，新增字段要改类型、考勤新旧客户端兼容，收益为零。否决。
3. **在 `useAgentExecution` 的 `params.onComplete` 里读 `stateManager` 的错误态再回头改 status**：
   时序上 `finishExecution` 的 `terminal` 参数在调用 `params.onComplete` **之前**已经决定
   （`useAgentExecutionState.ts:383-384` 先传 `{status:'completed'}`，`:236-258` 之后才写回终态），
   且要修改 `StartExecutionParams` 契约与多处调用/测试。否决。
4. **在 `useYoloAutoContinue` 里再加一条「本回合有 tool_failures 就不续跑」的特判**：
   违反不变量 4（单一真相），且会漏掉其它 `error` 码。否决。
5. **在 `shouldAutoContinue` 里新增条件**：真值表已覆盖 `reason:'error' ⇒ false`；无需改纯函数。否决。

---

## 4. 文件 / 模块变更计划

| 文件 | 操作 | 意图（一行） |
|---|---|---|
| `src/components/video/hooks/useAgentExecutionState.ts` | 修改 | 新增执行级 `sawServerErrorRef`；`handleEvent` 拆出 `error` 分支置位；`startExecution` / `onRestart` / `resetState` 清零；`onComplete` 依标记把终态置为 `error`（`error: null`）；更新 `AgentExecutionState.error` 与文件头 JSDoc。预计 478 → ≈496 行（含 v2 的 `resetState` 清零） |
| `src/app/api/video-editing-agent/chat/route.ts` | 修改 | `start()` 内新增 `runFailed`，统一 `send` 在 `enqueue` 成功后收到 `{type:'error'}` 时置位；`agent.prompt` resolve 后按 `runFailed` 分别 `console.warn` / 原 `console.log`。预计 666 → ≈678 行（含 JSDoc 与 v2 的 enqueue 后置位） |
| `src/components/video/hooks/__tests__/useAgentExecutionState.turnFailure.test.ts` | **新增** | 状态钩子单测：`error` 事件 + `onComplete` ⇒ `status:'error', error:null`；无事件 ⇒ `completed`；事件本身不改 status；`onRestart` 清零；`startExecution` 清零；`resetState` 清零 |
| `src/components/video/hooks/__tests__/useAgentExecution.turnFailure.test.ts` | **新增** | 端到端钩子回归：收到 `tool_failures` 后再 `completeStream` ⇒ `executionState.status==='error'`、`lastTurnEnd.reason==='error'`、`shouldAutoContinue({lastTurnEnd, OPEN_PLAN, 0, 'c1'}) === false`、`followUpSent === false`；同时断言语义：正常无 error 回合仍 `completed`（对照组） |
| `src/app/api/video-editing-agent/chat/__tests__/turnOutcomeLog.test.ts` | **新增** | 路由行为测试（node 环境）：mock 依赖后 POST，使 `subscribeAgentEvents` 发出 `tool_failures` ⇒ 响应含该 error 与 `[DONE]`，且 `console.log` **未**收到 `'[VideoEditingAgent] Agent completed successfully'`、`console.warn` 收到断言的新日志；对照组（无 error 事件）仍打成功日志 |
| `src/lib/video-editing-agent/types.ts` | 修改（仅注释，可选） | 在 `SSEEvent` 的 `error` 成员 / `AgentStreamErrorCode` 上方写明「`error` 事件是本回合的终态失败信号；客户端据此分类为 error，即使流随后正常收尾」。**不改类型** |
| `src/lib/video-editing-agent/agent.ts` | **不改** | 熔断判定、`tool_failures` 发送、`agent.abort()` 均已是正确行为（只读核对 `:652-677`） |
| `src/lib/video-editing-agent/yoloAutonomy.ts` | **不改** | `shouldAutoContinue` 已拒绝 `reason !== 'completed'`（`:53`） |
| `src/components/video/hooks/useAgentExecutionSteering.ts` | **不改** | `toReason` 已有 `status==='error' ⇒ 'error'`（`:71-74`） |
| `src/components/video/components/VideoChatWindow/timeline/TimelineChatPanel.tsx` | **不改** | `showError` 要求 `error != null`；`status='error'` + `error=null` 恰好不叠加泛化错误卡 |
| `src/lib/i18n.ts` | **不改** | 不新增文案键，死键棘轮 `noDeadI18nKeys` 不受影响 |

> 除上述 2 个源文件外不修改任何生产源码；测试只新增文件，不改既有测试断言
> （已核对：既有测试中没有「发 `error` 事件后又 `onComplete` 并期望 `completed`」的用例）。

---

## 5. 接口设计（Interface design）

本缺陷修复**不新增也不修改任何 HTTP / SSE 线协议字段**，只固化既有字段的语义契约。

### 5.1 SSE `error` 事件（既有）

```ts
// src/lib/video-editing-agent/types.ts（既有，不改形状）
| { type: 'error'; message: string; code?: AgentStreamErrorCode; cause?: TtsFailure }
```

**契约（新增注释，不改字段）**：

- `error` 是**终态失败事件**：发送它意味着本回合以失败结束；发送方随后可以继续发 `message_end` /
  `agent_end` / `[DONE]` 正常收尾 SSE 流，但**不得**被理解为成功完成。
- 客户端收到任意一条 `error` 后：本回合终态分类必须为 `error`（`executionStatus='error'`，
  `LastAgentTurnEnd.reason='error'`），且不得再触发自动续跑 / 自动压缩。
- 未来若需要「可恢复、非终态」的提示事件，**必须新增独立事件类型**（例如 `warning`），
  不得复用 `error`。

### 5.2 `AgentExecutionState` 契约（客户端内存接口）

```ts
export interface AgentExecutionState {
  status: 'idle' | 'executing' | 'retrying' | 'finishing' | 'error' | 'cancelled' | 'completed';
  /** 传输层（网络断开/心跳/超时/回调）错误。服务端 SSE `error` 导致的失败
   *  也以 status:'error' 结束，但此字段为 null（文案已在助手消息正文里）。 */
  error: StreamError | null;
  // 其余字段不变
}
```

| `status` | 含义 | 触发 |
|---|---|---|
| `completed` | 流正常收尾且**本执行从未收到** SSE `error` | `SSEStreamManager.onComplete` 且 `sawServerErrorRef === false` |
| `error` | 传输层失败 **或** 本执行收到过 SSE `error` | `onError(StreamError)`（`error != null`）；或 `onComplete` 且 `sawServerErrorRef === true`（`error == null`） |
| `cancelled` | 用户取消 | 本地 `cancelExecution()` |

`StartExecutionParams` / `finishExecution` 签名不变；`onComplete` 仍是无参回调，终态由
`useAgentExecutionState` 内部决定。

### 5.3 `LastAgentTurnEnd` 契约（既有，不改类型）

```ts
interface LastAgentTurnEnd {
  reason: 'completed' | 'cancelled' | 'error';   // error ⇒ shouldAutoContinue 恒 false
  finishingTimedOut: boolean;
  steeredOrQueued: boolean;
  followUpSent: boolean;                          // error 时为 false
  // …
}
```

`useAgentExecutionSteering` 的 turn-end 边沿逻辑不修改；由于 `executionStatus` 现为 `error`，
`toReason` 产出 `'error'`，`followUpSent = steeredOrQueued && reason==='completed' && !endedWithAskUser`
自动为 `false`。

### 5.4 日志契约（route.ts，唯一变化点）

| 回合结果 | 日志（当前行/新行） | 级别 |
|---|---|---|
| 正常完成（无 SSE `error`） | `[VideoEditingAgent] Agent completed successfully`（保持原样，便于既有检索） | `console.log` |
| 本回合发过 SSE `error`（含熔断 `tool_failures`） | `[VideoEditingAgent] Agent ended with an error event — not a successful completion` | `console.warn`（**不得**再打成功日志） |
| 熔断本身 | `[VideoEditingAgent] Circuit breaker tripped after N consecutive tool failures — aborting agent.`（`agent.ts`，不变） | `console.error` |

---

## 6. 数据模型（Data model）

**无数据库 schema 变更、无持久化字段变更、无新表/新迁移。**

内存形状只增 2 个布尔/引用（均在既有作用域内，随执行结束被 GC）：

| 位置 | 形状 | 生命周期 |
|---|---|---|
| `useAgentExecutionState.ts` 内 `useRef<boolean>` `sawServerErrorRef` | `false → true`（收到 `error` 时）；`startExecution` / `onRestart` / `resetState` 重置 `false` | 一次 hook 实例；每个执行/重连/重置周期清零 |
| `route.ts` `start()` 局部 `let runFailed: boolean` | `false → true`（`send` 的 `enqueue` 成功写出 `{type:'error'}` 时） | 单次 HTTP 请求的 ReadableStream 闭包 |

状态机（客户端单次执行视角）：

```
                  ┌── startExecution ──► executing / retrying
                  │                        │  onEvent('error') → sawServerErrorRef = true（status 不变）
                  ▼                        │
 onError(err) ◄───────────────────────────┤
   status:'error', error:err               │ onComplete:
                                           │   sawServerError ? status:'error', error:null
                                           │                  : status:'completed'
                                           ▼
                                       finishing ──(terminal callback + watchdog)──► error / completed
 onRestart: sawServerErrorRef = false（重连重跑，视为新尝试）
  resetState: sawServerErrorRef = false（放弃本次执行；迟到的 onComplete 不继承旧标记）
```

---

## 7. 测试与验收标准（Testing & acceptance criteria）

### 7.1 验收标准（AC）与证据映射

| AC | 断言 | 验证手段（测试文件） |
|---|---|---|
| **AC-1** | 熔断中止的回合，SSE 流正常收尾（`onComplete`）时 `executionState.status === 'error'` 且 `!== 'completed'` | `useAgentExecutionState.turnFailure.test.ts`：`onEvent({type:'error',code:'tool_failures',…})` → `onComplete()` → 期望 `status:'error'`；`useAgentExecution.turnFailure.test.ts`：同样流程经真实钩子，期望 `executionState.status === 'error'` |
| **AC-2** | `lastTurnEnd.reason === 'error'`（且 `followUpSent === false`） | `useAgentExecution.turnFailure.test.ts`：`completeStream` 后 `advance(50)`，断言 `lastTurnEnd` 的 `reason`/`followUpSent`/`conversationId` |
| **AC-3** | YOLO 自动续跑不会在熔断后发出 `YOLO_CONTINUE_PROMPT` | `useAgentExecution.turnFailure.test.ts`：把 `lastTurnEnd` 传入 `shouldAutoContinue({ lastTurnEnd, plan: OPEN_PLAN, continueCount: 0, activeConversationId: 'c1' }) === false`；既有 `useYoloAutoContinue.test.tsx` 已有 `reason:'error' ⇒ 0 次` 用例（不改） |
| **AC-4** | 对熔断的回合，路由日志不再出现 `[VideoEditingAgent] Agent completed successfully`，改打新 `warn` | `turnOutcomeLog.test.ts`（node 环境）：`console.log` spy 的调用参数不含该字符串；`console.warn` spy 含 `Agent ended with an error event — not a successful completion` |
| **AC-5** | 正常回合行为不回退：无 `error` 事件的流正常收尾仍 `completed`，`lastTurnEnd.reason==='completed'`，路由仍打成功日志 | 上述测试文件的对照组用例 + 既有 `useAgentExecution.yolo.test.ts:137-151`、`useAgentExecutionState.sessions.test.tsx:30-56` 保持绿 |
| **AC-6** | 重连（`onRestart`）、新执行（`startExecution`）、状态重置（`resetState`）均不遗留上一次尝试的失败标记 | `useAgentExecutionState.turnFailure.test.ts`：error 事件 → `onRestart(1)` → `onComplete` 期望 `completed`；第一次执行 error → 第二次执行无 error → 期望 `completed`；error 事件 → `resetState()` → `onComplete` 期望 `completed` 且 `status` 非 `error` |
| **AC-7** | 既有相关测试全部保持通过、类型检查通过、无 i18n 死键回归 | `npx vitest run src/components/video/hooks/__tests__ src/lib/video-editing-agent/__tests__ src/app/api/video-editing-agent/chat/__tests__ src/lib/__tests__/noDeadI18nKeys.test.ts`；`npm run type-check` |

### 7.2 新增测试要点（可照抄骨架）

**(1) `src/components/video/hooks/__tests__/useAgentExecutionState.turnFailure.test.ts`**
（jsdom，仿 `useAgentExecutionState.sessions.test.tsx` 的 `vi.mock('@/lib/video-editing-agent/SSEStreamManager')`）

- `startExecution({body:{}})` → `act(() => stream.config!.onEvent({type:'error', code:'tool_failures', message:'连续 5 次工具调用失败，已停止。请查看失败步骤的具体原因。'}))` →
  断言 `getStatusNow() === 'executing'`（事件本身不终结）→ `await act(async () => stream.config!.onComplete())` →
  断言 `state.status === 'error'` 且 `state.error === null`。
- 无 error 事件 + `onComplete()` → `completed`（对照）。
- `onEvent(error)` → `onEvent(thinking_start)` → 不受影响；`onComplete` → 仍 `error`（error 不会因后续事件被清）。
- `startExecution({onRestart: spy})`；`onEvent(error)` → `stream.config!.onRestart?.(1)`（若 mock 的 manager 直接调 `config.onRestart`）→ `onComplete()` → `completed`。
- 第一次执行发 error → `onComplete()` → `error`；`resetState()` 或直接 `startExecution` 第二次（新 mock manager）无 error → `onComplete()` → `completed`（v2：`resetState()` 用例是 AC-6 的必需项，不是可选）。

**(2) `src/components/video/hooks/__tests__/useAgentExecution.turnFailure.test.ts`**
（复制 `useAgentExecution.yolo.test.ts` 的 vi.mock 结构：mock `SSEStreamManager`、`LocaleContext`，用 fake timers）

- 场景 A（熔断）：`renderAgent({ yolo: true })` → `const stream = await startTurn(result)` →
  `act(() => { stream.config.onEvent({ type:'error', code:'tool_failures', message:'连续 5 次工具调用失败，已停止。请查看失败步骤的具体原因。' }); completeStream(stream); })` →
  `await act(async () => vi.advanceTimersByTimeAsync(50))` → 断言：
  ```ts
  expect({
    status: result.current.agent.executionState.status,
    reason: result.current.agent.lastTurnEnd?.reason,
    followUpSent: result.current.agent.lastTurnEnd?.followUpSent,
    autoContinue: shouldAutoContinue({
      lastTurnEnd: result.current.agent.lastTurnEnd,
      plan: OPEN_PLAN, continueCount: 0, activeConversationId: 'c1',
    }),
  }).toEqual({ status: 'error', reason: 'error', followUpSent: false, autoContinue: false });
  ```
- 场景 B（对照）：同结构但**不**发 error 事件 → `status:'completed'`, `reason:'completed'`。
- 场景 C（`tool_failures` 的 `cause` 显示不回退）：沿用 `useAgentExecution.ordering.test.ts:512-528` 的既有断言不改（它不发 onComplete，状态仍 `executing`）。

**(3) `src/app/api/video-editing-agent/chat/__tests__/turnOutcomeLog.test.ts`**（`// @vitest-environment node`）

需要 mock/注入的依赖（照抄 `src/lib/video-editing-agent/__tests__/chatRoute.researchCancellation.test.ts` 的结构并补齐）：
- `@/lib/server/researchRunClient`：`{ ResearchRunClient: class { close = vi.fn(async () => undefined); controller = new AbortController(); }, researchSnapshot: async () => ({ contextWindow: 128_000, capabilities: null }) }`
  —— **`close` 必须返回 Promise**（v2 / RV-01）：`route.ts:635` 是 `await researchRun.close().catch(() => undefined)`，`vi.fn()` 返回 `undefined` 会让 `.catch` 在 `finally` 抛 `TypeError`，ReadableStream 被 error，`await res.text()` 直接 reject，测试拿不到 SSE 文本。
- `@/lib/video-editing-agent/agent`：
  `createVideoEditingAgent: () => ({ agent: fakeAgent, toolContext: { operations: new Map() } })`；
  `formatErrorDetail: String`；
  `subscribeAgentEvents: vi.fn((_a, _c, send) => { send({ type:'error', code:'tool_failures', message:'…' }); return () => undefined; })`（对照组改为空实现）。
  `fakeAgent` 必须实现 `{ subscribe: () => () => undefined, abort: () => undefined, prompt: async () => undefined, setSteeringMode: () => undefined, steer: () => undefined }`。
- `@/lib/llm/streamLlmChat`：`normalizeApiType: () => 'openai', streamLlmChat: async function* () {}`（思考阶段空跑；也可以直接 mock `@/app/api/video-editing-agent/chat/thinkingPhase` 的 `performThinkingPhase: async () => undefined`）。
- `@/lib/video-editing-agent/skillContext`：`loadSkillIndex: async () => [], buildUserPrompt: () => 'p', loadSkillForTurn: async () => ({ ok:false, reason:'not_found' }), sanitizeMentions: () => []`。
- `@/lib/video-editing-agent/crewSettingsLoader`：`loadCrewSettings: async () => ({ enabled:false, maxParallel:1, memberTimeoutSeconds:10 })`。
- `@/lib/server/agentHostSnapshot` → `{ agentHostSnapshot: async () => null }`；`@/lib/server/agentVisionSnapshot` → `{ agentVisionLimits: async () => null }`。
- `global.fetch` stub：URL 含 `/api/model-settings/resolve/chat` 时返回 `Response.json({ success:true, api_key:'k', api_url:'http://x', model_name:'m' })`；其余返回 `new Response('', { status: 500 })`（`loadMemoryDigest` 会吞掉）。
- 断言：`const res = await POST(new NextRequest('http://localhost:3000/api/video-editing-agent/chat', { method:'POST', body: JSON.stringify({ messages:[{role:'user', content:'go', timestamp:1}] }) }))`；`const text = await res.text()`；
  `expect(text).toContain('"code":"tool_failures"')`；`expect(text).toContain('[DONE]')`；
  `expect(log.mock.calls.map(c => c[0])).not.toContain('[VideoEditingAgent] Agent completed successfully')`；
  `expect(warn.mock.calls.flat().join(' ')).toContain('Agent ended with an error event — not a successful completion')`。
  对照组（`subscribeAgentEvents` 不发 error）：`log` 含成功日志，`warn` 不含新日志。
   spy 要在断言前 `vi.spyOn(console, 'log').mockImplementation(() => {})` / `console.warn`，`afterEach` `vi.restoreAllMocks()`。

### 7.3 运行命令

```bash
# 定向
npx vitest run src/components/video/hooks/__tests__/useAgentExecutionState.turnFailure.test.ts src/components/video/hooks/__tests__/useAgentExecution.turnFailure.test.ts src/app/api/video-editing-agent/chat/__tests__/turnOutcomeLog.test.ts
# 相关回归（改动的两个源文件的既有测试面）
npx vitest run src/components/video/hooks/__tests__/useAgentExecutionState.* src/components/video/hooks/__tests__/useAgentExecution.* src/components/video/hooks/__tests__/useYoloAutoContinue.test.tsx src/lib/video-editing-agent/__tests__/agent.* src/lib/video-editing-agent/__tests__/chatRoute.* src/lib/video-editing-agent/__tests__/yoloAutonomy.test.ts src/lib/video-editing-agent/__tests__/sseStreamManager.* src/lib/video-editing-agent/__tests__/agentEventRouter.* src/components/video/components/VideoChatWindow/timeline/__tests__/TimelineChatPanel.errorCard.test.tsx
# 类型与死键
npm run type-check
npx vitest run src/lib/__tests__/noDeadI18nKeys.test.ts
```

### 7.4 人工验证（桌面端）

1. 启动桌面端 → 打开 YOLO 全自动模式 → 发送一个会连续触发 5 次工具失败的任务（或临时把某个工具打断网/改坏 key 模拟）。
2. 预期：界面出现「连续 5 次工具调用失败，已停止…」提示；**不再**自动出现「继续：把计划里剩下的步骤自己做完…」用户消息；日志中该回合不再出现 `Agent completed successfully`，而是 `Agent ended with an error event — not a successful completion` + 熔断 `Circuit breaker tripped`。
3. 手动再发一条正常消息：应能正常开始新回合并完成（`status` 回到 `completed`、日志出现成功日志）。

---

## 8. 风险与缓解（Risks & mitigations）

| 编号 | 风险 | 影响 | 缓解 |
|---|---|---|---|
| **R-1** | 若未来有人发出「非终态」的 `error` SSE 事件，会把可继续的回合误判为 `error` | 回合被提前归类失败、YOLO 不续跑 | 现状审计（§2）确认 6 个发射点全为终态；在 `types.ts` 的 `error` 成员与 `useAgentExecutionState` 置位处写清契约注释；未来非终态提示必须用新事件类型。测试断言：`error` 事件**仅**在 `onComplete` 时决定终态 |
| **R-2** | `server_timeout`（error + cancelled 序列）、`empty_response`、`provider_*`、`agent_error` 回合的终态从 `completed` 变为 `error`（同族缺陷被顺带修正） | `useContextMemory` 不再在这些失败回合后自动压缩；steering 的排队文本改为回填输入框而不是自动发送；YOLO 不再在失败后续跑 | 这些都是期望行为（失败后自动续跑本身就会复现原 bug）。逐项核对既有测试：`useAgentExecution.effects.test.tsx` 只发 `cancelled` 不发 `error` → 不受影响；`useAgentExecution.ordering.test.ts:512-528` 发 `error` 但不调 `onComplete` → 状态仍 `executing` → 不受影响；`chatRoute.timeoutOrder.test.ts` 只切源码字符串 → 不受影响。运行 §7.3 全量回归确认 |
| **R-3** | `status='error'` 且 `error=null` 时 `TimelineChatPanel` 不显示红色错误卡，用户只看到消息正文里的错误文本 + 顶部通知 | 观感与传输层失败（有卡片）不同 | 刻意如此（D-3，避免重复且更差的泛化文案）。既有 `AgentEventRouter` 的 `setError` + `onNotification('error')` 已保证「用户看到错误提示」（与任务描述的实际现象一致）。若日后要统一卡片，应扩展 `StreamError` 以携带 `AgentStreamErrorCode`，是另一个设计，不在本范围 |
| **R-4** | 重连（`onRestart`）/ 新执行（`startExecution`）/ `resetState` 后失败标记残留或旧标记泄漏 | 错误地拒绝成功回合，或把失败回合误判为成功 | `startExecution`、`onRestart`、`resetState` **三点清零**（v2 / RV-03）+ AC-6 三条单测钉住 |
| **R-5** | `chatRoute.timeoutOrder.test.ts` 用源码索引切片断言 `catch` 分支 | 改动若落入切片区间会让该测试失败 | 新逻辑放在 `try/finally` 之后、`catch` 之外；改完立即运行该测试。已实跑现基线 3 passed |
| **R-6** | 行数/棘轮：`route.ts` 666→≈678、`useAgentExecutionState.ts` 478→≈496，均 < 800 行；`i18n.ts` 不改 | 无 | 不新增 i18n 键；不改 `yoloAutonomy.ts`/`agent.ts` |
| **R-7** | 测试里 fake timers 与 `finishExecution` 的 15s 看门狗相互作用（`advance(50)` 足够让回调链排空） | 测试偶发失败 | 沿用 `useAgentExecution.yolo.test.ts` 既有 harness（`vi.useFakeTimers({toFake:[…setTimeout, Date]})` + `completeStream` + `advance(50)`） |
| **R-8** | 证据里 `error.log` 同时出现 MaxListeners 警告（8439 行） | 与本缺陷无关，可能被误认为同一问题 | 明确列为**范围外**；本 spec 不处理监听器泄漏，如需另开诊断 |
| **R-9** | 路由行为测试需要 mock 较多模块（思考阶段/技能/crew/宿主快照/fetch） | 测试变脆 | 优先直接 mock `thinkingPhase` 与 `turnPrompt` 两个同级模块、`skillContext` 的最小导出；如嫌重，保底可加一条源码断言（成功日志在 `runFailed` 的 `else` 分支内）作为补充，但行为测试是主判据。另：`ResearchRunClient.close` 的 mock 必须返回 Promise（RV-01） |
| **R-10** | （v2 / RV-03）`resetState()` 后被放弃的旧流若送来迟到的 `onComplete`：既有 `finishExecution` 会以新的 `executionId` 捕获并写出终态（原有隐患：迟到的 `completed` 也会写） | 若不清零 `sawServerErrorRef`，该迟到回调会把遗留的 `true` 写成 `error`（新分类下更显眼） | `resetState()` 同步清零 `sawServerErrorRef`（§3.3 (f)）+ AC-6 `resetState` 单测。彻底拒绝迟到回调（例如在 `resetState` 记 `managerRef = null` 后由 `onComplete` 校验实例是否仍为当前 manager）属于既有缺陷的独立修复，不纳入本设计，若实施时顺手加，必须另测 |

---

## 9. 实施顺序（给下游工程师）

1. 改 `useAgentExecutionState.ts`（§3.3 a–g，含 v2 的 `resetState` 清零 (f)），运行 `useAgentExecutionState.sessions` / `.thinking` 既有测试确认不红。
2. 新增 `useAgentExecutionState.turnFailure.test.ts`（§7.2 (1)）。
3. 新增 `useAgentExecution.turnFailure.test.ts`（§7.2 (2)）。
4. 改 `route.ts`（§3.2），新增 `turnOutcomeLog.test.ts`（§7.2 (3)）。
5. 给 `types.ts` 的 `error` 成员补契约注释（不改形状）。
6. 跑 §7.3 全部命令 + §7.4 人工验证；`git status` 确认只动了计划内文件（`docs/plans/circuit-breaker-turn-outcome/spec.md` 之外不放无关文件）。
7. 提交信息按仓库风格：`[fix]: 熔断/终态 error 事件不再归类为 completed，YOLO 不再自动续跑`（不要把 spec 与本修复拆成两个提交时忘记把 spec 一起带上，或按仓库惯例只提交源码与测试并在 spec 里记录提交 hash）。

---

## 评审结论（Review Verdict）

**结论：有条件通过（approved with conditions）** —— 设计方向、根因证据链、不变量与验收标准均成立，与现有代码/协议一致；**0 个未解决 P0、0 个未解决 P1**（§3.3 新增了 `resetState` 清零、§3.2 改为 `enqueue` 成功后再置位、§4 行数估算与 §7.2 (3) 的 `close()` mock 均已按 v2 修订）。合入前须满足以下**实施期条件**（均为执行面约束，不是设计缺陷）：

1. **三点清零必须全做**：`useAgentExecutionState.ts` 的 `sawServerErrorRef` 必须在 `startExecution`、`onRestart`、**`resetState`** 三处清零（§3.3 c/d/f），否则「error → resetState → 迟到 onComplete」会把终态误判为 `error`（RV-03 / R-10）。
2. **`runFailed` 在 `enqueue` 成功后再置位**（§3.2，RV-02）；不要放在 `try` 首行。
3. **路由行为测试的 `ResearchRunClient.close` mock 必须返回 Promise**（§7.2 (3)，RV-01），否则 `await researchRun.close().catch(...)` 会在 `finally` 抛 `TypeError`，`res.text()` 拒绝，AC-4 拿不到断言对象。
4. **改完立即跑三组门禁并全部为绿**：§7.3 的全套 vitest（含既有 `chatRoute.timeoutOrder.test.ts` 的源码切片断言、`useAgentExecutionState.sessions/thinking`、`useAgentExecution.effects/ordering/yolo`、`useYoloAutoContinue.test.tsx`）、`npm run type-check`、`noDeadI18nKeys.test.ts`；再补 §7.4 的桌面端人工验证（YOLO 熔断不再自动续跑、日志不再出现 `Agent completed successfully`）。
5. **仅改计划内文件**：`useAgentExecutionState.ts`、`route.ts` + 三个新测试文件（`types.ts` 仅注释可选）；不改 `agent.ts`、`yoloAutonomy.ts`、`useAgentExecutionSteering.ts`、i18n，不动 SSE 协议形状。

非阻塞遗留（P2，记录在案，不阻断实施）：RV-05（客户端 `onComplete` 的 `Agent message completed` 日志措辞）、RV-06（可选端到端 YOLO hook 联测）、RV-07（`types.ts` 契约注释为可选）、RV-08（`error:null` 不渲染错误卡，刻意如此）、RV-09（Node 22 下 `crypto.randomUUID` 可用，无需 mock）。

评审基线：HEAD `dd9500bd`；实跑 `chatRoute.timeoutOrder.test.ts`（3 passed）与 `chatRoute.researchCancellation.test.ts`（1 passed）。
