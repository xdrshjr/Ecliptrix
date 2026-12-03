# 审计 261202 · 交互契约收口（第 5 轮 / 共 5 轮）

> 上游需求：`docs/reqs/261202/ecliptrix-audit-20261202-212630.md`（22 条结论：P0 1 / P1 5 / P2 8 / P3 8）
> 前序设计：`audit-261202-remediation`（v2）→ `audit-261202-residual-hardening`（v2）→ `audit-261202-time-dialect-closure`（v2）→ `audit-261202-ui-coherence`（v2）
> 已落地提交：`ffa9f09f` / `0bb9ba50` / `9ae125b4` / `2b8ab664`
> 本文档版本：**v2**（节点 #1 评审后修订；v1 的核心结论有三处被实测证伪，见 `## 评审记录`）
> 本轮范围：**只出设计，不改源码，不提交**

---

## 评审记录

评审对象：本文件 v1（445 行 / 28 238 字节）。评审基线：工作树 HEAD = `2b8ab664`，
`git status` 除 `.claude-index/{config,index}.md`（索引器自身刷新）外无改动。
评审方式：对 v1 每条事实断言重新打开源码与需求原文核对，**不采信 v1 自述**。

结论先讲：v1 的**方法论**（「控件在 ≠ 契约兑现」+ 为每类补一条能红的判据）是对的，
但它的**四条残留清单错了三条**。`#12` 与 `#21` 在 `ffa9f09f` / `2b8ab664` 中已真正闭合，
v1 却把它们判成 PARTIAL，并据此设计了两个会**破坏现有正确实现**的工作包。
这不是文案瑕疵，是判据设计缺陷（与第 4 轮 P0-2「扫描器漏掉别名读取形态」同族）：
v1 用「搜一个字符串在不在」代替「打开调用链看行为在不在」。

### P0（必须在正文修正，已全部修正）

| ID | 问题 | 实测证据 | v1 若照做会怎样 |
|---|---|---|---|
| **P0-1** | v1 §0/§1/§2 与附录 A1 断言「`E` 处理器全仓 0 处」，据此把 `#12` 判 **PARTIAL** 并设计 WP-B 去「接线」。**该断言错误。** | `shortcutOwnership.ts:148-153` `BARE_LETTER_SHORTCUTS = { m, e: 'effect', t, s }`；`TimelinePanel.tsx:743-746` `case 'effect': e.preventDefault(); handleAddEffectRef.current()`；`:1087-1099` `handleAddEffect → onOpenEffects?.(id)`；`:1499` ref 赋值；`:1527` 同时接到工具栏 `onAddEffect`。即 `E` 与工具栏按钮走**同一个** handler。 | WP-B1 是重复实现已存在的功能；WP-B2（备选「移除 E」）会删掉一个**真实可用**的快捷键与 `effectsShortcut` 文案。两者都是净损失。 |
| **P0-2** | v1 §0/§1/§2 与附录 A2 断言 `#21` 的提示「无关闭控件、每次重渲染都在」，据此判 **PARTIAL** 并设计 WP-A 去造 `shouldShowScriptHint` + 指纹 + localStorage。**该断言错误。** | `TimelinePanel.tsx:194-211` 已有 `showScriptHint` 状态（`sessionStorage`，键含 projectId，按项目隔离）与 `dismissScriptHint()`；`:1560-1574` 已是 `role="status"` 容器 + 可见文字按钮「关闭提示/知道了」`{t.timeline.trackBar.dismissHint}`。且 `git log -S "dismissScriptHint"` 显示早在 `ffa9f09f` 就引入——v1 评审的 HEAD 里它一直存在。 | WP-A 会把「已可关闭」重写成「另一套可关闭」，并把刻意选择的 `sessionStorage`（按项目、会话级）换成 `localStorage`（全局永久）+ 脚本指纹，**改变已验收语义**；`shouldShowScriptHint` 纯函数化的收益不抵风险。 |
| **P0-3** | v1 的**主结论**（§0「仍有 4 条残留在控件已存在、契约未兑现」；§1 列举三种形态；§2.1 四行表）不成立。实测 22 条中 PARTIAL 只有 **1** 条（`#22`）。 | §2 表中 `#12` `#21` 的判定应为 FIXED（见 P0-1/P0-2）；`#5` 在 v1 表中本就写 FIXED（需求第 647 行只要求「空状态增加第二个明确路径」，已满足）。 | 整份文档的篇幅配比（WP-A~E 五包）与本轮真实工作量（1 个契约缺口 + 2 项品质修补）严重失配，属 over-engineered。 |
| **P0-4** | v1 §2 小计「FIXED 18 · PARTIAL 4」与 §2 表自相矛盾：表中 `#5` 标 **FIXED**，却被算进「PARTIAL 4（`#12` `#21` `#22` + `#5` 的一处命名副作用）」。账目对不上。 | 表内判定 vs 小计行，逐条比对；22 = 18 + 4 在算术上成立，但成员集合与表冲突。 | 后续轮次继承错误账目，无法判断真实进度。 |

**P0-1 / P0-2 的根因（比结论本身更值得记）。** v1 附录 A1 的复跑命令是
`findstr /s /n /c:"effectsShortcut" src\*.ts src\*.tsx`，期望「无 key 处理器」。
这条命令**必然**得出「无处理器」——因为注册点的字面量是 `e: 'effect'`，
根本不含 `effectsShortcut` 这个 i18n 键名。判据搜的是**文案键**，要证的是**行为**，
两者只在「写死字符串 tooltip」的实现里才重合。A2 同病：搜 `scriptNotOnTimeline`
只命中提示文案本身（`:1565`），关闭按钮在 `:1566-1572` 用的是另一个键 `dismissHint`。
教训：**「某字符串不在源码中」永远不能证明「某行为不存在」**，必须搜行为动词（`case 'effect'`、`dismissScriptHint`）。

### P1（必须在正文修正，已全部修正）

| ID | 问题 | 处理 |
|---|---|---|
| **P1-1** | WP-C 的判据只测**中间态**：`AC-C1/C2` 断言「点击时 `onUsePreset` 收到 prompt」。需求第 731 行的验收是「直接创建会话并**把该预设的提示词带入输入框**」——终态是输入框的 `value`。只测 `onUsePreset` 入参，`ChatInterface → ChatWindow` 的接力链（`ChatInterface.tsx:153-158` `setPendingPresetPrompt`；`ChatWindow.tsx:44-46` `setInputMessage(presetPrompt)`）被完全排除在判据之外，中间环节写错仍会绿。 | §3.1 新增 `AC-C4`：在 `ChatInterface` 层断言输入框 `value === creativeAssistantPrompt` 的值；并补登接力链为设计事实。 |
| **P1-2** | WP-C 的 i18n 变更清单要求新增 `dismiss` 键（「关闭按钮 `aria-label={t.common.dismiss}`」）。**`common.dismiss` 已存在**且不在死键台账中。 | 撤回 WP-A 后该键不再需要；§3.1 的 i18n 清单只保留 3 个确实不存在的键。新增同名键会破坏「一键一处声明」的既有约定。 |
| **P1-3** | v1 §3.3 第 3 点写「`onUsePreset` 的契约在类型上钉死：**签名改为** `(prompt: string) => void`（原本已是 `string`）」——自相矛盾，且实测已是该签名。 | §3.1 改为「签名不变，只补 JSDoc」，并把「不得改签名」写成约束（避免实施轮误改）。 |
| **P1-4** | WP-E 步骤 1 写「对目标命名空间逐个键做 `grep "<key>"`，命中数必须为 0」。**不可执行**：台账 `keys[]` 的 `key` 字段是**局部名**（实测首条 `{"key": "accessKey", "namespace": "scriptGenerationModal.integrations.field"}`），拿 `accessKey` 这种通用词去 grep 必然大量误命中，「命中数 0」这条判据永远无法通过，或迫使实施者放宽判据而误删活键。 | §3.3 改为按**全路径** `t.<namespace>.<key>` 复核 + 复用扫描器 D3 别名识别（`const x = t.a.b; x[k]`），并明确禁止用局部名 grep。 |
| **P1-5** | WP-D 写「复用既有 `uniquifyName(existing, base)` 工具（**若不存在则**在 `projectName.ts` 新增）」，而 §4 表第 9 行直接写「新建」。实测 `uniquifyName` 在 `VideoProjectListView.tsx` **0 命中**，全仓亦无。二义性会让实施轮先去搜一个不存在的工具。 | §3.2 统一为「新建」，并补 `existing` 的取值口径：必须用**未过滤的全量项目列表**，不能用搜索过滤后的列表，否则搜索态下创建示例项目会漏判重名。 |

### P2（已登记，不阻塞放行）

| ID | 观察 | 处置 |
|---|---|---|
| P2-1 | `scriptGenerationModal` 在 200 条死键中占 **95** 条（实测分布：`scriptGenerationModal` 95 / `materialsPanel` 24 / `videoCoverModal` 21 / `timeline` 19 / `videoPlayerPanel` 15 / `videoSearchModal` 7 / `common` 5 / `aiVideoScript` 4），确为最大宗——v1 该判断正确。但「脚本生成弹窗已重构为 workbench 之后无人读取」**未经实测**。 | 保留为候选目标，但要求以扫描器输出为准，不得按 v1 的假设批量删除。 |
| P2-2 | 附录 A 用 `findstr` 复跑。除 A1 判据本身错（P0-1）外，还须注意：`findstr` 在 cmd.exe 下对**中文**模式会静默返回无输出（本轮实测 `findstr /c:"可关闭"` 退出码 1，同文件用其它工具可命中），不能用它验证中文断言。 | 附录 A 重写：行为断言用标识符模式（ASCII），中文断言改用 `python -X utf8` 或编辑器检索。 |
| P2-3 | `AC-A5` 让「命中区 ≥ 24×24」用 CSS 类兜底——v1 自己在 R-8 承认 jsdom 的 `getBoundingClientRect` 恒为 0，则该断言测的是类名而非几何。 | 随 WP-A 撤回而消失；同类判据在 WP-F 只用结构断言，不再声称测了几何。 |
| P2-4 | `#10`（390 px 工具栏溢出）本轮未复测像素。 | 保留 v1 的处理：明确登记为**未复测**，不算 FIXED 加强。 |
| P2-5 | `type-check` 基线 27 条——本轮实测复跑确认 **27**，与 v1 附录一致。 | 保留；实施轮仍以「新增 = 0」判定。 |
| P2-6 | `sampleProjectName` 实测在 `i18n.ts` 中**不存在**（仅 `startFromSample` 三处：`:1202` 类型、`:5731` en、`:10466` zh），WP-D 需新增——v1 判断正确。 | 保留。 |
| P2-7 | 工作树当前有 `.claude-index/{config,index}.md` 两处未提交改动（索引器刷新，与本次任务无关）。第 4 轮 R-3 曾因索引刷新混入提交而返工。 | 登记提醒：本轮若最终提交，只 `git add` 特性文件，不得 `git add -A`。 |

### 对 v1 的自我撤回

**撤回 WP-A 与 WP-B 两个工作包。** 它们的立项前提（P0-1 / P0-2）不成立。
但保留其**判据意图**，收缩为不重复实现功能的**防回归测试**（v2 的 WP-F）：
`#12` 与 `#21` 现在的正确实现是**可以被下一轮改坏的**，而现有测试确实拦不住
（`TimelineToolbar.comingSoon.test.ts` 只断言 tooltip 文案，不断言注册点；
`TimelinePanel` 的提示没有专门测试）。这才是这两条真正残留的东西——
不是功能缺失，是**没有守卫**。

---

## 0. 一句话结论（v2 修订）

前四轮已把 22 条修到 **FIXED 21 / PARTIAL 1**。v1 认为「仍有 4 条控件在、契约未兑现」，
经实测复核该结论不成立：`#12` 的 `E` 键与 `#21` 的可关闭提示**都已真正实现**，
v1 的判据搜错了字符串因而误判。本轮真实工作只有三件：
**WP-C 修 `#22` 的最后一个契约缺口**（预设卡片把描述当提示词）、
**WP-D 修示例项目名复用按钮文案的品质问题**、
**WP-F 给 `#12`/`#21` 补上能红的防回归判据**（它们现在是「对但无守卫」），
外加 **WP-E** 把死文案键棘轮再压一档。工时从 v1 的隐含规模收敛到 **1.5 人日**。

---

## 1. 概述

Ecliptrix 是单用户 Electron 桌面视频编辑器（Next.js 15 渲染进程 + 本地 FastAPI + SQLite）。
`docs/reqs/261202` 是一份在真机上跑出来的 22 条审计报告。四轮修复的轨迹是：

| 轮次 | 提交 | 收口的东西 |
|---|---|---|
| 1 | `ffa9f09f` | 22 条主体（自愈、回收站、命中区、空项目语义、设置检索），含 `#21` 的可关闭提示与 `E` 键接线 |
| 2 | `0bb9ba50` | 时间契约产侧统一 UTC+Z、`apiTime` 唯一出口 |
| 3 | `9ae125b4` | 后端产时形式清零、两级源码棘轮、11 处 locale 时间方言 |
| 4 | `2b8ab664` | 时长双口径按来源分流、转场可见角标、死文案键向下棘轮 |

四轮下来还剩什么？v1 的答案是「四种『渲染了错的东西』」。实测答案是：
**只剩一种**——`#22` 把预设的**描述文案**当成了**提示词**传给输入框
（`ChatWindow.tsx:281` / `:296`）。这是唯一一个用户点下去、拿到的东西与承诺不符的地方。

另外两类东西不是「契约未兑现」，但同样是缺陷，本轮一并处理：

1. **品质问题**：示例项目的名字直接复用了按钮文案（`VideoProjectListView.tsx:237`
   取 `t.videoProjects.startFromSample`，值是「从示例项目开始」），于是项目列表里
   出现一个叫「从示例项目开始」的项目。需求第 647 行只要求「空状态增加第二个明确路径」，
   没规定名字——所以这**不是**审计条目未闭合，而是一个新发现的、用户可见的命名缺陷。
2. **无守卫**：`#12` 的 `E` 键与 `#21` 的可关闭提示都实现对了，但**没有任何测试盯着它们**。
   现有 `TimelineToolbar.comingSoon.test.ts` 只断言 tooltip 里有 `effectsShortcut` 文案，
   不问这个键有没有处理器；`TimelinePanel` 的提示从未被测试过。下一次重构删掉
   `case 'effect'` 或那个关闭按钮，测试依然全绿——这正是 v1 想防的那种事故，
   而 v1 用错了方法（重写功能）去防它。

---

## 2. 前四轮复核（22 条判定，逐条取证）

复核方式：在当前工作树（HEAD = `2b8ab664`）上按文件与行号打开源码核对，
不采信前序文档自述。判定口径：**FIXED** = 需求方定义的验收标准可由源码直接证明满足；
**PARTIAL** = 主路径满足、但验收标准中至少一条不可满足。

| # | 严重度 | 主题 | 判定 | 本轮取证（文件:行号） |
|---|---|---|---|---|
| 1 | P0 | 失效 `selectedProjectId` 卡死 | FIXED | `Container.tsx:159-168` `onProjectUnavailable` 只清该字段；`VideoProjectListView.tsx:494-508` 错误分支带 `retryFetch` |
| 2 | P1 | 时间戳无时区被当本地 | FIXED | `app/utils/iso_time.py:14` `iso_utc()` 唯一出口；`video_project_service.py:172/186` |
| 3 | P1 | 打开即改写 `updated_at` | FIXED | `db_models.py:180` 独立 `last_opened_at`；`video_project_service.py:485` 只写它；`:376-380` 排序改依赖它 |
| 4 | P1 | 开发横幅遮挡任务栏标签 | FIXED | `globals.css:426-432` `.taskbar-tab` `min-width/height: 40px` |
| 5 | P1 | 新项目自带样板又提示「还没有脚本」 | FIXED | 样板只经 `handleStartFromSample`（`VideoProjectListView.tsx:232-250`）显式创建；`ScriptPanel.tsx:1670-1709` `hasSampleSegments` + `sampleBadge` + `clearSampleSegments`。**命名缺陷另计，见 WP-D** |
| 6 | P1 | 切语言后已渲染文案不跟随 | FIXED | 第 2 轮已把 toast 改为 `i18nKey`（`VideoProjectListView.tsx:141`） |
| 7 | P2 | 空状态两个同级主按钮 | FIXED | `VideoProjectListView.tsx:379` `demoteToolbarCreate` |
| 8 | P2 | 零结果无清除入口 | FIXED | `VideoProjectListView.tsx:433-434` `clearSearch` |
| 9 | P2 | 「最近打开」三重名 | FIXED | `VideoProjectListView.tsx:447/452` 排序控件带 `sortLabel` 前缀 |
| 10 | P2 | 390 px 工具栏溢出 | FIXED（前轮，未复测） | 第 1 轮改弹性宽度；本轮未复测像素，见 §8 R-4 |
| 11 | P2 | 设置 17 分类无检索 | FIXED | `SettingsSidebar.tsx:243` 搜索框；`:59` `Ctrl+K` |
| 12 | P2 | 转场以可用按钮出现 | **FIXED**（v1 误判 PARTIAL） | 需求第 467 行的两条验收**均成立**：①转场 `disabled` + `comingSoon` + 可见角标（`TimelineToolbar.tsx:346-360`，`:355-359` 已删 `shortcut`）；②「按 `E` 触发可用功能」成立——`E` 独占特效且真的有效：`shortcutOwnership.ts:150` `e: 'effect'` → `TimelinePanel.tsx:743-746` `case 'effect'` → `:1087-1099` `handleAddEffect` → `onOpenEffects?.(id)`。需求第 463 行「与特效共享 E 加剧混淆」亦已消除 |
| 13 | P2 | 删除不可撤销、无回收站 | FIXED | `ProjectSidebar.tsx:129-134` 回收站；`ProjectCard.tsx:92/187-191` 恢复动作；后端 `app/services/trash_purge.py` |
| 14 | P2 | 列表与编辑器时间格式不一 | FIXED | 第 2 轮编辑器顶栏改带日期绝对时间（`EditorTopBar.tsx:165` → `SaveStatusIndicator`） |
| 15 | P3 | 搜索框无无障碍名 | FIXED | `VideoProjectListView.tsx:414` `aria-label={t.videoProjects.search}` |
| 16 | P3 | 账号菜单暴露 `gate-disabled` | FIXED | `AccountMenu.tsx:119-140` 改用 `t.auth.gateDisabled.*` 并带 DEV 徽标 |
| 17 | P3 | 命中区 < 24 px | FIXED | `ProjectSidebar.tsx:169-172` `p-[5px] -m-[5px]`（14→24）；任务栏见 `#4` |
| 18 | P3 | 「保存中/已保存/未修改」三态并存 | FIXED | `SaveStatusIndicator.tsx:43`：`idle` 不再渲染「未修改」 |
| 19 | P3 | 空状态无 AI 入口 | FIXED | `ProjectEmptyState.tsx:85`「从示例项目开始」 |
| 20 | P3 | 「分类」一屏两次 | FIXED | `ProjectSidebar.tsx:66-78` 无分类时默认收起 |
| 21 | P3 | 片段时长 vs 时间轴时长同名 | **FIXED**（v1 误判 PARTIAL） | 需求第 697 行「出现**一次可关闭的**引导提示」**已成立**：`TimelinePanel.tsx:194-211` `showScriptHint` + `dismissScriptHint()`（`sessionStorage`，键含 projectId，按项目与会话隔离）；`:1560-1574` `role="status"` 容器 + 可见文字关闭按钮 `{t.timeline.trackBar.dismissHint}`（en「Dismiss」/ zh「知道了」）。时长双口径已于第 4 轮分流 |
| 22 | P3 | AI 对话空状态三个「开始」入口 | **PARTIAL** | 前半句已满足：`ChatInterface.tsx:153-158` `handleUsePreset` 会 `handleCreateConversation('chatbot')` 直接建会话。后半句「把该预设的**提示词**带入输入框」**不满足**：`ChatWindow.tsx:281`/`:296` 传的是 `creativeAssistantDesc`/`knowledgeAssistantDesc`，其值是介绍句（`i18n.ts:7410`「Assist with writing, brainstorming, and creative projects」/ `:12143`「协助写作、头脑风暴和创意项目」），而 `:292` 又把同一个 desc 渲染为卡片正文——输入框里只剩下这句话 |

**小计：FIXED 21 · PARTIAL 1（`#22`）。** 22 = 21 + 1，与表内逐行判定一致
（v1 的「18 + 4」在成员集合上自相矛盾，见 P0-4）。

### 2.1 唯一残留的形态

| 残留 | 控件在不在 | 文案在不在 | 测试绿不绿 | 缺的是什么 |
|---|---|---|---|---|
| `#22` | 在（两张卡片） | 在 | 绿 | **参数**：传的是 desc 不是 prompt |

v1 在同位置列的四行里，`#12`（缺行为）、`#21`（缺出口）两行实测**不缺**——
行为与出口都在。把它们留下来会误导实施轮去重写正确代码，已在 `## 评审记录`
P0-1/P0-2 撤回。`#5` 的「命名」问题真实存在，但它是新发现的品质缺陷而非契约未兑现，
单独落到 WP-D。

---

## 3. 技术设计

### 3.1 WP-C：`#22` 预设卡片传「提示词」而不是「描述」（唯一 P1 级契约缺口）

**现状。** `ChatWindow.tsx:281` / `:296`：

```tsx
onClick={() => onUsePreset(t.aiChat.welcomePage.creativeAssistantDesc)}
onClick={() => onUsePreset(t.aiChat.welcomePage.knowledgeAssistantDesc)}
```

`creativeAssistantDesc` = 「协助写作、头脑风暴和创意项目」。用户点「创意助手」，
输入框里出现的是这句介绍，得先整句删掉才能打字，冷启动门槛反而更高。

**界面路径（本审计条目必须整体满足，v1 漏了它）。** 点击后的两段接力都已存在：

| 环节 | 位置 | 行为 |
|---|---|---|
| 建会话 | `ChatInterface.tsx:153-158` | `handleCreateConversation('chatbot')`，**不自动发送**（`:150-152` 注释明确：自动发送会在用户改一个字之前就消耗额度） |
| 交接 | `ChatInterface.tsx:157` | `setPendingPresetPrompt(prompt)` → prop `presetPrompt`（`:510`） |
| 回填 | `ChatWindow.tsx:44-46` | `setInputMessage(presetPrompt)` + `onPresetConsumed?.()` |

所以本轮**只换传参**，不动这条链。

**设计。**

1. i18n 新增两个**提示词**键，与既有 desc 键并存（不删 desc——它还要渲染在卡片正文）：

   | 键 | en | zh |
   |---|---|---|
   | `aiChat.welcomePage.creativeAssistantPrompt` | `Help me brainstorm ideas for…` | `帮我围绕……做一次头脑风暴` |
   | `aiChat.welcomePage.knowledgeAssistantPrompt` | `Explain in depth how… works` | `详细解释一下……的原理` |

   两个语言 + 类型声明三处同步（沿用 `i18nDeadKeys` 台账口径）。实测这两个键
   **均不存在**（`i18n.ts` 中 `*Prompt` 0 命中），确需新增。

2. `ChatWindow` 改为 `onUsePreset(t.aiChat.welcomePage.creativeAssistantPrompt)` /
   `...knowledgeAssistantPrompt`。**描述文案继续渲染在卡片正文**（`:292` 不动），
   只有点击时传的值换成 prompt。

3. `onUsePreset` 的语义在 JSDoc 里钉死：**签名不变**，仍是
   `onUsePreset: (prompt: string) => void`（`ChatWindow.tsx:16` 实测已如此）。
   v1 写「签名改为」是错的，且实施轮若真去改签名会波及 `ChatInterface.tsx:509`
   的 `handleUsePreset` 与 `:153` 的 `useCallback` 类型——**禁止改签名**。
   只补一句注释：「传入的是可直接发送的提示词正文，不是卡片标题或描述」。
   （注意：`ChatWindow` 已经有一个 `presetPrompt?: string | null` prop（`:18`）
   用于外部注入，语义相同，命名一致即可，不要另造 prop。）

4. **判据（两段都要，缺一不可）**：

   - `ChatWindow.presets.test.tsx`（组件层，能红的那一半是 `not.toBe`）：
     - 点击创意卡片 → `onUsePreset` 收到 `creativeAssistantPrompt` 的**值**；
     - 该值 **`not.toBe(creativeAssistantDesc)` 的值**；
     - 知识卡片同理；
     - 卡片正文仍渲染 desc（防止「顺手把描述也改了」）。
   - `ChatInterface.presets.test.tsx`（**v1 缺失的终态判据**，P1-1）：
     点击创意卡片后，输入框的 `value` 等于 `creativeAssistantPrompt` 的值；
     并断言会话已被创建（需求第 731 行「直接创建会话」那一半）。

   只测组件层会漏掉接力链（`setPendingPresetPrompt` → `presetPrompt` → `setInputMessage`）
   上任何一处改错，而需求验收的正是这条链的**终点**。

### 3.2 WP-D：`#5` 示例项目的名字不得复用按钮文案（品质修补，P2）

**现状。** `VideoProjectListView.tsx:237` `name: t.videoProjects.startFromSample`。
`startFromSample` 的值是「从示例项目开始」/「Start from an example」——这是**按钮文案**
（同一个键还渲染在 `ProjectEmptyState.tsx:85`）。结果项目列表里出现一个名叫
「从示例项目开始」的项目，无法与用户自己的项目区分。

**定性（v2 修正）。** 需求第 647 行只要求「空状态增加第二个明确路径…两者视觉上主次分明」，
没有规定示例项目的名字。因此 `#5` 判 **FIXED**，本条**不是**审计条目未闭合，
而是新发现的用户可见命名缺陷，按 P2 处理——不要把它算进 PARTIAL 账目。

**设计。**

1. 新增 `videoProjects.sampleProjectName`：en `Sample project` / zh `示例项目`
   （实测不存在，需新增；同时补类型声明）。
2. 新增纯函数 `uniquifyName(existing, base)` 于
   `src/components/video/projects/projectName.ts`。**实测该函数全仓不存在**
   （`VideoProjectListView.tsx` 对 `uniquifyName`/`projectName` 均 0 命中），
   v1 的「复用既有…（若不存在则新增）」是二义表述，统一为**新建**。
3. `existing` 的取值口径必须写死：用**未过滤的全量项目列表**。
   若传搜索过滤后的列表，在搜索态下点「从示例项目开始」，被过滤掉的重名项目
   看不见，就会造出两个「示例项目」。
4. 示例段落的 `origin: 'sample'` 保持不变（`ScriptPanel.tsx:1670` 依赖它渲染
   `sampleBadge` 并挂 `clearSampleSegments`，`:1698-1709`）——**这是第 1 轮已经做对的部分，不得改动**。
5. 判据：`VideoProjectListView.sample.test.tsx` 断言创建请求体的 `name`
   **不等于** `t.videoProjects.startFromSample`，且等于 `sampleProjectName` 或带序号变体。

### 3.3 WP-E：死文案键棘轮再压一档（200 → 实测更低）

第 4 轮已建立 `noDeadI18nKeys.test.ts` + `__fixtures__/i18n-dead-baseline.json`。
本轮实测确认其自洽性：`I18N_DEAD_CEILING = 200`（test`:28`）、`baseline.ceiling = 200`、
`baseline.keys.length = 200`、`dispositions = 5`，且 test`:189-191` 三处互相钉死
（`baseline.ceiling === baseline.keys.length`、`scanDeadKeys().length === baseline.ceiling`、
`I18N_DEAD_CEILING === baseline.ceiling`）。

实测命名空间分布（前 8）：

| 命名空间 | 死键数 |
|---|---|
| `scriptGenerationModal` | 95 |
| `materialsPanel` | 24 |
| `videoCoverModal` | 21 |
| `timeline` | 19 |
| `videoPlayerPanel` | 15 |
| `videoSearchModal` | 7 |
| `common` | 5 |
| `aiVideoScript` | 4 |

`scriptGenerationModal` 确为最大宗，v1 的目标选择正确。

**做法（严格顺序，防止误删活键；v1 的步骤 1 因键名口径错误而不可执行，此处重写）**：

1. **禁止用 `keys[].key` 的局部名 grep。** 台账条目形如
   `{"key": "accessKey", "namespace": "scriptGenerationModal.integrations.field"}`，
   局部名多为 `accessKey` / `title` 这类通用词，直接 grep 必然误命中。
   必须用**全路径** `t.scriptGenerationModal.integrations.field.accessKey` 复核，
   并同时按扫描器的 **D3 别名规则**检查（`const x = t.a.b; x[k]` 读整个 `a.b` 子树，
   第 4 轮 P0-1 就是栽在这一形态上）。
2. 复核以扫描器输出为唯一事实来源：先跑
   `python -X utf8 docs/plans/audit-261202-ui-coherence/scripts/scan_dead_i18n_keys.py`，
   取本次实测的死键集合，**只处置其中 namespace 前缀命中的条目**。
   「脚本生成弹窗已重构后无人读取」是 v1 的假设，未实测，不得据此批量删除。
3. 若某键只被一个「存在性断言」测试引用（形如 `expect(t.x.y).toBeTruthy()`），
   按 `CLAUDE.md` 的口径这**不算覆盖**，可以删，且须同删该断言。
4. 删除后重跑扫描器，取实测值写入 `ceiling` 与台账 `keys`（`ceiling === keys.length` 必须自洽）。
5. **棘轮只降不升**：`ceiling` 新值必须 `< 200`，且本提交内不得有任何键被「加回」。
   **不在设计里写死新数字**——第 4 轮的教训 I-1 正是「spec 推演 225、实测 200」。

**方向性断言**（替代写死数字）：`ceiling < 200`、`ceiling === keys.length === I18N_DEAD_CEILING`
三者相等、Python 与 Node 两端输出长度相等、`workbench.segmentRefusals.notOnTimeline`
仍不在输出中（该键在 `dispositions` 中登记为 `live`，实测确认在册）。

### 3.4 WP-F：给 `#12` / `#21` 补上能红的守卫（v2 新增，替代 v1 的 WP-A/WP-B）

这两条**功能已对**，但没有测试盯着。删掉注册点或关闭按钮，现有测试依然全绿。
WP-F 只加守卫，**不改任何行为**——这是 v1 真正想要的东西，去掉它的错误前提后剩下来的部分。

**F1 · `E` 键守卫**（`src/components/video/timeline/__tests__/TimelineToolbar.shortcuts.test.ts`，新建）

结构断言（读源码，因为 jsdom 无法证明「按键真的打开了面板」）：

| 断言 | 能红的条件 |
|---|---|
| `shortcutOwnership.ts` 的 `BARE_LETTER_SHORTCUTS` 含 `e: 'effect'` | 有人删掉 `E` 的键位映射 |
| `TimelinePanel.tsx` 含 `case 'effect':` 且该分支调用 `handleAddEffectRef.current()` | 有人把 `effect` 短路成空操作 |
| `TimelinePanel.tsx` 含 `handleAddEffectRef.current = handleAddEffect;` | 有人忘了给 ref 赋值（`E` 变成静默空转） |
| `effects` 工具栏条目含 `t.timeline.shortcuts.effectsShortcut` | tooltip 与注册点脱钩 |
| `transitions` 条目含 `shortcut: undefined` 且 `comingSoon: true` 且 `disabled: true` | 转场重新借用 `E` |

最后三条与既有 `TimelineToolbar.comingSoon.test.ts` 有重叠，但**不得改写那个文件**
（第 4 轮放行条件 C2：只追加、不改写，它含 8 条既有断言）。新建文件是刻意的：
它断言的是**注册点**，那个文件断言的是**文案**。

**F2 · 可关闭提示守卫**（`src/components/video/timeline/__tests__/TimelinePanel.scriptHint.test.ts`，新建）

| 断言 | 能红的条件 |
|---|---|
| `TimelinePanel.tsx` 含 `dismissScriptHint` 的定义与 `onClick={() => dismissScriptHint()}` | 关闭按钮被拿掉（退回 v1 误以为的「常驻 span」） |
| 提示分支含 `role="status"` | 无障碍语义被删 |
| 提示分支含 `{t.timeline.trackBar.dismissHint}` | 关闭按钮的可见文字丢失 |
| 提示状态初始化读 `sessionStorage`，且键含 projectId | 退回全局永久关闭（改变已验收的「按项目、按会话」语义） |

**不做的事（明确写出来，防止实施轮扩大范围）：**

- 不引入 `shouldShowScriptHint` 纯函数、不做脚本指纹、不改 `localStorage`。
  现行「每项目每会话一次、关闭即不再提示」是 `:194-196` 注释里刻意声明的选择
  （「guidance, not a preference」）。加指纹会让提示在每次自动保存后按「首句变了」复活，
  这正是必须避免的骚扰（见 R-2，v1 的 R-2 把方向写反了）。
- 不给 `E` 加能力门。实测 `timeline/` 目录下 `capabil` **0 命中**，不存在
  `capabilities.effects` 这种东西；v1 §5.4 的 `registerIf(capabilities.effects === true …)`
  引用了不存在的符号。`handleAddEffect` 自己处理无选中情形（`:1087-1099` 走 `showWarning` 分支），
  不需要额外门禁。
- 不改 `effectsShortcut` 的值，不改 tooltip 渲染方式。tooltip 的 `(E)` 现在是**诚实的**，
  因为注册点存在。

---

## 4. 文件 / 模块变更计划（v2）

| # | 文件 | 动作 | 意图（一行） |
|---|---|---|---|
| 1 | `src/lib/i18n.ts` | 修改 | 新增 `creativeAssistantPrompt` / `knowledgeAssistantPrompt`（WP-C）+ `sampleProjectName`（WP-D），各 2 语言 + 类型声明；WP-E 删除经实测判死的键。**不新增 `dismiss`（已存在）** |
| 2 | `src/components/chat/ChatWindow.tsx` | 修改 | `:281` / `:296` 改传 `*Prompt` 键；`:292` 的 desc 渲染不动；`:16` 只补 JSDoc |
| 3 | `src/components/chat/__tests__/ChatWindow.presets.test.tsx` | 新建 | `onUsePreset` 收到 prompt 且 **`not.toBe(desc)`**；正文仍渲染 desc |
| 4 | `src/components/chat/__tests__/ChatInterface.presets.test.tsx` | 新建 | **v1 缺失**：点击后输入框 `value` 等于 prompt 值，且会话已创建 |
| 5 | `src/components/video/projects/projectName.ts` | 新建 | `uniquifyName(existing, base)` 纯函数（实测全仓不存在） |
| 6 | `src/components/video/projects/projectName.test.ts` | 新建 | 空列表→原名；重名→「示例项目 2」；重名三次→「示例项目 3」；空串/空白处理 |
| 7 | `src/components/video/projects/VideoProjectListView.tsx` | 修改 | `:237` 改 `sampleProjectName` + `uniquifyName`（`existing` 用未过滤全量列表） |
| 8 | `src/components/video/projects/__tests__/VideoProjectListView.sample.test.tsx` | 新建 | 创建体 `name !== startFromSample`；搜索态下仍能判重 |
| 9 | `src/components/video/timeline/__tests__/TimelineToolbar.shortcuts.test.ts` | 新建 | WP-F1：`E` 注册点三处联动断言 + 转场无 `E` |
| 10 | `src/components/video/timeline/__tests__/TimelinePanel.scriptHint.test.ts` | 新建 | WP-F2：关闭按钮、`role="status"`、`dismissHint`、`sessionStorage` 按项目隔离 |
| 11 | `src/lib/__tests__/__fixtures__/i18n-dead-baseline.json` | 修改 | `ceiling` 与 `keys` 同步降到实测值（只降不升） |
| 12 | `src/lib/__tests__/noDeadI18nKeys.test.ts` | 修改 | 仅允许调整 `I18N_DEAD_CEILING` 常量与基线引用；`:189-191` 三条互钉断言结构不变 |
| 13 | `docs/plans/audit-261202-interaction-contract-closure/acceptance.md` | 新建（节点 #2 产出） | 逐条验收记录、复跑数字、先红后绿双向证据 |
| 14 | `CLAUDE.md` | 修改（可选） | 若 WP-E 降低 `I18N_DEAD_CEILING`，同步该数字，避免文档与代码漂移 |

**不改动（v2 相对 v1 的收缩，逐条说明理由）：**

| 原计划文件 | v2 处置 | 理由 |
|---|---|---|
| `timeline/scriptHint.ts`（新建） | **取消** | 功能已存在（P0-2），纯函数化是重构而非修复，无用户可见收益 |
| `timeline/__tests__/scriptHint.test.ts` | **取消** | 同上；守卫改由 WP-F2 的源码级断言承担 |
| `timeline/useTimelineShortcuts.ts` | **取消** | v1 假设「若无则新建」；实测该 hook 不存在，且 `E` 已在 `shortcutOwnership.ts` + `TimelinePanel.tsx` 实现（P0-1） |
| `TimelineToolbar.tsx`（改 tooltip 逻辑） | **取消** | tooltip 现在与注册点一致，无缺陷可修 |

其余不动：`backend-services/**`（本轮无后端契约变更）、`desktop/**`、
`src/components/video/projects/ProjectCard.tsx`（回收站已验收）、
`src/components/video/components/SegmentCard/**`（第 4 轮 `durationSource` 已正确）。

---

## 5. 接口设计（v2）

本轮无 REST 变更。三处前端内部契约：

### 5.1 `projectName.ts`

```ts
/**
 * 返回一个在 existing 中不重复的名字。
 * base 已存在时依次尝试 `${base} 2`、`${base} 3`…（上限 99，超限返回 `${base} 100` 不再探测）。
 * 纯函数：不读 localStorage、不请求网络，便于单测。
 * existing 必须是**未过滤**的全量项目名列表——搜索态下传过滤后的列表会漏判重名。
 */
export function uniquifyName(existing: readonly string[], base: string): string;
```

### 5.2 `ChatWindow` props（签名不变，语义收紧）

```ts
/** 传入的是可直接发送的提示词正文，不是卡片标题或描述。 */
onUsePreset: (prompt: string) => void;
```

实测该签名已存在于 `ChatWindow.tsx:16`。**本轮不改签名**（P1-3）。

### 5.3 i18n 新增键（3 个，均实测不存在）

| 键 | en | zh | 渲染点 |
|---|---|---|---|
| `aiChat.welcomePage.creativeAssistantPrompt` | `Help me brainstorm ideas for…` | `帮我围绕……做一次头脑风暴` | `ChatWindow.tsx:281` 传参 |
| `aiChat.welcomePage.knowledgeAssistantPrompt` | `Explain in depth how… works` | `详细解释一下……的原理` | `ChatWindow.tsx:296` 传参 |
| `videoProjects.sampleProjectName` | `Sample project` | `示例项目` | `VideoProjectListView.tsx:237` 请求体 |

**v1 的 `dismiss` 键撤回**：`common.dismiss` 已存在（`i18n.ts:6035` en / `:10770` zh，
类型 `:663`），且不在死键台账 200 条内；WP-A 撤回后也无处使用（P1-2）。

注意：前两个键是**传参**而非直接渲染，扫描器可能判其为「无字面渲染点」。
若扫描器报死键，判据是**传参点存在**（`onUsePreset(t.aiChat.welcomePage.creativeAssistantPrompt)`），
不是「出现在 JSX 文本节点里」——这一点要在 `acceptance.md` 里写清楚，必要时按 `live` 登记。

---

## 6. 数据模型

无数据库 schema 变更。两处内存/本地形状：

| 形状 | 位置 | 说明 |
|---|---|---|
| `outgoing.name` | 创建项目请求体 | 由 `startFromSample` 改为 `sampleProjectName`（+可选序号）；`origin: 'sample'` 保持不变 |
| `ecliptrix-hint-dismissed:<projectId>:script-not-on-timeline` | `sessionStorage` | **既有实现，本轮不改**（`TimelinePanel.tsx:197`）：按项目、按会话的「已关闭」标记，值为 `'1'`。刻意不用 `localStorage`、不进 `system_settings`——理由见 `:194-196` 注释与 §3.4 |

**v1 §6 中的 `ScriptHintInput` 行与 `ecliptrix-script-hint-dismissed-v1` 键一并撤回**：
它们属于被撤回的 WP-A（P0-2）。现行键名不含 `-v1` 后缀，而是在键内嵌 projectId，
这是更强的隔离维度（按项目而非按产品版本）。

---

## 7. 测试与验收标准

### 7.1 先红后绿（强制）

每个 WP 必须先给出「未改源码时失败」的证据，再给「改完后通过」的证据。
第 4 轮用 `git stash push <文件>` 保留测试的做法继续沿用。

WP-F 的 5+4 条断言在**当前代码下应当全部为绿**（它们是守卫，不是新功能）。
这意味着「先红」不适用——改为**反向验证**：临时删掉 `case 'effect'` 那一行
（或 `dismissScriptHint` 的 `onClick`），确认对应断言变红，再恢复。
两条守卫各至少做一次这样的反向验证，并把结果写进 `acceptance.md`。
这是第 4 轮放行条件 C7「live 可反向失败」的同一条纪律。

### 7.2 逐条验收

| ID | 断言 | 判定方式 |
|---|---|---|
| `AC-C1` | 点击创意卡片传的是 prompt 值 | `ChatWindow.presets.test.tsx` |
| `AC-C2` | 该值**不等于** `creativeAssistantDesc` | 同上，`not.toBe` |
| `AC-C3` | 卡片正文仍渲染 desc | 同上（防止「顺手把描述也改了」） |
| `AC-C4` | 点击后**输入框 value** 等于 prompt 值，且会话已创建 | `ChatInterface.presets.test.tsx`（v1 缺失的终态判据） |
| `AC-C5` | `knowledge` 卡片同样传 prompt、同样 `not.toBe(desc)` | `ChatWindow.presets.test.tsx` |
| `AC-D1` | 示例项目名 ≠ `startFromSample` | `VideoProjectListView.sample.test.tsx` |
| `AC-D2` | 重名追加序号（`示例项目 2` / `示例项目 3`） | `projectName.test.ts` |
| `AC-D3` | `existing` 取未过滤全量列表：搜索态下仍能判重名 | `VideoProjectListView.sample.test.tsx` |
| `AC-D4` | 示例段落仍带 `origin: 'sample'` 且可清空 | 现有 `ScriptPanel` 用例保持绿（`hasSampleSegments` / `clearSampleSegments`） |
| `AC-F1` | `E` 三处联动存在：`e: 'effect'` + `case 'effect'` + ref 赋值；删任一处即红 | `TimelineToolbar.shortcuts.test.ts` + 反向验证 |
| `AC-F2` | 转场条目 `shortcut: undefined` + `comingSoon` + `disabled` | 同上 |
| `AC-F3` | 提示的关闭按钮、`role="status"`、`dismissHint`、`sessionStorage` 按项目隔离 | `TimelinePanel.scriptHint.test.ts` + 反向验证 |
| `AC-F4` | 既有 `TimelineToolbar.comingSoon.test.ts` 8 条断言**未被改写** | `git diff` 该文件为空 |
| `AC-E1` | `ceiling < 200` 且 `ceiling === keys.length === I18N_DEAD_CEILING` | `noDeadI18nKeys.test.ts` 的 `:189-191` 三条互钉 |
| `AC-E2` | Python 与 Node 扫描结果长度相等 | 两个脚本各跑一次比对 |
| `AC-E3` | `workbench.segmentRefusals.notOnTimeline` 仍不在死键输出中 | 扫描器输出检索（第 4 轮 C1 放行条件，不得回退；该键在 `dispositions` 中登记为 `live`） |

**v1 的 `AC-A1`~`AC-A5`、`AC-B1`~`AC-B4` 全部撤回**：它们验收的是被撤回的 WP-A/WP-B
（即「重新实现已有功能」），前提不成立（P0-1/P0-2）。

### 7.3 回归门（必须全跑，不得裁剪）

```bash
npx vitest run src/lib/__tests__                        # 含 noDeadI18nKeys / i18nKeysRemoved / i18nYolo
npx vitest run src/components/chat                      # 含本轮新增 presets 两个文件
npx vitest run src/components/video/timeline/__tests__  # 含 comingSoon（8 条既有）+ shortcuts + scriptHint
npx vitest run src/components/video/projects/__tests__  # 含 delete / restore / sample
npx vitest run src/components/video/components/SegmentCard
npm run type-check                                      # 以「新增错误 = 0」判定（基线 27，本轮实测确认）
python -X utf8 docs/plans/audit-261202-ui-coherence/scripts/scan_dead_i18n_keys.py
```

类型检查一律用**新增错误数 = 0**（基线 27 条，本轮已实测复跑确认为 27），
不得用「总数没涨太多」代替。

`src/components/chat` 目前没有 `__tests__` 目录（实测该目录只有 7 个文件），
本轮新建；vitest 对不存在的路径会报错，所以这一条依赖第 3/4 行文件先落地。

---

## 8. 风险与缓解（v2）

| ID | 风险 | 影响 | 缓解 |
|---|---|---|---|
| R-1 | **（v2 新增）判据搜错对象导致假阴性** —— v1 就是这么误判 `#12`/`#21` 的：搜「文案键名」断言「无处理器」，而处理器用的是行为枚举 `'effect'` | 把已修好的条目当成未修，进而重写正确代码 | 所有源码级断言只搜**行为标识**（`case 'effect'`、`dismissScriptHint`）；每条守卫都必须通过「临时删掉实现 → 断言变红」的反向验证（§7.1） |
| R-2 | `#22` 的 prompt 值与 desc 值若被写成相同文案，`not.toBe` 会红 | 实施轮返工 | 两个键必须是**不同语义**的文本（prompt 是祈使句/半句，desc 是介绍句）；「首句变了就复活提示」这类过度设计不采用——现行提示语义是「每项目每会话一次」，加指纹会在每次自动保存后骚扰用户 |
| R-3 | WP-E 误删活键（第 4 轮 P0-1 就栽在这里） | 真实文案消失 | §3.3 的四步取证；**禁止用局部名 grep**（P1-4）；必须以扫描器输出（含 D3 别名识别）为唯一来源；`notOnTimeline` 反向断言保留 |
| R-4 | `#10`（390 px 溢出）本轮未复测像素 | 可能回归 | 明确登记为**未复测**，不算 FIXED 加强；若实施轮有余量补一次 `elementFromPoint` |
| R-5 | `uniquifyName` 依赖列表已加载完成，并发创建时可能重名 | 两次快速点击出现同名 | 仅前端兜底；后端 `name` 无唯一约束，重名本身不致命，登记为已知限制 |
| R-6 | 新增 3 个 i18n 键会进入扫描器，其中 2 个是「传参」而非 JSX 文本渲染 | 可能被误判为死键，棘轮数字虚高 | 三个键都有明确消费点（`:281` / `:296` 传参、`:237` 请求体）；若扫描器报死键，先确认接线漏没漏，再按 `live` 登记并在 `acceptance.md` 写明判据 |
| R-7 | `TimelineToolbar.comingSoon.test.ts` 既有 8 条断言若被改写会掩盖回归 | 假绿 | 沿用第 4 轮放行条件 C2：只追加、不改写；`AC-F4` 用 `git diff` 该文件为空来判 |
| R-8 | WP-F 的守卫全是源码结构断言，可能与实际运行行为脱节 | 守住了文本、没守住行为 | 接受这一限制并写明：jsdom 下 `getBoundingClientRect` 恒 0、键盘事件无法证明「面板真的打开了」，故结构断言是**唯一可执行**的判据；行为由人工冒烟补一次（`E` 键真的打开特效面板、提示真的消失） |
| R-9 | **（v2 新增）** v1 已流出，实施轮可能按 v1 的 WP-A/WP-B 动手 | 重复实现、删掉真实能力 | 本文档版本标记升到 **v2**，`## 评审记录` 置顶列出撤回项；`acceptance.md` 必须以 v2 为准，若发现按 v1 实施的痕迹按 P0 回退 |

---

## 9. 实施顺序（v2）

1. **WP-F**（新增守卫，先建立「红/绿可分辨」的基线：反向验证做两次，确认守卫真的会红）
2. **WP-C**（i18n + 一个组件 + 两个测试文件；契约缺口，最高优先级的实质修复）
3. **WP-D**（纯函数 + 一个组件 + 两个测试文件）
4. **WP-E**（清理 + 基线下调）
5. 全量回归门（§7.3 七条）

WP-E 放最后：它依赖前面引入的新键已经被消费点接上，否则扫描器会把它们报成死键。

**v1 的顺序（WP-D → WP-C → WP-A → WP-B → WP-E）已作废**：WP-A/WP-B 撤回。

---

## 10. 未纳入本轮（显式登记，防止被误认为遗漏）

| 项 | 原因 | 去向 |
|---|---|---|
| 提示的「脚本指纹」机制（脚本改了让提示再出现一次） | 现行语义是「每项目每会话一次」，这是刻意的（`TimelinePanel.tsx:194-196`）；加指纹会在每次自动保存后复活提示，属过度设计 | 若用户真抱怨提示该复现，再单独立项 |
| `#10` 390 px 像素级复测 | 桌面产品，第 1 轮已做可达性修复 | 若有人复现再单独立项 |
| `#11` 设置分类重命名/合并 | 牵动 `CATEGORY_METADATA` 与 5 处注册点，属产品决策 | 独立条目 |
| 剩余死键的逐条裁决（WP-E 之外） | 单轮无法安全裁决 | 棘轮保证不增，后续分批 |
| `E`、`Ctrl+K` 等快捷键的整体方案（统一注册表） | 属功能架构；且 `E` 现已名副其实，无紧迫性 | 独立立项 |
| 22 条之外的审计覆盖缺口（截图/对比度/TTS 等） | 原报告 Appendix D 已声明未覆盖 | 需新的审计轮次 |

---

## 附录 A · 复跑命令（评审可逐条核验；v2 重写）

> 注意：`findstr` 在 cmd.exe 下对**中文**模式会静默返回无输出（本轮实测退出码 1 而无提示），
> 不能用来验证中文断言。行为断言一律用 ASCII 标识符，中文断言改用编辑器检索或
> `python -X utf8 -c "..."`。

```bash
# A1  #12 的 E 处理器「存在」（v1 此处判据写反，见 P0-1）
findstr /n /c:"effect" src\components\video\timeline\shortcutOwnership.ts
# 期望：命中 BARE_LETTER_SHORTCUTS 的 `e: 'effect',`（约 :150）
findstr /n /c:"case 'effect'" src\components\video\timeline\TimelinePanel.tsx
# 期望：命中 1 处（约 :743），其下转发 handleAddEffectRef.current()
findstr /n /c:"handleAddEffectRef.current =" src\components\video\timeline\TimelinePanel.tsx
# 期望：命中 ref 赋值（约 :1499）——缺这一行则 E 静默空转

# A2  #21 的提示「可关闭」（v1 此处判据只搜了提示文案本身，见 P0-2）
findstr /n /c:"dismissScriptHint" src\components\video\timeline\TimelinePanel.tsx
# 期望：命中定义（约 :208）与 onClick（约 :1568）两处
findstr /n /c:"sessionStorage" src\components\video\timeline\TimelinePanel.tsx
# 期望：命中提示状态初始化与写入（按项目隔离）

# A3  #22 传的是 desc（本轮唯一的真实契约缺口）
findstr /n /c:"onUsePreset" src\components\chat\ChatWindow.tsx
# 期望：:281 / :296 仍是 *Desc → 缺口在
findstr /n /c:"creativeAssistantPrompt" src\lib\i18n.ts
# 期望：实施前 0 命中；实施后 3 处（类型 + en + zh）

# A4  #5 项目名复用按钮文案；样本段落标记已存在（不得回退）
findstr /n /c:"startFromSample" src\components\video\projects\VideoProjectListView.tsx
# 期望：:237 → 缺口在
findstr /n /c:"hasSampleSegments" src\components\video\ScriptPanel.tsx
# 期望：:1670（判据）、:1698（渲染门）

# A5  uniquifyName 全仓不存在（P1-5：确认是新建而非复用）
findstr /s /n /c:"uniquifyName" src\*.ts src\*.tsx
# 期望：0 命中

# A6  死键实测基线（Python 与 Node 两端须同构）
python -X utf8 docs/plans/audit-261202-ui-coherence/scripts/scan_dead_i18n_keys.py
# 期望：200 条；ceiling === keys.length === I18N_DEAD_CEILING === 200（实施前）
python -X utf8 -c "import json;d=json.load(open('src/lib/__tests__/__fixtures__/i18n-dead-baseline.json',encoding='utf-8'));print(d['ceiling'],len(d['keys']),len(d['dispositions']))"
# 期望：200 200 5
```

**按上述命令实测得到的基线数字（本轮复跑，HEAD `2b8ab664`）**

| 指标 | 值 | 来源 |
|---|---|---|
| 死文案键 | 200 | A6；`I18N_DEAD_CEILING`（test:28）、`baseline.ceiling`、`baseline.keys.length` 三者一致，`dispositions` 5 条 |
| `E` 键处理器 | **1**（v1 误报 0） | A1 三条命令全部命中 |
| `#21` 关闭控件 | **存在**（v1 误报缺失） | A2 两条命令全部命中 |
| 22 条判定 | **FIXED 21 / PARTIAL 1** | §2 表（v1 为 18/4，账目自相矛盾） |
| `type-check` 既有错误 | 27 | 本轮 `npm run type-check` 实测 |
| `uniquifyName` | 0（需新建） | A5 |
| `creativeAssistantPrompt` / `knowledgeAssistantPrompt` / `sampleProjectName` | 均 0（需新增） | A3 + `findstr /c:"sampleProjectName"` |
| `common.dismiss` | 已存在（en :6035 / zh :10770），且不在死键台账 | i18n 检索 + A6 比对 |
| 本轮新增/修改测试文件 | 4 | §4 表第 3/4/6/8 行 + 第 9/10 行（共 6 个，其中 2 个是守卫） |

## 附录 B · 与前序四轮的边界

| 轮次 | 主题 | 本轮是否触碰 |
|---|---|---|
| 1 `ffa9f09f` | 22 条主体修复（自愈、回收站、命中区、空项目语义），含 `#21` 可关闭提示与 `E` 键接线 | 否，只读复核；**WP-F 为其补守卫** |
| 2 `0bb9ba50` | 时间契约 UTC+Z、`apiTime` 唯一出口 | 否 |
| 3 `9ae125b4` | 后端产侧清零、两级源码棘轮 | 否 |
| 4 `2b8ab664` | 时长双口径、转场可见角标、死键棘轮 | 延长线：WP-F1 接着 `#12` 的 `E`（只加守卫），WP-E 接着同一棘轮继续下调 |

## 附录 C · v1 → v2 变更摘要

| 项 | v1 | v2 |
|---|---|---|
| 22 条判定 | FIXED 18 / PARTIAL 4 | **FIXED 21 / PARTIAL 1** |
| 工作包 | WP-A/B/C/D/E（5 个） | WP-C/D/E/F（4 个，其中 F 为新增守卫） |
| `#12` | PARTIAL（`E` 无处理器） | **FIXED**（`E` 已接线，`shortcutOwnership.ts:150`） |
| `#21` | PARTIAL（提示不可关闭） | **FIXED**（关闭按钮已在，`TimelinePanel.tsx:1566-1572`） |
| `#5` | 表内 FIXED 但计入 PARTIAL | **FIXED**；命名问题独立为 WP-D（P2 品质） |
| i18n 新增 | 4 键（含 `dismiss`） | **3 键**（`dismiss` 已存在，撤回） |
| `onUsePreset` | 「签名改为」 | **签名不变**（实测已是），只补 JSDoc |
| WP-E 判据 | 用局部名 grep，命中须为 0 | **全路径 + D3 别名识别 + 以扫描器为唯一来源** |
| 回归门 | 6 条 | 7 条（补 `chat` 目录；注明其依赖先建文件） |
| 工时 | 未写 | **1.5 人日** |

以上结论全部基于当前工作树（HEAD `2b8ab664`）只读实测。本轮评审**未修改任何源码**，
仅修改本文件（`docs/plans/audit-261202-interaction-contract-closure/spec.md`），
**未执行 `git commit`**。

---

## 评审结论

**有条件通过**。

v1 的方法论（「能渲染 ≠ 契约兑现」、为每类缺陷补一条能红的判据、拒绝平凡为真的断言）
值得保留，且与 `CLAUDE.md` 中既有的 i18n 与时长口径不变量同源。但 v1 的四条残留清单
有三条与源码不符：`#12` 的 `E` 快捷键与 `#21` 的可关闭提示在 `ffa9f09f` 中已真正闭合，
v1 因**用文案键名去证明行为缺失**而误判，并据此设计了两个会破坏现有正确实现的工作包
（WP-B2 尤其危险：会删掉一个真实可用的快捷键）。本轮已在正文修正全部 P0/P1，
撤回 WP-A/WP-B，把它们的判据意图收缩为不改行为的守卫（WP-F），判据总数从 15 条降到 16 条
但每一条都对应真实缺口。

放行条件（C1–C5，全部满足方可进入实施）：

- **C1**：实施轮以 **v2** 为准；若发现任何按 v1 的 WP-A/WP-B 动手的痕迹（新建
  `scriptHint.ts`、给 `useTimelineShortcuts.ts` 注册 `E`、把 `effectsShortcut` 改成
  `undefined`），按 P0 回退并说明原因。
- **C2**：`TimelineToolbar.comingSoon.test.ts` 的既有 8 条断言只追加、不改写
  （`AC-F4` 以 `git diff` 该文件为空判定）。
- **C3**：WP-F 的 9 条守卫必须各做一次**反向验证**（临时删实现 → 断言变红 → 恢复），
  结果写进 `acceptance.md`。守卫在当前代码下天然为绿，不做反向验证等于没验证。
- **C4**：WP-E 必须用**全路径 + 扫描器 D3 别名识别**取证，禁止用台账的局部名 grep；
  `ceiling` 只降不升，且 `ceiling === keys.length === I18N_DEAD_CEILING` 三者相等（`AC-E1`）。
- **C5**：回归门 7 条全跑，`type-check` 以「新增 = 0」（基线 27）判定；
  若最终提交，只 `git add` 特性文件，不得 `git add -A`（避免 `.claude-index/` 索引刷新混入，
  第 4 轮 R-3 已因此返工一次）。

若 C1–C5 全部满足，本轮可交付；剩余未闭合的审计条目为 **1 条（`#22`）**，由 WP-C 闭合。

---

## 实施过程发现的方案缺陷

> 本节由实施节点（第 5 轮 / node #2）追加，按任务书约束登记：**发现方案错误时不静默偏离**，
> 先记录、再按修正后的做法实施。完整验证数据见 `acceptance.md`。

### I-1（P0）· WP-E 必须「三段原子删除」，§3.3 未写明 i18n 一个键存在三处

§3.3 把 WP-E 描述为「删除经实测判死的键」，但没有说明 `src/lib/i18n.ts` 里
**同一个键在三个地方各有一份**：`Translations` 接口声明、`en` 值块、`'zh-CN'` 值块。
§4 第 1 行的动作描述（「各 2 语言 + 类型声明」）只出现在**新增**语境，
删除语境未复用该事实，容易被读成「删掉那条死键即可」。

**实测后果（第一次实施）**：按「逐键删一行」执行时，`types` 段的键被删掉，
而值段因父块写成 `integrations: Record<'a' | 'b', {...}> & {` 这种**交集类型**、
行式花括号配对匹配不到，导致 124 个键的接口行被删、值行保留。
`npm run type-check` 从 27 条涨到 **60+ 条**，全部是
「类型要求 X，值对象缺少 X」。

**修正做法**：回滚 `i18n.ts`，改为
**「三段各恰好命中 1 行才删，任一缺失则整键跳过」** 的原子规则，
并在块开启正则中显式支持 `... & {` 形态。重做后删除 76 键 / 228 行，
`type-check` 回到 27 条、i18n 相关错误 **0**、扫描器 **200 → 124**
（删 76 键正好等于扫描结果下降 76，两端自洽）。

**建议补入 §3.3 的规则**：「删除一个 i18n 键 = 同删三处；任一处定位失败则**不删**。」

### I-2（P1）· 「子树零读取」不能推出「子树内每个键都死」

§3.3 只给了**单键**取证口径。实施时曾尝试更省事的**子树级**删除，被自建护栏拦下：
命名空间的**嵌套归属依赖缩进**，而 `i18n.ts` 缩进不规整（扫描器注释自认这是
「documented limitation」），于是出现「全树 0 读取」但块内混着活键的情况：

| 块 | 声称 | 实测块内活键 | 读取点 |
|---|---|---|---|
| `videoCoverModal.textTools` | 全死 | `font` / `size` / `color` / `align` / `bold` | `CoverInspector.tsx` 逐字段读取 |
| `videoCoverModal.upload` | 全死 | `hint` / `drop` | 同上 |
| `videoPlayerPanel.export` | 全死 | `exportVideo` / `exporting` | 同上 |
| `videoCoverModal.actions` | 全死 | `cancel` / `download` | 同上 |

若按子树删除，会在**不报任何错**的情况下删掉正在渲染的文案——
与第 4 轮 P0-1（扫描器误判活键）同族。修正做法：放弃子树级删除，
回到 §3.3 的**逐键**口径，并对每个键额外校验
「字面路径 `t.<ns>.<leaf>` 不存在 + 祖先无计算读取/展开/解构/别名」。
最终只删同时通过两项判据的 76 键；其余 124 键因 `types` 段不可定位而**保守跳过**。

### I-3（P2）· CRLF 行尾使 `edit_file` 锚点全部失配

仓库源文件是 CRLF（实测 `i18n.ts` 13747 处、`ChatWindow.tsx` 427 处、
`VideoProjectListView.tsx` 602 处），`edit_file` 的单行与多行 `old_string` 均匹配失败。
修正做法：对 CRLF 文件的写入改走 Python 脚本（读 `newline=''`、按行操作、
写回 `newline=''`），每次写入后用 `findstr` 复核落点。5 个源码文件均以此方式修改。

### I-4（P2）· 附录 A 的中文/结构断言在实施中同样要绕开 `findstr`

附录 A 已提醒 `findstr` 对中文模式静默返回空，实践中确认该限制同样影响
「断言某行为存在」的复核。修正做法：中文断言与源码结构断言一律走
`python -X utf8` 读取或由 vitest 直接读源码，不使用 `findstr`。

### I-5（P2）· 测试写法三处自纠（如实登记）

实施中自建测试出现三处错误，均在 `acceptance.md` 留痕：
语言键名是 **`zh-CN`** 而非 `zh`；jsdom 里 `<textarea>` 的 value 会作为子文本节点
被 `queryByText` 命中，故「未发送」必须断言 `http.stream` 未被调用；
`.at(-1)` 在 `lib` 目标下触发 `TS2550`，改为下标访问（这是 `type-check`
从 28 回到 27 的唯一原因）。

### I-6（P1，最终评审新增，已修）· 「片段内包含 X」的断言可被切片退化变成平凡为真

§3.4 的守卫设计只写了「断言某结构存在」，没写**断言作用域怎么切**。
实施时用了字符串 `split` 切片段，两处切错，且错法是同一个：

| 守卫文件 | 切片写法 | 实测长度 | 真正的块 | 失效原因 |
|---|---|---|---|---|
| `TimelinePanel.scriptHint.test.ts` | `.split(')}\n')[0]` | 4330 | 341 | 源码是 **CRLF**，字面量 `)}\n` **0 命中**；`split` 无分隔符时返回单元素数组，`[0]` 即「起点之后全部」 |
| `TimelineToolbar.shortcuts.test.ts` | `.split("id: 'transitions'")[1]` | 6454 | 733 | `transitions` 是数组**最后一项**，后面没有兄弟标记可当终止符，一路吃到文件尾 |

后果不是「测试红了」，而是**测试假绿**：`role="status"`、`dismissHint`、
`comingSoon: true`、`disabled: true` 都能被**块外**任意一处同名字符点亮。
这与第 5 轮 P0-1/P0-2 是同一族错误（判据搜错了对象），只是这次发生在测试里，
比产品 bug 更隐蔽——它保护的是「不会再坏」这个承诺本身。

**修正（两条都要）**：

1. 结构断言不得用「找终止字符串」切片段。`hintRender` 改为**按行**定位
   （起点行 → 缩进相同的 `)}` 行）；`transitionsEntry` 改为**花括号配平**
   （新增 `objectAt(source, marker)`）。两者都与行尾无关，因而不受 CRLF 影响。
2. 每个切片断言旁边必须有一条**切片自证**：断言片段含起点标记、**不含**
   紧随其后的兄弟符号（`DragTimeBadge` / `createPortal` / `tooltipText` /
   `renderIconButton`）、且长度在合理上限内。切片一旦再退化，这条先红。

**反向验证**（承 §7.1 的纪律）：把切片换回退化写法，两个文件各 **1 failed**；
恢复后 SHA-256 逐字节一致并重新全绿。记录见 `acceptance.md` §7。

**建议补入 §7.1 的规则**：「凡『某片段里含 X』的断言，必须同时断言该片段
没有溢出成整个文件——否则它的绿色不构成证据。」

### 结论

上述六点**均未放宽任何验收判据**：§7.2 的 16 条判据全部按 spec 原文执行，
其中 `AC-E3`、`AC-F4` 的两条「不得回退」断言在实施后重新实测通过。
§7.3 七条回归门全跑，`type-check` 以「新增 = 0」判定（27 = 基线 27）。
