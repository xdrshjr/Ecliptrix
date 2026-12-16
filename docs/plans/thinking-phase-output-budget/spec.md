# 思考阶段输出预算（budgetThinkingMessages）设计文档

- 版本：**v2**（评审修订版：见文首「评审记录」与文末「评审结论」）
- 状态：待实现（design-only 交付；本节点只修订设计文档，不修改任何源代码）
- 目录：`docs/plans/thinking-phase-output-budget/`
- 共享黑板定位：`plan/current = {path: "docs/plans/thinking-phase-output-budget", slug: "thinking-phase-output-budget", doc: "spec.md", deliverable: "docs/plans/thinking-phase-output-budget/spec.md"}`
- 适用版本基线：`HEAD = d4e22734`（2026-12-16，分支 `feat/remotion-effects-studio`；行号已按该提交复核）
- 关联设计/诊断：[Agent LLM 流不完整诊断](../../diagnoses/agent-llm-incomplete-stream-on-clean-eof/analysis.md)、`docs/plans/ai-and-manual-editing-reliability-r3/spec.md`

---

## 评审记录（Review Notes）

评审对象：本设计 v1（声称基线 `990a726a`）。评审方法：逐节对照当前 HEAD `d4e22734` 的真实源码（`src/app/api/video-editing-agent/chat/route.ts`、`src/lib/video-editing-agent/modelContextBudget.ts`、`src/lib/llm/streamLlmChat.ts`、`src/lib/video-editing-agent/abortSignals.ts`、`src/lib/video-editing-agent/SSEStreamManager.ts`、`src/lib/video-editing-agent/timeouts.ts`、`src/lib/video-editing-agent/__tests__/modelContextBudget.test.ts`、`capabilityFailures.test.ts`、`chatRoute.timeoutOrder.test.ts`、`chatRoute.researchCancellation.test.ts`）、`vitest.config.ts` 与 `CLAUDE.md` 约定；并实跑 `chatRoute.timeoutOrder.test.ts`（3 passed）确认迁移不会误伤源字符串断言。结论：**0 个 P0**；**6 个 P1 已在 v2 正文直接修订**；**5 个 P2 记录在案**（不阻塞实现）。

### P0（0 条）

无。

### P1（6 条，均已 v2 修正）

| ID | 维度 | 位置 | 问题 | v2 处理 |
|---|---|---|---|---|
| RV-01 | 一致性 / 归因正确性 | §3.2 `resolveThinkingOutputBudget`、§5 日志契约 | v1 代码在 `override` 合法时把 `desired` 改成 `override`（`desired = params.override`）。于是 `override:1024` 时 `maxTokens === desired === 1024`，`classifyThinkingFailure` 判 `maxTokens < desired` 为假 → 归因 `cause=model_truncated`；而 §5 日志契约却写「`cap_too_small`：…或 env 覆盖把上限压小」，与 AC-3「区分模型真截断与配置上限太小」直接矛盾。 | `desired` 改为**恒为模型能力目标值**（普通 2048 / 推理 4096），不受 override 影响；override 只改最终 `maxTokens` 与 `constrainedBy`（`min(override, windowCap, CAP)`，被窗口再次压低时标 `window`）。归因规则保持 `maxTokens < desired → cap_too_small`；推演表、日志契约措辞与 T4/T8 同步。 |
| RV-02 | 一致性（复用既有模块） | §3.4 `thinkingPhase.ts` | v1 写于 `990a726a`；HEAD `d4e22734` 已新增 `src/lib/video-editing-agent/abortSignals.ts`（`combineSignals`：引用去重、`AbortSignal.any` 特性检测、回退分支成对清理）。v1 §3.4 仍手写 `(AbortSignal as any).any([...])` + `eslint-disable`，正是 `agent-abort-signal-listener-leak` spec RV-08 点名要收敛的重复形态。 | §3.4 改用 `import { combineSignals } from '@/lib/video-editing-agent/abortSignals'`，写 `const combinedSignal = combineSignals([thinkingController.signal, signal]);`，删掉手写特性检测与 `any` 强转。 |
| RV-03 | 完整性（import 清单） | §3.5 | 仅删 `budgetThinkingMessages`（:3）与 `appendEditorContext`（:20）不够。逐符号 grep 当前 route（789 行）确认：`streamLlmChat`（:5）唯一使用点在 :137；`ChatMessage`、`MaterialItem`（:30）唯一使用点在 :94-96；`EditorContextPayload`（:23）唯一使用点在 :54/:99——全部在迁出的 :50-172 内。不改会留下 4 个未使用导入（`@typescript-eslint/no-unused-vars` 在 `.eslintrc.json` 为 warn）。 | §3.5 给出迁移后的确切 import 段：`streamLlmChat` 从 :5 删（保留 `normalizeApiType`、`LlmApiType`，:189/:210/:226 仍在用）；:20-24 只留 `readEditorContext`、`readScriptSegments`；:30 只留 `TimelineState`（:366/:545/:589 仍在用）；新增 `import { performThinkingPhase } from './thinkingPhase';`。 |
| RV-04 | 完整性（基线漂移） | 文首、§2、§3.5、§3.1 | v1 写的基线 `990a726a` 与它引用的行号对不上：实测 `990a726a` 的 route 是 :42 `THINKING_TIMEOUT`、:47 `buildThinkingPrompt`、:86 `performThinkingPhase`、:124 timeout；v1 的 :45/:46/:50/:89/:129/:539 实际对应 HEAD `d4e22734`（route 现 789 行，:45-48、:50-87、:89-172、:539-551 逐一核对无误）。 | 文首与 §2 基线统一改为 `HEAD = d4e22734`（2026-12-16，`feat/remotion-effects-studio`），并注明行号已按该提交逐条复核；§2 补一行「route.ts 现 789 行」。 |
| RV-05 | 一致性（推演表语义） | §3.2 推演表最后一行 | v1 表把 `windowTokens=512` 列为 `maxTokens=512`，看起来像 `budgetThinkingMessages` 能返回该结果；实际在 512 窗口下 `limit = window - maxTokens - 2048 = 512 - 512 - 2048 = -2048`，裁剪循环必然先抛 `context_budget_exceeded`（不会返回）。表描述的是 `resolveThinkingOutputBudget` 的输出，不是 `budgetThinkingMessages` 的成功路径。 | 表标题改为「`resolveThinkingOutputBudget` 推演表」，表下加注：`windowTokens=512` 仅描述预算函数；`budgetThinkingMessages` 在该窗口会抛 `context_budget_exceeded`（生产 `researchSnapshot()` 把窗口夹在 16384..1048576，不会进入该区间）。T5 也只测 `resolveThinkingOutputBudget`。 |
| RV-06 | 可行性（测试口径） | §6.1 T4、T8 | 逻辑修正后 T4/T8 的原断言不够：T4 只查 `constrainedBy:'override'`，没有钉住 `desired` 仍为模型目标值；T8 没有覆盖「override 合法但压低上限 → 截断时归因 `cap_too_small`」这个 v2 新保证的核心分支。 | T4 增加 `desired: 2048` 与「override=1024 时 `desired` 不变」断言；T8 增加 `classifyThinkingFailure('LLM_OUTPUT_TRUNCATED', {maxTokens:1024, desired:2048}) === 'cap_too_small'`。顺手明确 T11 的 mock 形状（`{kind:'content',text:'总结'}` 后正常结束）。 |

### P2（5 条，记录在案，不阻塞实现）

| ID | 维度 | 位置 | 说明 | 建议 |
|---|---|---|---|---|
| RV-07 | 完整性（可运维性） | §5 环境变量 | `THINKING_PHASE_MAX_TOKENS` 是新增的进程级开关，但未说明是否登记到 `env.template` / `desktop/scripts/env.template.desktop`（`CLAUDE.md:378`：模板是 `env.template`）。 | 建议实施时在 `env.template` 增加一行注释掉的 `THINKING_PHASE_MAX_TOKENS`（不设值），不强制；不写也不算缺陷（默认推导已够用）。 |
| RV-08 | 完整性（超时耦合） | §3.2、§7 | `thinkingTimeoutMs(4096)=105 s` 与 `streamLlmChat.ts:73` 的内部默认 `AbortSignal.timeout(opts.timeoutMs ?? 120_000)` 只差 15 s；若将来提高 `THINKING_OUTPUT_CAP`，推导超时会越过 120 s，内部超时反而先触发，日志会变成 `cause=timeout` 且难以分辨是谁的超时。 | §7 增加一行风险：`THINKING_OUTPUT_CAP` 与 `streamLlmChat` 默认 120 s 的耦合必须同步改（或显式传 `timeoutMs`）；本次 4096→105 s 现状成立。 |
| RV-09 | 一致性（route 内残留手写） | §3.5 | route.ts:535-538 迁出后仍手写 `(AbortSignal as any).any([thinkingAbort.signal, reqSignal ?? …])`，可选改成 `combineSignals([...])`（`abortSignals` spec RV-08 标为可选）。 | 可选项，不要求本次改（§3.5 已写明调用点 :539-551 之外不动，避免扩大 diff）；实现节点若顺手改为 `combineSignals`，必须保持 `reqSignal` 缺省用全新的永不 abort 信号语义不变。 |
| RV-10 | 一致性（函数长度） | §3.4 | 迁移后的 `performThinkingPhase` 约 80 行，超过 `.claude-index` 的 Google-style 50 行建议（该阈值非 lint 强制，「exceed one only with a comment saying why」）。原 route 内已经是这个形状，本次是逐字搬迁。 | 不重构（非目标）；迁移到新模块时保留现有中文注释说明「逐字迁移、仅改预算/超时/日志」，避免实现节点顺手拆函数造成行为漂移。 |
| RV-11 | 可行性（推理模型识别精度） | §3.2 `REASONING_MODEL_PATTERNS` | `/qwen3/i` 会把非推理的 `qwen3-*` 也判为推理模型（`/thinking/i` 同理可能命中名字里带 `non-thinking` 的模型）；只影响输出上限变 4096（上限非计费量），无误伤功能。 | 保留现状；若实施时想收紧，可用 `/(^|[-_/])qwen3(?!.*instruct)/i` 一类保守规则并在 T2 补负例（`qwen3-next-80b-a3b-instruct` 判 false）。非必须。 |

核对过但不构成问题（v1 已正确）：`modelContextBudget.test.ts:151-158` 两个既有断言在 `maxTokens=2048 / window=16384` 下算术仍成立（`limit=12288`，'旧'.repeat(20000) 约 30k token 仍被删；单条 20k 中文仍抛 `context_budget_exceeded`）；`chatRoute.timeoutOrder.test.ts` 的源切片（`indexOf('timeoutId = setTimeout(')` → `indexOf('}, AGENT_TIMEOUT);')`）在移出思考阶段后仍命中 :626 watchdog，已实跑 3 passed；`chatRoute.researchCancellation.test.ts` 的 `vi.mock('@/lib/llm/streamLlmChat')` 只 mock `normalizeApiType` + `streamLlmChat`，迁出后 `thinkingPhase.ts` 从同一模块导入 `streamLlmChat`，mock 仍生效；`SSEStreamManager.ts:391-392` 收到任意字节（含 `:` 注释心跳）重置 90 s 心跳、`idleTimeoutMs` 默认 30 min（`timeouts.ts:13,16` + `SSEStreamManager.ts:165`），思考最长 105 s 不会触发空闲超时；`streamLlmChat.ts:85` 只认 `signal.reason?.name === 'TimeoutError'`，v2 的 `DOMException('thinking_timeout','TimeoutError')` 与之匹配（Node 20.18 / 22 均有全局 `DOMException`，`tsconfig.json` lib 含 dom）。

---

## 1. 概述（Overview）

桌面端 Agent 每回合开始前会先执行一次「思考阶段」（`performThinkingPhase`，`src/app/api/video-editing-agent/chat/route.ts:89-172`），用 `buildThinkingPrompt` 让模型对用户请求做一次预规划，提示词要求「Output your analysis concisely in bullet points, no more than 300 characters.」。这次调用的输入预算由纯函数 `budgetThinkingMessages`（`src/lib/video-editing-agent/modelContextBudget.ts:104-118`）裁剪，但该函数把输出上限写死为 `const maxTokens = 800;`（:107），并原样经 `streamLlmChat` 作为 `max_tokens` 发给上游。推理型模型（如 deepseek-reasoner / kimi-k2-thinking 等）把思考 token 与答案共享同一个输出上限，800 个 token 远远不够；上游以 `finish_reason=length`（Anthropic 为 `stop_reason=max_tokens`）结束流，`streamLlmChat` 将其判为 `502 LLM_OUTPUT_TRUNCATED`（`streamLlmChat.ts:243-249` 与 `:217-223`），路由只 `console.warn('[ThinkingPhase] LLM call failed:', status, message)` 后 `break`，思考分析为空且只有一行对运维不可分辨原因的日志。2026-12-16 的 frontend.log 本会话出现 5 次、整份日志累计 12 次 `[ThinkingPhase] LLM call failed`，其中 5 次是 `502 LLM_OUTPUT_TRUNCATED`。

本设计只解决这一个缺陷，并把「不可分辨的截断日志」一并修好。核心改动是把写死的 800 换成「按模型能力 + 窗口大小推导的输出预算」：新增纯函数模块 `src/lib/video-editing-agent/thinkingBudget.ts`，集中定义常量、推理模型识别、预算推导、思考阶段超时推导、环境变量覆盖与失败归因分类；`budgetThinkingMessages` 改为接受可选 `{ model, override }` 并返回完整预算对象（向后兼容，老调用只读 `messages`/`maxTokens`）；`performThinkingPhase` 与 `buildThinkingPrompt` 按该 route 目录既有惯例（`turnPrompt.ts` / `runLifecycle.ts`，见 `runLifecycle.ts` 顶部注释「独立成模块是为了让 chat/route.ts 只增加接线代码」）整体移入同目录新文件 `thinkingPhase.ts`，以便对预算接线做真正的行为级单测，同时让已逼近 800 行的 `route.ts` 变短。思考阶段原先固定 `THINKING_TIMEOUT = 30_000` 的墙钟超时改为随预算缩放（2048 → 75 s，4096 → 105 s），并在超时时用 `TimeoutError` 作为 abort 原因，使 `streamLlmChat` 产出 `LLM_TIMEOUT` 而不是被误记成 `LLM_CANCELLED`。失败日志在保留原有 `[ThinkingPhase] LLM call failed:` 前缀的前提下追加结构化字段（`cause`、`maxTokens`、`desired`、`window`、`constrainedBy`、`reasoning`、`model`、`answerChars`、`reasoningChars`），其中 `cause` 明确区分「配置/窗口把上限压小了」（`cap_too_small`）与「模型真的把宽裕上限用光了」（`model_truncated`），满足验收条件中的可诊断性要求。

## 2. 现有代码基线（核对于 HEAD d4e22734）

> 复核说明：`route.ts` 现为 789 行（`d4e22734`，2026-12-16，分支 `feat/remotion-effects-studio`）；以下行号均在该提交逐条核对。`d4e22734` 仅新增 `abortSignals.ts` 并在 route 末尾加了 `runTurnCleanups`，未改 :45-172 的思考阶段代码。

| 位置 | 现状 | 问题 |
|---|---|---|
| `src/lib/video-editing-agent/modelContextBudget.ts:104-118` | `budgetThinkingMessages(input, windowTokens)` 内 `const maxTokens = 800; const limit = windowTokens - maxTokens - 2048;` 返回 `{ messages, maxTokens }` | 800 与模型能力、窗口大小都不相关，推理模型必截断 |
| `src/app/api/video-editing-agent/chat/route.ts:45-48` | `THINKING_TIMEOUT = 30_000`、`THINKING_HEARTBEAT_INTERVAL = 15_000`、`STREAM_KEEPALIVE_INTERVAL_MS = 15_000` | 思考超时固定；若输出预算放大，推理耗时上升会先撞 30 s 墙钟 |
| `route.ts:50-87` | `buildThinkingPrompt(...)` | 纯函数混在 route 文件内，不可单测（Next.js 路由文件只允许导出 HTTP 方法与段配置） |
| `route.ts:89-172` | `performThinkingPhase(...)`，:122-126 调 `budgetThinkingMessages`，:129 `setTimeout(() => thinkingController.abort(), THINKING_TIMEOUT)`，:137-147 `streamLlmChat({... maxTokens: budget.maxTokens })`，:148-151 错误分支只打 `warn` 后 `break`，:163 发 `thinking_end` | 预算来源不可观测；截断原因不可分辨；超时被 abort 后 `signal.reason` 是 AbortError → `streamLlmChat.ts:85` 记成 `LLM_CANCELLED` |
| `src/lib/llm/streamLlmChat.ts:217-223` / `:243-249` | 上游 `stop_reason=max_tokens` / `finish_reason=length` → `streamError(502, 'LLM_OUTPUT_TRUNCATED')` | 语义正确，不改；已有 `capabilityFailures.test.ts` 第 4、13 例钉住 |
| `src/lib/video-editing-agent/__tests__/modelContextBudget.test.ts:151-158` | 用 2 参数调用 `budgetThinkingMessages`，断言 messages 裁剪与 `context_budget_exceeded` 抛出 | 回归基线，必须继续通过 |
| `src/lib/server/researchRunClient.ts:163-175` | `researchSnapshot()` 把 `contextWindow` 夹在 `16384..1048576`，失败默认 128000 | 生产上 `windowTokens >= 16384`，`floor(window/8) >= 2048` |
| `src/lib/video-editing-agent/SSEStreamManager.ts:391-392`、:108-113、:165 | 收到任意字节（含 `:` 注释心跳）即 `resetHeartbeat()`；idle 定时器只在 `tool_call/tool_result/text_delta/thinking_delta` 重置；`idleTimeoutMs` 默认 `AGENT_IDLE_TIMEOUT_MS + CLIENT_IDLE_GRACE_MS = 30 min` | 思考阶段变长不影响连接存活（心跳 15 s 一次），但必须在文档里写明理由 |
| `src/lib/video-editing-agent/__tests__/chatRoute.timeoutOrder.test.ts` | 用源字符串切片检查 route 的 watchdog：`indexOf('timeoutId = setTimeout(')` → `indexOf('}, AGENT_TIMEOUT);')` | 移出思考阶段后该切片仍命中 watchdog（思考阶段已不在 route 内），断言保持成立（实施后必须重跑验证） |

## 3. 技术设计（Technical design）

### 3.1 总体架构

```
chat/route.ts (接线)
  └─ performThinkingPhase (chat/thinkingPhase.ts, 原样迁移 + 预算接线)
        ├─ buildThinkingPrompt (chat/thinkingPhase.ts, 原样迁移)
        ├─ budgetThinkingMessages (lib/video-editing-agent/modelContextBudget.ts, 改签名)
        │     └─ resolveThinkingOutputBudget (lib/video-editing-agent/thinkingBudget.ts, 新增纯函数)
        ├─ thinkingTimeoutMs / parseThinkingOverride / classifyThinkingFailure (同上新增模块)
        └─ streamLlmChat (lib/llm/streamLlmChat.ts, 不改)
```

不变量：

1. **单一预算推导点**：`maxTokens` 只在 `resolveThinkingOutputBudget` 里算；`modelContextBudget.ts` 与 `thinkingPhase.ts` 都不得再出现字面量 800 或其它输出上限常数。
2. **纯函数可测**：`thinkingBudget.ts` 不 import 任何运行时模块（无 `server-only`、无 `process.env` 读取、无 I/O）。环境变量只在 `thinkingPhase.ts` 读取一次并作为参数传入。
3. **SSE 契约不变**：事件序列仍是 `thinking_start` → `thinking_delta`* → `thinking_end`（失败时同样在 `break` 后发 `thinking_end`，解析出的部分分析仍先以 `thinking_delta` 送达用户）。`types.ts` 的 `SSEEvent` 不新增成员，前端零改动。
4. **`streamLlmChat` 语义不变**：`finish_reason=length` 仍产出 `502 LLM_OUTPUT_TRUNCATED`，不因本需求放宽（已有测试钉住）。
5. **方向性**：思考阶段只一次调用、输入很小（system prompt + 最近 6 条对话 + 当前 user），`max_tokens` 是上限而非计费量，因此把预算放大到 2048/4096 的代价可忽略。

### 3.2 新模块 `src/lib/video-editing-agent/thinkingBudget.ts`（完整实现）

```ts
/**
 * thinkingBudget.ts — 思考阶段输出预算、超时推导与失败归因的纯函数。
 * 设计基线：docs/plans/thinking-phase-output-budget/spec.md
 * 不读取 process.env，不做 I/O；环境变量由调用方解析后传入。
 */

/** 普通模型：思考提示词要求「<=300 字符」，2048 留了约 6 倍余量（旧值 800）。 */
export const THINKING_DEFAULT_OUTPUT_TOKENS = 2048;
/** 推理型模型：思考 token 与答案共享输出上限，给到与主循环相同的 4096。 */
export const THINKING_REASONING_OUTPUT_TOKENS = 4096;
/** 硬上限：与 budgetModelContext 在 128k 窗口下的 4096 上限一致。 */
export const THINKING_OUTPUT_CAP = 4096;
/** 极小窗口下的下限：宁可压缩输入，也不再退化成 800 以下。 */
export const THINKING_OUTPUT_FLOOR = 512;

/** 与 budgetModelContext 相同的输入保留区（原 2048 字面量）。 */
export const THINKING_INPUT_RESERVE_TOKENS = 2048;

const REASONING_MODEL_PATTERNS: readonly RegExp[] = [
  /deepseek[-_ ]?r\d/i,                 // deepseek-r1, deepseek-r1-distill-qwen
  /deepseek[-_ ]?reasoner/i,
  /reasoner/i,
  /qwq/i,
  /thinking/i,                          // kimi-k2-thinking, qwen3-*-thinking, claude-*-thinking
  /glm[-_ ]?z1/i,
  /minimax[-_ ]?m1/i,
  /qwen3/i,
  /(?:^|[-_/])o[1-4](?:$|[-_./])/i,     // o1, o3, o3-mini, o4-mini
  /gpt[-_ ]?5/i,
];

export function isReasoningModel(model?: string): boolean {
  if (!model) return false;
  return REASONING_MODEL_PATTERNS.some(pattern => pattern.test(model));
}

export interface ThinkingOutputBudget {
  /** 最终发给上游的 max_tokens：永远在 [FLOOR, CAP] 内。 */
  maxTokens: number;
  /**
   * 模型能力目标值：普通 2048 / 推理 4096。**不受 override 影响**——
   * override 是运维强制压低/抬高上限，不是模型能力。
   * classifyThinkingFailure 用 `maxTokens < desired` 区分「上限被压小」与「模型真的截断」。
   */
  desired: number;
  /** 是否识别为推理型模型。 */
  reasoning: boolean;
  /** 实际使用的窗口（无效值归一为 128000）。 */
  windowTokens: number;
  /** 限制来源：'window' = 被 floor(window/8) 封顶；'override' = 环境变量；'none'。 */
  constrainedBy: 'none' | 'window' | 'override';
}

export function resolveThinkingOutputBudget(params: {
  windowTokens: number;
  model?: string;
  override?: number;
}): ThinkingOutputBudget {
  const windowTokens =
    Number.isFinite(params.windowTokens) && params.windowTokens > 0
      ? Math.floor(params.windowTokens)
      : 128000;
  const reasoning = isReasoningModel(params.model);
  const desired = reasoning ? THINKING_REASONING_OUTPUT_TOKENS : THINKING_DEFAULT_OUTPUT_TOKENS;
  const overrideValid = params.override !== undefined &&
    params.override >= THINKING_OUTPUT_FLOOR &&
    params.override <= THINKING_OUTPUT_CAP;
  // override 只是上限，不抬高模型目标值（T4）：与 desired 取小。
  const target = overrideValid ? Math.min(params.override!, desired) : desired;
  const windowCap = Math.max(THINKING_OUTPUT_FLOOR, Math.floor(windowTokens / 8));
  const maxTokens = Math.min(target, windowCap, THINKING_OUTPUT_CAP);
  // 归因优先级：真正压低 maxTokens 的那一层才是 constrainedBy。
  const constrainedBy: ThinkingOutputBudget['constrainedBy'] =
    maxTokens < target ? 'window'
      : overrideValid && maxTokens < desired ? 'override'
        : 'none';
  return { maxTokens, desired, reasoning, windowTokens, constrainedBy };
}

/** 解析 `THINKING_PHASE_MAX_TOKENS`：只接受 [FLOOR, CAP] 的整数，其余一律 undefined。 */
export function parseThinkingOverride(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const value = Number(raw.trim());
  return Number.isSafeInteger(value) &&
    value >= THINKING_OUTPUT_FLOOR && value <= THINKING_OUTPUT_CAP
    ? value : undefined;
}

export const THINKING_TIMEOUT_BASE_MS = 30_000;
export const THINKING_TIMEOUT_PER_1K_TOKENS_MS = 15_000;

/** 预算越大，允许的思考墙钟越长：2048→75s，4096→105s，512→45s。 */
export function thinkingTimeoutMs(maxTokens: number): number {
  const safe = Number.isFinite(maxTokens) && maxTokens > 0
    ? maxTokens : THINKING_DEFAULT_OUTPUT_TOKENS;
  return THINKING_TIMEOUT_BASE_MS + Math.ceil(safe / 1000) * THINKING_TIMEOUT_PER_1K_TOKENS_MS;
}

export type ThinkingFailureCause = 'model_truncated' | 'cap_too_small' | 'timeout' | 'other';

/**
 * 截断归因：maxTokens 小于模型能力目标值 desired（desired 恒为 2048 普通 / 4096 推理，
 * 不受 override 影响），说明是上限被窗口或 env 覆盖压小 → cap_too_small；
 * 相等则说明模型真的把宽裕上限用光了 → model_truncated。
 */
export function classifyThinkingFailure(
  code: string | undefined,
  budget: Pick<ThinkingOutputBudget, 'maxTokens' | 'desired'>,
): ThinkingFailureCause {
  if (code === 'LLM_OUTPUT_TRUNCATED') {
    return budget.maxTokens < budget.desired ? 'cap_too_small' : 'model_truncated';
  }
  if (code === 'LLM_TIMEOUT') return 'timeout';
  return 'other';
}
```

**`resolveThinkingOutputBudget` 数值推演表**（`windowCap = max(512, floor(windowTokens / 8))`；`desired` 恒为模型能力目标值）：

| 模型 | `windowTokens` | `desired` | `windowCap` | `override` | `maxTokens` | `constrainedBy` | 截断时归因 |
|---|---:|---:|---:|---:|---:|---|---|
| 普通（gpt-4o 等） | 128000 | 2048 | 16000 | — | **2048** | none | model_truncated |
| 普通 | 16384 | 2048 | 2048 | — | **2048** | none | model_truncated |
| 推理（deepseek-reasoner 等） | 128000 | 4096 | 16000 | — | **4096** | none | model_truncated |
| 推理 | 16384 | 4096 | 2048 | — | **2048** | window | **cap_too_small** |
| 普通 + `override=1024` | 128000 | 2048 | 16000 | 1024 | **1024** | override | **cap_too_small** |
| 推理 + `override=1024` | 16384 | 4096 | 2048 | 1024 | **1024** | override | **cap_too_small** |
| 推理 + `override=4096` | 16384 | 4096 | 2048 | 4096 | **2048** | window | **cap_too_small** |
| 任意 | 512（异常输入） | 2048/4096 | 512 | — | **512** | window | cap_too_small |

> 注：`windowTokens=512` 一行只描述 `resolveThinkingOutputBudget` 的纯函数输出；`budgetThinkingMessages` 在该窗口下 `limit = window - maxTokens - 2048 = -2048`，裁剪循环会抛 `context_budget_exceeded`，不会成功返回。生产 `researchSnapshot()` 把窗口夹在 `[16384, 1048576]`，因此 128k 默认窗口下推理模型拿 4096，16384 最小窗口下也至少 2048（旧值 800 的 2.5 倍）；只有 `THINKING_PHASE_MAX_TOKENS` 强制压低或窗口被设到 8192 以下，才会进入 `cap_too_small` 区间。
>
> 归因口径（与 `classifyThinkingFailure` 一致）：`maxTokens < desired` → `cap_too_small`（被窗口或 env 覆盖压小）；`maxTokens === desired` → `model_truncated`（模型真的把宽裕上限用光）。`constrainedBy` 表示「实际生效并压低了目标值的那一层」：先看窗口是否压低 `target`，否则看合法 override 是否压低 `desired`。

### 3.3 `budgetThinkingMessages` 改造（`src/lib/video-editing-agent/modelContextBudget.ts`）

把 :104-118 的现有函数替换为下面的版本；其余函数不动。文件顶部新增：

```ts
import {
  resolveThinkingOutputBudget,
  THINKING_INPUT_RESERVE_TOKENS,
  type ThinkingOutputBudget,
} from './thinkingBudget';
```

替换后的函数（保持原有「保留 system 与最新 user、其余从旧到新删除、删不动就抛 `context_budget_exceeded`、不修改入参」的语义）：

```ts
/** 思考阶段的规划请求预算；`options` 可带模型名与 env 覆盖（见 thinkingBudget.ts）。 */
export interface ThinkingBudgetResult extends ThinkingOutputBudget {
  messages: { role: string; content: string }[];
}

export function budgetThinkingMessages(
  input: { role: string; content: string }[],
  windowTokens: number,
  options: { model?: string; override?: number } = {},
): ThinkingBudgetResult {
  const messages = [...input];
  const budget = resolveThinkingOutputBudget({
    windowTokens,
    model: options.model,
    override: options.override,
  });
  const maxTokens = budget.maxTokens;
  const limit = budget.windowTokens - maxTokens - THINKING_INPUT_RESERVE_TOKENS;
  const latestUser = [...messages].reverse().find(message => message.role === 'user');
  const estimate = () =>
    bytesToTokens(byteLength({ messages }) + 16 * messages.length + 1024);
  while (estimate() > limit) {
    const index = messages.findIndex(message => message.role !== 'system' && message !== latestUser);
    if (index < 0) throw new Error('context_budget_exceeded');
    messages.splice(index, 1);
  }
  return { messages, ...budget };
}
```

兼容性说明：

- 返回对象新增 `desired / reasoning / windowTokens / constrainedBy`，旧调用方（现测试）只读 `messages`，`maxTokens` 仍存在。
- 两个既有断言在 `maxTokens=2048`、`window=16384`（`limit=12288`）下的算术核对：用例一三条消息（助手消息 `'旧'.repeat(20000)` 的 UTF-8 字节 ≈ 60000 → 估 ≈ 30000 token）> 12288，仍会被删掉 → `messages` 仍等于 `[input[0], input[2]]`；用例二单条 `'中'.repeat(20000)` 无论 system 还是 latestUser 都是它本身，无其它可删项 → 仍抛 `context_budget_exceeded`。两个用例**无需修改**。
- `options.model` 缺省等价于「非推理模型」→ 2048，比旧值 800 更安全，不依赖建模是否命中识别规则。

### 3.4 思考阶段整体迁出 route：`src/app/api/video-editing-agent/chat/thinkingPhase.ts`（新文件）

把 `route.ts:45-48` 的 `THINKING_TIMEOUT`（删除，改由 `thinkingTimeoutMs` 推导）/`THINKING_HEARTBEAT_INTERVAL`（15_000，随迁）与 `:50-87 buildThinkingPrompt`、`:89-172 performThinkingPhase` 整体迁入。签名的函数参数列表与现有调用点（`route.ts:539-551`）**保持一致**，只把内部预算与超时改掉。完整目标形态：

```ts
import { budgetThinkingMessages } from '@/lib/video-editing-agent/modelContextBudget';
import {
  classifyThinkingFailure,
  parseThinkingOverride,
  thinkingTimeoutMs,
} from '@/lib/video-editing-agent/thinkingBudget';
import { streamLlmChat, type LlmApiType } from '@/lib/llm/streamLlmChat';
import { combineSignals } from '@/lib/video-editing-agent/abortSignals';
import {
  appendEditorContext,
  type EditorContextPayload,
} from '@/lib/video-editing-agent/editorContextPrompt';
import type { SSEEvent } from '@/lib/video-editing-agent/types';
import type { ChatMessage, TimelineState, MaterialItem } from '@/types';

const THINKING_HEARTBEAT_INTERVAL = 15_000;

export interface ThinkingPhaseConfig {
  apiUrl: string;
  apiKey: string;
  model: string;
  providerType?: string;
  apiType: LlmApiType;
}

/** 与现 route.ts:50-87 逐字一致，不改提示词（含「no more than 300 characters」）。 */
export function buildThinkingPrompt(
  userMessage: string,
  timelineState: TimelineState | null,
  materials: MaterialItem[],
  editorContext: EditorContextPayload | null = null,
): string { /* 原样迁移 */ }

/** 让思考阶段的超时 abort 以 TimeoutError 作为 reason，
 *  streamLlmChat.ts:85 据此产出 LLM_TIMEOUT 而不是 LLM_CANCELLED。 */
function thinkingTimeoutReason(): Error {
  return typeof DOMException === 'function'
    ? new DOMException('thinking_timeout', 'TimeoutError')
    : Object.assign(new Error('thinking_timeout'), { name: 'TimeoutError' });
}

export async function performThinkingPhase(
  send: (data: SSEEvent | string) => void,
  encoder: TextEncoder,
  controller: ReadableStreamDefaultController,
  userMessage: string,
  conversationHistory: ChatMessage[],
  timelineState: TimelineState | null,
  materials: MaterialItem[],
  config: ThinkingPhaseConfig,
  signal: AbortSignal,
  editorContext: EditorContextPayload | null = null,
  contextWindowTokens = 128000,
): Promise<void> {
  let thinkingHeartbeatId: ReturnType<typeof setInterval> | null = null;

  try {
    send({ type: 'thinking_start' });

    thinkingHeartbeatId = setInterval(() => {
      try {
        controller.enqueue(encoder.encode(': heartbeat\n\n'));
      } catch {
        if (thinkingHeartbeatId !== null) {
          clearInterval(thinkingHeartbeatId);
          thinkingHeartbeatId = null;
        }
      }
    }, THINKING_HEARTBEAT_INTERVAL);

    const recentHistory = conversationHistory.slice(-6, -1);
    const thinkingPrompt = buildThinkingPrompt(userMessage, timelineState, materials, editorContext);
    const budget = budgetThinkingMessages(
      [
        { role: 'system', content: thinkingPrompt },
        ...recentHistory.map(m => ({ role: m.role, content: m.content })),
        { role: 'user', content: userMessage },
      ],
      contextWindowTokens,
      {
        model: config.model,
        override: parseThinkingOverride(process.env.THINKING_PHASE_MAX_TOKENS),
      },
    );

    const thinkingController = new AbortController();
    const timeoutId = setTimeout(
      () => thinkingController.abort(thinkingTimeoutReason()),
      thinkingTimeoutMs(budget.maxTokens),
    );

    // 复用既有 abortSignals.combineSignals（d4e22734 新增）：引用去重 +
    // AbortSignal.any 特性检测 + 旧运行时回退分支成对清理监听，不再手写 any 强转。
    const combinedSignal = combineSignals([thinkingController.signal, signal]);

    let answerChars = 0;
    let reasoningChars = 0;

    try {
      for await (const event of streamLlmChat({
        config: {
          apiUrl: config.apiUrl,
          apiKey: config.apiKey,
          model: config.model,
          apiType: config.apiType,
        },
        messages: budget.messages,
        maxTokens: budget.maxTokens,
        signal: combinedSignal,
      })) {
        if (event.kind === 'error') {
          const cause = classifyThinkingFailure(event.code ?? event.message, budget);
          // 前缀 '[ThinkingPhase] LLM call failed:' 保持原样（既有日志检索依赖它），
          // 追加字段让「模型真的截断」与「上限被压小」在日志里可区分。
          console.warn(
            '[ThinkingPhase] LLM call failed:',
            event.status,
            event.message,
            `cause=${cause} maxTokens=${budget.maxTokens} desired=${budget.desired}` +
            ` window=${budget.windowTokens} constrainedBy=${budget.constrainedBy}` +
            ` reasoning=${budget.reasoning} model=${config.model}` +
            ` answerChars=${answerChars} reasoningChars=${reasoningChars}`,
          );
          break;
        }
        if (event.kind === 'content') {
          answerChars += event.text.length;
          send({ type: 'thinking_delta', content: event.text });
        } else if (event.kind === 'reasoning') {
          // 推理通道的思考正文仍不展示给用户，只计数用于诊断。
          reasoningChars += event.text.length;
        }
      }
    } finally {
      clearTimeout(timeoutId);
    }

    send({ type: 'thinking_end' });
  } catch (error) {
    console.warn('[ThinkingPhase] Error (continuing to execution):', error);
    try { send({ type: 'thinking_end' }); } catch { /* already closed */ }
  } finally {
    if (thinkingHeartbeatId !== null) {
      clearInterval(thinkingHeartbeatId);
    }
  }
}
```

### 3.5 `src/app/api/video-editing-agent/chat/route.ts` 改动

1. 删除 :45-46 的 `THINKING_TIMEOUT`、`THINKING_HEARTBEAT_INTERVAL`（`STREAM_KEEPALIVE_INTERVAL_MS` 保留，`route.ts` 主循环仍在用）与 :50-172 的 `buildThinkingPrompt`、`performThinkingPhase`。
2. import 段（逐符号核对当前 789 行 route，以下符号唯一使用点都在迁出的 :50-172 内，必须一并删除，否则残留未使用导入）：
   - 删 `import { budgetThinkingMessages } from '@/lib/video-editing-agent/modelContextBudget';`（:3）。
   - :5 改为 `import { normalizeApiType, type LlmApiType } from '@/lib/llm/streamLlmChat';`（`streamLlmChat` 仅 :137 使用；`normalizeApiType` :210/:226、`LlmApiType` :189 仍在用）。
   - :20-24 的 `editorContextPrompt` 命名导入只留 `readEditorContext`、`readScriptSegments`；删 `appendEditorContext` 与 `type EditorContextPayload`（`EditorContextPayload` 仅 :54/:99 使用；`readEditorContext` :353、`readScriptSegments` :599 仍在用）。
   - :30 改为 `import type { TimelineState } from '@/types';`（`ChatMessage`、`MaterialItem` 仅 :94-96 使用；`TimelineState` :366/:545/:589 仍在用）。
   - 新增 `import { performThinkingPhase } from './thinkingPhase';`。
3. 调用点 `route.ts:539-551` 完全不变（同名函数、同参数顺序、同 `contextWindowTokens`）。
4. 迁移是逐字移动，不改任何 SSE/abort/心跳逻辑（唯一例外是 RV-02：改用既有 `combineSignals` 替代手写 `AbortSignal.any` 强转）；route 内 :535-538 的 `thinkingCombinedSignal` 手写合并保持不变（见 P2 RV-09）。`chatRoute.timeoutOrder.test.ts` 的切片断言见 §6 验证项。
5. `route.ts` 行数从 789 降到约 675 行（删除 124 行 + 改 import），低于 800 行红线。

### 3.6 操作序列（一次回合的思考阶段）

1. 路由 `POST` 进入流，解析配置 `config = await getConfig()` 与 `snapshot = await researchSnapshot()`，得 `contextWindowTokens`（16384..1048576）。
2. `performThinkingPhase` 发 `thinking_start`，启动 15 s 注释心跳（`:` 开头的 SSE 注释）。
3. `budgetThinkingMessages` 内部调 `resolveThinkingOutputBudget({windowTokens, model: config.model, override: parseThinkingOverride(process.env.THINKING_PHASE_MAX_TOKENS)})`：
   - 识别推理模型 → `desired=4096`，否则 2048；
   - 合法 override → `target = min(override, 4096)`，否则 `target = desired`；
   - `windowCap = max(512, floor(window/8))`；
   - `maxTokens = min(target, windowCap, 4096)`；
   - `constrainedBy`：`maxTokens < target → 'window'`，否则 `override 合法且 maxTokens < desired → 'override'`，否则 `'none'`；
   - `limit = window - maxTokens - 2048`，从旧到新删非 system、非最新 user 的消息，删不动抛 `context_budget_exceeded`。
4. 以 `thinkingTimeoutMs(maxTokens)` 设墙钟：`setTimeout(() => thinkingController.abort(TimeoutError), …)`，用 `combineSignals([thinkingController.signal, signal])` 与路由级 `signal` 合并成 `combinedSignal`。
5. `streamLlmChat({ messages: budget.messages, maxTokens: budget.maxTokens, … })`：
   - 正常：`content` → `thinking_delta`；`reasoning` 只计入 `reasoningChars`；
   - 错误：`classifyThinkingFailure(event.code ?? event.message, budget)` → 单行 `console.warn`（原前缀 + 结构字段）→ `break` → 仍发 `thinking_end` → 回合继续主循环（失败非致命，行为不变）；
   - 超时：`thinkingController` 以 `TimeoutError` abort → `streamLlmChat` 产出 `code: 'LLM_TIMEOUT'` → 日志 `cause=timeout`。
6. 若用户 Stop：路由级 `thinkingAbort`/`reqSignal` 触发 `LLM_CANCELLED` → `cause=other`；外层 `abortTriggered` 照旧短路主循环。

## 4. 文件 / 模块变更计划

| 文件 | 操作 | 一行意图 |
|---|---|---|
| `docs/plans/thinking-phase-output-budget/spec.md` | 新增 | 本设计文档（仅设计节点） |
| `src/lib/video-editing-agent/thinkingBudget.ts` | 新增 | 纯函数：常量、推理模型识别、`resolveThinkingOutputBudget`、`parseThinkingOverride`、`thinkingTimeoutMs`、`classifyThinkingFailure` |
| `src/lib/video-editing-agent/modelContextBudget.ts` | 修改 | `budgetThinkingMessages` 增加可选 `{ model, override }`，改用 `resolveThinkingOutputBudget`，返回预算对象（:104-118 及顶部 import） |
| `src/app/api/video-editing-agent/chat/thinkingPhase.ts` | 新增 | 从 route 逐字迁出 `buildThinkingPrompt`、`performThinkingPhase`，接线新预算/超时/归因日志 |
| `src/app/api/video-editing-agent/chat/route.ts` | 修改 | 删除 :45-46、:50-172；改 import；调用点 :539-551 不变 |
| `src/lib/video-editing-agent/__tests__/thinkingBudget.test.ts` | 新增 | 纯函数全分支单测（下表 8 例） |
| `src/lib/video-editing-agent/__tests__/modelContextBudget.test.ts` | 修改 | 追加 `budgetThinkingMessages` 新选项与新返回字段的 2 例；既有 2 例不动 |
| `src/app/api/video-editing-agent/chat/__tests__/thinkingPhase.test.ts` | 新增 | mock `streamLlmChat`，断言 maxTokens、日志 cause 字段、SSE 事件序列（3 例） |

不修改：`src/lib/llm/streamLlmChat.ts`、`src/lib/video-editing-agent/types.ts`、任何前端组件、任何 Python 后端文件、`config/*.yaml`。

## 5. 接口设计（Interface design）

无 REST/WS 新增；以下为模块级接口与配置面。

```ts
// src/lib/video-editing-agent/thinkingBudget.ts
export const THINKING_DEFAULT_OUTPUT_TOKENS: 2048;
export const THINKING_REASONING_OUTPUT_TOKENS: 4096;
export const THINKING_OUTPUT_CAP: 4096;
export const THINKING_OUTPUT_FLOOR: 512;
export const THINKING_INPUT_RESERVE_TOKENS: 2048;
export const THINKING_TIMEOUT_BASE_MS: 30_000;
export const THINKING_TIMEOUT_PER_1K_TOKENS_MS: 15_000;

export function isReasoningModel(model?: string): boolean;
export function resolveThinkingOutputBudget(params: {
  windowTokens: number; model?: string; override?: number;
}): ThinkingOutputBudget;
export function parseThinkingOverride(raw: string | undefined): number | undefined;
export function thinkingTimeoutMs(maxTokens: number): number;
export function classifyThinkingFailure(
  code: string | undefined,
  budget: Pick<ThinkingOutputBudget, 'maxTokens' | 'desired'>,
): 'model_truncated' | 'cap_too_small' | 'timeout' | 'other';

export interface ThinkingOutputBudget {
  maxTokens: number; desired: number; reasoning: boolean;
  windowTokens: number; constrainedBy: 'none' | 'window' | 'override';
}

// src/lib/video-editing-agent/modelContextBudget.ts（签名变化，向后兼容）
export function budgetThinkingMessages(
  input: { role: string; content: string }[],
  windowTokens: number,
  options?: { model?: string; override?: number },
): ThinkingBudgetResult; // = ThinkingOutputBudget & { messages: {role;content}[] }

// src/app/api/video-editing-agent/chat/thinkingPhase.ts（新模块，签名沿用）
export function buildThinkingPrompt(userMessage, timelineState, materials, editorContext?): string;
export async function performThinkingPhase(
  send, encoder, controller, userMessage, conversationHistory,
  timelineState, materials, config: ThinkingPhaseConfig, signal,
  editorContext?, contextWindowTokens?,
): Promise<void>;
```

**环境变量**（可选运维阀门，不落库、不加设置面板）：

| 变量 | 合法值 | 缺省 | 语义 |
|---|---|---|---|
| `THINKING_PHASE_MAX_TOKENS` | 整数 `512..4096` | 未设置（走模型推导） | 手动强制思考阶段 `max_tokens`；越界/非法静默忽略并回退推导值（`parseThinkingOverride` 返回 `undefined`）。**不改 `desired`**：override 小于模型目标值（如普通模型 2048 配 1024）时，截断归因 `cap_too_small`（`constrainedBy=override`）；override 大于模型目标值（如普通模型配 4096）时按目标值走（`maxTokens = min(4096, windowCap)`，若被窗口压低标 `window`）。 |

> 该变量是否需要写入 `env.template` / `desktop/scripts/env.template.desktop` 为 P2 可选项（RV-07），不阻塞实现。

**日志契约（新增字段、保留前缀）**，一行一条：

```
[ThinkingPhase] LLM call failed: 502 LLM_OUTPUT_TRUNCATED cause=model_truncated maxTokens=4096 desired=4096 window=128000 constrainedBy=none reasoning=true model=deepseek-reasoner answerChars=0 reasoningChars=0
[ThinkingPhase] LLM call failed: 502 LLM_OUTPUT_TRUNCATED cause=cap_too_small maxTokens=2048 desired=4096 window=16384 constrainedBy=window reasoning=true model=deepseek-reasoner answerChars=120 reasoningChars=900
[ThinkingPhase] LLM call failed: 502 LLM_OUTPUT_TRUNCATED cause=cap_too_small maxTokens=1024 desired=2048 window=128000 constrainedBy=override reasoning=false model=gpt-4o answerChars=0 reasoningChars=0
[ThinkingPhase] LLM call failed: 504 LLM_TIMEOUT cause=timeout maxTokens=4096 desired=4096 window=128000 constrainedBy=none reasoning=true model=deepseek-reasoner answerChars=0 reasoningChars=0
```

- `cause=model_truncated`：`maxTokens == desired`（已给足，模型确实用到上限）。
- `cause=cap_too_small`：`maxTokens < desired`（窗口 `floor(window/8)` 或 env 覆盖把上限压小）。
- `cause=timeout`：`LLM_TIMEOUT`。`cause=other`：网络/协议/取消等其它错误。
- `answerChars` / `reasoningChars` 分别是已送达的正文与仅计数的推理通道字符数，用于判断截断时是否已有部分分析（`answerChars>0` 表示用户已经看到部分计划）。

**SSE 事件**：零变化。前端 `useAgentExecutionState`（`thinking_start` / `thinking_end`）、`AgentEventRouter`、`AgentStateManager`、`SSEDStreamManager` 均不改。

## 6. 测试与验收标准（Testing & acceptance criteria）

### 6.1 新增/修改的测试

`src/lib/video-editing-agent/__tests__/thinkingBudget.test.ts`（新，8 例）：

| # | 用例 | 断言 |
|---|---|---|
| T1 | 普通模型 128k | `resolveThinkingOutputBudget({windowTokens:128000, model:'gpt-4o'})` → `{maxTokens:2048, desired:2048, reasoning:false, constrainedBy:'none'}`（明确不等于 800） |
| T2 | 推理模型识别（`it.each`） | `['deepseek-reasoner','deepseek-r1-0528','o3-mini','kimi-k2-thinking','qwq-32b','gpt-5','Qwen3-235B']` 全部 `isReasoningModel === true`，128k 下 `maxTokens === 4096` |
| T3 | 窗口封顶 | 16384 下普通模型 `{maxTokens:2048, constrainedBy:'none'}`；推理模型 `{maxTokens:2048, desired:4096, constrainedBy:'window'}` |
| T4 | override | 普通模型 128k + `override:1024` → `{maxTokens:1024, desired:2048, constrainedBy:'override'}`（`desired` 不随 override 变）；推理模型 128k + `override:1024` → `{maxTokens:1024, desired:4096, constrainedBy:'override'}`；`override:4096` 施于普通模型 128k → `{maxTokens:2048, desired:2048, constrainedBy:'none'}`（override 只是上限，不抬高模型目标值）；`override:99999` 与 `override:1` 被忽略 → `constrainedBy:'none'`；推理模型 16384 + `override:4096` → `{maxTokens:2048, constrainedBy:'window'}`（窗口优先） |
| T5 | 极小窗口 | 仅测 `resolveThinkingOutputBudget({windowTokens:512, model:'gpt-4o'})` → `{maxTokens:512, constrainedBy:'window'}`（注：`budgetThinkingMessages` 在 512 窗口会抛 `context_budget_exceeded`，不要用 T5 去调它） |
| T6 | 上限封顶 | `windowTokens:1048576, model:'deepseek-reasoner'` → `maxTokens === THINKING_OUTPUT_CAP (4096)` |
| T7 | 超时推导 | `thinkingTimeoutMs(2048)===75_000`、`(4096)===105_000`、`(512)===45_000`；非法入参 `thinkingTimeoutMs(0)`/`thinkingTimeoutMs(NaN)` 回落到默认 2048 → `75_000` |
| T8 | 归因分类 + 覆盖解析 | `classifyThinkingFailure('LLM_OUTPUT_TRUNCATED', {maxTokens:2048, desired:4096})==='cap_too_small'`；`{maxTokens:4096, desired:4096}` → `'model_truncated'`；`{maxTokens:1024, desired:2048}` → `'cap_too_small'`（v2 新保证：override 压低上限也归 `cap_too_small`）；`'LLM_TIMEOUT'` → `'timeout'`；`'LLM_NETWORK_ERROR'` → `'other'`；`parseThinkingOverride('2048')===2048`、`' 4096 '===4096`、`'abc'/'100'/'99999'/undefined === undefined` |

`src/lib/video-editing-agent/__tests__/modelContextBudget.test.ts`（追加 2 例，既有 2 例不动）：

```ts
it('思考预算随模型与窗口放大：推理模型 128k → 4096，普通模型 128k → 2048', () => {
  const input = [{ role: 'system', content: 'rules' }, { role: 'user', content: 'current' }];
  expect(budgetThinkingMessages(input, 128000, { model: 'deepseek-reasoner' }))
    .toMatchObject({ maxTokens: 4096, reasoning: true, constrainedBy: 'none' });
  expect(budgetThinkingMessages(input, 128000)).toMatchObject({ maxTokens: 2048, reasoning: false });
  expect(budgetThinkingMessages(input, 16384, { model: 'deepseek-reasoner' }))
    .toMatchObject({ maxTokens: 2048, constrainedBy: 'window' });
});

it('override 合法时生效，非法时静默回退', () => {
  const input = [{ role: 'user', content: 'current' }];
  expect(budgetThinkingMessages(input, 128000, { override: 1024 }))
    .toMatchObject({ maxTokens: 1024, constrainedBy: 'override' });
  expect(budgetThinkingMessages(input, 128000, { override: 99999 }))
    .toMatchObject({ maxTokens: 2048, constrainedBy: 'none' });
});
```

`src/app/api/video-editing-agent/chat/__tests__/thinkingPhase.test.ts`（新，3 例，`// @vitest-environment node`，`vi.mock('@/lib/llm/streamLlmChat', ...)` 只 mock `streamLlmChat`）：

- T9 推理模型 `deepseek-reasoner`、`contextWindowTokens=128000`：mock 先 `yield {kind:'content',text:'计划'}` 再 `yield {kind:'error',status:502,code:'LLM_OUTPUT_TRUNCATED',message:'LLM_OUTPUT_TRUNCATED'}`；断言 `streamLlmChat` 首次调用参数 `toMatchObject({ maxTokens: 4096 })`；`console.warn`（`vi.spyOn`）里存在一条同时含 `[ThinkingPhase] LLM call failed:` 与 `cause=model_truncated` 与 `maxTokens=4096` 的拼接文本；`events.map(e => e.type)` 等于 `['thinking_start','thinking_delta','thinking_end']`（部分分析已送达、结尾仍发 `thinking_end`）。
- T10 `contextWindowTokens=16384`、`deepseek-reasoner`：断言 `maxTokens: 2048` 且日志含 `cause=cap_too_small`、`constrainedBy=window`。
- T11 普通模型 `gpt-4o`、128000、mock 正常两个 `content` chunk（`{kind:'content',text:'分析'}`、`{kind:'content',text:'总结'}`）后自然结束：断言 `maxTokens: 2048` 且 `events` 为 `['thinking_start','thinking_delta','thinking_delta','thinking_end']`。
- T11b（v2 补充，可选但推荐）`vi.stubEnv('THINKING_PHASE_MAX_TOKENS', '1024')` + 普通模型 128000：mock 返回 `{kind:'error',status:502,code:'LLM_OUTPUT_TRUNCATED',message:'LLM_OUTPUT_TRUNCATED'}`；断言 `maxTokens: 1024`、日志含 `cause=cap_too_small`、`constrainedBy=override`、`desired=2048`；`afterEach` 加 `vi.unstubAllEnvs()` 恢复。

测试桩说明：`send(data)` 收到对象时推入数组、收到字符串（`[DONE]`）忽略；`encoder = new TextEncoder()`；`controller = { enqueue: () => undefined } as unknown as ReadableStreamDefaultController`；`performThinkingPhase` 的 `finally` 会 `clearTimeout` 与 `clearInterval`，测试无需 fake timers。`afterEach` 中 `vi.restoreAllMocks()` 恢复 `console.warn`，`vi.unstubAllEnvs()` 恢复环境变量。注意 `thinkingPhase.ts` 从 `@/lib/llm/streamLlmChat` 只导入 `streamLlmChat`（不依赖 `normalizeApiType`），mock 工厂只需提供 `streamLlmChat`（若同时提供 `normalizeApiType` 也无害）。

### 6.2 验收标准（对应任务 Acceptance criteria）

| AC | 标准 | 验证方式 |
|---|---|---|
| AC-1 | 推理型模型在 128k 窗口下思考阶段发送的 `max_tokens` 为 4096，普通模型 2048，不再是固定 800 | T2/T9/T1/T11 |
| AC-2 | 更小窗口按 `floor(window/8)` 封顶且标明 `constrainedBy=window`，最小不低于 512 | T3/T5/T6 |
| AC-3 | 截断日志可通过 `cause=model_truncated` 与 `cause=cap_too_small` 区分；同一条日志含 `maxTokens/desired/window/constrainedBy/reasoning/model/answerChars/reasoningChars`；既有 `[ThinkingPhase] LLM call failed:` 前缀不变 | T9/T10 |
| AC-4 | 思考阶段超时随预算缩放（2048→75 s、4096→105 s），超时以 `TimeoutError` abort 并归因为 `cause=timeout` | T7/T8 |
| AC-5 | `budgetThinkingMessages` 既有裁剪/抛错契约不回归，2 参数调用仍可用 | `modelContextBudget.test.ts` 原 2 例 + T12 两例 |
| AC-6 | 源文件不再出现 `const maxTokens = 800`；route.ts 不保留思考阶段实现体（只 import 与调用） | 实施后 `grep -n "maxTokens = 800" src/lib/video-editing-agent/modelContextBudget.ts` 无结果（注：`modelContextBudget.ts:142` 的 `budgetModelContext` 里仍有 `Math.min(4096, Math.floor(windowTokens / 8))`，那是主循环预算，不在本 AC 范围）；`grep -n "performThinkingPhase" src/app/api/video-editing-agent/chat/route.ts` 只有 import 与调用 2 行；`grep -nE "streamLlmChat|ChatMessage|MaterialItem|EditorContextPayload|appendEditorContext" src/app/api/video-editing-agent/chat/route.ts` 无结果（v2 补充的 import 清理验收） |
| AC-7 | SSE 事件序列与前端零改动；`chatRoute.timeoutOrder.test.ts` 仍绿 | T9/T11 + 运行该测试 |
| AC-8 | 全量检查绿色 | 见下方命令清单 |

实施完成后依次运行（Windows cmd，逐条执行，不用 `&&`）：

```bat
npx vitest run src/lib/video-editing-agent/__tests__/thinkingBudget.test.ts src/lib/video-editing-agent/__tests__/modelContextBudget.test.ts "src/app/api/video-editing-agent/chat/__tests__" src/lib/video-editing-agent/__tests__/capabilityFailures.test.ts src/lib/video-editing-agent/__tests__/chatRoute.timeoutOrder.test.ts
npm run type-check
npm run lint
```

真实验证（人工，桌面端）：以 `deepseek-reasoner`（或任一推理模型）模型完成一次普通编辑指令，确认 frontend.log / error.log 中不再出现 `[ThinkingPhase] LLM call failed: 502 LLM_OUTPUT_TRUNCATED cause=model_truncated`，且回合开始前界面出现思考分析文本；若出现，日志必须带完整的 `cause=` 字段。

## 7. 风险与缓解（Risks & mitigations）

| 风险 | 影响 | 缓解 |
|---|---|---|
| 思考阶段单次调用最长 75–105 s，位于主循环之前 | 用户等预规划变慢；连接超时 | 15 s `: heartbeat` 注释帧保持连接（`SSEStreamManager.ts:391-392` 收到任意字节即重置 90 s 心跳；idle 30 min 只在活动事件重置，思考阶段远小于 30 min）；超时上限 105 s 有界；`thinking_delta`（内容）同时重置客户端活动计时 |
| 推理模型识别漏掉新模型名 | 该模型只拿 2048 而非 4096，极端冗长思考仍可能截断 | 默认已是 800 的 2.5 倍；日志 `cause=model_truncated` + `model=` 可直接据此扩充 `REASONING_MODEL_PATTERNS`；运维可用 `THINKING_PHASE_MAX_TOKENS=4096` 全局兜底 |
| 识别误伤非推理模型（名称含 `thinking`/`qwen3` 等） | 仅 `max_tokens` 上限变为 4096，模型仍按提示输出 ~300 字符 | `max_tokens` 是上限不是计费；无功能影响 |
| 迁移 `performThinkingPhase` 触犯 route 源字符串测试 | `chatRoute.timeoutOrder.test.ts` 红 | 迁出后 `timeoutId = setTimeout(` 首次出现即 watchdog（思考阶段已不在 route），切片仍含 `code: 'server_timeout'` 与 `triggerAbort('server_timeout')` 且顺序不变；实施后必须跑该测试实测 |
| 上限放大导致模型「跑题」输出更长分析 | 思考文本变长 | 提示词「no more than 300 characters」不变；上限 4096 有界；`answerChars` 记录在日志可观察 |
| 移出 ~110 行后 route.ts 的 import 残留（`appendEditorContext` 未用） | `npm run lint` 失败 | 变更表已列明删除该命名导入；以 lint 为准核对 |
| 窗口被用户设得很小（<16384 不会发生：`researchSnapshot` 夹在 16384..1048576） | 截断归因会显示 `cap_too_small` | 这是本设计期望的诊断行为：日志明确指向窗口而非模型 |
| 预算上限与 `streamLlmChat` 内部 120 s 超时耦合（RV-08） | 若将来提高 `THINKING_OUTPUT_CAP`，`thinkingTimeoutMs` 会越过 `streamLlmChat.ts:73` 的 `AbortSignal.timeout(opts.timeoutMs ?? 120_000)`，内部超时先触发且日志归因为 `cause=timeout`、难分辨是谁的超时 | 当前 4096→105 s < 120 s 成立；调整 `THINKING_OUTPUT_CAP` 时必须同步调 `streamLlmChat` 的 `timeoutMs` 或显式传 `timeoutMs`（§9 实施注意已列入） |
| `THINKING_PHASE_MAX_TOKENS` 未写入环境模板（RV-07，P2） | 运维不知有这个阀门 | 在 `env.template` 加一行注释掉的开关；不强制，默认推导已覆盖 |

## 8. 非目标（Non-goals）

- 不放宽 `streamLlmChat` 对 `finish_reason=length` / `stop_reason=max_tokens` 的 502 语义；不改 `capabilityFailures.test.ts` 既有断言。
- 不为思考阶段增加自动重试（一次 turn 一次调用，预算已覆盖思考+答案；重试会让等待与费用翻倍）。
- 不新增设置面板项/后端 system_settings 类别（仅通过可选环境变量提供运维阀门）。
- 不改变 `buildThinkingPrompt` 的文案（含 300 字符约束）。
- 不改前端思考节点的渲染与 SSE 事件类型。

## 9. 实施注意（对齐下游节点）

- 严格按 §4 文件表改，不顺手重构 `route.ts` 其它部分、不动 `modelFormat.ts`/`agent.ts` 的 `maxTokens: 4096`。
- 新模块不得 `import 'server-only'`（需在 vitest node 环境直接 import）；`thinkingPhase.ts` 内读取 `process.env.THINKING_PHASE_MAX_TOKENS` 只在调用点读一次。
- 本次评审节点只改了 `spec.md`（v1→v2），未改任何源代码；实现节点按 §4 文件表执行。
- **v2 必须同时落实的三处硬约束**（对应评审记录 RV-01/02/03）：
  1. `resolveThinkingOutputBudget` 的 `desired` 恒为模型目标值（2048/4096），**不得**被 override 覆盖；override 只影响 `target`/`maxTokens`/`constrainedBy`（RV-01）。
  2. `thinkingPhase.ts` 用 `combineSignals([thinkingController.signal, signal])`（来自 `@/lib/video-editing-agent/abortSignals`，d4e22734 已存在），不手写 `(AbortSignal as any).any`（RV-02）。
  3. `route.ts` 迁移后删净 4 个未使用导入：`streamLlmChat`、`ChatMessage`、`MaterialItem`、`EditorContextPayload`（连同 `appendEditorContext`、`budgetThinkingMessages`、`THINKING_TIMEOUT`、`THINKING_HEARTBEAT_INTERVAL`）；以 `npm run lint` 为准（RV-03）。
- 若将来调整 `THINKING_OUTPUT_CAP`（现 4096），必须同步检查 `streamLlmChat.ts:73` 的内部默认 `120_000` 超时，避免 `thinkingTimeoutMs` 越过它（RV-08）。
- 完成后按下游流程更新实施记录/如有偏差补充「实施过程发现的方案缺陷」一节（本设计文档已为 v2 评审版）。

---

## 评审结论（Review Verdict）

**有条件通过**（approved with conditions）。

评审结论：v1 的根因定位（`budgetThinkingMessages` 写死 `maxTokens = 800` → 推理模型共享思考+答案 token 必然撞 `finish_reason=length` → `502 LLM_OUTPUT_TRUNCATED`，route 仅 warn 后 `break`）与源码逐条吻合（`modelContextBudget.ts:105-118`、`route.ts:89-172`、`streamLlmChat.ts:217-223/243-249`）；核心方案（`thinkingBudget.ts` 纯函数推导 + `budgetThinkingMessages` 向后兼容扩展 + `performThinkingPhase` 迁出 route + 超时随预算缩放 + 结构化 `cause=` 日志）方向正确、范围适度、不新增依赖、不改 SSE/前端/`streamLlmChat` 契约，**无 P0**；**6 条 P1 已全部在 v2 正文修订完毕**（RV-01 ~ RV-06），**5 条 P2 记录在案**（RV-07 ~ RV-11，不阻塞实现）。可进入实现阶段，但须满足以下条件：

1. **归因口径（RV-01）**：`desired` 恒为模型能力目标值（普通 2048 / 推理 4096），override 不改 `desired`；`maxTokens < desired → cap_too_small`、`== → model_truncated`；`constrainedBy` 按「窗口压 `target` → `window`，否则合法 override 压 `desired` → `override`，否则 `none`」判定；实现须与 §3.2 代码及 §5 日志契约一字一致，并被 T4/T8/T10/T11b 覆盖。
2. **复用既有信号工具（RV-02）**：`thinkingPhase.ts` 必须使用 `combineSignals`（`src/lib/video-editing-agent/abortSignals.ts`，d4e22734 已提交），不得再写 `(AbortSignal as any).any` 特性检测。
3. **import 清干净（RV-03）**：按 §3.5 的逐符号清单删 `streamLlmChat`、`ChatMessage`、`MaterialItem`、`EditorContextPayload` 等未使用导入；`npm run lint` 0 error、`npm run type-check` 0 error。
4. **基线以 v2 为准（RV-04）**：实现按 `HEAD = d4e22734` 的行号（route 789 行）执行；若实现时 HEAD 已前进、行号漂移，以符号名定位（`THINKING_TIMEOUT` / `THINKING_HEARTBEAT_INTERVAL` / `buildThinkingPrompt` / `performThinkingPhase` / `budgetThinkingMessages` 的 `const maxTokens = 800`），不得按旧行号盲改。
5. **测试口径（RV-05/06）**：T5 只测 `resolveThinkingOutputBudget`，不要用 `budgetThinkingMessages` 在 `window=512` 下断言成功；T4 增加 `desired` 不变的断言；T8 增加 `{maxTokens:1024, desired:2048} → cap_too_small`。
6. **不破既有门**：`modelContextBudget.test.ts` 原 2 例不改且仍绿；`chatRoute.timeoutOrder.test.ts` 仍绿（已实跑 3 passed）；`capabilityFailures.test.ts` 第 4/13 例不动；`chatRoute.researchCancellation.test.ts` 的 mock 仍生效。

不阻塞实现的 P2（RV-07 ~ RV-11）已记录在文首评审记录中，实现节点可顺手采纳（env.template 注释行、120 s 耦合提示、route :535 可选统一 `combineSignals`、保持逐字迁移说明、`qwen3` 误伤可选收紧）。若实现过程中发现任一 P1 条件无法满足（尤其 RV-01 归因口径或 RV-03 lint 门），须回到设计修订，不得降级验收口径。

### 本次评审核对过的关键事实（证据）

- `git rev-parse --short HEAD` = `d4e22734`（`feat/remotion-effects-studio`，2026-12-16）；`git log --oneline 990a726a..HEAD -- modelContextBudget.ts route.ts streamLlmChat.ts modelContextBudget.test.ts` 仅 `d4e22734` 一次（只新增 `abortSignals.ts` 接线与 route 末尾 `runTurnCleanups`，未改思考阶段区域）。
- `src/app/api/video-editing-agent/chat/route.ts` 现 789 行；`grep -n` 核对 :3 `budgetThinkingMessages`、:5 `normalizeApiType, streamLlmChat, LlmApiType`、:20-24 `appendEditorContext/readEditorContext/readScriptSegments/EditorContextPayload`、:30 `ChatMessage, TimelineState, MaterialItem`、:45-48 常量、:50-87 `buildThinkingPrompt`、:89-172 `performThinkingPhase`、:539-551 调用点、:626 `timeoutId = setTimeout(`（watchdog）。
- `src/lib/video-editing-agent/modelContextBudget.ts:105-118`：`const maxTokens = 800;`（:107）；`:142` `budgetModelContext` 的 `Math.min(4096, ...)` 为另一预算，不动。
- `src/lib/llm/streamLlmChat.ts:73` 默认 `timeoutMs ?? 120_000`；`:85` 仅 `signal.reason?.name === 'TimeoutError'` 才判 `LLM_TIMEOUT`；`:217-223` / `:243-249` 产出 `502 LLM_OUTPUT_TRUNCATED`。
- `src/lib/video-editing-agent/abortSignals.ts` 已存在（d4e22734），导出 `combineSignals` 等 6 函数，`combineSignals` 内部做 `Set` 去重 + `AbortSignal.any` 特性检测 + 回退清理。
- `src/lib/video-editing-agent/timeouts.ts:13,16`：`AGENT_IDLE_TIMEOUT_MS=1_800_000`、`CLIENT_IDLE_GRACE_MS=60_000`；`SSEStreamManager.ts:165` 默认 idle 30 min、`:167` `heartbeatTimeout=90_000`、`:391-392` 任意字节重置心跳 → 思考最长 105 s 安全。
- `npx vitest run src/lib/video-editing-agent/__tests__/chatRoute.timeoutOrder.test.ts` → **3 passed**（移出思考阶段不会误伤源切片断言）。
- `src/lib/video-editing-agent/__tests__/modelContextBudget.test.ts:151-158` 2 个既有用例在 `maxTokens=2048 / window=16384`（`limit=12288`）下算术仍成立。


---

## 实施过程发现的方案缺陷

### D-01：`override > desired` 时 `resolveThinkingOutputBudget` 抬高普通模型的 `maxTokens`

- 发现位置：实现 `thinkingBudget.ts` 后跑 T4 单测失败。
- 现象：§3.2 代码写 `const target = overrideValid ? Math.min(params.override!, THINKING_OUTPUT_CAP) : desired;`。当普通模型（`desired=2048`）配 `override=4096` 时，`target = min(4096, 4096) = 4096`、`maxTokens = min(4096, windowCap=16000, 4096) = 4096`、`constrainedBy='none'`——与 §6.1 T4「`override:4096` 施于普通模型 128k → `{maxTokens:2048, desired:2048, constrainedBy:'none'}`（override 只是上限，不抬高模型目标值）」以及 §5「override 大于模型目标值时按目标值走」直接矛盾。根因是 RV-01 修订时把 `desired` 与 override 解耦了，但 `target` 那一行仍写 `Math.min(override, CAP)`，没有与 `desired` 取小。
- 修正：`const target = overrideValid ? Math.min(params.override!, desired) : desired;`（`desired` 本身已 ∈ {2048, 4096} ≤ `THINKING_OUTPUT_CAP`，故 `maxTokens = Math.min(target, windowCap, CAP)` 仍 ≤ CAP）。§3.2 代码片段已同步修正。
- 影响：仅影响 `override > desired` 这一非法方向的边界（T4 的「override 只是上限」断言）；`override < desired` 的 `cap_too_small` 归因口径（RV-01）不变。
