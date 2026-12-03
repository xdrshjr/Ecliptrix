# 审计 261202 整改的残留加固（audit-261202-residual-hardening）· v2

> 上游：`docs/reqs/261202/ecliptrix-audit-20261202-212630.md`（22 条结论）
> 前序：`docs/plans/audit-261202-remediation/spec.md`（v2，已实施并提交 `ffa9f09f`，49 文件 / +4093 −293）
> 本轮定位：**不是重做，而是把上一轮留下的三类"同类缺陷复发"堵死**
> 版本：**v2**（v1 经评审，见 `## 评审记录`；P0 3 条、P1 4 条已在本版正文内修正）

---

## 评审记录

评审基准：当前工作树（`git ls-files` 实测），不是上一轮的描述。所有"实测"数字均以
`python` 脚本对磁盘源码扫描得出，可复现。

### P0（阻断——不修则本轮无法实施或直接引入线上缺陷）

| ID | 维度 | 位置 | 问题 | v2 处置 |
|---|---|---|---|---|
| **P0-1** | 可行性 / 完整性 | §2.1 T-3 棘轮正则 | 正则按 v1 写法（`git ls-files src` 且**不排除测试文件**）实测命中 **17 行 / 16 行生产代码 / 11 个文件**，而 v1 的 R-1 只列了 4 个"待评估"文件、§3 文件清单只承诺改 2 个文件。更关键：v1 声称"改前应红，因 `coverTimeline:49`、`AccountCentreDialog:36`"——**后者根本不会被命中**（`const at = Date.parse(iso);` 这行不含任何 API 时间戳字段名，两个子句都不匹配）。因此 v1 的"核心交付物"既无法转绿，也测不到它声称的目标。 | 见 §2.1 T-3：正则排除测试文件、给出**16 个命中项的逐行处置表**（修 / 白名单+理由），并把 `AccountCentreDialog` 拆到独立棘轮。§3 文件清单据实扩充为 9 个修复文件。§8 R-1 重写为实测数字。工期由 2 人日修正为 3.5 人日。 |
| **P0-2** | 可行性（引入新缺陷） | §2.1 T-4 `AccountCentreDialog` | v1 让 `formatRelativeTime(item.lastSeenAt, locale, t)` 复用组件内已有的 `t`。但该组件的 `t` 是 **`translations[locale].auth`**（`:84`），不是全量 `Translations`；而 `formatRelativeTime` 内部读 `t.common.relativeTime.justNow`（`apiTime.ts:64`）与 `t.common.relativeTime.today`（`:109`）。`auth` 子树下没有 `common`，**任何 <60 s 或未来时间的时间戳都会抛 `TypeError`**——即"修 #2"反而在账号中心制造一个必崩路径。 | 见 §2.1 T-4：明确把**全量 `translations[locale]`** 传进去（组件已有 `locale`，只需 `const full = translations[locale]`），并新增 `T-FE-8` 断言其不读 `auth` 子树的 `t`。 |
| **P0-3** | 完整性 / 一致性 | §0.1 22 条复核结论 | 文档前提是"22 条逐一取证"，但实测账目对不上：FIXED 列表实际写了 **17** 个编号（`#1 #3 #5 #7 #8 #19 #20 #9 #10 #11 #12 #13 #15 #16 #17 #18 #22`）却标注"16 条"；PARTIAL 写成"6 条"并把 RH-1~RH-6 这 6 个**发现**当成 6 个**审计条目**（真实 PARTIAL 只有 `#2 #6 #14` 三条）；且 **`#4`、`#21` 全文 0 次提及**（上一轮 spec 中分别出现 9 次 / 7 次）。17 + 3 + 2 = 22，恰好缺的就是这两条。一份以"覆盖度"为卖点的评审文档，不能靠错账自证完整。 | 见 §0.1：重算为 **17 FIXED + 3 PARTIAL + 2 补登记**，并把 `#4` / `#21` 显式登记为"第 1 轮已实施、本文档未复核"，不再静默吞掉。 |

### P1（必修）

| ID | 维度 | 位置 | 问题 | v2 处置 |
|---|---|---|---|---|
| **P1-1** | 可行性 | §2.1 T-4 `formatLastUpdated` | v1 要求"保留 `export` 但改成一行转发并标 `@deprecated`"。该函数签名是 `(iso: string \| null) => string \| null`，**没有 `locale` 与 `t` 参数**，而 `formatAbsoluteDateTime` 四参强制——无法"一行转发"。且 v1 给出的理由是"若被测试直接引用"，实测 `git grep formatLastUpdated -- src` **只有定义处与 `:158` 调用处两处**，无任何测试引用。为一个不存在的约束保留一个坏函数，会让 RH-4"删掉方言"的目标名存实亡。 | 见 §2.1 T-4：**直接删除** `formatLastUpdated` 及其调用点，不留转发壳；并在 §6.2 `T-FE-2` 用"源码不含 `formatLastUpdated`"兜住。 |
| **P1-2** | 可行性 | §6.2 `T-FE-5` | `T-FE-5` 要求"加载失败后切 `locale`，**屏上文案**变为新语言"，即必须 `render()` 该容器。但仓库既有的 `VideoEditorContainer.localeSwitch.test.ts` 文件头已明确写着：*"tsconfig keeps JSX as `preserve`, so the container cannot be rendered under Vitest"*——v1 让一个已被仓库证明不可渲染的组件去做渲染断言。 | 见 §6.2：`T-FE-5` 改为**源码级断言**（与仓库既有先例一致），另立 `T-FE-10` 用小抽件覆盖真实重渲染。 |
| **P1-3** | 一致性（打自己的门） | §2.2 / §3 / §6.4 | RH-3 要把 `setError(string)` 换成 `setLoadFailure({i18nKey})`，但既有测试 `VideoEditorContainer.localeSwitch.test.ts` 里有 `expect(src).toMatch(/translationsRef\.current\.videoProjects\.loadError/)`。该文件正落在 v1 自己的 §6.4 回归门 `npx vitest run src/components/video/projects` 之内——**按 v1 实施，v1 的验收门必红**。而 §3 文件清单没有它。 | 见 §2.2 + §3：把该测试列入改动清单，并把断言改为"渲染处读 `t`、不读快照"的新判据。 |
| **P1-4** | 完整性（守卫失效） | §6.1 `T-BE-3` | `T-BE-3` 用"与本机 `utcnow` 相差 < 2 s"来锁 `naive_is_utc=False`。该失败模式**只在非 UTC 机器上成立**：UTC 机器上 `datetime.now() == utcnow()`，未修版本也会通过，于是"先红后绿"在 CI 上变成"恒绿"，守卫对最该防的场景失效。 | 见 §6.1：`T-BE-3` 增加 `skipif(本机为 UTC)` 并补一条与环境时区无关的往返断言，明确"UTC 机器上本条不构成证据"。 |

### P2（记录，不阻断）

| ID | 位置 | 问题 | 处置 |
|---|---|---|---|
| P2-1 | §2.1 T-1 | v1 的 `iso_utc` 代码含 `pass  # already stamped above` 死分支，且 `value.replace(tzinfo=None)` 是恒等操作 | 已在 §2.1 T-1 给出无死码的等价实现 |
| P2-2 | §2.1 T-1 | `storage_service.py:14` 只 `from datetime import datetime`，补 `tz=timezone.utc` 需同时改 import，v1 未提 | 已在 §2.1 T-1 注明 |
| P2-3 | §2.1 T-1 / §9 | `iso_utc` 的朴素本地分支依赖"进程所在时区"，而 `fromisoformat` 对 `Z` 后缀在 **Python 3.10 及以下不支持**；本轮新增 `Z` 出口若被 `fromisoformat` 回读会抛 `ValueError`。实测 `youtube_runtime.py:276`、`effects/draft_service.py:201` 都有 `fromisoformat` 回读点（当前回的字段不受本轮影响） | 见 §8 新增 **R-8**：以"不新增 `Z` 回读点 + 优先 3.11 运行时"缓解 |
| P2-4 | §6.2 `T-FE-3` | "编辑器与列表指向同一时刻"若断言渲染字符串相等则不可达（一边绝对、一边相对） | 已在 §6.2 改为断言 **parse 结果 epoch 相等** |
| P2-5 | §6.2 表 | v1 把 `#6` 的验收同时挂给 `T-FE-4`（账号中心语言切换），而 `#6` 讲的是编辑器提示文案 | 已在 §6.3 改为仅 `T-FE-5`/`T-FE-10` |
| P2-6 | §9 | "让 #14 真正达成"的标语下，仍留着 `YouTubeSettingsPanel.tsx:131-135`、`MyMaterialsModal.tsx:181-193`（硬编码 `'zh-CN'`）等前端时间方言，未进入白名单也未说明 | 已在 §9 显式列为"已知剩余"，并给出后续条目 |

**评审维度小结**：可行性（P0-1/P0-2/P1-1/P1-2）——v1 的三处关键改法在真实代码上跑不通；完整性（P0-3/P1-4/P2-3）——22 条账目缺项、守卫在 UTC 环境失效、Python 版本边界未提；一致性（P1-3/P2-5）——v1 与 `CLAUDE.md` 的"回归门必须全绿"及仓库既有测试直接冲突；规模（right-sizing）——v1 把"改 2 个文件"误估为一轮，实测需 9 个文件，工期低估 75%。

---

## 0. 本轮的取证前提（先给结论，再给设计）

第 1 轮已经把 22 条结论的主体全部落地并通过回归。本轮**不重复**任何已完成项。
本文只处理在上一轮提交之后、仍然能在当前工作树上**复现**的残留问题，共 **6 条**，全部属于
上一轮"修了一个点、没有建立口径"的同一族缺陷：**时间** 与 **已渲染字符串**。

| 编号 | 严重度 | 上游条目 | 一句话 |
|---|---|---|---|
| RH-1 | P1 | `#2` `#14` | 编辑器顶栏的 `formatLastUpdated` 绕过 `apiTime`，用 `new Date()` 解析无偏移串，并把 `#14` 要求的"带日期的绝对时间"退化成 `3m` / `2h` / `5d` |
| RH-2 | P1 | `#2` | `apiTime` 建立的"无偏移即 UTC"前提，对**另一类**后端产出（`datetime.fromtimestamp` / `datetime.now()`，本地朴素时间）不成立，仍会渲染出未来时间 |
| RH-3 | P1 | `#6` | 编辑器加载失败仍以**字符串快照**存进 state，切语言不重渲染（上一轮只修了 toast 分支） |
| RH-4 | P2 | `#14` | 相对时间存在**四套方言**（`apiTime`、`formatLastUpdated`、`AccountCentreDialog.relative`、`SaveStatusIndicator` 裸 `toLocaleTimeString`） |
| RH-5 | P2 | `#14` | `apiTime.formatAbsoluteDateTime` 在**生产代码里零调用**（只有自身与被测文件引用），因此 `#14`"编辑器显示带日期绝对时间"这条验收**实际未达成** |
| RH-6 | P2 | `#2` | `coverTimeline.ts` 用 `new Date(revision.createdAt)` 直解朴素 UTC 串，同文件已有正确的 `parseCoverCreatedAt` 却被跳过 |

### 0.1 上一轮 22 条的复核结论（只列判定，不重复设计）

已在当前工作树逐一取证，判定为 **FIXED** 的 17 条：
`#1`（404 自愈 + 列表三态带重试）、`#3`（`last_opened_at` 独立，`updated_at` 钉回）、
`#5`（样板改为主动选用 + `origin==='sample'` 徽标）、`#7`/`#8`/`#19`/`#20`（`ProjectEmptyState.tsx` 单一主操作 + 清除筛选 + 示例次要入口 + 分类折叠）、
`#9`（排序 `aria-label` 去重名）、`#10`（工具栏 `flex-wrap`）、`#11`（设置侧栏检索 + `Ctrl/Cmd+K`）、
`#12`（`comingSoon` + `badge:'soon'` + `shortcut: undefined`）、`#13`（软删除 + `restore` + 回收站）、
`#15`（搜索框 `aria-label`）、`#16`（`gateDisabled.title` + `DEV` 角标）、`#17`（`p-[5px] -m-[5px]` 热区）、
`#18`（`idle` 与 `saved` 同文案）、`#22`（AI 空态单一主操作）。

判定为 **PARTIAL** 的 3 条：`#2`、`#6`、`#14`。这三条各自暴露的残留被拆成上表的 RH-1~RH-6
（6 个**发现**，不是 6 个审计条目——v1 在此处记账口径有误，本版更正）。

**补登记（v1 漏列）**：`#4`（开发横幅遮挡任务栏标签）与 `#21`（片段时长与时间轴时长同名）在第 1 轮
spec 中分别出现 9 次 / 7 次，属第 1 轮实施范围；本文档的复核表原先把它们整条丢掉，导致
`17 + 3 = 20 ≠ 22`。本版将其登记为「第 1 轮已实施、本文档未复核」，本轮不重新实施。
若验收要求对 22 条逐条留痕，请在验收阶段单列约 0.5 小时做这两条的现场复核（`#4`：检查任务栏
标签上沿的 `pointer-events` 与横幅层级；`#21`：检查 `workbench/InspectorPanel.tsx` 的
`copy.totalDuration` 与片段卡片的时长文案是否仍同名）。

> 结论：**22 = 17 FIXED + 3 PARTIAL（本轮 RH-1~RH-6）+ 2 补登记**。这是本文档唯一认可的账目。

---

## 1. 概述

第 1 轮的整改做对了一件关键的事：它找到了这批缺陷的共同成因是**"同一个事实没有单一口径"**，
于是新建了 `src/lib/apiTime.ts` 作为前端 API 时间戳的唯一解析/格式化入口，并在后端
`video_project_service._iso()` 里把出口统一成 UTC + `Z`。这个方向是对的，22 条的主体也由此闭合。

但这一轮的收口**只到"入口可用"，没到"出口唯一"**。当前工作树上仍有三个活着的旁路：
`EditorTopBar` 自己算了一套相对时间、`AccountCentreDialog` 又算了一套、
`coverTimeline` 直接 `new Date()`；而 `apiTime` 里专门为 `#14` 写的
`formatAbsoluteDateTime`（`src/lib/apiTime.ts:90`）**没有任何生产调用者**——全仓库搜索只命中它自身的
`formatRelativeTime` 兜底（`:80`）、定义（`:90`）和测试文件。换句话说，审计 `#14` 那条
"编辑器应显示含日期的绝对时间"的验收标准，至今没有被满足，只是多了一个没人用的函数。

更隐蔽的是 `#2` 的复发机制。`apiTime.parseApiTimestamp` 的策略是"没有偏移就当 UTC"，
这对 SQLite 经 `DateTime(timezone=True)` 回读的朴素 UTC 是正确的；但后端并非只有这一类产出。
`storage_service.py:360-361` 用的是 `datetime.fromtimestamp(stat.st_ctime)`——**本地墙钟、无时区**，
前端一按"无偏移即 UTC"解析，就会整体偏移一个本地时区，在东八区表现为"未来 8 小时"，
与审计原文 `#2` 的症状逐字相同。也就是说：读侧的统一口径本身没错，错在**产侧仍然混着两种语义**，
而读侧无法区分。

本轮因此把范围收敛成三件事：**(A) 把时间契约在产侧与读侧同时钉死，并加一条可执行的守卫；
(B) 让 `#14` 真正达成——删掉三套自制方言，编辑器改显示带日期的绝对时间；
(C) 把 `#6` 剩余的字符串快照清零。** 不新增功能、不改数据模型、不动 22 条已闭合的行为。

工期修正：**3.5 人日**（v1 估 2 人日）。低估来自 P0-1——棘轮的转绿需要改 9 个文件，不是 2 个。

---

## 2. 技术设计

### 2.1 WP-T：时间契约归一（RH-1、RH-2、RH-5、RH-6）

#### T-1 产侧：区分"UTC 朴素"与"本地朴素"

当前后端有两种朴素时间，前端无法区分，这是 RH-2 的根因。修法是**在产侧就不产出本地朴素串**，
而不是在读侧猜。

`backend-services/basic-service/app/services/storage_service.py:360-361`：

```python
# 现状（本地墙钟、无偏移 —— 前端按 UTC 解会整体偏移一个时区）
"created_at": datetime.fromtimestamp(stat.st_ctime).isoformat(),
"updated_at": datetime.fromtimestamp(stat.st_mtime).isoformat(),
```
改为：
```python
# 文件系统时间戳是"某一瞬间"，必须先落到 UTC 再序列化
"created_at": iso_utc(datetime.fromtimestamp(stat.st_ctime, tz=timezone.utc)),
"updated_at": iso_utc(datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc)),
```
并把该文件第 14 行的 `from datetime import datetime` 改为
`from datetime import datetime, timezone`（**v1 遗漏，缺这行会 `NameError`**）。

同一处理适用于本轮纳入的文件（均为"瞬间"语义，改后字节等价于带 `Z`）：
`storage_service.py:360-361`、`timeline_export_service.py:187`、`timeline_import_service.py:36,54,168,634`、
`tts_service.py:459`、`video_understanding_script_service.py:1245`、`youtube_service.py:805`。
这 5 个服务里的 `datetime.now()` 一律按 `naive_is_utc=False` 处理（它们是本地墙钟）。

**抽一个共享函数，禁止各服务再手写。** 新增
`backend-services/basic-service/app/utils/iso_time.py`（该目录已存在，含 `__init__.py`）：

```python
"""Single serialisation point for datetimes leaving the backend (audit #2 / RH-2).

Two naive datetimes exist in this codebase: DB round-trips (naive **UTC**) and
``datetime.now()`` / ``datetime.fromtimestamp()`` (naive **local**). The frontend
cannot tell them apart, so nothing naive may leave the process: every exit is
normalised to UTC with an explicit ``Z``.
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional


def iso_utc(value: Optional[datetime], *, naive_is_utc: bool = True) -> str:
    """Serialise as ISO-8601 UTC ending in ``Z``; ``""`` when value is None.

    ``naive_is_utc=False`` must be passed for values produced by
    ``datetime.now()`` / ``datetime.fromtimestamp()`` — those are local wall
    clock, and guessing wrong is exactly the audit #2 defect (a future time).
    """
    if value is None:
        return ""
    if value.tzinfo is None:
        # ``astimezone()`` on a NAIVE datetime assumes LOCAL wall clock — that is
        # precisely right for now()/fromtimestamp(). DB round-trips are naive UTC,
        # so those are stamped instead of converted.
        value = value.replace(tzinfo=timezone.utc) if naive_is_utc else value.astimezone()
    return value.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
```

> v1 在此处的实现含 `pass  # already stamped above` 死分支，且把 `replace(tzinfo=None)`
> 当作有效操作（恒等）。本版改为上面的单表达式写法，语义相同但无死码。

**`video_project_service._iso()` 保持原样不动**——它已正确（实测 `:123-135` 已做 UTC+`Z` 归一），
且已被 `B-BE-*` 断言覆盖。

#### T-2 读侧：`apiTime` 只做"契约断言"，不再做"猜测兜底"

`src/lib/apiTime.ts:28-35` 的策略（无偏移补 `Z`）**保留**——它对历史数据仍有价值，
且 `#2` 的回归测试就建立在它上面。本轮只加一层**开发期告警**，让"产侧又漏了"当场暴露：

```ts
export function parseApiTimestamp(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const trimmed = iso.trim();
  if (!trimmed) return null;
  const hasOffset = HAS_OFFSET.test(trimmed);
  if (!hasOffset && process.env.NODE_ENV !== 'production') {
    // RH-2: an offset-less value is ASSUMED UTC. That is right for SQLite
    // round-trips and wrong for datetime.now()/fromtimestamp(). Warn so the
    // producer gets fixed instead of the symptom being absorbed here.
    console.warn('[apiTime] offset-less timestamp assumed UTC:', trimmed);
  }
  const normalised = hasOffset ? trimmed : `${trimmed}Z`;
  const ms = Date.parse(normalised);
  return Number.isNaN(ms) ? null : ms;
}
```

#### T-3 守卫：`src/lib/apiTime.ts` 成为唯一出口（RH-1、RH-4、RH-6）

新增源码级棘轮测试（仓库已有同类先例：`ProjectCard.test.tsx:58` 用 `readFileSync` + `toMatch`
做源码串断言），`src/lib/__tests__/noDirectApiTimestampParse.test.ts`：

```ts
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

/**
 * Files allowed to parse a timestamp field directly, each with a REASON.
 * Adding a row is a code review decision: the reason must say why apiTime
 * cannot be used, never "it was inconvenient".
 */
const ALLOW: Record<string, string> = {
  'src/lib/apiTime.ts': 'the single parser itself',
  'src/components/video/cover/coverResourceUtils.ts': 'parseCoverCreatedAt, same UTC rule',
  'src/hooks/useTasks.ts':
    'reads localStorage it wrote itself via toISOString(), so values always carry Z',
  'src/components/video/ScriptPanel.tsx':
    'sorts an in-memory MaterialItem.createdAt that is already a Date; wrapping is idempotent',
};

const DIRECT_PARSE =
  /new Date\(\s*[A-Za-z_$][\w$.]*\.(created_at|updated_at|deleted_at|last_opened_at|createdAt|updatedAt)\b/;
const DATE_PARSE = /Date\.parse\(/;
const API_NAME = /\b(created_at|updated_at|deleted_at|last_opened_at|createdAt|updatedAt)\b/;

const isTest = (p: string) => p.includes('__tests__') || /\.test\.tsx?$/.test(p);

describe('API timestamps go through apiTime', () => {
  it('no production file parses an API timestamp with a bare new Date() / Date.parse()', () => {
    const files = execFileSync('git', ['ls-files', 'src'], { encoding: 'utf8' })
      .split('\n')
      .filter((f) => (f.endsWith('.ts') || f.endsWith('.tsx')) && !isTest(f));
    const offenders: string[] = [];
    for (const file of files) {
      if (file in ALLOW) continue;
      readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
        if (DIRECT_PARSE.test(line) || (DATE_PARSE.test(line) && API_NAME.test(line))) {
          offenders.push(`${file}:${i + 1}: ${line.trim()}`);
        }
      });
    }
    expect(offenders).toEqual([]);
  });
});
```

**这条测试是整篇文档的核心交付物**：它把"再犯一次 #2"从"靠人记得"变成"CI 报红"。

**必须建立处置表，否则它转不了绿。** 以 v2 的正则（排除测试文件）实测，当前工作树的命中为
**16 行 / 11 个文件**，逐行处置如下——这张表就是 §3 文件清单的来源，也是 §7 的工时依据：

| # | 位置 | 命中代码 | 判定 | 处置 |
|---|---|---|---|---|
| 1 | `video/ScriptPanel.tsx:281` | `new Date(b.createdAt)`（排序） | 非缺陷（内存里已是 `Date`） | 白名单 + 理由 |
| 2 | `video/components/MaterialsPanel/GridPackCard.tsx:120` | `new Date(pack.created_at)` | **真缺陷** | 改 `formatAbsoluteDateTime` |
| 3 | `video/components/MaterialsPanel/StoryboardPackCard.tsx:112` | `new Date(pack.createdAt)` | **真缺陷** | 同上 |
| 4 | `video/components/MaterialsPanel/StoryboardPackModal.tsx:118` | `new Date(pack.createdAt)` | **真缺陷** | 同上 |
| 5 | `video/cover/coverTimeline.ts:49` | `new Date(revision.createdAt)` | **真缺陷（RH-6）** | 改 `parseCoverCreatedAt` |
| 6 | `video/effects/effectsTimeline.ts:32` | `new Date(asset.createdAt)` | **真缺陷** | 改 `parseApiTimestamp` |
| 7 | `video/lib/derivedMaterial.ts:186` | `new Date(material.createdAt)` | **真缺陷**（代码注释自认 ISO 串） | 改 `parseApiTimestamp` |
| 8 | `video/projects/VideoEditorContainer.tsx:190` | `new Date(record.updated_at)` | **真缺陷**（喂给 `content.lastModified`） | 改 `parseApiTimestamp` |
| 9-14 | `hooks/useTasks.ts:28,29,46,47,57,58` | `new Date(c.createdAt)` 等 | 非缺陷（自写 `toISOString()`） | 白名单 + 理由 |
| 15 | `lib/video-editing-agent/tools/webToolAdapter.ts:169` | `new Date(input.created_at)` | **真缺陷**（egress 产出） | 改 `parseApiTimestamp` |
| 16 | `lib/video-editing-agent/tools/workspaceTools.ts:89` | `new Date(input.created_at)` | **真缺陷** | 改 `parseApiTimestamp` |

即：**9 行需要修（8 个文件）+ 7 行白名单（2 个文件）**。v1 只承诺改 `coverTimeline` 与
`AccountCentreDialog` 两处，低估了 7 个文件。

**`AccountCentreDialog` 需要独立棘轮，因为主正则测不到它。** 其 `relative()` 里的
`Date.parse(iso)`（`:36`）所在行不含任何 API 字段名，主正则的两个子句都不匹配——v1 声称
"改前应红，因 `AccountCentreDialog:36`"是不成立的。另立
`src/components/auth/__tests__/accountCentreTime.test.ts`：

```ts
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = readFileSync(resolve(__dirname, '..', 'AccountCentreDialog.tsx'), 'utf-8');

it('does not hand-roll relative time', () => {
  expect(src).not.toMatch(/\bDate\.parse\(/);            // the local `relative()` is gone
  expect(src).toMatch(/formatRelativeTime\(/);           // the shared helper is used
});
```

§8 R-1 记录了主正则误报时的处置方式（加白名单 + 写理由），**禁止为过测而放宽正则**。

#### T-4 删掉三套方言（RH-1、RH-4）

- **删除** `src/components/video/workbench/EditorTopBar.tsx:57-68` 的 `formatLastUpdated`
  **及其 `:158` 处的调用**，改为从 `@/lib/apiTime` 取 `formatAbsoluteDateTime`：

```ts
// EditorTopBar.tsx 顶部
import { formatAbsoluteDateTime } from '@/lib/apiTime';
import { useLocale } from '@/contexts/LocaleContext';

// 组件内（把 :156 的 `const { t } = useLocale();` 改为取 locale）
const { t, locale } = useLocale();
const modified = project.updatedAt
  ? formatAbsoluteDateTime(project.updatedAt, locale, t, '') || null
  : null;
```

  `useLocale()` 的上下文值同时提供 `locale` 与 `t: Translations`（`LocaleContext.tsx:7-9`），
  而 `formatAbsoluteDateTime` 需要的正是 `(iso, locale, t: Translations, fallback)`——签名匹配。
  这同时满足 `#14` 的两条验收：「显示包含日期的绝对时间」与「列表与编辑器指向同一时刻」。

  **不留转发壳（v1 的 P1-1）**：`formatLastUpdated` 签名没有 `locale` / `t`，无法"一行转发"到
  四参函数；且实测 `git grep formatLastUpdated -- src` 只有定义处与 `:158` 调用处，
  无任何测试引用。直接删除，`T-FE-2` 用"源码不含 `formatLastUpdated`"守住。

- **删除** `src/components/auth/AccountCentreDialog.tsx:34-45` 的 `relative()`，改用
  `formatRelativeTime`。**关键修正（P0-2）**：该组件的 `t` 是 `translations[locale].auth`
  （`:84`），不是全量 `Translations`；`formatRelativeTime` 内部读 `t.common.relativeTime.justNow`
  / `today`，`auth` 子树下没有 `common`，直接传会抛 `TypeError`。改为传全量：

```ts
const { locale } = useLocale();
const full = translations[locale];        // ← 给 formatRelativeTime 用，全量 Translations
const t = full.auth;                      // ← 原有子树用法保持不变
// …
{formatRelativeTime(item.lastSeenAt, locale, full)}
{formatRelativeTime(item.createdAt, locale, full)}
```

- `SaveStatusIndicator.tsx:48` 的 `new Date(lastSavedAt).toLocaleTimeString()`：
  `lastSavedAt` 是**本地 `number`（epoch ms）**，不是 API 串，因此不走 `apiTime`；
  但应按当前 locale 格式化，改为 `new Date(lastSavedAt).toLocaleTimeString(locale)`，
  `locale` 取自 `useLocale()`（该组件当前只解构了 `t`，需补 `locale`）。

### 2.2 WP-S：消除字符串快照（RH-3）

`#6` 的验收是「切语言后屏幕上仍可见的提示立刻按新语言重渲染」。上一轮把 toast 改成
`{ i18nKey }`（`VideoEditorContainer.tsx:213`，`Toast.tsx:11` `message: LocalizedText`），
但**同一个 catch 里的内联分支仍是字符串**（`VideoEditorContainer.tsx:211` → 渲染于 `:330`），
代码注释自己写着 "setError keeps a string for the inline branch"。

改法（与 toast 完全一致的形状）：

```ts
// VideoEditorContainer.tsx
type LoadFailure = { i18nKey: 'loadError' } | null;
const [loadFailure, setLoadFailure] = useState<LoadFailure>(null);
...
setLoadFailure({ i18nKey: 'loadError' });          // 替换 :211 的 setError(字符串)
showError({ i18nKey: 'videoProjects.loadError' }); // 保持
...
if (loadFailure || !content) {
  return ( /* 用 t.videoProjects[loadFailure.i18nKey] 渲染 */ );
}
```
`autosave` 的守卫条件同步从 `loading || error` 改为 `loading || loadFailure`（`:232`）。
`:162` 的 `setError(null)` 改为 `setLoadFailure(null)`。
**注意 `:330` 处必须走 `t.videoProjects[...]`，不能再用 state 里的字符串**——这才是 `#6` 的判据。

**连带改动（v1 的 P1-3）**：`translationsRef`（`:134-135`）在 `:211` 被删后只剩 `:149`
（`messages`）一处用法，保留无妨；但既有测试
`src/components/video/projects/__tests__/VideoEditorContainer.localeSwitch.test.ts`
断言的是 `expect(src).toMatch(/translationsRef\.current\.videoProjects\.loadError/)`——
按本节改完这条必然失败，而该文件就在 §6.4 的回归门内。必须同步把该断言改为新判据：

```ts
// 旧：expect(src).toMatch(/translationsRef\.current\.videoProjects\.loadError/);
// 新：渲染处读字典，而不是读快照
expect(src).not.toMatch(/setError\(translationsRef/);
expect(src).toMatch(/t\.videoProjects\[/);
```

### 2.3 WP-C：封面时间（RH-6）

`src/components/video/cover/coverTimeline.ts:49`：

```ts
// 现状：朴素串被当成本地时间解析（#2 同族）
createdAt: new Date(revision.createdAt),
```
改为：
```ts
import { parseCoverCreatedAt } from './coverResourceUtils';
// …
createdAt: new Date(parseCoverCreatedAt(revision.createdAt) ?? 0),
```
同文件已存在正确实现 `parseCoverCreatedAt`（`coverResourceUtils.ts:5-11`，会补 `Z`），
属于"有对的却用了错的"。`MaterialItem.createdAt` 参与素材排序，时区错会让排序整体偏移。

---

## 3. 文件 / 模块变更计划

| 文件 | 动作 | 意图 |
|---|---|---|
| `backend-services/basic-service/app/utils/iso_time.py` | 新增 | `iso_utc()` 唯一序列化出口，显式区分"朴素 UTC / 朴素本地" |
| `backend-services/basic-service/app/services/storage_service.py` | 改（2 行 + import） | `fromtimestamp(..., tz=utc)`，消除本地朴素串（RH-2） |
| `backend-services/basic-service/app/services/timeline_export_service.py` | 改（1 行） | `now()` → `iso_utc(..., naive_is_utc=False)` |
| `backend-services/basic-service/app/services/timeline_import_service.py` | 改（4 行） | 同上（`:36,:54,:168,:634`） |
| `backend-services/basic-service/app/services/tts_service.py` | 改（1 行） | 同上（`:459`） |
| `backend-services/basic-service/app/services/video_understanding_script_service.py` | 改（1 行） | 同上（`:1245`） |
| `backend-services/basic-service/app/services/youtube_service.py` | 改（1 行） | 同上（`:805`） |
| `backend-services/basic-service/tests/test_iso_time_residual.py` | 新增 | `iso_utc` 两分支 + 各服务出口带 `Z` 的回归 |
| `src/lib/apiTime.ts` | 改 | 开发期告警（T-2）；`formatAbsoluteDateTime` 增加生产调用 |
| `src/lib/__tests__/noDirectApiTimestampParse.test.ts` | 新增 | **棘轮**：禁止 `new Date(apiTimestamp)` / 裸 `Date.parse`（T-3） |
| `src/components/auth/__tests__/accountCentreTime.test.ts` | 新增 | 账号中心的手写相对时间棘轮（T-3，主正则测不到） |
| `src/lib/__tests__/apiTime.test.ts` | 改 | 补告警分支与"未来时间永不输出 `后`"的既有断言（不放宽） |
| `src/components/video/workbench/EditorTopBar.tsx` | 改 | 删 `formatLastUpdated` 实现与调用，改用 `formatAbsoluteDateTime`（RH-1/RH-5/P1-1） |
| `src/components/video/workbench/__tests__/EditorTopBar.test.tsx` | 改 | fixture 补真实 `updatedAt`；断言顶栏渲染"今天 HH:mm"而非 `3m`，且源码不含 `formatLastUpdated` |
| `src/components/video/workbench/SaveStatusIndicator.tsx` | 改（1 行 + 解构） | `toLocaleTimeString(locale)` |
| `src/components/auth/AccountCentreDialog.tsx` | 改 | 删本地 `relative()`，改用 `formatRelativeTime(…, translations[locale])`（RH-4/P0-2） |
| `src/components/video/projects/VideoEditorContainer.tsx` | 改 | `error:string` → `loadFailure:{i18nKey}`（RH-3）；`:190` 改用 `parseApiTimestamp` |
| `src/components/video/projects/__tests__/VideoEditorContainer.localeSwitch.test.ts` | 改 | 断言从 `translationsRef…loadError` 改为"渲染处读 `t.videoProjects[...]`"（P1-3） |
| `src/components/video/cover/coverTimeline.ts` | 改（1 行） | 改用 `parseCoverCreatedAt`（RH-6） |
| `src/components/video/effects/effectsTimeline.ts` | 改（1 行） | `parseApiTimestamp`（棘轮 #6） |
| `src/components/video/lib/derivedMaterial.ts` | 改（1 行） | `parseApiTimestamp`（棘轮 #7） |
| `src/components/video/components/MaterialsPanel/GridPackCard.tsx` | 改（1 行） | `formatAbsoluteDateTime`（棘轮 #2） |
| `src/components/video/components/MaterialsPanel/StoryboardPackCard.tsx` | 改（1 行） | 同上（棘轮 #3） |
| `src/components/video/components/MaterialsPanel/StoryboardPackModal.tsx` | 改（1 行） | 同上（棘轮 #4） |
| `src/lib/video-editing-agent/tools/webToolAdapter.ts` | 改（1 行） | `parseApiTimestamp`（棘轮 #15） |
| `src/lib/video-editing-agent/tools/workspaceTools.ts` | 改（1 行） | `parseApiTimestamp`（棘轮 #16） |
| `src/lib/i18n.ts` | 改（按需） | 仅当新增文案；**en 在 ~8500、zh 在 ~13231 附近，两处必须同步** |

> v1 只列了 2 个棘轮修复文件（`coverTimeline` + `AccountCentreDialog`），实测需 9 个（P0-1）。
> 上表是**完整**清单；`AccountCentreDialog` 不计入棘轮命中，它由独立棘轮覆盖。

**明确不动**：`video_project_service._iso()`、`relativeTime.ts`（转发壳）、`ProjectCard.tsx`、
`ProjectEmptyState.tsx`、`SettingsSidebar.tsx`、`TimelineToolbar.tsx`、`NotificationContext.tsx`、
`hooks/useTasks.ts`、`video/ScriptPanel.tsx`（后两个进白名单，不改代码）
——这些是上一轮已闭合且带断言的部分，动了只会制造回归。

---

## 4. 接口设计

本轮**不新增、不修改任何 REST/WebSocket 端点**。契约变化只有一处，且是**收紧**：

### 4.1 时间戳序列化契约（全后端，表述统一）

| 项 | 值 |
|---|---|
| 格式 | ISO-8601，UTC，**必须**以 `Z` 结尾，例：`2026-12-02T21:16:54Z` |
| 空值 | 空字符串 `""`（**不**用 `null`，也**绝不**用 `datetime.now()` 顶替） |
| 允许的实现 | `app/utils/iso_time.iso_utc()`；`video_project_service._iso()`（既有，等价） |
| 禁止 | 任何直接 `x.isoformat()` 出口；`datetime.fromtimestamp()` 不带 `tz=` |
| 前端消费 | 只经 `@/lib/apiTime`（或 `coverResourceUtils.parseCoverCreatedAt`） |
| 回读约束 | 后端**不得**对以 `Z` 结尾的串调用 `datetime.fromisoformat()`（Python ≤3.10 会抛 `ValueError`，见 §8 R-8） |

### 4.2 `POST /api/video-projects/{id}/restore` 等既有端点

不变。本轮唯一可见的**行为**变化是：`storage_service` 列举接口返回的
`created_at` / `updated_at` 由"本地朴素"变为"UTC + `Z`"，对已按 `apiTime` 解析的前端是
**修正**而非破坏（此前那份数据会被显示成未来）。

---

## 5. 数据模型

**无 schema 变更。** 不新增列、不改索引、不动 `create_all` 与幂等 `ADD COLUMN` 逻辑。

唯一相关约束是"写入口径"，写成表便于复核：

| 列 | SQLAlchemy 声明 | SQLite 回读形态 | 序列化时必须 |
|---|---|---|---|
| `video_projects.created_at` | `DateTime(timezone=True)` | 朴素 **UTC** | 补 `Z` |
| `video_projects.updated_at` | 同上 | 朴素 UTC | 补 `Z` |
| `video_projects.last_opened_at` | 同上，可空 | 朴素 UTC | 补 `Z` |
| `video_projects.deleted_at` | 同上，可空 | 朴素 UTC | 补 `Z` |
| 文件系统 `st_ctime/st_mtime`（非列） | — | **本地墙钟** | 先 `tz=utc` 再序列化 |

内存形状唯一变化（前端）：

```ts
// VideoEditorContainer —— 由 string 快照改为 key，切语言可重渲染（RH-3）
type LoadFailure = { i18nKey: 'loadError' } | null;
```

---

## 6. 测试与验收标准

### 6.1 后端（pytest）

| ID | 断言 |
|---|---|
| `T-BE-1` | `iso_utc(None) == ""`；不产生 `now()` 顶替 |
| `T-BE-2` | `iso_utc(naive, naive_is_utc=True)` 带 `Z`，且与 `+00:00` 版本同一瞬间 |
| `T-BE-3` | `iso_utc(datetime.now(), naive_is_utc=False)` 与本机 `utcnow` 相差 < 2 s。**必须 `skipif(本机 UTC)`**：UTC 机器上 `now()==utcnow()`，未修版本也通过，此条不构成证据（P1-4）。非 UTC 机器上它是**先红后绿**；UTC 环境由 `T-BE-3b` 补位 |
| `T-BE-3b` | 与环境时区无关的往返：`iso_utc(datetime.fromtimestamp(t), naive_is_utc=False)` 解析回的瞬间 == `datetime.fromtimestamp(t, tz=timezone.utc)`（`t` 取固定值，如 `1_000_000_000`）。UTC 机器上此条恒真但不会假绿其它用例 |
| `T-BE-4` | `storage_service` 列举文件的 `created_at` 以 `Z` 结尾 |
| `T-BE-5` | 纳入本轮 5 个服务的时间出口全部以 `Z` 结尾（参数化一轮） |
| `T-BE-6` | `video_project_service._iso` 既有断言**不放宽**，仍全绿 |

### 6.2 前端（vitest）

| ID | 断言 |
|---|---|
| `T-FE-1` | `noDirectApiTimestampParse` 零 offender（棘轮；改前应红，命中项见 §2.1 T-3 处置表第 2-8、15-16 行） |
| `T-FE-2` | `EditorTopBar` 渲染 `今天 HH:mm` / `Today HH:mm`，**不**出现 `/^\d+[mhd]$/`；且源码不含 `formatLastUpdated` |
| `T-FE-3` | 同一 `updated_at` 经 `parseApiTimestamp` 与 `ProjectCard` 的相对时间路径得到**同一 epoch**（不断言字符串相等——一边绝对一边相对，字符串相等不可达，P2-4） |
| `T-FE-4` | `AccountCentreDialog` 的时间列随 `locale` 切换文案（`3分钟前` ↔ `3 minutes ago`），且**不抛错**（覆盖 P0-2 的 `t.common` 崩溃路径） |
| `T-FE-5` | `VideoEditorContainer` 的渲染分支读 `t.videoProjects[...]`、不读字符串快照（**源码级**断言；该组件在 Vitest 下不可 `render()`，见 `localeSwitch.test.ts` 文件头，P1-2） |
| `T-FE-6` | `parseApiTimestamp('2026-12-03T02:16:54')` 仍等于 UTC 解析（既有 `apiTime.test.ts` 不放宽） |
| `T-FE-7` | 未来时间永不输出 `后` / `later`（既有断言保留） |
| `T-FE-8` | `accountCentreTime` 棘轮零 offender：`AccountCentreDialog.tsx` 不含 `Date\.parse(` 且含 `formatRelativeTime(` |
| `T-FE-10` | 小抽件（`{i18nKey}` → 文案的解析器）在 locale 变化后输出新语言；用于补足 `T-FE-5` 无法渲染的那一半 |

### 6.3 审计原文验收标准对齐

| 审计条 | 原文验收 | 本轮如何达成 |
|---|---|---|
| `#2` | 任意时区偏移下相对时间不出现「后」 | `T-BE-3/3b/4/5` 消除本地朴素产侧 + `T-FE-7` 兜底 |
| `#14` | 编辑器显示**包含日期**的绝对时间 | `T-FE-2`（`formatAbsoluteDateTime` 首次被生产调用） |
| `#14` | 列表与编辑器指向同一时刻且格式规则一致 | `T-FE-3`（同一 epoch，格式规则统一由 `apiTime` 承担） |
| `#6` | 切语言后已显示提示变为新语言 | `T-FE-5`（源码判据）+ `T-FE-10`（重渲染） |

### 6.4 回归门（必须全绿才算完成）

```
cd backend-services/basic-service && pytest tests/test_iso_time_residual.py -q
cd backend-services/basic-service && pytest tests/test_video_projects_audit_261202.py -q
npx vitest run src/lib/__tests__/apiTime.test.ts src/lib/__tests__/noDirectApiTimestampParse.test.ts
npx vitest run src/components/video/workbench src/components/video/cover src/components/auth
npx vitest run src/components/video/projects
npx vitest run src/components/video/effects src/components/video/lib
npm run type-check
```
`type-check` 允许保留**既有**基线错误（`src/components/skillrouter/__tests__/SkillRouterSettingsPanel.test.tsx`
的 TS2322，见上一轮 spec §10），但**不得新增**；实施第 1 步前请先跑一次 `npm run type-check`
留取基线，不要直接采信上一轮的数字。
`src/components/video/projects` 这条**包含** `VideoEditorContainer.localeSwitch.test.ts`——
它正是 P1-3 的冲突点，改代码时必须同步改它的断言，否则本门必红。

---

## 7. 实施顺序

| 序 | 步骤 | 交付判据 |
|---|---|---|
| 1 | 后端 `iso_time.py` + 6 个服务出口（含 `storage_service` 的 `timezone` import） | `T-BE-1..6` 绿 |
| 2 | 前端主棘轮 `noDirectApiTimestampParse` + 账号中心棘轮（**先让它们红**） | 红；主棘轮命中 §2.1 处置表第 2-8、15-16 行，账号棘轮命中 `Date.parse(` |
| 3 | 按处置表修 **9 行 / 8 个文件**（`coverTimeline` / `effectsTimeline` / `derivedMaterial` / `VideoEditorContainer:190` / 3 个 Pack 卡片 / 2 个 agent 工具） | 主棘轮转绿 |
| 4 | `AccountCentreDialog` 换 `formatRelativeTime`（传全量 `translations[locale]`） | `T-FE-4/8` 绿 |
| 5 | `EditorTopBar` 换 `formatAbsoluteDateTime`、删 `formatLastUpdated` | `T-FE-2/3` 绿 |
| 6 | `VideoEditorContainer` 去字符串快照 + 同步改 `localeSwitch.test.ts` | `T-FE-5/10` 绿 |
| 7 | `SaveStatusIndicator` locale 化 + §6.4 全量回归 | 全绿 |

预估 **3.5 人日**（后端 0.5、棘轮与 9 行旁路 1.0、顶栏与快照 1.0、回归与门禁 1.0）。
v1 的 2 人日建立在"只改 2 个文件"的误判上（P0-1）。

---

## 8. 风险与缓解

| ID | 风险 | 影响 | 缓解 |
|---|---|---|---|
| R-1 | 棘轮 `T-FE-1` 正则误报 | 中 | **实测基线已固定：16 行 / 11 文件**（v1 只列 4 个待评估文件，属低估）。处置表见 §2.1 T-3：9 行修、7 行白名单。新增白名单**必须逐个写明理由**；禁止为过测而放宽正则或改成"只扫白名单目录" |
| R-2 | `iso_utc(naive_is_utc=False)` 若被误用于 DB 回读值，会**反向**偏移 | 高 | 参数默认 `True`；`False` 只允许出现在 `datetime.now()` / `fromtimestamp()` 的调用点，`T-BE-2/3/3b` 双向锁定 |
| R-3 | `EditorTopBar` 改绝对时间后，顶栏宽度变化挤压 `SaveStatusIndicator` | 低 | 既有 `.ws-meta` + 固定宽度保存态；`T-FE-2` 附带不换行断言 |
| R-4 | 删 `formatLastUpdated` 会打断既有测试的导入 | **已消除** | 实测无任何测试引用（`git grep` 仅定义 + `:158` 调用），v1 的"保留转发壳"理由不成立，故直接删除 |
| R-5 | `i18n.ts` 已 13748 行，远超仓库 800 行阈值 | 低 | 本轮**不新增**文案优先（复用 `relativeTime.today/justNow` 与 `common.colon`）；确需新增则 en（~8500）/ zh（~13231）两处同步并在评审记录说明 |
| R-6 | `storage_service` 时间语义变更影响素材排序 | 中 | 变更方向是"修正"，但会改变 `ScriptPanel` 选"最新音频"的结果（±1 个时区）。`T-BE-4` 覆盖格式；排序用例需手工回归一次 |
| R-7 | 与本轮无关的既有失败被误当回归 | 中 | 以 `T-FE-*` 为判据；实施前先跑 `npm run type-check` 与 §6.4 建立**本次的**基线，不直接沿用上一轮清单 |
| R-8 | 新增的 `Z` 出口被 `datetime.fromisoformat()` 回读时抛 `ValueError` | 中 | Python ≤3.10 不认 `Z`（实测：本机 3.11 接受，3.10 不接受）。缓解：① §4.1 把"不得 `fromisoformat` 回读 `Z`"写成契约；② 已有回读点（`youtube_runtime.py:276`、`effects/draft_service.py:201`）回的是 `utcnow()` 的 aware 值，不受本轮影响，实施时**不得**新引入 `Z` 回读；③ 桌面打包已按 3.11 准备运行时（`desktop/scripts/prepare-backend.js`），保持不降级 |

---

## 9. 不在本轮范围（非遗漏）

- 全后端 `_iso` 的**彻底**统一（`app/services/` 下仍有 **52 处** `isoformat()` 出口，如
  `effects/*_service.py`、`model_settings_service.py`、`system_settings_service.py`）——本轮只收
  RH-2 可复现到 UI 的那批，其余按"无 UI 时间展示"记为技术债务。
- **前端剩余时间方言（P2-6，显式登记，非遗漏）**：
  `src/components/settings/YouTubeSettingsPanel.tsx:131-135`（`new Date(runtime.last_checked_at).toLocaleString()`）、
  `src/components/video/components/MyMaterialsModal/MyMaterialsModal.tsx:181-193`（硬编码 `'zh-CN'` 的
  `toLocaleString`）。两者都在"设置了时间但按本地/固定语言渲染"的同一族里，但不在 `#14` 的验收面上；
  它们**不会被主棘轮命中**（前者字段名为 `last_checked_at`/`last_updated_at`，后者传入的是已格式化参数），
  故单列一条后续条目，本轮的"#14 真正达成"仅限于编辑器顶栏。
- `i18n.ts` 拆分（13748 行）——独立重构条目。
- 设置分类重命名/合并（上一轮 R-5 已记录的理由不变）。
- 移动端遮罩提示（上一轮只做到"可达"）。

---

## 10. 实施过程发现的方案缺陷（待实施时填写）

格式：编号 / 原设计 / 实际做法 / 原因 / 可否回退的条件。
**不要静默偏离**——与上一轮 §10 保持同一可追溯性。

> 状态：**2026-12-03 已填写**（iteration 2 实施轮）。以下 5 条均为按本文件逐行实施时，
> 在真实工作树上撞到的、与设计不符的地方。全部已按"修正后的做法"落地并通过回归门。

| 编号 | 原设计 | 实际做法 | 原因 | 可否回退的条件 |
|---|---|---|---|---|
| **I-1** | §2.1 T-3 处置表第 7 行：`video/lib/derivedMaterial.ts:186` 改 `parseApiTimestamp` | 同，但把 `parseApiTimestamp` 的入参类型由 `string \| null \| undefined` **扩为 `string \| Date \| null \| undefined`**（`Date` 分支先 `getTime()`，`NaN` 返回 `null`） | `MaterialItem.createdAt` 的**静态类型是 `Date`**（`src/types/index.ts:729`），而该文件 `:185` 的既有注释写着"persisted materials come back as ISO strings"——即声明与运行时不一致。原设计只给字符串签名，实施时直接抛 `TypeError: iso.trim is not a function`（`planScriptAutoMix.test.ts:407` 实测复现）。若改回裸 `new Date()` 会把这一行重新写进棘轮；若在每个调用点自己判 `instanceof Date`，等于把单一入口又拆散。取并集是唯一同时满足棘轮与单一口径的做法 | 当 `MaterialItem.createdAt` 被统一改成 `string`（并同步迁移全部构造点）后，可把 `Date` 分支删掉 |
| **I-2** | §2.1 T-1 的清单只写"6 个服务出口"，表格里 `timeline_import_service.py` 标"改（4 行）"但**未列 import 行**（其余 5 个文件都写了 import） | 补齐 `from app.utils.iso_time import iso_utc`（该文件原有 `from app.logger import get_logger` 之后） | 漏 import 会 `NameError: name 'iso_utc' is not defined`，且**只在真正调用时炸**——`test_iso_time_residual.py` 的 T-BE-5 是源码级断言，能过；是 `test_video_projects_audit_261202.py::test_b_be_5...` 的真实调用暴露的。教训：源码级棘轮不能替代一次真实调用 | 无需回退；仅记录"表格缺 import 行"这一文档缺陷 |
| **I-3** | §2.1 T-3 主棘轮与 accountCentreTime 棘轮，示例均未写文件头 | 两个文件都加 `@vitest-environment node` | `readFileSync`/`execFileSync` 需要 node 环境；默认 jsdom 下报 `No such built-in module: node:`。仓库既有先例正是 `VideoEditorContainer.localeSwitch.test.ts` 的文件头（该文件 `:1-2` 已写明 `@vitest-environment node`），与其另立新写法不如照抄 | 若 vitest 配置改为对 `__tests__` 默认 node 环境，可移除 |
| **I-4** | §2.1 T-4 的 `AccountCentreDialog` 改法给了 `full` 变量，但 §6.2 `T-FE-8` 的判据只写"含 `formatRelativeTime(`" | `accountCentreTime.test.ts` 增加第二条断言：必须同时匹配 `const full = translations[locale];` 与 `formatRelativeTime\([^)]*\bfull\)`，且**不得**匹配 `formatRelativeTime\([^)]*,\s*t\)` | P0-2 的要害不是"用了 formatRelativeTime"，而是"传的是全量 `Translations` 而非 `auth` 子树"。只断言函数名会让"传错子树"的版本照样转绿——正是 P0-2 要防的那条必崩路径 | 无需回退；这是对 C2 的补强 |
| **I-5** | §2.1 T-4 未提 `EditorTopBar` 新增的 `@/lib/apiTime` 依赖对**既有测试**的影响 | 同步给 `EditorTopBar.test.tsx` 与 `EditorTopBar.yolo.test.tsx` 的 `compileComponent` 模块表补 `'@/lib/apiTime': apiTime`（前者另加 T-FE-2 三条断言） | `compileComponent.ts:52-55` 的设计是"测试没映射的 import 就**大声失败**"（`unmapped import @/lib/apiTime`）。§3 文件清单只列了 `EditorTopBar.test.tsx`，漏了 `EditorTopBar.yolo.test.tsx`（同目录第二个编译同一份源码的测试） | 若 `compileComponent` 改为对 `@/lib/*` 自动回落到真实模块，可移除这两处显式映射 |

### 10.1 实施后的门禁实测记录（本机，2026-12-03）

| 门 | 结果 |
|---|---|
| `pytest tests/test_iso_time_residual.py tests/test_video_projects_audit_261202.py -q` | **32 passed** |
| `npx vitest run src/lib/__tests__/apiTime.test.ts src/lib/__tests__/noDirectApiTimestampParse.test.ts src/components/auth/__tests__/accountCentreTime.test.ts` | **3 files / 20 tests passed** |
| `npx vitest run src/components/video/workbench src/components/video/projects src/components/auth` | **41 files / 236 tests passed** |
| `npx vitest run src/components/video/cover src/components/video/effects src/components/video/lib` | **45 files / 569 tests passed** |
| `npm run type-check` | 基线 27 条 → 实施后 27 条，**新增 0 / 消除 0**（均为既有的 `docs/diagnoses/*` 与 `SkillRouterSettingsPanel.test.tsx`） |
| 主棘轮实测 | 改前 **16 行 / 11 文件**；改后 **7 行 / 2 文件**，恰好是处置表里走白名单的 `hooks/useTasks.ts`(6 行) 与 `video/ScriptPanel.tsx`(1 行) |

### 10.2 终审复核记录（node #3 评审，2026-12-04）

逐条对照 §3 变更计划与工作树后，**覆盖度 17/17 文件全部落地**，§6.4 全量回归门重跑复现了
§10.1 的数字。评审另做两件事：

1. **修掉 1 处可读性缺陷**（不改变行为）：`VideoEditorContainer.tsx` 的失败分支原先把三元
   表达式直接嵌进 `t.videoProjects[...]` 下标位，JSX 中难以看出"取的是 key 而非文案"。改为
   先算 `const failureKey = loadFailure?.i18nKey ?? 'loadError'`，并补注释说明"每次渲染从活字典
   取"。`T-FE-5` 的 `t.videoProjects\[` 判据仍成立。

2. **登记主棘轮结构上看不到的同族残留**（本轮**不**修，理由见下）。§2.1 T-3 的正则要求
   `new Date(...)` / `Date.parse(...)` **与 API 字段名出现在同一行**，下列 4 处把解析抽进了
   局部函数或中间变量，故棘轮恒绿而缺陷仍在——与 P0-1 里 `AccountCentreDialog:36` 漏检
   是**同一个盲区**，只是这次在别处：

   | 位置 | 代码 | 为何仍是缺陷 |
   |---|---|---|
   | `components/auth/AccountMenu.tsx:24` | `const at = Date.parse(iso);` | 账号菜单的 `lastSeenAt` / `lastVerifiedAt` 与 `AccountCentreDialog` 同源（webserver `toIso()`），却仍用本地时间语义解析 |
   | `components/video/components/StoryboardScriptTab/PackSelector.tsx:25` | `const d = new Date(isoStr);` | `pack.createdAt` 是后端朴素时间串，与已修的 3 个 Pack 卡片**同一字段**，唯独这个下拉框漏了 |
   | `components/video/lib/segments/segmentLinks.ts:302` | `Date.parse(value)` | `readIsoTime` 比较 `appliedVoiceAt`，时区错会让"更新版本"判定整体偏移 |
   | `components/video/hooks/useAIMixedEditing.ts:223` | `new Date(typeof value === 'string' ? value : NaN)` | 把任意值转 ISO 串，朴素串被当本地时间 |

   另有 2 处属"已格式化字符串再格式化"（`AgentActivityRail.tsx:40`、`CoverCandidates.tsx:20`
   各自手写 `Z` 补全），前者与 §9 已台账的 `YouTubeSettingsPanel` 同一族。

   **不在本轮修的理由**：§9 已明确"前端剩余时间方言"是单列的后续条目，且 C1 禁止为转绿
   而扩正则；把这 4 处纳入需要同步扩充棘轮的"跨行解析"能力（否则改完仍无法防止下一次复发），
   那是独立一轮的工作量，不是终审可以顺手塞进来的。**但它们的台账必须存在**——否则下一轮
   又会从"16 行"的旧数字重新发现一遍。建议下一轮条目：把棘轮从"同行共现"升级为
   "函数体内共现"，一次性收掉这 6 处。

**已知的既有失败（非本轮引入）**：`src/lib/video-editing-agent/__tests__/toolkitTools.test.ts` 有 5 条
`ReferenceError: Cannot access '__vite_ssr_import_59__' before initialization`（`tools/index.ts:144`
的循环导入）。已用 `git stash` 单独回退本轮对该目录的两个改动复测，**同样 5 failed**，
故判定为既有缺陷，未在本轮处理，也未计入本轮的回归门。

---

## 评审结论

**有条件通过（approved with conditions）。**

v1 的方向、取证深度和"三件事"的收敛都是对的，`RH-1`~`RH-6` 的六条残留也逐条在真实代码上成立
（`EditorTopBar.tsx:57` 的 `new Date()`、`storage_service.py:360` 的 `fromtimestamp`、
`VideoEditorContainer.tsx:211` 的字符串快照、`formatAbsoluteDateTime` 的生产零调用、
`coverTimeline.ts:49` 均实测复现）。三处核心判断——「产侧混着两种朴素语义」「修了一个点没建立口径」
「有对的却用了错的」——都站得住。

不通过为"无条件"的原因是三条 P0 会让按文档实施的人直接翻车：**棘轮转不了绿**（16 处命中、
只承诺改 2 个文件）、**账号中心的修法会抛 `TypeError`**（`t` 是 `auth` 子树而非全量 `Translations`）、
**22 条账目少了 `#4` 与 `#21`**（一份以覆盖度为卖点的文档不能靠错账自证完整）。这些问题共同指向
同一个根因：v1 的部分结论是从上一轮文档与直觉推导的，没有回到工作树逐行核对。本版已全部修正。

**放行条件（须随实施一并满足）**：

- **C1（P0-1）**：主棘轮的转绿范围必须按 §3 的 **9 行 / 8 个文件**执行，并按 §2.1 T-3 处置表
  对 `hooks/useTasks.ts` 与 `video/ScriptPanel.tsx` 走"白名单 + 写明理由"，**不得**通过放宽正则或
  缩小扫描目录来转绿。
- **C2（P0-2）**：`AccountCentreDialog` 一律把**全量 `translations[locale]`** 传给
  `formatRelativeTime`；`T-FE-4` 必须覆盖"<60 s 与未来时间不抛错"。
- **C3（P0-3）**：`#4`、`#21` 已在 §0.1 补登记。若验收要求 22 条逐条留痕，须在验收阶段对这两条
  做现场复核（约 0.5 小时），不得以本文档的登记代替实测。
- **C4（P1-1~P1-4）**：`formatLastUpdated` 直接删除不留壳；`T-FE-5` 采用源码级断言并补 `T-FE-10`；
  `VideoEditorContainer.localeSwitch.test.ts` 列入改动清单；`T-BE-3` 加 `skipif(UTC)` 并以 `T-BE-3b` 补位。

以上四项已在 v2 正文内落笔，实施者可按 §7 顺序直接开工。
