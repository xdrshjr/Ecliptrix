# 左侧任务栏去横条 + 右侧 AI 助手双形态（AI 对话 / Agent 智能体）设计方案

版本：第 2 轮**评审版 v2**（文档状态 v4；评审对象 = 第 2 轮方案设计 v3；叠加于第 1 轮评审版 v2 与已提交实现 f2b8e46b 之上） · 节点：Subtask #1 方案评审与修复（第 2 轮）
语言：中文（与任务描述一致）
范围：`src/`（Next.js 前端，**含 `src/app/api/` 下的 Next.js API 路由**）+ 测试；不改 FastAPI 后端（`backend-services/`）、不新增数据库字段、不改 REST 契约。
第 2 轮设计见文末《第 2 轮方案修订（v3）· AI 对话面气泡视图与流式稳健性》——第 1 轮已实现并提交 f2b8e46b；该设计经本轮评审（见下方「第 2 轮评审记录（v3 → 评审版 v2）」）已把 2 个 P0 与 6 个 P1 直接修入正文，当前状态即第 2 轮评审版 v2。

---

## 评审记录（第 2 轮：v3 → 评审版 v2）

> 评审视角：Anthropic 工程评审。评审对象：第 2 轮方案设计《第 2 轮方案修订（v3）》。
> 核实方式：逐条对照源码并实跑测试——`src/app/api/video-editing-chat/route.ts`（`:127` / `:148` / `:152-186`）、`src/components/video/VideoEditingInterface.tsx`（`:2044-2164`）、`VideoChatWindow.tsx`（`:155-166` / `:264-265` / `:296-351` / `:409-442`）、`AgentComposer.tsx`、`timeline/utils.ts:181-216`、`timeline/TimelineChatPanel.tsx:168-212`、`conversationCompaction.ts:36-44`、`src/lib/__tests__/noDeadI18nKeys.test.ts` + `i18n-dead-baseline.json`、`VerticalTaskbar.a11y.test.ts:74`；实跑 `npx vitest run src/lib/__tests__/noDeadI18nKeys.test.ts`（默认超时与 `--testTimeout=30000` 各一次）与 `npx vitest run src/components/__tests__/VerticalTaskbar.a11y.test.ts`。
> 已核实成立（无需改）：D-R2-01/02/03/04/06 的「现状」证据与源码一致（`new TextDecoder().decode(value)` 在 `VideoEditingInterface.tsx:2110`、`chunk.split('\n')` 在 `:2111`、`activeConversation.messages.concat(` 在 `:2146`、硬编码 ``showError(`聊天失败: …`)`` 在 `:2143`、`if (sessions.isScopeValid(scope)) setIsChatLoading(false)` 在 `:2157`、`documentsEnabled` 在 `VideoChatWindow.tsx:264`）；`noDeadI18nKeys` 实测 113 死键 vs 台账 124、11 条 stale 键名与 v3 所列逐字一致；`VerticalTaskbar.a11y.test.ts:74` 正则确因 `className="tab-close inline-flex …"` 匹配为 null（12 passed / 1 failed）。

| 编号 | 级别 | 维度 | 位置 | 问题（附证据） | 处理 |
|---|---|---|---|---|---|
| RV3-01 | **P0** | 可行性/完整性 | §2.2、§2.3、§3、§6 | **v3 只修了客户端解码，服务端转发同款缺陷原样留着**：`src/app/api/video-editing-chat/route.ts:148` 是 `buffer += new TextDecoder().decode(value);` —— 每块新建 decoder、无 `{ stream: true }`，上游 SSE 的 UTF-8 字节一旦跨块截断 3 字节汉字，就在**服务端**解成 U+FFFD 再经 `JSON.stringify({ content })` 送给前端；v3 且明确写「不改 `/api/video-editing-chat` route」（§2.3 末句）。照做后客户端解析再完美，用户看到的仍是乱码，AC-R2-12 走查必失败。route 位于 `src/` 内，不属于「不改 FastAPI 后端」的范围。 | 已修：新增 §2.6「服务端 SSE 转发解码修复（D-R2-07）」——route 改单 `TextDecoder` + `{ stream: true }`、流末 `decoder.decode()` 冲刷、`data:` 前缀宽松匹配；§3 表新增 `route.ts` 与 `route.sse.test.ts` 两行；新增 AC-R2-13；删掉 §2.3 的「不改 route」。 |
| RV3-02 | **P0** | 一致性/正确性 | §2.2、§6 AC-R2-04 | `flush()` 伪码写「`buffer += decoder.decode()`；若 `buffer` 非空则切一次（**同样 `pop` 后处理**）」——`split('\n')` 后 `pop()` 会把最后一段（无换行结尾）放回 `buffer` 而不处理，等于**丢弃最后一行**，与 AC-R2-04「`flush()` 吐出无换行的最后一行」直接矛盾；上游最后一条 `data: {...}` 若不带 `\n` 会静默丢内容。 | 已修：§2.2 第 4 步明确 `const lines = buffer.split('\n'); buffer = '';` 逐行 `parseLine`（含未终止末行），**不 pop**；并补「`done` 置位后立即停止处理同块后续行」（RV3-09）。 |
| RV3-03 | **P1** | 可行性 | §2.2、§6 AC-R2-07 | AC-R2-07 要求「行为，若可挂载则用 mock reader」挂载 `VideoEditingInterface`（2546 行、依赖整棵编辑器树）验证双块 reader；本仓库对该文件的**全部**既有测试都是源码级或只挂 `useVideoChatSessions` / `VideoChatWindow`（`VideoEditingInterface.surface.test.ts`、`clipCut.test.ts`、`chatSessions.test.tsx`、`initialization.test.tsx`），挂载不可行；另「**peek 失败后** `chatBusyRef` 归零」的 `peek` 在 v3 全文不存在（`http.stream` 无该概念）。 | 已修：把读取循环抽成 `sseTextStream.ts` 导出的纯异步 `pumpSseText(reader, onPieces)`（无 React）；AC-R2-07 改为对它的假 `ReadableStream` 单测；删掉 `peek` 字样，改为「`onPieces` 返回 `false`（scope 失效）后 `pumpSseText` 立即停止并 cancel reader」。 |
| RV3-04 | **P1** | 可行性 | §6 AC-R2-01 | AC-R2-01 要求断言「`data-message-role="user"` 行 `justify-content:flex-end`」。`ChatBubbleList.module.css` 是 CSS Modules，本仓 `vitest.config.ts` 未开 CSS 处理，jsdom 里 `getComputedStyle` 读不到模块样式；全仓对 CSS 的既有断言均为**源码读取**（`AgentChatDock.test.tsx:33-37` 的 `cssRule()`）。 | 已修：AC-R2-01 拆为两条——DOM 断言（`data-message-role`、正文、按钮可访问名、流式态无操作按钮）+ `ChatBubbleList.module.css` 源码断言（`.rowUser` / `.rowAssistant` 的 `justify-content` 等）。 |
| RV3-05 | **P1** | 正确性/一致性 | §2.1、§6 AC-R2-02/03 | §2.1 给 `ChatBubbleList` 无条件传 `onConvertToScript={handleConvertMessageToScript}`，而 `handleConvertMessageToScript`（`VideoChatWindow.tsx:388-393`）**永远有定义**（内部才 `onConvertMessageToScript?.()`）。父组件没传 `onConvertMessageToScript` 时助手卡片仍渲染「转换视频脚本」死按钮，与 AC-R2-02「无 `onConvertToScript` 时不渲染该按钮」矛盾。 | 已修：§2.1 改为 `onConvertToScript={onConvertMessageToScript ? handleConvertMessageToScript : undefined}`；AC-R2-03 增补「未传 `onConvertMessageToScript` 时 chat 面无 `convertToScriptTitle` 按钮」。 |
| RV3-06 | **P1** | 完整性/正确性 | §2.1 | §2.1 写「`role === 'system'` 也走这一支（助手气泡），与 `mapMessageToNodes` 一致」——**事实错误**：`timeline/utils.ts:186` 对 `isCompactionMessage(message)` 返回 `kind: 'compaction'`（`CompactionDivider`，带撤销入口），只有非压缩的 assistant/system 才走 response 节点。照规格 chat 面会把压缩摘要（`conversationCompaction.ts:139-160` 的 system 消息）当助手气泡原文显示且丢撤销按钮。 | 已修：§2.1 明确 `ChatBubbleList` 对 `isCompactionMessage(m)` **跳过**（chat 面当前无法触发压缩：`/compact` 只在 agent 面的 picker 出现、自动压缩只在 agent 执行完成边沿触发；将来放开则改渲染 `CompactionDivider`）；新增「压缩消息不渲染气泡」断言。 |
| RV3-07 | **P1** | 完整性/资源 | §2.2 第 3、6 步 | `abandoned`（`write(snapshot)` 返回 false，scope 失效）时直接 `return`，**不取消 reader**；而 `if (parser.done && !abandoned) void reader.cancel()` 在 `abandoned` 时为假 → 请求仍在后台把整段 LLM 响应读完（越区写、白耗配额）。 | 已修：取消 reader 收敛进 `pumpSseText` 的 `finally`（正常结束、`[DONE]`、`onPieces` 返回 false 三条路径都 `void reader.cancel().catch(() => {})`）；§2.2 与 AC-R2-06/07 同步。 |
| RV3-08 | **P1** | 完整性/可验证 | §2.5、§6 AC-R2-09/11 | AC-R2-09 写「`npx vitest run src/lib/__tests__/noDeadI18nKeys.test.ts` 全绿」，本轮**实跑不可复现**：默认 5s 超时下 2 failed（`expected 113 to be 124`；11 条 stale）+ 1 failed（`AC-D6：live 条目必须是…` → `Test timed out in 5000ms`，整文件运行实测 7283ms）。单独 `-t "AC-D6"` 或 `--testTimeout=30000` 时通过（1746ms）——是并发 worker 下的既有慢用例，不是死键逻辑回归；但按 v3 原验证命令实施节点会看到 3 红。 | 已修：§2.5 与 AC-R2-09 / AC-R2-11 写明验证命令为 `npx vitest run src/lib/__tests__/noDeadI18nKeys.test.ts --testTimeout=20000`，并注明该 5s 超时是既有慢用例、不得误判为死键回归；实测基线写进 §2.5。 |
| RV3-09 | P2 | 一致性 | §2.2 第 3 步 | `parseLine` 置 `done=true` 后，`push` 仍继续解析同一 chunk 的后续行（step 3 未写停止条件）。 | 已修：`done` 置位后立即 `break` 出本块行循环，后续 `push` 入口 `if (done) return []` 保持不变。 |
| RV3-10 | P2 | 可访问性 | §2.1 | 给滚动容器 `aria-label={t.assistant.surface.chat}` 但无 `role`，普通 `<div>` 上 `aria-label` 对辅助技术无效；且拿形态按钮文案当区域名语义不当。 | 已修：去掉该 `aria-label`（不加 `role`，也不为此新增 i18n 键以免抬高死键面）；容器已有 `data-chat-bubbles` 供测试定位。 |
| RV3-11 | P2 | 一致性 | §6 AC-R2-03 | AC 里写「无 `TimelineChatPanel` 的 `[data-message-role]` 冲突」——全仓 `UserMessageNode` / `AgentResponseNode` 并没有 `data-message-role` 属性（grep 0 命中），此括注是杜撰的断言对象。 | 已修：改为断言 chat 面**不存在** `.agent-chat-messages` 容器（`TimelineChatPanel.tsx:301`）与 `t.agentTimeline.userAuthor` 文本。 |
| RV3-12 | P2 | 文档准确性 | §2.4-4（第 1 轮正文）、D-R2-04 | 第 1 轮遗留行号已漂移：placeholder 引用 `AgentComposer.tsx:166-170`，实际在 `:265-269`；D-R2-04「标 ≈72px / 标 ≈44px 标题」措辞含糊。 | 已修：更正为实际行号与「品牌标 ≈72px、标题 ≈44px」表述。 |
| RV3-13 | P2 | 一致性 | §2.5 | v3 说 Python 扫描器「不改」，但未给核对方式；改台账后如两端数量不一致无判据。 | 记录：Python 端（`docs/plans/audit-261202-ui-coherence/scripts/scan_dead_i18n_keys.py`）不读台账，不纳入本轮门禁；如需核对仅作参考，不作为 AC。 |

评审时结论：P0 ×2、P1 ×6、P2 ×5。全部 P0/P1 已在正文就地修订（见上表「处理」列），P2 已按注记修订或记录。

---

## 评审记录（第 1 轮：v1 → 评审版 v2）

对 v1 逐节对照源码（`src/styles/globals.css`、`src/components/VerticalTaskbar.tsx`、`src/components/video/hooks/videoChatSessionModel.ts`、`useVideoChatSessions.ts`、`VideoEditingInterface.tsx`、`VideoChatWindow.tsx`、`AgentComposer.tsx`、`useComposer.ts`、`AgentChatDock.tsx`、`src/types/index.ts`、`src/lib/i18n.ts`、`src/lib/api/systemSettings.ts`、后端 `system_settings_models.py`）核实后的全部意见。**P0/P1 均已在正文中直接修订**，P2 视情况已顺带修正。

| 编号 | 级别 | 位置 | 问题 | 处理 |
|---|---|---|---|---|
| RV2-01 | **P0** | §2.3、§2.5、§6 AC-7 | 旧会话迁移判断基于错误事实：`createConversation`（`videoChatSessionModel.ts:54-58`）一直硬编码 `chatType: 'chatbot'`，因此**已存在的旧会话不是"缺省"而是明确的 `'chatbot'`**。按 v1 的 `surfaceOfConversation = chatType === 'chatbot' ? 'chat' : 'agent'`，升级后所有历史 Agent 对话会被划入「AI 对话」面，用户默认的 Agent 面变成空的，历史对话"消失"。 | 新增 `Conversation.surface?: 'chat' \| 'agent'` 显式字段；新会话写入 `surface`；分类规则 `surfaceOfConversation(c) = c.surface === 'chat' ? 'chat' : 'agent'`（旧数据无 `surface` → 归 `agent`，与旧默认 `agentMode=true` 一致）。`chatType` 继续同步写，供其它读取方使用。无需回填迁移。 |
| RV2-02 | **P1** | §1.1、§2.1、§6 AC-1 | 任务栏宽度算术忽略了两点：(1) `.vertical-taskbar` 是 `width:48px` + `border-right:1px` 且全局 Tailwind preflight 设了 `box-sizing:border-box`，内容宽是 **47px** 不是 48；(2) `.tabs-container` 出现纵向滚动条时还占 6px。按 v1 把 `.taskbar-section` 水平 padding 改成 4px，可用宽 `47−8=39px < 40px`，仍差 1px 溢出，AC-1 断言的 "48−2×4 = 40 ≥ 40" 不成立。 | `.taskbar-section` 折叠态水平 padding 改为 **3px**（`47−6=41 ≥ 40`）；明确纵向滚动条场景的取舍（见 §2.1）；更正 AC-1 的精确算术与断言。 |
| RV2-03 | **P1** | §2.3、§4.2、§3 表 | 会话分区契约自相矛盾且关键分支缺失：(a) §2.3 说"计算 `conversations` 时按 surface 过滤"，§4.2 又说"返回值新增 `surfaceConversations`"；§3 表还写要改 `ConversationTabs.tsx`（若 hook 已过滤则不用改）。(b) `deleteConversation` 的替换邻居取自**全量列表**（`videoChatSessionModel.ts:60-72` 的 `remaining[Math.min(index, ...)]`），会选到另一 surface 的会话。(c) `activeConversationId` 规则一边写"每 surface 最近激活"一边写"取第一条"未定。(d) surface 切换时 `activeConversationId` 的写入时机未定（render 后 effect 会有一帧显示错 surface 的会话，且 `contentBridge.getActiveConversationId()` 仍是旧 id）。(e) `isReady` 仍取决于 `bridge.getActiveConversationId()` 原始值，可能是另一 surface 的 id。 | 统一契约（§2.3 重写）：返回的 `conversations` 即当前 surface 过滤后的列表；`activeConversationId` / `activeConversation` 均按当前 surface 解析；新增 `switchSurface(next)` 在**一次 `commitConversations` 事务**里完成 active 切换（必要时新建），由事件处理器同步调用再 `setAssistantSurface`；`deleteConversation` 在**过滤后的同 surface 列表**里选邻居，空时新建同 surface 会话；"最近激活"用内存 `lastActiveBySurface`，无记录取该面第一条；`isReady` 使用解析后的 active id；删除重复的 `surfaceConversations`。 |
| RV2-04 | **P1** | §2.3、§4.1 | `AssistantSurface` 类型在 `VideoChatWindow.tsx`（§4.1）与 `videoChatSessionModel.ts`（§2.3）两处各定义一次，存在漂移风险。 | 只在 `src/components/video/hooks/videoChatSessionModel.ts` 定义并导出 `export type AssistantSurface = 'chat' \| 'agent';`，其余文件 `import type`；`VideoChatWindow/index.ts` 可再导出类型。 |
| RV2-05 | **P1** | §2.2、§2.4（3 与 5）、§2.4 结构图 | 贴条组件渲染位置自相矛盾：§2.4-3 说在 `VideoChatWindow` 内部（`AgentComposer` 上方），§2.4-5 又说放到 `SessionPanels` 顶部与 `ConversationTabs` 同一行；结构图画的是同一行。两处都写会渲染出两份切换器（两个 tablist），也会破坏 `AgentChatDock.lifecycle.test.tsx:238` 的 `getByRole('tablist')` 单值查询。 | 只保留**一个渲染点**：`AssistantSurfaceTabs` 由 `VideoChatWindow` 在其根节点最顶部渲染（在浮窗 header 之下、消息区之上）；`SessionPanels` 的 `ConversationTabs` 行保持在它上方（会话模式共两行）。`AgentChatDock` 不渲染贴条，`AgentChatSessions` 也不新增 `surface` 字段。结构图与 §2.4-5 同步改写。 |
| RV2-06 | **P1** | §2.4-1、§6 AC-5 | `AssistantSurfaceTabs` 用 `role="tablist"` + `role="tab"` + `aria-selected`，但没有对应的 `tabpanel`/`aria-controls`，且浮窗内 `ConversationTabs`（真实 tablist + tabpanel）已存在，嵌套两个无关联 tablist 语义混乱、测试也按 role=tab 混抓。 | 改为**切换按钮组**：容器 `role="group"` + `aria-label={t.assistant.surface.label}`，两个 `button type="button"` + `aria-pressed`（选中态 `aria-pressed="true"`）；点击/Enter/Space 原生支持，不再要求 ArrowLeft/Right；`disabled` 时两按钮都 `disabled`。AC-5 同步改写。 |
| RV2-07 | **P1** | §2.4-4、§3 表 `useComposer.ts` 行、§6 AC-9 | "`useComposer` 暴露 `openPicker('skill')`" 未考虑内部实现：`pickerOpen` 由文本触发词 `triggerKey` 派生（`useComposer.ts:106-111`），`selectSkill` 在 `!trigger` 时直接 `return`（132-138 行）。直接调用 openPicker 什么也不会发生或选不中。表里还写了"surface 感知的 placeholder 选择"，而 placeholder 实际在 `AgentComposer.tsx:166-170` 按 `mode.agentMode` 选择，不在 `useComposer`。 | 在 §2.4-4 写明方案：`useComposer` 增加 `forcedPicker: PickerKind \| null` 状态；`openPicker('skill')` 置 `forcedPicker='skill'`；`pickerOpen = triggerKey !== null ? … : forcedPicker !== null`；无 trigger 时选中技能**只写 skill 芯片、不改文本、不动光标**并关闭 forcedPicker；Esc 关闭；继续输入文本自动清 forcedPicker。placeholder 选择保留在 `AgentComposer`（按 surface/agentMode）。表项同步修正。 |
| RV2-08 | **P1** | §2.4-4 `更多 ▾` | "更多"菜单的「新会话」没有数据来源：`VideoChatWindow` 拿不到 `sessions.createConversation`（它由 `AgentChatDock.SessionPanels` 的 `sessions` 闭包持有，`AgentChatDock.tsx:89-93`）。且菜单若用 Portal 到 body 会触发播放器浮层遮挡棘轮（`portalOccluders.test.ts`），放在浮窗内若不处理又会被 `.agent-chat-floating-panel { overflow:hidden }` 裁切。 | 新增可选 prop `onNewConversation?: () => void`（由 `VideoEditingInterface` 经 chatProps 传 `sessions.createConversation` 包一层）；无此 prop 时不渲染「新会话」。菜单**不 Portal**，在卡片内 `position:relative` 的菜单容器 `position:absolute` 向上展开（浮窗 `overflow:hidden` 内不越界），`role="menu"` + `role="menuitem"`，提供 Esc、点击外部、焦点回落、忙碌时禁用；「压缩上下文」无 `contextMemory` 时隐藏该项。 |
| RV2-09 | **P1** | §2.4-4 团队芯片、§4.3、i18n | (a) §4.3 把写回接口写成 `PUT /api/system-settings/agent_toolkit` 体 `{ crew_enabled: boolean }` —— 实际 `updateCategorySettings('agent_toolkit', {...})` 发的是 `{ settings: { crew_enabled } }`（`systemSettings.ts:112-117`、后端 `BatchUpdateSettingsRequest.settings: Dict`），照文档手写 fetch 会 422。(b) 未定义 `/api/agent-toolkit/capabilities` 不可用或 `crew` 字段缺失（旧后端）时的状态。(c) 写失败要 toast，但 §2.4-4 的 i18n 清单里没有失败文案键。 | §4.3 改为 `updateCategorySettings('agent_toolkit', { crew_enabled: Boolean(next) })` → `PUT /api/system-settings/agent_toolkit`，体 `{ "settings": { "crew_enabled": true \| false } }`；初值直接复用 `VideoChatWindow` 已发起的 `fetchAgentToolkitCapabilities()` 的 `toolkitCaps.crew?.enabled`；`caps` 尚未回来时芯片禁用并显示 `tools.teamHint`，`crew` 缺失（旧后端）时**隐藏**该芯片；写失败回滚 + `showError(t.assistant.tools.teamSaveFailed)`；i18n `tools` 新增 `teamSaveFailed`。 |
| RV2-10 | **P1** | §4.1、§4.2、§3 表 | 若把新 props / `surface` 参数设为必填，会打挂未列入变更表的现有测试：`useVideoChatSessions.test.tsx`（3 处不传 surface）、`projectPersistence.integration.test.tsx:140`、`VideoEditingInterface.chatSessions.test.tsx:34,71`、`VideoChatWindow.contextMemory.test.tsx:54`。另外 `AgentChatDock.lifecycle.test.tsx` 用 `compileComponent` 编译 `VideoChatWindow.tsx`，新增的每个 import 都必须显式映射（只提了 `AssistantSurfaceTabs`，还缺 `AssistantWelcome`、可能的团队 hook / systemSettings）。 | 新 props 全部做可选并带默认：`VideoChatWindowProps.surface?: AssistantSurface`（缺省 `agentMode ? 'agent' : 'chat'`）、`onSurfaceChange?`（缺省不渲染切换器）、`surfaceSwitchDisabled?`、`onNewConversation?`；`useVideoChatSessions` 的 `surface?: AssistantSurface`（缺省 `'agent'`）。现有 `VideoChatWindow` / `useVideoChatSessions` 测试无需改动即可编译通过；§3 测试表补齐并写明 lifecycle 编译映射要补的模块名。 |
| RV2-11 | **P1** | §2.2 状态归属、§3 `VideoEditingInterface.tsx` | 只说了把 `assistantSurface` 加进重建对象和 `hasStateChanged`，没写：(a) `useState` 初始化表达式（`content` 在挂载时可能为 null？此处按现有 `content?.uiState?.agentMode ?? true` 同款同步初始化，需说明）；(b) 旧 `setAgentMode` 还要继续喂给 `useAgentExecution` 的 `setAgentMode` 参数（`useAgentExecution.ts:106-108`）并返回 `agentMode`，必须保留派生 setter 兼容；(c) 双写 `agentMode` + `assistantSurface` 两个字段。 | §2.2 状态归属改写：明确 `useState<AssistantSurface>(() => content?.uiState?.assistantSurface ?? (content?.uiState?.agentMode === false ? 'chat' : 'agent'))`；`const agentMode = assistantSurface === 'agent'`；`const setAgentMode = useCallback((enabled:boolean) => setAssistantSurface(enabled ? 'agent' : 'chat'), [])` 原样传入 `useAgentExecution`；持久化 effect 在重建对象里同时写 `assistantSurface` 和 `agentMode`，`hasStateChanged` 加入 `content.uiState?.assistantSurface !== assistantSurface`。 |
| RV2-12 | P2 | §2.4-3 | 空态渲染条件写的是 `conversation.messages.length === 0`，但 `conversation` 可能为 `undefined`（会话未就绪 / 尚无会话：`VideoChatWindow.tsx:165` 的 `messages` 可为 undefined，当前渲染分支 `conversation &&…`）。直接解引用会崩或错显欢迎页。 | 明确：`conversation && conversation.messages.length === 0` 时渲染 `AssistantWelcome`；`conversation` 为 `undefined` 时保留原 `flex-1 min-h-0` 占位。 |
| RV2-13 | P2 | §2.4-2 | 回填写成"`composer.setText` / 现有 `sendPrefilledMessage`"二选一未定；`sendPrefilledMessage` 是全局 window 事件 + `document.querySelector` 第一个 `[data-agent-input]` 的隐式通道，在浮动面板里容易打偏。 | 固定为 `onPickPrompt={(text) => { composer.setText(text); composer.textareaRef.current?.focus(); }}`（不派发全局事件、不发送）。 |
| RV2-14 | P2 | §3 文件表 | `ConversationTabs.tsx` 行写"修改"，但 hook 已按 surface 过滤列表后它无需改动；`useComposer.ts` 行写了不存在的 placeholder 职责。 | 表中 `ConversationTabs.tsx` 改为"不改"；`useComposer.ts` 只列 `openPicker('skill')`；placeholder 归 `AgentComposer.tsx`。 |
| RV2-15 | P2 | §2.1、§2.4 | 若干实现细节：`.tabs-container` 的 `scrollbar-gutter: stable` 表述含糊；`AssistantWelcome` 品牌标识尺寸与参考图差异只是一处说明性备注。 | 删去含糊句；补一句 `.tabs-container` 不加 `scrollbar-gutter`（会常驻占宽）的理由。 |

---

## 1. 概述

本次需求有两点：

1. **最左侧竖向功能列表侧边栏（`VerticalTaskbar`）两个图标下方多出一条可左右拖动的灰色横条**，这条横条不需要，必须消失。
2. **右侧的 AI 交互 / AI 对话界面要明确分成两种**：一种是「**AI 对话**」（纯对话，不执行工具），另一种是「**Agent 智能体**」（对接视频编辑 Agent，会规划步骤、调用工具并改时间轴）。整体形态对齐参考图：空态是居中大标题 + 一行副标题 + 三枚建议胶囊，底部是一张圆角输入卡片，卡片下方带一排能力开关（技能 / 团队 / 全自动等）与清空、发送按钮。

### 1.1 需求一：那条横条从哪来（源码核实）

对参考截图（`paste-1797574584324.png`）做像素测量：灰色横条位于左侧栏 48px 宽区域内的 y=150..155（高 6px）、x≈6..32（宽≈26px）、颜色 `(224,224,224)`，即浅色主题的 `--border`（`#E0E0E0`），两端圆角。这与 `src/styles/globals.css:254-271` 的全局滚动条样式逐项吻合：

- `::-webkit-scrollbar { width: 6px; height: 6px; }`（横条高 6px）
- `::-webkit-scrollbar-thumb { background: var(--border); border-radius: 3px; }`（颜色与圆角）
- `::-webkit-scrollbar-track { background: transparent; }`（无轨道底色）

再看布局（评审 RV2-02 已更正算术）：`VerticalTaskbar` 折叠态 `width: 48px` + `border-right: 1px`，全局 Tailwind preflight（`*, ::before, ::after { box-sizing: border-box }`）使内容宽为 **47px**；`.taskbar-section { padding: 12px 8px 0 8px }`（`globals.css:326-330`）→ `.tabs-container` 可用宽 47 − 16 = **31px**；而 `.taskbar-tab { min-width: 40px; min-height: 40px }`（`globals.css:416-433`，audit #17 抬高命中区的结果）→ 31 < 40，产生 9px 横向溢出。`.tabs-container` 只写了 `overflow-y: auto`（`globals.css:341-348`），按 CSS 规则另一轴会计算为 `auto`，于是 WebKit 为这个溢出生成一条 **6px 高的横向滚动条**，位置正好紧贴最后一个 tab 的底边——也就是用户看到的「两个图标下方有一个左右拖动的横条」。

**结论**：这不是一个刻意写的缩放手柄（`VerticalTaskbar.tsx`、`page.tsx`、`globals.css`、`shell/` 中均无 `ew-resize`、`role="separator"`、拖拽 resize 代码），而是**折叠态 tab 最小宽度大于容器宽度**导致的横向滚动条。修复方式：让折叠态内容宽恰好容纳 40px 命中区，并禁止横向溢出/隐藏横向滚动条。

### 1.2 需求二：现状

- 编辑器内的右侧 AI 面板是 `AgentChatDock`（右下角可拖拽浮球 + 浮窗），浮窗里挂 `VideoChatWindow`，内部通过 `AgentModeToolbar` 的一个「Agent」开关在两种发送路径间切换（`VideoEditingInterface.tsx:2033-2154`）：
  - `agentMode === true` → `agent.sendAgentMessage()` → `POST /api/video-editing-agent/chat`（真正的视频编辑 Agent，SSE，工具调用、时间轴操作、撤销）。
  - `agentMode === false` → `POST /api/video-editing-chat`（带剪辑系统提示词的普通流式对话，不调用工具）。
- 现有空态是「一块空白」（`VideoChatWindow.tsx:354-383`，注释写明“不显示欢迎页”），与参考图的「大标题 + 副标题 + 建议胶囊」不一致。
- 输入区 `AgentComposer` 已有附件、清空、技能 `/`、`@` 素材、YOLO、上下文环、停止/插话等能力，但布局是普通工具栏 + 长条输入框，不是参考图的圆角卡片 + 底部胶囊工具行。
- 会话没有按形态分区：`Conversation.chatType` 字段已存在（`'chatbot' | 'agent'`，`src/types/index.ts:287`），但 `useVideoChatSessions` 建会话时固定写 `'chatbot'`（`videoChatSessionModel.ts:54-58`）——注意：**历史 Agent 对话在数据库里同样是 `chatType: 'chatbot'`**（它们由旧的 `agentMode` 开关切换得来，从未写过 `'agent'`）。因此升级后的分类不能靠 `chatType` 判断旧会话，必须新增显式的 `Conversation.surface` 字段（见 §2.3，评审 RV2-01）。会话页签目前混在同一个列表。

---

## 2. 技术设计

### 2.1 需求一：任务栏横条清除

**修改点（`src/styles/globals.css`）**：

1. `.tabs-container` 增加 `overflow-x: hidden;`。保留 `overflow-y: auto` 以支持很多 tab 时的纵向滚动。**不加** `scrollbar-gutter: stable`——它会在没有滚动条时也常驻预留 6px，把可用宽又压到 25px。（评审 RV2-15）
2. `.taskbar-section` 水平内边距改为按状态区分（**修正：3px 而非 4px**，评审 RV2-02）：
   - 默认（折叠，内容宽 47px = 48 − border-right 1）：`padding: 12px 3px 0 3px;` → 可用宽 `47 − 6 = 41px ≥ 40px`（`.taskbar-tab` 的 `min-width`），**恰好容纳命中区且不再横向溢出**。
     - 为什么是 3px 不是 4px：`box-sizing: border-box` 下 48px 含 1px 右边框，内容宽只有 47px；`47 − 2×4 = 39 < 40` 仍然溢出 1px，4px 方案不成立。
   - 出现纵向滚动条时（tab 多到超高、WebKit 滚动条占 6px）：可用宽为 `41 − 6 = 35px`，小于 `40px` 时会再次溢出 5px。**这是可接受的**：`overflow-x: hidden` + 第 4 条的 `::-webkit-scrollbar:horizontal { height: 0 }` 已保证不渲染横向滚动条；tab 内容（20px 图标）实际宽约 32px（`min-width 40` 在 `flex-shrink` 下被压缩到容器宽 35px 仍占满整行），不会裁到图标。
   - `.vertical-taskbar.expanded .taskbar-section { padding-left: 8px; padding-right: 8px; }` → 展开态 240px 宽保持原样。
3. `.taskbar-tab` 的 `min-width: 40px` 保留不动（audit #17 的 24px/40px 命中区下限）；`box-sizing: border-box` 已存在。
4. 额外保险：在 `.vertical-taskbar` 作用域内追加：
   ```css
   .vertical-taskbar ::-webkit-scrollbar:horizontal { height: 0; }
   ```
   保证未来任何子元素溢出也不会在 48px 导轨上渲染横向滚动条；纵向滚动条仍走全局 6px 样式。
5. `.new-task-section` 同样受益于 3px 内边距，`.new-task-button` 是 `width: 100%` 不受影响。

**不改的东西**：不删除 `.tabs-container` 的纵向滚动；不改 `NewTaskMenu` 的 Portal 逻辑；不改 tab 的 40px 最小命中区；不给侧边栏新增任何 resize/separator 元素。

**回归守护**：新增 node 环境源码测试 `src/components/__tests__/VerticalTaskbar.noHorizontalScrollbar.test.ts`，断言：
- `globals.css` 的 `.tabs-container` 规则块含 `overflow-x: hidden`；
- `.vertical-taskbar` 作用域存在 `::-webkit-scrollbar:horizontal { height: 0; }`；
- `.taskbar-section` 折叠态水平 padding 为 3px，且 `48 − 1（border-right）− 2×3 = 41 ≥ 40`（写成断言里的精确算式，不再写 `48 − 8`）；
- `VerticalTaskbar.tsx` / `globals.css` / `page.tsx` 中不出现 `ew-resize`、`role="separator"`、`onPointerDown` 的 resize 手柄；
- `.taskbar-tab` 仍保留 `min-width: 40px; min-height: 40px`；
- 展开态 `.vertical-taskbar.expanded .taskbar-section` 的水平 padding 仍为 8px。

### 2.2 需求二：双形态总览

在编辑器 AI 助手面板顶部引入一个**两段式切换**：「AI 对话 | Agent 智能体」。两者共用同一个会话容器、同一条 `conversations` 数组、同一个面板外壳，但：

| 维度 | AI 对话（surface = `'chat'`） | Agent 智能体（surface = `'agent'`） |
|---|---|---|
| 后端 | `POST /api/video-editing-chat`（现有 `handleSendChatMessage` 的普通分支） | `POST /api/video-editing-agent/chat`（`useAgentExecution.sendAgentMessage`） |
| 能力 | 纯文本流式回复；无工具、无时间轴改动、无撤销 | 工具调用、计划、时间轴操作、撤销、插话/停止、YOLO、研究小队 |
| 会话归属 | `conversation.surface === 'chat'`（新会话写入；旧数据无 `surface` 一律归 agent，评审 RV2-01） | `conversation.surface !== 'chat'`（缺省即 agent） |
| 空态 | 「今天想聊什么？」+ 副标题 + 3 枚建议胶囊（复用现有 `welcomePage` 预设提示词，点后只回填输入框、不自动发送） | 「今天想做点什么？」+ 副标题 + 3 枚建议胶囊（剪辑场景提示词，同样只回填） |
| 输入卡片工具行 | 附件、清空、上下文占用（不含技能/团队/YOLO） | 附件、清空、技能、团队、全自动 YOLO、上下文环、发送/停止 |

**状态归属**（评审 RV2-11 已补全实现细节）：
- `VideoEditingInterface` 新增 `assistantSurface` 状态。**初始化表达式必须与现有 `agentMode` 同步初始化同款**（`content?.uiState?.agentMode ?? true` 所在位置，`VideoEditingInterface.tsx:255`）：
  ```ts
  const [assistantSurface, setAssistantSurface] = useState<AssistantSurface>(() =>
    content?.uiState?.assistantSurface
    ?? (content?.uiState?.agentMode === false ? 'chat' : 'agent'));
  ```
  （缺省 `'agent'`：旧项目未写任何字段时沿用旧默认 `agentMode = true`。）
- 旧字段 `agentMode` 保留为**派生值**：
  ```ts
  const agentMode = assistantSurface === 'agent';
  const setAgentMode = useCallback((enabled: boolean) =>
    setAssistantSurface(enabled ? 'agent' : 'chat'), []);
  ```
  这样 `useAgentExecution({ agentMode, setAgentMode, ... })`（`useAgentExecution.ts:106-108, 227-228`）的参数签名与返回字段完全不变；`VideoEditingInterface.tsx:2374-2378` 的 `onAgentModeChange` 也可改为 `onSurfaceChange`。
- 持久化：写入 `content.uiState.assistantSurface`（`VideoEditingTaskContent['uiState']` 加可选字段 `assistantSurface?: 'chat' | 'agent'`，`src/types/index.ts:430-449`）。**双写**：`assistantSurface` 与 `agentMode`（保留旧字段一个版本周期）。
- 注意：`VideoEditingInterface` 的持久化 effect 是**逐字段重建 `uiState`** 的（`VideoEditingInterface.tsx:344-397`），必须把 `assistantSurface` 加进重建对象与 `hasStateChanged` 比较（`content.uiState?.assistantSurface !== assistantSurface`），否则会被丢弃；`agentMode` 留在原处不动。`normaliseProjectDataForSave` 的 `normaliseUiState` 只剥离已知瞬态键、保留其余键（`videoProjects.ts:308-328`），所以该字段会随项目自动保存保存，无需改后端。

### 2.3 会话按形态分区（评审 RV2-01/RV2-03/RV2-04 重写）

**数据模型**：`Conversation`（`src/types/index.ts:281-288`）新增显式字段 `surface?: 'chat' | 'agent'`。这是唯一分类依据，**不再**用 `chatType` 判面——历史 Agent 对话的 `chatType` 也是 `'chatbot'`（`createConversation` 一直硬编码它），按 `chatType` 判会把全部旧对话错划到「AI 对话」面。`chatType` 字段继续保留并同步写入（其它读取方如 `ConversationList`、`ChatInterface` 仍在用），不删不改类型。

`src/components/video/hooks/videoChatSessionModel.ts`：
- **唯一类型定义点**（评审 RV2-04）：`export type AssistantSurface = 'chat' | 'agent';`；其余文件一律 `import type { AssistantSurface } from '.../videoChatSessionModel'`（`VideoChatWindow/index.ts` 可按需再导出）。禁止在 `VideoChatWindow.tsx` 或别处再定义同名类型。
- 纯函数：
  ```ts
  export function surfaceOfConversation(c: Conversation): AssistantSurface {
    return c.surface === 'chat' ? 'chat' : 'agent'; // 旧数据无 surface → agent（与旧默认 agentMode=true 一致）
  }
  ```
- `createConversation(id, title, surface: AssistantSurface = 'agent')`：写 `surface`，并继续写 `chatType: surface === 'chat' ? 'chatbot' : 'agent'`。**旧数据无需回填**——无 `surface` 即归 `agent`，下次重命名 / 追加消息等写回时沿用原对象（仍无 `surface`），语义不变。
- `removeConversation` 增加同面约束：在**同 surface 的过滤列表**里选邻居（不再从全量 `remaining` 里选，评审 RV2-03b）。函数签名保持 `(conversations, active, id, fallback)`，由调用方传入同面子集与同面 `fallback`；若同面删到空，用 `fallback`（本面新建）。

`src/components/video/hooks/useVideoChatSessions.ts`（契约统一，评审 RV2-03a/c/d/e）：
- `Options` 增加可选 `surface?: AssistantSurface`（缺省 `'agent'`，评审 RV2-10：现有三处测试不传也能编译）。
- 返回值 `conversations` **就是当前 surface 过滤后的列表**（不再另加 `surfaceConversations`）；`activeConversationId`、`activeConversation` 也按当前 surface 解析；`isReady` 用解析后的 active id（`options.isConversationReady && initialized.current && !!resolvedActiveId`），避免 active 属于另一面时为 false。
- 内部维护 `lastActiveBySurface: MutableRefObject<Record<AssistantSurface, string | null>>`：每次 `selectConversation`/`createConversation`/`switchSurface` 成功把该面 active 记入；`switchSurface` 时优先取本面的 `lastActiveBySurface`，无记录取本面第一条，仍无则新建。
- **`switchSurface(next: AssistantSurface)`（新增）**：在**一次 `commitConversations`** 里原子完成——`activeConversationId` 设为 next 面的拟激活 id（needsNew 则同时 append 一个新会话），成功后记 `lastActiveBySurface[next]`。调用顺序（事件处理器里同步）：`sessions.switchSurface(next)` → `setAssistantSurface(next)`；这样 `contentBridge.getActiveConversationId()` 在同一 tick 即指向 next 面的会话，不会出现一帧显示另一面会话（`VideoEditingInterface.tsx:2156` 的 `activeConversation` 也从 bridge 重建）。`transact` 的 busy / not_ready 守卫同样生效，返回 `ConversationActionResult`。
- `createConversation()` 新建**当前 surface** 的会话（`makeConversation(id, title, surface)`），写 `activeConversationId`，标题模板沿用 `labels.defaultTitle`（`defaultConversationTitle` 在全量列表上取号，保持现有测试语义）。
- `selectConversation(id)` 的 `transact` 目标校验增加：目标必须属于当前 surface，否则 `{ ok:false, reason:'not_found' }`（`reason` 联合新增 `'wrong_surface'` 或复用 `not_found`——实现时复用 `'not_found'`，不改联合类型，避免触碰现有测试的 reason 断言）。
- `renameConversation / clearMessages` 语义不变（同样要求同面目标）。`deleteConversation(id)` 用同面过滤列表和同面 `fallback` 调用 `removeConversation`；删的是当前 active 且同面非空时激活同面邻居，同面空时由 `fallback` 补位（`removeConversation` 的原子替补语义保留）。
- 初始化 effect 改为「确保**当前 surface** 至少有一个会话」：
  - 以 `filtered = list.filter(c => surfaceOfConversation(c) === surface)` 判断空否；
  - `filtered.length === 0` → commit 追加一个本面会话并设为 active；
  - 否则 `activeConversationId` 取 `resolveActiveConversationId(filtered, lastActiveBySurface[surface])`，若 slice 当前 active 已属于本面则不动（保持"已有有效会话无需写回"的现状）。
  - 保留 `initialized.current` 守卫与 `committed.ok` 失败回滚语义（现有测试 `StrictMode 只初始化一次`、`已有有效会话无需写回也能完成初始化` 必须继续绿）。切换 surface 后 `initialized` 已是 true，本面没有会话时由 `switchSurface`（事件路径）补建，不依赖 effect。
  - `surface` 在 `latest.current` 里读取，hook 不把 `surface` 放进初始化 effect 依赖触发重复初始化。

**每个 surface 的入口语义**：既有项目里的旧会话（无 `surface`）全部归 `agent` 面——正是旧项目默认 `agentMode=true` 所见的内容，Agent 面的历史对话不会消失；切到 `chat` 面会自动建一个新的 chat 会话；切回 `agent` 仍能看到原会话与 active。

### 2.4 界面结构（对齐参考图）

```
┌──────────────────────────────────────────────────────────┐
│  AI 剪辑助手 · 正在协助：整个项目              ─ 最小化   │  ← AgentChatFloatingPanel header（保留）
├──────────────────────────────────────────────────────────┤
│  [会话 1] [会话 2] [＋] [⋯]                               │  ← 现有 ConversationTabs（会话行；只列当前 surface 的会话）
├──────────────────────────────────────────────────────────┤
│  [ AI 对话 ]  [ Agent 智能体 ]                            │  ← 新增 AssistantSurfaceTabs（单一切换点，在 VideoChatWindow 根顶部）
├──────────────────────────────────────────────────────────┤
│                                                          │
│                 （居中品牌标识 / 图标）                    │
│                   今天想做点什么？                          │  ← 仅空会话显示；AI 对话为「今天想聊什么？」
│         用你自己的话描述目标，智能体会规划步骤、调用工具并回报结果。 │
│      （ 了解这个项目 ）（ 排查并修复 Bug ）（ 实现一个功能 ）     │  ← 3 枚建议胶囊（surface 各自文案）
│                                                          │
│   ────────────────────────────────────────────────────   │
│  ┌────────────────────────────────────────────────────┐  │
│  │ 输入你的消息…                                       │  │  ← textarea（自动增高，最高 120px）
│  │                                                    │  │
│  │ [📎] [🗑]                    [◎ 上下文] [ ➤ ]       │  │  ← 左：附件/清空；右：上下文环/圆形发送(停止)
│  │ [技能] [团队] [YOLO] [更多▾]                        │  │  ← 卡片底部工具行（仅 Agent 面）
│  └────────────────────────────────────────────────────┘  │
│  （错误/提示行：ESC 停止、发送被拒等，沿用现有）             │
└──────────────────────────────────────────────────────────┘
```

**组件拆分**（评审 RV2-05/RV2-06/RV2-07/RV2-08/RV2-09/RV2-12/RV2-13 已修订）：
1. **新增 `AssistantSurfaceTabs.tsx`**（放在 `src/components/video/components/VideoChatWindow/`）：**切换按钮组**（不是 tablist，评审 RV2-06）——容器 `<div role="group" aria-label={t.assistant.surface.label}>`，两个 `<button type="button" aria-pressed={value === 'chat' | 'agent'}>`（文案 `t.assistant.surface.chat` = 「AI 对话」、`t.assistant.surface.agent` = 「Agent 智能体」）。点击触发 `onChange(next)`；原生 `<button>` 的 Enter/Space 即可触发，**不实现** ArrowLeft/Right（无 tablist 就不需要 roving tabindex）。`disabled` 条件：`disabled` prop 为真时两个按钮都 `disabled`（由调用方传 `surfaceSwitchDisabled`：Agent 执行中 / 会话忙碌 / 不能开始请求，等价于现有 `canStartRequest() && !agent.isConversationBusy()` 的 guard）。样式：圆角分段控件（外层 `--muted` 胶囊底、选中项 `--card` 浮起 + `--border` 描边，类名 `.group` / `.option` / `.option[aria-pressed="true"]`），选中态不靠颜色单独表意（`aria-pressed` 语义 + 字重变化）。props 接口见 §4.1。
2. **新增 `AssistantWelcome.tsx`**（同上目录）：props `{ surface, onPickPrompt(text) }`。渲染居中品牌标识（`/brand/ecliptrix-mark.png` 24px，`alt=""` aria-hidden，`public/brand/ecliptrix-mark.png` 已存在）、`<h2>` 大标题、副标题、3 枚建议胶囊 `<button type="button">`。点击只调用 `onPickPrompt(text)`（**固定走 `composer.setText(text)` + `composer.textareaRef.current?.focus()`，不派发全局事件、不调用 `onSendMessage`，评审 RV2-13**），**绝不自动发送**。`surface` 只从白名单键取文案与提示词（不从 t 动态拼键，避免 dead-key 扫描误报）。
   - 三个胶囊的提示词（i18n 键）：
     - agent（`t.assistant.agentWelcome.prompt1..3`）：「帮我剪一个 30 秒的短视频」「给时间轴上的片段加字幕」「检查当前时间轴有没有问题」
     - chat（`t.assistant.chatWelcome.prompt1..3`）：「帮我构思一个视频选题」「这段文案怎么改更吸引人」「给我推荐一个视频结构」
   - 文案：agent 面标题 `今天想做点什么？`，副标题 `用你自己的话描述目标，智能体会规划步骤、调用工具并回报结果。`；chat 面标题 `今天想聊什么？`，副标题 `直接提问或讨论，不会改动你的时间轴。`
3. **改造 `VideoChatWindow.tsx`**：
   - 新增 **可选** props（评审 RV2-10：全部可选、带默认，现有测试的 `render(<VideoChatWindow …>)` 与 `compileComponent` 无需填新字段）：`surface?: AssistantSurface`（缺省 `agentMode ? 'agent' : 'chat'`）、`onSurfaceChange?: (s: AssistantSurface) => void`（缺省不渲染切换器）、`surfaceSwitchDisabled?: boolean`、`onNewConversation?: () => void`（「更多 → 新会话」，缺省不渲染该项）。
   - 渲染位置（评审 RV2-05，唯一一处）：在根节点 `<div className="agent-chat-window …">` 的最顶部（header 之下、消息区之上）渲染 `{onSurfaceChange && <AssistantSurfaceTabs value={surface} onChange={onSurfaceChange} disabled={surfaceSwitchDisabled} />}`。**`AgentChatDock` 不渲染贴条**（`SessionPanels` 的 `ConversationTabs` 行保持在原处，位于浮窗 header 之下、`VideoChatWindow` 之上——会话行与形态行分两行，互不相干）。
   - 消息区（评审 RV2-12）：改为
     ```tsx
     {conversation ? (conversation.messages.length > 0 ? (
       <LiveProgressContext.Provider …><TimelineChatPanel … /></LiveProgressContext.Provider>
     ) : (
       <AssistantWelcome surface={surface}
         onPickPrompt={text => { composer.setText(text); composer.textareaRef.current?.focus(); }} />
     )) : <div className="flex-1 min-h-0" />}
     ```
     即：`conversation` 有且消息为空 → 欢迎页（取代现在的空白 spacer，这是对 round-2 注释“不显示欢迎页”的有意修订，按本次用户要求）；`conversation === undefined`（会话未就绪）→ 保留原空白占位，绝不因解引用崩。
   - `AgentComposer` 的 `mode` 继续传 `agentMode`（派生自 `surface`）等原字段；`surface` 可一并放入 `mode` 供 placeholder / 工具行显示判断。
   - 保留 `TimelineChatPanel`、`AgentBusyBar`、`SteerQueue` 的 agent-only 渲染条件不变（chat 面不会有执行态；`agentIsExecuting` 由父组件给，chat 面恒为 false）。
4. **改造 `AgentComposer.tsx` + `AgentComposer.module.css`**（对齐参考图输入卡片）：
   - 卡片 `.card`：`border-radius: 16px; padding: 12px; border: 1px solid var(--border); background: var(--card);`。
   - textarea 在卡片上半部（无独立边框，`min-height: 44px`），**placeholder 仍由 `AgentComposer.tsx:166-170`（实读该行已漂移到 `:265-269`）按 `mode.agentMode` 选择**（chat 面 `t.videoChatWindow.inputPlaceholder`，agent 面 `t.videoChatWindow.agentInputPlaceholder`），不在 `useComposer` 里做（评审 RV2-14）。
   - `ComposerActions`：左侧组 = 附件 + 清空；右侧组 = 上下文环（仅 agent 且有 context）+ 圆形发送/停止按钮（36px，`border-radius: 9999px`，发送为 `--primary` 底白箭头，空输入时 `--muted` 灰）。**既有 data 属性 / aria-label / testid 全部保留**：`data-agent-input`、`data-agent-composer`、`data-agent-composer-actions`、`data-testid="agent-steer-button"`、`data-testid="agent-stop-button"`、`t.videoChatWindow.sendMessageTooltip`、`t.videoChatWindow.clearChatTooltip`、`t.agentToolkit.attachDocument`（`AgentComposer.test.tsx` 依赖）。
   - **工具行**（新 `ComposerToolRow`，位于卡片内底部，仅 `mode.agentMode === true` 时渲染；使用药丸按钮 `.chip`）：
     - `技能`：点击展开现有 `ComposerSkillPicker`。**`useComposer.ts` 的改动（评审 RV2-07）**：新增 `forcedPicker: PickerKind | null` 状态与 `openPicker(kind: PickerKind)` / `closePicker()`；`pickerOpen = triggerKey !== null ? (triggerKey !== dismissed && trigger !== undefined) : forcedPicker !== null`；`kind = triggerKey ? (skillTrigger ? 'skill' : 'mention') : forcedPicker`。`openPicker('skill')` 置 `forcedPicker='skill'`（若 `text` 有触发词则无需干预，直接由 trigger 驱动）。`ComposerSkillPicker` 在此模式下 `query=''`；`selectSkill` 在 `!trigger` 分支**只调用 `setSkill({id,name})` 并 `setForcedPicker(null)`，不改文本、不动光标**（现有 `selectSkill` 的 `if (!trigger) return;` 必须改成这个分支，否则从工具行选不中）。`handleChange`（用户继续输入）时清 `forcedPicker`；Esc（`onPickerKey` 的 Escape 分支）关闭 `forcedPicker`；`syncCaret` 不变。`useComposer.test.tsx` 的现有测试（`/` 触发、Esc、非 agent 面不开）不改变语义。已选 skill 时芯片高亮并显示名称（沿用现有 `skillChip` 与 `clearSkill`）。
     - `团队`：复用 `VideoChatWindow` 已经发起的 `fetchAgentToolkitCapabilities()` 结果（`toolkitCaps.crew?.enabled`，`src/types/agentToolkit.ts:127`；`VideoChatWindow.tsx:226-233` 已有 `toolkitCaps` state，无需新增请求）。`toolkitCaps === null`（加载中/失败）时按钮禁用且 `title={t.assistant.tools.teamHint}`；`toolkitCaps.crew` 缺失（旧后端）时**不渲染**该芯片。点击切换调 `updateCategorySettings('agent_toolkit', { crew_enabled: Boolean(next) })`（`src/lib/api/systemSettings.ts:112-117`，发的是 `PUT /api/system-settings/agent_toolkit`，请求体 `{ "settings": { "crew_enabled": true | false } }`，**不是**裸 `{ crew_enabled }`；后端 `BatchUpdateSettingsRequest.settings: Dict`，`StrictBool` 校验必须传 JSON true/false，见 `system_settings_models.py:396-410`）。**写回前**必须先 `showSuccess`/`showError` 通过 `useNotification()` 的可选调用（`VideoChatWindow` 已有 `useNotification`）；写失败回滚本地状态并 `showError(t.assistant.tools.teamSaveFailed)`；成功后 `setToolkitCaps(prev => prev ? { ...prev, crew: { ...prev.crew!, enabled: next } } : prev)`（或本地 state 覆盖）。该开关只影响**下一回合**（`loadCrewSettings` 每回合读），执行中禁用（`mode.disabled`）。`useNotification` 在 `VideoChatWindow.contextMemory.test.tsx` 里已 mock，团队写失败用例需在新增测试里 mock `systemSettings`。
     - `YOLO`：复用现有 `YoloToggle`（agent 面才有），只改样式为药丸外观，**不改其语义/测试契约**（`YoloToggle.test.tsx` 断言 `yoloToggleLabel` 文本、`yoloTitleNeedsAgent` title、role=switch 等，保持这些属性不动；`data-yolo-toggle` 属性保留）。
     - `更多 ▾`：**不 Portal**（避免 `portalOccluders.test.ts` 棘轮与浮窗 `overflow:hidden` 裁切，评审 RV2-08），在卡片内 `position: relative` 的容器里向上弹出 `position: absolute; bottom: calc(100% + 4px)` 的 `role="menu"` 面板（`ws-menu` 视觉类可复用，但本身不放 body），菜单项 `<button type="button" role="menuitem">`：`压缩上下文`（仅当传入了 `context` 时渲染，调用 `context.onCompact()`）、`新会话`（仅当传入了 `onNewConversation` 时渲染，调用它）。提供 Esc 关闭、点击外部（`pointerdown` 监听）关闭、关闭后焦点回触发按钮、忙碌（`mode.disabled`）时禁用；菜单打开时 `aria-expanded=true`。`AssistantSurfaceTabs`/`ComposerToolRow` 都只渲染一次。
     - **不做**参考图中的「工作流」「服务器」下拉：工作流功能已下线（`remove-workflow-brainstorm-features`），服务器/MCP 在本仓库不存在；按“只暴露已有能力”原则省略，并在本节记录理由。
     - 「规划」开关：本仓库的 `update_plan` 是常驻工具、无开关可绑；不新增虚假开关，改为以上 `YOLO`（全自动）药丸作为唯一的自主性开关。
   - `清空所有`：参考图右下角的垃圾桶即现有 `actions.onClear`（`handleClearChat` 已带确认弹窗），位置移到卡片内左下角即可。
   - `AgentModeToolbar.tsx`：**去掉旧 Agent 开关**（由 `AssistantSurfaceTabs` 取代），保留「创意构思 / 智能润色」两个工具按钮（仅 agent 面渲染，或放到工具行左侧），保留 `data-agent-mode-toolbar` 属性（`AgentChatDock.lifecycle.test.tsx:20, 105-108` 会 compile 该组件并按模块映射 stubbing，删掉文件则测试需要改；保留组件最省回归）。`YoloToggle` 从 `AgentModeToolbar` 移至 `ComposerToolRow`。
5. **改造 `AgentChatDock.tsx`**：
   - `AgentChatSessions` **不新增** `surface` 字段（评审 RV2-05：切换器归 `VideoChatWindow`，`VideoEditingInterface` 把 `surface`/`onSurfaceChange`/`surfaceSwitchDisabled` 放 `chatProps` 中透传即可，`AgentChatDock` 本身零改动）。
   - `AgentChatDock.tsx` 只保留原有 `SessionPanels` + `VideoChatWindow {...chatProps}` 透传；需要检查 `AgentChatDock.test.tsx:130` 等源码字符串（`isOpen={isAgentDockOpen} onOpen={() => setIsAgentDockOpen(true)}` 等）保持不动。
   - 文档/注释更新：面板标题 `t.videoEditing.agentDock.panelTitle` 保留（AI 剪辑助手），功能说明改为双形态。
6. **改造 `VideoEditingInterface.tsx`**：
   - `assistantSurface` 状态 + 派生 `agentMode` / `setAgentMode`（见 §2.2）+ 持久化到 `uiState.assistantSurface`（重建对象 + `hasStateChanged` 的比较都加）。
   - `useVideoChatSessions({ …existing, surface: assistantSurface })`；`switchSurface` 在 UI 事件里用：`const handleSurfaceChange = useCallback((next: AssistantSurface) => { if (!canStartRequest() || agent.isConversationBusy() || chatBusyRef.current) return; const r = sessions.switchSurface(next); if (r.ok) setAssistantSurface(next); }, [sessions.switchSurface, canStartRequest, agent.isConversationBusy]);`——`sessions` 的 `surface` 在 `VideoEditingInterface` 渲染下一次才生效，但 `switchSurface` 已一次性把 `activeConversationId` 写入桥，不会有一帧错面。
   - `handleSendChatMessage` 的分支保持现有判断 `if (agent.agentMode)`（`agentMode` 现在由 `surface` 派生，语义不变）。
   - `chatProps` 增加 `surface: assistantSurface`、`onSurfaceChange: handleSurfaceChange`、`surfaceSwitchDisabled: !canStartRequest() || agent.isConversationBusy()`、`onNewConversation: () => { sessions.createConversation(); }`。
   - 保持源码测试里仍能找到 `isOpen={isAgentDockOpen} onOpen={() => setIsAgentDockOpen(true)}`、`chatProps={{`、`agentIsExecuting={agent.agentIsExecuting}`、`contextLabel=` 等既有字符串（`AgentChatDock.test.tsx:125-141`）。
7. **i18n（`src/lib/i18n.ts`）**：三处（interface、en、zh-CN —— `Translations` 接口在 6 行起，`en` 在 4214 行，`'zh-CN'` 在 8933 行）同步新增命名空间 `assistant`：
   ```
   assistant: {
     surface: { chat: string; agent: string; label: string };
     chatWelcome: { title: string; subtitle: string; prompt1: string; prompt2: string; prompt3: string };
     agentWelcome: { title: string; subtitle: string; prompt1: string; prompt2: string; prompt3: string };
     tools: { skills: string; team: string; more: string; compact: string; newChat: string; teamHint: string; teamSaveFailed: string };
   }
   ```
   - **命名空间冲突警告**：`workbench.assistant` 已存在（`i18n.ts:3928/8611/13323`，`title/contextSegment/contextProject/close`），注意是 `workbench.assistant` 而非顶层；顶层 `Translations` 目前**没有** `assistant` 键（可用 `grep -n "^  assistant:" src/lib/i18n.ts` 确认），新增的是顶层 `assistant`，不会冲突。实现时若发现同层已有同名键，改为放入 `videoChatWindow` 下（`videoChatWindow.assistant.*`）并同步 §4.3 的引用即可，不新增第二处。
   - 所有新键必须有渲染点（`noDeadI18nKeys.test.ts` 棘轮 `I18N_DEAD_CEILING = 124` 只许降）；新键全部被组件直接读取，不会推高死键数。`tools.teamSaveFailed` 在团队写失败分支渲染（或 `showError` 传字符串，也算渲染点——为了保险，文案在两个分支都被 `t.assistant.tools.teamSaveFailed` 读到）。
   - 不改动既有 `videoChatWindow.agentToggleLabel` 等键（`AgentMessageBubble.tsx:37` 仍在用，避免触发 dead-key 基线变更）。
   - `videoChatWindow.agentToggleLabel` 的 `AgentModeToolbar.tsx` 引用被删除后，`AgentMessageBubble.tsx:37` 仍在用，不会变死键。
8. **测试更新**（评审 RV2-10 补齐）：
   - `AgentChatDock.test.tsx`、`AgentChatDock.lifecycle.test.tsx`、`AgentChatDock.sessions.test.tsx`：`AgentChatDock` 本身不改接口，这些测试**应保持全绿不动**；`AgentChatDock.lifecycle.test.tsx` 的 `compileComponent(chatSource, {...})` 模块映射需补上 `VideoChatWindow.tsx` 新增的 import：`./AssistantSurfaceTabs`、`./AssistantWelcome`、`./AssistantSurfaceTabs.module.css`、`./AssistantWelcome.module.css`（若新增了独立团队 hook 或直接 import `@/lib/api/systemSettings`，也要映射）。`AgentChatDock.test.tsx` 是纯源码字符串断言，保持既有字符串即无需改。
   - `AgentComposer.test.tsx`、`useComposer.test.tsx`、`YoloToggle.test.tsx`：`AgentComposer.test.tsx` 因工具行新增需要补 `mode.agentMode` 下的断言（chat 面不显示技能/团队/YOLO）；`useComposer.test.tsx` 新增 `openPicker('skill')` 用例（无 trigger 选技能只写芯片）；`YoloToggle.test.tsx` 应保持全绿不动（只改外观）。
   - 新增 `AssistantSurfaceTabs.test.tsx`（role=group、两个按钮 `aria-pressed` 随 value 变、点击/键盘触发 onChange、disabled 时点击无效）、`AssistantWelcome.test.tsx`（点击胶囊只回填不发送——断言 `onSendMessage` 未被调用、`onPickPrompt` 收到正确文案；两表面标题/副标题/提示词不同）、`useVideoChatSessions.surface.test.tsx`（按 `surface` 分区、`switchSurface` 切换不丢会话、删最后一个同面会话用同面 fallback、旧会话无 `surface` 归 agent、StrictMode 只初始化一次）。
   - `VideoChatWindow.contextMemory.test.tsx`：新增 props 均可选，**现有用例应保持全绿不动**；新增的欢迎页断言可放新文件 `AssistantWelcome.test.tsx`（或 `VideoChatWindow.surface.test.tsx`）。
   - `ChatInterface.presets.test.tsx` / `ChatWindow.presets.test.tsx` 不受影响（独立任务 `chat` 未改）——不要再改 `ChatInterface`。

### 2.5 兼容与迁移（评审 RV2-01 修订）

- 旧项目：`uiState.agentMode` 仍在 → 派生 `assistantSurface`（`agentMode === false ? 'chat' : 'agent'`）；**旧会话一律没有 `surface` 字段 → 按 `surfaceOfConversation` 归 `agent` 面**（与旧默认 `agentMode=true` 一致），历史 Agent 对话不丢、也不被错分到「AI 对话」面。新写入的 `surface` 才参与分类。
- `content.uiState.agentMode` 与 `Conversation.chatType` 仍可写（保留旧字段一个版本周期），避免旧版本回读异常；新写入以 `assistantSurface` / `Conversation.surface` 为准。
- 执行器单例约束不变：任何时刻只有一个 `useAgentExecution`（`VideoEditingInterface.tsx:1968`）；切 surface 在执行中被 disabled，不改变 `useAgentExecution` 内部状态机；chat 面发送走现有 `handleSendChatMessage` 普通分支（`/api/video-editing-chat`），有独立的 `chatBusyRef` 守卫，不与 Agent 执行冲突。

---

## 3. 文件 / 模块变更计划

| 文件 | 动作 | 意图（评审修订后） |
|---|---|---|
| `src/styles/globals.css` | 修改 | `.tabs-container overflow-x: hidden`；`.taskbar-section` 折叠 **3px** 水平 padding（47 − 6 = 41 ≥ 40）、展开态 8px；`.vertical-taskbar ::-webkit-scrollbar:horizontal { height: 0 }` |
| `src/components/__tests__/VerticalTaskbar.noHorizontalScrollbar.test.ts` | 新增 | 源码断言：无任何横向滚动条/缩放手柄；折叠态 `48−1−2×3 = 41 ≥ 40`；展开态 padding 仍 8px |
| `src/components/video/components/VideoChatWindow/AssistantSurfaceTabs.tsx` | 新增 | 「AI 对话 / Agent 智能体」切换按钮组（`role="group"` + `aria-pressed`，**非 tablist**） |
| `src/components/video/components/VideoChatWindow/AssistantSurfaceTabs.module.css` | 新增 | 分段控件样式（`--muted` 底、选中 `--card` 浮起 + `--border` 描边） |
| `src/components/video/components/VideoChatWindow/AssistantWelcome.tsx` | 新增 | 参考图式空态（品牌标 + 标题 + 副标题 + 3 建议胶囊），点击只回填 |
| `src/components/video/components/VideoChatWindow/AssistantWelcome.module.css` | 新增 | 空态排版（居中、大标题 28px、胶囊圆角） |
| `src/components/video/components/VideoChatWindow/VideoChatWindow.tsx` | 修改 | 接可选 `surface` / `onSurfaceChange` / `surfaceSwitchDisabled` / `onNewConversation`；根顶部渲染切换器；空态渲染 `AssistantWelcome`（`conversation &&` 守卫） |
| `src/components/video/components/VideoChatWindow/AgentComposer.tsx` | 修改 | 参考图式输入卡片：附件/清空/上下文/圆形发送；新增 `ComposerToolRow`（技能/团队/YOLO/更多）；保留全部既有 data 属性与 aria-label |
| `src/components/video/components/VideoChatWindow/AgentComposer.module.css` | 修改 | 卡片圆角 16px、药丸工具行、圆形主按钮样式、内联下拉菜单样式（`.moreMenu`） |
| `src/components/video/components/VideoChatWindow/AgentModeToolbar.tsx` | 修改（瘦身） | 去掉旧 Agent 开关；保留创意/润色工具按钮与 `data-agent-mode-toolbar`（`YoloToggle` 移入 `ComposerToolRow`） |
| `src/components/video/components/VideoChatWindow/useComposer.ts` | 修改 | 暴露 `openPicker(kind)` / `closePicker()`（`forcedPicker` 状态）与无 trigger 选技能只写芯片的分支；**不做** placeholder 选择（那是 `AgentComposer` 的职责） |
| `src/components/video/components/AgentChatDock/AgentChatDock.tsx` | **不改** | 切换器归 `VideoChatWindow`（单一渲染点，评审 RV2-05）；`sessions` 接口不变，`chatProps` 透传即可 |
| `src/components/video/components/AgentChatDock/ConversationTabs.tsx` | **不改** | hook 的 `conversations` 已按 surface 过滤（评审 RV2-14） |
| `src/components/video/hooks/videoChatSessionModel.ts` | 修改 | `AssistantSurface` 类型（唯一定义点）、`surfaceOfConversation`（读 `c.surface`）、`createConversation(..., surface)`、`removeConversation` 同面语义 |
| `src/components/video/hooks/useVideoChatSessions.ts` | 修改 | 可选 `surface` 参数、按 surface 过滤 `conversations`/`activeConversation`/`isReady`、`switchSurface(next)` 原子切换、`lastActiveBySurface`、初始化 effect 按当前 surface 保证至少一会话 |
| `src/components/video/VideoEditingInterface.tsx` | 修改 | `assistantSurface` 状态（同步初始化表达式）+ 派生 `agentMode`/`setAgentMode` + 持久化（重建 uiState 处与 hasStateChanged）+ `sessions` 传 `surface`、`chatProps` 传 `surface`/`onSurfaceChange`/`surfaceSwitchDisabled`/`onNewConversation` |
| `src/types/index.ts` | 修改 | `VideoEditingTaskContent['uiState']` 加 `assistantSurface?: 'chat' \| 'agent'`；`Conversation` 加 `surface?: 'chat' \| 'agent'` |
| `src/lib/i18n.ts` | 修改 | 新增顶层 `assistant` 命名空间（interface/en/zh-CN 三处），含 `tools.teamSaveFailed`，不改旧键 |
| `src/components/video/components/VideoChatWindow/__tests__/AssistantWelcome.test.tsx` | 新增 | 胶囊只回填不发送；两表面文案不同 |
| `src/components/video/components/VideoChatWindow/__tests__/AssistantSurfaceTabs.test.tsx` | 新增 | role=group、aria-pressed、点击/键盘、disabled 不可切 |
| `src/components/video/hooks/__tests__/useVideoChatSessions.surface.test.tsx` | 新增 | 按 surface 分区、`switchSurface`、同面删除 fallback、旧会话无 surface 归 agent、StrictMode 只建一次 |
| `src/components/video/components/VideoChatWindow/__tests__/AgentComposer.test.tsx` | 更新 | 新结构下断言发送/停止/插话/清除/附件可访问名不变；chat 面不显示技能/团队/YOLO |
| `src/components/video/components/AgentChatDock/__tests__/AgentChatDock.lifecycle.test.tsx` | 更新（仅编译映射） | `compileComponent(chatSource)` 的模块映射补 `./AssistantSurfaceTabs`、`./AssistantWelcome` 及其 CSS；结构断言不变 |
| `src/components/video/components/AgentChatDock/__tests__/AgentChatDock.test.tsx` | 保持 | 纯源码字符串断言；保持既有字符串即无需改 |
| `src/components/video/components/AgentChatDock/__tests__/AgentChatDock.sessions.test.tsx` | 保持 | `sessions` 接口不变，无需改 |
| `src/components/video/components/VideoChatWindow/__tests__/VideoChatWindow.contextMemory.test.tsx` | 保持 | 新 props 均可选，现有用例应保持全绿 |
| `src/components/video/hooks/__tests__/useVideoChatSessions.test.tsx` | 保持 | `surface` 参数可选带默认，不传也能编译 |
| `src/components/video/projects/__tests__/projectPersistence.integration.test.tsx` | 保持 | 同上 |
| `src/components/video/__tests__/VideoEditingInterface.chatSessions.test.tsx` | 保持 | 同上（`useVideoChatSessions` 不传 surface、`VideoChatWindow` 不传新 props 均可） |
| `src/components/video/__tests__/VideoEditingInterface.*` | 复核 | 源码断言（spaceKey / clipCut / timelineStoreMirror）不因新状态被破坏 |
| `src/components/video/components/VideoChatWindow/__tests__/useComposer.test.tsx` | 更新 | 新增 `openPicker` 行为用例；既有用例保持 |
| `src/components/video/components/VideoChatWindow/__tests__/YoloToggle.test.tsx` | 保持 | 仅样式变更，不破坏 role/title/label 契约 |

> 不改：`ChatInterface.tsx`（独立 `chat` 任务，已是 AI 对话）、`VerticalTaskbar.tsx` 逻辑（无需删代码，横条来自 CSS）、后端任何文件、`videoProjects.ts` 保存逻辑。

---

## 4. 接口设计

### 4.1 组件 props

```ts
import type { AssistantSurface } from '@/components/video/hooks/videoChatSessionModel';

// VideoChatWindow.tsx（评审 RV2-10：新增字段全部可选，现有测试无需改）
interface VideoChatWindowProps {
  // …既有 props 不变
  surface?: AssistantSurface;                    // 缺省：agentMode ? 'agent' : 'chat'
  onSurfaceChange?: (surface: AssistantSurface) => void; // 缺省 → 不渲染 AssistantSurfaceTabs
  /** Agent 执行中 / 会话忙碌时禁止切换形态 */
  surfaceSwitchDisabled?: boolean;
  /** 「更多 → 新会话」，等价 ConversationTabs 的 ＋；缺省 → 不渲染该菜单项 */
  onNewConversation?: () => void;
}

// AssistantSurfaceTabs.tsx（评审 RV2-06：role="group" + aria-pressed，不是 tablist）
interface AssistantSurfaceTabsProps {
  value: AssistantSurface;
  onChange: (next: AssistantSurface) => void;
  disabled?: boolean;
}

// AssistantWelcome.tsx
interface AssistantWelcomeProps {
  surface: AssistantSurface;
  onPickPrompt: (text: string) => void;   // 只回填，不发送
}

// videoChatSessionModel.ts（唯一类型定义点，评审 RV2-04）
export type AssistantSurface = 'chat' | 'agent';
export function surfaceOfConversation(c: Conversation): AssistantSurface;
export function createConversation(id: string, title: string,
  surface?: AssistantSurface /* 缺省 'agent' */): Conversation;
```

### 4.2 Hook 接口（评审 RV2-03 统一）

```ts
// useVideoChatSessions(options)
interface Options {
  projectKey: string;
  contentBridge: VideoChatContentBridge;
  isConversationReady: boolean;
  getBusyReason(): string | null;
  labels: { defaultTitle: string };
  surface?: AssistantSurface;   // 缺省 'agent'（可选：现有测试不传）
}
// 返回值（契约变更）：
//   conversations: Conversation[]   // 就是当前 surface 过滤后的列表（不再另加 surfaceConversations）
//   activeConversationId / activeConversation  // 按当前 surface 解析
//   createConversation(): ConversationActionResult   // 创建属于当前 surface 的会话
//   switchSurface(next: AssistantSurface): ConversationActionResult
//     // 原子切换：一次 commitConversations 内设 active（必要时追加本面新会话）并记 lastActiveBySurface
```

### 4.3 后端接口（评审 RV2-09 更正）

无新增/无改动。团队开关复用既有：
- `GET /api/agent-toolkit/capabilities` 返回 `data.crew.enabled`（`crewSettingsLoader.ts:16-31` 已读同一形状；`VideoChatWindow` 已通过 `fetchAgentToolkitCapabilities()` 取得 `toolkitCaps.crew?.enabled`）；
- `PUT /api/system-settings/agent_toolkit`，**请求体是 `{ "settings": { "crew_enabled": true | false } }`**，经 `updateCategorySettings('agent_toolkit', { crew_enabled: Boolean(next) })`（`systemSettings.ts:112-117`）发出；后端 `BatchUpdateSettingsRequest { settings: Dict[str, Any] }` + `agent_toolkit` 的 `StrictBool` 校验（不能传 1/0，见 `system_settings_models.py:396-410`）。注意：字符串 `"true"` 也不行。
AI 对话沿用 `POST /api/video-editing-chat`（`{ taskId, messages }` → SSE `data: {content}`）；Agent 沿用 `POST /api/video-editing-agent/chat`（请求体结构不变）。

---

## 5. 数据模型（内存形状，评审 RV2-01 修订）

```ts
// src/types/index.ts（仅加可选字段，不改既有）
interface VideoEditingTaskContent {
  uiState?: {
    // …既有字段
    /** 新增：右侧 AI 助手的形态；缺省按 agent（兼容旧项目）。 */
    assistantSurface?: 'chat' | 'agent';
    /** 旧字段，继续写，保留一个版本周期。 */
    agentMode?: boolean;
  };
}

// Conversation（src/types/index.ts:281-288）新增 surface，作为唯一分类依据：
interface Conversation {
  // …既有字段
  /** 新增：所属 AI 助手形态；缺省（旧数据）归 'agent'，与旧默认 agentMode=true 一致。 */
  surface?: 'chat' | 'agent';
  /** 旧字段保留同步写，分类不再依赖它（历史 Agent 对话的 chatType 也是 'chatbot'）。 */
  chatType?: 'chatbot' | 'agent';
}
// 分类规则：surfaceOfConversation(c) = c.surface === 'chat' ? 'chat' : 'agent'
// 新会话写入：surface（本面） + chatType（'chatbot' | 'agent' 兼容旧读取方）
```

持久化路径：`content` → `useProjectAutosave`（800ms 防抖）→ `PUT /api/video-projects/{id}` 的 `project_data`；不涉及表结构、不新增 localStorage 键。

---

## 6. 测试与验收标准

### 6.1 需求一

| 编号 | 用例 | 断言 |
|---|---|---|
| AC-1 | `VerticalTaskbar.noHorizontalScrollbar.test.ts` | `.tabs-container` 含 `overflow-x: hidden`；`.vertical-taskbar ::-webkit-scrollbar:horizontal` `height: 0`；`.taskbar-section` 水平 padding **3px**；精确算式 `48 − 1（border-right）− 2×3 = 41 ≥ .taskbar-tab min-width 40`；展开态 `.vertical-taskbar.expanded .taskbar-section` 水平 padding 8px |
| AC-2 | 同上 | `VerticalTaskbar.tsx`/`page.tsx`/`globals.css` 无 `ew-resize`、无 taskbar `role="separator"`、无 resize 手柄 |
| AC-3 | 既有 `VerticalTaskbar.a11y.test.ts`、`NewTaskMenu.test.ts` | 全部保持绿：仍有一个 `+`、tab 命中区仍 40px、菜单 Portal 行为不变 |
| AC-4 | 实机走查（Electron 或 `npm run dev` 浅/深主题） | 左侧栏 48px 折叠态：图标下方无任何灰色横条；展开 240px 后正常；tab 多于可用高度时仍能纵向滚动（且滚动时**不出现**横向滚动条）；浅/深色都不出现横向滚动条 |

### 6.2 需求二

| 编号 | 用例 | 断言 |
|---|---|---|
| AC-5 | `AssistantSurfaceTabs.test.tsx` | `role="group"` 且 `aria-label` 为 `t.assistant.surface.label`；两个按钮 `aria-pressed` 随 `value` 正确；点击（以及 Enter/Space 触发的 click）调用 `onChange(next)`；`disabled` 时两按钮 `disabled` 且不触发 `onChange`；**不再**断言 `role="tablist"` / `ArrowLeft/Right` |
| AC-6 | `AssistantWelcome.test.tsx` | 两表面标题/副标题不同；点击任一胶囊调用 `onPickPrompt(对应提示词)`，**不调用** `onSendMessage`；点击后 `composer.setText` 被调用（可通过渲染 `VideoChatWindow` + mock `onSendMessage` 验证：输入框值被填、`onSendMessage` 未被调用） |
| AC-7 | `useVideoChatSessions.surface.test.tsx` | 切 `chat` 只看到 `surface === 'chat'` 的会话、切 `agent` 只看到其余（含无 `surface` 旧会话）；某面为空时自动建一个；`switchSurface` 后 `content.activeConversationId` 立即指向目标面的会话；同面删到空用同面 fallback；StrictMode 只建一次；切回后原会话仍在 |
| AC-8 | `VideoEditingInterface` 源码/行为测试 | `assistantSurface` 写入 `uiState` 且 `hasStateChanged` 覆盖它；旧 `agentMode:false` 的项目载入落在 `chat` 面；无 `surface` 的旧会话落在 `agent` 面 |
| AC-9 | `AgentComposer.test.tsx` 更新版 | chat 面不显示 技能/团队/YOLO；agent 面显示；发送/停止/插话/清空/附件全部保持现有可访问名与行为；「更多」菜单不 Portal 到 body（不触碰 `portalOccluders.test.ts`） |
| AC-10 | 类型与构建 | `npm run type-check` 0 error；`npx vitest run` 相关套件全绿；`npm run lint` 无新增 error |
| AC-11 | i18n 棘轮 | `noDeadI18nKeys.test.ts` 保持绿（新增键全部有渲染点，`I18N_DEAD_CEILING` 不升） |
| AC-12 | 实机截图走查（`ego-browser` 或 Electron，按 MUST 规则） | ① Agent 面空态与参考图同构（居中大标题 + 副标题 + 3 胶囊 + 圆角输入卡片 + 底部工具行）；② AI 对话面空态正确；③ 输入并发送：chat 面走 `/api/video-editing-chat` 流式；agent 面走 Agent SSE 并在时间轴上真实生效（可撤销）；④ 执行中形态切换按钮禁用；⑤ 浅/深主题均无误 |
| AC-13 | 团队开关（新增） | `toolkitCaps` 未回来时禁用；`crew` 缺失（旧后端）时芯片不渲染；点击后调用 `updateCategorySettings('agent_toolkit', { crew_enabled: boolean })`（体为 `{ settings: {...} }`）；失败回滚并 `showError(t.assistant.tools.teamSaveFailed)` |

---

## 7. 风险与缓解（评审修订后）

| 风险 | 影响 | 缓解 |
|---|---|---|
| 源码测试大量 pin 了 `VideoChatWindow`/`AgentChatDock` 源码字符串（`AgentChatDock.test.tsx`、`AgentChatDock.lifecycle.test.tsx`） | 改动后测试红 | 在 §3 表中逐个列出要同步的文件；改动保持既有字符串（`assistant={`、`isOpen={isAgentDockOpen} onOpen={() => setIsAgentDockOpen(true)}`、`chatProps={{`、`<AgentChatDock`、`agentIsExecuting={agent.agentIsExecuting}`、`chatProps: VideoChatWindowProps`）不动，只增不删；`AgentChatDock` 本身不改接口（评审 RV2-05） |
| `VideoEditingInterface` 的 `uiState` 重建 effect 会丢新字段 | `assistantSurface` 不持久化，重启回默认 | AC-8 源码+行为断言；同时把该字段加入 `hasStateChanged`（评审 RV2-11） |
| 旧会话 `chatType` 实际是 `'chatbot'`（非缺省）→ 按 `chatType` 判面会把全部旧对话错划到 AI 对话面 | 旧项目里 Agent 会话“消失” | 新增 `Conversation.surface` 显式字段，`surfaceOfConversation` 只看 `surface`（缺省归 agent）；AC-7/AC-8 覆盖（评审 RV2-01 修复的核心 P0） |
| 任务栏 3px padding 让 tab 视觉左右边距变窄（原 8px），且有纵向滚动条时可用宽 35px < 40 | 轻微外观变化；命中区在极端场景缩 5px | 视觉走查 AC-4；`overflow-x: hidden` + 横向滚动条高度 0 保证横条不渲染；40×40 命中区在常态场景保留，audit #17 约束不破（评审 RV2-02） |
| 把“团队”开关写回 `agent_toolkit` 时后端用 `StrictBool` 且体包在 `settings` 里 | 传 1/0 或裸字段会 422 | 只经 `updateCategorySettings('agent_toolkit', { crew_enabled: Boolean(next) })`（`useCompactionSettings.ts:71` / `autonomyStore.ts:94-102` 同一写法）；失败回滚并 toast（评审 RV2-09） |
| 参考图的「规划 / 工作流 / 服务器」在本仓库无真实能力 | 做假开关违背产品诚信 | 明确省略并记录（§2.4-4）；只保留有真实后端的 技能 / 团队 / YOLO / 更多(压缩/新会话) |
| `noDeadI18nKeys` 棘轮 / Python 扫描器同步 | 新增 i18n 键如果只有测试引用会被判死键 | 所有新键都有组件渲染点；不新增仅测试引用的键；不删旧键；顶层 `assistant` 与既有 `workbench.assistant` 不冲突 |
| `AgentComposer` 重构破坏 `AgentComposer.test.tsx` 的 DOM 细节（hidden file input、textarea height 等） | 回归红 | 保留 `data-agent-input`、`data-agent-composer`、`data-agent-composer-actions`、`data-testid="agent-stop-button"` 等既有 data 属性与 aria-label |
| `useComposer` 的 `openPicker('skill')` 被实现为空操作或选中失败 | 技能芯片点了没反应 | 按 §2.4-4 设计 `forcedPicker` + `selectSkill` 无 trigger 分支；`useComposer.test.tsx` 新增用例（评审 RV2-07） |
| 「更多」菜单 Portal 到 body 触发遮挡棘轮 / 被浮窗 `overflow:hidden` 裁切 | 测试红 / 菜单看不全 | 不 Portal，卡片内 `position:relative` 容器向上展开（评审 RV2-08） |
| `VideoChatWindow` 新 props 若设为必填打挂 6 处现有测试 | 大面积类型错误 / 测试红 | 全部可选带默认（评审 RV2-10）；`lifecycle` 编译映射补 `./AssistantSurfaceTabs`、`./AssistantWelcome` 及 CSS |

---

## 评审结论

**有条件通过**（v2 已修复全部 P0/P1，下列条件在实施阶段必须满足）。

### 已修复的 P0 / P1

- **P0 ×1**：RV2-01（旧会话 `chatType` 实际为 `'chatbot'` 导致旧 Agent 对话被错分到「AI 对话」面）→ 已改为新增 `Conversation.surface` 字段并重写 §2.3 / §2.5 / §5 的分类规则。
- **P1 ×10**：RV2-02（任务栏宽度算术：47 内容宽、3px padding）、RV2-03（会话分区契约统一：`conversations` 过滤、`switchSurface` 原子切换、同面删除 fallback、解析后 `isReady`）、RV2-04（`AssistantSurface` 唯一定义点）、RV2-05（切换器渲染点唯一，`AgentChatDock` 不改）、RV2-06（tablist → `role="group"` + `aria-pressed`）、RV2-07（`useComposer` 的 `forcedPicker` / 无 trigger 选技能）、RV2-08（「更多」菜单不 Portal + `onNewConversation` prop）、RV2-09（`updateCategorySettings` 请求体为 `{ settings: {...} }`、caps 缺失隐藏芯片、`teamSaveFailed` 键）、RV2-10（新 props / 参数全部可选，现有 6 处测试不动）、RV2-11（`VideoEditingInterface` 初始化表达式、派生 `setAgentMode`、双写）。
- **P2 ×4**：RV2-12（`conversation` 为 `undefined` 守卫）、RV2-13（回填固定走 `composer.setText`）、RV2-14（`ConversationTabs.tsx` 不改、placeholder 留 `AgentComposer`）、RV2-15（删含糊 `scrollbar-gutter` 表述）。全部已在正文顺带修订。

### 通过条件（实施节点必须逐条兑现）

1. **先写失败测试再改实现**：`AssistantSurfaceTabs.test.tsx`（group + aria-pressed）、`AssistantWelcome.test.tsx`（只回填不发送）、`useVideoChatSessions.surface.test.tsx`（含旧会话无 `surface` 归 agent、`switchSurface`、同面删除）、`VerticalTaskbar.noHorizontalScrollbar.test.ts` 的断言以本 v2 的 §6.1/§6.2 为准（AC-1 用 3px 算式、AC-5 不再断言 `role="tablist"`）。
2. **`Conversation.surface` 的写入只发生在 `createConversation`**，其余写回路径（重命名、追加消息、压缩）必须 `...conversation` 原样保留 `surface`，不得重建丢失。
3. **`switchSurface` 必须是同步完成的单个 `commitConversations` 事务**，且 UI 事件处理器先调它再 `setAssistantSurface`；不允许依赖渲染后的 `useEffect` 切换 active。
4. **团队开关只走 `updateCategorySettings('agent_toolkit', { crew_enabled: Boolean(next) })`**，传 JSON boolean；失败必须回滚本地状态并 `showError(t.assistant.tools.teamSaveFailed)`。
5. **`AgentChatDock.tsx` 与 `ConversationTabs.tsx` 不在本次改动范围**（§3 表中为「不改」），任何需要改它们的方案都先回到 spec 修订。
6. **AC-4 / AC-12 的实机走查必须有实际截图/记录**（按参考图与浅深主题各一次），不能只凭单测通过宣布完成；包括「AI 对话」与「Agent 智能体」两面空态、发送链路、执行中切换按钮禁用、左侧栏无横条。
7. **`npm run type-check`、`npx vitest run` 相关套件、`npm run lint` 与 `noDeadI18nKeys.test.ts` 全绿**，死键天花板不升，且不修改 `I18N_DEAD_CEILING` / 基线文件。
8. **不改后端文件、不加数据库字段、不改 REST 契约**；`videoProjects.ts` 的 `normaliseUiState` 不得被改动（新字段依赖它"只剥离已知瞬态键"的行为保留）。

## 实施过程发现的方案缺陷

实施阶段对照源码后发现的、与方案文字不一致或方案未覆盖的事实（均已按「实际正确做法」实现）：

1. **`useComposer` 的 `kind` / `trigger` 在 `forcedPicker` 模式下为 null，原方案只写了 `pickerOpen` 与 `kind`**：`optionCount`、`confirmPicker`、`selectSkill` 都直接依赖 `trigger`。实现时把 `query` 抽成 `trigger?.query ?? ''`，`confirmPicker` 的 mention 分支加 `else if (trigger)`，否则无 trigger 的强制选择器里键盘 Enter 是空操作。
2. **`useVideoChatSessions` 的初始化 effect 需要「同面替换」语义**：旧 `removeConversation(slice.conversations, ...)` 直接对全量列表操作，按面过滤后必须用 `mergeSurfaceDeletion` 把同面结果按原顺序写回全量列表，同时保留另一面的会话与顺序。方案未提及该辅助函数，但删到空时用同面 `fallback` 补位正是靠它完成。`transact` 的 `target` 校验顺带加了「目标必须属于当前 surface」→ 复用 `not_found`。
3. **`stale` 初始化的 `resolveActiveConversationId(filtered, lastActiveBySurface[surface])`**：方案写的是「无记录取 first」，但未考虑 slice 的 `activeConversationId` 本身就在本面（旧项目 `activeConversationId` 指向的旧会话归 agent 面）。实现时按 `alreadyActive` 优先保留 slice 的原 active，避免「已有有效会话无需写回也能完成初始化」这条现有测试被破坏。
4. **`VideoChatWindow` 的团队开关需要区分「caps 加载中」与「旧后端无 crew」**：仅用 `toolkitCaps === null` 无法区分两者（加载中与失败都返回 null）。新增 `capsResolved` state；未回来时给 `teamState` 的 `loading: true`（按钮禁用 + `teamHint`），回来但 `crew` 缺失时 `teamState = undefined`（芯片不渲染），与 AC-13 一致。
5. **「更多」菜单的 Escape 与浮窗 Escape 冲突**：`AgentChatDock` 的面板级 Escape 会最小化整个浮窗。菜单打开时的 `keydown` 必须用 `capture` 阶段 `stopPropagation()` 才能只关菜单；按方案「只提供 Esc 关闭」会在一次 Esc 同时收起浮窗。
6. **`AgentChatDock.lifecycle.test.tsx` 的 `compileComponent` 映射实际还需要 `./YoloToggle`（对 `AgentComposer`）与 `@/lib/api/systemSettings`（对 `VideoChatWindow`）**：方案的 §3 表只列了 `./AssistantSurfaceTabs` / `./AssistantWelcome` 及 CSS，但 `AgentComposer` 现在直接 import `YoloToggle`（YOLO 从工具栏移入工具行），`VideoChatWindow` 直接 import `updateCategorySettings`。已补映射。
7. **`openPicker` 在非 agent 面应直接 no-op**：`useComposer` 的参数 `agentMode` 为 false 时开启选择器会让 `/` 选择器在半禁用状态下打开；实现时 `if (!agentMode) return;`，与「非 agent 面不开」的现有语义一致。
8. **i18n 死键棘轮（`noDeadI18nKeys.test.ts`）在本仓库 HEAD 上已是红的（113 实测 vs 124 台账）**：把 `src/lib/i18n.ts` 恢复成 HEAD 版本后同一测试仍报「113 实测 vs 124 / 11 条台账已不是死键」，说明是上游提交 `f5263544` 新增的 `integrations.field.*` 让 11 条旧台账过期，与本方案新增的 22 个键无关（本次新增键全部有渲染点、无新增死键，第一条断言「扫描结果不超过台账基数，且未出现台账外的新死键」为绿）。按通过条件 7「不改 `I18N_DEAD_CEILING` / 基线」的约束，未改动 baseline；需由后续独立任务更新台账。
9. **`VerticalTaskbar.a11y.test.ts` 的 close-button 正则在本仓库 HEAD 上已红**：`/<button[\s\S]*?className="tab-close"[\s\S]*?<\/button>/` 要求 `className="tab-close"` 闭合引号，而 `VerticalTaskbar.tsx:213` 实际为 `className="tab-close inline-flex ..."`。本次未改 `VerticalTaskbar.tsx`，该失败为既有问题，不在本方案范围。
10. **`npm run dev` 在本机 shell 的 `NODE_ENV=production` 下报 `Module parse failed: @tailwind`**：这是环境变量问题（生产模式跳过 PostCSS），改用 `set NODE_ENV=development` 后正常 200。与本方案无关，仅记录以备后续走查复现。

---

# 第 2 轮方案修订（v3）· AI 对话面气泡视图与流式稳健性

> 前提：第 1 轮（v2）已实现并提交 `f2b8e46b`（27 文件：左侧任务栏横条清除 + 右侧 AI 助手双形态骨架）。
> 本轮**不改需求范围**，只补齐「已交付实现」与两张参考图、以及用户两条需求之间的剩余差距。
> 所有改动仍限于 `src/` 与测试：**不改后端、不改 REST 契约、不加数据库字段、不改后端文件**。

## 0. 本轮要解决的问题（逐条证据）

| 编号 | 级别 | 问题 | 证据（本轮实读源码/实跑） |
|---|---|---|---|
| D-R2-01 | **P0** | **AI 对话面消息仍是 Agent 时间轴样式，不是参考图 1 的气泡对话** | `VideoChatWindow.tsx:416` 两面共用 `TimelineChatPanel`；`timeline/utils.ts:189-215` 把非 agent 的 user / assistant 消息映射成 `UserMessageNode`（左图标列 + 时间戳 + “我”标签，`UserMessageNode.tsx:36-63`）与 `AgentResponseNode`（“AI”作者标签、撤销区，`AgentResponseNode.tsx:220-254`）。参考图 1（Chatbot）是**右对齐蓝底用户气泡 + 左对齐卡片式助手消息 + 悬停复制按钮 + 底部时间**，没有时间轴节点、没有“我 / AI”作者标签。 |
| D-R2-02 | **P0** | **AI 对话面 SSE 流式解析会丢字/乱码，`[DONE]` 不终止，错误分支覆盖已流出内容，loading 可能卡死** | `VideoEditingInterface.tsx:2104-2158`：① `new TextDecoder().decode(value)` 每块新建 decoder 且未 `{ stream: true }` → 跨块多字节 UTF-8 被截成 U+FFFD；② `chunk.split('\n')` 无跨块行缓冲 → 一条 `data: {...}` 被 TCP 分片时 `JSON.parse` 抛错被 catch 吞掉，静默缺字；③ `if (data === '[DONE]') break;` 只跳出内层 `for`，外层 `while` 继续读；④ `catch` 里 `activeConversation.messages.concat([...])` 用的是发送前的过期闭包，且新建 `msg-${Date.now()}-user` 与首次写入的 `msg-${crypto.randomUUID()}-user` 不是同一条；⑤ `showError(\`聊天失败: ...\`)` 硬编码中文，未 i18n；⑥ `finally` 里 `if (sessions.isScopeValid(scope)) setIsChatLoading(false)` —— 用户切换会话后 scope 失效 → `isChatLoading` 永真 → `isLoading` 恒 busy，输入框卡死。 |
| D-R2-03 | P1 | **AI 对话面仍有「添加文档」附件入口，发送 `[[doc:<id>]]` 噪声** | `VideoChatWindow.tsx:264-265` `documentsEnabled` 不分面；`VideoChatWindow.tsx:318` `documentRefMessage(uploaded.document_id, uploaded.name)` 把 `[[doc:<id>]] <name>` 当普通用户消息文本；`/api/video-editing-chat`（`src/app/api/video-editing-chat/route.ts:24-37`）把消息原文送 LLM，而 `[[doc:]]` 是 agent 的 `read_document` 工具专用引用语法（`agentToolkit.ts:208-216`、`documentTool.ts:25`），普通对话拿不到解析。参考图 1 的 chat 输入框只有「输入框 + 清空 + 发送」。 |
| D-R2-04 | P1 | 参考图细节差距：空态品牌标识 24px 偏小（参考图为整页 ≈72px）；chat 面缺底部「按 Enter 发送，Shift + Enter 换行」提示行 | `AssistantWelcome.module.css:6` `.mark{width:24px;height:24px}`、`AssistantWelcome.tsx:30-31` `width={24} height={24}`；`t.aiChat.enterToSendHint` 目前只在 `ChatWindow.tsx:422` 渲染（键为活键，可在浮窗内安全复用作第二个渲染点）。 |
| D-R2-05 | P1 | **i18n 死键棘轮在当前 HEAD 已是红的**（113 实测 vs 124 台账；11 条 `scriptGenerationModal.integrations.field.*` 已非死键），第 1 轮的 AC「i18n 棘轮保持绿」永远无法成立 | 实跑 `npx vitest run src/lib/__tests__/noDeadI18nKeys.test.ts`：`AssertionError: expected 113 to be 124`，第二条失败输出 stale 11 条；`i18n-dead-baseline.json` `ceiling: 124`、`keys.length: 124`、`dispositions` 5 条（均非这些键）；扫描器 `docs/plans/audit-261202-ui-coherence/scripts/scan_dead_i18n_keys.py` 不读台账。 |
| D-R2-06 | P2 | `VerticalTaskbar.a11y.test.ts` 的 close-button 正则匹配不到真实 JSX（既有红） | 测试 `src/components/__tests__/VerticalTaskbar.a11y.test.ts:74` 为 `/<button[\s\S]*?className="tab-close"[\s\S]*?<\/button>/`；组件 `VerticalTaskbar.tsx:213` 实际是 `className="tab-close inline-flex items-center justify-center p-0.5 -m-0.5 min-w-6 min-h-6"`。与需求一（左侧任务栏）同模块，顺手修**测试断言**（不改组件）。 |

---

## 1. 概述（第 2 轮）

第 1 轮交付了双形态的「骨架」：顶部多了「AI 对话 | Agent 智能体」切换器（`AssistantSurfaceTabs`），空态换成了参考图式欢迎页（`AssistantWelcome`），输入区改成了圆角卡片 + 底部工具行（`AgentComposer`），会话按 `Conversation.surface` 分区，左侧任务栏的横向滚动条也被清除。但**两个面在「有消息之后」的界面仍然是同一套 Agent 时间轴**：`VideoChatWindow` 只判断 `conversation.messages.length > 0` 就渲染 `TimelineChatPanel`，于是 AI 对话面里用户发出的每句话是一条带图标的“我 / 时间戳”时间轴节点，助手回复是一条带“AI”作者标签、带撤销槽位的响应节点——这与参考图 1（Chatbot）的对话界面完全是两种语言。因此本轮的第一个核心改动，是给 AI 对话面补上**真正的气泡对话视图** `ChatBubbleList`（右对齐用户气泡 + 左对齐助手卡片 + 悬停复制 / 转换视频脚本 + 底部时间 + 自动跟随滚动），Agent 面维持现状不动。

第二个核心改动是 **AI 对话面这条链路本身的健壮性**。这条流式发送分支（`/api/video-editing-chat`）是第 1 轮新启用的（之前用户几乎只会走 Agent 面），实读代码发现它有 6 处独立缺陷：无跨块行缓冲、每块新建 TextDecoder、`[DONE]` 不终止读循环、错误回滚用过期闭包覆盖已经流出的内容、错误文案硬编码中文、scope 失效后 `isChatLoading` 永不复位。这些缺陷在本地快网速下几乎看不出来，但在参考图那种“一边打字一边上屏”的体验里会造成丢字、半个 JSON 被吞、切会话后输入框永远灰掉。本轮把 SSE 文本解析抽成**纯函数模块 `sseTextStream.ts`**（可单测、可复用于其它纯文本流），并逐条修正 `handleSendChatMessage` 的错误路径与 loading 复位。

最后是三类收尾项：AI 对话面禁用「添加文档」附件（它发出的 `[[doc:<id>]]` 在普通对话里只是噪声，参考图 1 的 chat 输入区也没有附件按钮）；欢迎页品牌标识与 chat 面 Enter 提示行对齐参考图；以及当前仓库中**两条既有红测试**（i18n 死键台账过期、任务栏 a11y 正则）的基线同步——第 1 轮承诺的 AC-11「死键棘轮保持绿」在当前 HEAD 不成立，本轮把它纳入范围并在设计里给出精确改法（只动台账与 ceiling，不改扫描器逻辑）。

---

## 2. 技术设计

### 2.1 AI 对话面气泡视图 `ChatBubbleList`（D-R2-01）

**渲染分界**：`VideoChatWindow.tsx` 的消息区改为三岔（其余结构不动）：

```tsx
{conversation ? (conversation.messages.length > 0 ? (
  surface === 'chat' ? (
    <ChatBubbleList
      messages={conversation.messages}
      isVisible={isVisible}
      onConvertToScript={onConvertMessageToScript ? handleConvertMessageToScript : undefined}
      scrollCache={viewCache ? {
        get: () => viewCache.getScroll(conversation.id),
        set: value => viewCache.setScroll(conversation.id, value),
      } : undefined}
    />
  ) : (
    <LiveProgressContext.Provider value={liveProgress ?? EMPTY_LIVE_PROGRESS}>
      <TimelineChatPanel ...已有全部 props 原样保留... />
    </LiveProgressContext.Provider>
  )
) : (
  <AssistantWelcome surface={surface} onPickPrompt={...} />
)) : <div className="flex-1 min-h-0" />}
```

要点：
- `surface === 'agent'` 的渲染**一个字符都不改**（既有测试与时间轴行为零回归）。
- `LiveProgressContext.Provider` 只在 agent 面包（chat 面没有 crew/acquire 进度）。
- `conversation === undefined` 的空白占位与 `AssistantWelcome` 分支保持第 1 轮写法不变。
- **`onConvertToScript` 必须按父 prop 有无条件传递**（评审 RV3-05）：`handleConvertMessageToScript`（`VideoChatWindow.tsx:388-393`）永远是非空函数（内部才 `onConvertMessageToScript?.()`），直接传会让未接该 prop 的调用方也渲染「转换视频脚本」按钮，与 AC-R2-02「无 `onConvertToScript` 时不渲染该按钮」矛盾——所以写成 `onConvertToScript={onConvertMessageToScript ? handleConvertMessageToScript : undefined}`（已在上方代码块中体现）。
- 新增 `ChatBubbleList` 的 import 需要同步补进 `AgentChatDock.lifecycle.test.tsx` 的 `compileComponent(chatSource, {...})` 映射（`'./ChatBubbleList': { __esModule: true, default: () => null }`）；`VideoEditingInterface.surface.test.ts` 的源码断言（`surface: assistantSurface,` 等）不得因本次改动破坏。

**`ChatBubbleList.tsx` 逐行规格**（新文件，`src/components/video/components/VideoChatWindow/ChatBubbleList.tsx`）：

- 顶部注释说明职责（AI 对话面气泡视图，Agent 面仍用 `TimelineChatPanel`，参考图 1）。
- import：`React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef }`；`type { ChatMessage } from '@/types'`；`MarkdownRenderer from '@/components/chat/MarkdownRenderer'`；`useLocale from '@/contexts/LocaleContext'`；`{ copyToClipboard } from '@/lib/clipboard'`；`{ formatTimestamp } from './timeline/utils'`；`styles from './ChatBubbleList.module.css'`。
- 每条消息的渲染（`messages.map(m => {...})`，key=`m.id`）：
  - **user**：
    ```tsx
    <div key={m.id} data-message-role="user" className={styles.rowUser}>
      <div className={styles.stackUser}>
        <div className={styles.bubbleUser}>{m.content}</div>
        <span className={styles.time}>{formatTimestamp(m.timestamp)}</span>
      </div>
    </div>
    ```
    （`rowUser` = `display:flex; justify-content:flex-end;`，`stackUser` = `display:flex; flex-direction:column; align-items:flex-end; max-width:85%;`，`bubbleUser` = `background:var(--primary); color:var(--primary-foreground); border-radius:16px; border-bottom-right-radius:4px; padding:10px 14px; font-size:14px; line-height:20px; white-space:pre-wrap; overflow-wrap:anywhere;`）
  - **assistant**（非压缩的 assistant 消息走这一支；**压缩摘要 system 消息必须跳过**，评审 RV3-06）：
    - 渲染前先判 `isCompactionMessage(m)`（`@/components/video/hooks/conversationCompaction`，`conversationCompaction.ts:36-39`）：为真则**不渲染为气泡**（`return null`）。理由：`timeline/utils.ts:186` 对压缩消息返回 `kind: 'compaction'`（`CompactionDivider`，带撤销入口），v3 原文「`role === 'system'` 也走助手气泡、与 `mapMessageToNodes` 一致」是事实错误；chat 面目前无法触发压缩（`/compact` 命令只在 agent 面的 picker 出现，自动压缩只在 agent 执行完成边沿触发），因此最省事且不丢撤销入口的做法是跳过；将来 chat 面放开压缩，改为渲染 `CompactionDivider`。
    ```tsx
    <div key={m.id} data-message-role="assistant" className={styles.rowAssistant}>
      <div className={styles.stackAssistant}>
        <div className={styles.bubbleAssistant}>
          <MarkdownRenderer content={m.content} isUser={false} isStreaming={!!m.isStreaming} />
          {m.isStreaming && <span className={styles.cursor} aria-hidden="true">|</span>}
          {!m.isStreaming && (
            <div className={styles.actions}>
              <button type="button" className={styles.action}
                aria-label={t.chatMessageBubble.copyMessageTitle}
                title={copiedId === m.id ? t.chatMessageBubble.copiedTitle : t.chatMessageBubble.copyMessageTitle}
                onClick={() => { void handleCopy(m); }}>
                {/* 复制图标 svg aria-hidden */}
              </button>
              {props.onConvertToScript && (
                <button type="button" className={styles.action}
                  aria-label={t.chatMessageBubble.convertToScriptTitle}
                  title={t.chatMessageBubble.convertToScriptTitle}
                  onClick={() => props.onConvertToScript?.(m.content)}>
                  {/* 箭头图标 svg aria-hidden */}
                </button>
              )}
            </div>
          )}
        </div>
        <span className={styles.time}>{formatTimestamp(m.timestamp)}</span>
      </div>
    </div>
    ```
    （`rowAssistant` = `display:flex; justify-content:flex-start;`，`stackAssistant` = `max-width:92%;`，`bubbleAssistant` = `background:var(--card); border:1px solid var(--border); border-radius:16px; border-bottom-left-radius:4px; padding:10px 14px; font-size:14px; line-height:1.6; overflow-wrap:anywhere;`，`actions` 在 `bubbleAssistant` 内右上角 `position:absolute; top:6px; right:6px`，`bubbleAssistant` 需 `position:relative`，且 hover / `:focus-within` 才显示（`opacity:0` → `opacity:1`），并用 `padding-right:44px` 给按钮留位；按钮 28×28、圆角 9999px、`background:var(--card); border:1px solid var(--border)`。）
  - **复制**：`handleCopy(m)` → `const result = await copyToClipboard(m.content); if (result.success) { setCopiedId(m.id); setTimeout(() => setCopiedId(id => id === m.id ? null : id), 2000); }`；`copiedId` 是 `useState<string | null>(null)`；清理 timer 用 `useRef<ReturnType<typeof setTimeout> | null>` + unmount effect。
  - **转换脚本**：仅非流式渲染，回调 `props.onConvertToScript?.(m.content)`，来自 `VideoEditingInterface.tsx:2390` 已经传给 `VideoChatWindow` 的 `onConvertMessageToScript`（→ `handleConvertMessageToScript` → `convertToScript.openModal(content)`，`VideoEditingInterface.tsx:939-947`）——该 prop 第 1 轮起就是 dead 的，这里正好接上；同时 `VideoChatWindow.tsx:388-392` 已有的 `handleConvertMessageToScript` 包装直接传给 `ChatBubbleList`。
- **滚动**（`useBubbleScroll(isVisible, scrollCache)`，同文件内定义）：
  - `containerRef` 挂 `<div ref={containerRef} className={styles.list} data-chat-bubbles="">`（`flex:1; min-height:0; overflow-y:auto; padding:16px; display:flex; flex-direction:column; gap:16px;`）。
  - 与 `TimelineChatPanel.useVisibleScroll`（`TimelineChatPanel.tsx:168-212`）同语义：`snapshotRef` 初始 `scrollCache?.get() ?? { top: 0, follow: true }`；`isVisible=false` 时不写 `scrollTop`；`handleScroll` 用 `scrollHeight - scrollTop - clientHeight < 100` 判 `follow`；`useLayoutEffect` 在 `isVisible` 变 true 时恢复到 `follow ? maxTop : min(snapshot.top, maxTop)`；`messages` 变化后 `setTimeout(scrollToBottom, 100)`；有任意 `isStreaming` 消息时 `setInterval(scrollToBottom, 150)`；卸载时 `cacheRef.current?.set(snapshot)`。
  - 不引用 `TimelineChatPanel` 的 hooks（它是内部函数，未导出）。
- **可访问性**（评审 RV3-10）：容器**不加** `aria-label`（普通 `<div>` 上 `aria-label` 对辅助技术无效，且拿形态按钮文案当区域名语义不当）；不设 `role="log"` 以免与现有 `role=dialog` 内的 live region 语义冲突；不加新的 `role="tabpanel"`（外层 SessionPanels 已有）。容器以 `data-chat-bubbles=""` 供测试定位。
- **空态**：0 条消息不进 `ChatBubbleList`（外层已由 `AssistantWelcome` 兜住），因此组件内不需要空态分支；`messages.length === 0` 时直接渲染空容器也可以（防御性 `return null` 由外层保证不到达）。

### 2.2 AI 对话面流式解析纯模块 `sseTextStream.ts`（D-R2-02）

**新文件** `src/lib/video-editing-chat/sseTextStream.ts`（纯 TS，无 React、无 DOM，仅 TextDecoder —— Node 与浏览器均有）：

```ts
export interface SseTextParser {
  /** 追加一块字节，返回本块能解析出的 content 片段（可能为空数组）。 */
  push(chunk: Uint8Array): string[];
  /** 流结束时调用：flush decoder 的残余字节 + 处理余下的整行。 */
  flush(): string[];
  /** 已读到 `data: [DONE]`。 */
  readonly done: boolean;
}

export function createSseTextParser(): SseTextParser;

/**
 * 把 ReadableStreamDefaultReader 抽干成文本片段（评审 RV3-03 / RV3-07）。
 * onPieces 返回 false 表示调用方不再接收（scope 失效），立即停止并取消 reader；
 * 正常结束 / [DONE] / 取消三条路径都在 finally 里 void reader.cancel().catch(() => {})。
 */
export async function pumpSseText(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  onPieces: (pieces: string[]) => boolean | void,
): Promise<void>;
```

实现逐行：
1. `const decoder = new TextDecoder('utf-8');`（**只建一次**）；`let buffer = ''; let done = false;`
2. 内部 `parseLine(line: string): string | null`：
   - `const trimmed = line.trim();`
   - 空行、`trimmed.startsWith(':')`（`route.ts:127` 发的 `: stream-start`）→ `return null`；
   - `if (!trimmed.startsWith('data:')) return null;`
   - `const data = trimmed.slice(5).trimStart();`（兼容 `data: {...}` 与 `data:{...}`）
   - `if (data === '[DONE]') { done = true; return null; }`
   - `try { const parsed = JSON.parse(data) as { content?: unknown }; return typeof parsed.content === 'string' && parsed.content.length ? parsed.content : null; } catch { console.warn('[sseTextStream] 忽略无法解析的 SSE 行', data.slice(0, 80)); return null; }`
3. `push(chunk)`：`if (done) return []; buffer += decoder.decode(chunk, { stream: true });` 然后 `const lines = buffer.split('\n'); buffer = lines.pop() ?? '';`；对 `lines` 逐个 `parseLine`，非 null 收集返回；**循环内 `if (done) break;`**（评审 RV3-09：`[DONE]` 之后同块后续行不再解析）。
4. **`flush()`（评审 RV3-02 修正，不得 pop）**：`buffer += decoder.decode();` 若 `buffer` 非空——`const lines = buffer.split('\n'); buffer = '';` 对 `lines` 逐个 `parseLine` 收集返回（**不调用 `pop`**；最后一段可能是不带 `\n` 的 `data: {...}`，必须作为最后一行处理，否则静默丢最后一块内容，且与 AC-R2-04 矛盾）。`flush()` 不清 `done`。
5. 返回对象，`done` 用 getter：`get done() { return done; }`。
6. **`pumpSseText(reader, onPieces)` 逐行**：
   ```ts
   const parser = createSseTextParser();
   try {
     while (!parser.done) {
       const { done: streamDone, value } = await reader.read();
       if (streamDone) break;
       const pieces = parser.push(value);
       if (pieces.length === 0) continue;
       if (onPieces(pieces) === false) return; // scope 失效：交给 finally 取消
     }
     const tail = parser.flush();
     if (tail.length > 0) onPieces(tail);
   } finally {
     void reader.cancel().catch(() => {});
   }
   ```
   （`finally` 覆盖三条路径——正常读完、`[DONE]` 提前退出、`onPieces` 返回 false——评审 RV3-07：v3 只在 `!abandoned` 时 cancel，scope 失效后请求仍会白读完整段响应。）

**`VideoEditingInterface.handleSendChatMessage` 普通分支改为（逐行）**：
1. `let accumulated = ''; let abandoned = false;`
2. 读循环收敛为一次 `pumpSseText` 调用：
   ```ts
   await pumpSseText(reader, (pieces) => {
     accumulated += pieces.join('');
     const snapshot = [...messagesWithUser, { ...assistantMessage, content: accumulated, isStreaming: true }];
     if (!write(snapshot)) { abandoned = true; return false; }
     return true;
   });
   ```
3. 若 `abandoned` 直接 `return`（scope 已失效，不做后续写入；`finally` 仍会复位 busy）；reader 已在 `pumpSseText` 的 `finally` 中取消（评审 RV3-07）。
4. 完成写：`write([...messagesWithUser, { ...assistantMessage, content: accumulated, isStreaming: false }])`。
5. `catch (error)`：
   ```ts
   console.error('[VideoEditingInterface] 聊天消息发送失败:', error);
   showError(t.assistant.chatSendFailed);
   if (accumulated) {
     write([...messagesWithUser,
       { ...assistantMessage, content: accumulated, isStreaming: false }]);
   } else {
     write(messagesWithUser);
   }
   ```
   删掉 `activeConversation.messages.concat(...)` 整段（过期闭包），也删掉 `showError(\`聊天失败: ...\`)` 硬编码字符串。
6. `finally`：
   ```ts
   chatBusyRef.current = false;
   setChatLoadingSafe(false);
   ```
   `setChatLoadingSafe` = 对 `setIsChatLoading` 加组件挂载守卫的包装（新增 `const mountedRef = useRef(true); useEffect(() => { mountedRef.current = true; return () => { mountedRef.current = false; }; }, []);`，`const setChatLoadingSafe = useCallback((v: boolean) => { if (mountedRef.current) setIsChatLoading(v); }, []);`）。**不再**用 `sessions.isScopeValid(scope)` 包住 `setIsChatLoading(false)`——loading 是 UI 状态，与会话写权限无关；scope 失效时后续 `write` 自己会返回 false。
7. `useCallback` 依赖数组：`agent.agentMode` 等不变；新增 `t`（`t.assistant.chatSendFailed`）——需确认 `t` 在 deps 中（`showError` 已在，`t` 加在 `showError` 旁）。
8. 不改 `agent.agentMode` 分支、不改 `chatBusyRef` 的置位/复位时机、不改 `write` 闭包。

### 2.3 AI 对话面禁用文档附件（D-R2-03）

`VideoChatWindow.tsx:264-265`：
```ts
const documentsEnabled = resolvedAgentMode
  && toolkitCaps?.documents.enabled === true
  && toolkitCaps?.documents.available === true;
```
- `resolvedAgentMode` 已存在（`VideoChatWindow.tsx:160`，`surface === 'agent'`）。
- `uploadSelectedDocument` 回调顶部加一行 `if (!resolvedAgentMode) return;`（防程序化触发绕过 disabled 按钮），并把它加进 deps。
- chat 面 `upload.enabled === false` → `AgentComposer.tsx:113` 的按钮 `disabled`，title 自动落到 `t.agentToolkit.attachDisabled`（`AgentComposer.tsx:115-116` 已有分支），不改 `AgentComposer`。
- 不删除 `upload` prop 结构、不改 `documentRefMessage`。
- **更正（评审 RV3-01）**：v3 原文此处写「不改 `/api/video-editing-chat` route」，与第 2 轮 D-R2-02 自相矛盾——`src/app/api/video-editing-chat/route.ts:148` 的 `new TextDecoder().decode(value)` 每块新建、无 `{ stream: true }`，同样会把跨块 UTF-8 字节解成 U+FFFD；它属于 Next.js 前端应用路由（`src/` 内），不是 FastAPI 后端。本轮改为按 §2.6 修该 route 的解码。

### 2.6 服务端 SSE 转发解码修复（D-R2-07，评审 RV3-01 新增）

**文件**：`src/app/api/video-editing-chat/route.ts`（`:148`）。现状（实读）：

```ts
buffer += new TextDecoder().decode(value);   // 每块新建 decoder，且无 { stream: true }
```

**问题**：客户端（§2.2）与上游 LLM 之间还有这一跳。上游 OpenAI 兼容 SSE 的 UTF-8 字节一旦在 3 字节汉字中间被 TCP 分片，`decode(value)` 就把不完整序列解为 U+FFFD 并**立刻** `JSON.stringify({ content })` 转发给浏览器——客户端拿到的是已经坏掉的字符，解析器再完美也无法恢复。D-R2-02 的 6 条缺陷里 ①「每块新建 decoder 且未 `{ stream: true }`」在服务端同样成立。

**改法（逐行）**：
1. `start(controller)` 内：`const decoder = new TextDecoder('utf-8');` 提到 `while (true)` 之前（只建一次）。
2. 循环内 `buffer += decoder.decode(value, { stream: true });`。
3. `if (done)` 分支（`:142`）里：先 `buffer += decoder.decode();` 冲刷残余字节；若 `buffer.trim()` 非空，按 §2.2 同一 `parseLine` 逻辑处理剩余整行（不得丢弃）。
4. `data:` 前缀判断由 `trimmedLine.startsWith('data: ')` 放宽为 `trimmedLine.startsWith('data:')` + `slice(5).trimStart()`，与客户端的宽松匹配一致（上游有发 `data:{...}` 无空格的实现）。
5. 其余（`: stream-start` 心跳、`[DONE]` 原样转发、`{ content }` 包装、日志、响应头）**不变**，REST/SSE 契约不变。

**回归测试**：新增 `src/app/api/video-editing-chat/__tests__/route.sse.test.ts`（`import { POST }` + mock `globalThis.fetch` 返回分片的 `ReadableStream`，沿用 `src/app/api/video-editing-agent/compact/__tests__/route.test.ts` 的写法）：把含 `"你好"` 的 `data: {"choices":[{"delta":{"content":"你"}}]}` 行按字节拆成跨块流（将 `你` 的 3 个 UTF-8 字节拆到两块）→ 读 `POST` 返回的响应文本，断言转发出的 `data: {"content":"你"}` 中含 `你` 且**不含** U+FFFD；并断言最后一行无 `\n` 结尾时也不丢。不改 `next.config` / 测试环境。

### 2.4 参考图细节（D-R2-04）

1. **欢迎页品牌标**：`AssistantWelcome.tsx:30-31` `width={24} height={24}` → `width={48} height={48}`；`AssistantWelcome.module.css:6` `.mark{width:24px;height:24px}` → `48px/48px`；`AssistantWelcome.module.css:9` `.title{font-size:28px;line-height:36px}` → `30px/38px`，`:27` compact 的 `22px/28px` → `24px/30px`。理由：浮窗宽 `clamp(360px, 32%, 520px)`（`video-editing.css:1357`），参考图是 1870px 整页（品牌标 ≈72px、标题 ≈44px），按 ~0.65 比例取 48/30，不照搬整页尺寸。`AssistantWelcome.test.tsx` 现有断言只查 accessible name 与 h2 文案，不受尺寸影响。
2. **chat 面 Enter 提示行**：`AgentComposer.tsx` 在 `<form className={styles.card} …>…</form>` 之后、`</div>`（`.composer`）之前新增：
   ```tsx
   {!mode.agentMode && <p className={styles.enterHint}>{t.aiChat.enterToSendHint}</p>}
   ```
   `AgentComposer.module.css` 新增 `.enterHint{ margin-top:6px; text-align:center; color:var(--muted-foreground); font-size:12px; line-height:16px; }`。`t.aiChat.enterToSendHint` 已在 `ChatWindow.tsx:422` 渲染（活键），新增渲染点不抬高死键计数。
3. **不做「会话标题 + 条数·时间」顶栏**：参考图 1 是整页布局，其右侧顶部标题条在本产品里已有两处对应（`agent-chat-panel-header` 的标题/上下文行与 `ConversationTabs` 的会话页签，且 `AgentChatDock.test.tsx:66-71` 锚定 `data-dock-context`）。再加第三层标题会挤占 52px header 并破坏既有断言。**取舍记录在案，不做。**

### 2.5 测试基线同步（D-R2-05 / D-R2-06）

1. **i18n 死键台账（D-R2-05）**：
   - 实跑结论：`scanDeadKeys().length === 113`，`baseline.keys.length === 124`，stale 11 条，全部是 `scriptGenerationModal.integrations.field.*`（候选 12 个键：`accessKey/accessKeys/accessToken/apiKeys/appId/appKey/customModel/customProfile/defaultModel/historyUnknown/resourceId/ttsResourceId` 中的 11 条，**以 vitest 失败输出列出的 11 条为准**）。
   - 改法：`src/lib/__tests__/__fixtures__/i18n-dead-baseline.json` 从 `keys` 中删除这 11 条；`ceiling` 124 → 113；`measuredAt` 更新为本次同步日期；`dispositions`（5 条）**不动**（已确认与这 11 条无交集）。
   - `src/lib/__tests__/noDeadI18nKeys.test.ts:28` `const I18N_DEAD_CEILING = 124;` → `113`。
   - 扫描器（Node 与 `docs/plans/audit-261202-ui-coherence/scripts/scan_dead_i18n_keys.py`）的扫描规则**不改**（Python 端不读台账，只读 `i18n.ts` 与源码，同构性不受台账影响）。
   - 验证（评审 RV3-08）：`npx vitest run src/lib/__tests__/noDeadI18nKeys.test.ts --testTimeout=20000` 三条 `D1` 断言全绿（本轮实测：同步前默认超时 → 2 failed `expected 113 to be 124` + 11 条 stale + 1 failed `AC-D6` 5s 超时；单跑 `-t "AC-D6"` 1.75s 通过）；新增的 `t.assistant.chatSendFailed` 有渲染点（`VideoEditingInterface` 的 `catch`），不会成为新死键。
2. **任务栏 a11y 测试正则（D-R2-06）**：`src/components/__tests__/VerticalTaskbar.a11y.test.ts:74` 的 `const closeBlock = SRC.match(/<button[\s\S]*?className="tab-close"[\s\S]*?<\/button>/);` 改为 `const closeBlock = SRC.match(/<button[\s\S]*?className="tab-close[^"]*"[\s\S]*?<\/button>/);`。断言本身（`type="button"`、`aria-hidden="true"`）保留。不改 `VerticalTaskbar.tsx`。

---

## 3. 文件 / 模块变更计划（第 2 轮）

| 文件 | 动作 | 意图 |
|---|---|---|
| `src/components/video/components/VideoChatWindow/ChatBubbleList.tsx` | 新增 | AI 对话面气泡列表：右对齐用户气泡、左对齐助手卡片、复制 / 转换视频脚本、流式光标、自动跟随滚动（`useBubbleScroll`） |
| `src/components/video/components/VideoChatWindow/ChatBubbleList.module.css` | 新增 | 气泡样式（`--primary` / `--card` / `--border` / `--muted-foreground` token；`hover/focus-within` 显示操作按钮；reduced-motion 禁用过渡） |
| `src/components/video/components/VideoChatWindow/__tests__/ChatBubbleList.test.tsx` | 新增 | 气泡对齐、复制回调、转换脚本回调、流式光标、不渲染时间轴节点 |
| `src/lib/video-editing-chat/sseTextStream.ts` | 新增 | 纯函数 SSE 文本流解析：单 TextDecoder + `{stream:true}`、跨块行缓冲、`data:` / `[DONE]` / 注释行、`flush()`（不 pop 丢末行）；另导出纯异步 `pumpSseText(reader, onPieces)`（`finally` 内统一 `reader.cancel()`，评审 RV3-02/03/07/09） |
| `src/lib/video-editing-chat/__tests__/sseTextStream.test.ts` | 新增 | 多字节跨块、半行跨块、`[DONE]` 置 `done`（同块后续行不解析）、`: stream-start` 忽略、坏 JSON 不抛、`flush` 收尾（无换行末行不丢）；`pumpSseText` 用假 `ReadableStream` 测正常/`[DONE]`/`onPieces` 返回 false 三路径均 `cancel()`（AC-R2-07） |
| `src/components/video/components/VideoChatWindow/VideoChatWindow.tsx` | 修改 | `surface === 'chat'` 渲染 `ChatBubbleList`（agent 面 `TimelineChatPanel` 原样）；`documentsEnabled` 加 `resolvedAgentMode &&`；`uploadSelectedDocument` 加 `!resolvedAgentMode` 早退；`handleConvertMessageToScript` 传给 `ChatBubbleList` |
| `src/components/video/VideoEditingInterface.tsx` | 修改 | `/api/video-editing-chat` 分支改用 `pumpSseText(reader, onPieces)`（`write` 返回 false 时 `onPieces` 返回 false 中止并由 `pumpSseText` 取消 reader）；`catch` 用 `t.assistant.chatSendFailed` 与本次闭包的 `messagesWithUser` 回滚；`finally` 用挂载守卫的 `setChatLoadingSafe(false)` 复位；新增 `mountedRef` |
| `src/app/api/video-editing-chat/route.ts` | 修改（评审 RV3-01 新增） | 服务端转发解码修复（§2.6）：单 `TextDecoder` + `{ stream: true }`、`done` 分支 `decoder.decode()` 冲刷并处理残余行、`data:` 前缀宽松匹配；契约与响应头不变 |
| `src/app/api/video-editing-chat/__tests__/route.sse.test.ts` | 新增（评审 RV3-01 新增） | `POST` + mock 上游 `ReadableStream`：汉字跨块不产生 U+FFFD、无换行末行不丢、`[DONE]` 转发（AC-R2-13） |
| `src/components/video/components/VideoChatWindow/AgentComposer.tsx` | 修改 | chat 面（`!mode.agentMode`）卡片下方渲染 `t.aiChat.enterToSendHint` 提示行 |
| `src/components/video/components/VideoChatWindow/AgentComposer.module.css` | 修改 | 新增 `.enterHint`（12px 居中、`--muted-foreground`） |
| `src/components/video/components/VideoChatWindow/AssistantWelcome.tsx` | 修改 | 品牌标 `width/height` 24 → 48 |
| `src/components/video/components/VideoChatWindow/AssistantWelcome.module.css` | 修改 | `.mark` 24 → 48px；`.title` 28/36 → 30/38；compact `.title` 22/28 → 24/30 |
| `src/lib/i18n.ts` | 修改 | 顶层 `assistant` 新增 `chatSendFailed`（interface / en / zh-CN 三处）：`Failed to send. Please try again.` / `发送失败，请重试` |
| `src/lib/__tests__/__fixtures__/i18n-dead-baseline.json` | 修改 | 删除 11 条 stale 键，`ceiling` 124 → 113，`measuredAt` 更新日期 |
| `src/lib/__tests__/noDeadI18nKeys.test.ts` | 修改 | `I18N_DEAD_CEILING` 124 → 113 |
| `src/components/__tests__/VerticalTaskbar.a11y.test.ts` | 修改 | close-button 正则改 `className="tab-close[^"]*"` |
| `src/components/video/components/VideoChatWindow/__tests__/VideoChatWindow.surface.test.tsx` | 更新 | chat 面有消息 → 渲染气泡（`data-chat-bubbles`）而非时间轴；chat 面附件按钮 `disabled`；chat 面无 `[data-agent-composer-tools]`；Enter 提示行存在 |
| `src/components/video/__tests__/VideoEditingInterface.chatStream.test.ts` | 新增 | 源码断言：使用 `pumpSseText`（含 `createSseTextParser`）；`decoder.decode(value, { stream: true })` 在 `sseTextStream.ts`；无 `activeConversation.messages.concat(` 的错误回滚；`showError(t.assistant.chatSendFailed)`；`setIsChatLoading(false)` 不再被 `isScopeValid` 包住 |
| `src/components/video/components/AgentChatDock/__tests__/AgentChatDock.lifecycle.test.tsx` | 更新（仅编译映射） | `compileComponent(chatSource)` 映射新增 `'./ChatBubbleList': { __esModule: true, default: () => null }` |
| `src/components/video/components/VideoChatWindow/__tests__/AgentComposer.test.tsx` | 更新 | 新增 chat 面 Enter 提示行断言（可选，不破坏既有 6 条） |

> **不改**：`Voice/TTS`、后端任何文件、`src/components/chat/*`（独立 chat 任务）、`AgentChatDock.tsx`、`ConversationTabs.tsx`、`timeline/utils.ts`、`timeline/TimelineChatPanel.tsx`、`AgentMessageBubble.tsx`、`useComposer.ts`、`useVideoChatSessions.ts`、`videoChatSessionModel.ts`、`src/styles/globals.css`、`src/styles/video-editing.css`。

---

## 4. 接口设计（第 2 轮）

```ts
// src/components/video/components/VideoChatWindow/ChatBubbleList.tsx
import type { ChatMessage } from '@/types';

export interface ChatBubbleListProps {
  /** 当前会话的消息（已按会话排序，外层保证非空）。 */
  messages: ChatMessage[];
  /** 与 VideoChatWindow 的 isVisible 一致：false 时暂停自动滚动恢复。 */
  isVisible?: boolean;
  /** 助手消息卡片右上角「转换视频脚本」；缺省不渲染该按钮。 */
  onConvertToScript?: (content: string) => void;
  /** 与 TimelineChatPanel 同形，复用 viewCache.getScroll/setScroll。 */
  scrollCache?: {
    get(): { top: number; follow: boolean };
    set(snapshot: { top: number; follow: boolean }): void;
  };
}

// src/lib/video-editing-chat/sseTextStream.ts
export interface SseTextParser {
  push(chunk: Uint8Array): string[];
  flush(): string[];
  readonly done: boolean;
}
export function createSseTextParser(): SseTextParser;
/** 抽干 reader 并把片段交给 onPieces；返回 false 即停止；finally 统一 cancel（评审 RV3-03/07）。 */
export function pumpSseText(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  onPieces: (pieces: string[]) => boolean | void,
): Promise<void>;

// src/lib/i18n.ts（顶层 assistant 命名空间追加）
assistant: {
  // …v2 既有 surface / chatWelcome / agentWelcome / tools
  /** AI 对话面发送失败提示（/api/video-editing-chat 普通分支 catch）。 */
  chatSendFailed: string;
};
```

**数据流（AI 对话面发送）**：

```
useComposer.submit → onSendMessage(handleSendChatMessage)
  → 写入 user 消息（messagesWithUser）
  → POST /api/video-editing-chat (SSE)          // 契约不变：data:{"content": "..."} … data:[DONE]
  → 服务端 route.ts 单 TextDecoder + { stream: true } 跨块解码后再转发（§2.6，评审 RV3-01）
  → pumpSseText(reader, onPieces) → parser.push(chunk) → 片段累加 → write([...messagesWithUser, assistant])   // 每块一次，isStreaming:true
  → parser.done → flush()（不 pop）→ write(isStreaming:false)；finally 内 reader.cancel()（评审 RV3-02/07）
  → 失败：showError(t.assistant.chatSendFailed) + 用 messagesWithUser 回滚（保留已收到的 accumulated）
  → finally：chatBusyRef=false；setChatLoadingSafe(false)
```

**数据流（AI 对话面渲染）**：

```
VideoEditingInterface (surface=chat, activeConversation)
  → AgentChatDock (SessionPanels → ConversationTabs 过滤后的会话列表)
  → VideoChatWindow(surface='chat')
      ├─ AssistantSurfaceTabs（切换器，执行中禁用）
      ├─ messages.length === 0 → AssistantWelcome（48px mark + 30px title + 3 胶囊）
      └─ messages.length > 0  → ChatBubbleList（气泡；不挂 LiveProgressContext / SteerQueue / AgentBusyBar）
  → AgentComposer（无工具行 / 无附件；Enter 提示行）
```

---

## 5. 数据模型（第 2 轮）

无新增字段与无持久化改动：

- `ChatMessage`（`src/types/index.ts`）原样复用：`role: 'user' | 'assistant' | 'system'`、`content`、`timestamp`、`isStreaming`。`ChatBubbleList` 读 `role`、`content`、`timestamp`、`isStreaming` 四个字段，不新增 `metadata` 键。
- `Conversation` / `Conversation.surface` / `uiState.assistantSurface` 沿用第 1 轮定义，不改。
- 错误回滚仅写回 `messagesWithUser`（本次发送前已写入的数组），不产生新的消息 id 规则：user 消息 id 沿用 `msg-${crypto.randomUUID()}-user`，assistant 占位沿用 `msg-${Date.now()}-assistant`。
- 不新增 localStorage 键；`scrollCache` 仍是 `ConversationViewCache` 的内存 `Map`（`conversationViewCache.ts`）。

---

## 6. 测试与验收标准（第 2 轮）

| 编号 | 用例 | 断言 |
|---|---|---|
| AC-R2-01 | 组件 + CSS 源码（`ChatBubbleList.test.tsx`，评审 RV3-04） | **DOM 断言**：用户消息 `data-message-role="user"` 存在、助手消息 `data-message-role="assistant"` 存在；内容经 `MarkdownRenderer`（mock 后可见原文）；流式消息显示光标（`aria-hidden` 的 `|`）且不渲染操作按钮；非流式显示复制按钮（`aria-label=t.chatMessageBubble.copyMessageTitle`）与（传了回调时）转换脚本按钮（`aria-label=t.chatMessageBubble.convertToScriptTitle`）；压缩摘要消息（`role:'system'` + `metadata.type:'compaction'`，`isCompactionMessage` 为真）**不**渲染任何 `data-message-role` 行（RV3-06）。**CSS 源码断言**（读 `ChatBubbleList.module.css` 文本，不使用 `getComputedStyle`）：`.rowUser` 含 `justify-content: flex-end`、`.rowAssistant` 含 `justify-content: flex-start`、`.bubbleUser` 含 `var(--primary)`、`.actions` 含 `opacity: 0` 且存在 `:hover` / `:focus-within` 显示为 1 的规则 |
| AC-R2-02 | `ChatBubbleList.test.tsx` | 点击复制 → `copyToClipboard` 被调用且 2s 后恢复；点击转换脚本 → `onConvertToScript(content)` 被调用；无 `onConvertToScript` 时不渲染该按钮 |
| AC-R2-03 | `VideoChatWindow.surface.test.tsx`（更新，评审 RV3-05 / RV3-11） | `surface='chat'` + 有消息 → 渲染 `[data-chat-bubbles]` 且**不**存在 `.agent-chat-messages` 容器、不出现 `t.agentTimeline.userAuthor` 文本（原先写的 `[data-message-role]` 冲突不存在于全仓，已更正）；未传 `onConvertMessageToScript` 时 chat 面无 `t.chatMessageBubble.convertToScriptTitle` 按钮（RV3-05）；`surface='agent'` + 有消息 → 仍渲染 `TimelineChatPanel`；`surface='chat'` 时附件按钮 `disabled` 且 `title=t.agentToolkit.attachDisabled`；chat 面 `[data-agent-composer-tools]` 不存在；chat 面出现 `t.aiChat.enterToSendHint` 文本；agent 面无该提示行 |
| AC-R2-04 | `sseTextStream.test.ts`（评审 RV3-02 / RV3-09） | 一个 3 字节汉字拆成 3 个 chunk 仍还原；`data: {"content":"a"}\n` 一行被拆成两半跨块仍拼出 `a`；`[DONE]` 之后 `done===true`、`push` 不再返回内容、且同块内 `[DONE]` 之后的行不被解析；`: stream-start` 与空行被忽略；坏 JSON 不抛且不返回；`flush()` 吐出**无换行结尾**的最后一行 `data: {"content":"tail"}` → 返回 `['tail']`（**不得 pop 丢弃**） |
| AC-R2-05 | `sseTextStream.test.ts` | 分片输入与整块输入得到**完全一致**的片段拼接结果（逐字符相等）；单块含多条 `data:` 行按顺序返回 |
| AC-R2-06 | `VideoEditingInterface.chatStream.test.ts`（源码断言，评审 RV3-07） | 出现 `pumpSseText`（或 `createSseTextParser`）；不出现 `new TextDecoder().decode(value)`（无流式参数）与 `chunk.split('\n')`；不出现 ``showError(`聊天失败``；出现 `t.assistant.chatSendFailed`；不出现 `activeConversation.messages.concat(`；不出现 `if (sessions.isScopeValid(scope)) setIsChatLoading(false)`；出现 `reader.cancel()`（位于 `sseTextStream.ts` 的 `pumpSseText` `finally` 内，`VideoEditingInterface` 不再自己写 `parser.done && !abandoned` 条件取消） |
| AC-R2-07 | `sseTextStream.test.ts`（行为，**对纯异步 `pumpSseText` 用假 `ReadableStream` 测**；不挂载 `VideoEditingInterface`，评审 RV3-03） | 假 reader 分两块返回 `data: {"content":"你"}` / `data: {"content":"好"}` + `data: [DONE]` → `onPieces` 累积拼接结果 === `'你好'` 且只收到完成前的片段；`onPieces` 返回 `false`（scope 失效）后 `read` 不再被调用且 `reader.cancel()` 被调用（RV3-07）；正常结束与 `[DONE]` 两条路径也都调用 `reader.cancel()`（`finally` 保证） |
| AC-R2-08 | `AssistantWelcome.test.tsx` + 源码 | 品牌标 `width={48}` / `.mark` 48px；`.title` 30px（compact 24px）；标题/胶囊断言不变 |
| AC-R2-09 | i18n 三处同步 + 死键棘轮（评审 RV3-08） | `assistant.chatSendFailed` 在 `Translations` interface、`en`、`zh-CN` 三处存在且值非空；`npx vitest run src/lib/__tests__/noDeadI18nKeys.test.ts --testTimeout=20000` 11/11 全绿：`scanDeadKeys().length === 113 === baseline.ceiling === I18N_DEAD_CEILING`、stale 为空、无新增死键。**注意**：本仓该文件在默认 5s 测试超时下只要整文件跑就会在既有 `AC-D6` 慢用例超时（实测 7283ms）——不要误判为死键回归，也不得为此改测试逻辑；验证时带 `--testTimeout=20000` |
| AC-R2-10 | 任务栏基线 | `npx vitest run src/components/__tests__/VerticalTaskbar.a11y.test.ts` 全绿；`VerticalTaskbar.noHorizontalScrollbar.test.ts` 仍绿（CSS 不改） |
| AC-R2-11 | 类型与构建 | `npm run type-check` 0 error；`npx vitest run` 相关套件全绿（`ChatBubbleList`、`sseTextStream`、`VideoChatWindow.surface`、`AgentComposer`、`AgentChatDock.lifecycle`、`VideoEditingInterface.surface`、`VideoEditingInterface.chatStream`、`video-editing-chat/route.sse`、`useComposer`、`AssistantWelcome`、`AssistantSurfaceTabs`、`noDeadI18nKeys`（带 `--testTimeout=20000`）、`VerticalTaskbar.*`）；`npm run lint` 无新增 error |
| AC-R2-12 | 实机走查（`npm run dev` 浅/深主题） | AI 对话面：发一条消息 → 右侧蓝底气泡 + 左侧助手卡片（Markdown 正常渲染、复制可用、无撤销按钮）；Agent 面：发一条消息 → 时间轴节点照旧、工具卡/撤销正常；chat 面无附件按钮、有 Enter 提示；切面期间执行中切换按钮禁用；左侧 48px 栏无横向灰条；浅/深主题均正常 |
| AC-R2-13 | `src/app/api/video-editing-chat/__tests__/route.sse.test.ts`（新增，评审 RV3-01） | mock 上游 `fetch` 返回把 `你` 的 UTF-8 字节拆到两块的 `ReadableStream` → `POST` 返回的 SSE 文本里 `data: {"content":"你"}` 原样正确、**不含** U+FFFD；最后一行无 `\n` 结尾时不丢；`: stream-start` 仍转发；`[DONE]` 仍转发 |

---

## 7. 风险与缓解（第 2 轮）

| 风险 | 影响 | 缓解 |
|---|---|---|
| `ChatBubbleList` 的 hover 操作按钮在触屏/键盘不可达 | 复制 / 转换脚本无法操作 | 按钮 `:focus-within` 同样显示（`.bubbleAssistant:hover .actions, .bubbleAssistant:focus-within .actions { opacity:1 }`），且 DOM 中始终存在（仅视觉隐藏），可 Tab 聚焦 |
| `ChatBubbleList` 替换 `TimelineChatPanel` 后丢自动滚动 / 阅读位置 | 体验回归 | `useBubbleScroll` 语义逐条对照 `TimelineChatPanel.useVisibleScroll`（`TimelineChatPanel.tsx:168-212`），复用同一 `scrollCache`（`viewCache.getScroll/setScroll`）；AC-R2-01/AC-R2-12 覆盖 |
| `AgentChatDock.lifecycle.test.tsx` 编译 `VideoChatWindow` 时新增 import 未映射 | 测试抛 `unmapped import ./ChatBubbleList` | 在 §3 表列出该项，实现时同步补映射（与第 1 轮 `./AssistantWelcome` 同类） |
| 改动 `VideoEditingInterface` 普通分支破坏 Agent 分支或 `handleSendChatMessage` 的 `useCallback` 依赖 | 类型错误 / 回归 | 只改 `agent.agentMode === false` 之后的代码块；`deps` 只追加 `t`；`VideoEditingInterface.surface.test.ts` 既有 5 条必须保持绿 |
| `setChatLoadingSafe(false)` 在组件卸载后仍执行导致 React 警告 | 控制台噪声 | 用 `mountedRef` 守卫（`useEffect` 卸载置 false，挂载置 true，兼容 StrictMode 双挂载） |
| 删除 11 条 i18n 台账键时误删仍在 `keys` 但实测仍在死的键 | `noDeadI18nKeys` 仍红 | 以 `npx vitest run src/lib/__tests__/noDeadI18nKeys.test.ts --testTimeout=20000` 的 stale 输出逐条删，不按记忆删；删完立即复跑三条 D1 断言。默认 5s 超时下 `AC-D6` 慢用例（7283ms）会报 `Test timed out`，属既有噪声，不得当作死键回归 |
| 把 `[[doc:]]` 禁用在 chat 面后，用户仍可通过粘贴文本带上该前缀 | 模型看到噪声文本 | 这是用户输入的自负，不做过滤（避免吞用户文本）；只保证 UI 不再生成 |
| `ChatBubbleList` 用 `formatTimestamp`（`toLocaleTimeString`）在不同 locale 下格式不同 | 快照断言不稳 | 测试按 `data-message-role` 与按钮可访问名断言，不对时间文本做硬编码断言 |
| 改动 `AssistantWelcome` 尺寸影响 compact 浮窗（高度 < 420px） | 空态溢出 | 保留 compact 分支（`gap/padding` 压缩），640 以下标题 24px；`overflow-y:auto` 已在 `.root` 上 |

---

## 8. 第 2 轮实施顺序（给实现节点）

1. 先写失败测试：`sseTextStream.test.ts`、`ChatBubbleList.test.tsx`、`VideoChatWindow.surface.test.tsx` 新断言、`VideoEditingInterface.chatStream.test.ts`。
2. 实现 `sseTextStream.ts`（含 `pumpSseText`）→ 改 `VideoEditingInterface.handleSendChatMessage` 普通分支 → 修 `src/app/api/video-editing-chat/route.ts` 解码（§2.6）→ 复跑 `sseTextStream.test.ts`、`route.sse.test.ts` 与 `VideoChatWindow.surface` 既有测试。
3. 实现 `ChatBubbleList.tsx` + `.module.css` → `VideoChatWindow` 三分岔接线 → 补 `AgentChatDock.lifecycle.test.tsx` 映射。
4. `documentsEnabled` 加 `resolvedAgentMode &&` 与 `uploadSelectedDocument` 早退。
5. `AgentComposer` Enter 提示行 + `AssistantWelcome` 尺寸。
6. `i18n.ts` 三处新增 `assistant.chatSendFailed`。
7. 台账同步（`i18n-dead-baseline.json` + `I18N_DEAD_CEILING`）与 `VerticalTaskbar.a11y.test.ts` 正则。
8. 质量门：`npm run type-check`、`npx vitest run`（§6 AC-R2-11 列出的套件；`noDeadI18nKeys` 必须带 `--testTimeout=20000`）、`npm run lint`；实机走查 AC-R2-12。
9. 若实施中发现方案与源码不符，按第 1 轮惯例追加到本文件《实施过程发现的方案缺陷》并修正实现（不 silently 偏离）。

---

## 评审结论（第 2 轮：v3 → 评审版 v2）

**有条件通过**（评审版 v2 已把全部 P0/P1 逐条修入正文；下列条件在实施阶段必须兑现）。

### 已修复的 P0 / P1

- **P0 ×2**：
  - **RV3-01**：v3 只修客户端解码，服务端 `src/app/api/video-editing-chat/route.ts:148` 的 `new TextDecoder().decode(value)`（每块新建、无 `{ stream: true }`）会把跨块 UTF-8 汉字在服务端直接解成 U+FFFD 再转发——已新增 **§2.6**（D-R2-07）规定单 decoder + 流式解码 + `done` 分支冲刷 + `data:` 前缀宽松匹配；§3 表新增 `route.ts` 修改行与 `route.sse.test.ts` 新增行，并新增 **AC-R2-13**；§2.3 的「不改 route」矛盾句已删除。
  - **RV3-02**：`flush()` 伪码「同样 `pop` 后处理」会丢弃无换行结尾的最后一行，与 AC-R2-04 矛盾——已改为 `split('\n')` 后 `buffer = ''` 逐行处理（含未终止末行），不 `pop`。
- **P1 ×6**：
  - **RV3-03**：AC-R2-07 原要求挂载 `VideoEditingInterface`（全仓无此先例、2546 行且依赖整棵编辑器树），且引用了不存在的 `peek`——已抽出纯异步 `pumpSseText(reader, onPieces)` 到 `sseTextStream.ts`，AC-R2-07 改为对其用假 `ReadableStream` 做行为测试。
  - **RV3-04**：AC-R2-01 的 `justify-content` 断言在 jsdom 下读不到 CSS Modules——已拆成 DOM 断言 + `ChatBubbleList.module.css` 源码断言两条。
  - **RV3-05**：`onConvertToScript` 无条件传 `handleConvertMessageToScript` 会让未接该 prop 的调用方也渲染死按钮，与 AC-R2-02 矛盾——已改为按 `onConvertMessageToScript` 有无条件传递，并在 AC-R2-03 增补断言。
  - **RV3-06**：v3 称「`role === 'system'` 走助手气泡、与 `mapMessageToNodes` 一致」是事实错误（压缩摘要走 `kind: 'compaction'`）——已在 §2.1 与 AC-R2-01 写明 `isCompactionMessage(m)` 跳过并给出理由与将来路径。
  - **RV3-07**：`abandoned` 分支不取消 reader——已把 `reader.cancel()` 统一收进 `pumpSseText` 的 `finally`（三条路径全覆盖），AC-R2-06/07 同步。
  - **RV3-08**：AC-R2-09 原验证命令在本仓默认 5s 超时下实跑 3 红（2 D1 + 1 个既有慢用例 `AC-D6` 5s 超时）——已在 §2.5、AC-R2-09、AC-R2-11、§7 风险与 §8 步骤 2/8 统一写明 `--testTimeout=20000` 并注明该超时是既有噪声，不是死键回归。
- **P2 ×5**：RV3-09（`[DONE]` 置位后停止解析同块后续行）、RV3-10（去掉无 `role` div 上的 `aria-label`）、RV3-11（删除不存在的 `[data-message-role]` 冲突括注，改为 `.agent-chat-messages` 与 `userAuthor` 断言）、RV3-12（第 1 轮遗留行号 `AgentComposer.tsx:166-170 → :265-269` 与「品牌标 ≈72px、标题 ≈44px」措辞）、RV3-13（Python 扫描器不读台账，不纳入门禁）。均已就地修订或记录。

### 通过条件（实施节点必须逐条兑现）

1. **先写失败测试再改实现**：`sseTextStream.test.ts`、`ChatBubbleList.test.tsx`、`VideoChatWindow.surface.test.tsx` 新断言、`VideoEditingInterface.chatStream.test.ts`、`src/app/api/video-editing-chat/__tests__/route.sse.test.ts`；断言以本评审版 v2 的 §6 为准（AC-R2-01 拆 DOM + CSS 源码；AC-R2-07 对 `pumpSseText` 而非挂载 `VideoEditingInterface`；AC-R2-04 明确 `flush()` 不丢无换行末行）。
2. **客户端与服务端解码必须同一轮一起修**：`VideoEditingInterface` 改用 `pumpSseText` 的同一提交里，必须把 `src/app/api/video-editing-chat/route.ts` 的 `TextDecoder` 改成单实例 + `{ stream: true }` + `done` 分支 `decoder.decode()` 冲刷（§2.6）；只改客户端不算完成（AC-R2-13 必须绿）。
3. **`pumpSseText` 的 `finally` 必须是 reader 取消的唯一落点**：正常结束、`[DONE]` 提前退出、`onPieces` 返回 `false` 三条路径都 `void reader.cancel().catch(() => {})`；`VideoEditingInterface` 不再自己写 `parser.done && !abandoned` 条件取消。
4. **`ChatBubbleList` 必须跳过 `isCompactionMessage(m)`**，不得把压缩摘要当助手气泡渲染；且 `VideoChatWindow` 只在 `onConvertMessageToScript` 真有值时传 `onConvertToScript`（不得无条件传 `handleConvertMessageToScript`）。
5. **`ChatBubbleList.module.css` 的样式契约**：`.rowUser { justify-content: flex-end }`、`.rowAssistant { justify-content: flex-start }`、`.bubbleUser` 用 `var(--primary)` / `var(--primary-foreground)`、操作按钮 `opacity: 0` 且 `:hover` / `:focus-within` 时 `opacity: 1`、`@media (prefers-reduced-motion: reduce)` 禁用过渡。
6. **i18n 死键门禁带 `--testTimeout=20000`**：`npx vitest run src/lib/__tests__/noDeadI18nKeys.test.ts --testTimeout=20000` 11/11 全绿，`scanDeadKeys().length === 113 === baseline.ceiling === I18N_DEAD_CEILING`；不得因默认 5s 超时的既有 `AC-D6` 慢用例而改测试逻辑或改 `I18N_DEAD_CEILING` / 基线文件。
7. **不改 FastAPI 后端（`backend-services/`）、不加数据库字段、不改 REST/SSE 契约**（`route.ts` 的响应头、`: stream-start`、`[DONE]` 转发与 `{ content }` 包装保持原样）；`src/app/api/video-editing-chat/route.ts` 属于 `src/` 内 Next.js 应用路由，是本轮明确纳入修改的文件。
8. **质量门与实机走查**：`npm run type-check` 0 error、§6 AC-R2-11 列出的套件全绿（含 `route.sse.test.ts`、`VideoEditingInterface.chatStream.test.ts`）、`npm run lint` 无新增 error；AC-R2-12 的实机走查必须有截图/记录（浅/深主题各一次：AI 对话面气泡 + Agent 面时间轴 + chat 面无附件 + 左侧 48px 栏无横向灰条）。

---

## 实施过程发现的方案缺陷（第 2 轮）

实施第 2 轮方案（评审版 v2）时逐条对照源码，发现以下方案未覆盖或以 jsdom 环境不可行的事实（均已按「实际正确做法」实现，未静默偏离）：

1. **`accumulated` / `assistantMessage` 必须提升到 `try` 之外**：§2.2 步骤 1-2 把 `let accumulated = ''; let abandoned = false;` 写在 `try` 内，但步骤 5 的 `catch` 需要读 `accumulated` 和 `assistantMessage` 来回滚并保留已流出内容——按原写法 tsc 报 `TS2304: Cannot find name 'accumulated'`。实现时把 `assistantMessageId` / `assistantMessage` / `accumulated` / `abandoned` 四个声明移到 `try` 之前（行为与方案完全一致，仅作用域改变）。`VideoEditingInterface.chatStream.test.ts` 与 `VideoChatWindow.surface.test.tsx` 均通过。
2. **CSS 源码断言不能放在 jsdom 测试文件里**：§3 表把 AC-R2-01 的 `ChatBubbleList.module.css` 源码断言放在 `ChatBubbleList.test.tsx`（默认 jsdom 环境），实测该环境 `import { readFileSync } from 'node:fs'` 被 Vite externalize 为浏览器桩（`No such built-in module: node:`），而 `?raw` 导入 `*.module.css` 又被 CSS Modules 插件接管拿到空对象——两条路都不可行。按本仓库对 CSS 的既有断言约定（`@vitest-environment node` + `readFileSync`），新增 `src/components/video/components/VideoChatWindow/__tests__/ChatBubbleList.cssContract.test.ts` 承载 AC-R2-01 的 CSS 源码断言与 AC-R2-08 的 `AssistantWelcome` 尺寸源码断言；`ChatBubbleList.test.tsx` 只保留 DOM 行为断言；`AssistantWelcome.test.tsx` 维持原 3 条（不破坏既有断言）。测试文件数量由 §3 表列的 1 个（`ChatBubbleList.test.tsx`）变为 2 个，覆盖的 AC 内容不变。
3. **`npm run type-check` / `npm run lint` 全局退出码在改动前就非零**：type-check 27 条错误全部在 `docs/diagnoses/*`（`Property 'at' does not exist`、缺模块）与 `src/components/skillrouter/__tests__/SkillRouterSettingsPanel.test.tsx`（`stale` 缺失）；lint 16 条 error 全部在本次未触碰的文件（`YouTubeSettingsPanel.tsx`、`AudioSearchModal.tsx`、`ImageSearchModal.tsx`、`VideoSearchModal.tsx`、`WatermarkRemovalModal.tsx`、`scriptSegmentAssociation.test.tsx`、`i18n.ts:2007/2031` 的空类型块——最后两条在 HEAD 版本就存在，本次对 `i18n.ts` 只加了 3 行 `chatSendFailed`，远离该行号）。对本次触碰路径过滤后 tsc 0 条、lint 0 条 error。方案通过条件 8 的「type-check 0 error」按「无新增 error」兑现。
4. **AC-R2-12 实机走查未在本实现节点执行**：需要 Electron 桌面端 + 本地 FastAPI 后端 + 真实 LLM key 才能打通「AI 对话面发一条消息」「切 Agent 面发一条消息」的完整链路，本终端环境无法拉起完整应用。代码层与组件层的所有 AC-R2-01~11、AC-R2-13 已由自动化测试覆盖，AC-R2-12 留给人工桌面端走查补做（与第 1 轮 C-7 同一惯例）。

---

## 评审节点修复记录（Subtask #3 终审）

逐项复核 diff（覆盖度 / 回归风险 / 命名与样式）后，发现 1 处与评审要求（RV3-09「`[DONE]` 置位后立即停止处理同块后续行」）不一致的边缘情况并当场修复：

- **`sseTextStream.ts` 的 `flush()` 未检查 `done`**：当一块数据末尾是不带 `\n` 的未终止末行、且同一块中此前已经出现 `data: [DONE]` 时，`push` 虽然按 RV3-09 跳过了 `[DONE]` 之后的整行（仍留在 `buffer`），但其后 `flush()` 会把这行残留内容重新解析并返回一个片段——等于 `[DONE]` 之后的内容仍被交给调用方。修复：`flush()` 入口加 `if (done) return [];`；新增回归用例「[DONE] 之后同块残留的无换行末行也不被 flush 解析」（`sseTextStream.test.ts`，12 用例全绿）。
- **清理无意义改动**：`__tests__/AssistantWelcome.test.tsx` 仅多出一个空行、不属于第 2 轮变更表任何一项，已 `git checkout` 还原（该文件维持 HEAD 版本）。
- 其余复核结论（无需改）：`ChatBubbleList` 跳过 `isCompactionMessage` 与条件传 `onConvertToScript` 均与方案一致；`VideoChatWindow` 的 `documentsEnabled` / `uploadSelectedDocument` 早退、三分岔渲染均正确；`route.ts` 单 decoder + `{ stream: true }` + `done` 冲刷 + 宽松 `data:` 前缀符合 §2.6；`AgentComposer` chat 面 Enter 提示行、`AssistantWelcome` 48px/30px 尺寸、i18n 三处 `chatSendFailed`、台账 113 同步、`VerticalTaskbar.a11y` 正则均符合方案；`assistantSurface` 持久化与 `hasStateChanged` 覆盖已在 `VideoEditingInterface` 就位。
