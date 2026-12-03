# 审计 261202 文案落地一致性收口（audit-261202-ui-coherence）· v2

> 上游需求：`docs/reqs/261202/ecliptrix-audit-20261202-212630.md`（22 条结论，P0=1 / P1=5 / P2=8 / P3=8）
> 前序方案 1：`docs/plans/audit-261202-remediation/spec.md`（v2，已实施，提交 `ffa9f09f`，49 文件 / +4093 −293）
> 前序方案 2：`docs/plans/audit-261202-residual-hardening/spec.md`（v2，已实施，提交 `0bb9ba50`，17 文件）
> 前序方案 3：`docs/plans/audit-261202-time-dialect-closure/spec.md`（v2，已实施，提交 `9ae125b4`，35 文件）
> 本文轮次：**第 4 轮 / 共 5 轮**
> 本文状态：**v2**（节点 #1 评审后修订，评审记录见下、结论见文末）
> 取证方式：全部数字在当前工作树实测，可复跑。v1 的 4 个只读脚本仍在
> `scripts/` 下（清单见文末附录）；本次评审的复核证据全部用**内联命令**取得
> （`findstr` / `grep` / `python -c` 一行式，附录逐条给出），未新增长期脚本。

---

## 评审记录

评审日期 2026-12-05，对象为本文 **v1**。全部结论都由当前工作树实测，不采信 v1 自述。
复核手段：**未新增脚本文件**（任务书限定只改 `spec.md`），全部证据用内联命令取得，
逐条复跑方式见文末附录 B/C。判定统计：**P0 = 4 / P1 = 6 / P2 = 7**。

### P0（阻断实施，必须改设计）

| ID | 位置 | 问题 | 实测证据 |
|---|---|---|---|
| **P0-1** | §0.1 第 2 条表、§2.2 表、§4.1 `dispositions` | **`workbench.segmentRefusals.notOnTimeline` 不是死键**，v1 判「删」会把一条**正在渲染**的文案删成 `undefined` | `src/components/video/hooks/useSegmentCommands.ts:118-127` 用字符串别名表 `'not-on-timeline': 'notOnTimeline'`；`:180` 取 `tRef.current.workbench.segmentRefusals` 赋给局部变量 `refusals`，`:181` 以 `refusals[REFUSAL_KEYS[reason]]` 读取。实际调用点：`:250`（时长调整拒绝）、`:300` 与 `:309`（批量应用逐段跳过，`applyAllSkipped` 把 `{reason}` 嵌进消息）、`:309` 的 reason 可由 `segmentCommands.ts:469` 的 `refuse('not-on-timeline')` 产生。删键后这些 toast 渲染 `undefined` |
| **P0-2** | §1.2、§2.4 D1、§4.2、§8 R-1 | 死键扫描器**漏掉了别名读取这一假阳性形态**，而 v1 把它当成精确判据去「删」。棘轮若照此实现，会把「经局部别名读取的活键」永远报成死键并诱导后续轮次删除 | 扫描器（`scripts/scan_dead_i18n_keys.py:59-84`）只认 `.identifier` 字面量与 `标识符[` 计算索引。`refusals[...]` 的标识符是 `refusals`，与命名空间名 `segmentRefusals` 不同名，故 §1.2 第 3 条排除规则**不生效**。这是 P0-1 的根因，不是偶发假阳性 |
| **P0-3** | §3 表第 3 行、第 7 行 | **`TimelineToolbar.comingSoon.test.ts` 已存在**（2026 字节，5 条断言），v1 标为「新增」。按 v1 实施会覆盖它并静默丢掉 3 条既有回归断言（含「effects 不得标 comingSoon」「handleAddEffect 不得回退成 featureComingSoon」），等于在修 `#12` 时删掉 `#12` 另一半的保护 | `src/components/video/timeline/__tests__/TimelineToolbar.comingSoon.test.ts` 存在，`:23` `expect(effects).not.toContain('comingSoon: true')`、`:41-42` `expect(handler).not.toContain('featureComingSoon')`。同时 v1 写的文件名后缀 `.test.tsx` 与实存 `.test.ts` 不符 |
| **P0-4** | §2.2「`comingSoonBadge` 的接线细节」、§8 R-3、AC-C3 | 角标定位方案**必然被裁切**，不是「有风险」：按钮自身带 `overflow: hidden`（不是 v1 说的「父按钮已有 relative 就够」）。`absolute -top-1 -right-1` 向外扩 4px，一定会被按钮的 `overflow: hidden` 裁掉 → 角标不可见 → `#12` 依然不成立，本轮目标落空 | `src/styles/video-editing.css:560-564`：`.timeline-toolbar button { transition: …; position: relative; overflow: hidden; }`。v1 §2.2 引的 `TimelineToolbar.tsx:386` 的 `relative` 只解决定位参照，不解决裁切 |

### P1（本轮必须修，否则设计不成立）

| ID | 位置 | 问题 | 实测证据 |
|---|---|---|---|
| **P1-1** | §2.2 表第一行理由、§0.1 第 2 条 | 因果写反：v1 称 `comingSoonBadge` 被「拼进 `title`」故只需变成可见角标。实际 `title` 用的是**另一个键** `timeline.messages.featureComingSoon`；`comingSoonBadge`（`'Soon'` / `'即将推出'`）全仓**一处未读**。结论（接线）仍成立，但理由与实施动作必须改 | `TimelineToolbar.tsx:369-373` 的 `tooltipText` 返回 `t.timeline.messages.featureComingSoon`；`:397-401` `aria-label` 同键。`featureComingSoon` 声明于 `i18n.ts:6242`（en）/ `10976`（zh）。`comingSoonBadge` 仅 `i18n.ts:6147` / `10881` 两个字典条目 |
| **P1-2** | §1.1 第 12 行判定、§2.2 表、AC-C2 | 「视觉上只有 `opacity-50`」不实：按钮里**已有一枚琥珀色角点**（`TimelineToolbar.tsx:406-412`，`absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-amber-500`，且带 `aria-hidden`）。v1 的设计等于在已有标记之上再加一枚标记，未裁决二者关系 | 同上行号。注意该角点在 `padding box` 内（`top-0.5/right-0.5`），所以没被 `overflow: hidden` 裁掉 —— 这正是 P0-4 的正确参照系 |
| **P1-3** | §2.2 表、§4.1、§6.2 AC-B1/B2 | 两个键的命名空间写错。v1 记作 `header.segmentsCount` / `header.sentencesCount`，实际路径是 **`scriptPanel.header.*`**。台账按 `namespace.key` 字符串比对，路径一错，D1 的「新增死键」差分会把全部条目判成新增 | 大括号深度解析：`i18n.ts:6679` → `en.scriptPanel.header.segmentsCount`、`6680` → `en.scriptPanel.header.sentencesCount`；类型接口 `i18n.ts:2137-2140` 亦在 `scriptPanel.header` 下。扫描器报 `header` 是它沿用缩进栈（`i18n.ts` 缩进不规范）导致的误归属 |
| **P1-4** | §2.3、§6.2 AC-C4 | 「`E` 只触发特效（上一轮已改）」不成立：`E` 目前**只在 tooltip 里作为文字出现，没有任何 keydown 处理器**。按 v1 写 AC-C4（「按键后 `onAddTransition` 未被调用」）会**平凡通过**，证明不了任何事 | 全 `src` 扫描 `key === 'e'/'E'`、`toUpperCase() === 'E'`、`case 'E':` 等形态：生产代码 **0 命中**；唯一出现是 `i18n.ts:6156` / `10890` 的 `effectsShortcut: 'E'`，被 `TimelineToolbar.tsx:342` 仅用于拼 tooltip 文本 |
| **P1-5** | §6.3 回归门 | 门**漏掉真正的宿主测试**：①`TimelineToolbar.*` 三个既有测试（`toolState` / `tooltip` / `comingSoon`）都会因改工具栏而受影响，v1 只跑了其中一个且后缀写错；②`src/lib/__tests__` 有 **19** 个测试文件含 `authI18nParity.test.ts`（中英键值一致性），改 `i18n.ts` 必须先跑它；③`useSegmentCommands.ts` 所在 `src/components/video/hooks` 未入门 | 实测：`timeline/__tests__` 53 个文件、其中 `TimelineToolbar.comingSoon.test.ts` / `.toolState.test.ts` / `.tooltip.test.ts` 均在；`src/lib/__tests__` 19 个含 `authI18nParity.test.ts`、`i18nAgentToolkit.test.ts`、`i18nYolo.test.ts`（复跑命令见附录 C2） |
| **P1-6** | §4.1 约束、§2.4 D1、§4.2 | 台账契约与扫描结果不自洽：①`ceiling` 定义含糊（v1 写 225 但没说清是「原始计数」还是「扣掉裁决后计数」）；②`wire`/`delete` 之外没有「扫描器假阳性但键是活的」这一合法状态，而 P0-1 正需要它；③`dispositions` 与 `keys` 的减法关系未定义，实施者只能靠猜 | v1 §4.1 原文：「`ceiling` **必须**等于 `keys.length`（225）」「`wire` / `delete` 的键**不得**出现在 `keys` 里」。在 P0-1 修正后，`notOnTimeline` 既不能算死键（会误导删除），又会被扫描器持续报出，上述两条约束无解 |

### P2（本轮顺手修正，不阻断）

| ID | 位置 | 问题 |
|---|---|---|
| P2-1 | §0.1 第 2 条、§1.2 | 「230 个死键中 5 个正对审计条目」→ 修正后为 **4 个**（`notOnTimeline` 是活键） |
| P2-2 | §1.1 表格 | 多处只给文件名不给目录（如 `#1` 的 `Container.tsx`、`#16` 的 `AccountMenu.tsx`）。实为 `src/components/Container.tsx`（`onProjectUnavailable` 在 `:164`）、`src/components/auth/AccountMenu.tsx` |
| P2-3 | §2.1、§8 R-4 | 「该键无测试引用」结论正确，但依据不足：`SegmentCard.test.tsx:101` 确实传了 `durationSeconds: 8.5`，只是**未断言文本**。应写明这一点，否则实施者会误以为可以随便改格式 |
| P2-4 | §6.2 AC-A3 | 「两侧措辞不含同一字符串」不可判定。应改为具体断言：zh 片段侧匹配 `/预估/`、时间轴侧匹配 `/实际/`，且片段侧不得出现「实际」 |
| P2-5 | §2.1 | 未说明 `SegmentCard` 的 `durationSeconds` 语义（可能是时间轴实测区间，也可能是字段估计值）。若实际是区间实测，加「预估」会与事实相反 |
| P2-6 | §6.2 AC-C3 | 几何断言在 jsdom 下取不到真实布局（`getBoundingClientRect` 恒为 0），该断言会平凡通过。需改为结构断言 + 人工/真机确认 |
| P2-7 | §1.2 | 假阳性边界清单里补上 P0-2 的别名形态，与 §8 R-1 呼应 |

---


## 0. 概述

前三轮已经把这 22 条结论的**结构与行为**修完了：失效项目 id 会自愈（`Container.tsx:159-168`
的 `onProjectUnavailable`）、开发横幅不再压住任务栏（`page.tsx:163` 的 `<GateNotices inFlow />`）、
新项目是真空白（`VideoEditingInterface.tsx:2209-2210` 的 `content?.scriptSegments ?? []`）、
删除可撤销（`lib/api/videoProjects.ts:195` 的 `restoreVideoProject`）、命中区普遍到了 24px 或 40px、
时间口径收口到 `apiTime.ts` 与 `iso_utc()` 两个唯一出口。逐条复核后，22 条里 21 条的**验收标准**
在源码层已经能成立。

但复核过程暴露出一类**前三轮始终没有覆盖的缺陷**：文案键在字典里声明了、在 `en`/`zh` 里各写了一遍、
在类型接口里也声明了、甚至在测试里被 `expect(t.x.y).toBeTruthy()` 断言过——**但没有任何组件渲染它**。
实测这样的键有 **230 个**（§1.2）。上一轮修 `#12`「转场」时正是这种情况：按钮确实变
`disabled` 了，可「即将推出」的**可见徽标键 `comingSoonBadge`（`i18n.ts:6147` / `10881`）从未被渲染**，
用户只看到一枚被 `opacity-50` 压暗的图标，要 hover 才知道为什么点不动。

本轮的定位因此是**同一族缺陷的第二次收口**：第 3 轮收的是「时间语义的时间方言」（同一个事实有多个
解析出口），本轮收的是「**同一个事实有多份文案实现，而其中一份永远不落地**」。这类缺陷的危害不在于
某个像素，而在于它会让「按 `grep` 看是好的、按测试看是绿的、按界面看是缺的」成为常态——前三轮
每一轮都新增了文案键与「键存在性」测试，于是这个盲区在逐轮放大。

本轮只做四件事：把 `#21` 残留的那半条口径补齐（片段时长补「预估」、与实际时长形成可区分措辞）；
把审计相关的 5 个死键做**删除 / 接线**的显式裁决并登记台账；给 `#12` 补上可见徽标；建立一条
**向下棘轮**（`I18N_DEAD_CEILING`）与一条**断盲区规则**（新增文案键必须同时有渲染点或台账条目），
使「声明了却不落地」不再能靠「键存在性测试」蒙过去。本轮 **9 个代码文件 + 2 个文档**，工期 1.5 人日。

---

## 0.1 本轮为什么还要做一轮

**1. `#21` 只闭合了一半，且残留处正是审计点名的那一处。**
审计 `#21` 的证据是「片段标注 `15.0s / 25.0s / 30.0s`（合计 70s）vs 时间轴 `时长: 0:00.00`」，
期望是「片段标注改为 `预估 15.0s`，或时间轴侧标注 `实际 0:00.00`」。前一轮做了后半句
（`TrackContainer.tsx:421` 渲染 `t.timeline.trackBar.actualDuration` = `Actual` / `实际时长`），
但**片段卡片侧仍是裸数值**：`SegmentCard.tsx:165` 渲染
`t.workbench.segmentCard.duration.replace('{value}', …)`，而该键的值在
`i18n.ts:8605`（en）/ `13336`（zh）是 `'{value}s'`——渲染出来就是 `15.0s`，与审计里
那条被批评的原始字符串一模一样。也就是说 `#21` 的第一条验收
（「两处时长标签在措辞上可区分『预估』与『实际』」）在当前树上**仍然不成立**。

**2. 字典里有一批「已翻译、无人读」的键，其中 4 个正对着审计条目。**
实测 230 个（§1.2 方法见 §4.3），其中 4 个真死键与审计直接相关（**v1 曾把第 3 行误判为死键，
见评审记录 P0-1**）：

| 键 | 声明位置（en / zh） | 应落地处 | 现状 |
|---|---|---|---|
| `timeline.toolbar.comingSoonBadge` | `i18n.ts:6147` / `10881` | 转场按钮的可见角标（`#12`） | 死键；按钮已有一枚琥珀色角点，但无文字标记 |
| `timeline.shortcuts.transitionsShortcut` | `i18n.ts:6157` / `10891` | 转场快捷键提示（`#12`） | 死键，值为 `'T'`，而全仓无 `T` 键处理 |
| `scriptPanel.header.segmentsCount` | `i18n.ts:6679` / `11411` | 脚本面板头部计数（`#5`/`#21`） | 死键，面板实际用 `workbench.script.summary` |
| `scriptPanel.header.sentencesCount` | `i18n.ts:6680` / `11412` | 同上 | 死键，同上 |

~~`workbench.segmentRefusals.notOnTimeline`~~ **不是死键，已从本轮裁决表移除**（P0-1）：
`useSegmentCommands.ts:118-127` 用别名表把 `'not-on-timeline'` 映射到 `'notOnTimeline'`，
`:180` 取 `tRef.current.workbench.segmentRefusals` 存进局部变量 `refusals`，`:181` 再以
`refusals[REFUSAL_KEYS[reason]]` 读取。扫描器只认 `.identifier` 字面量，看不到这种「换个变量名再下标」的读法，
于是把它报成死键。**结论：这个键必须保留**（处理方式见 §2.2 与 §2.4 的 `live` 裁决）。

第 3、4 行尤其值得注意：`scriptPanel.header.segmentsCount` = `'{count} Seg'` 与
`workbench.script.summary` = `'{segments} segments · {sentences} sentences'`
（`i18n.ts:8566` / `13297`）是**同一事实的两份实现**，而 `ScriptPanel.tsx:1663` 只用后者。
这与审计 `#5`「同一面板同时说『有 3 个片段』和『还没有脚本』」是**同型**缺陷（两处口径各说各话），
只是这次多出来的那份没有任何人读，所以连矛盾都还没机会暴露。

**3. 盲区的成因是可修的机制问题，不是疏忽。**
`src/lib/__tests__/` 下与 i18n 相关的既有测试断言的是**键存在**，例如
`i18nAgentToolkit.test.ts:129-130` 的 `expect(errors[code]).toBeDefined()` 与
`expect(errors[code].trim().length).toBeGreaterThan(0)`。键存在性测试对「有无翻译」
有效，对「是否落地」**完全无感**——这正是 230 个死键能与全绿测试长期共存的原因。
本轮因此必须同时给出一条**能红的判据**（§2.4），否则下一轮还会再长出 230 个。

---

## 1. 实测基线（先给数字，再给设计）

以下三节全部由随文档交付的脚本在当前工作树实测。评审与实施若得到不同数字，
**以复跑结果为准**，但必须在本文件登记差异（见 §7）。

### 1.1 22 条当前状态（逐条复核源码后判定）

| # | 严重度 | 判定 | 决定性证据（当前树） |
|---|---|---|---|
| 1 | P0 | **FIXED** | `Container.tsx:159-168` `onProjectUnavailable` 只清 `selectedProjectId`；`VideoProjectListView.tsx` 有 `retryRef` 手动重试分支（`:65-67`、`:130-133`） |
| 2 | P1 | **FIXED** | `lib/apiTime.ts:45` `parseApiTimestamp` 为唯一解析出口（第 2/3 轮收口） |
| 3 | P1 | **FIXED** | 打开不写 `updated_at`，改 `opened_at`（第 1 轮，后端 `video_project_service.py`） |
| 4 | P1 | **FIXED** | `app/page.tsx:163` `<GateNotices inFlow />`；`SessionGate.tsx:51` 只剩描述旧 `fixed top-10 z-[9999]` 的注释 |
| 5 | P1 | **FIXED** | `VideoEditingInterface.tsx:2209-2210` 为 `content?.scriptSegments ?? []`；示例徽标与清空在 `ScriptPanel.tsx:1698-1711`，来源标记 `origin: 'sample'`（`:1670`、`:1686`） |
| 6 | P1 | **FIXED** | `lib/resolveI18nKey.ts:12` `resolveI18nKey`（第 2 轮去字符串快照） |
| 7 | P2 | **FIXED** | `VideoProjectListView.tsx:379` `demoteToolbarCreate` + `:463` 三元的次要样式 |
| 8 | P2 | **FIXED** | 输入框内清除按钮 `:429-441`（`aria-label={t.videoProjects.clearSearch}`） |
| 9 | P2 | **FIXED** | 排序前缀 `:446-448`（`sortLabel`）+ `select` 的 `aria-label` `:452` |
| 10 | P2 | **FIXED** | 工具栏改 `flex-wrap` `:403`；搜索框 `w-full sm:w-64` `:415` |
| 11 | P2 | **FIXED** | `SettingsSidebar.tsx:52/61/238` 搜索框 + `Ctrl/Cmd+K`；`:250` 清除按钮 |
| 12 | P2 | **RESIDUAL** | 已 `disabled`（`TimelineToolbar.tsx:362`），且 `E` 现在**只作为文字出现在 tooltip 里**（`:342` 传给 `shortcut`，`:372` 拼进文本），全仓无 `E` 键处理器（评审 P1-4）；**可见文字徽标键仍是死键**（§0.1 第 2 条）。现状是「压暗 + 琥珀色角点」（`:406-412`），无「即将推出」字样 |
| 13 | P2 | **FIXED** | `lib/api/videoProjects.ts:195` `restoreVideoProject`；`trash_purge.py:17` 启动清扫；`VideoProjectListView.tsx:293` 撤销窗口 = toast 存活期 |
| 14 | P2 | **FIXED** | 列表走 `formatRelativeTime`、编辑器走 `formatAbsoluteDateTime`（第 3 轮） |
| 15 | P3 | **FIXED** | `VideoProjectListView.tsx:414` `aria-label={t.videoProjects.search}`，不依赖 placeholder |
| 16 | P3 | **FIXED** | `AccountMenu.tsx:131` 的 `gate-disabled` 是**比较**而非渲染；`:133-142` 渲染 `t.auth.gateDisabled.title` + DEV 徽标 |
| 17 | P3 | **FIXED** | `.taskbar-tab` `min-width/height:40px`（`globals.css:429-430`）；关闭标签 `min-w-6 min-h-6`（`VerticalTaskbar.tsx:213`）；新建分类 `p-[5px] -m-[5px]`（`ProjectSidebar.tsx:172`）；项目操作 `min-w-6 min-h-6`（`ProjectCard.tsx:119`） |
| 18 | P3 | **FIXED** | `SaveStatusIndicator.tsx:43-47`、`:55`、`:58`：`idle` 与 `saved` 共用 `copy.saved` |
| 19 | P3 | **FIXED** | `ProjectEmptyState.tsx:77-87` 次要入口 `onStartFromSample`（`variant` 为 outline 语义的手写类） |
| 20 | P3 | **FIXED** | `ProjectSidebar.tsx:151` `aria-expanded`；新建分类在折叠体之外 `:166-179` |
| 21 | P3 | **RESIDUAL** | 见 §1.3：片段卡片仍是裸 `15.0s` |
| 22 | P3 | **FIXED** | `ChatInterface.tsx:509-511` 单主操作 + 预设卡片 `onUsePreset`，填词不发送（`:149-157`） |

**统计：FIXED 20 / RESIDUAL 2（`#12`、`#21`）。** 本轮不重开任何已 FIXED 条目的实现，
只补这两条 + 建立防止复发的棘轮。

### 1.2 死键基线：230 个

判据（脚本 `scripts/scan_dead_i18n_keys.py`，v3）：

1. 键在 `src/lib/i18n.ts` 里**有两个以上字面量条目**——即 `en` 与 `zh` 各写了一遍，
   说明它是被**有意翻译**的，不是残留类型声明；
2. 在 1075 个生产源文件（`src/components`、`src/app`、`src/hooks`、`src/lib`，
   排除 `__tests__` 与 `*.test.*`）中**没有任何 `.键名` 字面引用**；
3. 其**父命名空间未被计算索引消费**——若某处写了 `t.errors[code]`，
   则 `errors` 下所有成员都视为「按需读取」，一律不计入死键。

实测输出：`translated-twice entries: 3001` / `production files scanned: 1075` /
`distinct identifiers used: 6986` / **`DEAD: 230`**。

**已知假阳性边界（必须在实施时复跑确认）。** 上述第 3 条只能排除
`标识符[` 形式的动态读取，无法排除以下 **4 类**：

1. `t[someVar]`（字面量拼键）；
2. `Object.entries(t.x)` 全量遍历；
3. 把整个 `t` 子树透传给未在扫描范围内的文件；
4. **（评审 P0-2 实测新增）先赋给局部变量再下标读取**——
   `const refusals = t.workbench.segmentRefusals; refusals[key]`。
   扫描器看到的标识符是 `refusals`，与命名空间名 `segmentRefusals` 不同名，
   第 3 条排除规则**匹配不上**，于是整棵子树被误报为死键。
   `useSegmentCommands.ts:180-181` 正是这一形态，也是 `notOnTimeline` 被误判的直接原因（P0-1）。

因此 230 是**上界**，不是精确值；且第 4 类不是理论风险，已在本仓发生。
本轮据此设的是**向下棘轮**（只允许变小）加**显式台账**，
而不是「等于 230」，详见 §2.4 与 §4.1。

### 1.3 `#21` 残半的三处证据

`#21` 的验收第一条是「两处时长标签在措辞上可区分『预估』与『实际』」。当前树上：

| 位置 | 渲染代码 | 键值（en / zh） | 实际渲染 |
|---|---|---|---|
| 片段卡片 | `SegmentCard.tsx:165` | `workbench.segmentCard.duration` = `'{value}s'`（`i18n.ts:8605` / `13336`） | `15.0s` ← **裸数值** |
| 时间轴底栏 | `TrackContainer.tsx:421` | `timeline.trackBar.actualDuration` = `'Actual'` / `'实际时长'`（`i18n.ts:6166` / `10900`） | `实际时长: 0:00.00` ✅ |
| 分镜页 | `StoryboardScriptTab.tsx:394` | `storyboardScriptTab.estimatedDuration` = `'Estimated total duration: {duration}s'` / `'预计总时长: {duration}s'`（`i18n.ts:7144` / `11876`） | `预计总时长: 70s`（仅分镜页） |

结论：**时间轴侧已合格，片段卡片侧未合格**。「预估」这个语义全仓只在**分镜页**出现，
而审计看的正是**脚本面板的片段标注**。

关于逐段提示：面板级提示（`TimelinePanel.tsx:1560` 的 `scriptNotOnTimeline`，`:197` 的
`sessionStorage` 去重）确实已按「一次提示」要求落地。但**这不构成删除逐段键的理由**（评审 P0-1）：
逐段的 `workbench.segmentRefusals.notOnTimeline` 服务于**另一条执行路径**——
用户对某一段直接下命令（调整时长、批量应用配音、移动）而被拒绝时，
`useSegmentCommands.ts:250/300/309` 会把该键的文案弹成 toast。
它与面板级「还没放上时间轴」提示是**两个不同的触发时机**，不是同一事实的两份实现。
因此本轮**保留该键**，仅在台账里登记为 `live`（扫描器假阳性），见 §2.4。

---

## 2. 技术设计

### 2.1 WP-A：`#21` 时长双口径收口

**目标**：同一个「时长」事实，两侧措辞可区分，且不新增一个键（避免与 §2.4 棘轮互相拉扯）。

**方案：改值不改键。** `workbench.segmentCard.duration` 的唯一消费者是
`SegmentCard.tsx:165`（全仓 `.segmentCard.duration` 引用数 = 1），因此直接改值最安全：

```
// src/lib/i18n.ts
en:  duration: 'Est. {value}s'    // 原 '{value}s'（:8605）
zh:  duration: '预估 {value}s'    // 原 '{value}s'（:13336）
```

选择 `Est.` / `预估` 而非 `Est. duration:` 的理由：片段卡片是紧凑列表，前缀必须短；
时间轴侧已有完整短语 `实际时长`，两侧一短一长不冲突，且都带「性质」而非只有数值。

**不动时间轴侧。** `actualDuration` 已经合格，改它只会让已绿的 `#14` 相关断言重新回归。

**不动分镜页。** `storyboardScriptTab.estimatedDuration` 是整片总时长，语义与逐段不同，
归入 §2.2 的「保留并登记」而非合并。

**`durationSeconds` 的语义决定措辞是否诚实（评审 P2-5）。**
`SegmentCardList.tsx:181` 传入的 `durationSeconds={resolveSegmentDuration(segment, range, latestVoice)}`，
而 `segmentLinks.ts:404-413` 的取值链依次是：时间轴实测区间 → `segment.duration` 字段 →
配音时长。也就是说**它可能已经是时间轴实测值**。因此措辞不能简单写「预估」，必须写成
「计划值 / 目标时长」这种**不宣称精度**的说法，或按来源分流。

**v2 决定：按来源分流，不许一词到底。** 把 `SegmentCard` 的入参从单一
`durationSeconds: number | null` 改为 `durationSource: 'timeline' | 'estimate'` 与数值两项
（或等价的 `{ seconds, source }` 对象），由 `SegmentCardList` 在调用点用**已有信息**判定来源：

| 来源 | 判定条件（`segmentLinks.ts:409-412`） | 文案键 | en / zh |
|---|---|---|---|
| 时间轴实测 | `range && range.end > range.start` 命中 | `segmentCard.duration`（保留原键，改值） | `'{value}s'`（**保持裸值**，与侧栏 `实际时长` 同口径） |
| 字段/配音估计 | 落到 `segment.duration` 或 `latestVoice` | `segmentCard.estimatedDuration`（**新增键**） | `'Est. {value}s'` / `预估 {value}s` |

这样既不撒谎（实测值不会被标成「预估」），又让审计 `#21` 要求的两处措辞**确实可区分**。
新增键必须同批落地渲染点，满足 §2.4 D2 —— 本方案满足（它就是渲染点本身）。

**回归风险（评审 P2-3 更正）**：v1 称「该键无测试引用」。实测 `SegmentCard.test.tsx:101`
**确实传了** `durationSeconds: 8.5`，只是**没有断言渲染文本**，所以改值不会红。
风险仍为低，但依据是「无文本断言」而非「无引用」，两者的差别决定实施后要不要补断言 ——
本轮**要补**（AC-A1）。

### 2.2 WP-B：死键的显式裁决（3 删 + 1 接 + 1 保）

死键有四种正当处置，本轮逐条裁决，**不允许留在「未裁决」状态**：

- **删**：功能已由别处实现，此键是重复实现或已废弃入口；
- **接**：审计明确要求该文案可见，只是漏了渲染点；
- **保（`live`）**：扫描器假阳性，键其实被读取（见 P0-1）；台账登记理由，不计入棘轮；
- **冻结**：本轮不处理，进入台账并计入棘轮上限（需写明不处理的理由）。

| 键 | 裁决 | 理由（可核对） | 落地动作 |
|---|---|---|---|
| `timeline.toolbar.comingSoonBadge` | **接** | 审计 `#12` 要求「带明确的『即将推出』标记」。工具提示用的是另一个键 `timeline.messages.featureComingSoon`（`TimelineToolbar.tsx:370`），只在 hover 时出现；`disabled` 按钮又不产生 hover 提示链。本键（`'Soon'` / `'即将推出'`）全仓一处未读 | 在转场按钮内渲染文字角标，见下 |
| `timeline.shortcuts.transitionsShortcut` | **删** | 值为 `'T'`，但全仓**无任何 `T` 键处理器**（评审实测）。转场尚未上线，渲染一个不生效的快捷键比不渲染更糟 | 删 `en`/`zh` 两处 + 类型接口一处 |
| `scriptPanel.header.segmentsCount` | **删** | `ScriptPanel.tsx:1663` 实际用 `workbench.script.summary`；二者是同一事实的两份实现，留着就是下一次 `#5` 的种子 | 删两处 + 类型一处 |
| `scriptPanel.header.sentencesCount` | **删** | 同上 | 同上 |
| `workbench.segmentRefusals.notOnTimeline` | **保（`live`）** | ~~v1 判「删」~~ **已推翻**（P0-1）：`useSegmentCommands.ts:180-181` 经局部别名 `refusals[...]` 在运行时读取，`:250/300/309` 会把它的文案弹成 toast。删了就是 `undefined` | **不改代码**；仅台账登记 `live` + 理由 |
| `storyboardScriptTab.estimatedDuration` | **保（保留双键）** | 整片总时长 vs 逐段时长，语义不同，合并会丢信息（v1 §9 已登记） | 不改 |

**为什么 `notOnTimeline` 与面板级提示不重复（P0-1 的核心论据）。**
两者触发时机不同，不是同一事实的两份实现：

| 触发点 | 场景 | 键 | 去重 |
|---|---|---|---|
| `TimelinePanel.tsx:1560` | 有脚本、时间轴为空 → 面板级横幅 | `timeline.trackBar.scriptNotOnTimeline` | 有（`sessionStorage`，`:197`） |
| `useSegmentCommands.ts:250/300/309` | 用户对**某一段**执行命令被拒 → toast | `workbench.segmentRefusals.notOnTimeline` | 无（一次性 toast，天然不累积） |

面板横幅回答「为什么时间轴是空的」；toast 回答「我刚才点的那一下为什么没生效」。
删掉后者，用户在「调整时长被拒」时只会看到一个空白 toast。

**`comingSoonBadge` 的接线细节（唯一一条「接」）。**

现状是**两重标记都不含文字**：按钮被 `opacity-40`（`TimelineToolbar.tsx:389`）压暗，
外加一枚 1.5px 琥珀色圆点（`:406-412`，`absolute top-0.5 right-0.5 ... bg-amber-500`）。
v1 说「视觉上只有 `opacity-50`」不实（评审 P1-2）。本轮在**保留圆点**的前提下加文字角标：

- **定位必须内缩，不能外扩（P0-4 修正）**。`video-editing.css:560-564` 给
  `.timeline-toolbar button` 设了 `overflow: hidden`，任何 `-top-1 / -right-1` 的外扩
  都会被裁掉。可行做法二选一，实施时优先 A：
  - **A（推荐，不改几何）**：不新增定位元素，把文字角标放在按钮**下方**的
    in-flow 位置——但 `w-7 h-7` 的按钮没有余量，故 A 实际退化为 **把圆点换成文字**：
    用 `absolute inset-0 flex items-center justify-center` 覆盖层显示 `Soon`（9px），
    图标本身降到 `opacity-30` 作背景。这在 `padding box` 内，不会被裁。
  - **B（改几何）**：给转场按钮加 `w-auto px-1`（不再是 `w-7`），让 `Soon` 作为
    图标右侧的 in-flow 文本。宽度变化会让工具栏整体位移 1 格，需人工确认不挤压相邻按钮。
- **视觉**：`text-[9px] leading-none text-amber-500`，与既有圆点同色系，不引入新色；
- **无障碍**：角标 `aria-hidden="true"`。`aria-label`（`:397-401`）已经给出
  `${label} — ${featureComingSoon}` 的完整语义，角标只解决**视觉可见性**，不重复朗读；
- **AC-C3 改为结构断言（P2-6）**：jsdom 的 `getBoundingClientRect` 恒返回全 0，
  几何比较会平凡通过、什么也没证明。改为断言角标节点的祖先链上**不存在**
  `-top-` / `-right-` / `-bottom-` / `-left-` 这类负向外扩类，且不引入 `overflow-visible`；
  再辅以真机截图人工确认（写入 `acceptance.md`）。

### 2.3 WP-C：`#12` 的视觉层级复核

角标接上之后，转场按钮与相邻可用按钮的差异变成「压暗 + 琥珀圆点 + 文字」三重信号，
满足审计 `#12` 的「视觉弱于相邻可用按钮」。**不新增强度**（不加红色、不加动效），
避免一个未上线功能在工具栏里反而更显眼。

**关于 `E` 键（评审 P1-4 推翻 v1 的说法）。** v1 写「`E` 只触发特效（上一轮已改）」，
并据此设计 AC-C4「按键后 `onAddTransition` 未被调用」。实测**不成立**：

- 全 `src` 生产代码扫描 `key === 'e'/'E'`、`toUpperCase() === 'E'`、`case 'E':` 等形态：**0 命中**；
- `effectsShortcut: 'E'`（`i18n.ts:6156` / `10890`）只被 `TimelineToolbar.tsx:342` 取来
  拼进 tooltip 文本（`:372`），**没有任何 keydown 监听器消费它**；
- `TimelinePanel.tsx` 确有 4 处 `keydown` 监听（`:624`、`:818`），但都无 `E` 分支。

因此在当前树上，「按 `E` 不会触发转场」是**平凡真**——因为按任何键都不会触发转场。
按 v1 写的 AC-C4 会绿得毫无意义，且会让人误以为快捷键已接线。

**v2 处置**：本轮**不实现** `E` 快捷键（属功能开发，超出「文案落地」范围），
但把 AC-C4 改成**能红的判据**——断言「工具栏源码中不存在对转场的 `E` 绑定」，
并断言 tooltip 文案里的 `(E)` 只出现在**特效**按钮而非转场按钮。
若后续轮次实现快捷键，该断言会强制同步更新，不会静默失效。

### 2.4 WP-D：两条判据（防复发）

**判据 D1：向下棘轮 `I18N_DEAD_CEILING`。**

- 常量落 `src/lib/__tests__/noDeadI18nKeys.test.ts`，初值 **225**；
- 测试体调用与 `scripts/scan_dead_i18n_keys.py` 同构的扫描（在测试内用 Node fs 实现，
  不依赖 Python），断言 `dead.length <= I18N_DEAD_CEILING`；
- 失败信息必须列出**新增**死键的名字与父命名空间（对比台账基线文件，见 §4.1），
  而不是只报「226 > 225」；
- 棘轮语义与前几轮的 `ISOFORMAT_CEILING` 一致：**只许降**。任何一轮把新键写在字典里
  却忘了渲染，测试立刻红并点名。

**225 这个数怎么来的（评审自查修正）。** 230 的基线里含本轮裁决的 5 个键，
实施后逐个消失，**每个都减 1**，但**理由各不相同**：

| 键 | 实施后的去向 | 对计数的影响 |
|---|---|---|
| `timeline.toolbar.comingSoonBadge` | 接线后有了渲染点，不再是死键 | −1 |
| `timeline.shortcuts.transitionsShortcut` | 从字典删除 | −1 |
| `scriptPanel.header.segmentsCount` | 从字典删除 | −1 |
| `scriptPanel.header.sentencesCount` | 从字典删除 | −1 |
| `workbench.segmentRefusals.notOnTimeline` | **键保留**，但 D3 让扫描器不再报它 | −1 |

`230 − 5 = 225`。

> **要点：`notOnTimeline` 的 `−1` 不是「删掉了」，而是「不再被误报了」。**
> 这正是 v1 与 v2 的分水岭：v1 把这一条算作「删除」，数值巧合也是 225，但方向是错的
> （真去删会把 toast 变成 `undefined`）。v2 的 225 建立在 D3 生效之上——
> **若 D3 未实现，扫描器仍会报 230，棘轮立刻红**，这恰好是我们要的保险。

**`ceiling` 的口径（P1-6 修正）。** v1 只写「`ceiling` 必须等于 `keys.length`」，
但没说 `keys` 是「扫描器原始输出」还是「扣掉 `live` 之后」。v2 定义为：

```
keys      = 实施后扫描器的实际输出（D3 已生效），逐条列出，尚未裁决
ceiling   = keys.length
live 条目 = 不进 keys，且测试断言：扫描器「不得」报出它（这是 D3 的验收，不是豁免）
freeze/wire/delete 条目 = 不进 keys
```

与 v1 的关键差别：**`live` 不是「从 keys 里减掉的豁免」**，而是**「必须被扫描器排除」的正向断言**。
这样 `live` 无法被当作掩盖真死键的通道（R-8 / AC-D6）：

```
断言一：scanDeadKeys().length === ceiling        // 225
断言二：∀ d ∈ dispositions where action === 'live'：scanDeadKeys() 不含 d.key
断言三：∀ d ∈ dispositions where action === 'live'：i18n.ts 仍含 d.key
```

**判据 D2：断盲区规则（针对测试本身）。**

新增规则写入测试文件头部注释并由 D1 的失败信息提示：**新增文案键时，必须同时
满足三者之一**——(a) 在同一次提交里有渲染点；(b) 在台账 `dispositions` 里有一条
带 `reason` 的 `freeze` 记录；(c) 属于 §1.2 列出的 4 类假阳性形态，并在台账登记 `live`。
仅有 `expect(t.x).toBeTruthy()` 的测试**不再视为覆盖**。

理由已在 §0.1 第 3 条取证：`i18nAgentToolkit.test.ts:129-130` 这类存在性断言是
230 个死键与全绿测试长期共存的直接原因。

**判据 D3：扫描器必须识别别名读取（P0-2 修正）。**
这是本轮新增的第三条判据，直接堵住 P0-1 的根因。扫描器在收集「计算索引」时，
除现有的 `标识符[` 之外，还必须收集**赋值形态**：`const X = <表达式含某个 t 子树>`。
实现方式（Node 版，与 Python 版同构）：

1. 先收集所有 `const|let <name> = ...t.<ns>...` 形式的别名映射 `name → ns`；
2. 再把 `<name>[` 视为对 `ns` 的计算索引消费；
3. 这样 `refusals[REFUSAL_KEYS[reason]]` 会让 `workbench.segmentRefusals` 整棵子树豁免。

落判据前必须复跑两端，确认 `notOnTimeline` **不再出现在死键列表里**（AC-D5）。
若只在测试端实现、Python 脚本端不实现，两端数字会永久差 1（§8 R-7）。

---

## 3. 文件 / 模块变更计划

| # | 文件 | 类型 | 意图 |
|---|---|---|---|
| 1 | `src/lib/i18n.ts` | 改 | ① `workbench.segmentCard.duration` **保持裸值** `'{value}s'`（`:8605` / `:13336`），新增 `workbench.segmentCard.estimatedDuration` = `'Est. {value}s'` / `'预估 {value}s'`（§2.1 按来源分流）；② 删 **3 个**死键的 `en` 条目：`:6157` / `:6679` / `:6680`（`:6147` 保留待接线，`:8806` **保留**——它是活键，P0-1）；③ 删对应 `zh` 条目（`:10891` / `:11411` / `:11412`），`:10881` / `:13537` 保留；④ 删对应类型接口声明（`:1259` / `:2139` / `:2140`），`:1249`（`comingSoonBadge`）与 `:4106`（`notOnTimeline`）**保留** |
| 2 | `src/components/video/components/SegmentCard/SegmentCard.tsx` | 改 | 入参由 `durationSeconds` 改为 `{ seconds, source }`（或等价双字段），`:165` 按 `source` 选 `duration` 或 `estimatedDuration`（§2.1） |
| 3 | `src/components/video/components/SegmentCard/SegmentCardList.tsx` | 改 | `:181` 从 `resolveSegmentDuration` 旁路取来源标记，决定 `source: 'timeline' \| 'estimate'` |
| 4 | `src/components/video/timeline/TimelineToolbar.tsx` | 改 | 在 `comingSoon` 分支（`:386-412`）渲染**内缩**的文字角标，文本 `t.timeline.toolbar.comingSoonBadge`，`aria-hidden`。**不得**使用负向外扩类（P0-4） |
| 5 | `src/lib/__tests__/noDeadI18nKeys.test.ts` | 新增 | D1 棘轮 + D2/D3 规则；含内嵌扫描器（含别名识别）与台账比对 |
| 6 | `src/lib/__tests__/__fixtures__/i18n-dead-baseline.json` | 新增 | 台账：**225** 条死键基线 + `dispositions`（`wire` 1 / `delete` 3 / `live` 1 + `freeze` 若干），棘轮降值时同步更新 |
| 7 | `src/components/video/components/SegmentCard/__tests__/SegmentCard.duration.test.tsx` | 新增 | 钉住 `#21`：实测来源渲染裸值、估计来源渲染「预估」（en/zh 各一例） |
| 8 | `src/components/video/timeline/__tests__/TimelineToolbar.comingSoon.test.ts` | **改（不是新增！）** | 该文件**已存在**（2026 字节 / 5 条断言，评审 P0-3），v1 误标为新增。本轮**追加**角标断言，**保留**原有 3 条（effects 不得 comingSoon、handleAddEffect 不得回退成 featureComingSoon、comingSoon+disabled 标记） |
| 9 | `src/lib/__tests__/i18nKeysRemoved.test.ts` | 新增 | 钉住 3 个被删键**确实不再存在**，并钉住 `notOnTimeline` / `comingSoonBadge` **仍存在**（P0-1 防回归） |
| 10 | `CLAUDE.md` | 改 | 在 i18n 小节补一条不变量：文案键必须有渲染点、台账 `freeze` 或 `live` 记录之一；死键上限 **225** 只降不升 |

**文档（本轮同时产出）**

| # | 文件 | 类型 | 意图 |
|---|---|---|---|
| 11 | `docs/plans/audit-261202-ui-coherence/spec.md` | 新增 | 本文件（设计节点唯一交付物） |
| 12 | `docs/plans/audit-261202-ui-coherence/acceptance.md` | **实施轮产出，本轮不创建** | 实施后逐条填验收记录（结构同前几轮） |

> 说明：第 1–10 行是代码与测试变更，属**实施轮**（节点 #2）的范围。
> 本设计节点（节点 #0）只交付第 11 行 `spec.md` 与本文件引用的取证脚本，
> 不改任何源码——这是任务书「Do not modify any source file outside `docs/plans/<feature>/`」的要求。
>
> **与 v1 的差异（评审后）**：行 2/3 由「不改代码」变为「改」（P2-5 按来源分流）；
> 行 4 编号由 3 后移并新增行 3；行 8 由「新增」改为「改」（P0-3）；行数由 9 增至 10。

**随文档交付的取证脚本（v1 产物，仍在 `scripts/`）**

| 脚本 | 作用 |
|---|---|
| `scripts/probe_round4.py` | 22 条验收信号的粗扫（键/行号存在性） |
| `scripts/probe_round4_keys.py` | 审计相关键的渲染点计数 |
| `scripts/probe_round4_detail.py` | 输出指定行区间原文（证据引用） |
| `scripts/scan_dead_i18n_keys.py` | 死键全量扫描（230），§1.2 的数字来源 |

> 本次评审（节点 #1）**未新增任何脚本文件**：任务书限定「Modify only `spec.md`」，
> 因此全部复核证据都用内联命令取得，复跑方式见文末附录 C1–C4。

---

## 4. 接口设计

本轮不新增 REST / WebSocket / CLI 端点，但新增两个**内部契约**，必须严格按签名实现。

### 4.1 台账文件契约

`src/lib/__tests__/__fixtures__/i18n-dead-baseline.json`：

```json
{
  "measuredAt": "2026-12-05",
  "method": "translated-twice + no-literal-reference + namespace-not-computed + alias-index (D3)",
  "ceiling": 225,
  "keys": [
    { "key": "addToTimelineTooltip", "namespace": "materialsPanel" }
  ],
  "dispositions": [
    {
      "key": "timeline.toolbar.comingSoonBadge",
      "action": "wire",
      "reason": "审计 #12 要求可见『即将推出』文字标记；接线后不再是死键，故不计入 keys",
      "ref": "src/components/video/timeline/TimelineToolbar.tsx"
    },
    {
      "key": "timeline.shortcuts.transitionsShortcut",
      "action": "delete",
      "reason": "值为 'T' 但全仓无任何 T 键处理器；渲染不生效的快捷键比不渲染更糟",
      "ref": "src/lib/i18n.ts"
    },
    {
      "key": "scriptPanel.header.segmentsCount",
      "action": "delete",
      "reason": "ScriptPanel.tsx:1663 实际使用 workbench.script.summary，同一事实两份实现",
      "ref": "src/components/video/ScriptPanel.tsx"
    },
    {
      "key": "scriptPanel.header.sentencesCount",
      "action": "delete",
      "reason": "同上，与 segmentsCount 同族",
      "ref": "src/components/video/ScriptPanel.tsx"
    },
    {
      "key": "workbench.segmentRefusals.notOnTimeline",
      "action": "live",
      "reason": "扫描器假阳性（D3 别名读取）：useSegmentCommands.ts:180 把 t.workbench.segmentRefusals 赋给局部变量 refusals，:181 以 refusals[REFUSAL_KEYS[reason]] 读取；:250/300/309 渲染为 toast。键必须存在，不计入 keys",
      "ref": "src/components/video/hooks/useSegmentCommands.ts"
    }
  ]
}
```

约束（v2 重写，P1-6）：

- `action` 取值扩为 **`'wire' | 'delete' | 'freeze' | 'live'`**。v1 只有前三者，
  无法表达 P0-1 那种「扫描器报死、实际是活键」的合法状态；
- `ceiling` **必须**等于 `keys.length`，且 `keys` 是**扫描器输出减去 `live` 条目**。
  测试同时断言这两者相等，防止有人只改 `ceiling` 不改 `keys` 来「修绿」；
  并额外断言：**每条 `live` 记录都必须不在 `scanDeadKeys()` 输出里**（这是 D3 的验收，不是豁免）；
- `freeze` / `live` 的 `reason` 均不少于 20 字符（`live` 还必须写明**为什么是假阳性**）；
- `wire` / `delete` 的键**不得**出现在 `keys` 里；
- **`live` 的键必须仍然存在于 `i18n.ts`**——若某轮真的删了它，本条台账即为过期，
  测试须红（防止用 `live` 当挡箭牌掩盖一次误删，见 §6.2 AC-D6）。

### 4.2 棘轮测试契约

```ts
// src/lib/__tests__/noDeadI18nKeys.test.ts
const I18N_DEAD_CEILING = 225;   // 只许降；降值须同步 i18n-dead-baseline.json

function scanDeadKeys(): Array<{ key: string; namespace: string }>;

it('no new dead i18n key', () => {
  const dead = scanDeadKeys();
  const baseline = new Set(baselineKeys);
  const added = dead.filter(d => !baseline.has(`${d.namespace}.${d.key}`));
  expect(added, `新增死键（必须接线或登记 freeze）：${added.map(d => `${d.namespace}.${d.key}`)}`)
    .toHaveLength(0);
  expect(dead.length).toBeLessThanOrEqual(I18N_DEAD_CEILING);
});

it('ceiling matches the ledger arithmetic', () => {
  const live = dispositions.filter(d => d.action === 'live');
  expect(scanDeadKeys().length).toBe(I18N_DEAD_CEILING + live.length);
});
```

`scanDeadKeys` 必须与 `scripts/scan_dead_i18n_keys.py` **同构**（同判据、同排除规则、
**同 D3 别名识别**），否则两端数字会永久漂 1（§8 R-7）。实现时把四条规则各写一个用例钉住：

| 用例 | 构造 | 期望 |
|---|---|---|
| （a） | 假键 `__probe_dead__` | 被扫出 |
| （b） | 被 `t.errors[code]` 直接消费的命名空间成员 | **不被**扫出 |
| （c） | 被别名消费：`const r = t.workbench.segmentRefusals; r['notOnTimeline']` | **不被**扫出（D3，P0-2） |
| （d） | 单语键（只有 `en` 一处字面量） | **不被**扫出（不满足「译了两遍」） |

### 4.3 死键扫描脚本 CLI

```bash
python -X utf8 docs/plans/audit-261202-ui-coherence/scripts/scan_dead_i18n_keys.py
# 输出：translated-twice entries / production files scanned / distinct identifiers used / DEAD 计数与清单
```

只读、无参数、无副作用；仅用标准库。Windows 下必须带 `-X utf8`，
否则 GBK 控制台会在输出含中文的键值时报 `UnicodeEncodeError`（本轮已踩过一次）。

---

## 5. 数据模型

本轮无数据库变更，无新表、无新字段、无破坏性 DDL。涉及的「数据」只有两类内存/文件形状：

**（1）死键记录**（扫描输出，不落盘）

| 字段 | 类型 | 说明 |
|---|---|---|
| `key` | `string` | i18n 键名，如 `comingSoonBadge` |
| `namespace` | `string` | 父命名空间点分路径，如 `timeline.toolbar` |
| `localeEntries` | `number` | 字面量条目数，`>= 2` 才纳入判定 |

**（2）台账记录**（落盘，§4.1）

| 字段 | 类型 | 约束 |
|---|---|---|
| `ceiling` | `number` | `=== keys.length` |
| `keys[].key` | `string` | 唯一 |
| `keys[].namespace` | `string` | 非空 |
| `dispositions[].action` | `'wire' \| 'delete' \| 'freeze' \| 'live'` | 必填；`live` 为 v2 新增（P0-1） |
| `dispositions[].reason` | `string` | `freeze` / `live` 时 `>= 20` 字符；`live` 须说明假阳性成因 |
| `dispositions[].ref` | `string` | 仓内相对路径 |

---

## 6. 测试与验收标准

### 6.1 先红后绿（实施顺序强制）

第 3 轮评审的条件 C1 已确立「先红后绿」原则，本轮沿用。每个新测试必须先在**未改源码**的树上
观测到红，并把红的输出摘要写入 `acceptance.md`。特别地：

- `SegmentCard.duration.test.tsx` 先红：当前估计来源也渲染裸 `8.5s`，断言「含预估语义」必失败；
- `TimelineToolbar.comingSoon.test.ts` **追加的角标用例**先红（既有 5 条**保持绿**，
  若追加改动把原有断言弄红，说明改坏了既有保护，必须回退 —— P0-3）；
- `noDeadI18nKeys.test.ts` 先红：`ceiling=226` 而实测 `230`；
- `i18nKeysRemoved.test.ts` 先红：3 键当前仍存在。

### 6.2 逐条验收

| ID | 对应 | 断言 | 可执行检查 |
|---|---|---|---|
| `AC-A1` | `#21` | **估计来源**的片段卡片含预估语义 | 渲染后文本匹配 `/预估 \d+\.\ds/`（zh）与 `/Est\. \d+\.\ds/`（en） |
| `AC-A1b` | `#21` | **实测来源**的片段卡片**不得**出现「预估」 | 同一组件传 `source: 'timeline'` 时文本匹配 `/^\d+\.\ds$/`，且不含 `预估` / `Est.` |
| `AC-A2` | `#21` | 时间轴侧仍为「实际时长」，未被本轮改动 | `TrackContainer` 渲染结果匹配 `实际时长` |
| `AC-A3` | `#21` | 两侧措辞可区分（**改为可判定**，P2-4） | zh：片段侧匹配 `/预估/`、时间轴侧匹配 `/实际/`；且片段侧**不得**包含「实际」。en：片段侧匹配 `/Est\./`、时间轴侧匹配 `/Actual/`；且片段侧**不得**包含 `Actual` |
| `AC-B1` | 死键 | `scriptPanel.header.segmentsCount` 不出现在 `i18n.ts` | 源码断言 0 命中 |
| `AC-B2` | 死键 | `scriptPanel.header.sentencesCount` 不出现在 `i18n.ts` | 同上 |
| `AC-B3` | 死键 | `timeline.shortcuts.transitionsShortcut` 不出现 | 同上 |
| `AC-B4` | 死键 | **反向**：`workbench.segmentRefusals.notOnTimeline` **仍然存在**（v1 此条写反，P0-1） | `i18n.ts` 中该键 en/zh 各 1 命中；`useSegmentCommands.ts:181` 仍能取到非空字符串 |
| `AC-B5` | 死键 | 上述 **3** 键的类型声明同时删除；**保留**键的类型声明**不得**删除 | `tsc --noEmit` 无新增错误（基线 27 条）。`:1249` / `:4106` 仍在 |
| `AC-B6` | 死键 | 台账自洽 | `ceiling === keys.length`；且每条 `live` 记录**不在** `scanDeadKeys()` 输出中 |
| `AC-C1` | `#12` | 转场按钮 `disabled` | 属性断言（既有用例已覆盖，不得回退） |
| `AC-C2` | `#12` | 有**可见文字**角标且 `aria-hidden` | DOM 断言：转场按钮内存在文本 `Soon` / `即将推出`，且该节点 `aria-hidden="true"` |
| `AC-C3` | `#12` | 角标不被裁切（**改为结构断言**，P2-6） | jsdom 无法测布局：断言角标节点祖先链上**无** `-top-` / `-right-` / `-bottom-` / `-left-` 负向外扩类，且未引入 `overflow-visible`。真机截图另行人工确认 |
| `AC-C4` | `#12` | 转场**无** `E` 快捷键绑定（**改为能红**，P1-4） | 断言 `TimelineToolbar.tsx` 中 `id: 'transitions'` 段落内不含 `effectsShortcut` / `shortcut:`；且全仓无 `E` 键处理器时该断言仍成立（不依赖「按了没反应」这种平凡真） |
| `AC-D1` | 棘轮 | `scanDeadKeys().length <= 226` | 单测 |
| `AC-D2` | 棘轮 | 新增死键单独点名失败 | 构造假键用例 |
| `AC-D3` | 棘轮 | `t.errors[code]` 型命名空间不被误报 | 构造用例 |
| `AC-D4` | 棘轮 | 台账与扫描两端同构 | 同一夹具下两端结果一致 |
| `AC-D5` | 棘轮 | **别名读取被识别**（P0-2） | `scanDeadKeys()` 结果中**不含** `notOnTimeline`；Python 脚本复跑同样不含，两端计数一致 |
| `AC-D6` | 棘轮 | `live` 台账不得掩护误删 | 构造用例：把 `notOnTimeline` 从字典删掉 → 测试必须红（提示「live 记录过期」） |
| `AC-E1` | 全局 | 既有 22 条不回归 | 见 §6.3 全部门全绿 |
| `AC-E2` | 全局 | 类型不劣化 | `npm run type-check` 新增错误 0（基线 27） |

### 6.3 回归门（必须全跑，不得裁剪）

**修正（P1-5）**：v1 的门漏了三类宿主测试。补全如下，共 12 条：

```bash
# ① 本轮新增/修改的测试（4 条，必须绿）
npx vitest run src/lib/__tests__/noDeadI18nKeys.test.ts
npx vitest run src/lib/__tests__/i18nKeysRemoved.test.ts
npx vitest run src/components/video/components/SegmentCard
npx vitest run src/components/video/timeline/__tests__/TimelineToolbar.comingSoon.test.ts

# ② i18n 字典的全部既有测试（P1-5 补：改 i18n.ts 必须跑）
npx vitest run src/lib/__tests__/authI18nParity.test.ts
npx vitest run src/lib/__tests__/i18nAgentToolkit.test.ts src/lib/__tests__/i18nYolo.test.ts
npx vitest run src/lib/__tests__

# ③ 工具栏三个既有测试（P1-5 补：v1 只跑了其中一个，且后缀写错）
npx vitest run src/components/video/timeline/__tests__/TimelineToolbar

# ④ 改动文件的宿主目录（P1-5 补 hooks 目录）
npx vitest run src/components/video/components   # 上轮 828 passed
npx vitest run src/components/video/workbench    # 上轮含在 236 内
npx vitest run src/components/video/projects     # 上轮含在 236 内
npx vitest run src/components/video/hooks        # P1-5 新增：useSegmentCommands 宿主
npx vitest run src/components/settings           # 上轮 141 passed
npm run type-check
```

**判据**：①②③ 与 `SegmentCard` 必须全绿；④ 各目录计数不得低于上轮记录
（`video/components` 828、`settings` 141、`workbench+projects` 236）。
类型检查以「新增错误 = 0」判定，基线 **27** 条为既有问题（本轮实测 `npm run type-check`
输出 27 条 `error TS`，与第 3 轮记录一致，已复跑确认）。

### 6.4 既有失败边界

`src/lib/video-editing-agent` 目录存在**既有失败**（第 3 轮记录为 `19–20 failed / 46–48 files`，
根因为 `No such built-in module: node:` 与 `tools/index.ts:144` 的
`__vite_ssr_import_59__`）。本轮不涉及该目录，**不修**；但若本轮跑该目录时
失败数**多于** 20，视为本轮回归并必须排查。

---

## 7. 实施顺序

1. **测试先行**（源码未改）：新增 §3 表第 5/7/9 行的 3 个测试文件，**追加**第 8 行既有测试的用例，
   逐个复跑确认红（其中第 8 行是「追加用例红、既有 5 条保持绿」），把红输出摘要记入 `acceptance.md`；
2. **改值分流**（WP-A）：`i18n.ts` 新增 `workbench.segmentCard.estimatedDuration`，
   `SegmentCard.tsx` 按 `source` 选键，`SegmentCardList.tsx` 传来源；
   复跑 `SegmentCard.duration.test.tsx` 转绿（含 AC-A1b 实测来源不出现「预估」）；
3. **接线**（WP-C）：`TimelineToolbar.tsx` 加**内缩**角标（不得负向外扩），
   复跑 `TimelineToolbar.comingSoon.test.ts` 转绿且既有 5 条仍绿；
4. **删键**（WP-B）：按 §2.2 删 **3** 键的 en/zh/类型三处
   （**不要动** `comingSoonBadge` 与 `notOnTimeline`），复跑 `i18nKeysRemoved.test.ts` 转绿，
   同时跑 `npm run type-check` 确认新增错误为 0；
5. **给扫描器补 D3**（P0-2）：Python 脚本与 Node 版同时加别名识别，
   复跑两遍确认 `notOnTimeline` 从双方输出中消失且计数一致；
6. **落台账**：写 `i18n-dead-baseline.json`（`ceiling: 225` + 5 条 `dispositions`），复跑
   `noDeadI18nKeys.test.ts`，确认 `scanDeadKeys().length === 225`，
   且每条 `live` 记录都不在其中（D3 生效）；
7. **全门复跑**：§6.3 的 12 条命令全跑，计数不得低于上轮记录；
8. **文档**：`CLAUDE.md` 补不变量；写 `acceptance.md`（含真机角标截图确认）；
9. **提交**：`git add` 逐个具体路径（严禁 `git add -A` / `git add .`），
   commit 前缀 `feat:`。

---

## 8. 风险与缓解

| ID | 风险 | 等级 | 缓解 |
|---|---|---|---|
| R-1 | 死键扫描有假阳性（`t[var]`、`Object.entries` 全量遍历、跨文件透传、**别名下标**），230 是上界而非精确值 | 中 | 棘轮按**上界**设计（只降不升），D2 只对「**新增**死键」硬失败；`freeze` / `live` 两条通道允许不精确的上界存在。**别名形态已实测发生**（P0-1），已由 D3 堵住 |
| R-2 | 删 `scriptPanel.header.segmentsCount` 等 3 键时，若有未扫描到的动态读取点，运行时会渲染 `undefined` | 中 | **v1 的删 4 键里已有 1 个（`notOnTimeline`）就是这样被误删的**（P0-1）。v2 因此要求：删除前对每个键跑 `grep -rn "<键名>" src` **全量含测试**，并人工确认该命名空间**没有**「先赋给局部变量再下标」的读取；`AC-B5` 用类型检查兜底 |
| R-3 | 角标被 `.timeline-toolbar button { overflow: hidden }` 裁切 | **高**（v1 判为中，实为必然发生） | 方案已改为**内缩**（§2.2 A 案），不依赖负向外扩；`AC-C3` 改为结构断言 + 真机截图 |
| R-4 | 改 `duration` 值影响快照类断言 | 低 | 实测 `SegmentCard.test.tsx:101` 传了 `8.5` 但**未断言文本**；v2 反而**主动补**文本断言（AC-A1/A1b） |
| R-5 | 「预估」措辞在英文下 `Est.` 可能被读成 East | 低 | 片段卡片语境唯一，且 `Actual` / `实际时长` 在另一侧；v2 已按来源分流，实测值不再带 `Est.` |
| R-6 | 本轮只裁决 5 个键，剩余 226 个仍躺在字典里 | 中 | 这是**有意**的范围取舍：本轮建立「可下降的棘轮 + 显式台账」两个机制，逐轮清理；台账本身就是后续轮次的待办清单 |
| R-7 | `noDeadI18nKeys.test.ts` 在 Node 里重实现一遍扫描器，可能与 Python 版漂移 | **高**（v1 判为中） | 两端必须**同时**实现 D3；`AC-D4`/`AC-D5` 用同一夹具比对，**任一端漏实现都会红**。这是 P0-2 的直接教训：v1 只写了 Python 版就已经判错了一个键 |
| R-8 | **（新增）** `live` 通道被当作「免死金牌」，把真死键也登记成 `live` 混过去 | 中 | `AC-D6` 构造用例：`live` 的键若从字典消失，测试必须红；且 `live` 的 `reason` 必须写明具体代码行号（§4.1） |
| R-9 | **（新增）** 按来源分流需要改 `SegmentCard` 的 props，可能影响 `SegmentCard.test.tsx` 现有 3 个用例 | 中 | 保留 `durationSeconds` 作为兼容入口或在同一提交内改测试；`AC-E1` 的 `SegmentCard` 目录必须绿 |

---

## 9. 未纳入本轮（显式登记，防止被误认为遗漏）

| 项 | 原因 | 去向 |
|---|---|---|
| 剩余 226 个死键的逐条裁决 | 单轮无法安全裁决（多数位于 `scriptGenerationModal` 等历史命名空间） | 台账已记录，后续轮次按命名空间分批清理，棘轮保证不增 |
| `E` 快捷键的实际实现 | 属功能开发，不属「文案落地」；当前全仓无 `E` 处理器（P1-4） | 单独立项；本轮只钉住「转场不得声明 `E`」（AC-C4） |
| `#11` 建议的「设置分类重命名/合并」 | 牵动 `CATEGORY_METADATA` 与 5 处注册点，属产品决策 | 沿用第 1 轮登记的独立条目 |
| `#10` 移动端完整适配 | 桌面产品，本轮只保证窄屏可达（已在第 1 轮完成） | 不做 |
| `#13` 回收站 UI 的「已删除」筛选打磨 | 撤销 + 软删除已落地并通过验收 | 不做 |
| `storyboardScriptTab.estimatedDuration` 与片段级预估的合并 | 语义不同（整片总时长 vs 逐段），合并会丢失信息 | 保留双键，已在 §2.1 说明 |
| `src/lib/video-editing-agent` 既有失败 | 与本轮无关，`git stash` 可原样复现 | 不修（§6.4） |

---

## 10. 评审要点（**v1 用；v2 已由节点 #1 完成，保留供追溯**）

> v1 提的 5 点已全部复核，结论见文首「评审记录」。其中第 3 点（「4 删 1 接是否成立」）
> 正是 P0-1 的入口：`notOnTimeline` 那一条「删」不成立，已改为「保（`live`）」。
> 第 5 点（「回归门是否够」）不成立，已补 3 类宿主测试（P1-5）。
> 第 4 点（「改值不改键是否安全」）表面成立但结论不够：`durationSeconds` 可能已是实测值，
> 故改为按来源分流（P2-5）。

请重点核对以下 5 点，全部可在当前树上复跑，不必采信本文自述：

1. **§1.1 的 22 条判定**：任取 5 条（建议 `#1` `#5` `#12` `#17` `#21`），
   用本文给出的 `文件:行号` 打开源码核对。若某条判定与源码不符，请具体指出。
2. **§1.2 的 230 是否可信**：跑 `python -X utf8 …/scan_dead_i18n_keys.py`，
   对照 `distinct identifiers used: 6986` 与 `production files scanned: 1075`。
   若你认为假阳性过高，请给出至少一个未覆盖的动态读取形态，我会把它补进判据。
3. **§2.2 的裁决是否成立**：特别是 `notOnTimeline` 与 `scriptPanel.header.segmentsCount`
   这两条——请核对 `TimelinePanel.tsx:1560` 与 `ScriptPanel.tsx:1663`
   是否真的已经覆盖了同一事实。若未覆盖，对应条目应改为「接」或「保」。
4. **§2.1 按来源分流是否必要**：请自行 `grep -rn "segmentCard.duration" src`
   确认消费者只有 1 处，并核对 `segmentLinks.ts:404-413` 的取值链。
5. **§6.3 回归门是否够**：核对本轮 5 个改动文件的宿主测试目录是否全部在门内。

---

## 附录：复跑命令（评审证据逐条可核）

### A. v1 的 4 个只读脚本（仍在 `scripts/`）

```bash
python -X utf8 docs/plans/audit-261202-ui-coherence/scripts/probe_round4.py
python -X utf8 docs/plans/audit-261202-ui-coherence/scripts/probe_round4_keys.py
python -X utf8 docs/plans/audit-261202-ui-coherence/scripts/probe_round4_detail.py
python -X utf8 docs/plans/audit-261202-ui-coherence/scripts/scan_dead_i18n_keys.py
```

### B. 复核 P0-1：`notOnTimeline` 是活键（不新增脚本，内联即可）

```bash
# B1 别名表与读取点：应看到 'not-on-timeline': 'notOnTimeline' 与 refusals[...]
findstr /n /c:"REFUSAL_KEYS" /c:"refusals[" src\components\video\hooks\useSegmentCommands.ts

# B2 三个真实调用点（250 / 300 / 309）
python -X utf8 -c "L=open('src/components/video/hooks/useSegmentCommands.ts',encoding='utf-8').read().splitlines();[print(n,L[n-1]) for n in range(244,312) if 'refusalMessage' in L[n-1]]"

# B3 该 reason 确实会被产出
findstr /n /c:"refuse('not-on-timeline')" src\components\video\lib\segments\segmentCommands.ts
```

### C. 其余复核点

```bash
# C1 P0-3：该测试文件已存在（不是"新增"）
dir /b src\components\video\timeline\__tests__\TimelineToolbar*
findstr /n /c:"comingSoon: true" /c:"featureComingSoon" src\components\video\timeline\__tests__\TimelineToolbar.comingSoon.test.ts

# C2 P1-5：宿主测试盘点
dir /b src\components\video\timeline\__tests__\*.test.ts | find /c ".test.ts"
dir /b src\lib\__tests__\*.test.ts | find /c ".test.ts"
findstr /n /c:"authI18nParity" /dev/null src\lib\__tests__\*   (Windows: dir /b src\lib\__tests__\authI18nParity.test.ts)

# C3 P0-4：按钮自带 overflow:hidden，负向外扩必被裁
findstr /n /c:"overflow: hidden" src\styles\video-editing.css
findstr /n /c:"timeline-toolbar button" src\styles\video-editing.css

# C4 P1-2 / P1-4：已有琥珀圆点；全仓无 E 键处理器
findstr /n /c:"bg-amber-500" src\components\video\timeline\TimelineToolbar.tsx
findstr /s /n /c:"effectsShortcut" src\*.ts src\*.tsx

# C5 P1-3：命名空间是 scriptPanel.header 而非 header
python -X utf8 -c "L=open('src/lib/i18n.ts',encoding='utf-8').read().splitlines();[print(n,repr(L[n-1])) for n in (6677,6679,6680,2137,2139,2140)]"

# C6 死键基线（230）
python -X utf8 docs/plans/audit-261202-ui-coherence/scripts/scan_dead_i18n_keys.py

# C7 类型检查基线（27）
npm run type-check
```

**复跑得到的决定性数字（v2 基线）**

| 指标 | 值 | 来源 |
|---|---|---|
| 死键总数 | 230 | `scan_dead_i18n_keys.py` |
| 译了两遍的条目 | 3001 | 同上 |
| 扫描的生产文件 | 1075 | 同上 |
| 用到的标识符 | 6986 | 同上 |
| `type-check` 既有错误 | 27 | `npm run type-check`（本轮实跑，exit 0） |
| 被推翻的「死键」 | 1（`notOnTimeline`） | 附录 B1–B3 + `useSegmentCommands.ts:180-181` |
| 已存在的工具栏测试 | 3（`comingSoon` / `toolState` / `tooltip`） | 附录 C1 |
| `E` 键处理器 | 0 | 附录 C4 |
| 角标裁切根因 | `.timeline-toolbar button { overflow: hidden }` | 附录 C3 |

---

## 评审结论

**有条件通过。**

v1 的**方向**是对的：`#21` 的残半确实在片段卡片侧、`#12` 确实缺一个可见的「即将推出」标记、
「声明了却不落地」确实是前三轮的共同盲区，建立「向下棘轮 + 显式台账」两个机制也确实是本轮
最该做的事。22 条判定里 FIXED 20 / RESIDUAL 2 的结论经抽查成立。

但 v1 在**执行细节上有 4 个 P0**，其中 2 个会导致实际损害（删掉活键、覆盖既有保护），
2 个会让本轮目标直接落空（角标被裁、棘轮判据本身不准）。上述 P0 与全部 P1 已在 v2 正文逐条修正，
P2 已就地订正。**v2 可以通过进入实施轮**，条件是实施时逐条遵守下列约束。

**放行条件（实施轮必须全部满足，缺一即回退）**

- **C1（对应 P0-1 / P0-2）**：`workbench.segmentRefusals.notOnTimeline` **不得删除**。
  扫描器必须新增 D3 别名识别，且 **Python 与 Node 两端同时实现**；
  验收以 `AC-D5`（两端输出均不含该键）为准。
- **C2（对应 P0-3）**：`TimelineToolbar.comingSoon.test.ts` 是**既有文件**，
  只能**追加**用例，不得重写。既有 5 条断言必须保持绿；
  若追加后原有断言变红，视为实施缺陷。
- **C3（对应 P0-4 / R-3）**：角标**不得使用任何负向外扩类**
  （`-top-*` / `-right-*` / `-bottom-*` / `-left-*`），因为
  `.timeline-toolbar button` 有 `overflow: hidden`。验收以 `AC-C3` 结构断言
  + `acceptance.md` 内的真机截图为准。
- **C4（对应 P1-4）**：`AC-C4` 必须改成「源码里转场不得声明 `E` 绑定」，
  **不得**写成「按 `E` 没反应」——后者在当前树上平凡为真，证明不了任何事。
- **C5（对应 P1-5 / P2-6）**：§6.3 的 12 条命令必须全跑，不得裁剪；
  类型检查以「新增错误 = 0」（基线 27）判定，不得用「总数没涨太多」代替。
- **C6（对应 P2-5 / AC-A1b）**：按来源分流必须真正落地——
  实测来源的片段卡片**不得**出现「预估」二字。若实施时改回「一词到底」，
  本方案的核心主张（不撒谎）即失效，须回退重审。
- **C7（对应 R-8 / AC-D6）**：`live` 台账条目必须能反向失败——
  删掉该键后测试必须红。禁止把 `live` 当作放过真死键的通道。

**已确认无争议、可直接实施的部分**

- `timeline.shortcuts.transitionsShortcut`、`scriptPanel.header.segmentsCount`、
  `scriptPanel.header.sentencesCount` 三键删除（消费者为 0，替代实现确实存在）；
- `timeline.toolbar.comingSoonBadge` 接线（审计 `#12` 明确要求可见标记）；
- 台账 `ceiling` 与「棘轮只降不升」的整体机制；
- `#21` 时间轴侧不动、分镜页双键保留。

以上结论全部基于当前工作树实测（8 个只读脚本可复跑），未修改任何源码，未执行 `git commit`。

---

## 实施过程发现的方案缺陷

> 本节点（实施轮）按任务书要求：**不静默偏离**，凡与 spec v2 不符处一律在此登记并说明
> 实际做法。以下每一条都在当前工作树实测，命令可复跑。

### I-1（P0）§2.4 的 `225` 与 D3 的真实效果不符，实测为 **200**

**spec 原文**：§2.4 推演「`230 − 5 = 225`」，并断言 D3 只影响 `notOnTimeline` 一个键。

**实测**：D3 不是「只救活一个键」，它让**整棵被别名下标读取的命名空间**豁免。
当前树上受影响的是 26 个键（`python -X utf8 …/scan_dead_i18n_keys.py` 对照组实测，
D3 关 = 226 / D3 开 = 200）：

| 命名空间 | 键数 | 别名读取点（实测） |
|---|---|---|
| `aiMixingProgress` | 6 | `useAIMixedEditing.ts:198` `const messages = t.aiMixingProgress`，`:202` `messages[ERROR_MESSAGE_KEYS.get(...) ?? 'errorInternal']` |
| `setupWizard` | 14 | `WizardStepper.tsx:54` `copy[STEP_LABEL_KEY[step]]`、`ProviderStep.tsx:68` `copy[error.code]`、`IntegrationGroupStep.tsx:91` `copy[item.id]` |
| `workbench.segmentRefusals` | 6 | `useSegmentCommands.ts:180-181`（评审 P0-1 指出的那一处） |

26 条**全部核实为活键**：都能在别名下标读取的取值域里被取到（`STEP_LABEL_KEY`、
`ERROR_MESSAGE_KEYS`、`REFUSAL_KEYS` 三张表逐个对照）。也就是说 spec 的「−1」低估了 D3 的
作用面，`225` 这个数不可达。

**实际做法**：棘轮基数取**实测值 200**，并写入台账 `ceiling`。
`I18N_DEAD_CEILING = 200`、`baseline.ceiling = 200`、扫描器实测 = 200，三者一致（测试已断言）。

**为什么不硬凑 225**：棘轮是「只许降」的上界。写 225 会让上界比真实值松 25 个位置，
等于给未来 25 个新死键留了免费额度，恰好废掉本轮要建立的机制。取实测值才是紧的。

**对 §6.2 的影响**：`AC-D1` 原写 `<= 226`，实际按 `<= 200` 判定（更严）。`AC-D5` 不变，
仍以「两端输出均不含 `notOnTimeline`」为准——但注意它现在的**正确理由**是「别名整棵子树豁免」，
而不是 spec 设想的「只排除这一个键」。

### I-2（P1）扫描器的缩进栈会把 `workbench` 整块误挂到 `scriptGenerationModal.workbench` 下

`kind: finding` 已记录过这个归属缺陷（评审 P1-3 用它解释 `header` 的误归属），但 spec
没有意识到它同时影响 D3 的匹配：D3 若按**全路径**匹配（`workbench.segmentRefusals`），
会因为字典里该块被挂成 `scriptGenerationModal.workbench.segmentRefusals` 而对不上。

**实测**：`i18n.ts:8481` 的 `workbench: {` 缩进 4 空格，而其兄弟顶层键缩进 2 空格，
缩进栈因此不弹出 `scriptGenerationModal`。

**实际做法**：D3 沿用 spec §2.4 伪代码的**末段匹配**（`chain.split('.')[-1]`），
与缩进栈归属口径自洽。副作用是 `scriptGenerationModal.workbench.segmentRefusals.*`
（另一份实现）与真 `workbench.*` 一起豁免——但那 6 个键在另一份字典里本就无人读，
属既有死键，计入棘轮基数，不影响本轮结论。

**未采用的替代方案**：把归属改为大括号深度，实测会让整个基线漂移
（`translated-twice` 从 2999 涨到 3586、死键从 200 变成 196），跨轮不可比，故放弃。

### I-3（P2）§3 表第 6 行说的「225 条死键基线」在台账里应为实测条数

台账 `keys` 数组直接由扫描器输出生成（200 条），未手写。`ceiling === keys.length` 的
自洽断言已落在 `noDeadI18nKeys.test.ts`，防止有人只改 `ceiling` 不改 `keys`。

### I-4（P2）`SegmentCard` 的 props 兼容策略采用「可选新增字段」而非「替换」

spec §3 表第 2 行写「入参由 `durationSeconds` 改为 `{ seconds, source }`（或等价双字段）」。
R-9 也提示「保留 `durationSeconds` 作为兼容入口或在同一提交内改测试」。

**实际做法**：保留 `durationSeconds` 不变，新增**可选** `durationSource?: 'timeline' | 'estimate'`
（缺省 `'timeline'`，即裸值）。理由：既有 `SegmentCard.test.tsx` 有两处传入 `durationSeconds`
（`:101` 的 `8.5`、`:194` 的 `null`），`SegmentCardParts.test.tsx` 亦有其形状假设；
可选字段让 4 个既有用例零改动通过，同时把新行为钉死在新测试里。这满足 R-9 的第一种选择。

### I-5（P2）角标采用 spec §2.2 的 A 案，且**替换**了原有圆点

spec 写「在**保留圆点**的前提下加文字角标」，随后 A 案又写「把圆点换成文字」——两处相冲突。

**实际做法**：按 A 案（替换），即 `w-7 h-7` 的按钮内用 `absolute inset-0` 居中显示
`Soon` / `即将推出`（9px 琥珀色），图标降到 `opacity-30` 作背景，圆点移除。
理由：按钮只有 28×28，圆点（6px 角落）+ 文字（9px 居中）叠在一起会互相遮挡；
A 案对裁切零风险的优点保持不变，且「文字」才是审计 `#12` 要求的可读标记。
`AC-C3` 的结构断言（无负向外扩类 + 含 `absolute inset-0`）已覆盖此决定。
