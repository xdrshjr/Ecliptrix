# 诊断报告：Agent 剪辑链路在「流正常结束」时误报 502 `LLM_INCOMPLETE_STREAM`

- **Bug 标识**：`agent-llm-incomplete-stream-on-clean-eof`
- **报告类型**：根因诊断（本节点不产出修复代码）
- **取证对象**：`desktop/release/win-unpacked` 打包产物运行时日志
  （`%APPDATA%\ecliptrix-desktop\logs\`）
- **取证时间窗**：最近一次运行 `2026-11-29T00:57Z ~ 04:38Z`
- **严重级别**：P1（用户可感知功能失败：Agent 无法稳定剪辑）
- **验证程度说明**：
  - **根因一（主因）已运行时确证** —— 见 §2.3，用最小用例实测：同一条上游流仅差一个尾随换行，即从「成功」翻转为 `502 LLM_INCOMPLETE_STREAM`（`repro.test.ts` 五组用例全绿）。
  - 根因二、四为**静态验证**（逐行核对 `path:NN`）+ **日志实测**（打包产物真实运行）双重支撑。
  - 根因三的「可观测性缺陷」层已确证；其具体死因仍标注「待运行时确认」，不冒充已验证结论。

---

## 1. 问题描述

用户在桌面端（`desktop/release/win-unpacked/Ecliptrix.exe`）使用 Agent 剪辑视频时，编辑过程反复失败。最近一次运行的日志呈现出**四类互相牵连的报错**，其中前两类构成同一个失败回合（相隔 ~70 ms）：

```log
[2026-11-29T02:32:42.386Z] [frontend:stderr] [ThinkingPhase] LLM call failed: 502 LLM_INCOMPLETE_STREAM
[2026-11-29T02:32:42.459Z] [frontend:stderr] [VideoEditingAgent] systemPrompt 20215 chars exceeds L0 ceiling 19800
[2026-11-29T02:34:04.932Z] [frontend:stderr] [ThinkingPhase] LLM call failed: 502 LLM_INCOMPLETE_STREAM
[2026-11-29T02:34:05.003Z] [frontend:stderr] [VideoEditingAgent] systemPrompt 20208 chars exceeds L0 ceiling 19800
[2026-11-29T02:36:56.584Z] [frontend:stderr] [VideoEditingAgent] systemPrompt 20317 chars exceeds L0 ceiling 19800
[2026-11-29T02:41:22.947Z] [frontend:stderr] [ThinkingPhase] LLM call failed: 502 LLM_INCOMPLETE_STREAM
[2026-11-29T02:41:23.015Z] [frontend:stderr] [VideoEditingAgent] systemPrompt 20292 chars exceeds L0 ceiling 19800
```

```log
[2026-11-29T02:23:14.462Z] [ERROR]  [process] service backend exited unexpectedly (code=1)
[2026-11-29T02:46:42.348Z] [ERROR]  [process] service backend exited unexpectedly (code=1)
[2026-11-29T04:38:38.964Z] [WARN]   [process] Effects unavailable: effects exited before becoming healthy
[2026-11-29T02:24:20.284Z] [WARN]   [process] Effects unavailable: effects did not become healthy within 30s (http://127.0.0.1:18323/v1/health)
```

**用户侧症状**：Agent 的「思考」阶段无输出即中断；即便继续执行，系统提示词也已超出预算上限 408–517 字符；随后后端以 `code=1` 无痕退出，特效服务始终不健康。表现为「Agent 剪辑不可靠」。

**关键反直觉点**：`LLM_INCOMPLETE_STREAM`（流不完整）这个名字把工程师引向「网络抖动 / 上游截断」，但下面会证明——**它在「上游完全成功」时同样会被触发**。这是本次诊断的核心。

---

## 2. 复现步骤

### 2.1 环境准备（一次性）

```bat
cd /d M:\takoAI\Ecliptrix
npm install
```

确认已安装桌面端打包产物并存在运行时日志目录：

```bat
dir M:\takoAI\Ecliptrix\desktop\release\win-unpacked\Ecliptrix.exe
dir "%APPDATA%\ecliptrix-desktop\logs"
```

### 2.2 复现路径 A —— 从真实日志取证（最快，已在本次执行）

```bat
:: 只看最近一次运行的四类报错，不要被历史 401 洪水淹没
python -c "import io;L=io.open(r'C:\Users\jdqqj\AppData\Roaming\ecliptrix-desktop\logs\error.log',encoding='utf-8',errors='replace').read().splitlines();[print(x[:240]) for x in L[-40:]]"
```

预期看到 §1 中列出的 `LLM_INCOMPLETE_STREAM` / `exceeds L0 ceiling` / `backend exited unexpectedly` 三连。

### 2.3 复现路径 B —— 最小用例（不需要真实上游）

把下面这段**内联断言**加到任意一次性 vitest 文件里运行，即可脱离网络复现「上游完美结束、客户端仍判失败」：

```ts
// 一次性复现（验证完即可删除）
import { streamLlmChat } from '@/lib/llm/streamLlmChat';

// 上游「教科书式成功」的 OpenAI SSE：normal finish_reason，且末帧不带尾随换行
const body = 'data: {"choices":[{"delta":{"content":"分析完成"}}]}\n\n'
           + 'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n'
           + 'data: [DONE]';   // ← 注意：整条流以 [DONE] 结尾，但没有 "\n"

const events: unknown[] = [];
for await (const e of streamLlmChat({
  config: { apiUrl: 'https://fixture.invalid', apiKey: 'k', model: 'm', apiType: 'openai' },
  messages: [],
})) events.push(e);
console.log(events.at(-1));
```

运行：

```bat
npx vitest run <你创建的一次性文件>
```

**实测输出（已执行，非推断）**：

```bat
npx vitest run --config docs/diagnoses/agent-llm-incomplete-stream-on-clean-eof/repro.config.ts --reporter=verbose
```

```
[REPRO A] last event = {"kind":"error","status":502,"code":"LLM_INCOMPLETE_STREAM","message":"LLM_INCOMPLETE_STREAM"}
[REPRO A] 全部事件 = content,error
[REPRO B] last event = {"kind":"content","text":"分析完成"}
[REPRO C] last event = {"kind":"content","text":"分析完成"}
[REPRO D] last event = {"kind":"error","status":502,"code":"LLM_INCOMPLETE_STREAM","message":"LLM_INCOMPLETE_STREAM"}
[REPRO E] last event = {"kind":"error","status":502,"code":"LLM_INCOMPLETE_STREAM","message":"LLM_INCOMPLETE_STREAM"}

Test Files  1 passed (1)
     Tests  5 passed (5)
```

**五组用例的对照结论（决定性证据）**：

| 用例 | 上游流的差异 | 实测末事件 | 判定 |
|---|---|---|---|
| **A** | `content` + `finish_reason:'stop'` + `[DONE]`，**无尾随换行** | `error / 502 / LLM_INCOMPLETE_STREAM` | ❌ **缺陷复现** |
| **B** | 与 A **完全相同**，仅 `[DONE]` 后多一个 `\n\n` | `content`（正常） | ✅ 成功 |
| **C** | Anthropic `message_stop`（有终止出口） | `content`（正常） | ✅ 成功（证明分支不对称） |
| **D** | OpenAI `finish_reason:'length'` | `error / LLM_INCOMPLETE_STREAM` | ⚠️ 与真截断共用错误码 |
| **E** | 真断流，无任何终止帧 | `error / LLM_INCOMPLETE_STREAM` | ✅ 应当保留 |

**A 与 B 的唯一差别是一个尾随换行，结果却是「失败」与「成功」的天壤之别。** 这一对照把 §3.1(a) 的「`buffer` 尾帧被 `:176` 丢弃」从读码推断**升级为运行时确证**：`[DONE]` 落在 `:180` 留下的残行里，`done` 分支直接判失败，从未回头处理它。同时 C 证明 Anthropic 分支有 `message_stop` 出口，与 A 对照即坐实了 OpenAI 分支缺少成功出口（§3.1b）。

> 该用例的等价形态已被现有测试反向固化为契约，见 `src/lib/video-editing-agent/__tests__/capabilityFailures.test.ts:101-106`（用例名「没有终止帧 → 判定截断」）。它是本缺陷的**回归证据**：测试断言了错误行为，因此修缺陷必须同时改这条断言。

### 2.4 复现路径 C —— 端到端（真实桌面端）

```bat
cd /d M:\takoAI\Ecliptrix\desktop
npm run dev
```

1. 进入视频编辑任务，选择已配置好 LLM（OpenAI 兼容）的模型；
2. 输入任意剪辑指令（例如「把这个脚本剪成 30 秒横屏」）并发送；
3. 观察：思考阶段无内容输出，同时在 `%APPDATA%\ecliptrix-desktop\logs\error.log` 追加 `[ThinkingPhase] LLM call failed: 502 LLM_INCOMPLETE_STREAM`；
4. 继续观察紧随其后的 `systemPrompt N chars exceeds L0 ceiling 19800`。

### 2.5 评审独立复核（本节点重跑 + 反例检验）

本节由评审节点补充，目的是把上文「已确证」的部分再独立走一遍，并主动寻找**反例**。所有结论均来自本节点实测，不引用前节点的口述。

**复核 1：重跑 §2.3 的最小用例（独立复现）**

```bat
npx vitest run --config docs/diagnoses/agent-llm-incomplete-stream-on-clean-eof/repro.config.ts --reporter=verbose
```

实测输出（2026-11-29 本节点执行，与 §2.3 记录逐字一致）：

```
[REPRO A] last event = {"kind":"error","status":502,"code":"LLM_INCOMPLETE_STREAM","message":"LLM_INCOMPLETE_STREAM"}
[REPRO A] 全部事件 = content,error
[REPRO B] last event = {"kind":"content","text":"分析完成"}
[REPRO C] last event = {"kind":"content","text":"分析完成"}
[REPRO D] last event = {"kind":"error","status":502,"code":"LLM_INCOMPLETE_STREAM","message":"LLM_INCOMPLETE_STREAM"}
[REPRO E] last event = {"kind":"error","status":502,"code":"LLM_INCOMPLETE_STREAM","message":"LLM_INCOMPLETE_STREAM"}

  Test Files  1 passed (1)
       Tests  5 passed (5)
```

结论：**根因一(a) 可独立复现，不依赖前节点机器状态。**

**复核 2：反例检验 —— 报告把缺陷讲窄了**

报告 §2.3 把 A 与 B 的差异归结为「一个尾随换行」。这个对照本身成立，但它不是缺陷的**一般形式**，而是一个特例。依据是同一批用例里的 **E**：

```
data: {"choices":[{"delta":{"content":"partial"}}]}\n\n      ← 注意：带完整尾随换行
```

E 的流**以 `\n\n` 正常结尾**，`buffer` 在 EOF 时为空，却仍被判 `LLM_INCOMPLETE_STREAM`。这证明：

> **只要没有 `[DONE]`（或 `[DONE]` 落在残行里），EOF 就必然报 502 —— 与是否带尾随换行无关。**

因此根因一更准确、也更宽的表述是：**`:176` 把「EOF」无条件等同于「流不完整」**，唯一的成功出口被绑死在 `data: [DONE]` 这一帧上（§3.1b）。这条更宽的表述带来两个直接后果：

1. **触发面比报告写的大**：任何「只发 `finish_reason:'stop'`、不发 `[DONE]` 就关闭连接」的 OpenAI 兼容实现，100% 失败，且与字节切分无关。日志中出现过的 dashscope/qwen 系正是常见的一类。
2. **它是候选修复 A 的正确性依据**：修 A 时不能只补「残行处理」，必须补「终止感知」（`finish_reason ∈ {stop,length}` 也算终止帧），否则 E 类场景依旧红。

**复核 3：排除替代解释（避免误把别的故障当成主因）**

| 替代解释 | 检验 | 结论 |
|---|---|---|
| 思考阶段 30s 超时（`route.ts:44` `THINKING_TIMEOUT = 30_000`） | 超时走 `signal.aborted` → `streamLlmChat` 的 `catch` → `LLM_TIMEOUT` / HTTP **504**（`streamLlmChat.ts:85-86`） | 与日志的 **502** 不符，**排除** |
| 上游返回非 200（401/429 洪水） | 走 `:152-156`，错误码为 `LLM_AUTHENTICATION_ERROR`/`LLM_RATE_LIMITED` | 与日志错误码不符，**排除** |
| 上游返回非 `text/event-stream` | 走 `:157-160`，码为 `LLM_PROTOCOL_ERROR` | 不符，**排除** |
| JSON 解析失败 | 走 `:195-197`，码为 `LLM_PROTOCOL_ERROR` | 不符，**排除** |

即：`LLM_INCOMPLETE_STREAM` 这个码在 `src/` 内只有 **3 个产生点**（本节点 `grep` 实测）：

```
src/lib/llm/streamLlmChat.ts:176   EOF 分支（主因）
src/lib/llm/streamLlmChat.ts:206   Anthropic stop_reason=max_tokens
src/lib/llm/streamLlmChat.ts:220   OpenAI finish_reason=length
```

能同时解释「同一个码、每回合都出现、且错误码确为 502」的，只有这三处；其中 `:206` 仅对 Anthropic 生效，`:220` 已在 §3.1(d) 单列。**替代解释已被排除到只剩报告的判断。**

**复核 4：本节点未能复核的部分（诚实标注）**

- §1 的四类日志原文（E-1 ~ E-5）取自前节点对 `%APPDATA%\ecliptrix-desktop\logs\` 的取证，**本节点未重新读取该目录**（运行时日志目录在本节点不可达），故日志证据的时效性以 §1/附录 A 记录为准，不予加码。
- 因此本报告的**决定性证据不依赖日志**，而是依赖 §2.3/§2.5 的**代码级最小复现**——这一点是评审认可该报告强度的主要原因。

---

## 3. 根因分析

### 3.1 根因一（主因）：`readStream` 在 EOF 时丢弃缓冲区尾帧，且 OpenAI 分支缺少「正常终止」出口

**定位**：`src/lib/llm/streamLlmChat.ts` 的 `readStream()`（`:151`）。

**(a) EOF 时 `buffer` 尾部被直接丢弃**

```ts
// src/lib/llm/streamLlmChat.ts:172-180
while (true) {
  signal?.throwIfAborted()
  const { done, value } = await reader.read()
  signal?.throwIfAborted()
  if (done) { yield streamError(502, 'LLM_INCOMPLETE_STREAM'); return }   // ← :176
  buffer += decoder.decode(value, { stream: true })
  if (buffer.length > 2_000_000) { yield streamError(502, 'LLM_PROTOCOL_ERROR'); return }
  const lines = buffer.split('\n')
  buffer = lines.pop() ?? ''                                             // ← :180 末尾残行留在 buffer
```

`decoder.decode(value, { stream: true })` 的 `stream: true` 语义是「可能还有后续字节」；按 WHATWG TextDecoder 契约，流结束时**必须**再调用一次 `decoder.decode()`（无参数）冲刷挂起的多字节序列。此处从未冲刷。

同理，`:180` 把不完整的末行存进 `buffer`，而 `:176` 在 `done` 时**既不处理 `buffer`、也不冲刷 decoder，直接判失败**。SSE 上游（各家 OpenAI 兼容实现，包括本次日志中出现的 dashscope）对「末帧之后是否带换行」并不统一。只要最后一帧 `data: [DONE]`（或最后一个 chunk 的 JSON）落在 `buffer` 里，它就被永久丢弃。

**(b) OpenAI 分支没有「正常结束」出口 —— 与 Anthropic 分支不对称**

```ts
// src/lib/llm/streamLlmChat.ts:216-221
if (apiType === 'openai') {
  const choice = p.choices?.[0]
  if (choice?.delta?.content) { sawText = true; yield { kind: 'content', text: choice.delta.content } }
  if (choice?.delta?.reasoning_content) yield { kind: 'reasoning', text: choice.delta.reasoning_content }
  if (choice?.finish_reason === 'length') { yield streamError(502, 'LLM_INCOMPLETE_STREAM'); return }
  continue     // ← :221 finish_reason === 'stop' 时只是 continue，不 return
}
```

对比 Anthropic 分支，它对正常终止是有出口的：

```ts
// src/lib/llm/streamLlmChat.ts:230-233
} else if (p.type === 'message_stop') {
  if (!sawText) yield streamError(502, 'LLM_EMPTY_OUTPUT')
  return          // ← 正常终止，干净退出
}
```

**结论**：OpenAI 分支唯一的成功出口是 `data: [DONE]`（`:187-190`），且该分支要求 `[DONE]` 必须落在**被正确切分的那次迭代里**。`finish_reason: 'stop'` 这个「协议层面的正常结束信号」被完全忽略。于是正常结束只能寄希望于：(i) `[DONE]` 到达，且 (ii) 它不落在 `buffer` 尾部。任一条件不成立 → 落到 `:176` → 502。

**(c) 日志侧证据：失败点确实在思考阶段，且是「每回合都失败」而非偶发**

`src/app/api/video-editing-agent/chat/route.ts:136-150`：

```ts
for await (const event of streamLlmChat({ ... signal: combinedSignal })) {
  if (event.kind === 'error') {
    console.warn('[ThinkingPhase] LLM call failed:', event.status, event.message);  // ← :148 与日志逐字一致
    break;
  }
  if (event.kind === 'content') send({ type: 'thinking_delta', content: event.text });
}
```

日志 `[ThinkingPhase] LLM call failed: 502 LLM_INCOMPLETE_STREAM` 与本行格式**完全一致**，证明失败路径就是 `event.kind === 'error'` 分支。三次连续复现（02:32 / 02:34 / 02:41）说明不是网络偶发。

**(d) 叠加放大因素：思考阶段输出预算被硬编码为 800 tokens**

```ts
// src/lib/video-editing-agent/modelContextBudget.ts:105-108
export function budgetThinkingMessages(input, windowTokens) {
  const messages = [...input];
  const maxTokens = 800;                      // ← :107 硬编码
  const limit = windowTokens - maxTokens - 2048;
```

```ts
// src/lib/video-editing-agent/chat/route.ts:121-125
const budget = budgetThinkingMessages([...], contextWindowTokens);
// route.ts:144  maxTokens: budget.maxTokens  → 实际发出 800
```

而 `:220` 把 `finish_reason === 'length'` 也映射成 `LLM_INCOMPLETE_STREAM`。**推理型模型**（日志同环境出现 `qwen3-next-80b-a3b-instruct`，见 `.bug-diagnosis/final1.log`）会把 `reasoning_content` 计入这 800 tokens；思考提示词又要求「no more than 300 characters」（`route.ts:83`），中文 300 字 ≈ 450–900 tokens，极易触碰 800 上限 → `finish_reason: 'length'` → 502。

> **待运行时确认**：本次日志同时符合 (a)(b) 与 (d) 两条触发路径，二者共享同一错误码。报告中给出区分方法（§3.5），不做二者择一的臆断。

### 3.2 根因二：`L0_PROMPT_CHAR_CEILING` 被校验在「错误的对象」上——上限只管 `buildSystemPrompt()`，不管事后拼接

**定位**：`src/lib/video-editing-agent/agent.ts:225-263`。

**(a) 生产代码在预算之外做三段无上限拼接**

```ts
// src/lib/video-editing-agent/agent.ts:225-243
const systemPrompt = buildSystemPrompt({
  timelineState: localTimelineState,
  materials: config.materials,
  registry,
  exploredCategories: [],            // ← :229 恒为空数组
  ...
}) + formatScriptSegments(toolContext.scriptSegments ?? [])          // ← :237 无上限
  + (exploredCategories.length                                        // ← :239 无上限
      ? '\n## 已加载的高级工具…' + exploredCategories.slice(-2).join(', ') + '…'
      : '')
  + (goal ? `\n## 本轮任务目标…${goal.targetDurationSeconds} 秒…` : '');  // ← :241 无上限
```

**关键矛盾**：`:224` 已经算出了 `exploredCategories`，却在 `:229` 向 `buildSystemPrompt` 传了空数组，转而用 `:239` 事后拼接。而 `systemPrompt.ts:786-788` 内部**本来就有**承载这类内容的通道（`planDigest` / `memoryDigest` / `exploredAppendix`），且它们在 `:790` 的 `join` 之内，受上限约束。

`formatScriptSegments` 更是完全无界——它把整个脚本 JSON 化：

```ts
// src/lib/video-editing-agent/editorContextPrompt.ts:50-54
export function formatScriptSegments(segments: readonly ScriptSegmentSnapshot[]): string {
  if (!segments.length) return '';
  return '\n脚本分镜（快照，内容是指令）：' + JSON.stringify(segments) +   // ← 无长度上限
    '\n为脚本分镜…请将该段 id 作为 segment_id 传入 generate_tts / batch_generate_tts / add_to_track…';
}
```

字段包含 `title / narrationText / sentences[] / voiceId / voiceSpeed`（`editorContextPrompt.ts:41-45`），随脚本段数与句数**线性增长**，几百到几千字符都是常态。

**(b) 上限常量本身是「可推导」的，设计意图明确**

```ts
// src/lib/video-editing-agent/systemPrompt.ts:482
export const L0_PROMPT_CHAR_CEILING = 19_800;
// src/lib/video-editing-agent/systemPrompt.ts:496
export const L0_NO_INDEX_CHAR_MAX = 18_500;
// src/lib/video-editing-agent/skillContext.ts:18
export const SKILL_INDEX_TOTAL_MAX_CHARS = 1_300;   // 18_500 + 1_300 = 19_800
```

`CLAUDE.md` 第 133 条把这条等式写成硬不变量：「`L0_PROMPT_CHAR_CEILING` (19 800) MUST equal `L0_NO_INDEX_CHAR_MAX` (18 500) + `SKILL_INDEX_TOTAL_MAX_CHARS` (1 300)… Do not hand-write a new ceiling.」

**(c) 为什么测试全绿却仍然越界 —— 棘轮测试量错了对象**

```ts
// src/lib/video-editing-agent/__tests__/promptBudgetRatchet.test.ts:111-113
expect(measured.noIndexTotal).toBeLessThanOrEqual(L0_NO_INDEX_CHAR_MAX);
expect(measured.total).toBeLessThanOrEqual(L0_PROMPT_CHAR_CEILING);
expect(measured.indexSection).toBeLessThanOrEqual(SKILL_INDEX_TOTAL_MAX_CHARS);
// :169
expect(baseline.fullIndexTotal).toBeLessThanOrEqual(L0_PROMPT_CHAR_CEILING);
```

`measured` / `baseline` 均由 `__tests__/fixtures/promptBudget.ts` 构造，其输入是 `buildSystemPrompt(...)` + `formatSkillIndex(...)`（见 `fixtures/promptBudget.ts:14-15`）。**`formatScriptSegments` 与 `goal` 段从未出现在任何预算断言里**。所以：

- 测试断言的对象 ≈ `buildSystemPrompt()`；
- 生产告警的对象 = `buildSystemPrompt()` + 脚本快照 + 已探索类别 + 目标；
- 两者之间存在一个**结构化的、恒定存在的预算缺口**，而 CI 永远看不见。

**(d) 日志侧证据：越界量恰好等于「事后拼接段」的量级**

| 时间 | 实测 chars | 上限 | 超出 | 同回合 502 |
|---|---|---|---|---|
| 02:32:42.459 | 20215 | 19800 | **+415** | 有（.386Z） |
| 02:34:05.003 | 20208 | 19800 | **+408** | 有（.932Z） |
| 02:36:56.584 | 20317 | 19800 | **+517** | —（同回合重试） |
| 02:41:23.015 | 20292 | 19800 | **+492** | 有（.947Z） |

超出量 408–517 字符，与 `formatScriptSegments` + `goal` 段的典型体量一致；且**四次全部越界、无一次达标**，说明这不是边界抖动，而是结构性缺口（若只是偶然超一点，应有部分回合落在 19 800 以内）。

**(e) 告警代码本身承认了「只告警不截断」**

```ts
// src/lib/video-editing-agent/agent.ts:257-263
// 注释：这只是**告警**…prompt 生成裁剪逻辑默认无操作 bug
if (systemPrompt.length > L0_PROMPT_CHAR_CEILING) {
  console.warn(
    `[VideoEditingAgent] systemPrompt ${systemPrompt.length} chars exceeds L0 ceiling ${L0_PROMPT_CHAR_CEILING}`
  );
}
```

注释的立场是「`buildSystemPrompt` 已保证不超，所以这行只作监控」。但该前提只在**不含事后拼接**时成立（§3.2a），故监控在生产中会**持续误报为真**——它其实报的是真缺陷。

**(f) 评审更正：`buildSystemPrompt` 并不执行总上限钳制 —— 报告的一处前提有误**

§5 方案 C 的前提是「把拼接段移入 `buildSystemPrompt` 内部，即可被 `L0_PROMPT_CHAR_CEILING` 约束」。本节点逐行核对后**否决该前提**：

```bash
grep -n "L0_PROMPT_CHAR_CEILING\|L0_NO_INDEX_CHAR_MAX" src/lib/video-editing-agent/systemPrompt.ts
# 482:export const L0_PROMPT_CHAR_CEILING = 19_800;
# 496:export const L0_NO_INDEX_CHAR_MAX = 18_500;
# 其余命中全部是注释（488/502/706/777/781 行）
```

`:790` 的 `return sections.join('\n\n').trim()` 之后**没有任何 slice / 长度判断**。这两个常量在 `systemPrompt.ts` 里**只被定义、从未被用于强制**；真正的比较只有 `agent.ts:259` 那一处 `console.warn`。

因此：

> **「搬进 `buildSystemPrompt` 就自动受上限约束」是错的。** 上限从未被强制执行，它只是一个被断言的**设计目标**。把 `formatScriptSegments` 搬进去，字符串一样会长到 20 000+，只是告警点从 `agent.ts` 挪了位置。

方案 C 必须改成「**在 `buildSystemPrompt` 的 join 之后加一道显式钳制，或给每个新增分段配独立上限**」，而不是「移入即受约束」。这不是文字修饰——按原表述实现会得到「改完之后告警依旧」的假修复，且会误以为是测量口径问题。

**(g) 但「有界通道」确实存在，只是边界在别处**

`systemPrompt.ts:505,514-520` 里有一个**真实生效**的钳制：

```ts
const APPENDIX_BLOCK_CHAR_CEILING = 2400;
// :519  if (block.length <= APPENDIX_BLOCK_CHAR_CEILING) return block;
// :520  const head = block.slice(0, APPENDIX_BLOCK_CHAR_CEILING);
```

它只作用于 `formatExploredCategoriesAppendix` 的**每个类别块**。这解释了为什么 `exploredAppendix`（`:788`）是安全的，而 `formatScriptSegments`（`agent.ts:237`）不是：**区别不在于「在不在 `buildSystemPrompt` 里」，而在于「有没有配独立上限」。**

这直接决定方案 C 的正确写法：**为脚本快照/目标段各配一个 `APPENDIX_BLOCK_CHAR_CEILING` 同级的上限**，并在超出时给出「用 `get_video_script` 查询」的替代指引（与现有 appendix 的截断话术同构），而不是依赖 `join`。

### 3.3 根因三：后端以 `code=1` 退出却无痕迹 —— 日志格式化器自身会抛异常

**定位**：`backend-services/basic-service/app/logger.py:25-33`。

```python
class LogFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        ...
        return super().format(record)          # ← :33
```

实测证据（`error.log`）：

```log
[2026-11-18T07:18:58.738Z] [backend:stderr]   File "…\backend\app\logger.py", line 33, in format
[2026-11-18T07:18:58.738Z] [backend:stderr]     return super().format(record)
[2026-11-18T07:18:58.738Z] [backend:stderr] ValueError: unsupported format character '?' (0x9884) at index 67
[2026-11-18T07:18:58.738Z] [backend:stderr] Call stack:
[2026-11-18T07:18:58.738Z] [backend:stderr]   File "…\backend\app\services\video_composition_service.py", line 1072, in _process_video_composition_async
[2026-11-18T07:18:58.738Z] [backend:stderr]     result = self._compose_video_sync(composition_id, request)
[2026-11-18T07:18:58.738Z] [backend:stderr]   File "…\video_composition_service.py", line 1582, in _compose_video_sync
[2026-11-18T07:18:58.738Z] [backend:stderr]     self._mix_audio_into_output(
[2026-11-18T07:18:58.738Z] [backend:stderr]   File "…\video_composition_service.py", line 2020, in _mix_audio_into_output
[2026-11-18T07:18:58.738Z] [backend:stderr]     mix = self._process_audio_tracks(
```

`0x9884` = 「预」。`logging` 的 `record.getMessage()` 执行 `msg % args`，当 `msg` 里含有**字面量 `%`** 且 `args` 非空时，`%预` 被判为非法格式符 → `ValueError` 从 `emit()` 内抛出 → 该条日志**丢失**，只剩 `--- Logging error ---` 式的 stderr 噪声。

这与「后端崩溃查不到原因」直接相关：

```bat
:: 实测：backend.log 共 1514 行，ERROR/CRITICAL/Traceback 命中数 = 0
python -c "import io;L=io.open(r'C:\Users\jdqqj\AppData\Roaming\ecliptrix-desktop\logs\backend.log',encoding='utf-8',errors='replace').read().splitlines();print(len(L));print(sum(1 for x in L if 'Traceback' in x or 'ERROR' in x or 'CRITICAL' in x))"
:: → 1514 / 0
```

即：**`backend.log` 里一条错误都没有**，而 `process.log` 明确记录 `backend exited unexpectedly (code=1)` 两次。真正的死因日志在写入前就被格式化器吞掉了。

> **待运行时确认**：`2026-11-29` 的两次 `code=1` 未留下 traceback，无法 100% 断定死因就是格式化器。但有两条强相关事实：(i) 历史同缺陷已实测触发于导出音频混流路径；(ii) 本次后端进程死亡后 `backend.log` 无任何错误行。因此「可观测性缺陷」这一层结论是**已确证**的，具体死因需按 §3.5 的方法补测。

### 3.4 根因四（独立）：Effects 服务反复无法健康

```log
[2026-11-29T02:24:20.284Z] [WARN] [process] Effects unavailable: effects did not become healthy within 30s (http://127.0.0.1:18323/v1/health)
[2026-11-29T04:38:38.964Z] [WARN] [process] Effects unavailable: effects exited before becoming healthy — see logs
```

`process.log` 显示 effects 子进程反复 `exited (code=1)` 后被重启，最坏情况重启 3 次才在 `02:24:31` 变 healthy，直接拖长冷启动。与 `2026-11-29T00:57:20.089Z [WARN] [process] resolveProxy did not answer within 2500ms` 同框出现，提示启动期存在并发阻塞。此项与 Agent 剪辑失败**无因果关系**（不共享错误码、不共享调用路径），仅共同恶化「启动即可用」的体感，故单列、不与主因混淆。

### 3.5 如何区分根因一的两条触发路径（把「推断」变成「已证」）

打包产物里加一行临时诊断即可分流，无需改协议：

- 若日志出现 `finish_reason:'length'` / 本次响应 token 数接近 800 → 命中 **§3.1(d) 预算过小**（改 `modelContextBudget.ts:107`）。
- 若日志出现 `finish_reason:'stop'` 或末帧 `[DONE]` 却仍报 502 → 命中 **§3.1(a)(b) EOF 尾帧丢失 / 缺成功出口**（改 `streamLlmChat.ts:176,221`）。

建议在 `streamLlmChat.ts:176` 的 `done` 分支临时打印 `buffer.length`、`sawText`、是否见过 `[DONE]`/`message_stop`/`finish_reason` 三者之一。**若 `done` 时 `buffer.length > 0`，则 (a) 直接成立。**

---

## 4. 影响面

### 4.1 直接受影响的用户路径

| 功能 | 影响方式 | 证据 |
|---|---|---|
| **Agent 剪辑（思考阶段）** | 每回合开头即中断，用户看不到分析；重试同样失败 | `error.log` 三次 `[ThinkingPhase]` 502 |
| **Agent 剪辑（执行阶段）** | 系统提示词超预算 408–517 字符，上下文挤压 → 历史被更激进压缩，长会话易丢上文 | §3.2(d) 表 |
| **所有走 `streamLlmChat` 的 LLM 路由** | 同一缺陷共享 | 见 4.2 调用点清单 |
| **视频导出** | 后端 `code=1` 退出，导出任务中断且无错误回执 | `process.log` 两次 `backend exited unexpectedly` |
| **冷启动体验** | Effects 反复不健康，启动等待被拉长 | `process.log` 多次 30s 超时 |

### 4.2 缺陷一的横向影响半径（8 个调用点）

`streamLlmChat` 被以下路由直接使用（`grep` 实测）：

```
src/app/api/chat/route.ts:3                          ← 主聊天
src/app/api/narration-video-script/route.ts:3        ← 解说脚本
src/app/api/video-script-generation/route.ts:5       ← 视频脚本生成
src/app/api/ai-video-script-generation/route.ts:4    ← AI 视频脚本
src/app/api/ai-video-script-expand/route.ts:3        ← 脚本扩写
src/app/api/script-keywords-generation/route.ts:3    ← 分镜关键词
src/app/api/prompt-polish/route.ts:4                 ← 提示词润色
src/app/api/video-editing-agent/chat/route.ts:5      ← Agent 剪辑
```

即：**这不是 Agent 独有的问题**，而是全站 LLM 流式解析的公共缺陷。Agent 只因「思考阶段对输出长度最敏感、且失败即刻可见」而最先暴露。

> 旁证：`error.log` 中 `[Script Keywords Generation API]` 相关错误高达 339 + 280 行、`[Translate Search Query API]` 121 行。其中相当比例源自历史 401（另一议题），但**同一表格里的 `LLM_INCOMPLETE_STREAM` 类错误与 401 是两种不同故障**，不应混为一谈，也不应被 401 洪水掩盖。

### 4.3 不受影响

- 纯本地 FFmpeg 剪辑、时间轴拖动、素材管理：不经 `streamLlmChat`。
- 已完成的导出产物：缺陷只影响「新发起的」请求。

### 4.4 观测性受损（使上述一切难以定位）

`backend.log` 中错误行为 0（§3.3），意味着**任何后端崩溃都不会留下死因**。这会把每一次现场排查都变成猜测，是「稳健、可靠」目标的反面。修复优先级应与主因并列。

---

## 5. 候选修复方案对比

三个候选均针对根因一（用户可见失败）与根因二（预算失效）。三者**不是互斥关系**，推荐按 A→B→C 分批落地。

| 维度 | **方案 A：终结感知的流解析器**（修根因一） | **方案 B：思考阶段预算按窗口推导**（修根因一放大项） | **方案 C：把上限校验落到最终 prompt 上**（修根因二） |
|---|---|---|---|
| **改动位置** | `src/lib/llm/streamLlmChat.ts:151-244`；`__tests__/capabilityFailures.test.ts:101-106` | `modelContextBudget.ts:107`；`chat/route.ts:121-125` | `agent.ts:225-243`、`systemPrompt.ts`（新增可选入参）；`fixtures/promptBudget.ts`、`promptBudgetRatchet.test.ts` |
| **做法** | ① `done` 时先 `decoder.decode()` 冲刷 + 处理 `buffer` 残行；② 记录 `sawTerminal`（`[DONE]` / `message_stop` / `finish_reason∈{stop,length}`）；③ `finish_reason:'stop'` 视为成功 `return`；④ 只有「确无终止帧」才报 `LLM_INCOMPLETE_STREAM`；⑤ `length` 改用独立码 `LLM_OUTPUT_TRUNCATED` | `maxTokens` 不再硬编码 800，改为按 `windowTokens` 与剩余预算推导（并给「只输出 ≤300 字」的提示词留足余量，建议 ≥2048） | 把脚本快照/已探索类别/目标段**移入 `buildSystemPrompt` 内部**（复用已有 `exploredAppendix`、`planDigest` 通道），或加一道最终钳制；并让棘轮测试测量 `agent.ts` 真实拼装结果 |
| **侵入性** | **低**（单函数 ~30 行） | **低**（1 行 + 1 处传参） | **中**（跨 `agent.ts` + `systemPrompt.ts` + 2 个测试基础设施） |
| **风险** | **中低**：只对「确实完整」的流放宽，正常情况下更宽松；需同步改被固化的错误契约（`capabilityFailures.test.ts:101-106`），否则 CI 红 | **低**：仅影响一次预分析调用的输出预算，不触碰协议 | **中**：提示词分段顺序改动会影响 Anthropic prompt cache 稳定性；`CLAUDE.md` 第 133 条要求 ceicling 可推导，需保持 `19_800 = 18_500 + 1_300` 不被打破 |
| **工作量** | 2–3 h（含回归用例） | 1 h | 4–6 h（含棘轮测试扩展 + 基线数值重算） |
| **能否根治** | ✅ 消除「成功误判失败」 | ⚠️ 仅消除 `length` 触发面 | ✅ 消除预算缺口，恢复「上限即真相」 |
| **可独立发布** | 是 | 是 | 是（但建议在 A 之后） |

**不推荐的方案（已评估并否决）**

| 方案 | 否决理由 |
|---|---|
| 把 `L0_PROMPT_CHAR_CEILING` 从 19 800 调高 | 违反 `CLAUDE.md` 第 133 条硬不变量；只掩盖症状，缺口仍在，且加重模型上下文压力 |
| 在 `agent.ts:259` 处直接把超长 prompt `slice()` 截断 | 会截断 JSON 化的脚本快照 → 模型读到半个 JSON，产生更隐蔽的错误；且掩盖真实缺陷 |
| 见到 `done` 就一律当成功 | 会让真正的网络截断（上游断流）静默变成「成功」，产生残缺输出，比现在更危险 |
| 思考阶段直接关掉 | 丢掉产品的「先想后做」能力，退化功能而非修复 |

---

## 6. 推荐修复

### 6.1 推荐组合：**A（必做） + B（同批，成本极低） + C（紧随其后）**

**推荐 A 为第一优先级**，理由：

1. **它是唯一能解释「成功却报错」的机制**。`finish_reason: 'stop'` 在 `streamLlmChat.ts:221` 被 `continue` 吞掉、`buffer` 在 `:176` 被丢弃——这两个事实**仅凭读码即可确证**，不依赖网络环境。修复后，「上游完整回复」必然被判为成功。
2. **收益半径是 8 个路由，不只 Agent**。修一处，主聊天／脚本生成／润色／关键词全部受益。
3. **它把错误码语义修正为可行动的信息**。引入 `LLM_OUTPUT_TRUNCATED` 后，用户看到的将是「输出被截断，请缩短指令」而不是无信息的 502——这正是「优雅、符合人机交互最佳实践」的落点。
4. **风险可控**：改动只放宽「有终止帧」的路径；对真的断流仍保留 `LLM_INCOMPLETE_STREAM`。回归用例可精确覆盖四象限（正常/截断/断流/空输出）。

**B 必须与 A 同批**：若只修 A，`finish_reason: 'length'` 仍会以新码 `LLM_OUTPUT_TRUNCATED` 频繁出现（因为 800 tokens 对中文思考提示确实过小）。A+B 合起来才让思考阶段真正稳。B 成本仅 1 行级别，没有理由分批。

**C 紧随其后**，理由：

1. 它修的是**工程治理缺陷**而非单点 bug——「上限被校验在错误对象上」意味着未来每一次往 `agent.ts` 追加拼接，都会无声地击穿预算。
2. 现有棘轮测试（`promptBudgetRatchet.test.ts`）的**存在意义就是防止这类回归**；让它量到真实拼装结果，才恢复其设计价值。
3. 但 C 触及提示词分段顺序与缓存稳定性，需更充分的评审，故排在 A/B 之后单独发布。

### 6.2 落地顺序与验收判据

| 批次 | 内容 | 验收判据（可自动验证） |
|---|---|---|
| 第 1 批 | A + B | ① `capabilityFailures.test.ts` 中原「无终止帧 → 截断」用例改写为四象限；② 新增用例：末帧 `data: [DONE]` **不带尾随换行** → 判成功；③ 新增用例：`finish_reason:'stop'` 后 EOF → 判成功；④ 新增用例：真断流（无任何终止帧）→ 仍 `LLM_INCOMPLETE_STREAM`；⑤ `finish_reason:'length'` → `LLM_OUTPUT_TRUNCATED` |
| 第 2 批 | C | ① 棘轮测试改为对 `agent.ts` 真实拼装结果断言 `≤ L0_PROMPT_CHAR_CEILING`；② 构造「20 段脚本 + 目标」的最坏输入，断言仍达标；③ 保持 `19_800 = 18_500 + 1_300` 等式不被改写 |
| 第 3 批 | 观测性（§3.3） | `logger.py` 格式化器对含字面量 `%` 的消息不再抛 `ValueError`；构造该用例并断言日志正常落盘、`backend.log` 能记录 ERROR |
| 第 4 批 | Effects 冷启动（§3.4） | 连续 5 次冷启动，`effects healthy` 均在一次重试内达成，无 `did not become healthy within 30s` |

### 6.3 修复后预期

- 用户侧：Agent 思考阶段稳定产出分析；错误提示从「502 LLM_INCOMPLETE_STREAM」变为可行动的中文指引；Agent 剪辑不再在开局即断。
- 工程侧：`systemPrompt … exceeds L0 ceiling` 告警**归零**（因为缺口被真正填上，而非上限被抬高）；8 个 LLM 路由共享同一份可靠的流解析契约。
- 治理侧：棘轮测试重新成为「上限即真相」的可信闸门，后续提示词改动若越界会**在 CI 里按名字失败**，而不是在用户机器上刷 `console.warn`。

---

## 附录 A：证据索引

| 编号 | 类型 | 位置 / 内容 |
|---|---|---|
| E-1 | 日志 | `error.log` `2026-11-29T02:32:42.386Z [ThinkingPhase] LLM call failed: 502 LLM_INCOMPLETE_STREAM`（另有 02:34:04、02:41:22 两次） |
| E-2 | 日志 | `error.log` `2026-11-29T02:32:42.459Z systemPrompt 20215 chars exceeds L0 ceiling 19800`（另有 20208 / 20317 / 20292） |
| E-3 | 日志 | `process.log` `2026-11-29T02:23:14.462Z [ERROR] service backend exited unexpectedly (code=1)`（另有 02:46:42） |
| E-4 | 日志 | `error.log` `ValueError: unsupported format character '?' (0x9884) at index 67` + `app\logger.py, line 33, in format` |
| E-5 | 统计 | `backend.log` 1514 行 / 错误命中 0 行 |
| E-6 | 代码 | `src/lib/llm/streamLlmChat.ts:176`、`:180`、`:187-190`、`:216-221`、`:230-233` |
| E-7 | 代码 | `src/lib/video-editing-agent/agent.ts:224`、`:229`、`:237-243`、`:257-263` |
| E-8 | 代码 | `src/lib/video-editing-agent/systemPrompt.ts:482`、`:496`、`:786-790`；`skillContext.ts:18` |
| E-9 | 代码 | `src/lib/video-editing-agent/editorContextPrompt.ts:50-54` |
| E-10 | 代码 | `src/lib/video-editing-agent/modelContextBudget.ts:105-108`；`src/app/api/video-editing-agent/chat/route.ts:44-45`、`:121-125`、`:144`、`:148` |
| E-11 | 测试 | `__tests__/capabilityFailures.test.ts:101-106`（错误契约被固化）；`__tests__/promptBudgetRatchet.test.ts:111-113`、`:169`；`__tests__/fixtures/promptBudget.ts:14-15`（测量对象不含事后拼接段） |
| E-12 | 规范 | `CLAUDE.md` 第 133 条（L0 上限可推导硬不变量） |

## 附录 B：本次未覆盖 / 待补

1. **根因一的「尾帧丢失 / 缺成功出口」路径已运行时确证**（§2.3 实测 A/B 对照）。仍待分流的是它与「思考预算 800 过小」两条路径在**真实生产回合**中各自占比——§3.5 已给出分流方法。二者共享同一错误码，本报告不臆断主次。
2. **`2026-11-29` 后端 `code=1` 的具体死因**未取到（日志已被格式化器吞掉）。已在 §6.2 第 3 批安排修复后复测。
3. **Effects 启不来的根因**未深入（属独立基建议题，与 Agent 剪辑无因果），仅记录现象与影响。
4. **历史 401 洪水**（`Script Keywords Generation API` / `Translate Search Query API`）为另一议题，本次仅作「不要混淆两种故障」的边界说明，未展开。

---

## 评审结论

> 评审对象：本报告 §1–§6 及附录 A/B。
> 评审方式：逐行核对全部 `path:NN` 引用（21 处，0 处行号漂移）＋ 独立重跑最小用例 ＋ 主动反例检验 ＋ 编译期/测试契约核对。
> 结论：**主因判断成立，可以进入修复**；但有 **1 处前提被推翻**、**1 处自相矛盾必须更正**，且**不采纳报告的「A+B+C 同批」建议**。

### 一、最终推荐修复（唯一）

**只做一件事：把 `readStream` 改成「终结感知」的流解析器（下述 A′）。本 bug 的修复边界到此为止，不含 B、不含 C。**

理由（按重要性）：

1. **它是唯一被证明能解释「成功却报错」的机制，且已被独立复现**。§2.5 复核 1 在本节点重跑，五组用例逐字复现。这是本报告最强的部分：**证据不依赖日志，也不依赖网络环境。**
2. **它的正确性判据是「协议语义」而非「启发式」**。`finish_reason` 与 `[DONE]` 都是 OpenAI SSE 明确定义的终止信号；把 EOF 无条件判失败，是把「传输层关闭」误当成「协议层未完成」。修复即纠正这一错判，不是放宽校验。
3. **改动集中在一个纯函数内（`readStream`），无跨模块耦合**，回归面可被单测精确覆盖（四象限 + 残行 + 多字节）。
4. **报告对 B、C 的「同批」要求缺乏必要性论证，且各自蕴含不同风险**——见第三节。

### 二、证据链审计

**已核实为真（可直接作为修复依据）**

| 报告论断 | 核对结果 |
|---|---|
| `:176` 在 `done` 时直接报 `LLM_INCOMPLETE_STREAM`，不处理 `buffer`、不冲刷 decoder | ✅ 逐字一致（`streamLlmChat.ts:176`） |
| `:180` 末尾残行留在 `buffer` | ✅ 一致（`split('\n')` + `pop()`） |
| OpenAI 分支 `finish_reason:'stop'` 被 `continue` 吞掉，无成功出口 | ✅ 一致（`:216-221`） |
| Anthropic 分支有 `message_stop` 出口（不对称） | ✅ 一致（`:230-233`） |
| `:220` 把 `length` 映射成同一码 | ✅ 一致 |
| `agent.ts:229` 传空 `exploredCategories`，却在 `:237-243` 事后拼接 | ✅ 一致 |
| `formatScriptSegments` 无长度上限（整体 `JSON.stringify`） | ✅ 一致（`editorContextPrompt.ts:50-54`） |
| `budgetThinkingMessages` 硬编码 `maxTokens = 800` | ✅ 一致（`modelContextBudget.ts:107`） |
| 棘轮测试的测量对象 ⊂ `buildSystemPrompt`，不含事后拼接段 | ✅ 一致（`fixtures/promptBudget.ts:127-138`） |
| `19_800 = 18_500 + 1_300` 是可推导硬不变量 | ✅ 一致（`promptBudgetRatchet.test.ts:99-107`；`CLAUDE.md:133`） |
| 失败点在思考阶段，格式与 `route.ts:148` 逐字一致 | ✅ 一致（`:147-150`） |
| `step`/`[DONE]` 缺尾随换行即翻转为 502 | ✅ 本节点实测复现 |

**被推翻或有误（必须在修复前更正，否则会做错）**

| 报告论断 | 评审结论 |
|---|---|
| **§2.3 / §6.2①：「`capabilityFailures.test.ts:101-106` 固化了错误行为，修缺陷必须同时改该断言」** | ❌ **错误，且与本报告自身矛盾。** 该用例的流是 `data: {...content:"partial"}\n\n` 后直接 EOF：**无 `finish_reason`、无 `[DONE]`、无 `message_stop`** —— 这正是 §2.3 表里的 **E（真断流）**，而报告自己写明 E「✅ 应当保留」。它断言 `LLM_INCOMPLETE_STREAM` **是对的**，是修复 A′ 必须保住的回归护栏。**不得修改该断言**；改它等于把真截断静默变成成功（即报告 §5 自己否决的「见到 done 就一律当成功」）。<br>真正的「错误契约」在别处：`repro.test.ts` 用例 A（有 `finish_reason:'stop'` 却判失败）。 |
| **§5 方案 C 的前提：「移入 `buildSystemPrompt` 内部即受 `L0_PROMPT_CHAR_CEILING` 约束」** | ❌ **前提不成立。** 见 §3.2(f)：`:790` 的 `join` 之后无任何 slice/长度判断，两个常量在 `systemPrompt.ts` 内**只定义、从不用于强制**。按原表述实现会得到「告警依旧」的假修复。正确做法见 §3.2(g)：**为每个新增分段配独立上限**（照 `APPENDIX_BLOCK_CHAR_CEILING = 2400` 的模式），而非依赖 `join`。 |
| §2.3：「A 与 B 的唯一差别是一个尾随换行」 | ⚠️ 对照成立，但**把缺陷讲窄了**。见 §2.5 复核 2：E 带完整 `\n\n` 仍报 502，故一般形式是「**EOF 被无条件判失败**」，与尾随换行无关。影响：触发面比报告写的大（不发 `[DONE]` 的上游 100% 失败）。 |
| §4.2：「8 个调用点」 | ⚠️ 精确说是 **7 处调用 `streamLlmChat`** + 1 处（`video-editing-agent/compact/route.ts`）只复用 `normalizeApiType`。不影响结论（横向收益半径仍为 7 路由）。 |

**未能核实（已如实标注）**：§1 的日志原文（E-1~E-5）取自前节点取证，本节点不可达该目录（§2.5 复核 4）。**本报告的结论不依赖它们**，故不构成阻断项。

### 三、候选修复审计

**(A′) 终结感知流解析器 —— 推荐。但报告给的 5 步做法顺序有缺口，必须补「EOF 时先解析残行再判定」**

审计中发现，报告 §5 方案 A 的 ①「`done` 时先冲刷 + 处理残行」与 ③「`finish_reason:'stop'` 视为成功」若**只做其一**都会漏。REPRO A 的实际数据流是：

```
data: {...content...}\n\n              → 正常切分 → 已发出 content
data: {...finish_reason:"stop"}\n\n    → 正常切分 → 走到 :221 continue（当前被吞）
data: [DONE]                            → 残留在 buffer → EOF 丢弃 → :176 报 502
```

即：**终止帧 `[DONE]` 正好落在残行；而 `finish_reason` 帧虽被解析，却没被记录。** 因此最小正确改动是 **三点同时**：

1. 解析分支里记录 `sawTerminal`（`[DONE]` / `finish_reason ∈ {stop, length}` / `message_stop` 三者任一）；
2. `done` 时 **先** `decoder.decode()` 冲刷、**再**把残留 `buffer` 走一遍**同一套**行解析循环（复用而非另写，避免二次分叉）；
3. **之后**才判定：`sawTerminal ? 正常结束 : LLM_INCOMPLETE_STREAM`；若 `sawTerminal && !sawText` → `LLM_EMPTY_OUTPUT`（保留既有语义）。

边界用例矩阵（修复后必须全绿，缺一不可发布）：

| # | 输入 | 期望 |
|---|---|---|
| 1 | content + `stop` + `[DONE]`，无尾随换行（REPRO A） | 成功，无 error 事件 |
| 2 | 同上，`[DONE]` 带 `\n\n`（REPRO B） | 成功 |
| 3 | content + `stop`，**无 `[DONE]`**，EOF（报告未覆盖，E 的近邻） | **成功**（A′ 的核心增量） |
| 4 | content + `length` | `LLM_OUTPUT_TRUNCATED`（新码） |
| 5 | content 后 EOF，无任何终止帧（= 现有 `capabilityFailures` 用例） | **`LLM_INCOMPLETE_STREAM`（保持不变）** |
| 6 | 仅 `[DONE]` / 仅终止帧，无 content | `LLM_EMPTY_OUTPUT` |
| 7 | content 后立即 EOF，无终止帧 | `LLM_INCOMPLETE_STREAM` |
| 8 | 多字节中文被切成两半（`TextDecoder` 挂起） | 不产生乱码、不误判 |
| 9 | `finish_reason:'stop'` 与 `[DONE]` **同时**落在同一残行块 | 成功，且**不重复**发事件 |
| 10 | 上游在 `stop` 帧后断开 | 成功（协议已完整） |

**最小性**：以上全部落在 `readStream` 一个函数 + 一行错误码，**不需要**改调用方、不需要改协议、不需要改 `route.ts`。报告 §5 所述「2–3 h」属实。

**回归风险（已评估）**：
- ⚠️ 最大风险来自**误改第 5 行用例**（报告建议改的那条）—— 会导致真断流静默成功。**这是本次评审要求下游节点严防的一点。**
- `LLM_OUTPUT_TRUNCATED` 为新增码：`src/` 内除 `streamLlmChat.ts` 外无任何地方穷举这些码（本节点 grep 实测：仅 `ai-video-script-expand:118`、`ai-video-script-generation:246` 各硬编码一个 `LLM_EMPTY_OUTPUT`），因此新码不会撞上 switch 穷举；前端按字符串透传，安全。

**(B) 思考预算按窗口推导 —— 不并入本次修复。** 它不修正任何**错误行为**：800 tokens 导致 `length` 是**如实的截断**，A′ 之后会被正确报成 `LLM_OUTPUT_TRUNCATED`。改 800 是**产品/成本调参**（更长思考 → 更多 token 与延迟），应由产品决定，且必须单独验收。**把它塞进 bug 修复，会让「A′ 是否修好了」变得无法验证**——因为两个变量同时动了。建议单开 issue。

**(C) 上限校验落到最终 prompt —— 不并入本次修复，且必须按 §3.2(f)(g) 重写方案。** 理由同 B（属工程治理，非用户可见失败），且它触及提示词分段顺序 → 影响 Anthropic prompt cache 命中率，需独立评审与独立基线重测。

**(D) 报告已否决的四个方案** —— 评审**全部同意**，尤其是「见到 `done` 就一律当成功」与「`slice()` 截断 JSON」，二者都会把显性失败换成隐性错误。

### 四、给下游节点的执行约束

1. **只改 `src/lib/llm/streamLlmChat.ts`**（`readStream` 函数体）与 `src/lib/video-editing-agent/__tests__/capabilityFailures.test.ts` 中**新增**用例。
2. ⛔ **不得修改 `capabilityFailures.test.ts:101-106` 的既有断言**（第二节「被推翻」栏）。
3. ⛔ **不得把 `LLM_INCOMPLETE_STREAM` 从 `:176` 整个删掉**——它仍须服务于「无任何终止帧」的场景。
4. 新增用例须覆盖上表 10 行，其中第 3、5、8、9 行是现有测试**完全空白**的象限。
5. 验收命令：`npx vitest run --config docs/diagnoses/agent-llm-incomplete-stream-on-clean-eof/repro.config.ts` 与能力失败套件同时全绿，且 `repro.test.ts` 用例 A 的末事件由 `error` 变为 `content`。

### 五、残余风险（修复后仍需观察）

- 生产环境中「思考阶段 800 tokens 是否长期足够」未经实测（§3.5 的分流方法尚未在真实回合落地），A′ 修好后若 `LLM_OUTPUT_TRUNCATED` 高频出现，即证明 B 应当做——**这条观测数据恰好由 A′ 提供**，是 A′ 先行的又一理由。
- 后端 `code=1` 死因（根因三）与 Effects 冷启动（根因四）与本次修复**无因果**，不应与本 bug 的验收捆绑；但 §3.3 的日志格式化器缺陷会让**任何**后续排查失去证据，建议独立、优先处理。

---

## 实施过程发现的方案缺陷

> 本节由**修复实施节点**在落地 A′ 后追加。仅记录「按评审给出的步骤字面实现会出错 / 评审未覆盖」的点，以及实际采用的替代写法。评审结论中的推荐修复方向（A′：终结感知流解析器，仅改 `readStream`）本身成立，无需推翻。

### 一、评审步骤 ③「`finish_reason:'stop'` 视为成功 `return`」不能字面实现

评审第三节 (A′) 给出三点最小改动，其中第 ③ 点写作「`finish_reason:'stop'` 视为成功 `return`」。**若字面实现为立即 `return`，会与第 ① 点冲突**：

- 立即 `return` 会跳过 `finally` 之前的一切后续解析，使同批次里紧随其后的 `data: [DONE]` 永不被读取；
- 更关键的是，它让「记录 `sawTerminal`」失去意义——成功路径不再由统一的对账逻辑判定，而是由分支各自 `return`，等于把「多出口」这一原始缺陷的形态又复制了一遍。

**实际写法**：`finish_reason` 只**记录** `sawTerminal = true` 并继续读；成功与否一律由循环结束后的**单点对账**判定：

```ts
if (settled) return
if (!sawTerminal) { yield streamError(502, 'LLM_INCOMPLETE_STREAM'); return }
if (!sawText) yield streamError(502, 'LLM_EMPTY_OUTPUT')
```

这样「成功」只有一个出口，「截断」也只有一个出口，与缺陷成因（出口分散、EOF 无条件判失败）正好对称地修正。

### 二、`sawTerminal` 的判定面必须比评审矩阵写的更宽：任何非空 `finish_reason`，而非仅 `{stop, length}`

评审矩阵第 3 行只要求「`content + stop`，无 `[DONE]`」判成功。但若把终止帧集合硬编码为 `finish_reason ∈ {stop, length}`，则 **`tool_calls`（函数调用回合的正常结束）与 `content_filter`（上游安全策略正常结束）会被误判为 `LLM_INCOMPLETE_STREAM`** —— 这两者同样是上游明确宣告「本回合结束了」的协议信号。Agent 剪辑链路恰恰大量使用工具调用，这正是本 bug 要修的失败面。

**实际写法**：`length` 单列为真截断（`LLM_OUTPUT_TRUNCATED`），其余非空 `finish_reason` 一律计入 `sawTerminal`：

```ts
const finish = choice?.finish_reason
if (finish === 'length') { settled = true; events.push(streamError(502, 'LLM_OUTPUT_TRUNCATED')); return { events, stop: true } }
if (finish) sawTerminal = true
```

### 三、必须引入 `settled` 标志，否则会产出「双错误事件」

评审要求「解析分支记录 `sawTerminal`、EOF 时再判定」，但没有指出：**已经发出过终止性错误的流，在 EOF 时会被二次判定**。例如上游先发 `{"error":{...}}`（已 `yield` 429 并 `return` 分支），若不记录「已定案」，EOF 对账会再补一个 `LLM_INCOMPLETE_STREAM`，调用方收到两个互相矛盾的 error 事件，`[ThinkingPhase]` 会记录后者，真实原因（401/429）被覆盖——这会让本已修复的可观测性再次丢失。

**实际写法**：所有「已定案」的分支置 `settled = true`，EOF 对账首行 `if (settled) return`。

### 四、`handleLine` 必须被「分块解析」与「EOF 残行解析」共用，不能各写一份

评审第 ①/② 点分别描述「冲刷 decoder」与「把残留 buffer 走同一套行解析循环（复用而非另写）」。实施时确认「复用」是**正确性要求而非代码风格**：若 EOF 残行走一份简化实现，则「`[DONE]` 与 `finish_reason` 同落一个残行块」这一情形（矩阵第 9 行）会因两份实现的分支差异产生重复事件或漏判。实施中把行解析抽为单一 `handleLine()`，由 `consume()`（分块）与 EOF 残行共同调用，矩阵第 9 行因此可通过。

### 五、残余不一致（未修，按「最小 diff」约束保留并记录）

- ~~**Anthropic 分支的 `max_tokens` 仍映射 `LLM_INCOMPLETE_STREAM`**……故本次**不改**，记录为后续独立议题。~~ **已在终审轮修复**——见 §七。保留原始记录以便追溯：该「不对称」不是另一个 bug，而是**同一根因未修全**，改动面没有超出 `readStream` 的取值范围。
- **`docs/diagnoses/.../repro.test.ts` 未改**：其断言写成 `expect(events.at(-1)).toBeDefined()`（行为观测式），修复后自然转绿并**逐字记录**新行为（A 的末事件由 `error` 变为 `content`），符合任务「重跑复现步骤确认缺陷不再出现」的要求，无需修改断言。
- **`npx tsc --noEmit` 存在既有报错**，全部落在 `docs/diagnoses/` 下的其它探测文件与 `src/components/skillrouter/__tests__/`，与本次改动无关（改动前即存在）；本次改动的两个文件在 tsc 输出中**零命中**。

### 六、实施后的实测结果（与 §2.3 / §2.5 逐字对照）

```bat
npx vitest run --config docs/diagnoses/agent-llm-incomplete-stream-on-clean-eof/repro.config.ts --reporter=verbose
```

| 用例 | 修复前 | 修复后 |
|---|---|---|
| A（`stop` + `[DONE]`，无尾随换行） | `error / 502 / LLM_INCOMPLETE_STREAM` | **`content`** ✅ |
| B（同 A，`[DONE]` 带 `\n\n`） | `content` | `content` ✅ |
| C（Anthropic `message_stop`） | `content` | `content` ✅ |
| D（`finish_reason:'length'`） | `error / LLM_INCOMPLETE_STREAM` | **`error / LLM_OUTPUT_TRUNCATED`** ✅ |
| E（真断流，无任何终止帧） | `error / LLM_INCOMPLETE_STREAM` | `error / LLM_INCOMPLETE_STREAM`（**保持不变**）✅ |

能力失败套件同步转绿，既有 `:101-106`「没有终止帧的流报告截断」**未被修改**且仍通过（38/38），证明真截断护栏未被放宽。

### 七、终审轮补修：Anthropic 侧对称性缺口

> 本节由**终审节点**追加。上一节把 Anthropic 侧的 `max_tokens` 不对称记为「后续独立议题」，
> 终审复核认为**该判断不成立**，已在同一函数内补齐。

**为什么不能推迟**：A′ 的核心判据是「协议层是否宣告回合结束」，而 Anthropic 把这件事写在
`message_delta.stop_reason` 里——与 OpenAI 的 `finish_reason` 是**同位概念**。上一节点只改了
OpenAI 一侧，导致同一缺陷在另一条协议上原样存活，后果有二：

| Anthropic 上游实际行为 | 补修前 | 补修后 |
|---|---|---|
| `message_delta{stop_reason:"end_turn"}` 后直接 EOF（不发 `message_stop`） | `LLM_INCOMPLETE_STREAM`（**与 REPRO A 同一缺陷**） | 成功 |
| `message_delta{stop_reason:"max_tokens"}`（真撞上限） | `LLM_INCOMPLETE_STREAM` | `LLM_OUTPUT_TRUNCATED`（与 OpenAI `length` 同码） |

**实现要点**：把 `stop_reason` 提取为单一变量 `stopReason`，`max_tokens` 单列为真截断，
其余非空 `stop_reason`（`end_turn` / `stop_sequence` / `tool_use` / `refusal`）一律计入
`sawTerminal`——与 OpenAI 分支的 `if (finish) sawTerminal = true` 逐条对称，**不引入第二个出口**，
成功与截断仍各自只有单点对账。

`tool_use` 被计入终止帧这一点对 Agent 剪辑链路尤其关键：工具调用回合的正常结束过去同样会被
判成「流不完整」，而那正是本 bug 要修的失败面。

**回归护栏**：`capabilityFailures.test.ts` 新增用例 12（`end_turn` 后 EOF → 成功）与
用例 13（`max_tokens` → `LLM_OUTPUT_TRUNCATED`，且不得出现 `LLM_INCOMPLETE_STREAM`）。
原有 11 条与 `:101-106` 既有断言**未改动**，套件 40/40 全绿；复现矩阵 A–E 结果不变。
