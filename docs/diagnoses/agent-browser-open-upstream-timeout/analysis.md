# Agent 打开浏览器必失败：`upstream_timeout` 被误报成「搜索服务响应超时」

诊断日期：2026-11-27 · 诊断基线：`42ef1839` · 节点：Subtask #0（只诊断，不写修复代码，不提交）

复现脚本：`docs/diagnoses/agent-browser-open-upstream-timeout/repro.py`（已实跑通过，三段全 PASS）

---

## 1. 问题描述

YOLO 模式下让 Agent「抓取今日 AI 热点原始报道」，Agent 连续 4 次调用 `browser_open`
全部失败，界面依次给出两句与真实原因无关的中文：

| 第几次 | 界面文案 | 用户/模型据此推出的结论 | 真实原因 |
|---|---|---|---|
| 1、2、4 | 搜索服务响应超时，请稍后重试 | 搜索供应商挂了 | 浏览器 `open` 命令被自己的 20 s 预算掐断 |
| 3 | 网站或网络策略拒绝了本次请求。 | 目标站点封了我们的 IP | 同一 URL 的第二次调用被**客户端自己**的去重记忆拦住 |

两条都不成立，而且互相矛盾：第 3 条说「站点拒绝」，但同一轮里 `egress_tools.http_request`
对同一批站点返回的是 `{"status":200,"headers":{"content-type":"text/html; charset=UTF-8"}}`——
网络、DNS、出口代理都是通的，被拒绝的只有浏览器这条路。

后果链（任务日志 239–249 行）：

```
执行计划 (1/4)
假设：浏览器 upstream_timeout 连续 3 个目标站点失败（qbitai/techcrunch/theverge），
      按 YOLO 降级改用 HTTP/RSS 抓取，并在报告中标注该限制。
受阻  浏览器实时浏览（4 次失败：upstream_timeout / blocked_repeat）
```

即：**一次预算错配 + 一次错误记忆，把「浏览器可用」这条能力整体判死**，Agent 转而用
`bash`+`curl`/RSS 抓取，并在报告里对用户声明「浏览器不可用」。这不是降级，是能力误报。

关键判断：这不是环境问题、不是代理问题、不是站点反爬。它是两处本地逻辑：

1. 内层实际最坏耗时是外层预算的 **2 倍以上**（44 s / 42 s vs 20 s），超时必然发生；
2. `upstream_timeout` 属于 `transient`（理应可重试），却被客户端记成「永久失败」，
   使第一次超时顺带毁掉后续每一次重试。

---

## 2. 复现步骤

### 2.1 纯代码复现（推荐，离线、无 GUI、12 秒内出结果）

不需要启动 Electron、不需要联网、不需要任何配置：

```bat
cd /d M:\takoAI\Ecliptrix
python docs/diagnoses/agent-browser-open-upstream-timeout/repro.py
```

脚本做三件事，全部从源码读数（不手抄常量）：

| 段 | 证明什么 | 期望输出（本次实跑） |
|---|---|---|
| 1 | 错误码的 `failure_class` / `sticky` 决定能否重试 | `upstream_timeout 504 transient True`、`browser_action_blocked 403 policy True` |
| 2 | 那个码最终被渲染成哪句中文 | `upstream_timeout → 「搜索服务响应超时，请稍后重试」`、`blocked_repeat → 「网站或网络策略拒绝了本次请求。」` |
| 3 | 超时预算算术 | `isolated 44s vs 预算 20s，缺口 24s`；`workspace 42.12s vs 预算 20s，缺口 22.12s` |

若脚本三段全 PASS，则「两条报错文案 + 必然超时」两件事都已在纯代码层面成立，
不必依赖任何一次真实运行。

### 2.2 端到端复现（复现用户看到的那两个按钮）

1. 打开桌面端，进入编辑器，YOLO 模式（或未授予 Agent 使用浏览器的授权——两者都会走
   同一条 20 s 预算的路径，见 §3.1）。
2. 发一句会触发浏览器的需求，例如：`抓取今日 AI 热点原始报道，标注来源与抓取时间`。
3. 观察 Agent 活动轨：
   - 首次「打开浏览器」约 20 s 后失败，卡片文案 = **搜索服务响应超时，请稍后重试**；
   - 对同一 URL 再开一次（模型通常会重试），**立即**（毫秒级，无 20 s 等待）失败，
     卡片文案 = **网站或网络策略拒绝了本次请求。**
4. 判据：若第 2 次失败几乎没有耗时，即可确认命中的是客户端去重记忆，而非又一次超时。

### 2.3 定位到单函数的最小验证（可选）

在 `backend-services/basic-service/` 下直接给 `dispatch._bounded` 与
`BrowserService.open` 各打一条耗时日志，即可看到外层先于内层抛 `TimeoutError`：

```bat
cd /d M:\takoAI\Ecliptrix\backend-services\basic-service
python -c "import asyncio,time;from app.services.browser_workspace.dispatch import ISOLATED_TIMEOUT_S;print('isolated budget',ISOLATED_TIMEOUT_S)"
```

---

## 3. 根因分析

两处缺陷叠加，缺一不可：**P0 预算错配**（制造失败）与 **P1 错误记忆 + 文案映射错位**
（放大失败并谎报原因）。

### 3.1 P0：内层最坏耗时是外层预算的 2 倍，超时必然发生

#### 工作台（workspace）路径

后端给一条 `open` 命令的预算是 20 s：

```python
# backend-services/basic-service/app/services/browser_workspace/service.py:21
ACTION_TIMEOUT_S = 20
# :110-116  open 走 _run_command(..., timeout_s=ACTION_TIMEOUT_S)
# :83      driver.command(..., timeout_s + 5)  → controlClient 侧 25 s
```

主进程侧同一个 20 s 变成了硬中断：

```js
// desktop/main/browserWorkspace/controlServer.js:109-110
const limit = Math.min(MAX_COMMAND_TIMEOUT_MS, Math.max(1000, Number(body.timeout_ms) || 30_000))
const timer = setTimeout(() => controller.abort(Object.assign(new Error('timeout'), { code: 'upstream_timeout' })), limit)
```

而后端 `driver.py:75-84` 发送的 `timeout_ms` 正是 `timeout_s * 1000 = 20000`。所以
**20 s 一到，主进程主动 abort，错误码直接就是 `upstream_timeout`**（`controlServer.js:36`
把 `cdp_timeout` 也别名成同一个码）。

这条命令内部要顺序做完四件事，每一件都有自己的上限：

```js
// desktop/main/browserWorkspace/actions.js:242-268  open()
await tabs.whenSettled(tab, NAV_WAIT_MS)   // NAV_WAIT_MS = 20_000   (:14)
await settle(tab, { url: '' }, signal)      // 120ms + whenSettled(8000) + waitDomQuiet(6000)  (:88-107)
return takeSnapshot(tab, ctx.cmd.args)      // SNAPSHOT_TIMEOUT_MS = 8000  (:13)
```

最坏 20 + 14.12 + 8 = **42.12 s**，对着 20 s 的预算。注意 `settle()` 内部又调了一次
`whenSettled(tab, 8000)`（`actions.js:92`），即等待导航的预算被算了两遍——这是预算表
本身没有单一来源的直接后果。

#### 隔离沙盒（isolated）路径

用户日志是 YOLO 模式；`dispatch.pick_mode` 在「YOLO 且未获授权」时把 open 路由到沙盒
（`dispatch.py:84-86`）。沙盒这一层更糟：

```python
# app/services/browser_workspace/dispatch.py:33、48-54
ISOLATED_TIMEOUT_S = 20   # 注释写的是「沙盒卡死仍应 20 s 报错」
async def _bounded(call):
    async with asyncio.timeout(ISOLATED_TIMEOUT_S): ...   # 20 s
```

而它包住的 `BrowserService.open` 内部四段独立预算之和是 44 s：

| 阶段 | 位置 | 上限 |
|---|---|---|
| `connect_over_cdp` 握手（首次还要先拉起 playwright node 驱动） | `browser_service.py:96-97` | 10 s |
| 宿主 `/sessions` 建窗 | `browser_service.py:154` | 6 s |
| `_attach_page` 轮询新 page | `browser_service.py:27`、`165-175` | 10 s |
| `page.goto(..., domcontentloaded)` | `browser_service.py:362` | 18 s |
| **合计** | | **44 s** |

更糟的是这条路上还有**第三个**同值上限——评审复核修正，原文只数了两个（见 §7.2）：

| 层 | 位置 | 上限 |
|---|---|---|
| `dispatch._bounded` | `dispatch.py:48-54` | 20 s |
| `open()` 自身 | `browser_service.py:357` `asyncio.timeout(20)` | 20 s |
| `_operation()` 默认 | `browser_service.py:234` `timeout=20`；`:359` 调用时**未传**，故继承 20 | 20 s |

三层互不知情：外层先到，于是报错点飘在 `dispatch`，而真正卡住的是 playwright 冷启动 +
CDP 握手，堆栈与日志都不指向病根。**这个数字必须是三个**：只放宽 `ISOLATED_TIMEOUT_S`
（或只改 `:357`）时，`_operation` 的 20 s 仍会先掐断并报同一个码，方案 A 会「改了但没修好」。

沙盒路径还有两个只在第一次 open 出现的额外开销，进一步保证 20 s 不够：

- `safe_http_client.py:375-376`：`respect_robots and policy.document` 时主文档要先取
  `robots.txt`（`config/web-research-config.yaml:6` 默认 `respect_robots: true`），多一次 RTT；
- `browser_service.py:93-95` 的注释自己承认：连接握手时宿主多一个 page target 就会超时，
  说明握手本就脆弱，10 s 不是宽裕值。

**结论（P0）**：20 s 不是「预算」，是「碰巧够」的乐观值。任何冷启动、慢站、要等多跳
robots 的站点都会踩线，而踩线的表现是一个语义错误的码。

### 3.2 P1-a：`upstream_timeout` 被当成永久失败记住，一次超时毁掉全部重试

`upstream_timeout` 在后端是 `transient`（可重试）：

```python
# app/models/web_research_models.py:110-121  FAILURE_CLASS["transient"]
"upstream_timeout" in transient；且 :147-156 NON_STICKY_CODES 不含它 → sticky = True
```

`sticky=True` 的语义是「同一调用永久拒绝」，但后端只在
`configuration`/`policy` 且 sticky 时才写 `run.blocked`（`run_registry.py:144-146`），
所以**后端这次没有封禁**。封禁是前端做的，而且做错了：

```ts
// src/lib/video-editing-agent/tools/webToolAdapter.ts:81-85
export function shouldRememberFailure(error: unknown): boolean {
  const details = errorDetailsOf(error);
  if (details.sticky === false) return false;      // 只有显式 sticky:false 才豁免
  return details.failure_class !== 'configuration'; // transient 被一并记住
}
```

`error_details` 里从来没有 `sticky:false`（因为后端 `sticky=True`），所以 `transient`
的超时被写进 `blockedCalls`：

```ts
// webToolAdapter.ts:124-129  记忆
if (blocked.size < MAX_BLOCKED_CALLS) blocked.add(key);   // key = JSON.stringify([path, body])
// webToolAdapter.ts:190-192  命中即毫秒级短路
if (blockedCalls.get(context)?.has(key)) return toolResult({ success: false,
  error_code: 'blocked_repeat', failureClass: 'policy',
  error_details: { failure_class: 'policy', retryable: false } });
```

这就是用户看到的第 3 条报错，也是它「瞬间返回、没有 20 s 等待」的原因。而且这是一条
**自证循环**：超时→记住→重试被拒→看起来更像「站点封禁」→模型彻底放弃浏览器。

`sticky=True` 与 `failure_class=transient` 本身是自相矛盾的组合：`sticky` 表示不可重试，
`transient` 表示应当重试。`webToolAdapter` 选择相信前者，于是把后者作废。

### 3.3 P1-b：两个码都没有自己的文案，各自落到一个语义错位的邻居上

```ts
// src/lib/webResearchStatus.ts:13-35  CODES
upstream_timeout: 'searchTimeout',        // ← 搜索域文案，浏览器复用它
// blocked_repeat 根本不在表里
```

未命中时按 `failure_class` 回退：

```ts
// webResearchStatus.ts:94-101
const fallback: Record<string, CopyKey> = { configuration:'configuration', policy:'blocked', ... }
```

于是：

| 码 | 命中路径 | 文案键 | 界面中文 | 问题 |
|---|---|---|---|---|
| `upstream_timeout` | `CODES` 精确命中 | `searchTimeout` | 搜索服务响应超时，请稍后重试 | `src/lib/i18n.ts:9635`；整句在讲「搜索服务」，浏览器超时复用它 = 误导 |
| `blocked_repeat` | 未登记 → `policy` 回退 | `blocked` | 网站或网络策略拒绝了本次请求。 | `src/lib/i18n.ts:9713`；把「重复调用保护」说成「站点拒绝」，指向完全错误的对象 |

`blocked` 这句话本身是给出口策略拒绝（`url_forbidden`、`sensitive_site_blocked` 等）用的，
它的主语是「网站」，而 `blocked_repeat` 的主语是「我们自己的去重逻辑」。逐码登记表本来
就是为了防这种漂移而存在的（`web_research_models.py:6-8` 的注释即此意），前端这张表漏了。

### 3.4 为什么「换站点重试」也不行

`pick_mode` 在 `browser_unavailable` / `workspace_unavailable` 时会回落沙盒
（`dispatch.py:74-79`），而每次回落的沙盒 open 又吃同一份 20 s。三个站点 = 三次
20 s + 三次记忆，正好对上日志里的「4 次失败」（第 4 次是 `blocked_repeat`）。所以失败
次数随站点数线性增长，看起来像「所有站点都不可达」，实际是同一个预算被重复消耗。

---

## 4. 影响面

| 维度 | 受影响的点 | 严重度 |
|---|---|---|
| 功能 | 所有 `browser_open`（workspace 与 isolated 两条路），即「Agent 能上网看实时内容」这条能力本身 | P0 |
| 功能 | `browser_act` 共用 `ACTION_TIMEOUT_S = 20`（`service.py:21,223`），点击/填表在慢站上同样踩线 | P1 |
| 语义 | 一次 `transient` 超时导致本回合该 URL 的**所有**后续调用被永久拒绝（`blockedCalls` 生命周期 = 整个 `ToolContext`） | P0 |
| 用户认知 | 文案把「本地预算不足」报成「搜索服务超时」和「网站拒绝」，用户会去查搜索密钥、换代理、怀疑网络，全部无效 | P1 |
| Agent 行为 | 误报触发 YOLO 自行降级为 `bash`+`curl`/RSS，并在最终报告里向用户声明「浏览器不可用」——把一次超时固化成一个错误的产品结论 | P0 |
| 观测 | `dispatch._bounded` 与 `browser_service.open` 是两处同值预算，报错点与病根分离，日志无法指向 playwright 冷启动 | P2 |
| 设置面板 | 用户被引导去「设置 › 网络与研究」查搜索配置（`research_run_router.py:21-34` 的 `SETTINGS_HINTS`），而 `upstream_timeout` 无提示项，等于无处可查 | P2 |

不受影响：`egress_tools`（`http_request`/`download_url`）同一轮实测 200，与本案无关；
YOLO 的授权模型本身没问题（未授权回落沙盒是设计如此，见 `CLAUDE.md` 不变量 1）——
问题只在回落之后的预算。

---

## 5. 候选修复方案

三案都只诊断不建议立即动手；以下为对比。行数取值：`dispatch.py` 现 200 行（预算 200，
`test_line_budgets_bw.py:19` 钉死，**净增 0 行**才合规）、`service.py` 现 347 行（预算 350）、
`browser_service.py` 491 行（`GROWTH_LIMITS` 要求净增 ≤ 0）。

### 方案 A：预算对齐——让外层 ≥ 内层最坏之和（修 P0）

| 项 | 内容 |
|---|---|
| 做法 | ① `ISOLATED_TIMEOUT_S` 20 → 60（路由层已有 135 s，`research_browser_router.py:81`，空间足够）；② `browser_service.open` 内层 `asyncio.timeout(20)` 与 `goto` 18 s 降为「阶段预算」并各自留余量；③ 工作台 `open` 用独立常量（如 `OPEN_TIMEOUT_S = 50`）而不是复用 `ACTION_TIMEOUT_S = 20`；④ `actions.js` 把 `NAV_WAIT_MS`、`settle()` 内层 8000/6000 收紧到 `剩余预算` 上，避免重复等待 |
| 侵入面 | `dispatch.py`（净增 0 行的等价替换）、`service.py`（+2 内有解）、`browser_service.py`（须净增 0）、`actions.js`、`driver.py` |
| 风险 | 中。放宽超时会让「真卡死」多等 40 s；但外层 135 s 与前端 140 s 已按「可能等人」设计，仍在同一量级 |
| 工作量 | 0.5–1 天（含预算棘轮测试同步） |
| 收益 | 直接消灭「必然超时」；冷启动、robots 多一跳、慢站都不再踩线 |

### 方案 B：错误语义修正——transient 不记忆 + 两个码独立文案（修 P1）

| 项 | 内容 |
|---|---|
| 做法 | ① `shouldRememberFailure` 增加「`failure_class === 'transient'` 不记忆」（超时/断连本就该让模型重试）；② 后端把 `upstream_timeout` 加入 `NON_STICKY_CODES`，让两端语义一致；③ `webResearchStatus.CODES` 补 `blocked_repeat`、并给浏览器域新增独立键（如 `browserTimeout` / `browserRepeat`），`i18n.ts` 中英各加两句 |
| 侵入面 | `webToolAdapter.ts`（3–5 行）、`web_research_models.py`（1 行）、`webResearchStatus.ts`（2–3 行）、`i18n.ts`（中英各 2 键）、`webResearchStatus.test.ts` 同步 |
| 风险 | 低。只改分类表与文案，不动链路；但**必须补先红后绿的回归**，因为现有 `webResearchStatus.test.ts:12` 正把 `upstream_timeout → searchTimeout` 当契约断言，改文案会正面冲突（与黑板 F-3 同类陷阱） |
| 工作量 | 0.5 天 |
| 收益 | 报错不再谎报；即便超时真的偶发，模型也能重试成功而不是把能力判死 |

### 方案 C：阶段化超时与可观测（修 P2，A 的延伸）

| 项 | 内容 |
|---|---|
| 做法 | 把 `open` 拆成 connect / attach / navigate / snapshot 四个阶段，每阶段独立预算与专属错误码（`browser_host_unready`、`page_attach_timeout`、`navigation_timeout`），阶段名写进 `error_details.phase`；`SETTINGS_HINTS` 补对应提示 |
| 侵入面 | `browser_service.py`（受净增 0 行约束，须把逻辑搬进新模块）、`controlServer.js`、`webResearchStatus.ts`、`i18n.ts`、`research_run_router.py` |
| 风险 | 中高。涉及新错误码 → 必须同时登记 `STATUS` / `FAILURE_CLASS` / `NON_STICKY_CODES`（`web_research_models.py` 顶部注释明确要求逐码登记），漏一处就会 422 漂移 |
| 工作量 | 1.5–2 天 |
| 收益 | 下次同类问题一条日志即可定位到阶段，不必再读 6 个文件做算术 |

### 对比

| 判据 | A 预算对齐 | B 语义修正 | C 阶段化 |
|---|---|---|---|
| 是否消除本次故障 | **是（根治）** | 否（只让重试可用） | 是（且更精确） |
| 是否消除误报文案 | 部分（超时变少但仍谎报） | **是** | 是 |
| 侵入面 | 中（5 文件） | **小（5 文件、多为表项）** | 大（6 文件 + 新码登记） |
| 与既有棘轮冲突 | 需同步 `test_line_budgets_bw.py` 预算 | 需同步 `webResearchStatus.test.ts` 断言 | 同左 + 三张登记表 |
| 工作量 | 0.5–1 天 | 0.5 天 | 1.5–2 天 |
| 可否独立上线 | 可 | 可 | 依赖 A |

---

## 6. 推荐修复

**A + B 同批实施**，C 留作后续。理由：

1. **只做 B 不够**：文案改对之后，用户仍会在 20 s 处看到一次「浏览器超时」，只是不再
   被误导成搜索问题。真正的病根（44 s / 42 s vs 20 s）没动，Agent 依旧会自行降级。
2. **只做 A 不够**：把预算放宽到 60 s 后，偶发的真超时仍会被记成 `blocked_repeat`，
   一次抖动就会毁掉整轮的所有重试；而且文案还在说「搜索服务」。语义与预算是两个独立
   缺陷，必须一起修。
3. **代价最小、可验证**：A 改 5 个文件且大多是把常量换成「剩余预算」的表达式；B 改的
   基本是表项和一句判定。两者都不动数据模型、不加数据库字段、不加 API 路由。
4. **能立刻回归**：本目录的 `repro.py` 已经用纯代码把三段事实钉住，A、B 落地后它应当
   分别翻转为：`isolated_worst <= isolated`、`blocked_repeat 不再出现在 CODES 之外`、
   `upstream_timeout` 映射到浏览器域文案。**用它做先红后绿**，比再加一份手工走查便宜。

### 落地顺序（给实施节点）

1. 先把 `repro.py` 的第 3 段改成断言「内层最坏 ≤ 外层预算」，让它变红；
2. 改预算（A）→ 第 3 段转绿；
3. 再把第 2 段改成断言 `upstream_timeout → browserTimeout`、`blocked_repeat → browserRepeat`，变红；
4. 改 `webResearchStatus.ts` / `i18n.ts` / `webToolAdapter.ts` / `NON_STICKY_CODES`（B）→ 转绿；
5. 同步两处既有断言：`src/lib/__tests__/webResearchStatus.test.ts:12` 与
   `tests/test_line_budgets_bw.py` 的预算表（后者净增必须为 0，否则先改预算再改代码就会被
   自己的棘轮拦住——黑板 F-3 记录过同类正面冲突）；
6. 端到端确认：YOLO 未授权下一次 `browser_open` 应在 60 s 预算内成功落到沙盒快照，
   或明确报 `consent_required`；同一 URL 连开 3 次不再出现 `blocked_repeat`。

### 一句话结论

`upstream_timeout` 不是超时，是**预算表算错了**；`blocked_repeat` 不是站点封禁，是**我们
把一次可重试的抖动记成了永久失败**。两句中文之所以离谱，是因为前端把浏览器域的两个码
交给了搜索域和出口策略域的文案去渲染。修预算、修分类、各给一句真话，三者缺一不可。

---

## 7. 评审记录（Subtask #1 · 2026-11-27 · 基线 `42ef1839`）

评审方式：不采信本文自述，逐条回源码复核；`repro.py` 已实跑（三段全 PASS，输出与 §2.1
表格逐字一致）。以下按「原文结论 → 复核结论」排列。**P0 = 原文错误且会导致修复落空，
必须改；P1 = 原文遗漏但影响结论；P2 = 表述/可维护性问题。**

### 7.1 已复核成立的事实（原文无需改动）

| # | 原文论断 | 复核证据 |
|---|---|---|
| E1 | 沙盒路径 `open` 被 `_bounded` 的 20 s 掐断 | `dispatch.py:33` `ISOLATED_TIMEOUT_S = 20`；`:48-54` `asyncio.timeout(ISOLATED_TIMEOUT_S)`；`:112` 正是 `await _bounded(_isolated().open(run, url))` —— **该行确实在失败路径上执行** |
| E2 | 沙盒内层四段之和 44 s | `connect_over_cdp(..., timeout=10000)` `browser_service.py:96-97`；`_open_host_window` `asyncio.timeout(6)` `:154`；`PAGE_ATTACH_TIMEOUT = 10` `:27`（`:169` 用）；`goto(..., timeout=18000)` `:361-362` |
| E3 | 工作台路径 20 s 由后端 `timeout_ms` 决定 | `service.py:21` `ACTION_TIMEOUT_S = 20`；`:164-166` `open` 调 `_run_command` **未传** `timeout_s` → 默认 20；`driver.py:75-84` 组 `"timeout_ms": int(timeout_s*1000)`；`controlServer.js:109-110` `Math.min(MAX_COMMAND_TIMEOUT_MS, ...)` + `setTimeout(..., code:'upstream_timeout')` |
| E4 | 工作台内层之和 42.12 s | `actions.js:14` `NAV_WAIT_MS = 20_000`（`:264` 用）；`settle()` = `:89` sleep 120ms + `:92` `whenSettled(tab, 8000)` + `:93` `evalPage(..., 6000)` = 14.12；`:266` `takeSnapshot` → `:78` `SNAPSHOT_TIMEOUT_MS = 8000`（`:13`） |
| E5 | `upstream_timeout` 是 `transient` 且 `sticky=True` | `web_research_models.py:110-121` `transient` 集合含 `"upstream_timeout"`（`:113`）；`:147-159` `NON_STICKY_CODES` **不含**它；`:172-173` `self.sticky = (error_code not in NON_STICKY_CODES ...)` → True |
| E6 | 后端这次没有封禁，封禁来自前端 | `run_registry.py:144-146` 仅 `failure_class in {"configuration","policy"}` 且 `sticky_failure()` 才 `run.blocked.add(signature)` → transparent 不写；`webToolAdapter.ts:81-85` `shouldRememberFailure` 只豁免 `sticky===false`（永假）与 `configuration`；`:124-129` 写入；`:190-192` 毫秒级短路成 `blocked_repeat` |
| E7 | 两个码各自落到错位文案 | `webResearchStatus.ts:23` `upstream_timeout: 'searchTimeout'`；CODES（`:13-35`）无 `blocked_repeat`；`:94-101` fallback `policy: 'blocked'`；`i18n.ts:9635`／`:9713` 中文逐字命中，英文 `:4932`／`:5010` |
| E8 | 既有断言会正面冲突 | `src/lib/__tests__/webResearchStatus.test.ts:12` `['upstream_timeout', 'searchTimeout']`；`tests/test_line_budgets_bw.py:19` `dispatch.py: 200`，实测 200 行 |
| E9 | 135 s 外层不是瓶颈 | `research_browser_router.py:81` `HUMAN_WAIT_TIMEOUT_S = 135`；前端 `browserTools.ts` `BROWSER_HUMAN_WAIT_TIMEOUT_MS = 140_000` |

### 7.2 P0-1：预算不是「两处」，是**三处**——只改两处会导致「改了但没修好」

原文 §3.1 说「`dispatch._bounded` 与 `browser_service.open` 是两处同值预算」。复核发现
`open()` 体内还套了**第三层**，且它在语法上比 `:357` 更靠近 `goto`：

```python
# browser_service.py:356-364
try:
    async with asyncio.timeout(20):                      # 第二层 :357
        session = await self._create(run)
        async with self._operation(session, network=True):   # 第三层 :359 —— 未传 timeout
            await session.snapshot.invalidate()
            await session.page.goto(url, wait_until='domcontentloaded', timeout=18000)
```

`_operation` 的签名是 `async def _operation(self, session, network=False, timeout=20)`
（`:234`）。`:359` 调用**没有传 `timeout`**，因此继承默认 **20 s**，并且它内部的
`asyncio.timeout(timeout)`（`:236`）与 `session.network.begin(min(run.deadline, now+timeout))`
（`:242-243`）都用这个 20 s。

后果：按原文方案 A 只改 `dispatch.py:33`（或只改 `:357`），**第三层仍在 20 s 先到**，
抛的还是 `upstream_timeout`，症状原样复现，而修复者会以为已修好。这是本轮最严重的一处
遗漏，也是「最小改动」必须同时覆盖的最小集合：`dispatch.py:33`、`browser_service.py:357`、
`browser_service.py:359`（或 `:234` 默认值）三者缺一不可。

### 7.3 P0-2：原文方案 A 的「① ISOLATED_TIMEOUT_S 20 → 60」会引入新回归

`_bounded` 不是 `open` 专用，它同时包着另外三条命令：

```python
dispatch.py:124  result = await _bounded(_isolated().read(...))
dispatch.py:142  return await _bounded(_isolated().act(run, request))
dispatch.py:148  return await _bounded(_isolated().close(run, session_id))
```

把共享常量整体抬到 60 s，等于让**真卡死的 read/act/close 也各多等 40 s**。用户日志里
`read` 是高频调用，这不是理论风险。原文 §5 风险栏只写了「放宽超时会让真卡死多等 40 s」，
没有指出受害的是**三条与 `open` 无关的命令**——按「最小改动」标准，正确做法是**给 `open`
一条独立预算、其余三条保持 20 s**，而不是抬共享常量。

同理 `service.py:21` 的 `ACTION_TIMEOUT_S` 被 `act` 复用（`:223`），工作台侧也应只给
`open`（`:164`）单独取一个大值。

### 7.4 P0-3：净增 0 行的棘轮会拦住「加一个新常量」这种最自然的写法

`tests/test_line_budgets_bw.py:30-33` 规定
`GROWTH_LIMITS = {"services/web_research/browser_service.py": 0, ...}`。而原文的落地建议
（§5 方案 A「用独立常量（如 `OPEN_TIMEOUT_S = 50`）」）一旦照做，`browser_service.py`
**净增 1 行即失败**。原文只说「须净增 0」，没点出「新增命名常量」这个具体陷阱，实施节点
极可能在这里被自己的棘轮拦一次（黑板 F-3 记录过同类正面冲突）。

出路只有两条，且必须写进方案：
1. 复用既有常量（`PAGE_ATTACH_TIMEOUT` 之类）不新增名字；或
2. 直接复用 `ISOLATED_TIMEOUT_S`（`dispatch.py` 已 import 得通）——即在 `:357`
   与 `:359` 传同一个放宽后的值，而不是另立变量。

`dispatch.py` 现 200/200，改 `ISOLATED_TIMEOUT_S = 20` 的**字面值**是零净增，安全。

### 7.5 P1-1：`blocked_repeat` 的文案**已经存在**，不需要新造两句

原文方案 B「`i18n.ts` 中英各加两句」重复劳动。复核发现该码在 `agentAcquire` 命名空间下
已有中英文（`i18n.ts:4500` `blocked_repeat: 'Same request already failed'`、
`:9204` `blocked_repeat: '同一请求已失败过'`），且已被 `AcquireProgress.test.tsx:67`
使用。真正缺的只有 `upstream_timeout` 的浏览器域一句。

注意 `CopyKey` 被类型约束为 `keyof Translations['webResearch']`（`webResearchStatus.ts:5`），
跨命名空间复用需把键搬到 `webResearch` 下或放宽 `CopyKey`——这比「各加两句」更小，
但**必须先决定搬还是放宽**，否则 B 改不动。

### 7.6 P1-2：`upstream_timeout` 有**四条**独立产生点，注册式修复必须一起考虑

复核全仓库，同一个码至少从四处发出：

| 位置 | 触发 |
|---|---|
| `dispatch.py:54` | `_bounded` 的 20 s |
| `browser_service.py:255` | `_operation` 内 `TimeoutError` |
| `browser_service.py:368` | `open()` 自身 20 s |
| `control_client.py:69-70` | aiohttp 总超时（`timeout_s + 5 = 25 s`）——**与上面三个不是同一个计时器** |
| `safe_http_client.py:367,389` | 研究域 HTTP 抓取 |

最后一条说明 `upstream_timeout` **同时被搜索/抓取域使用**：把它整体改渲染成「浏览器超时」
会**反向污染**搜索域。这是原文方案 B「give the browser domain its own key」必须打折扣的地方：
不能按**错误码**分域，只能按**调用来源**分域（`browser_*` 工具 vs `web_search` 工具），
而 `resolveResearchStatus` 当前入参只有 `error_code/failure_class/status/success`
（`webResearchStatus.ts:6-11`）——**没有来源字段**。要在不改协议的前提下做到，只能由
调用点（`WebResearchToolCard.tsx:168` `researchStatus()`）按 `toolCall.name` 前缀
`browser` 与否传一个新增可选参数。这一步原文没有识别，属于方案 B 的隐藏工作量。

### 7.7 P1-3：`repro.py` 的「先红后绿」断言写法会锁死修复

`repro.py:147-152` 三条断言把 `isolated == 20 and action_s == 20` 写成了**正向期望**，
即当前「坏状态」被当作 PASS 条件。§6 落地顺序第 1 步说「把它改成断言内层最坏 ≤ 外层预算」，
方向正确，但需注意：改完之后该脚本不再验证「文案错位」的历史事实，作为回归资产它会丢掉
本次诊断的可追溯性。建议**保留原三段为「历史快照」并另加第四段**断言修复后关系，而不是
就地翻转——否则下次同类问题再无人能从脚本读出「20 s 曾经不够」。

### 7.8 P2-1：`§4 影响面` 低估了 `read` 的暴露

`read` 在沙盒路径同样过 `_bounded`（`dispatch.py:124`）；工作台路径 `article_read` 走
`article.py:52,66` 的 `_run_command(..., 10)`，`images` 走 `images.py:59` 的 10 s，
而 `router:96,107` 给 `images||article` 放宽到 25 s。也就是说「20 s 不够」在
`act`（原文已列）之外，还包括 `read` 加 `article`／`images` 的组合——那一路的内层是
`10 s` 单次但串行两次，原文 §4 只写了 `act`。

### 7.9 P2-2：`sticky=True` 与 `transient` 的自相矛盾，原文定性正确但改法要挑对一端

原文 §3.2 说这个组合自相矛盾，成立。但方案 B 提出「后端把 `upstream_timeout` 加入
`NON_STICKY_CODES`」——需注意 `NON_STICKY_CODES` 的语义是「改完设置同一调用可以重试」
（`web_research_models.py:21` 注释），把一个**纯瞬时抖动**塞进去会稀释这张表的原意：
它本来是「可修复的配置/策略拒绝」的名单。更干净的改法是承认 `sticky` 只对
`configuration|policy` 有意义（`run_registry.py:144` 已经这么判断了），让
`shouldRememberFailure` 显式对齐同一条件：

```ts
if (details.failure_class === 'transient') return false;   // 与 run_registry.py:144 同义
```

单改前端一行即可达成，不必动后端名单。原文把它列为「①+②」两步，②是可省的。

### 7.10 未发现反证：失败链路之外的因素均已被排除

- 网络/代理/DNS：同轮 `egress_tools.http_request` 对同批站点 200（原文 §1 已排除，复核一致）。
- `run.deadline` 早于超时：`run_registry.py:51,60` `deadline = now + min(remaining_ms, 7200000)/1000`，
  前端 `researchRunClient.ts:31` 传 `min(remainingMs ?? 7200000, 7200000)` → 2 h，与 20 s 无关。
- 租约过期：`run_registry.py:87` `lease_expiry = now + 45`，`researchRunClient.ts:63-67` 每 15 s 续约。
- `MAX_COMMAND_TIMEOUT_MS` 天花板：`controlServer.js:18` `140_000`，放宽到 50–60 s 不受阻。
- 授权模型：YOLO 未授权回落沙盒是 `CLAUDE.md` 不变量 1 的设计，不是缺陷。

---

## 评审结论

**唯一推荐修复：按命令分级预算（修正后的 A′）+ 前端 transient 免记忆与两码文案对齐（B 的最小集），同批实施。C 不做。**

### A′：只放宽 `open`，不动 `read/act/close`（替换原文方案 A）

与原文 A 的三处差别，全部由上述复核得出：

1. **必须同时改三层 20 s**（§7.2）：`dispatch.py:33`、`browser_service.py:357`、
   `browser_service.py:359`（把放宽后的值显式传给 `_operation`，覆盖 `:234` 的默认 20）。
   只改其中一两层 = 没修好。
2. **不抬共享常量，给 `open` 独立路径**（§7.3）。`_bounded` 仍服务 `read/act/close`
   （`dispatch.py:124,142,148`），保持 20 s；`open` 用 60 s。落地形式建议
   `_bounded(call, limit=ISOLATED_TIMEOUT_S)` 之类的**零净增**等价替换。
3. **不新增命名常量**（§7.4）：`browser_service.py` 的 `GROWTH_LIMITS` 是 0 行，
   复用 `ISOLATED_TIMEOUT_S` 或既有常量，而非新立 `OPEN_TIMEOUT_S`。

`goto` 的 18 s 与 `NAV_WAIT_MS` 的 20 s 保持不动——它们是**单阶段**上限，不是错误来源；
错误来源是外层总量小于各阶段之和。

### B（最小集）：两行判定 + 一句文案

- `webToolAdapter.ts:81-85`：增加 `if (details.failure_class === 'transient') return false;`
  （§7.9，与 `run_registry.py:144` 同义；**不必**动 `NON_STICKY_CODES`）。
- `upstream_timeout` 的浏览器域文案：**按调用来源分域，不按错误码分域**（§7.6）。
  给 `resolveResearchStatus` 增加一个可选来源参数，由 `WebResearchToolCard.tsx:168`
  按 `toolCall.name` 是否以 `browser` 开头传入；否则搜索域的「搜索服务超时」会被反噬。
- `blocked_repeat`：**复用已存在的 `agentAcquire.error.blocked_repeat`**（§7.5），
  只做命名空间搬迁/`CopyKey` 放宽，不新造措辞。

### 为什么是这个组合而不是别的

- **只做 A′**：修好预算后，偶发抖动仍会被记成 `blocked_repeat` 并毁掉整轮重试；文案仍指向
  「搜索服务」。语义缺陷独立于预算缺陷，必须一起修——这一点原文判断正确，予以保留。
- **只做 B**：44 s／42 s 对 20 s 的算术不变，`open` 依旧必然超时，只是报错变诚实。
- **C 不做**：阶段化错误码（`browser_host_unready` 等）会新增 3 个码，须同时登记
  `STATUS`／`FAILURE_CLASS`／`NON_STICKY_CODES` 三张表（`web_research_models.py` 顶部
  注释的硬要求），而 `browser_service.py` 净增 0 行意味着逻辑得整段搬到新模块。收益是
  可观测性，代价是本次最紧的两处棘轮同时受压。等 A′ 落地、症状消失后再做。

### 验收（先红后绿，按 §7.7 保留历史段）

1. 第四段断言：`isolated_worst <= open 预算`、`workspace_worst <= open 预算`，且
   `read/act/close` 的预算仍为 20（防 §7.3 回归）。
2. `shouldRememberFailure({error_details:{failure_class:'transient'}})` 为 `false`；
   且 `policy` 仍为 `true`（`webTools.test.ts:139-145` 的既有断言不得翻转）。
3. `resolveResearchStatus({error_code:'upstream_timeout', source:'browser'})` → 浏览器域键；
   同码 `source:'search'` → 仍为 `searchTimeout`（本条是 §7.6 的回归闸）。
4. 端到端：YOLO 未授权下一次 `browser_open` 在 60 s 内落到沙盒快照或明确 `consent_required`；
   同一 URL 连开 3 次不再出现 `blocked_repeat`。

### 一句话结论

原文的两个根因（预算错配、错误记忆）**成立且证据充分**；但它的修复方案在三个地方会落空：
预算要改的是**三层**不是两层、放宽只能给 `open` 不能给共享常量、`browser_service.py` 的
零净增棘轮禁止新增常量；而文案修复不能按错误码分域，因为 `upstream_timeout` 是搜索域
与浏览器域共用的码。按 A′+B（最小集）实施，其余结论照原文执行。

---

## 8. 实施过程发现的方案缺陷（Subtask #2 · 2026-11-27 · 基线 `42ef1839`）

按 A′ + B（最小集）落地时，发现评审结论里有 6 处会在实施节点踩空或写错。已按下列修正执行，
`repro.py` 第四段与前后端测试均为修正后的绿。

### 8.1 D-1（P0）：§7.7 的「历史段保留」不只是语义问题——脚本会直接崩

§7.7 说保留原三段即可保住可追溯性。实测不止于此：原文第 3 段用
`number(r"ACTION_TIMEOUT_S\s*=\s*(\d+)", service.py)` 读**工作区**，而 A′ 落地后该行变成
`ACTION_TIMEOUT_S, OPEN_TIMEOUT_S = 20, 60`，正则读不到 → `action_s = None` →
`repro.py:161` `TypeError: unsupported operand type(s) for *: 'NoneType' and 'int'`。
也就是说修复一旦落地，复现脚本自己先挂，历史证据归零。

**修正**：新增 `baseline_text(relative)`，第 2、3 段一律 `git show 42ef1839:<path>`；
只有新增的第 4 段读工作区。这样「当年 20 s 不够」「当年两句文案错位」与「现在已修好」
在同一份输出里同时成立，既是回归闸也是可追溯的快照。

### 8.2 D-2（P0）：三层同值 60 s 会让报错点飘回 `dispatch`，正是 §7.2 抱怨的症状

§7.2 要求 `dispatch.py` / `browser_service.open` / `_operation` 三层同时放宽，结论是
「三层同值」。但 `dispatch._bounded` 是 `open()` 的**外层**：三者同为 60 s 时外层先到期，
`_bounded` 的 `except TimeoutError` 抢在 `open()` 内层捕获之前抛 `upstream_timeout`，
症状（堆栈指向 dispatch、日志不指向 playwright）原样复现。

**修正**：外层 `OPEN_TIMEOUT_S = 65`，内层两处 60。仍零净增（行内替换），且第四节断言
`open 预算 ≥ 内层最坏` 时余量 21 s。

### 8.3 D-3（P1）：§7.5 的「搬命名空间或放宽 `CopyKey`」有第三条更省的路

§7.5 说跨命名空间复用 `agentAcquire.error.blocked_repeat` 必须先决定「搬」还是「放宽」。实际
两条都不必：在 `webResearch` 下新增 `blockedRepeat`，**措辞逐字复用**既有那句
（en `Same request already failed` / zh `同一请求已失败过`）。既满足 `CopyKey` 的
`keyof Translations['webResearch']` 约束，又守住「不新造措辞」，改动仅 3 行（类型接口 1 行 + 中英各 1 行）。

### 8.4 D-4（P1）：`blocked_repeat` 不是浏览器专属码，键名不能用 `browserRepeat`

§7.6 只讨论了 `upstream_timeout` 的多来源。`blocked_repeat` 同样多源：`webToolAdapter.ts:195`
是**通用 web 工具**的去重短路，`fetch_web_image` / `download_web_media` 也会命中它。
若按浏览器域命名（`browserRepeat`），图片下载的去重会被说成浏览器问题。

**修正**：键名取域中性 `blockedRepeat`；`source` 只用于 `upstream_timeout`/`timeout` 的分域，
不参与 `blocked_repeat` 的判定。

### 8.5（P1）原文预期会正面冲突的那条断言，实际不需要翻转

§5 方案 B 风险栏与 §6 落地顺序第 3、5 步都预期 `webResearchStatus.test.ts:12` 的
`['upstream_timeout', 'searchTimeout']` 会与修复正面冲突、必须改。按来源分域后并不冲突：
`source` 缺省时保持旧行为，该断言继续成立。它反而成了「搜索域不被反噬」的免费回归闸
（同码 `source:'search'` 仍 `searchTimeout`）。原文把这条列为「必须先改断言」的工作量，可去掉。

### 8.6（P2）`GROWTH_LIMITS=0` 的写法复核：行内替换实测净增 0

§7.4 判断正确且已照做：`:357` 的 `timeout(20)`→`timeout(60)`、`:359` 加 `timeout=60` 参数
都是行内替换，`browser_service.py` 491 → 491 行（`git show HEAD` 实测），未新增常量名。
`dispatch.py` 仍是 200/200，`service.py` 仍是 347/350。

### 验收实跑（本节点）

| 项 | 命令 | 结果 |
|---|---|---|
| 复现脚本 | `python docs/diagnoses/agent-browser-open-upstream-timeout/repro.py` | 四段全 PASS（`open=65s`，工作台 `open=60s`，read/act/close 仍 20 s） |
| 行数棘轮 | `pytest tests/test_line_budgets_bw.py -q` | 16 passed（`browser_service.py` 净增 0） |
| 浏览器全域 | `pytest tests -k "browser or workspace" --ignore=data -q` | 270 passed / 1 skipped |
| 前端回归 | `vitest run`（status / webTools / WebResearchToolCard） | 75 passed |
| 类型检查 | `tsc --noEmit` | 17 条错误，与改动前基线一致，零新增且不涉及改动文件 |
