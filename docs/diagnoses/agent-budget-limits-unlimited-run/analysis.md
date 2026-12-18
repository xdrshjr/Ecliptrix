# AI 剪辑 Agent 预算/次数/时长硬限制诊断分析

日期：2026-12-18
节点：Subtask #0（问题定位与分析）——本节点**不写修复代码**、不做 `git commit`。
范围文件：`src/lib/video-editing-agent/`、`src/app/api/video-editing-agent/chat/route.ts`、
`backend-services/basic-service/app/services/web_research/run_registry.py` 等。

---

## 1. 问题描述

用户反馈：AI Agent 剪辑视频时，间歇性出现两类提示：

1. **“本次请求的工具定义超出上下文预算”** —— 对应错误码 `tool_schema_budget`；
2. **“超出了这种工具调用次数上限限制”** —— 对应错误码 `tool_call_limit`（及同族的
   `model_call_limit`）。

用户要求：这些预算“尽可能大”——工具调用次数、任务执行次数**不设限制**；最长执行时间
**不设限制**（Agent 可能要连续剪 2~3 小时甚至更久）；相关限制一律**放宽或解除**。

---

## 2. 复现步骤

### 2.1 离线最小复现（本仓库已落地，可直接执行）

前置：仓库已 `npm install`（本工作区已有 `node_modules`）。无需任何 API Key、不启动桌面端、
不产生收费调用。在 PowerShell/终端逐行执行：

```powershell
Set-Location 'M:/takoAI/Ecliptrix'
node node_modules/vitest/vitest.mjs run --config docs/diagnoses/agent-budget-limits-unlimited-run/repro.config.ts --reporter verbose --no-color
```

当前结果（评审节点复核，2026-12-18 实跑）：`repro.config.ts` 共 **10** 条用例，**9 通过 /
1 失败（R10）**。测试断言的是“限制确实存在并会触发”的当前缺陷，因此“通过”代表复现成立；
**R10 当前失败**（原因见下表评审补注），另 **R7 是占位断言**。逐条实测见下表。

复现用例与实测值：

| 用例 | 内容 | 实测 |
|---|---|---|
| R1 | 连续调用第 81 次工具 | 直接返回 `tool_call_limit`，第 81 次不执行 |
| R2 | 连续请求第 41 次模型 | 返回 `model_call_limit` |
| R3 | 工具 schema 总量 > 48 KiB | `budgetModelContext` 抛 `tool_schema_budget` |
| R4 | 按需工具超过 12 个 | 触发驱逐/`tool_schema_budget` |
| R5 | 时间上限常量 | `AGENT_MAX_DURATION_MS=7_200_000`(2h)、`AGENT_IDLE_TIMEOUT_MS=1_800_000`(30min) |
| R6 | 研究小队预算 | 8 模型 / 10 工具 / 3 队 / 36 工具 / 60 模型 |
| R7 | 研究 run 调用 id 上限 | **占位断言 `expect(true).toBe(true)`，无真实断言（评审补注）**；真实证据只有代码 `run_registry.py:90-93` 与前端 `CALL_ID_CEILING=70` |
| R8 | 计划步数 | 20 步被静默截到 12 步 |
| R9 | 真注册表实测 | 共 92 个工具 = **89 527 B**；常驻 core 36 个 = **30 988 B** |
| R10 | 按需加载到上限附近 | **当前 FAIL**：实测 `load attempts=27, hitLoadBudget=false, offered=48, requestBytes=42577`（< 48 KiB）——12 个上限先把请求截在 42 577 B，该断言的两条分支都不成立；真正越过 48 KiB 的是 probe4 的 50 434 B（§2.2，已复跑） |

### 2.2 复现「本次请求的工具定义超出上下文预算」的两条真实触发路径

执行探针（为本诊断新建，不改业务代码）：

```powershell
node node_modules/vitest/vitest.mjs run --config docs/diagnoses/agent-budget-limits-unlimited-run/probe.config.ts --reporter verbose --no-color
```

实测输出（probe4）：

```
[probe4] loaded update_effect_draft,create_effect_draft evicted=
[probe4] loaded view_image evicted=
[probe4] loaded batch_image_to_video evicted=
[probe4] offered=40 offeredBytes=48599 requestBytes=50434 >48KiB=true
[probe4] budgetModelContext THROW: tool_schema_budget
```

即：仅加载 4 个按需工具（`effects_tools` 2 个 + `view_image` + `batch_image_to_video`）后，
实际发往模型的 `tools` JSON 已达 **50 434 B > 49 152 B（48 KiB）**，下一次模型请求在
`budgetModelContext` **还没发出**就被本地拒绝并报 `tool_schema_budget`。

第二条路径（probe3）：当长会话把上下文几乎填满时
`agent.ts:310-311` 的剩余额度 → 0，`ToolActivationState` 只剩 `ON_DEMAND_MIN_BYTES = 8 KiB`
保底，此时加载两个大工具（`update_effect_draft` 6 730 B + `create_effect_draft` 6 517 B
= 13 247 B > 8 192 B）直接抛：

```
[probe3] effects load THROW: tool_schema_budget
[probe3] floor offered=36 bytes=30988
```

> 评审补注（证据薄）：`probe.test.ts` **只有 probe4**，没有 probe3 的源码/日志产物，上面两行无法从诊断产物复跑。
> 「长会话把 schema 预算压到下限后装不下大工具」的 file:line 证据链见文末 `## 评审结论` 的补充证据（1）
> （`agent.ts:310-311` → `ToolActivationState.ts:10,22,47,64-67` → `exploreTools.ts:94-96`）。

---

## 3. 根因分析（含证据）

结论：两类报错都**不是模型窗口真的不够**，而是代码里写死的、与真实上下文窗口脱钩的
“硬上限”被触发。

### 3.1 根因 A：工具 schema 的 48 KiB 硬门 + 12 个按需上限 + 预算压缩归零（→ `tool_schema_budget`）

1. **请求侧硬门是固定 48 KiB，与窗口无关**：
   - `src/lib/video-editing-agent/modelContextBudget.ts:163-164`

     ```ts
     if (byteLength(input.tools ?? []) > 48 * 1024) {
       throw new Error('tool_schema_budget');
     }
     ```

   - 该 48 KiB 是**字面量**，不随 `windowTokens` 变化；而 UI 文案却提示用户“调大上下文窗口”
     （`src/lib/i18n.ts:10784`、`:6041`）——**调窗口根本无效**，因为硬门永远 48 KiB。

2. **按需工具的数量与总字节也写死**：
   - `src/lib/video-editing-agent/registry/ToolActivationState.ts:4`
     `const SCHEMA_LIMIT = 48 * 1024;`
   - 同文件 `:22` `setSchemaBudget` 用 `Math.min(SCHEMA_LIMIT, bytes)` **封顶**，即使模型
     有 1M 窗口也无法超过 48 KiB；
   - 同文件 `:64` `while (next.size > 12 || schemaBytes() > budget)` —— 按需工具**最多 12 个**；
   - 同文件 `:67` `if (!oldest) throw new Error('tool_schema_budget');` —— 塞不下就抛错。

3. **每请求的 schema 预算来自“窗口剩余量”，长会话后归零**：
   - `src/lib/video-editing-agent/agent.ts:310-311`

     ```ts
     activation.setSchemaBudget(tokensToBytes(window - maxTokens -
       2048 - budget.estimatedTokens));
     ```

   - 对话越长 `budget.estimatedTokens` 越接近 `limit`，剩余量趋近 0；`ToolActivationState`
     只剩 `ON_DEMAND_MIN_BYTES = 8 * 1024`（`:10`）保底，且受 `SCHEMA_LIMIT` 封顶
     （`:47`）。此时任何大一点的按需工具都装不下 → 模型刚调 `explore_tools` 就被
     `tool_schema_budget` 拒绝（`tools/exploreTools.ts:95` 把该错误原样返回给模型）。
   - 叠加事实：**常驻 core 工具本身就占 30 988 B**（R9 实测，36 个工具），占掉硬门
     49 152 B 的 63%；而全量 92 个工具 = **89 527 B**。只要模型探索到 2~3 个大类别，
     请求就逼近/越过 48 KiB。

4. **错误码文案/类型注释也在描述这个 48 KiB 硬门**：
   - `src/lib/video-editing-agent/types.ts:442-443`
     `/** On-demand tool schemas exceeded the 48 KiB disclosure cap. */ | 'tool_schema_budget'`
   - `src/lib/video-editing-agent/errorRecovery.ts:168`
     `tool_schema_budget: 'toolSchemaBudget'`

### 3.2 根因 B：调用次数写死为 40 次模型调用 / 80 次工具调用（→ `model_call_limit` / `tool_call_limit`）

1. **工具调用 80 次上限**：
   - `src/lib/video-editing-agent/tools/index.ts:611` `let calls = 0;`
   - 同文件 `:620` `if (++calls > 80) return toolErrorResponse({ success: false, error: 'tool_call_limit' });`
   - 注意 `calls` 是**按回合闭包计数**（`buildAllAgentTools` 调用期间跨所有工具共享），
     第 81 次起直接拒绝、**不产生任何副作用**（R1 已复现）。

2. **模型调用 40 次上限**：
   - `src/lib/video-editing-agent/agent.ts:292`
     `if (++modelCalls > 40) return localErrorStream('model_call_limit', currentModel);`
   - `modelCalls` 是本轮 agent 的闭包计数器，第 41 次模型请求直接返回错误流（R2 已复现）。

3. **提示词里也在把 40/80 写成硬纪律**：
   - `src/lib/video-editing-agent/promptParts.ts:87`
     `- 预算：模型调用 ≤40 次、工具调用 ≤80 次；接近上限时收敛到一个可交付的结果。`

4. **错误码链路完整落地（所以用户必然看到提示）**：
   - `agent.ts:430-431` 把 `model_call_limit` / `tool_call_limit` 分类出来；
   - `types.ts:445,447` 列入 `AgentStreamErrorCode`；
   - `errorRecovery.ts:169-170` 映射为界面文案 key；
   - `i18n.ts:10785-10786`（中文）与 `:6042-6043`（英文）就是对用户展示的这句提示。

### 3.3 根因 C：执行时长写死（2 小时硬上限 / 30 分钟空闲上限）

- `src/lib/video-editing-agent/timeouts.ts:13` `AGENT_IDLE_TIMEOUT_MS = 1_800_000;`（30 分钟无活动即停）
- 同文件 `:19` `AGENT_MAX_DURATION_MS = 7_200_000;`（单次运行**硬上限 2 小时**，再活跃也会被停）
- `src/app/api/video-editing-agent/chat/route.ts:43` `const AGENT_TIMEOUT = AGENT_IDLE_TIMEOUT_MS;`
- 同文件 `:48` `export const maxDuration = 1800; // 30 minutes (for Vercel/serverless platforms)`
- 同文件 `:512-526` 用 `setTimeout(..., AGENT_TIMEOUT)` 做服务端看门狗，到点发
  `error { code: 'server_timeout' }` 并 `triggerAbort('server_timeout')`；
- `src/lib/video-editing-agent/SSEStreamManager.ts:165-166` 客户端默认值取这两个常量；
  同文件 `:615-620`（空闲计时器）、`:630-635`（`AGENT_MAX_DURATION_MS` 到点 `endRun`）；
- 研究 run 的寿命也被夹在 2 小时：
  - `src/lib/server/researchRunClient.ts:34`
    `this.deadline = Date.now() + Math.min(options.remainingMs ?? 7200000, 7200000);`
  - `backend-services/basic-service/app/services/web_research/run_registry.py:51,60`
    `remaining_ms=7200000` / `now + min(remaining_ms, 7200000) / 1000`。

因此即便没有任何次数上限，剪 2~3 小时的任务也会在 2 小时被客户端 `maxDuration` 或后端
run deadline 强行终止。

> 评审补注：`route.ts:48` 的 `maxDuration = 1800` 是 Next.js 路由段配置，只在支持该配置的托管平台（如 Vercel）生效；本产品是 Electron + `output: 'standalone'`（`next.config.js:36`），本地运行时**不会**被它掐断。真正会终止长任务的是客户端 `SSEStreamManager.startMaxDuration()`（`SSEStreamManager.ts:232,630-635`，`AGENT_MAX_DURATION_MS`）与服务端 `server_timeout` 看门狗（`route.ts:510-526`）。改时长按这三处改；`maxDuration=1800` 可一并清除，以免将来部署到托管平台时再次触发。

### 3.4 根因 D：其他同族写死的次数/预算上限（会放大问题）

| 上限 | 位置 | 当前值 |
|---|---|---|
| 研究小队成员模型调用 | `crew/createCrewMember.ts:18` | 8 |
| 研究小队成员工具调用 | `crew/createCrewMember.ts:19` | 10 |
| 整轮研究小队次数 | `crew/runCrew.ts:13` | 3 |
| 整轮研究小队工具调用 | `crew/runCrew.ts:14` | 36 |
| 整轮研究小队模型调用 | `crew/runCrew.ts:15` | 60 |
| 研究 run 调用 id（前端） | `crew/runCrew.ts:17`、`tools/acquireWebMaterials.ts:21` | 70 |
| 研究 run 调用 id（后端） | `run_registry.py:92` | 80（`research_busy`） |
| 每回合 tier-2 出口调用 | `tools/hostToolAdapter.ts:20`（后端 `system_settings_service.py:185` 默认 60） | 60 |
| 每小时出口调用 | 后端 `system_settings_service.py:186`（默认 120，上限 600） | 120/分钟 |
| 研究小队成员超时 | `crewSettingsLoader.ts:29-30`、后端 `system_settings_service.py:92,102` | 30~180 s（默认 90） |
| 计划步数 | `tools/planTool.ts:19,35` | 归一到 12 步（schema 声明 20） |
| 浏览器工作区每 run 动作 | `backend-services/basic-service/app/services/browser_workspace/service.py:99-104`（设置 `system_settings_service.py:226,241`） | 150（系统设置夹取 10–500）→ `browser_budget_exceeded` |
| 浏览器网络抓取预算 | `backend-services/basic-service/app/services/web_research/browser_network.py:54-61` | 300 请求 / 60 MiB / 100 动作请求 / 20 MiB → `browser_budget_exceeded` |
| 出口每分钟限流 | `backend-services/basic-service/app/services/agent_host/egress.py:50-64`（设置 `system_settings_service.py:186,199`） | 120/分钟（系统设置夹取 1–600）→ `egress_rate_limited` |
| 同时活跃研究 run | `backend-services/basic-service/app/services/web_research/run_registry.py:54-56` | ≥4 → `research_busy`（并发上限，不是单任务预算） |
| 视觉审阅每日调用 | `system_settings_service.py:141-142`、`routers/agent_vision_router.py:184-187` | 120 调用 / 400 图（每日） |
| 技能预载分组 | `tools/skillTools.ts:81-84` | 最多 2 组 × 4 个工具，超出记 `group_limit` |
| YOLO 自动续跑次数 | `yoloAutonomy.ts:13` | 1 |
| 连续工具失败熔断 | `agent.ts:367` | 5 次（**失败循环保护**，不是次数预算） |
| 历史字符预算 | `historyBudget.ts:21` | 120 000 字符（压缩而非报错，与窗口挂钩，属正常保护） |

### 3.5 排除项

- `context_budget_exceeded`（`modelContextBudget.ts:209`）是**真实上下文窗口**不够时的
  最终拒绝，属于模型窗口的真实限制，不是本问题的“人为上限”；但历史上常有因为前面的
  48 KiB / 12 个 schema 限制把模型逼到被迫丢弃历史，从而间接导致它的可能——删除人为上限
  会同步缓解。
- `MAX_CONSECUTIVE_TOOL_FAILURES = 5`（`agent.ts:367`）是“连续 5 次工具失败就停”的
  熔断器，防的是失败反馈死循环（有 2026-04-07 生产事故背景），**不属于用户所指的预算**，
  建议保留（可在方案中列为默认不动项）。

---

## 4. 影响面

- **功能**：视频剪辑 AI Agent（`/api/video-editing-agent/chat`）在以下场景会直接失败：
  1. 一轮里探索/加载多个工具类别（按需 schema 累计） → `tool_schema_budget`；
  2. 长对话（历史把窗口填满）后再调 `explore_tools` 加载大工具 → `tool_schema_budget`；
  3. 复杂剪辑超过 40 次模型调用或 80 次工具调用 → `model_call_limit` / `tool_call_limit`；
  4. 单次任务超过 2 小时（或 30 分钟无活动） → 客户端 `MAX_DURATION_ERROR_MESSAGE`
     / 服务端 `server_timeout`；
  5. 大量联网检索/研究（crew 3 队 / 36 工具 / 70~80 call id / 出口每回合 60 次） →
     `crew_budget_exhausted`、`research_busy`、`egress_budget_exceeded`。
- **用户**：所有使用 AI Agent 进行较长、较复杂剪辑的用户；尤其是“剪 2~3 小时长视频”的
  目标用户（用户原话明确点名此场景）。
- **界面表现**：`i18n.ts:10785-10786` 的提示会让用户按文案去“调大上下文窗口”，但 48 KiB
  硬门与 `SCHEMA_LIMIT` 封顶使其无效——属于**误导性修复建议**。
- **非影响**：普通单轮简单编辑（工具<40 次、时长<2h、未加载大 schema）不会触发。

---

## 5. 候选修复方案（对比）

| 方案 | 做法 | 侵入性 | 风险 | 工作量 |
|---|---|---|---|---|
| **A（推荐）**：把人为上限改为“随窗口/随会话派生”，并移除次数与时长硬上限 | ① `modelContextBudget.ts:163` 删掉 48 KiB 硬门（带 token 预算的工具 schema 改由窗口剩余额度推导：`toolsBytes <= tokensToBytes(limit - messageEstimate)`，不足只报真实的 `context_budget_exceeded`）；② `ToolActivationState` 去掉 `next.size > 12` 与 `SCHEMA_LIMIT` 封顶，`setSchemaBudget` 接受窗口派生额度（保留 8 KiB 安全下限）；③ `agent.ts:292` / `tools/index.ts:620` 去掉 `modelCalls > 40`、`calls > 80` 计数；④ `timeouts.ts` 去掉 `AGENT_MAX_DURATION_MS` 硬上限、`SSEStreamManager` 不再启动 maxDuration 计时器，`route.ts:48` 的 `maxDuration` 上调/去除；空闲看门狗改为长窗（如 24h）或按实际活动重置；⑤ 研究 run deadline（前端 7200000 / 后端 min(…,7200000)）与 crew/egress/call-id 上限同步放宽到“基本不限” | 中（约 12~16 个文件，均为常量与守卫逻辑的删除/派生） | 中低：去掉的是人为阈值；真实窗口裁剪（`budgetModelContext` 的压缩+丢弃批次）仍在，用户可随时停；保留 5 次连续失败熔断 | 中（2~4 小时） |
| **B**：把预算做成后台“系统设置”可配项（默认极大） | 在 `system_settings_*`/`agent-host-config.yaml` 增加 `agent_max_model_calls`、`agent_max_tool_calls`、`agent_max_duration_s`、`schema_max_bytes` 等，默认 0=不限；前端读取快照注入 | 高（后端模型+设置面板+快照+前端 4 处注册点） | 中：多一层配置漂移风险；仍保留“默认值可被改成小值”的问题 | 大（1~2 天） |
| **C**：仅把常量大幅调大（40→100000、80→100000、2h→24h、48KiB→1MiB） | 逐处改字面量 | 低（6~8 个文件） | 中：仍有隐藏天花板，未来再次踩中；48KiB 硬门对“调窗口”仍不适用 | 小（1 小时） |

补充否决项：把工具 schema 全部常驻 → 反而把请求推到 89 KiB、更容易撞门，**否决**。

---

## 6. 推荐修复（方案 A）及理由

**推荐方案 A：解除/派生人为上限，保留真实的上下文裁剪与失败熔断。**

理由（对应根因）：

1. 用户要求“工具调用次数、任务执行次数不做限制，最长执行时间不做限制”。`modelCalls > 40`、
   `calls > 80`、`AGENT_MAX_DURATION_MS`、`maxDuration=1800`、研究 run 7200000 ms 全是
   **与模型能力无关的写死常量**，属于纯人为限制——直接删除计数器/计时器即可满足需求，
   且不引入新的状态。
2. `tool_schema_budget` 的根本问题是 `48 * 1024` 与窗口无关（`modelContextBudget.ts:163`）
   且 `SCHEMA_LIMIT` 封顶 `setSchemaBudget`（`ToolActivationState.ts:22,47`），导致
   “窗口越大越不能用”——与用户“把窗口调大”的提示相矛盾。正确做法是把 schema 额度改为
   **由窗口剩余 token 派生**（与 `budgetModelContext` 的 `limit` 同一量纲，沿用已有的
   `bytesToTokens`/`tokensToBytes`），并把 `next.size > 12` 的数量上限去掉（只受真实
   schema 字节额度约束，放不下时按 LRU 驱逐，仍放不下才报真实 `context_budget_exceeded`）。
3. 真正的保护（`historyBudget` 压缩、`budgetModelContext` 的批次丢弃、`context_budget_exceeded`）
   仍在，模型上下文窗口的真实限制仍被保留——不会因为删除人为上限而对供应商发起必被拒的请求。
4. 安全护栏 `MAX_CONSECUTIVE_TOOL_FAILURES=5`（失败反馈循环熔断）与用户随时的
   `Stop`（`abortSignal`）保持不变，避免无限空转；`MAX_CONSECUTIVE_TOOL_FAILURES` 不是
   “次数预算”，不应一并删除。
5. 同步项：`promptParts.ts:87` 的 YOLO 提示词“模型调用 ≤40 次、工具调用 ≤80 次”需随代码
   同步改为“不设次数上限”；`types.ts:442-443` 与 `i18n.ts` 中“调大上下文窗口可解决
   tool_schema_budget”的文案应更新为与真实行为一致（或保留文案但不再由 48 KiB 触发）。

### 修复落点清单（供 Subtask #2 对照）

| 文件 | 行 | 改动要点 |
|---|---|---|
| `src/lib/video-editing-agent/modelContextBudget.ts` | 163-165 | 删除 48 KiB 硬门；schema 视为请求预算内的一部分或改由窗口剩余额度推导 |
| `src/lib/video-editing-agent/registry/ToolActivationState.ts` | 4,22,47,64 | 去掉 `SCHEMA_LIMIT` 封顶与 `next.size > 12`；额度随窗口派生，保留 8 KiB 下限 |
| `src/lib/video-editing-agent/agent.ts` | 292,310-311 | 删 `modelCalls > 40` 与 `model_call_limit`；schema 额度推导与窗口同量纲 |
| `src/lib/video-editing-agent/tools/index.ts` | 611,620 | 删除 `calls > 80` 计数与 `tool_call_limit` 拒绝 |
| `src/lib/video-editing-agent/timeouts.ts` | 13,19 | 去掉/放大 `AGENT_MAX_DURATION_MS`；空闲看门狗放宽或仅作异常兜底 |
| `src/app/api/video-editing-agent/chat/route.ts` | 43,48,512-526 | `maxDuration` 上调/去除；空闲看门狗阈值随新常量 |
| `src/lib/video-editing-agent/SSEStreamManager.ts` | 165-166,615-635 | 不再启动 maxDuration 计时器；idle 跟随新常量 |
| `src/lib/server/researchRunClient.ts` | 34 | 去掉 `Math.min(…, 7200000)` 上限 |
| `backend-services/basic-service/app/services/web_research/run_registry.py` | 51,60,92 | 去掉 `min(remaining_ms, 7200000)` 与 80 个 call id 上限 |
| `src/lib/video-editing-agent/crew/createCrewMember.ts` | 18-19 | 放宽/移除 8 模型 / 10 工具上限 |
| `src/lib/video-editing-agent/crew/runCrew.ts` | 13-17 | 放宽/移除 3 队 / 36 工具 / 60 模型 / 70 call id |
| `src/lib/video-editing-agent/tools/acquireWebMaterials.ts` | 21,290 | 去掉 70 call id 上限 |
| `src/lib/video-editing-agent/tools/hostToolAdapter.ts` | 20,167 | 放宽每回合出口 60 次上限 |
| `src/lib/video-editing-agent/crewSettingsLoader.ts` | 29-30 | 成员超时上限 180 s 放宽 |
| `src/lib/video-editing-agent/yoloAutonomy.ts` | 13 | `YOLO_CONTINUE_LIMIT` 放宽（若要求任意长） |
| `src/lib/video-editing-agent/promptParts.ts` | 87 | 提示词中的 40/80 条款同步改写 |
| `src/lib/video-editing-agent/types.ts` / `i18n.ts` | 442-443 / 10784,6041 | 注释与“调窗口可解决”文案与新行为对齐 |
| 后端 `system_settings_service.py` / `system_settings_models.py` | 92,102,185-186,198-199,246-247 | 若保留设置项，放宽范围与默认值 |

### 新增回归测试（Subtask #2 落地时）

- 将 `docs/diagnoses/agent-budget-limits-unlimited-run/repro.test.ts` 的 R1~R5、R10 断言
  **反向**改成正确行为（第 81 次工具仍执行、第 41 次模型仍请求、>48 KiB schema 不再抛
  `tool_schema_budget`、2h 不被强制终止、enormous 额度可被窗口派生），并同步修正既有测试：
  - `src/lib/video-editing-agent/__tests__/toolActivation.test.ts:17-29` 目前断言“第 81 次
    被拒”；修复后必须改写该用例；
  - 同文件 `:89,93` 的 48 KiB 断言；
  - `sseStreamManager.timeout.test.ts`（空闲 30 分钟 + 宽限）；
  - `crew/__tests__/createCrewMember.test.ts`（`MAX_TOOL_CALLS` / `MAX_MODEL_CALLS` 断言）。
- 建议另加一条：`budgetModelContext` 在窗口被真正填满时仍返回 `context_budget_exceeded`
  （不要因为删掉 48 KiB 而把真实窗口保护一并删掉）。

---

## 7. 证据摘要（文件:行 速查）

- `src/lib/video-editing-agent/modelContextBudget.ts:163` —— 48 KiB 硬门 → `tool_schema_budget`
- `src/lib/video-editing-agent/registry/ToolActivationState.ts:4,10,22,47,64,67` —— 48 KiB 封顶 / 8 KiB 下限 / 12 个按需上限 / 超限抛错
- `src/lib/video-editing-agent/agent.ts:292` —— `++modelCalls > 40` → `model_call_limit`
- `src/lib/video-editing-agent/agent.ts:310-311` —— 长会话把 schema 预算压到归零
- `src/lib/video-editing-agent/tools/index.ts:620` —— `++calls > 80` → `tool_call_limit`
- `src/lib/video-editing-agent/timeouts.ts:13,19` —— 30 分钟空闲 / 2 小时硬上限
- `src/app/api/video-editing-agent/chat/route.ts:43,48,512-526` —— 服务端看门狗与 `maxDuration=1800`
- `src/lib/video-editing-agent/SSEStreamManager.ts:166,615-635` —— 客户端空闲 / maxDuration 计时器
- `src/lib/video-editing-agent/crew/createCrewMember.ts:18-19`、`crew/runCrew.ts:13-17` —— 小队成员与整轮上限
- `backend-services/basic-service/app/services/web_research/run_registry.py:51,60,92` —— run 2h 与 80 call id 上限
- `src/lib/server/researchRunClient.ts:34` —— run deadline 7200000 ms
- `src/lib/video-editing-agent/tools/hostToolAdapter.ts:20,167`、`tools/acquireWebMaterials.ts:21,290` —— 出口/研究调用上限
- `src/lib/video-editing-agent/promptParts.ts:87`、`types.ts:442-447`、`errorRecovery.ts:168-170`、`i18n.ts:10784-10786,6041-6043` —— 用户可见提示与错误码链路

## 8. 诊断产物

- `docs/diagnoses/agent-budget-limits-unlimited-run/repro.test.ts` / `repro.config.ts` —— 10 条复现断言（**评审复核：9 通过 / R10 失败**；R7 为占位断言）
- `docs/diagnoses/agent-budget-limits-unlimited-run/probe.test.ts` / `probe.config.ts` —— 仅含 probe4 一条实测路径（50 434 B > 48 KiB → `tool_schema_budget`，已复跑）；**probe3 的源码/日志不在产物中**（长会话路径见 `## 评审结论` 补充证据（1））

---

## 评审结论

> 评审节点（Subtask #1，高级评审）：只修改本 `analysis.md`，未改业务代码、未 `git commit`。
> 复核方式：逐条回读源文件 + 本节点实跑 `repro.config.ts` 与 `probe.config.ts`。

### 结论先行

- **根因成立，主证据链闭合**：用户可见的两句提示（`i18n.ts:10784` 的 toolSchemaBudget、
  `:10785-10786` 的 modelCallLimit / toolCallLimit）的每一个产生点都在代码里逐行对上。
- **原报告 3 处证据需修正**（已在上文 `## 2` 与 `## 8` 就地改正）：
  1. 复跑 `repro.config.ts` 是 **9 通过 / 1 失败（R10）**，不是「9/9 全绿」；且 **R7 是 `expect(true).toBe(true)` 占位断言**。真正的「50 434 B > 48 KiB → `tool_schema_budget`」证据只有 **probe4**（本次复跑输出逐字一致）。
  2. **probe3 没有源码产物**（`probe.test.ts` 只有 probe4）。长会话 → 8 KiB 下限 → 装不下大工具的链条已在本结论「补充证据（1）」补齐到 file:line。
  3. `route.ts:48` 的 `maxDuration=1800` 在 Electron standalone 下不生效（`next.config.js:36`）；真正终止长任务的是客户端 `startMaxDuration` 与 `server_timeout` 看门狗。
- **候选修复 A 方向正确但有 2 个一致性缺口**（删 48 KiB 硬门却不补计量 → 会退化成供应商 `context_overflow`；`setSchemaBudget` 与 `budgetBytes` 对 core 重复计量）。详见「候选修复审查」。
- **最终推荐修复（单一定案）**：**方案 A′**——对 A 的最小修正，见文末「最终推荐修复」。

### 一、证据逐条核验（✅ 已读源码 / 已实跑）

| 报告引用 | 核验 | 备注 |
|---|---|---|
| `modelContextBudget.ts:163-165` 48 KiB 硬门 → `throw 'tool_schema_budget'` | ✅ | 字面量，与 `windowTokens` 无关 |
| `registry/ToolActivationState.ts:4,10,22,47,64,67` | ✅ | `SCHEMA_LIMIT` 封顶 / `ON_DEMAND_MIN_BYTES` 8 KiB 下限 / `next.size > 12` / 无 oldest 可驱逐时抛错 |
| `agent.ts:292` `++modelCalls > 40` → `model_call_limit` | ✅ | |
| `agent.ts:310-311` 窗口剩余 → `setSchemaBudget` | ✅ | 需修（见候选修复审查） |
| `tools/index.ts:611,620` `++calls > 80` → `tool_call_limit` | ✅ | 闭包按 `buildAllAgentTools` 每回合计数 |
| `timeouts.ts:13,19` 30min / 2h | ✅ | |
| `route.ts:43,48,510-526` | ✅ 在位 | `maxDuration=1800` 仅在托管平台生效（补注见 §3.3） |
| `SSEStreamManager.ts:165-166,615-635` | ✅ | 补充：`startMaxDuration()` 在 `:232` 被 `connectAndRead()` 调用 |
| `researchRunClient.ts:34` 7200000 | ✅ | 补充：`route.ts:338` 构造时未传 `remainingMs` → 恒吃 7 200 000 |
| `run_registry.py:51,60,92` | ✅ | 另见 `:54-56` 并发 4、`:90-93` 80 个 call id |
| `crew/createCrewMember.ts:18-19`、`crew/runCrew.ts:13-17` | ✅ | |
| `tools/acquireWebMaterials.ts:21,290`、`tools/hostToolAdapter.ts:20,167` | ✅ | |
| `crewSettingsLoader.ts:29-30`、`yoloAutonomy.ts:13` | ✅ | |
| `promptParts.ts:87`、`types.ts:442-447`、`errorRecovery.ts:168-170`、`i18n.ts:10784-10786,6041-6043` | ✅ | 逐字对上 |
| `planTool.ts:19,35`（12 步 / schema 声明 20） | ✅ | |
| `agent.ts:367 MAX_CONSECUTIVE_TOOL_FAILURES=5`、`historyBudget.ts:21 120_000` | ✅ | |
| `repro.config.ts` 实跑 | ⚠️ **9 passed / 1 failed（R10）** | `[repro] load attempts=27, hitLoadBudget=false, offered=48, requestBytes=42577` |
| `probe.config.ts`（probe4）实跑 | ✅ 逐字一致 | `offered=40 offeredBytes=48599 requestBytes=50434 >48KiB=true` → `budgetModelContext THROW: tool_schema_budget` |

### 补充证据（把薄证据补成 file:line 链）

**（1）长会话 → schema 预算塌到 8 KiB 下限 → `tool_schema_budget`（替代缺失的 probe3）**
1. `agent.ts:310-311`：`activation.setSchemaBudget(tokensToBytes(window - maxTokens - 2048 - budget.estimatedTokens))`。
2. `budgetModelContext` 把消息压到 `estimate() <= limit = windowTokens - maxTokens - 2048`（`modelContextBudget.ts:162,185-209`）；`estimatedTokens` 可任意接近 `limit` → 传入 `setSchemaBudget` 的字节数可 → 0。
3. `ToolActivationState.ts:22`：`Math.max(0, Math.min(SCHEMA_LIMIT, bytes))` → 0；`:47`：`budgetBytes() = Math.min(SCHEMA_LIMIT, core + Math.max(0, ON_DEMAND_MIN_BYTES))`。R9 实测 core = 30 988 B → 预算 = 30 988 + 8 192 = **39 180 B**。
4. `:64-67`：`while (next.size > 12 || schemaBytes() > budget)`。只加载 `update_effect_draft`(6 730 B) + `create_effect_draft`(6 517 B)（字节数见 `probe.test.ts:38`）→ `schemaBytes = 30 988 + 13 247 = 44 235 > 39 180`，`next.size = 2 ≤ 12`，`filter(([name]) => !requested.includes(name))` 为空 → **throw `tool_schema_budget`**。
5. 抛错被 `tools/exploreTools.ts:94-96` 捕获并作为 `{ success:false, error:'tool_schema_budget' }` 回给模型；`agent.ts:429` 分类 → `errorRecovery.ts:168` → `i18n.ts:10784` 就是用户看到的那句提示。

**（2）R10 为什么失败（修正 §2.1）**
- R10 的 `load()` 循环会先被 `next.size > 12` 截断：12 个按需工具经 LRU 驱逐后最终 `offered=48`（36 core + 12 on-demand），`requestBytes=42 577 B < 48 KiB`；此时 `hitLoadBudget` 也不会为 true（预算 49 152 B，装得下），两条断言分支都不成立。
- 越过 48 KiB 的真实证据只有 probe4：它只加载 4 个大工具（effects×2 + view_image + batch_image_to_video）使 `offered=40`、`requestBytes=50 434 B`，于是 `budgetModelContext` 先于供应商就抛 `tool_schema_budget`。两者不矛盾：probe4 的内存组合与 R10 的 LRU 驱逐结果不同。

**（3）服务端空闲看门狗只在工具活动时重置（原报告未提，改时长必须一起处理）**
- `route.ts:589` 把 `resetTimeout` 作为 `onToolActivity` 传入 `subscribeAgentEvents`；`agent.ts:584-587,596-597` 只在 `tool_execution_start` / `tool_execution_end` 调用它。
- `text_delta` / `thinking_delta` **不重置服务端看门狗**；而客户端 `SSEStreamManager` 的 `ACTIVITY_EVENT_TYPES`（`:108-113`）反而包含它们。
- 影响：长时间模型生成（有文本但没工具调用）超过 `AGENT_IDLE_TIMEOUT_MS` 会被 `server_timeout` 掐断——即使删了 2 小时上限，2~3 小时的「纯生成/长推理」段仍可能中断。修复时必须把重置来源扩到所有流式进展。

**（4）与 `AGENT_IDLE_TIMEOUT_MS` 写死的文案（原报告未提）**
- `i18n.ts:6030`（`idleTimeout: 'No progress for 30 minutes...'`）、`:6036`（`serverTimeout`）、`:10773`、`:10779` 四处硬写「30 分钟」。改阈值时必须同步，否则界面分钟数与真实阈值不符。

**（5）同族上限遗漏（已补入 §3.4 表）**
- 浏览器工作区 `max_actions_per_run` 150（夹取 10–500）→ `browser_budget_exceeded`（`browser_workspace/service.py:99-104`）；
- 浏览器网络预算 300 请求 / 60 MiB / 100 动作请求 / 20 MiB（`web_research/browser_network.py:54-61`）；
- 出口每分钟 120（夹取 1–600）→ `egress_rate_limited`（`agent_host/egress.py:50-64` + `system_settings_service.py:186,199`）；
- 同时活跃研究 run ≥4 → `research_busy`（`run_registry.py:54-56`，并发上限，不是单任务预算）；
- 视觉审阅每日 120 调用 / 400 图（`system_settings_service.py:141-142`、`routers/agent_vision_router.py:184-187`）；
- 技能预载最多 2 组 × 4 个工具（`tools/skillTools.ts:81-84`）。

**（6）测试钉死清单（补充原报告被截断的部分，供 Subtask #2）**
- `__tests__/toolActivation.test.ts:17-29`（第 81 次被拒）、`:55,58`（`toHaveLength(12)`）、`:89,93`（< 48 KiB）
- `__tests__/subtitleDisclosure.test.ts:129`（resident < 48 KiB）
- `__tests__/modelContextBudget.test.ts:86-97`（D-07 单位一致与窗口下界）
- `__tests__/agent.providerError.test.ts:94,100`（`tool_schema_budget` 分类映射，保留不动）
- `__tests__/systemPrompt.yolo.test.ts:61-63,122-128`（`YOLO_DIRECTIVE` ≤700 字、`yolo ≤ interactive+400`）
- `__tests__/chatRoute.timeoutOrder.test.ts:17`（按 `AGENT_TIMEOUT` 字符串切片源码）
- `components/.../timeline/__tests__/TimelineChatPanel.errorCard.test.tsx:125-126`（`IDLE_TIMEOUT_ERROR_MESSAGE` / `MAX_DURATION_ERROR_MESSAGE`）
- `crew/__tests__/createCrewMember.test.ts:106,128-129`、`crew/__tests__/runCrew.test.ts:237-274`
- `__tests__/sseStreamManager.timeout.test.ts:83,88-91`
- `__tests__/yoloAutonomy.test.ts:74,105`
- `src/lib/i18n.ts` 的 `idleTimeout` / `serverTimeout` 两段 30 分钟文案（4 处）

### 二、候选修复审查

**方案 A（原推荐）方向成立，但有 4 个必须补明的边界：**

1. **删 48 KiB 硬门后，工具字节会从所有预算里消失。** `modelContextBudget.ts:179-183` 的 `estimate()` 是**故意** `tools: []` 的（注释说明 schema 由独立 48 KiB 硬门治理）。若只删 `:163-165` 不补计量，`budgetModelContext` 的 `limit` 只约束消息与系统提示 → 工具 schema 可把它推过供应商窗口，结果从本地可诊断的 `tool_schema_budget` 变成供应商 400 `context_overflow`（`retryOnContextOverflow` 的 0.7× 重试也可能再次拒绝），**问题没解决反而更难定位**。必须把 `bytesToTokens(byteLength(input.tools ?? []))` 纳入同一个 `limit`。
2. **`setSchemaBudget` 与 `budgetBytes()` 对 core 重复计量。** `agent.ts:310-311` 传入的是「窗口剩余额度」（字节总量）；而 `ToolActivationState.ts:45-48` 的 `budgetBytes()` 把 `coreBytes` 再加一次（`core + max(onDemandBudget, 8KiB)`），`:64` 再拿 `schemaBytes()`（`core + 按需`）与之比较——净效果是**按需额度 = 传入的剩余额度**（不减 core）。48 KiB 门在时被门兜住；门删掉后，总工具字节最大可达 `core + 剩余`，比窗口多约 30 988 B（≈15.5k token），在窗口接近满时会真正溢出。修法必须二选一、只留一处计量：
   - (a) `setSchemaBudget` 传 `remainingBytes - currentCoreBytes`（维持 `budgetBytes = core + onDemand`）；或
   - (b) 让 `budgetModelContext` 把 tools 计入 `estimate()`，`budgetBytes` 不再额外加 core。
3. **原子性**：`modelContextBudget.ts:163-165` 的硬门与 `ToolActivationState.ts:22,47` 的 `SCHEMA_LIMIT` 封顶、`:64` 的 `next.size > 12` 必须在**同一次改动**内一起放开；只改一边会出现「加载成功但下一请求仍被门拒」或反之。`agent.ts:299` 先算 `budgetModelContext`、`:310` 才设额度，改动后两者的先后与量纲仍需自洽。
4. **保留 8 KiB 下限的代价**：`ON_DEMAND_MIN_BYTES` 在窗口剩余为 0 时仍会给约 39 180 B（≈19.6k token）的工具额度，理论上可越过估算窗口；`bytesToTokens` 用 2 B/token 的保守口径（`:80-90`）通常兜得住，但不是严格保证。要严格的话，应让 8 KiB 下限触发「消息继续压缩」而不是「越过 limit」。

**错误路径/并发/文案的额外检查：**
- 并发无风险：`activation`、`modelCalls`、`calls`、`turnState` 都是每请求闭包，不跨请求共享。
- `exploreTools.ts:94-96` 仍会把 `tool_schema_budget` 原样回给模型；若保留该错误码，要确保它只在真实超窗口时触发。
- 删 `model_call_limit` / `tool_call_limit` 时，`types.ts:442-447` 的联合与 `errorRecovery.ts:162-175` 的 `Record<AgentStreamErrorCode, …>` 穷尽映射必须同步删项；`i18n.ts` 的 `agentStream.errors` 因 `t.agentStream.errors[serverErrorMessageKey(code)]` 的方括号读取被死键扫描器豁免（`noDeadI18nKeys.test.ts:132-136,161`），不会触发死键棘轮，但 `agent.providerError.test.ts:94,100` 钉住了 `tool_schema_budget` 的分类。
- `promptParts.ts:87` 的 YOLO 提示词要改：`YOLO_DIRECTIVE` 现为 640 字，上限 700（仅 60 字余量），且测试还要求 `yolo ≤ interactive + 400`（`systemPrompt.yolo.test.ts:122-128`）；把 40/80 那句改成「不设次数上限」字数更短，安全。
- **不能删**：`MAX_CONSECUTIVE_TOOL_FAILURES=5`（`agent.ts:367`，失败循环熔断，不是次数预算）、`historyBudget` 压缩（`:21`，真实上下文管理）、`context_budget_exceeded`（`modelContextBudget.ts:209`，真实窗口拒绝）、`retryOnContextOverflow` 的 0.7× 重试、用户 `Stop`/`abortSignal`。
- **方案 B（设置项可配）**：对用户「放宽或解除」的诉求是过度设计（后端模型+面板+快照+前端注册 4 处），且保留「默认值被改小」的隐患 → 维持否决。
- **方案 C（只调大常量）**：仍留下隐藏天花板（1 MiB / 24h 等），且 48 KiB 硬门与「调窗口」的冲突未解 → 维持否决。

### 三、最终推荐修复（单一定案：**方案 A′**）

**A′ = 方案 A + 「窗口单点计量」一致性修正 + 看门狗重置源扩展。** 用户要的是「次数不设限、时长不设限、预算尽可能大」；A′ 只删/派生人为常数、保留真实窗口保护与失败熔断，是**最小且自洽**的改法。

按依赖顺序的改动清单（供 Subtask #2 直接照做）：

1. **`src/lib/video-editing-agent/modelContextBudget.ts`**
   - 删除 `:163-165` 的 `if (byteLength(input.tools ?? []) > 48 * 1024) throw new Error('tool_schema_budget')`；
   - `estimate()`（`:183-184`）把 `tools: []` 改为计入 `bytesToTokens(byteLength(input.tools ?? []))`，让工具 schema 与消息共享唯一的 `limit`（`:162`）；`:209` 的 `context_budget_exceeded` 成为唯一真实拒绝。
2. **`src/lib/video-editing-agent/registry/ToolActivationState.ts`**
   - 去掉 `:4` 的 `SCHEMA_LIMIT = 48 * 1024` 封顶（`:18` 初始化、`:22` 的 `Math.min`）与 `:64` 的 `next.size > 12`；
   - 保留 `ON_DEMAND_MIN_BYTES`（`:10`）与 `budgetBytes()` 的形式，但把 `setSchemaBudget` 的入参语义与 `budgetBytes` 的「是否含 core」在注释与代码中钉成**唯一口径**（推荐 (a)：入参 = 按需额度 = 窗口剩余字节总数 − core 字节）。
3. **`src/lib/video-editing-agent/agent.ts`**
   - `:292` 删除 `++modelCalls > 40` 与 `model_call_limit`；`:430-431` 的 `classifyProviderError` 两行随之删除（若保留错误码做兼容，则删 `localErrorStream` 产生点即可）；
   - `:310-311` 的 `setSchemaBudget(...)` 改成与第 1、2 条同一口径的推导（`Math.max(0, tokensToBytes(limit - budget.estimatedTokens) - currentCoreBytes)` 之类），确保**下一请求**与 `budgetModelContext` 的 `estimate()` 用同一份字节数、不重复计 core。
4. **`src/lib/video-editing-agent/tools/index.ts`**：`:611` 删 `let calls = 0`，`:620` 删 `++calls > 80` 的 `tool_call_limit` 拒绝（保留 `activation.canExecute` 检查）。
5. **时长**：`timeouts.ts:19` 删 `AGENT_MAX_DURATION_MS`；`SSEStreamManager.ts:232` 不再 `startMaxDuration()`（`:630-643` 与配置字段 `:70,139` 一并清理）；`route.ts:48` 的 `maxDuration` 去掉；**保留** `AGENT_IDLE_TIMEOUT_MS` 作为「无进展」看门狗，但：`route.ts:43,510-526` 的 `AGENT_TIMEOUT` 阈值放大；`agent.ts:584-597` 的 `onToolActivity` 扩到 `text_delta`/`thinking_delta`/`message_start` 等所有流式进展（对齐客户端 `SSEStreamManager.ts:108-113`）；同步 `i18n.ts:6030,6036,10773,10779` 的 30 分钟文案。
6. **同族次数上限（已复核的文件:行）**：
   - `crew/createCrewMember.ts:18-19`（8 / 10）→ 移除或放宽；
   - `crew/runCrew.ts:13-17`（3 / 36 / 60 / 70）→ 移除或放宽；
   - `tools/acquireWebMaterials.ts:21,290`（70）→ 移除；
   - `tools/hostToolAdapter.ts:20,167-178`（每回合 60）+ `backend-services/.../system_settings_service.py:185-199`（默认 60，夹取 1–200）；`egress.py:50-64` 的每分钟 120（夹取 1–600）→ 放宽；
   - `backend-services/.../run_registry.py:51,60,92`（7 200 000 与 80）→ 移除；`src/lib/server/researchRunClient.ts:34` 的 `Math.min(…, 7200000)` → 去掉封顶；
   - `crewSettingsLoader.ts:29-30` 的 30–180 s 夹取 + `system_settings_service.py:92,102` → 放宽（建议 ≥3600）；
   - 同族遗漏：`browser_workspace/service.py:99-104`（`max_actions_per_run`）、`web_research/browser_network.py:54-61`（300/60MiB/100/20MiB）、`agent_vision_router.py:184-187`（日 120/400）、`skillTools.ts:81-84`（2 组 ×4）、`yoloAutonomy.ts:13`（`YOLO_CONTINUE_LIMIT=1`，按「任务执行次数不限」一起评估）；
   - `promptParts.ts:87` 改成「不设次数上限」，总长仍 ≤700。
7. **测试（Subtask #2）**：把 `repro.test.ts` 的 R1–R5、R10 反向改成正确行为（第 81 次仍执行、第 41 次仍请求、>48 KiB 不再抛 `tool_schema_budget`、2h 不终止），并同步修正「已钉死」清单里的所有断言（见补充（6））；新增一条「窗口真正被填满时仍返回 `context_budget_exceeded`」，确认没有把真实窗口保护一并删掉。R7 补成真实断言（`run_registry.py:90-93` 的 ≥80 或删除该项）。
8. **不删**：`MAX_CONSECUTIVE_TOOL_FAILURES=5`、`historyBudget` 压缩、`context_budget_exceeded`、`retryOnContextOverflow`、用户 Stop/`abortSignal`。

**为什么是 A′（而非 A / B / C）**：用户明确要求「次数与时长不设限、预算尽可能大」，只能走「删人为上限 + 按窗口派生」；但**删 48 KiB 不补单点计量**会把本地可诊断错误换成供应商 `context_overflow`（更难查、重试仍失败），违背「根因是人为限制、不是窗口真的不够」的结论。A′ 只动 5 个核心文件（`modelContextBudget` / `ToolActivationState` / `agent` / `tools/index` / `timeouts`）+ `SSEStreamManager` / `route` 计时器，再加同族上限与文案；不引入配置层（否决 B），不留隐藏天花板（否决 C），保留真实窗口与熔断，不引入无限空转的新风险。
