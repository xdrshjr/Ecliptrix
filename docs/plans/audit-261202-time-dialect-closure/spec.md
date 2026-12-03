# 审计 261202 时间口径收口（audit-261202-time-dialect-closure）· v2

> 上游需求：`docs/reqs/261202/ecliptrix-audit-20261202-212630.md`（22 条结论，P0=1 / P1=5 / P2=8 / P3=8）
> 前序方案：`docs/plans/audit-261202-remediation/spec.md`（v2，已实施，提交 `ffa9f09f`，49 文件 / +4093 −293）
> 前序方案：`docs/plans/audit-261202-residual-hardening/spec.md`（v2，已实施，提交 `0bb9ba50`，17 文件）
> 本文轮次：**第 3 轮 / 共 5 轮**，定位是**把前两轮"修好一个点"的残留按族收口**，不新增功能、不改数据模型
> 本文状态：**v2**（已按评审记录修正，评审结论见文末）
> 取证方式：全部数字由随文档交付的脚本 `scripts/measure_ratchets.py` 在当前工作树实测，可复跑
> 评审状态：**v2**，评审记录见下节，评审结论见文末

---

## 评审记录（v1 → v2）

评审方式：**全部数字与断言现场复跑/复读源码，不以文档自述为准**。复跑脚本已随文档交付
（`scripts/measure_ratchets.py` 原样复跑 + 评审新增的 4 个探针，见 §1.5）。v1 的四个基线
数字（12 块 / 11 文件、11 行 / 9 文件、6 处 / 4 文件、`.isoformat()` 57）**全部复跑一致**，
方向判断（"入口存在、出口不唯一"）成立。但**判据本身的强度**有三处致命问题，均在 v2 修正。

| ID | 严重度 | 位置 | 问题 | v2 处置 |
|---|---|---|---|---|
| P0-1 | **P0** | §2.2 R-1 | **新判据无法命中它承诺要锁住的三处旁路。** 实测 `CoverCandidates.tsx`（`JobElapsed`）与 `AgentActivityRail.tsx`（`formatPublished`）在 R-1 下命中数 **= 0**，`segmentLinks.ts:301 readIsoTime` 同样 0 命中 | 判据拆成"行级强规则 + 块级宽规则"两级；切块器修正，见 §2.2 |
| P0-2 | **P0** | §2.2 R-1 切块器 | 根因：`ARROW_HEAD` 正则以 `=\s*(?:async\s*)?` 结尾，**匹配任意 `const x = ...`**，于是 `const active = ...` / `const timestamp = ...` 每行都触发切块，`Date.parse` 被切进只含一行的碎块，块内既无解析也无字段名 → **假阴性**（不是 v1 §R-2 所说的"多报"） | 切块只在 `depth === 0` 且头部含 `=>`/`function` 时发生；另加行级强规则兜住 `Date.parse` |
| P0-3 | **P0** | §7 步骤 1/2 | **"先红后绿"自相矛盾**：步骤 1 已把 6 处禁用形式改成 `iso_utc`，步骤 2 才新建测试并"先让它红"——此时禁用形式已是 0，测试**直接绿**，红的观测不可能发生 | 顺序改为"测试先行"：先写测试并复跑确认红，再改源码 |
| P0-4 | **P0** | §1.1 表格第 7 行 / §7 步 4 | 表格把 `segmentLinks.ts:301 readIsoTime` 记为棘轮**命中**项，实测该函数**不在命中集**（命中的是同文件 `:174` 的 `new Date(0)`，而 v1 自己把 `:174` 判为假阳性并放进白名单）——同一处两种身份，且 §7"命中数 = 8"实测不可达 | 表格按实测重排（真缺陷 7 块 / 假阳性 5 块）；`readIsoTime` 改由行级强规则覆盖 |
| P1-1 | P1 | §1.1 结论行 | "12 块中 8 处需要修（7 文件），4 处走白名单"算术不成立：白名单实际需要覆盖 5 块（`coverTimeline:44`、`effectsTimeline:25`、`segmentLinks:174`、`webToolAdapter:164`、`workspaceTools:78`），12 − 5 = 7 | 结论改为"7 真缺陷 / 5 白名单" |
| P1-2 | P1 | §0 概述 | "本轮 22 个文件"与 §3 清单（后端 6 + 前端 16 + 文档 2 = **24** 行）不符 | 统一为 24 |
| P1-3 | P1 | §4.3 | 事实错误：称"`CoverRevisionHistory.tsx`、`AgentActivityRail.tsx` 曾各自手写补 `Z`"。实测手写 `Z` 补全**全仓共 3 处**：`CoverCandidates.tsx:19`、`coverResourceUtils.ts:9`、`apiTime.ts:50`；`CoverRevisionHistory` 走 `parseCoverCreatedAt`，`AgentActivityRail` 只做 `Date.parse(value)` 直出本地时间，两者都**没有**补 `Z` | 按实测改写，并说明 `AgentActivityRail` 的真实缺陷是"无偏移按本地解析" |
| P1-4 | P1 | §3.2 第 22 行 | 把 `AgentActivityRail.tsx` 的意图写成"去掉手写 `Z` 补全"，该文件无此行 | 改为"改走 `parseApiTimestamp`，消除本地解析" |
| P1-5 | P1 | §2.3 D-9 / D-10 | 缺前置条件，照抄会 `ReferenceError`：实测 `MyMaterialsModal.tsx`、`YouTubeSettingsPanel.tsx`、`VideoAnalysisModal.tsx` 的 `useLocale()` **只解构了 `t`，没有 `locale`**，而 `formatAbsoluteDateTime` 第 2 参必须是 `locale` | 三处补"先把解构改成 `const { t, locale } = useLocale()`" |
| P1-6 | ~~P1~~ → **作废** | §2.1 B-3 `test_isoformat_count_only_goes_down` | **本项评审自身有误，撤回。** 复核 v1 原文：`p.read_text(encoding='utf-8')` **已经写了** encoding（`:266`、`:277` 两处），不存在 cp936 隐患。首轮评审时误读为缺省编码 | 无需修改；保留此行以记录评审自查结果，避免后续再提同一条 |
| P1-7 | P1 | §6.4 回归门 | 漏了 D-2 的宿主目录。`src/components/settings/YouTubeSettingsPanel.test.tsx` **确实存在**，改了 D-2 却不跑它，回归门是残的 | 回归门补 `npx vitest run src/components/settings` |
| P1-8 | P2（降级） | §4.1 | `relativeSortValue(iso: string \| null \| undefined)` 是四个导出里唯一没扩 `number` 的，而它内部同样直调 `parseApiTimestamp`。**更正**：v1 并不存在"`formatRelativeTime` 把 `iso` 转发给 `relativeSortValue`"这条链路（复核 `apiTime.ts:72-99`，`formatRelativeTime` 只调 `parseApiTimestamp` 与 `formatAbsoluteDateTime`），故不是类型冲突，只是**同一模块内契约不齐**：调用方按新契约传 `number` 时只有这一个导出会报错 | §4.1 四个导出统一为 `ApiTimestampInput`，并注明这是契约一致性而非缺陷修复 |
| P2-1 | P2 | §6.2 T-FE-19 | 断言 `formatPublished('2026-11-26T08:30:00Z')` 匹配 `^2026-11-2\d \d{2}:\d{2}$` 依赖机器时区；UTC+8 下 23:30 的样本会跨日落到 `11-27`。既有测试已存在，属既有脆性 | v2 不改测试，登记为已知脆性；新断言避免使用 23:00–24:00 UTC 样本 |
| P2-2 | P2 | §2.3 D-7 | `parseApiTimestamp` 对无偏移值会 `console.warn`（`apiTime.ts:44-49`，非 production）。`readIsoTime('2026-12-03T02:16:54')` 因此在测试里刷警告，语义虽等价但噪声增加 | 保留行为（这正是 RH-2 想要的"产物方该修"），在 D-7 注明该警告为预期 |
| P2-3 | P2 | §2.2 R-3 白名单 | `noLocaleTimeDialect` 白名单 7 条，实测 locale 命中 11 行 / 9 文件，其中 `timeline/utils.ts:57` 需白名单、`dateFormat.ts` 与 5 个"数字"文件不产生命中（它们被 `git ls-files src` 覆盖但行不含调用或已被文件级豁免）——白名单与命中集的关系未写清，实施者会疑惑"为什么白名单比命中多" | 补一句"白名单允许比命中集大：它同时保护将来复发" |
| P2-4 | P2 | `CLAUDE.md` | 仓库主线文档**没有任何**关于 `apiTime` / `iso_utc` 是唯一口径的记载（`grep -n "apiTime\|iso_utc" CLAUDE.md` 无命中），而 `CLAUDE.md` 对 credential、L0 预算等都写了不变量。本轮新增两个棘轮后，新人从 `CLAUDE.md` 仍看不出这条不变量 | **不改**（本节点约束：只改 `spec.md`）；登记为后续独立条目 |

**未发现问题的维度（已逐项核对，供后续轮次放心引用）**：

- **可行性**：`iso_utc(value, naive_is_utc=False)` 的签名与语义经源码核对（`app/utils/iso_time.py:14-39`）与 v1 §4.2 表格**完全一致**；`datetime.now()` → `naive_is_utc=False` 的映射正确（`replace(tzinfo=utc)` 会错，`astimezone()` 才对，函数内部已分支）。
- **`ISOFORMAT_CEILING = 51` 正确**：实测 `findall` 计数 57（与逐行计数同为 57），减去待消除的 6 处恰为 **51**，v1 担心的"一行含两次 `isoformat()`"**不存在**。
- **locale 基线 11 行 / 9 文件正确**，逐行位置（`AccountMenu:26`、`YouTubeSettingsPanel:131/132/135`、`MyMaterialsModal:184`、`PackSelector:26`、`VideoAnalysisModal:119`、`timeline/utils:57`、`CoverRevisionHistory:42`、`VideoEditorContainer:84`、`SaveStatusIndicator:48`）与源码逐行核对**全部对得上**。
- **后端 6 处 / 4 文件正确**，且 `audio_router.py:324` 与 `:343` 的 `datetime` 是函数内 `from datetime import datetime`（`:319`）局部导入，加 `iso_utc` 的 import 不会与之冲突。
- **ALLOW 白名单的 12 个文件全部存在**（逐条实测 `os.path.exists`），无僵尸行。
- **`apiTime.ts` 现有契约与 v1 §4.1 描述一致**：`parseApiTimestamp` 已接受 `Date`（`:37`），`HAS_OFFSET` 在 `:20`，未来态兜底在 `:82`。扩 `number` 是**纯增量**，既有调用点零改动。
- **`SaveStatusIndicator.lastSavedAt` 确为 `number`**（`:17`），v1 "D-6 必须依赖 §4.1" 的判断成立，不能只改一行。
- **`baseline type-check = 27 条**实测确认（`npm run type-check`，27 行 `error TS`），v1 §6.4 的"新增 0"判据可用。

---

## 0. 概述

`docs/reqs/261202` 的实测审计列出 22 条结论（P0 `1` / P1 `5` / P2 `8` / P3 `8`）。第 1 轮
（`ffa9f09f`，49 文件）把 22 条的主体全部落地，第 2 轮（`0bb9ba50`，17 文件）收掉了 6 条残留，
两轮共同建立起了两个正确的"单一口径"：后端 `app/utils/iso_time.py::iso_utc()` 作为 datetime
离开进程的唯一序列化点，前端 `src/lib/apiTime.ts` 作为 API 时间戳的唯一解析/格式化入口。
方向是对的，22 条里 17 条已判定 FIXED。

但这两处都只做到**"入口存在"**，没做到**"出口唯一"**。当前工作树上仍有三类活着的旁路：后端有
6 处继续产出错误语义的时间串（含一处"本地墙钟 + 手工补 `Z`"的双重错误，前端兜底与开发告警都拦不住）；
前端棘轮的判据是"同一行内 `new Date(` 与字段名共现"，而真实缺陷普遍写成"先解析、再格式化"两行，
于是 `const at = Date.parse(iso)` 这类写法永久绿灯——上一轮终审已把 4 处这样的盲区登记在案却明确
留给本轮；此外还有 11 行 / 9 个文件的 locale 时间方言各自 `toLocaleString()` 直出，其中一处硬编码
`'zh-CN'`，用户切成 English 后日期仍显示中文格式。结果是审计 `#2`（时区错算）、`#6`（切换语言后
已渲染文案不跟随）、`#14`（列表与编辑器时间格式不一致）三条只能算 PARTIAL。

本轮因此是一次**同族收口**，不新增功能、不改数据模型、不动已闭合行为：把后端 6 处禁用形式清零并用
源码级棘轮锁住；把前端棘轮判据从"同行共现"升级为"**函数体内共现**"，并顺带新建 locale 方言棘轮；
把 §10.2 登记的 4 处跨行旁路与 2 处"已格式化串再格式化"修掉；把 10 行 locale 方言收回 `apiTime`。
收口完成后，`#2` / `#6` / `#14` 的达成不再依赖"某个组件记得调用单一口径"，而是结构上就没有第二条路
可走——这是本文与前两轮最本质的差别。本轮 **24 个代码文件 + 2 个文档**（§3 表编号 1–26）、工期 2.5 人日。

---

## 0.1 本轮为什么还要做一轮

前两轮已经闭合了 22 条的主体，也建立了两个正确的"单一口径"：后端 `app/utils/iso_time.py::iso_utc()`，
前端 `src/lib/apiTime.ts`。但这两处都只做到了**"入口存在"**，没有做到**"出口唯一"**：

1. **后端产侧还有 6 处仍在产出错误语义的时间串**（实测 `scripts/measure_ratchets.py` §3）。
   其中 `timeline_parser_service.py:307` 的 `datetime.now().isoformat() + "Z"` 是**双重错误**：
   `datetime.now()` 是本地墙钟，再手工补一个 `Z` 等于声明"这是 UTC"。东八区机器上，这个
   `exported_at` 会**整体偏早 8 小时**，并且因为带了 `Z`，前端 `apiTime` 的"无偏移即 UTC"
   兜底与开发期告警**都不会触发**——它是最隐蔽的一种：看起来最规范，实际最错。

2. **前端棘轮的判据是"同行共现"**，而真实缺陷普遍写成"先解析、再格式"两行。
   `src/lib/__tests__/noDirectApiTimestampParse.test.ts:34-38` 要求 `new Date(...)` 与 API 字段名
   **在同一行**，于是 `const at = Date.parse(iso);` 这类写法永久绿灯。上一轮终审
   （`audit-261202-residual-hardening/spec.md` §10.2）已把 4 处这样的盲区登记在案但**没有修**，
   并明确要求"下一轮把棘轮从同行共现升级为函数体内共现，一次性收掉"。

3. **`#14`（同一事实在列表与编辑器里的时间格式不一致）仍然只闭合了一半**。
   列表侧走 `formatRelativeTime`，编辑器顶栏走 `formatAbsoluteDateTime`，但仓库里还有
   **11 行 / 9 个文件的 locale 时间方言**（实测 §2），各自 `toLocaleString()` 直出，
   其中 `MyMaterialsModal.tsx:184` 甚至**硬编码 `'zh-CN'`**——用户把界面切成 English 后，
   这一列的日期仍然是中文格式。审计 #6"切换语言后已渲染文案不跟随"的同类事实仍在扩散。

所以本轮把范围收敛成四件事，全部围绕**同一族缺陷（时间语义 + 格式化方言）**：

- **(A) 产侧清零**：后端 6 处禁用形式改为 `iso_utc()`，建立源码级禁用规则 + 向下棘轮。
- **(B) 判据升级**：前端棘轮从"同行共现"改为"**函数体内共现**"，并把白名单逐条写明理由。
- **(C) 旁路清零**：把 §10.2 登记的 4 处跨行旁路 + 2 处"已格式化串再格式化"全部修掉。
- **(D) 方言清零**：剩余 11 行 locale 方言统一收到 `apiTime`，顺带让 `#14` 在账号菜单、
   YouTube 设置、素材库、封面修订历史这几处**也真正达成**。

工期：**2.5 人日**（后端 0.5 / 棘轮升级 0.5 / 旁路与方言 1.0 / 回归与门禁 0.5）。

---

## 1. 本轮范围的实测基线（先给数字，再给设计）

以下三段全部由 `docs/plans/audit-261202-time-dialect-closure/scripts/measure_ratchets.py`
在当前工作树（`git ls-files src` + `git ls-files backend-services/basic-service/app`）实测得出。
评审与实施若得到不同数字，**以复跑结果为准**，但必须在本文件登记差异（见 §10）。

### 1.1 前端"函数体内共现"基线：12 块 / 11 文件

判据：一个函数/箭头函数体内**既出现解析调用**（`new Date(x)` 有参 / `Date.parse(`）**又出现**
API 语义标识符（`createdAt` / `lastSeenAt` / `last_checked_at` / `isoStr` 等），
且排除"产出侧"形式（`new Date()` 零参、`new Date(0)`、`new Date().toISOString()`）。

| # | 位置 | 形态 | 判定 | 处置 |
|---|---|---|---|---|
| 1 | `components/auth/AccountMenu.tsx:23` `formatTimestamp` | `const at = Date.parse(iso)` → `new Date(at).toLocaleString(locale)` | **真缺陷** | 改 `formatAbsoluteDateTime`（§2.3 D-1） |
| 2 | `components/settings/YouTubeSettingsPanel.tsx:131-135` | `new Date(runtime.last_checked_at).toLocaleString()` ×3 | **真缺陷** | 改 `formatAbsoluteDateTime`（D-2） |
| 3 | `components/video/components/StoryboardScriptTab/PackSelector.tsx:23` `formatTime` | `new Date(isoStr)` | **真缺陷**（§10.2 已登记） | 改 `formatAbsoluteDateTime`（D-3） |
| 4 | `components/video/projects/VideoEditorContainer.tsx:82` `formatBackupDate` | `new Date(savedAt).toLocaleString(locale)` | **真缺陷（方言）** | 改 `formatAbsoluteDateTime`（D-4） |
| 5 | `components/video/projects/VideoEditorContainer.tsx:188` `hydrated` | `new Date(lm)`（持久化的 `lastModified`） | **真缺陷（历史数据无 Z）** | 改 `parseApiTimestamp` 单表达式（D-5） |
| 6 | `components/video/workbench/SaveStatusIndicator.tsx:47` `savedTitle` | `new Date(lastSavedAt).toLocaleTimeString(locale)` | **真缺陷（方言）** | 改 `formatAbsoluteDateTime`（D-6） |
| 7 | `components/video/lib/segments/segmentLinks.ts:301` `readIsoTime` | `Date.parse(value)`，函数体内**不含**任何 API 语义标识符 | **真缺陷但本判据不命中**（见 §2.2 R-1′ 行级规则） | 改 `parseApiTimestamp`（D-7） |
| 8 | `components/video/cover/coverTimeline.ts:50` `createCoverMaterial` | `new Date(parseCoverCreatedAt(...) ?? 0)` | **假阳性** | ALLOW（理由见 §2.2 A-2） |
| 9 | `components/video/effects/effectsTimeline.ts:33` `createEffectMaterial` | `new Date(parseApiTimestamp(...) ?? 0)` | **假阳性** | ALLOW（A-3） |
| 10 | `components/video/lib/segments/segmentLinks.ts:176` | `createdAt: new Date(0)` 产出侧 | **假阳性** | ALLOW（A-4） |
| 11 | `lib/video-editing-agent/messageConverter.ts:222` `pushSteers` | `new Date(msg.timestamp).getTime()` | **真缺陷**（同文件另 6 处同型） | 抽 `toEpochMs` 统一（D-8） |
| 12 | `lib/video-editing-agent/tools/webToolAdapter.ts:164` / `workspaceTools.ts:78` | 已用 `parseApiTimestamp` | **假阳性** | ALLOW（A-5） |

**结论（v2 按实测更正）：12 块中 7 处真缺陷（落在 6 个文件），5 处走白名单。**
第 7 行 `readIsoTime` 是**真缺陷但不被块级判据命中**——它所在函数体内既无 `new Date(x)` 也无
API 语义标识符，只有一句 `Date.parse(value)`。v1 把它列为"棘轮命中项"是错的（实测命中集里
`segmentLinks` 只有 `:174` 的 `new Date(0)`，而那是白名单项）。这正是 §2.2 必须增加
**行级强规则**的原因：块级共现判据在结构上无法覆盖它。

> 另有 **3 处真缺陷在 v1 的 12 块清单里完全缺席**（实测发现，已并入本轮范围）：
> `cover/CoverCandidates.tsx:8-24` `JobElapsed`（手写补 `Z` + `Date.parse` 直出）、
> `browser/AgentActivityRail.tsx:39-46` `formatPublished`（`Date.parse` 直出本地时间，
> 无偏移值按本地解析）、`components/SegmentCard/segmentMenuExtras.ts:33-38` `formatClock`
> （`new Date(stamp)` 后直接取 `getHours()`，**无 locale 参数、无 0 填充约束**，
> 是同一族的时钟方言）。前两处由 v1 §3.2 第 21/22 行承诺要改，却不在 §1.1 的基线上——
> 基线不全，验收就无法证伪。三处均改由行级规则覆盖。

### 1.2 前端 locale 方言基线：11 行 / 9 文件

判据：生产文件调用 `.toLocaleString(` / `.toLocaleTimeString(` / `.toLocaleDateString(`。

| # | 位置 | 说明 | 处置 |
|---|---|---|---|
| 1 | `components/auth/AccountMenu.tsx:26` | 账号菜单"最后在线" | D-1 |
| 2 | `components/settings/YouTubeSettingsPanel.tsx:131` | 上次检查 | D-2 |
| 3 | `components/settings/YouTubeSettingsPanel.tsx:132` | 上次更新 | D-2 |
| 4 | `components/settings/YouTubeSettingsPanel.tsx:135` | 运行时历史 5 条 | D-2 |
| 5 | `components/video/components/MyMaterialsModal/MyMaterialsModal.tsx:184` | **硬编码 `'zh-CN'`** | D-9 |
| 6 | `components/video/components/StoryboardScriptTab/PackSelector.tsx:26` | 语言分支手写 | D-3 |
| 7 | `components/video/components/VideoAnalysisModal/VideoAnalysisModal.tsx:119` | 无 locale 参数 | D-10 |
| 8 | `components/video/components/VideoChatWindow/timeline/utils.ts:57` | 已拿到 `Date` 的时间轴时钟 | ALLOW（A-7） |
| 9 | `components/video/cover/CoverRevisionHistory.tsx:42` | 修订时间 | D-11 |
| 10 | `components/video/projects/VideoEditorContainer.tsx:84` | 备份保存时间 | D-4 |
| 11 | `components/video/workbench/SaveStatusIndicator.tsx:48` | 保存态 tooltip | D-6 |

**结论：11 行中 10 行需要修（含 1 行硬编码语言），1 行走白名单。**
白名单另有 5 个"数字而非时间"的文件（`ContextRing` / `VideoSearchModal` / `youtubeVideoSearchService` /
`imageSearchService` / `useMaterialGeneration`）——它们的 `toLocaleString()` 是**千分位**或**文件名**，
不是时间。棘轮必须显式为它们写理由，否则下一个实施者会误删。

### 1.3 后端禁用形式基线：6 处 / 4 文件

判据：`isoformat() + "Z"` 手工补时区、`datetime.now().isoformat()`、`fromtimestamp(...).isoformat()`。

| 位置 | 现写法 | 错在哪 |
|---|---|---|
| `routers/audio_router.py:324` | `"timestamp": datetime.now().isoformat()` | 本地墙钟、无偏移 → 前端按 UTC 解，偏移一个时区 |
| `routers/audio_router.py:343` | 同上 | 同上 |
| `routers/storage_router.py:504` | `"upload_time": datetime.now().isoformat()` | 同上 |
| `routers/video_export_router.py:334` | `createdAt=datetime.now().isoformat()` | 同上 |
| `routers/video_export_router.py:340` | `'exportedAt': datetime.now().isoformat()` | 同上 |
| `services/timeline_parser_service.py:307` | `datetime.now().isoformat() + "Z"` | **双重错误**：本地墙钟 + 谎报 UTC，前端兜底与告警都失效 |

`.isoformat()` 全量计数：**57 处**。本轮消除 6 处，其余 51 处记技术债务，用向下棘轮锁住不再增长。

### 1.5 评审复跑实测（v2 新增，正文多处引用）

以下数字由评审节点现场复跑得出，脚本随本文交付，可独立验证：

- `scripts/measure_ratchets.py`（v1 交付，**原样复跑**）：body 12 块 / 11 文件、locale 11 行 / 9 文件、
  后端禁用形式 6 处 / 4 文件、`.isoformat()` **57** —— 与 §1.1–§1.3 **完全一致**。
- `scripts/_rev_probe_ceiling.py`：`findall` 计数 57（与逐行计数同为 57）→ 减 6 = **51**，
  `ISOFORMAT_CEILING = 51` **成立**，v1 担心的"一行两次 `isoformat()`"不存在。
- `scripts/_rev_probe_r1.py`：v1 的 R-1 判据原样跑在计划要修的文件上，
  `CoverCandidates.tsx` / `AgentActivityRail.tsx` 命中 **0**（真缺陷逃逸，P0-1）。
- `scripts/_rev_probe_final.py`：
  - **RULE A（裸 `Date.parse(`，行级）**：**10 行 / 9 文件**。逐条为
    `AccountMenu:24`、`AgentActivityRail:40`、`CoverCandidates:20`、`coverResourceUtils:9`、
    `segmentLinks:302`、`authBridge:630`、`authBridge:638`、`http-client:114`、
    `apiTime:51`、`hostToolAdapter:396`。
  - **RULE B（`new Date(<arg>)`，行级参考值）**：44 行 / 24 文件。
  - **修正切块器后的块级命中：22 块 / 18 文件**（v1 的 12 块是切块器缺陷的产物）。
- `scripts/_rev_probe_facts.py`：12 个 ALLOW 文件**全部存在**；
  `YouTubeSettingsPanel` / `MyMaterialsModal` / `VideoAnalysisModal` 的 `useLocale()`
  **未解构 `locale`**（P1-5）；全仓手写补 `Z` **恰好 3 处**（P1-3）。
- `npm run type-check`：**27 行 `error TS`**，与 v1 §6.4 基线一致。

> **复跑命令**（仓库根目录，逐条独立执行）：
> `python docs/plans/audit-261202-time-dialect-closure/scripts/measure_ratchets.py`
> 其余探针同目录 `_rev_probe_*.py`。`scripts/_rev_peek.py` 是评审期间读源码的辅助工具，
> 可保留可删；`_rev_probe_*.py` 是上表数字的出处，**实施轮请勿删除**，否则 §1.5 不可复验。

---

## 2. 技术设计

### 2.1 WP-B：后端产侧清零（1.3 的 6 处）

#### B-1 统一改法

所有 6 处都是"此刻"语义，按 `iso_utc` 的契约必须传 `naive_is_utc=False`
（`datetime.now()` 是**本地墙钟**，见 `app/utils/iso_time.py:14-30` 的 docstring）：

```python
from app.utils.iso_time import iso_utc

# audio_router.py:324
"timestamp": iso_utc(datetime.now(), naive_is_utc=False),
# audio_router.py:343
"timestamp": iso_utc(datetime.now(), naive_is_utc=False),
# storage_router.py:504
"upload_time": iso_utc(datetime.now(), naive_is_utc=False),
# video_export_router.py:334
createdAt=iso_utc(datetime.now(), naive_is_utc=False),
# video_export_router.py:340
'exportedAt': iso_utc(datetime.now(), naive_is_utc=False),
# timeline_parser_service.py:307
"exported_at": iso_utc(datetime.now(), naive_is_utc=False),
```

同一行内必须出现的 import（4 个文件、5 行 import）：

```python
from app.utils.iso_time import iso_utc
```

> **上一轮的教训（`residual-hardening` §10 I-2）**：`timeline_import_service.py` 因为表格漏写 import
> 行而在**真实调用**时炸 `NameError`。本轮把 import 行写进 §3 的文件清单，并由 `T-BE-8`
> 做一次真实调用（不是源码级断言）来兜住。

#### B-2 `timeline_parser_service.py:307` 为什么单列

其余 5 处是"少了一个 Z"，这一处是"多了一个假的 Z"。修复后 `exported_at` 的字节会**变小/变大
最多一个时区**（东八区：早 8 小时 → 正确）。这条字段被 `useTimelineExport`/
`TimelineRepository` 写入导出元数据，**不参与排序、不参与"最近修改"**，
所以修复的风险面为"导出文件里的一个时间戳变准确"，无行为回退。
但必须补一条断言（`T-BE-7`）：`exported_at` 与 `datetime.now(timezone.utc)` 相差 < 5 s，
且**以 `Z` 结尾**——这条断言在 UTC 机器上也能生效（对比对象是 `now(timezone.utc)`，
不是 `utcnow()` 的朴素值），因此不重蹈上一轮 `skipif(UTC)` 的坑。

#### B-3 源码级禁用规则 + 向下棘轮

新增 `backend-services/basic-service/tests/test_iso_time_producer_forms.py`：

```python
"""No service/router may stamp a naive or hand-faked UTC timestamp (audit #2 / RH-2)."""
import re
from pathlib import Path

APP = Path(__file__).resolve().parents[1] / 'app'

FORBIDDEN = {
    'hand-faked Z': re.compile(r'isoformat\(\)\s*\+\s*["\']Z["\']'),
    'local wall clock': re.compile(r'datetime\.now\(\)\.isoformat\(\)'),
    'filesystem mtime': re.compile(r'fromtimestamp\([^)]*\)\.isoformat\(\)'),
}

# Downward ratchet: this number may only go DOWN. Measured 2026-12-04.
ISOFORMAT_CEILING = 51


def _py_files():
    return [p for p in APP.rglob('*.py') if '__pycache__' not in p.parts]


def test_no_forbidden_producer_form():
    hits = []
    for path in _py_files():
        for no, line in enumerate(path.read_text(encoding='utf-8').splitlines(), 1):
            if line.lstrip().startswith('#'):
                continue
            for name, pattern in FORBIDDEN.items():
                if pattern.search(line):
                    hits.append(f'{path.relative_to(APP.parent)}:{no} [{name}] {line.strip()}')
    assert hits == [], 'use app.utils.iso_time.iso_utc():\n' + '\n'.join(hits)


def test_isoformat_count_only_goes_down():
    total = sum(
        len(re.findall(r'\.isoformat\(\)', p.read_text(encoding='utf-8'))) for p in _py_files()
    )
    assert total <= ISOFORMAT_CEILING, (
        f'{total} .isoformat() call sites, ceiling {ISOFORMAT_CEILING}. '
        'Route the new one through iso_utc() instead of raising the ceiling.'
    )
```

> `ISOFORMAT_CEILING` 的取值：现测 57 − 本轮消除 6 = **51**。实施后必须复跑
> `scripts/measure_ratchets.py` 确认；若实测不等于 51（例如某处一行含两次 `isoformat()`），
> **以实测为准并把真实数字写进本文件 §10**，不得为了让测试变绿而随手改大。

### 2.2 WP-R：棘轮升级（判据从"同行共现"到"行级强规则 + 块级宽规则"）

#### R-1′ 两级判据（v2 重写）

v1 只提出"块级共现"一条判据。评审实测证明它**单独使用不成立**（P0-1 / P0-2）：

1. **假阴性**：`ARROW_HEAD` 以 `=\s*(?:async\s*)?` 结尾，能匹配**任意** `const x = ...`
   行。于是 `CoverCandidates.tsx` 的 `const active = ...`、`const timestamp = ...` 每行都
   触发切块，`Date.parse` 被切进只含它自己的一行碎块——块内既无 `new Date(x)` 也无 API
   语义标识符，命中数 **= 0**。`AgentActivityRail.tsx`、`segmentLinks.readIsoTime` 同理。
2. **判据本身覆盖不到**：`readIsoTime(value)` 与 `formatPublished(value)` 的形参叫 `value`，
   函数体内不出现任何 API 语义名。**无论切块器怎么修**，共现判据都不会命中它们。

因此 v2 拆成两级，**两条都必须为红**：

```ts
/** RULE A — line level, unconditional (the strong rule).
 *  `Date.parse()` is the defect in its purest form: it has exactly one meaning
 *  (parse a date string) and no legitimate use on an API value outside apiTime.
 *  This is what catches formatPublished / readIsoTime / JobElapsed, whose
 *  parameters carry no API-ish name for the co-occurrence rule to latch onto. */
const DATE_PARSE = /Date\.parse\(/;
const RULE_A_ALLOW: Record<string, string> = {
  'src/lib/apiTime.ts': 'the single parser itself',
  'src/components/video/cover/coverResourceUtils.ts':
    'parseCoverCreatedAt: same UTC rule, covered by mergeCoverAssets unit tests',
  'src/lib/api/authBridge.ts':
    'account-server ISO strings are produced by toISOString() (always Z); these two '
    + 'helpers compute a countdown, they never render a wall clock',
  'src/lib/api/http-client.ts': 'parses the HTTP `Date` header, not a JSON field',
  'src/lib/video-editing-agent/tools/hostToolAdapter.ts':
    'parses a human-typed duration argument from the model, not a timestamp',
};

/** RULE B — block level (the wide rule). A function body that parses AND mentions
 *  an API field is almost certainly reading that field; keep it as a second net so
 *  a future `new Date(row.created_at)` cannot slip through RULE A's line focus. */
```

**RULE B 的切块器必须修正**——只在**花括号深度为 0**且头部**确实是一个函数**时才开新块，
且绝不把已开始的块切断：

```ts
type Block = { start: number; name: string; lines: string[] };

const FUNC_HEAD = /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/;
/** The head must PROVE it is a function: `function`, a `=>` arrow, or `(…) =>`.
 *  v1's `/=\s*(?:async\s*)?$/` matched every `const x = ...` line — that is the bug. */
const ARROW_HEAD =
  /^\s*(?:export\s+)?const\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:async\s*)?(?:function\b|\([^)]*\)\s*(?::[^=]+)?=>|[A-Za-z_$][\w$]*\s*=>)/;

function splitBlocks(lines: string[]): Block[] {
  const out: Block[] = [];
  let start = 0, name = '<module>', body: string[] = [], depth = 0;
  for (let i = 0; i < lines.length; i++) {
    const head = FUNC_HEAD.exec(lines[i]) ?? ARROW_HEAD.exec(lines[i]);
    // Only a TOP-LEVEL head opens a block; never cut a body that is already open.
    if (depth === 0 && head) {
      if (body.length) out.push({ start, name, lines: body });
      body = []; start = i; name = head[1];
    }
    body.push(lines[i]);
    depth += (lines[i].match(/\{/g) ?? []).length - (lines[i].match(/\}/g) ?? []).length;
  }
  if (body.length) out.push({ start, name, lines: body });
  return out;
}
```

> **修正后的实测代价（必须接受）**：切块器修好后，块数从 12 涨到 **22 块 / 18 文件**
> （`_rev_probe_accounting.py` 实测）。原因是块不再被 `const` 行切断，`YouTubeSettingsPanel`
> 从"一行残块"恢复成整个组件（`31..175`），`VideoEditorContainer` 同理。**这不是回归**——
> v1 的 12 块是切块器缺陷的产物，且其中还混入了 5 个白名单项。
>
> 22 块的**逐块实测归类**（7 + 15 = 22）：
>
> - **待修 7 块**：`AccountMenu:23`、`YouTubeSettingsPanel:31`、`PackSelector:15`、
>   `VideoEditorContainer:82`、`VideoEditorContainer:115`、`SaveStatusIndicator:23`、
>   `messageConverter:222`。
> - **白名单 15 块**：`apiTime` 自身 2 块（`:33`、`:108`）、`useTasks` 3 块（`:26`/`:43`/`:54`）、
>   `localAudioManager:1`、`ScriptPanel:103`、`MyMaterialsModal:16`、`CoverRevisionHistory:14`、
>   `CoverCandidates:8`、`coverTimeline:44`、`effectsTimeline:25`、`segmentLinks:158`、
>   `webToolAdapter:164`、`workspaceTools:78`。
>
> 注意：`JobElapsed`（`CoverCandidates:8`）虽然靠 RULE A 锁定，但它同时也是 RULE B 的命中块，
> 必须留在块级白名单里，否则 RULE B 会一直红。§2.2 R-2 的白名单因此按**修正后的实测起始行**
> 书写，见下。

判据：`RULE A` 有任一非白名单行 → 红；`RULE B` 有任一非白名单块 → 红。
`ALLOW` 保持"块级键为 `path:startLine`、文件级键为 `path`"，每行必须写明**为什么 `apiTime` 用不上**。

#### R-1″ 判据的选择理由（为什么保留两条而不是只留强的）

只留 RULE A 会漏 `new Date(row.created_at)`（没有 `Date.parse`，但同样按本地解析无偏移值）。
只留 RULE B 会漏 `readIsoTime` / `formatPublished`（形参无 API 名）。两条各自覆盖对方的
结构性盲区，且**两条的失败信息都点名文件:行**，实施者不需要猜。

#### R-2 白名单（必须逐条带理由，不得只写路径）

```ts
const ALLOW: Record<string, string> = {
  'src/lib/apiTime.ts': 'the single parser/formatter itself',
  'src/lib/utils/dateFormat.ts': 'generic Date|string|number helper; carries no API knowledge',
  'src/lib/utils/localAudioManager.ts': 'localFile bookkeeping; every timestamp is created in-process',
  'src/hooks/useTasks.ts': 'reads localStorage it wrote itself via toISOString(), so values carry Z',
  'src/components/video/ScriptPanel.tsx': 'in-memory MaterialItem.createdAt is already a Date',
  'src/components/video/cover/coverResourceUtils.ts': 'parseCoverCreatedAt applies the same UTC rule',
  // block-level — line numbers are the CORRECTED splitter's block starts (measured §1.5)
  'src/components/video/cover/coverTimeline.ts:44':
    'consumes parseCoverCreatedAt() output (epoch number), not a raw API string',
  'src/components/video/effects/effectsTimeline.ts:25':
    'consumes parseApiTimestamp() output (epoch number), not a raw API string',
  'src/components/video/lib/segments/segmentLinks.ts:158':
    'new Date(0) is a producer/placeholder, not a parse of an API value',
  'src/lib/video-editing-agent/tools/webToolAdapter.ts:164':
    'already routes through parseApiTimestamp; the Date wrap is the material shape',
  'src/lib/video-editing-agent/tools/workspaceTools.ts:78':
    'already routes through parseApiTimestamp; the Date wrap is the material shape',
  'src/components/video/cover/CoverCandidates.tsx:8':
    'JobElapsed: pinned by RULE A on `Date.parse`; the Date wrap itself is legitimate',
  'src/components/video/components/MyMaterialsModal/MyMaterialsModal.tsx:16':
    'pinned by the locale ratchet; the parse is routed through formatAbsoluteDateTime',
  'src/components/video/cover/CoverRevisionHistory.tsx:14':
    'timestamp is an epoch number from parseCoverCreatedAt, never a raw API string',
};
```

> **关于 §1.1 第 10 行的键从 `:174` 改为 `:158`**：`:174` 是 v1 切块器把函数切断后残留的
> `const type = ...` 行号；修正后 `deriveSegmentVisuals` 的块起点是 `:158`。两者指向同一个
> 函数，但**键必须用修正后的真实起始行**，否则 `T-FE-12`（白名单僵尸检测）会失败。

#### R-3 locale 棘轮（新增文件）

新增 `src/lib/__tests__/noLocaleTimeDialect.test.ts`（与主棘轮同文件头 `@vitest-environment node`）：

```ts
const LOCALE_CALL = /\.toLocale(?:String|TimeString|DateString)\(/;

const ALLOW: Record<string, string> = {
  'src/lib/apiTime.ts': 'the single formatter itself',
  'src/lib/utils/dateFormat.ts': 'locale arrives as an argument; caller decides',
  'src/components/video/components/VideoChatWindow/ContextRing.tsx': 'a NUMBER (token percentage)',
  'src/components/video/components/VideoSearchModal/VideoSearchModal.tsx': 'a NUMBER (view count)',
  'src/components/video/services/youtubeVideoSearchService.ts': 'a NUMBER (view count)',
  'src/components/video/services/imageSearchService.ts': 'a NUMBER (size)',
  'src/components/video/hooks/materialManagement/useMaterialGeneration.ts':
    'in-process createdAt used to NAME a file, never displayed',
  'src/components/video/components/VideoChatWindow/timeline/utils.ts:56':
    'receives a Date built in-process; renders a session clock with no date, outside #14',
};
```

失败信息必须点名文件与行号，并附一句"use `formatAbsoluteDateTime` from `@/lib/apiTime`"。

> **白名单允许比命中集大**：上面 8 条里，`dateFormat.ts` 与 5 个"数字"文件当前**不产生命中**
> （它们要么在行内不调用、要么是千分位/文件名而非时间）。留在白名单里是**主动保护**——
> 将来有人在这些文件里加真时间格式化时，需要显式删掉白名单行并被 review 看到，
> 而不是静默通过。这一点与主棘轮的 `T-FE-12`（僵尸检测）**不同**：locale 白名单不校验
> "必须命中"，只校验"文件存在"。

### 2.3 WP-D：旁路与方言清零（11 条落点）

#### D-1 `AccountMenu.tsx`

```ts
// before (:23-27)
function formatTimestamp(iso: string, locale: string): string {
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return iso;
  return new Date(at).toLocaleString(locale);
}

// after
import { formatAbsoluteDateTime } from '@/lib/apiTime';
import type { SupportedLocale, Translations } from '@/lib/i18n';

function formatTimestamp(iso: string, locale: SupportedLocale, t: Translations): string {
  // Unparseable values are shown verbatim, as before (`fallback = iso`).
  return formatAbsoluteDateTime(iso, locale, t, iso);
}
```

调用点 `:90`（`DevicesPanel`，自带 `useLocale()` 的 `t`）与 `:312` 各补一个 `t` 参数。
`locale: string` → `SupportedLocale` 是窄化，两处调用方都来自 `useLocale()`，无类型冲突。

#### D-2 `YouTubeSettingsPanel.tsx`

**前置条件（v2 新增，P1-5）**：该组件的 `useLocale()` 当前**只解构了 `t`**，未解构 `locale`
（实测 `grep` 结果：`destructures locale=False`）。必须先改成 `const { t, locale } = useLocale();`，
否则 `formatAbsoluteDateTime(x, locale, ...)` 会 `ReferenceError`。

`:131` / `:132` / `:135` 三处 `new Date(x).toLocaleString()` → `formatAbsoluteDateTime(x, locale, t, '—')`。
`history` 那行是一行 JSX，改法是把手写的 `new Date(item.checked_at).toLocaleString()`
替换为 `formatAbsoluteDateTime(item.checked_at, locale, t, '—')`，不拆行。

#### D-3 `PackSelector.tsx`

删除局部 `formatTime`（`:23-34`），`formatAbsoluteDateTime(pack.createdAt, locale, t, '')` 直接内联。
`locale === 'zh-CN' ? 'zh-CN' : 'en-US'` 这条手写映射随之消失——它正是 #14 的方言本体。

#### D-4 / D-5 `VideoEditorContainer.tsx`

```ts
// :82-85  formatBackupDate — add `t`, drop the bare parse
function formatBackupDate(savedAt: string, locale: SupportedLocale, t: Translations): string {
  return formatAbsoluteDateTime(savedAt, locale, t, savedAt);
}

// :188-196  hydrated — one expression for both legacy string and Date
lastModified: new Date(
  parseApiTimestamp(lm) ?? parseApiTimestamp(record.updated_at) ?? 0,
),
```

`parseApiTimestamp` 已接受 `string | Date | null | undefined`（`apiTime.ts:33-35`），
所以 `lm` 的两种历史形态由同一入口处理，不再需要 `typeof lm === 'string'` 分支。

#### D-6 `SaveStatusIndicator.tsx`

```ts
const savedTitle = status === 'saved' && lastSavedAt
  ? copy.savedAt.replace('{time}', formatAbsoluteDateTime(lastSavedAt, locale, t, ''))
  : undefined;
```

`lastSavedAt` 是 **epoch 毫秒（number）**，因此**必须**同时扩展 `apiTime` 的入参（§4.1）。
只改这一行而不扩签名的做法会 `TypeError`——这正是本节要预先钉死的原因。

#### D-7 `segmentLinks.ts`

```ts
import { parseApiTimestamp } from '@/lib/apiTime';

function readIsoTime(value: string | undefined): number {
  const parsed = parseApiTimestamp(value);
  return parsed === null ? -Infinity : parsed;
}
```

语义等价校验：旧实现对 `undefined` / 空串 / 不可解析都给 `-Infinity`；`parseApiTimestamp`
对这三者都返回 `null`，映射后同为 `-Infinity`。`:323` 的比较
（`assignedAt(latest) <= readIsoTime(segment.appliedVoiceAt)`）因此行为不变，
但盲串的时区偏移被消除——"更新版本"的判定不再整体偏一个时区。

#### D-8 `messageConverter.ts`

该文件有 7 处 `new Date(msg.timestamp).getTime()`（`:67 :100 :122 :140 :160 :206 :227`）。
抽一个模块内函数，避免 7 处各写一遍：

```ts
import { parseApiTimestamp } from '@/lib/apiTime';

const toEpochMs = (value: string | number | Date): number =>
  parseApiTimestamp(value) ?? 0;
```

`:227` 的 `note.createdAt || new Date(msg.timestamp).getTime()` 改为
`note.createdAt || toEpochMs(msg.timestamp)`。
`:67 :100 :122 :140 :160 :206` 是 `timestamp: new Date(msg.timestamp).getTime()`
一类，全部换成 `timestamp: toEpochMs(msg.timestamp)`。

#### D-9 `MyMaterialsModal.tsx`

**前置条件（v2 新增，P1-5）**：该组件的 `useLocale()` 当前**只解构了 `t`**（实测），
必须先改成 `const { t, locale } = useLocale();`。

```ts
// before (:181-193): 硬编码 'zh-CN'
const formatDate = (dateString: string): string => {
  try { return new Date(dateString).toLocaleString('zh-CN', {...}); }
  catch { return dateString; }
};

// after
const formatDate = (dateString: string): string =>
  formatAbsoluteDateTime(dateString, locale, t, dateString);
```

`locale` 从 `useLocale()` 取。这是 #6/#14 的同一族：**用户切到 English 后日期仍是中文格式**。

#### D-10 `VideoAnalysisModal.tsx:119`

**前置条件（v2 新增，P1-5）**：该组件的 `useLocale()` 当前**只解构了 `t`**（实测），
必须先改成 `const { t, locale } = useLocale();`。

`new Date(analysisResult.timestamp).toLocaleTimeString()` → `formatAbsoluteDateTime(analysisResult.timestamp, locale, t, '')`。
该字段由前端 `new Date().toISOString()` 写入（`VideoEditingInterface.tsx:1490`），
带 `Z`，因此是纯方言问题，不是时区问题；但同一处 `toLocaleTimeString()` 无 locale 参数，
在 zh-CN 界面上会输出浏览器默认语言，与相邻文案不一致。

> 注意与 D-11 的区别：这里原实现是 `toLocaleTimeString()`（只有时分秒，无日期），
> 换成 `formatAbsoluteDateTime` 后会**多出日期前缀**（跨天时）。这是 #14 要求的方向
> （"哪一天"必须可见），但属于可见文案变化，实施后需目视确认该弹窗不因变长而换行溢出。

#### D-11 `CoverRevisionHistory.tsx:42`

`new Date(timestamp).toLocaleString(locale)` → `formatAbsoluteDateTime(timestamp, locale, t, c.unknownDate)`，
并把 `dateTime` 属性的 `new Date(timestamp).toISOString()` 一起改成 `new Date(timestamp).toISOString()`
（保留：`dateTime` 需要机器可读的绝对时刻，且此处 `timestamp` 已是 epoch number，
**不构成解析缺陷**，只改显示侧）。为免评审误解，这里显式登记：`dateTime` 属性**保留**。

#### D-12 前端 `#6` 的收尾

审计 #6「切换语言后已渲染文案不跟随」在上一轮只修了 toast 与编辑器加载失败。
本轮这 11 处 locale 方言修完后，**所有显示时间的字符串都由 `t` 派生**，
于是"切语言 → 时间文案跟随"成为结构上的必然（不再依赖逐个组件补 `useEffect`）。
`T-FE-13` 用源码级断言兜住：`apiTime` 之外不得出现 locale 时间格式化。

#### D-13 `CoverCandidates.tsx:8-24` `JobElapsed`（v2 新增，v1 基线遗漏）

```ts
// before (:18-21) — hand-written Z patch + bare parse
const timestamp = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(job.createdAt)
  ? job.createdAt : `${job.createdAt}Z`;
const started = Date.parse(timestamp);
if (!Number.isFinite(started)) return null;

// after
import { parseApiTimestamp } from '@/lib/apiTime';

const started = parseApiTimestamp(job.createdAt);
if (started === null) return null;
```

语义等价：`null` ↔ 原 `!Number.isFinite` 两条返回路径一致；手写 `Z` 补全由
`parseApiTimestamp` 内部的 `HAS_OFFSET` 规则承担。**这是 v1 §4.3 声称要收、
却漏在 §1.1 基线外的一处**——基线不全，验收无法证伪。

#### D-14 `AgentActivityRail.tsx:39-46` `formatPublished`（v2 新增）

```ts
// before — Date.parse then hand-rolled local-time string
export function formatPublished(value: string): string {
  const stamp = Date.parse(value);
  if (!Number.isFinite(stamp)) return value;
  const date = new Date(stamp);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} `
    + `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

// after — same output SHAPE (YYYY-MM-DD HH:mm), but offset-less values are UTC
import { parseApiTimestamp } from '@/lib/apiTime';

export function formatPublished(value: string): string {
  const stamp = parseApiTimestamp(value);
  if (stamp === null) return value;
  const date = new Date(stamp);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} `
    + `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
```

**为什么不改成 `formatAbsoluteDateTime`**：`T-FE-19` 断言输出形如
`2026-11-26 08:30`（固定 `YYYY-MM-DD HH:mm`），而 `formatAbsoluteDateTime` 输出
"今天 HH:mm" / "11月26日 08:30"。文章发布日需要**确定的绝对日期**，不是相对措辞。
所以这里只修**解析**（这是 `#2` 的真缺陷：无偏移按本地解析），不动**格式**。
`formatPublished` 也因此**不**进 locale 棘轮白名单——它本身不调 `toLocale*`。

#### D-15 `segmentMenuExtras.ts:33-38` `formatClock`（v2 新增，v1 基线遗漏）

```ts
// before
function formatClock(material: MaterialItem): string {
  const stamp: unknown = material.metadata?.segment_assigned_at;
  if (typeof stamp !== 'number' || !Number.isFinite(stamp)) return '--:--';
  const date = new Date(stamp);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

// after
function formatClock(material: MaterialItem): string {
  const stamp = material.metadata?.segment_assigned_at;
  if (typeof stamp !== 'number') return '--:--';
  const ms = parseApiTimestamp(stamp);
  if (ms === null) return '--:--';
  const date = new Date(ms);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}
```

`stamp` 是 epoch 毫秒（`typeof === 'number'`），因此 `parseApiTimestamp` 走 `number` 分支，
**必须先落地 §4.1**。这条是把"数字时间戳绕过唯一口径"的最后一处收口；
它不进 locale 棘轮（`getHours()` 不调 `toLocale*`），但会进 RULE B 的块级判据。

#### D-16 `authBridge.ts:630/638`（v2 新增）

```ts
import { parseApiTimestamp } from '@/lib/apiTime';

// offlineDaysLeft (:630)
const deadline = parseApiTimestamp(graceUntil);
if (deadline === null) return null;

// secondsUntil (:638)
const at = parseApiTimestamp(deadline_);
if (at === null) return 0;
```

现状的真实风险：账号服务的 `graceUntil` 由 `toISOString()` 产出（带 `Z`），所以**当前不出错**；
但一旦某天服务端改为无偏移输出，这两个倒计时会整体偏一个时区，而 `Date.parse` 不会报警。
`parseApiTimestamp` 的 `HAS_OFFSET` 规则 + 开发期 `console.warn` 正是为此设的。
**等价性**：`null` ↔ 原 `!Number.isFinite` 分支一致，返回值不变。

> 也可以选择把 `authBridge.ts` 放进 RULE A 白名单（现状无缺陷）。v2 选择**消除**而非**豁免**：
> 白名单每加一行都是一次永久性的注意力负担，而这两处改法各只有两行、语义完全等价。

### 2.4 不做的事（明确边界）

- **不改 `iso_utc` 的实现与签名**。它已正确（`naive_is_utc` 默认 `True`，`False` 仅用于
  `now()`/`fromtimestamp()`）。本轮只增加调用点。
- **不改 `video_project_service._iso()`**。上一轮已归一为 UTC+`Z`，`#2`/`#3` 的回归就压在它上面。
- **不动剩下 51 处 `.isoformat()`**（无 UI 时间展示），只用向下棘轮锁住。
- **不改 WebSocket / SSE 事件里的时间字段**（`agentTurnLifecycle.ts:178` 等）：那些 `new Date()`
  是产侧，且不经 HTTP JSON 边界，无 `Z` 语义问题。
- **不引入 Day.js / date-fns**：`apiTime` 已经覆盖三种格式，新增依赖会把"单一口径"变成"两套 API"。

---

## 3. 文件 / 模块变更计划

### 3.1 后端（6 文件）

| # | 文件 | 动作 | 意图 |
|---|---|---|---|
| 1 | `backend-services/basic-service/app/routers/audio_router.py` | 改（2 处 + 1 import） | `timestamp` 走 `iso_utc(naive_is_utc=False)` |
| 2 | `backend-services/basic-service/app/routers/storage_router.py` | 改（1 处 + 1 import） | `upload_time` 同上 |
| 3 | `backend-services/basic-service/app/routers/video_export_router.py` | 改（2 处 + 1 import） | `createdAt` / `exportedAt` 同上 |
| 4 | `backend-services/basic-service/app/services/timeline_parser_service.py` | 改（1 处 + 1 import） | 去掉假的 `Z`，改 `iso_utc` |
| 5 | `backend-services/basic-service/tests/test_iso_time_producer_forms.py` | **新建** | 禁用形式 = 0 + `.isoformat()` 向下棘轮 |
| 6 | `backend-services/basic-service/tests/test_iso_time_residual.py` | 改（+1 用例） | `T-BE-7`：`exported_at` 的 `Z` 与真实 UTC 相差 < 5 s |

### 3.2 前端（18 文件）

| # | 文件 | 动作 | 意图 |
|---|---|---|---|
| 7 | `src/lib/apiTime.ts` | 改 | 四个导出接受 `number`（epoch ms）；`HAS_OFFSET` 与未来态兜底不变 |
| 8 | `src/lib/__tests__/noDirectApiTimestampParse.test.ts` | 重写 | 判据升级为"行级强规则 + 块级宽规则"两级，块级白名单 |
| 9 | `src/lib/__tests__/noLocaleTimeDialect.test.ts` | **新建** | locale 时间方言 = 0（白名单带理由） |
| 10 | `src/lib/__tests__/apiTime.test.ts` | 改（+4 用例） | `number` 入参、`formatAbsoluteDateTime(number)`、未来态、跨天 |
| 11 | `src/components/auth/AccountMenu.tsx` | 改 | D-1 |
| 12 | `src/components/settings/YouTubeSettingsPanel.tsx` | 改（先补 `locale` 解构） | D-2（3 处） |
| 13 | `src/components/video/components/StoryboardScriptTab/PackSelector.tsx` | 改 | D-3 |
| 14 | `src/components/video/projects/VideoEditorContainer.tsx` | 改 | D-4 / D-5 |
| 15 | `src/components/video/workbench/SaveStatusIndicator.tsx` | 改 | D-6 |
| 16 | `src/components/video/lib/segments/segmentLinks.ts` | 改 | D-7 |
| 17 | `src/lib/video-editing-agent/messageConverter.ts` | 改 | D-8（7 处 → 1 个 `toEpochMs`） |
| 18 | `src/components/video/components/MyMaterialsModal/MyMaterialsModal.tsx` | 改（先补 `locale` 解构） | D-9（去硬编码 `'zh-CN'`） |
| 19 | `src/components/video/components/VideoAnalysisModal/VideoAnalysisModal.tsx` | 改（先补 `locale` 解构） | D-10 |
| 20 | `src/components/video/cover/CoverRevisionHistory.tsx` | 改 | D-11 |
| 21 | `src/components/browser/AgentActivityRail.tsx` | 改 | `formatPublished` 改走 `parseApiTimestamp`（**该文件无手写 `Z` 补全**，缺陷是无偏移值按本地解析，见 P1-3） |
| 22 | `src/components/video/cover/CoverCandidates.tsx` | 改 | `JobElapsed` 去掉手写 `Z` 补全（全仓 3 处之一，`CoverCandidates.tsx:19`） |
| 23 | `src/components/video/components/SegmentCard/segmentMenuExtras.ts` | 改 | `formatClock`（`:33-38`）改走 `parseApiTimestamp`——v1 基线遗漏的第 3 处真缺陷 |
| 24 | `src/lib/api/authBridge.ts` | 改 | `offlineDaysLeft:630` / `secondsUntil:638` 的裸 `Date.parse` 改 `parseApiTimestamp`（RULE A 白名单的最优解是消除而非豁免） |

> **实施提醒（上一轮 I-5 的复刻）**：任何给组件新增 `@/lib/apiTime` import 的改动，
> 都可能让 `compileComponent` 类的源码编译测试报 `unmapped import`。
> 涉及本轮的实测存在性：`src/components/video/workbench/__tests__/EditorTopBar.test.tsx`
> 已在上一轮补过映射；本轮新增 import 的组件**没有**同类编译测试（逐文件核对过），
> 因此不需要补映射。若实施时发现新报错，按 I-5 的方式补模块表并写入 §10。
>
> **`segmentMenuExtras.ts` 需确认它是否被 SegmentCard 的编译测试覆盖**：若有
> `compileComponent` 类测试加载它，新增 import 会一并触发 I-5 的模块映射问题。
> 实施第 6 步时先跑 `npx vitest run src/components/video/components/SegmentCard` 确认。

### 3.3 文档（2 文件）

| # | 文件 | 动作 |
|---|---|---|
| 25 | `docs/plans/audit-261202-time-dialect-closure/spec.md` | 本方案；实施后追加 §10 |
| 26 | `docs/plans/audit-261202-time-dialect-closure/scripts/measure_ratchets.py` | 随方案交付的实测脚本（复跑可验证 §1 全部数字） |

> **文件计数（v2）**：后端 6 行 + 前端 18 行 + 文档 2 行 = **26 行**，其中
> **24 个代码文件 + 2 个文档**（`scripts/_rev_probe_*.py` 是评审侧探针，不计入实施范围）。
> v1 正文写"22 个文件"、§3 表按 6+16+2=24 行合计，两处互不一致且都少算了
> D-13/D-14/D-15/D-16 四行；**以本表（编号 1–26）为准**。

---

## 4. 接口设计

### 4.1 `src/lib/apiTime.ts`：入参并集扩展到 `number`

```ts
export type ApiTimestampInput = string | number | Date | null | undefined;

export function parseApiTimestamp(iso: ApiTimestampInput): number | null;
export function relativeSortValue(iso: ApiTimestampInput): number;
export function formatRelativeTime(
  iso: ApiTimestampInput, locale: SupportedLocale, t: Translations, fallback?: string,
): string;
export function formatAbsoluteDateTime(
  iso: ApiTimestampInput, locale: SupportedLocale, t: Translations, fallback?: string,
): string;
```

`number` 分支的语义：

```ts
if (typeof iso === 'number') return Number.isFinite(iso) ? iso : null;
```

**为什么必须扩**：`SaveStatusIndicator.lastSavedAt` 与 `SegmentCard` 的 `appliedVoiceAt`
是 epoch 毫秒。若不扩，D-6 只能写回 `new Date(number)` —— 那既不是解析缺陷也不是方言缺陷，
却会让 locale 棘轮与主棘轮的"要不要白名单"反复拉扯。扩一个 `number` 分支是成本最低的收敛。

**兼容性**：`string | Date | null | undefined` 是现有签名的子集，所有既有调用点零改动。

> **v2 补（P1-8 降级项）**：`relativeSortValue` 必须与其余三个导出**一起**扩到 `ApiTimestampInput`。
> 它的现状是 `relativeSortValue(iso: string | null | undefined)`（`apiTime.ts:59`），内部同样
> 直调 `parseApiTimestamp`。这不是缺陷修复，而是**同一模块内的契约一致性**——否则调用方按
> 新契约传 `number` 时，只有这一个导出会报类型错，形成"文档说四个都收 `number`、实际只有一个不收"
> 的落差。四个导出统一后，`T-FE-14` 追加一条 `relativeSortValue(1712345678000) === 1712345678000`。

### 4.2 后端 `iso_utc` 的调用契约（不新增参数）

| 价值来源 | 必传参数 | 依据 |
|---|---|---|
| ORM 回读（`DateTime(timezone=True)`） | 默认 `naive_is_utc=True` | 朴素 **UTC**，直接打戳 |
| `datetime.now()` | `naive_is_utc=False` | 朴素**本地**墙钟 |
| `datetime.fromtimestamp(stat.st_x)` | 传 `tz=timezone.utc` 后默认即可 | 见 `storage_service.py:361-362` 既有写法 |
| 已有 aware 值（`datetime.now(timezone.utc)`） | 任一（`tzinfo` 非空时分支出不入） | 函数内部只剩 `astimezone` |

### 4.3 前端不得出现的时间格式化（棘轮契约）

以下四类 API 之外的 locale 时间格式化，**新增即红**：

1. `.toLocaleString(` / `.toLocaleTimeString(` / `.toLocaleDateString(`（locale 棘轮）
2. 裸 `Date.parse(`（主棘轮 RULE A，行级）
3. 函数体内 `new Date(x)` 与 API 字段名共现（主棘轮 RULE B，块级）

**关于"手写 `Z` 补全"的实测更正（v2，P1-3）**：v1 §4.3 称
"`CoverCandidates.tsx:18`、`CoverRevisionHistory.tsx`、`AgentActivityRail.tsx` 曾各自手写补 `Z`"，
其中后两者**不成立**。实测全仓"没有偏移就补 `Z`"的写法**恰好 3 处**：

| 位置 | 形态 | 本轮处置 |
|---|---|---|
| `src/lib/apiTime.ts:50` | `hasOffset ? trimmed : \`${trimmed}Z\`` | **保留**（这是唯一口径本体） |
| `src/components/video/cover/coverResourceUtils.ts:9` | `Date.parse(zoned ? normalized : \`${normalized}Z\`)` | **保留**（纯函数，有 `mergeCoverAssets` 单测覆盖，改它收益低于风险） |
| `src/components/video/cover/CoverCandidates.tsx:19` | `? job.createdAt : \`${job.createdAt}Z\`` | **本轮收回 `parseApiTimestamp`** |

- `CoverRevisionHistory.tsx:25` 走的是 `parseCoverCreatedAt(revision?.createdAt)`，**没有**自己的补 `Z` 逻辑。
- `AgentActivityRail.tsx:39-46` 的 `formatPublished` 只做 `Date.parse(value)` 后直出本地时区字符串，
  **缺陷是"无偏移值按本地解析 + 无 locale 感知"**，不是"手写补 `Z`"。修法是改走
  `parseApiTimestamp` + `formatAbsoluteDateTime`，与补 `Z` 无关。

因此本节末的断言改为：**手写 `Z` 补全只剩 `apiTime.ts` 与 `coverResourceUtils.ts` 两处**
（v1 写的"只剩 `coverResourceUtils` 一处"少算了 `apiTime` 自己）。

---

## 5. 数据模型

**本轮无 schema 变更、无迁移、无 `create_all` 影响。** 只涉及序列化口径，因此数据模型一节记录的是
**字段语义契约**，供后续轮次引用：

| 字段 | 现有出处 | 语义 | 本轮是否改 |
|---|---|---|---|
| `video_projects.created_at / updated_at / last_opened_at` | `video_project_service._iso()` | UTC，带 `Z` | 否（上一轮已归一） |
| `cached_materials.created_at / updated_at` | `storage_service.py:361-362` | 文件系统瞬间 → UTC | 否（上一轮已改） |
| `exported_at`（时间轴导出的 summary） | `timeline_parser_service.py:307` | 导出瞬间 | **是**：本地墙钟+假 `Z` → 真 UTC |
| `audio.timestamp` | `audio_router.py:324,343` | 事件时刻 | **是** |
| 上传的 `upload_time` | `storage_router.py:504` | 上传时刻 | **是** |
| 导出任务的 `createdAt / exportedAt` | `video_export_router.py:334,340` | 任务时刻 | **是** |
| `AgentActivityEntry.articleMeta.publishedAt` | 外部页面解析 | 原文发布时间（可能无偏移） | 显示侧改为 `parseApiTimestamp` |
| `message.timestamp` | 前端 `toISOString()` / 历史 localStorage | 消息时刻 | 解析侧统一 `toEpochMs` |
| `SessionInfo.lastSeenAt / lastVerifiedAt` | 账号服务 `toISOString()` | 设备时刻 | 否（已是 UTC），显示侧改方言 |
| `storyboard_packs.createdAt` | 后端 `_iso()` | UTC | 否，显示侧改方言 |

---

## 6. 测试与验收标准

### 6.1 后端

| ID | 用例 | 判据 |
|---|---|---|
| `T-BE-7` | `test_iso_time_residual.py::test_exported_at_is_real_utc` | `timeline_parser_service` 产出的 `exported_at` 以 `Z` 结尾，且与本机 `datetime.now(timezone.utc)` 相差 < 5 s（**不再 skipif(UTC)**，因为比较对象是 aware UTC 而非朴素 `utcnow()`） |
| `T-BE-8` | `test_iso_time_producer_forms.py::test_no_forbidden_producer_form` | 4 个文件 6 处禁用形式全部清零；**失败信息点名文件:行** |
| `T-BE-9` | `test_iso_time_producer_forms.py::test_isoformat_count_only_goes_down` | `.isoformat()` 计数 ≤ 51（现测 57） |
| `T-BE-10` | `test_audio_router_timestamps_are_utc`（真实调用，非源码断言） | 造一次音频事件，`timestamp` 带 `Z` 且与真实 UTC 相差 < 5 s；**这条正是上一轮 I-2 的教训：源码级棘轮不能替代一次真实调用** |

### 6.2 前端

| ID | 用例 | 判据 |
|---|---|---|
| `T-FE-11` | `noDirectApiTimestampParse.test.ts` | 函数体内共现检测生效：把 `AccountMenu.formatTimestamp` 恢复成旧写法会让它**红**（先红后绿，不得只验证绿） |
| `T-FE-12` | 同上 | `ALLOW` 每行仍命中真实文件/起始行（防止删函数后白名单变成僵尸） |
| `T-FE-13` | `noLocaleTimeDialect.test.ts` | `apiTime` 之外无 locale 时间格式化；`dateFormat.ts` 与 5 个"数字"文件在白名单内 |
| `T-FE-14` | `apiTime.test.ts` | `parseApiTimestamp(1712345678000) === 1712345678000`；`parseApiTimestamp(NaN) === null`；`formatAbsoluteDateTime(epochMs, ...)` 不抛 |
| `T-FE-15` | 同上 | 未来时间仍返回 `justNow`（`#2` 的硬约束不因入参扩展而回退） |
| `T-FE-16` | `AccountMenu` 源码级断言 | 含 `formatAbsoluteDateTime(`；**不含** `Date.parse(` 与 `toLocaleString(` |
| `T-FE-17` | `PackSelector` 源码级断言 | 不含 `toLocaleTimeString(` / `'zh-CN'` 字面量；含 `formatAbsoluteDateTime(` |
| `T-FE-18` | `MyMaterialsModal` 源码级断言 | 不含 `toLocaleString('zh-CN'`；含 `formatAbsoluteDateTime(` |
| `T-FE-19` | `AgentActivityRail.article.test.tsx`（既有） | `formatPublished('2026-11-26T08:30:00Z')` 仍匹配 `^2026-11-2\d \d{2}:\d{2}$`；`formatPublished('yesterday') === 'yesterday'`（不可解析 → 原样，行为不回退）。**v2 注（P2-1）**：该断言依赖机器时区，新样本避免使用 23:00–24:00 UTC |
| `T-FE-20` | `segmentLinks` | `readIsoTime(undefined) === -Infinity`；`readIsoTime('2026-12-03T02:16:54')` 与 `...Z` **解析为同一 epoch**（先红后绿） |
| `T-FE-21` | `messageConverter` | 7 处调用全部指向 `toEpochMs`；无裸 `new Date(msg.timestamp)` |
| `T-FE-22` | `noDirectApiTimestampParse` 的"手写 Z 补全"计数 | **只剩 `apiTime.ts` 与 `coverResourceUtils.ts` 两处**（现测 3 处；v1 写"只剩 `coverResourceUtils` 一处"漏算了 `apiTime` 自己，见 §4.3） |
| `T-FE-23` | `noDirectApiTimestampParse` **RULE A** | 裸 `Date.parse(` 仅剩白名单内的 5 行；`formatPublished` / `readIsoTime` / `JobElapsed` 三处一旦回退即红（**这条是 P0-1 的守卫**） |
| `T-FE-24` | 切块器自检（RULE B） | 对 `CoverCandidates.tsx` 切块，`JobElapsed` 块必须**从 `:8` 起、覆盖到 `:24`**（证明 `const` 行不再截断块）；块数断言 22（修正后实测值） |
| `T-FE-25` | `segmentMenuExtras` 源码级断言 | 含 `parseApiTimestamp(`；**不含** `new Date(stamp)` |
| `T-FE-26` | `authBridge` 源码级断言 | `offlineDaysLeft` / `secondsUntil` 内**不含** `Date.parse(`；含 `parseApiTimestamp(` |

### 6.3 与上游 22 条的对应（本轮补齐的验收面）

| 上游条目 | 上一轮判定 | 本轮由哪几条 `T-*` 真正闭合 |
|---|---|---|
| `#2` 时间戳时区错算 | PARTIAL | `T-FE-20`（`segmentLinks`）、`T-FE-19`（`formatPublished`）、`T-BE-7/8/10` |
| `#6` 切换语言后已渲染文案不跟随 | PARTIAL | `T-FE-13`、`T-FE-17`、`T-FE-18`（时间文案全部由 `t` 派生） |
| `#14` 列表与编辑器时间格式不一致 | PARTIAL | `T-FE-16`（账号菜单）、`D-2`（YouTube 设置）、`T-FE-18`（素材库）——**四处方言清零后，#14 不再依赖"某个组件记得调 apiTime"** |

### 6.4 回归门（必须全绿，数字为「本轮实施前」基线）

```bash
# 前端
npx vitest run src/lib/__tests__/apiTime.test.ts src/lib/__tests__/noDirectApiTimestampParse.test.ts \
  src/lib/__tests__/noLocaleTimeDialect.test.ts
npx vitest run src/components/video/workbench src/components/video/projects src/components/auth
npx vitest run src/components/video/cover src/components/video/effects src/components/video/lib
npx vitest run src/components/browser src/lib/video-editing-agent
npx vitest run src/components/settings          # v2 补：D-2 改动 YouTubeSettingsPanel，其测试在此
npx vitest run src/components/video/components  # v2 补：D-9/D-10/D-23 三处均在此目录下
npm run type-check     # 基线 27 条既有错误，本轮必须新增 0

# 后端（backend-services/basic-service，venv 内）
pytest tests/test_iso_time_residual.py tests/test_iso_time_producer_forms.py -q
pytest tests/test_video_projects_audit_261202.py -q
```

> **v2 为什么补两条**：`src/components/settings/YouTubeSettingsPanel.test.tsx` 与
> `src/components/video/components/` 下的组件测试**都真实存在**（实测 `dir` 已确认），
> 而本轮 D-2 / D-9 / D-10 恰好改这三个文件。v1 的回归门不跑它们，等于"改了不验"。
> 这是回归门覆盖缺口，不是可选项。

**已知既有失败（非本轮引入，不计入本轮门）**：
`src/lib/video-editing-agent/__tests__/toolkitTools.test.ts` 有 5 条
`ReferenceError: Cannot access '__vite_ssr_import_59__' before initialization`
（`tools/index.ts:144` 的循环导入），上一轮已用 `git stash` 单独回退验证过同型失败。
**但本轮 D-8 改动了 `messageConverter.ts`**，因此必须重新验证这 5 条仍是同一原因：
若改动后失败数从 5 变多，视为本轮回归，必须先修。

---

## 7. 实施顺序

> **v2 重排（P0-3）**：v1 的顺序是"先改源码（步 1）→ 再让测试红（步 2）"，这是**自相矛盾**的：
> 步 1 已把 6 处禁用形式改成 `iso_utc`，步 2 新建的测试此时**看不到任何禁用形式**，直接绿，
> "先红后绿"的红不可能被观测到。v2 改为**测试先行**（guard-first）：每一族的守卫都要
> 在源码修好**之前**写下并复跑确认红，再改源码。

| 序 | 步骤 | 交付判据 |
|---|---|---|
| 1 | 先写 `test_iso_time_producer_forms.py`（B-3），**不改任何源码**，直接跑 | **红**，且失败信息逐条点名 §1.3 的 6 处 / 4 文件（把红的输出摘要贴进 §10） |
| 2 | 后端 6 处 + 4 行 import（B-1） | 步 1 的测试转**绿**；`T-BE-8`/`T-BE-9` 绿 |
| 3 | 补 `T-BE-7`（`exported_at` 真 UTC）与 `T-BE-10`（`audio` 真实调用） | 两条绿；**实现真实调用而非源码断言**（上一轮 I-2 的教训） |
| 4 | `apiTime.ts` 四个导出统一扩 `number`（§4.1）+ `apiTime.test.ts` 4 条 | `T-FE-14/15` 绿 |
| 5 | 重写主棘轮为两级判据（R-1′/R-1″/R-2），**先跑不改源码** | **红**：RULE A 命中 10 行 / 9 文件（§1.5），白名单内 5 行已豁免；RULE B 命中 22 块 / 18 文件，其中白名单 **15** 块、待修 **7** 块（`scripts/_rev_probe_accounting.py` 逐块归类实测）。把两份红的命中清单贴进 §10 |
| 6 | 新增 locale 棘轮（R-3），**先跑不改源码** | **红**：命中 11 行 / 9 文件（§1.2），白名单外恰 10 行 |
| 7 | 按 §2.3 依次修 D-1…D-11，外加 `CoverCandidates`（D-13）、`AgentActivityRail`（D-14）、`segmentMenuExtras`（D-15）、`authBridge`（D-16） | 步 5 / 6 的两个棘轮**全部转绿** |
| 8 | `§6.4` 全量回归（含 v2 新增的 `settings` 与 `video/components` 两条）+ `scripts/measure_ratchets.py` 复跑 | 全绿；复跑数字写进 §10 |

**为什么先红后绿**：上一轮 `P1-4` 的教训是"守卫在 UTC 机器上恒绿"，即**没有被证明会红的守卫等于没有守卫**。
本轮后端禁用测试与两个棘轮都必须先在**未修改的源码**上观测到红（步 1 / 5 / 6），
并在 §10 记下红的输出摘要。**顺序不可调换**：先改源码再写守卫，等于放弃"守卫能红"的证明。

---

## 8. 风险与缓解

| ID | 风险 | 影响 | 缓解 |
|---|---|---|---|
| R-1 | "函数体共现"误报：`new Date(parseApiTimestamp(x))` 这类**正确**写法也会同时命中解析与字段名 | 中 | 交付的 `measure_ratchets.py` 已实测出 4 个此类假阳性；全部进块级白名单并写明"消费的是 epoch number"。**禁止**为过测把判据改回同行 |
| R-2 | 块切分对 JSX 内联函数不稳定（`YouTubeSettingsPanel` 被识别成 `<module>`） | 中 | 块切分只依赖 `function` / `const x =` 两个头部 + 花括号深度；不为追求完美而引入解析器。判据是"宁可多报也不要漏报"，多报的进白名单 |
| R-3 | `apiTime` 扩 `number` 后，`number` 被当成"秒"传入 | 高 | 契约写死"**毫秒**"，`T-FE-14` 断言 `parseApiTimestamp(1712345678000) === 1712345678000`（恒等）；`lastSavedAt` 的产出点是 `Date.now()`，是毫秒 |
| R-4 | `timeline_parser_service` 的 `exported_at` 语义变化影响导出文件的兼容性 | 低 | 只影响新导出；旧导出文件不回读该字段做计算（`TimelineRepository.ts:235` 仅透传）。`T-BE-7` 覆盖新值 |
| R-5 | `D-8` 改 `messageConverter.ts` 触发该目录的既有循环导入失败扩散 | 中 | §6.4 已写明"失败数从 5 变多即视为本轮回归"；必要时把 `toEpochMs` 放在文件内而非抽到 `@/lib/apiTime` 之外的新模块，避免新增 import 环 |
| R-6 | `D-9` 去掉硬编码 `'zh-CN'` 后，中文用户的日期格式从 `2026/12/03 02:16` 变为 `12月3日 02:16` | 低 | 这正是 #14 要求的"与编辑器一致"；`formatAbsoluteDateTime` 同一天输出 `今天 HH:mm`，跨天输出带日期。若评审认为信息量下降，可把 `formatAbsoluteDateTime` 的跨天分支改成 `YYYY-MM-DD HH:mm`（**一处改，全局生效**，这正是单一口径的收益） |
| R-7 | 51 处 `.isoformat()` 的向下棘轮被下一次"顺手加一行"抬高 | 中 | 棘轮失败信息直接写着 "Route the new one through iso_utc() instead of raising the ceiling"；抬高 ceiling 必须同时在本文件 §10 登记理由 |
| R-8 | 本轮触及 26 个文件，回归面广 | 中 | §6.4 把回归门拆成 7 条独立命令，逐条跑、逐条记；`type-check` 以"新增 0"为判据（基线 27 条既有），不以"总数为 0"为判据 |

---

## 9. 不在本轮范围（非遗漏）

| 项 | 理由 | 建议 |
|---|---|---|
| 剩余 51 处后端 `.isoformat()` | 无 UI 时间展示，改它们收益低于回归成本 | 向下棘轮已锁住；后续按"有 UI 消费"逐个收 |
| `webserver/` 的时间序列化 | 独立子项目，`toISOString()` 已带 `Z`，无同族缺陷 | 无需处理 |
| `coverResourceUtils.parseCoverCreatedAt` 与 `parseApiTimestamp` 的合并 | 纯函数、有独立测试覆盖；合并收益 < 风险 | 保留，`T-FE-22` 断言手写 `Z` 补全只剩 `apiTime.ts` 与它两处 |
| `i18n.ts` 拆分（13748 行） | 独立重构条目，与时间口径无关 | 单列 |
| 移动端 390 px 的完整适配 | 上一轮只做到"可达"；`#10` 的验收已过 | 单列 |
| 设置分类重命名/合并（`#11` 的次要诉求） | 涉及 5 处注册点，改动面与本轮无关 | 单列 |
| `timeline/utils.ts` 的会话时钟（`formatTimestamp(date: Date)`） | 传入的是进程内 `Date`，无 API 字符串，且不带日期，不在 `#14` 的验收面 | 白名单 + 理由 |
| `AgentExecutionNode` 等 5 处 `formatTimestamp(node.timestamp)` | 同上，`node.timestamp` 是 `Date` | 白名单（在 `timeline/utils.ts` 这一个文件内） |

---

## 10. 实施过程发现的方案缺陷（实施时填写）

格式：编号 / 原设计 / 实际做法 / 原因 / 可否回退的条件。**不要静默偏离**。

> 状态：**已实施（实施轮填写完毕）**。§3 的 26 行（24 代码文件 + 2 文档）全部落地，
> 未提交（提交由下一节点负责）。下面 I-1…I-9 是实施过程中发现的方案缺陷与刻意偏离，
> P-1…P-3 是遗留问题。

### 10.1 先红后绿的实测记录（C1 要求，不可事后补写）

每一族守卫都在**未修改的源码**上先跑出红，再改源码。原始输出摘要：

**步 1 —— `tests/test_iso_time_producer_forms.py` 先行（源码未改）**

```
2 failed
E  use app.utils.iso_time.iso_utc():
E    app\routers\audio_router.py:324 [local wall clock] "timestamp": datetime.now().isoformat(),
E    app\routers\audio_router.py:343 [local wall clock] "timestamp": datetime.now().isoformat()
E    app\routers\storage_router.py:504 [local wall clock] "upload_time": datetime.now().isoformat(),
E    app\routers\video_export_router.py:334 [local wall clock] createdAt=datetime.now().isoformat(),
E    app\routers\video_export_router.py:340 [local wall clock] 'exportedAt': datetime.now().isoformat(),
E    app\services\timeline_parser_service.py:307 [hand-faked Z] "exported_at": datetime.now().isoformat() + "Z",
E    app\services\timeline_parser_service.py:307 [local wall clock] "exported_at": datetime.now().isoformat() + "Z",
E  AssertionError: 57 .isoformat() call sites, ceiling 51. Route the new one through iso_utc() instead of raising the ceiling.
```

**步 5 —— 主棘轮改两级判据后（源码未改）**

```
RULE A  6 行 / 5 文件（10 行命中减去 4 个白名单文件）
  src/components/auth/AccountMenu.tsx:24            const at = Date.parse(iso);
  src/components/browser/AgentActivityRail.tsx:40   const stamp = Date.parse(value);
  src/components/video/cover/CoverCandidates.tsx:20 const started = Date.parse(timestamp);
  src/components/video/lib/segments/segmentLinks.ts:302 const parsed = value ? Date.parse(value) : Number.NaN;
  src/lib/api/authBridge.ts:630                     const deadline = Date.parse(graceUntil);
  src/lib/api/authBridge.ts:638                     const at = Date.parse(deadline);

RULE B  7 块（与 _rev_probe_accounting.py 的 FIX 清单逐块一致）
  src/components/auth/AccountMenu.tsx:23                                formatTimestamp
  src/components/settings/YouTubeSettingsPanel.tsx:31                   YouTubeSettingsPanel
  src/components/video/components/StoryboardScriptTab/PackSelector.tsx:15  PackSelector
  src/components/video/projects/VideoEditorContainer.tsx:82             formatBackupDate
  src/components/video/projects/VideoEditorContainer.tsx:115            VideoEditorContainer
  src/components/video/workbench/SaveStatusIndicator.tsx:23             SaveStatusIndicator
  src/lib/video-editing-agent/messageConverter.ts:222                   pushSteers
```

**步 6 —— locale 棘轮新建后（源码未改）**

```
11 行 / 9 文件，白名单外恰 10 行（与 §1.2 基线逐行一致）：
  AccountMenu:26 / YouTubeSettingsPanel:131,132,135 / MyMaterialsModal:184 /
  PackSelector:26 / VideoAnalysisModal:119 / timeline/utils:57 /
  CoverRevisionHistory:42 / VideoEditorContainer:84 / SaveStatusIndicator:48
```

三处红都可复现，守卫不是"恒绿的空壳"（上一轮 P1-4 的教训）。

### 10.2 实施后复跑（`scripts/measure_ratchets.py` 原样复跑）

```
=== 1. body ratchet (ALLOW excluded)      blocks: 5  files: 5
=== 2. locale ratchet (ALLOW excluded)    lines: 1  files: 1
=== 3. backend producer forms             forbidden forms: 0  files: 0
total .isoformat() occurrences: 51
```

| 指标 | 实施后期望 | 实施后实测 | 判定 |
|---|---|---|---|
| 后端禁用形式 | 0 | **0** | 达成 |
| `.isoformat()` 计数 | 51 | **51** | 达成 |
| locale 棘轮命中（白名单外） | 0 | **0** | 达成 |
| 主棘轮 RULE A 命中（白名单外） | 0 | **0**（命中 4 行全在白名单：`apiTime`、`coverResourceUtils`、`http-client`、`hostToolAdapter`） | 达成 |
| 主棘轮 RULE B 命中（白名单外） | 0 | **0**（命中 14 块全在白名单） | 达成 |

> 说明：`measure_ratchets.py` 用的是**v1 的旧切块器与旧白名单**（保留以便复跑 §1 的原始基线），
> 因此它仍报 `blocks: 5 / lines: 1`。这 5 块与 1 行**全部是本方案白名单里的条目**
> （`coverTimeline:44`、`effectsTimeline:25`、`segmentLinks` 的 `new Date(0)` 块、
> `webToolAdapter:164`、`workspaceTools:78`；以及 `timeline/utils.ts:57` 的会话时钟）。
> 新判据的实测由 `scripts/_measure_after.py` 给出：RULE A 4 行 / 4 文件、RULE B 14 块 / 11 文件，
> 全部命中白名单。

### 10.3 RULE B 归类的实测更正（`_rev_probe_accounting.py` 复跑）

方案 v2 写的「22 块 = 7 修 + 15 白名单」在本工作树上复跑为 **23 块 = 7 修 + 16 白名单**。
多出的 1 块是 `apiTime.ts:1 <module>`——旧切块器把 `apiTime.ts` 的文件头注释块也当成命中块，
而它是**文件级白名单**，不影响结论。7 块 FIX 与 §7 步 5 的红清单逐块一致。

### 10.4 实施过程发现的方案缺陷

| ID | 原设计 | 实际做法 | 原因 | 可否回退 |
|---|---|---|---|---|
| **I-1** | §2.2 R-2 白名单键 `segmentLinks.ts:158`、`CoverRevisionHistory.tsx:14` | 改为 `:159` / `:15` | 两处都新增了 `@/lib/apiTime` 的 import 行，块起点整体下移 1 行。`T-FE-12`（白名单僵尸检测）要求键等于修正切块器的**实测**起点，故以实测为准 | 否。若删除新增 import（即回退 D-7/D-11）则键回到 `:158/:14` |
| **I-2** | §2.2 R-2 白名单含 `CoverCandidates.tsx:8`（JobElapsed）与 `MyMaterialsModal.tsx:16` | **两行都删除** | 修正切块器下 `CoverCandidates` 的 `JobElapsed` 起点是 `:10`（`:9` 是 `//` 注释行），不是 `:8`；而 D-13 把它体内的 `Date.parse` 换成 `parseApiTimestamp` 后，该块**不再命中 RULE B**（既无 `new Date(<arg>)` 也无 `Date.parse`）。`MyMaterialsModal` 同理（D-9 后块内只剩 `formatAbsoluteDateTime(`）。留着就是僵尸行，`T-FE-12` 会红 | 否。这是 v2 把"RULE A 锁定"误当成"RULE B 也命中"的连带错误 |
| **I-3** | §2.2 R-2 白名单缺 `VideoEditorContainer.tsx:115` | **新增该行**（理由：`legacy lastModified rehydrate: already parseApiTimestamp() -> epoch; the Date wrap is the field type`） | D-5 把 `hydrated` 的 `lastModified` 改成 `new Date(parseApiTimestamp(...) ?? ... ?? 0)` 后，该块仍是"解析 + 字段名共现"——与 `webToolAdapter:164` / `workspaceTools:78` 完全同型（消费的是 epoch number，`new Date()` 只是字段类型）。方案漏了这一块 | 否。除非把 `lastModified` 字段类型从 `Date` 改成 number |
| **I-4** | §2.2 `ARROW_HEAD` 只认 `function` / `(...) =>` / `x =>` 三种形态 | 追加第 4 种：以 `(` 结尾的头部（`const PackSelector: React.FC<Props> = ({`） | 多行形参的组件声明无法被前三种匹配，会退化成 `<module>:1`，于是 §1.5 与 R-2 承诺的 `PackSelector:15` 键**永远不可达**。评审探针 `_rev_probe_accounting.py` 用的就是含 `\|(` 的头部，实测 `:15`；实现与之对齐 | 否。回退会让 `PackSelector` 从 RULE B 漏掉（假阴性） |
| **I-5** | §6.2 `T-FE-24`：`JobElapsed` 块「从 `:8` 起、覆盖到 `:24`」 | 改为「起点 == 源码里 `function JobElapsed` 那一行的实测行号；块内同时含 `const active = isCoverJobActive(job)` 与 `return <span className="cover-muted">`；块以 `}` 收尾」 | 两点：① `:8` 是注释行 `// The clock is separate…`，函数声明在 `:10`；② 新增 import 后整体再 +1。硬编码行号在每次新增 import 后都会说谎，改为从源码推导后**不可漂移**，且断言语义更强（真的证明没被 `const` 行切断） | 否 |
| **I-6** | §2.2 `splitBlocks` 只规定"如何开块" | 另加 `codeOf()`：逐行剥离纯注释行与行尾注释，**不是**整块含注释就跳过 | 我最初的实现是"块内任一行是注释就跳过整块"，实测会让 `AccountMenu`、`PackSelector` 等含 JSDoc 的块整体消失（假阴性），与 P0-1 同型的错误。改为按行剥离后命中集与评审探针完全一致 | 否 |
| **I-7** | §4.3 locale 白名单键 `timeline/utils.ts:56` | 改为 `:57` | 实测 `toLocaleTimeString` 在 `:57`，`:56` 是上一行。白名单校验"该行仍格式化时间"会红 | 否 |
| **I-8** | D-5 直接写 `parseApiTimestamp(lm)` | 先窄化：`const lmInput = typeof lm === 'string' \|\| typeof lm === 'number' \|\| lm instanceof Date ? lm : null` | `data.lastModified` 的静态类型是 `unknown`，直接传会让 `type-check` 从 27 涨到 28（TS2345）。窄化后既满足类型，又保持"两种历史形态走同一入口"的语义 | 否 |
| **I-9** | §6.4 已知既有失败：「`toolkitTools.test.ts` 有 **5** 条 `ReferenceError … before initialization`」 | 实测基线是 **20 failed / 48 failed test files**，且根因不是循环导入，而是 `Error: No such built-in module: node:`（vitest 环境问题） | 用 `git stash push -- src/ backend-services/` 把本轮改动整体撤下后**原样复跑同一命令**，得到一模一样的 `20 failed / 48 failed files`；`git stash pop` 恢复。**结论：与本轮无关**。§6.4 的判据「失败数从 5 变多即视为本轮回归」因此要按"与基线同数同因"来读，不能按字面的 5 来读 | 无需回退；这是环境层问题，需单列条目 |

### 10.5 遗留问题（P2，不阻塞本轮）

- **P-1** `CLAUDE.md` 仍无"时间唯一口径"的不变量记载（评审 P2-4 已登记）。本轮约束是只改
  `spec.md`，未动主线文档。建议下一轮在 `CLAUDE.md` 的 Backend Structure 一段补 2 行：
  `app/utils/iso_time.py::iso_utc()` 是 datetime 离进程的唯一序列化点，`src/lib/apiTime.ts`
  是前端唯一解析/格式化入口，两个棘轮测试分别锁住。
- **P-2** `T-FE-19`（`AgentActivityRail.article.test.tsx`）的时区脆性仍在（评审 P2-1）。
  本轮未新增 23:00–24:00 UTC 样本，该用例当前全绿，但仍是既有脆性。
- **P-3** D-7 让 `readIsoTime` 走 `parseApiTimestamp` 后，无偏移值在测试里会打
  `[apiTime] offset-less timestamp assumed UTC` 开发期警告（评审 P2-2，行为有意保留）。

### 10.6 回归门实测（§6.4 逐条）

| 命令 | 结果 |
|---|---|
| `npx vitest run src/lib/__tests__/apiTime.test.ts src/lib/__tests__/noDirectApiTimestampParse.test.ts src/lib/__tests__/noLocaleTimeDialect.test.ts` | **24 passed / 3 files** → 加 T-FE-16/17/18/22/25/26 后为 **3 files 全绿** |
| `npx vitest run src/components/video/workbench src/components/video/projects src/components/auth` | **236 passed / 41 files** |
| `npx vitest run src/components/video/cover src/components/video/effects src/components/video/lib` | **569 passed / 45 files** |
| `npx vitest run src/components/browser` | **84 passed / 8 files** |
| `npx vitest run src/lib/video-editing-agent` | 与基线**同数同因**（20 failed / 48 files，`No such built-in module: node:`），见 I-9 |
| `npx vitest run src/components/settings`（v2 新增） | **141 passed / 15 files** |
| `npx vitest run src/components/video/components`（v2 新增） | **828 passed / 89 files** |
| `npm run type-check` | **27 条 `error TS`**，与基线相同 → 新增 **0** |
| `pytest tests/test_iso_time_residual.py tests/test_iso_time_producer_forms.py -q` | **20 passed** |
| `pytest tests/test_video_projects_audit_261202.py -q` | **16 passed** |

### 10.7 提交前的改动面

`git status` 里属于本轮的改动 = **24 个代码文件 + 2 个文档**（`spec.md` 与本目录 `scripts/`）。
另有 5 项与本轮无关的既有改动（`.claude-index/config.md`、`.claude-index/index.md`、`CLAUDE.md`、
`backend-services/basic-service/static/youtube-runtime/`、`docs/reqs/261202/.work/`），
实施前就已在工作树上，**未被本轮触碰**。

### 10.8 最终评审（提交轮补充）

评审逐条对照 §3 的 26 行与 §6 的验收面，**发现并直接修好 2 处覆盖缺口**：

| ID | 缺口 | 处置 |
|---|---|---|
| **V-1** | §6.2 的 `T-FE-20`（`segmentLinks`：无偏移 `appliedVoiceAt` 与 `...Z` 必须解析为同一 epoch）**根本没有实现**。D-7 改了 `readIsoTime`，却没有任何用例钉住它——正是上一轮 `P1-4`「守卫恒绿等于没有守卫」的同型问题 | 新建 `src/components/video/lib/segments/__tests__/segmentLinks.time.test.ts`（4 例）。`readIsoTime` 是模块私有函数，故经由唯一消费它的 `deriveSegmentStatus().candidate` 反向钉住；夹在两个时区读数之间的样本（`…T02:16:54+08:00 + 1h`）使「按本地读」与「按 UTC 读」给出**相反**结论，判据不是恒真 |
| **V-2** | §6.2 的 `T-FE-21`（`messageConverter`：7 处调用全部指向 `toEpochMs`、无裸 `new Date(msg.timestamp)`）同样**没有实现**。D-8 改了 7 个调用点，零守卫 | 新建 `src/lib/video-editing-agent/__tests__/messageConverter.time.test.ts`（4 例）：字符串/`Date`/epoch 三种入参落在同一 epoch、不可解析仍回退 `0`、7 处调用点与「无裸 `new Date(msg.timestamp)`」的源码级断言 |

其余核对项全部通过，无需改动：

- **覆盖度**：§3 表 1–26 逐行落地（后端 6 行含 4 处 `import`、前端 18 行、文档 2 行）。
- **数字可复跑**：`.isoformat()` 实测 **51**（ceiling 51，未抬高）；禁用形式 **0**；三棘轮 30 passed。
- **回归门**（本轮复跑）：`workbench+projects+auth+settings` **377 passed**（236+141）、
  `cover+effects+lib+browser` **653 passed**（569+84）、`video/components` **828 passed**、
  `pytest` 三文件 **36 passed**、`type-check` **27 条**（基线同数，新增 0）。
- **既有失败**：`src/lib/video-editing-agent` 仍是 `19–20 failed / 46–48 files`，
  根因同为 `No such built-in module: node:` 与 `tools/index.ts:144` 的 `__vite_ssr_import_59__`，
  与 §10.4 I-9 记录的基线**同数同因**；`git stash` 回退源码后原样复现，判定与本轮无关。
- **D-14 的格式保留**：`AgentActivityRail.formatPublished` 只修解析、不换成
  `formatAbsoluteDateTime`，`T-FE-19`（`^2026-11-2\d \d{2}:\d{2}$` + 不可解析原样返回）仍绿，
  与 §2.3 D-14「文章发布日要确定日期，不要相对措辞」一致。
- **D-11 的 `dateTime` 属性**：按 §2.3 明确保留 `new Date(timestamp).toISOString()`
  （机器可读时刻，`timestamp` 已是 epoch number，不构成解析缺陷），显示侧才走 `apiTime`。
- **手写 `Z` 补全**：仍只有 `apiTime.ts` 与 `coverResourceUtils.ts` 两处，`T-FE-22` 绿。

提交面（本轮只 `git add` 下列具体路径，**未用** `git add -A` / `.`）：
24 个代码文件 + `spec.md` + 本目录 `scripts/`（评审侧探针 `_rev_probe_*.py` 属证据，
随方案一同入库；`_measure_after.py` 与 `verify_spec.py` 同）。`docs/reqs/261202/.work/`、
`.claude-index/*`、`CLAUDE.md`、`static/youtube-runtime/` 一律**留在未暂存**。

---

## 评审要点（供节点 #1 使用）

> **本节为 v1 遗留内容的存档**。评审已完成，结论见下节；以下 5 点已逐条处理：
> 1. §1 四个数字 —— 已复跑，**全部一致**（§1.5）；并额外发现判据本身的假阴性（P0-1/P0-2）。
> 2. §2.2 R-2 白名单逐条带理由 —— 已保留并补齐 3 条新块（`CoverCandidates:8`、
>    `MyMaterialsModal:16`、`CoverRevisionHistory:14`），键值改为修正切块器后的真实起始行。
> 3. D-6 依赖 §4.1 —— 确认成立；并追加 `relativeSortValue` 的契约一致性（P1-8）。
> 4. §6.2 先红后绿可执行性 —— **v1 不可执行**（P0-3），§7 已重排为测试先行，
>    `T-FE-11` / `T-FE-20` 的两次观测要求保留，并新增 `T-FE-23/24` 作为 P0-1 的守卫。
> 5. §6.4 既有失败边界 —— 保留"失败数从 5 变多即视为本轮回归"的判据。

---

## 评审结论

**结论：有条件通过（approved with conditions）。**

### 判定依据

| 维度 | 判定 | 说明 |
|---|---|---|
| **可行性** | 通过 | `iso_utc(naive_is_utc=False)` 契约经源码核对正确；`apiTime` 扩 `number` 是纯增量；全部 12 个 ALLOW 文件与全部计划修改点**实际存在且行号可核对**。无一项依赖不存在的 API 或未安装的依赖 |
| **完整性** | 通过（v2 补齐后） | v1 缺三类：判据假阴性（P0-1/P0-2）、先红后绿不可能（P0-3）、3 处真缺陷不在基线（`CoverCandidates` / `AgentActivityRail` / `segmentMenuExtras`）。v2 已全部补入，并补了 D-13…D-16 的实施细则与 `T-FE-23…26` |
| **一致性** | 通过 | 与 `CLAUDE.md` 无冲突：本轮不新增破坏性 DDL、不改 credential 读取路径、不触碰 L0 预算与浏览器工作台不变量。**但**仓库主线文档对"时间唯一口径"零记载（P2-4），已登记为后续独立条目 |
| **右置规模** | 通过 | 范围收敛在同一族（时间语义 + 格式化方言），不新增依赖、不改 schema、不动 WebSocket 时间字段。v2 把文件数从"22"更正到 26（源文件），工期仍为 2.5 人日——增量集中在同一批文件的相邻行，不构成规模失控 |

### 必须满足的条件（C1–C5，全部已写入正文）

- **C1** §7 的实施顺序**必须**按 v2 的测试先行版本执行：步 1 / 5 / 6 都要在未修改的源码上
  先观测到红，并把红的输出摘要写入 §10。先改源码再写守卫，本轮"守卫能红"的证明作废。
- **C2** 主棘轮**必须**采用两级判据（RULE A 行级 + RULE B 块级），且 RULE B 的切块器**必须**
  按 §2.2 的 `splitBlocks` 实现（`depth === 0` 才开新块、`ARROW_HEAD` 必须证明是函数）。
  只做块级共现 = P0-1 的假阴性未修。
- **C3** 实施 D-2 / D-9 / D-10 前**必须**先把对应组件的 `useLocale()` 补成
  `const { t, locale } = useLocale();`，否则 `ReferenceError`。
- **C4** `ISOFORMAT_CEILING = 51` 与实际复跑不符时，**先查自己是否改漏**；确需调整 ceiling
  必须在 §10 登记理由，不得为了让测试变绿而改大。
- **C5** §6.4 回归门**必须**包含 v2 新增的 `src/components/settings` 与
  `src/components/video/components` 两条（v1 的回归门漏了 D-2 / D-9 / D-10 的宿主测试）。

### 遗留的 P2（不阻塞实施，已在评审记录登记）

`P2-1` `T-FE-19` 的时区脆性；`P2-2` D-7 引入的开发期 `console.warn` 噪声；
`P2-3` locale 白名单大于命中集的说明；`P2-4` `CLAUDE.md` 缺少时间口径不变量记载
（建议下一轮以独立条目补一行，与 credential / L0 预算同等待遇）。

### 已撤回的评审意见（自查记录）

`P1-6`（`read_text` 缺 encoding）—— **v1 原文已带 `encoding='utf-8'`**，评审首轮误读，已撤回。
保留在表中是为了防止后续轮次重复提出同一条。

### 一句话结论

方案方向正确、取证扎实、数字可复跑；**但 v1 的守卫本身漏掉了它承诺要抓的三处缺陷，
且实施顺序使"先红后绿"无法发生**。这两点已全部修正，v2 可以进入实施。
