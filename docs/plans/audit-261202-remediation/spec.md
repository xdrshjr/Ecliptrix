# 审计整改：Ecliptrix 22 条实测缺陷修复设计（audit-261202-remediation）· v2

> **版本**：v2（v1 = 方案设计首版；v2 = 设计评审后修订，见 `## 评审记录` 与 `## 评审结论`）
> 输入：`docs/reqs/261202/ecliptrix-audit-20261202-212630.md`（22 条结论：P0 1 条、P1 5 条、P2 8 条、P3 8 条）
> 本文只做设计，不含实现代码。下游工程师应能照本文逐行实现，不需要再做取舍。

---

## 评审记录

评审对象为 v1 全文，逐节对照**可行性 / 完整性 / 一致性 / 尺寸合理性**四个维度。凡涉及"源码里没有这个东西"的判断，
均已在当前工作区实测取证（取证方式见每行末）。本表 20 条中 **P0 2 条、P1 9 条已全部在正文修正**，P2 7 条 / P3 2 条记为待办但不阻塞实施。

| # | 维度 | 位置 | 评审意见 | 严重度 | 处置 |
|---|---|---|---|---|---|
| R-01 | 可行性 | §3.4 D-1 | "把 `mockScriptSegments.ts` 改名 + 删除所有默认注入点"与既有**占位符子系统**直接冲突。该文件不只产样板，还导出 `PLACEHOLDER_SEGMENT_IDS` / `isPlaceholderScript`（`mockScriptSegments.ts:107-123`），被 `VideoEditingInterface.tsx:2202,2204`（导出闸门的 `isPlaceholderScript: !content?.scriptSegments`）、`useEditorExportWiring.ts:99`、`SegmentCardList.tsx:165,266`（"清空样板"按钮）、`narrationSegmentsWrite.ts:3`、`hooks/useSegmentLinks.ts:134` 消费。改名后若按 R-9"`grep mockScriptSegments src/` 必须为空"执行，会把上述 6 个文件 + 2 个测试文件一起打红。 | **P0** | 已修：D-1 改为**保留**模块名与占位符 API，只删"默认注入"，并在 §4 补齐全部消费者 |
| R-02 | 完整性 | §3.2 B-2 | 软删除方案未交代与**既有级联删除**的关系。现 `delete_project`（`video_project_service.py:477-502`）在 `project_locks` / `deletion_lock` 内先 `_mark_effects_cancelling` + `mark_closing` + `effect_render_service.cancel_project`，再 `_delete_project`（`:518+`）清理 storyboard pack ownership、封面行、frame pack。若软删除只置 `deleted_at`，正在跑的特效渲染会继续往"已删除"项目里写产物；而 `purge_expired_trash` 若直接 `DELETE FROM`，会留下孤儿 pack/封面行。 | **P0** | 已修：B-2 明确"软删除仍走取消特效 + 不碰物理资产"，`purge_expired_trash` 必须复用 `_delete_project` 的级联 |
| R-03 | 可行性 | §3.1 A-2 | `touch_opened()` 调用了 `self._load_row(db, user_id, project_id)`，**该方法在 `video_project_service.py` 中不存在**（全文件仅有 `list_projects` / `get_project` / `_update_project` / `_delete_project` 等，无任何 `_load_row`）。照抄即 `AttributeError`。 | **P1** | 已修：改为内联 `select`，并补 `update()` 的 rowcount 判定 |
| R-04 | 可行性 | §3.2 B-1 | `onProjectUnavailable` 在 `Container.tsx` 以**内联箭头**传入（现文件 `:149-159` 已是 `onCloseProject={() => …}` 的写法），而 `VideoEditorContainer` 的取数 `useEffect` 依赖数组是 `[projectId, showError, announceHydration]`。回调身份每渲染都变，一旦按 `exhaustive-deps` 加入依赖就会**无限重取**。文件内已有 `translationsRef` 正是为绕开同类问题而存在。 | **P1** | 已修：B-1 要求用 ref 承载回调（与 `translationsRef` 同法），不加入依赖数组 |
| R-05 | 一致性 | §5.2 / §7.1 B-BE-5 | 文档承诺 404 的 `error_code:"PROJECT_NOT_FOUND"`，但全局异常处理把 `HTTPException` 归一成 `error_code=f"HTTP_{exc.status_code}"`（`app/main.py:465,497`），实际返回 `HTTP_404`。`B-BE-5` 断言 `error_code == "PROJECT_NOT_FOUND"` 会红。 | **P1** | 已修：§5.2 区分"现状 `HTTP_404`"与"本轮新增显式 `PROJECT_NOT_FOUND`"两条路，测试断言随之落到确定性分支 |
| R-06 | 完整性 | §5.1 / §5.2 与 B-1 | 若 `GET /{id}` 对**软删行**返回 404，则用户在"已删除"筛选里点卡片会被 B-1 的自愈逻辑**静默清除选择**（看起来"点了没反应"）。文档未定义该交互。 | **P1** | 已修：§5.1 规定"已删除"列表项不可进入编辑器，卡片改为恢复操作；B-1 明确 404 自愈只对 `?include_deleted=false` 的常规来源生效 |
| R-07 | 完整性 | §3.2 B-2 | `purge_expired_trash` 只写"由服务启动钩子**或**显式调用触发"，是个未决二选一；而 `#13` 验收要求"超保留期 → 彻底清除"。没有唯一调用点，该验收永远不可达。 | **P1** | 已修：钉死为 `app/main.py` lifespan 启动时一次 + 失败不阻塞启动 |
| R-08 | 可行性 | §3.3 C-1 | `useGateNotices()` / `GateNotices` 是 `SessionGate.tsx:31-63` 的**模块私有**符号，`page.tsx` 无法"把 notices 提升到该容器渲染"。且认证分支当前在 `fixed top-10 z-[9999]` 内渲染（`:147-152`），若 `page.tsx` 另渲染一份会出现**双横幅**。 | **P1** | 已修：C-1 指定导出符号、删除认证分支的 fixed 包裹、并声明"横幅只在此一处渲染" |
| R-09 | 可行性 | §3.6 F-3 | `NotificationContext.showNotification` 用 `prev.find(t => t.message === message)` 去重（`:44-48`）。`LocalizedText` 改为对象后是**按引用比较**，每次调用都是新对象 → 去重永久失效，同一错误会连发多条。`showConfirm` 的 `confirmLabel/cancelLabel`、`Toast`/`ToastItem` 的 `message: string` 也未纳入改造。 | **P1** | 已修：F-3 增加稳定比较键（`i18nKey` 参与去重）+ 三个类型同步 |
| R-10 | 完整性 | §4 文件表 | 文件变更表漏项至少 9 处：`src/components/video/data/index.ts`、`VideoEditingInterface.tsx`、`useEditorExportWiring.ts`、`SegmentCardList.tsx`、`narrationSegmentsWrite.ts`、`hooks/useSegmentLinks.ts`、`data/__tests__/isPlaceholderScript.test.ts`、`utils/__tests__/narrationSegmentsWrite.test.ts`、后端 `app/main.py`（purge 钩子）。 | **P1** | 已修：§4 已补全 |
| R-11 | 完整性 | §5.3 | `DELETE` 对**已软删行**的二次调用行为未定义（404 还是幂等 200）。撤销 toast 的 action 可能被连点两次。 | **P1** | 已修：§5.3 定为幂等 200（回填同一 `deleted_at`） |
| R-12 | 一致性 | §3.1 A-1 | `_iso` 归一正确，但同仓库 `video_cover_service.py:43` 另有一个同样裸 `isoformat()` 的 `_iso`。R-3 已声明不扩大范围——可接受，但 §5 契约未说明"封面相关时间戳本轮仍是裸格式"，前端若复用 `parseApiTimestamp` 会把它当 UTC 解析。 | P2 | 记入 §5.5；建议前端对封面字段不做相对时间展示 |
| R-13 | 一致性 | §4 i18n 行 | `clearSearch` 与 `estimatedDuration` 在 `src/lib/i18n.ts` 中**已存在同名键**。直接"新增"可能产生重复键或覆盖既有语义，需先确认命名空间再决定是复用还是新建。 | P2 | 已修：§4 i18n 行注明"先查同名键" |
| R-14 | 一致性 | §3.3 C-1 | 文档称横幅带 `data-native-inflow` 是"仓库既有约定"；实测 `src/` 与 `desktop/` 现有代码中该属性**无先例**，属本轮**新增**标记。措辞需更正，避免被后续实现者当成既有约定误用。 | P2 | 已修：C-1 改为"新增标记，并同步登记到 `desktop` 遮挡判定的白名单" |
| R-15 | 完整性 | §3.5 E-1 | `Ctrl/Cmd+K` 只论证了"不在全局注册"，未验证编辑器内既有快捷键是否抢键（`src/components/video/workbench/useWorkbenchShortcuts.ts` 已在册）。 | P2 | 记入 §8 R-11；实施时先跑 `useWorkbenchShortcuts.test.ts` |
| R-16 | 尺寸 | §3.2 B-2/B-3/B-4 | 软删除 + 撤销 + "已删除"筛选 + 空状态抽件 + 侧栏折叠，全部压在 `VideoProjectListView.tsx`（实测 469 行）。R-10 已识别拆分，但 §9 第 6 步"1 天"对本范围偏低。 | P2 | 已修：§9 该步调为 1.5 天 |
| R-17 | 尺寸 | 全文 | 整体范围（6 个工作包、22 条、约 25 个前端文件 + 5 个后端文件）对一个 5 轮迭代的整改是**合理的**，未过度设计；但 F-3（`LocalizedText` 全局机制）与 B-2（软删除）是本篇最贵两项，建议按 §9 顺序串行，不要并行。 | P2 | 认可现状，不改 |
| R-18 | 完整性 | §7.4 回归门 | 回归门缺 `src/components/auth/__tests__`（`SessionGate` 被 C-1 改动）与 `src/components/video/data`（D-1 改动占位符模块）。 | P2 | 已修：§7.4 补入两处 |
| R-19 | 完整性 | §3.4 D-2 | 会话级提示键含 `projectId`，项目删除后 `sessionStorage` 残留键不清理。会话结束即失效，可接受。 | P3 | 认可现状，不改 |
| R-20 | 一致性 | §3.6 F-1 | 清空 `transitions.shortcut` 正确；但若工具栏的快捷键表按字母建索引，清空后会留下 `undefined` 键，需在实现时删除表项而非置空。 | P3 | 记入 F-1 实施注 |

**评审方法说明**：R-01/R-02/R-03/R-05/R-08/R-09 六条为源码级取证（行号均为当前工作区实测），
其余为文档内一致性/尺寸判断。凡 v1 声称"已在源码中确认"的落点，本轮抽检 8 处，7 处准确（`Container.tsx:115-160`、
`VideoEditorContainer.tsx:183-189`、`relativeTime.ts:12-23`、`get_project` 的 `touch_last_opened`、`db_models.py:178-179`
的 `onupdate`、`i18n.ts` 的 `sortRecent`/`recent` 同值、`idle: '未修改'`），1 处需更正（`video_project_service.py` 无 `_load_row`）。

---

## 1. 概述

`docs/reqs/261202` 的审计在本地开发态（`npm run dev` + uvicorn，SQLite）对 `http://localhost:3000/` 做了 43 轮浏览器往返，产出 22 条结论。它们的共同特征不是"功能缺失"，而是**同一事实在不同层被表达了两次**：时间戳被存了两次语义（`updated_at` 同时承担"改过"和"开过"）、空状态被渲染了两次（"还没有脚本"与 3 段样板并存）、主操作被给了两次（空状态两个同色主按钮、AI 对话四个开聊入口）、时长被叫了两次名字（预估 70s 与实际 `0:00.00` 都叫"时长"）。因此本轮整改的主线是一条**单一口径原则**：每一个事实，在数据层只留一个字段、在界面上只留一个主操作、在文案上只留一个名字。凡是违反这条原则的地方，就是本轮要修的地方。

其中 `#1`（失效 `selectedProjectId` 让应用停在只有一个按钮的错误页且不自愈）是唯一的阻断级缺陷：它能把用户永久挡在门外，且触发条件平凡——删项目、切账号、迁移数据都会产生失效 id。`#2`/`#3` 是一对连锁反应：后端把"打开"写进了 `updated_at`，前端又把无时区的字符串当本地时间解析，于是"最近修改"既被错误改写、又被错误显示成"5 小时后"。这两条必须在同一批里修，否则修好一条会让另一条更难诊断。

本轮不改产品形态：仍是单用户 Electron 桌面应用，`npm run dev` 浏览器路径只作调试。不新增运行时依赖，不引入 i18n 框架，不做破坏性 DDL —— 数据库演进沿用仓库既有约定：`create_all` 建表 + 启动期只允许 `ADD COLUMN` 的幂等迁移（见 `app/database.py::_claim_ownership_for_local_owner` 的注释：两次生产事故都源于启动期"自愈"式 DDL）。

### 1.1 已完成的前置事实（本文档取证范围）

| 结论 | 已在源码中确认的落点 |
|---|---|
| `#1` 路由与错误分支 | `src/components/Container.tsx:115-160`（`selectedProjectId` 决定渲染列表还是编辑器）；`src/components/video/projects/VideoEditorContainer.tsx:183-189`（`catch` 里 `setError(loadError)` + `showError`） |
| `#2` 无时区字符串 | `backend-services/basic-service/app/services/video_project_service.py:119-124`（`_iso()` = 裸 `isoformat()`）；`src/lib/relativeTime.ts:12-23`（`Date.parse` + `rtf.format(-min,'minute')`） |
| `#3` 打开即改写 | `video_project_service.py:396-419`（`get_project(..., touch_last_opened=True)` 写 `row.last_opened_at`）+ `app/models/db_models.py:178`（`updated_at` 带 `onupdate=func.now()`） |
| `#5` 样板脚本 | `src/components/video/data/mockScriptSegments.ts`（3 段）← `src/lib/i18n.ts:11986` `defaultContent.scriptSegments` |
| `#9` 重名 | `src/lib/i18n.ts:5636`（`en`）/ `10341`（`zh`）的 `videoProjects.recent` 与 `videoProjects.sortRecent` 同值 |
| `#11` 设置平铺 | `src/components/settings/SettingsSidebar.tsx:52-192`（3 组、15 项、无搜索框） |
| `#12` 转场 | `src/components/video/timeline/TimelineToolbar.tsx:345-355`（`disabled: true`，与可用按钮同级渲染） |
| `#18` 三种保存态 | `src/components/video/workbench/SaveStatusIndicator.tsx:13,52-54`；`src/lib/i18n.ts:13152-13157`（`idle: '未修改'`） |
| `#4` 横幅 | `src/components/auth/SessionGate.tsx:39`（`notices.push({tone:'danger'...})`）；任务栏 `src/components/VerticalTaskbar.tsx:187` |

---

## 2. 22 条结论 → 6 个工作包

| WP | 主题 | 覆盖编号 | 严重度 |
|---|---|---|---|
| **A** | 时间单一口径（UTC 传输 + 打开不写 `updated_at` + 统一格式化 + 保存态归一） | `#2` `#3` `#14` `#18` | P1 + P3 |
| **B** | 失效选择自愈与列表出口（恢复而非逃生） | `#1` `#7` `#8` `#9` `#15` `#19` `#20` | **P0** + P2 + P3 |
| **C** | 布局遮挡、命中区与窄屏可达 | `#4` `#10` `#17` | P1 + P2 + P3 |
| **D** | 空项目语义与时长口径 | `#5` `#21` | P1 + P3 |
| **E** | 设置可检索与内部术语外泄 | `#11` `#16` | P2 + P3 |
| **F** | 未上线功能、可撤销删除、AI 对话空态、i18n 快照 | `#12` `#13` `#22` `#6` | P2 + P3 |

依赖顺序：**A → B → C → D → E → F**。`A` 先行是因为 `B` 的删除撤销和 `D` 的时长提示都要引用新的时间工具；`C` 与 `D` 互不影响，可并行。

---

## 3. 技术设计（逐条）

### 3.1 WP-A：时间戳单一口径

#### A-1 传输层统一 UTC（修 `#2`）

**根因（双层）。** ①SQLite 不保存 tzinfo：`Column(DateTime(timezone=True), server_default=func.now())` 写入时是 UTC aware，读回时是 **naive**；`_iso()` 直接 `value.isoformat()` 于是产出 `"2026-12-03T02:16:54"`，无 `Z`、无偏移。②前端 `Date.parse("2026-12-03T02:16:54")` 按 **本地时间** 解释（ECMAScript 规范：date-time 形式无偏移 → 本地），在 `GMT-0500` 下把 UTC 02:16 读成了本地 02:16，等于"未来 5 小时"。

**设计。** 在服务层出口集中归一，只有一处实现：

```python
# app/services/video_project_service.py
def _iso(value: Optional[datetime]) -> str:
    """Serialise a datetime as ISO-8601 UTC with an explicit ``Z``.

    SQLite round-trips DateTime(timezone=True) as NAIVE UTC, so a bare
    ``isoformat()`` emits "2026-12-03T02:16:54" with no offset and every
    browser then parses it as LOCAL time (audit #2: "上次打开：5小时后").
    A missing value stays "" — never substitute now() (see the original
    docstring: that reported the request time as a creation timestamp).
    """
    if value is None:
        return ""
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
```

同一归一必须覆盖**所有**返回时间戳的出口，否则会退化成"三个字段三种格式"。改造清单（同文件）：`_category_to_record`（`created_at`/`updated_at`）、`_project_to_record`、`_project_to_list_item`（三处 `last_opened_at` 也改用 `_iso`，当前是手写 `.isoformat()`，同样是裸字符串）。`_iso` 保持"空值返回空串"的既有契约不变。

**审计报告里 `#2` 的"注意事项"要求同时回归排序**：`list_projects` 的 `ORDER BY created_at/updated_at` 在 SQLite 内部比较的是存储值（本就是 UTC），传输格式变化**不影响**排序；受影响的只有前端 `创建时间` 排序（若在前端排），因此 A-3 的格式化函数必须返回可比较的毫秒数而非字符串。

#### A-2 打开不写 `updated_at`（修 `#3`）

**根因（已确认）。** `get_project()` 在 `touch_last_opened=True` 时执行 `row.last_opened_at = datetime.now(timezone.utc)`，SQLAlchemy 因此把这行标记为 dirty 并发出 `UPDATE`；`updated_at` 列声明了 `onupdate=func.now()`，**任何** UPDATE 都会触发它。所以"只读浏览"每次都把 `updated_at` 推到当下，列表按 `recent` 排序时浏览过的项目永远顶在最前，编辑器 `最近修改` 每次刷新 +1。

**设计（两处改动，缺一不可）。**

1. **写 `last_opened_at` 时显式把 `updated_at` 钉回原值。** 用 Core `update()` 并显式传值——`onupdate` 只是"调用方没给值时的默认"，显式值优先：

```python
from sqlalchemy import update as sa_update

async def touch_opened(self, db: AsyncSession, user_id: str, project_id: str) -> None:
    """Record 'the user opened this project' WITHOUT touching updated_at.

    `updated_at` has onupdate=func.now(), so a plain ORM attribute write
    fires it and every read-only visit rewrites "last modified" (audit #3:
    02:14:44 → 02:15:10 → 02:15:21 → 02:16:54 with zero edits). Passing
    the column itself back keeps the stored value byte-identical.

    Review R-03: v1 called a `self._load_row(...)` helper that does not
    exist in this module (only list_projects / get_project / _update_project
    / _delete_project do). The lookup is inlined instead.
    """
    proj_uuid = _as_uuid(project_id)
    if proj_uuid is None:
        return
    result = await db.execute(
        sa_update(VideoProject)
        .where(
            VideoProject.id == proj_uuid,
            VideoProject.user_id == user_id,
        )
        .values(
            last_opened_at=datetime.now(timezone.utc),
            updated_at=VideoProject.updated_at,
        )
    )
    # Zero rows = unknown id / other owner: `get_project` has already
    # returned None for that case, so there is nothing left to do here.
    if result.rowcount == 0:
        return
```

**为什么 Core `update()` 而不是 ORM 赋值。** `updated_at=VideoProject.updated_at` 是把**列本身**写回自身，
生成 `SET updated_at = video_projects.updated_at`，存储值逐字节不变；而 `onupdate=func.now()` 只在"调用方未提供该列"
时生效，显式提供即被抑制。这是本设计唯一依赖的 SQLAlchemy 行为，`A-BE-3` 用例即为它的回归。

2. `get_project()` 不再自己写这一列：`touch_last_opened=True` 时改调 `touch_opened()`，随后 `await db.refresh(row)` 再序列化。`touch_last_opened=False` 语义与行为保持不变（内部调用方不受影响）。

**契约说明。** 保留参数名 `touch_last_opened` 是为了不破坏既有调用点；它现在表达的是"记录打开时间"，不再隐含"更新修改时间"。`video_project_router.py:218-235` 的 `GET /{project_id}` 传 `touch_last_opened=True`，无需改动。

**回归前提（审计明确要求）。** 修完后必须确认自动保存仍会触发，否则会从"改了也刷新修改时间"变成"改了不存"。`updated_at` 仍由 `update_project()` 的 `project_data` 写入路径正常推进，WP-A 不动该路径。

#### A-3 前端统一时间格式化（修 `#2` `#14`）

新增 `src/lib/apiTime.ts`，成为**唯一**的时间解析与格式化入口：

```ts
/** Parse an API timestamp. A value without an offset is UTC, never local. */
export function parseApiTimestamp(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const hasOffset = /(?:Z|[+-]\d{2}:?\d{2})$/.test(iso.trim());
  const ms = Date.parse(hasOffset ? iso : `${iso.trim()}Z`);
  return Number.isNaN(ms) ? null : ms;
}
```

`formatRelativeTime()` 迁移到该模块并修正两处语义：

1. **未来不再输出"N 小时后"。** 计算 `diffMs = Date.now() - ts` 后，若 `diffMs < 0`（时钟漂移、写入方时钟超前、服务器时间略快）一律返回 `t.common.relativeTime.justNow`。审计的验收标准原文是"相对时间不出现「后」字"，因此这是硬约束，不是体验优化。
2. **不返回字符串给需要比较的调用方。** 额外导出 `relativeSortValue(iso)` 返回毫秒数（`parseApiTimestamp`)），前端 `创建时间` 排序改用它，避免"排序比较格式化后的字符串"。

另导出 `formatAbsoluteDateTime(iso, locale, t)`：同一自然日 → `今天 HH:mm` / `Today HH:mm`；同年 → `M月D日 HH:mm`；跨年 → `YYYY年M月D日 HH:mm`。编辑器标题旁的 `最近修改` 改用它（`#14`：当前只有 `21:21:12`，无日期，跨天项目无法判断）。

`src/lib/relativeTime.ts` 保留为**转发壳**（`export { formatRelativeTime } from './apiTime'`），因为 `ProjectCard.tsx:6` 等已导入该路径；标记 `@deprecated` 并注明"新代码请用 `@/lib/apiTime`"。**不删除**该文件——删除会让未在本次扫描内的调用点编译失败。

#### A-4 保存态归一（修 `#18`）

当前 `SaveStatus = 'idle' | 'saving' | 'saved' | 'error'`，`idle` 渲染成 `未修改`，与 `已保存` 语义纠缠（"没改过" vs "写过盘"）。审计要求统一为"磁盘与内存一致 / 保存中 / 保存失败"，时间戳另外表达。

**设计（只改渲染，不删状态机）。** `SaveStatusIndicator` 的呈现改为：

| status | 图标 | 文案 key | 说明 |
|---|---|---|---|
| `saving` | `Loader2` 旋转 | `workbench.topBar.saving`（`保存中…`） | 不变 |
| `saved` | `CheckCircle2` | `workbench.topBar.saved`（`已保存`）+ `title` = `savedAt` 模板 | 不变 |
| `idle` | `CheckCircle2` | **`workbench.topBar.saved`** | 磁盘与内存一致即"已保存"，不再出现 `未修改` |
| `error` | `AlertTriangle` | `workbench.topBar.saveError` | 不变 |

即 `idle` 与 `saved` 共用文案与图标，仅 `title` 不同（`idle` 无最后保存时间）。`zh` 字典中 `workbench.topBar.idle`（`i18n.ts:13157` 的 `未修改`）**保留键**但不再被该组件引用——保留是为了不破坏 `EditorTopBar.test.tsx:67-70` 之外的既有断言与翻译键完整性检查，同时在类型里保留字段。不得把 `idle` 的 `zh` 值直接改成 `已保存`：那会让两个键同值，将来想恢复"从未保存"这一状态时无从区分。

---

### 3.2 WP-B：失效选择自愈与列表出口（修 `#1` `#7` `#8` `#9` `#15` `#19` `#20`）

#### B-1 失效 `selectedProjectId` 自动恢复（修 `#1`，P0）

**根因。** `Container.tsx` 只要 `activeTask.selectedProjectId` 有值就渲染 `VideoEditorContainer`；后者拉取失败时只 `setError(loadError)` 并渲染"返回项目列表"。于是：错误页是**终点**而非**过程**；`localStorage['ecliptrix-tasks-state-v1']` 里的失效 id 从不被清除，所以下次启动还会撞同一次。

**设计（区分"项目不存在"与"整体不可用"）。**

1. `VideoEditorContainer` 新增 prop `onProjectUnavailable?: () => void`，并在 `catch` 里判类型：

```ts
} catch (err) {
  const status = err instanceof ApiError ? err.status : 0;
  if (status === 404) {
    // A missing project is NOT an error state: the id in localStorage is
    // stale (deleted elsewhere / migrated DB). Forget it and fall back to
    // the list instead of stranding the user on a dead end (audit #1).
    onUnavailableRef.current?.();
    return;
  }
  const loadError = translationsRef.current.videoProjects.loadError;
  setError(loadError);
  showError(loadError);
}
```

`ApiError` 已带 `status`（`src/lib/api/http-client.ts:46-63`），无需新增错误类型。后端 `GET /{project_id}` 已返回 404（`video_project_router.py:229`）。

2. **回调必须走 ref，不能进依赖数组（评审 R-04）。** `Container.tsx` 传入的是内联箭头
   （现文件 `:149-159` 已是 `onCloseProject={() => …}` 的写法），身份每渲染都变；而取数
   `useEffect`（`VideoEditorContainer.tsx:146-195`）的依赖是 `[projectId, showError, announceHydration]`。
   若把回调加入依赖，`onUpdateTask` → 父组件重渲染 → 新箭头 → effect 重跑 → 再次 fetch，
   在项目不存在时正好构成**无限重取**。文件内已有 `translationsRef` 正是为绕开同类问题而设，
   沿用同一手法：

```ts
const onUnavailableRef = useRef(onProjectUnavailable);
onUnavailableRef.current = onProjectUnavailable;   // every render, cheap
// …and the fetch effect keeps its existing dependency array untouched.
```

3. `Container.tsx` 传入 `onProjectUnavailable={() => onUpdateTask?.(activeTask.id, { selectedProjectId: undefined })}`。这条路径**同时**满足审计的两条验收标准：失效 id 被清除（`onUpdateTask` 会持久化任务状态，即写回 `ecliptrix-tasks-state-v1`），且回落到列表而非错误页。

4. **明确不做**"启动时清空全部本地状态"。审计已警示这会连带丢掉 `scriptGenerationConfig` 等合法偏好。恢复动作只针对 `selectedProjectId` 这一个字段。

5. **404 自愈只对常规来源生效（评审 R-06）。** 当用户正在看"已删除"筛选时，点卡片若照常进入编辑器，
   `GET /{id}` 必 404，自愈逻辑会把选择静默清掉 —— 表现为"点了没反应"。因此：
   - "已删除"筛选下的卡片**不触发** `onOpenProject`，改为显示"恢复"主操作（见 §5.1）；
   - 即 `VideoProjectListView` 在 `showDeleted` 为真时，`ProjectCard` 的点击回调绑定到 `restoreVideoProject`。
   这样 `#1` 的自愈与 `#13` 的恢复互不干扰，两条验收都能成立。

6. 列表页自身的失败才显示错误，并**带重试**（`#1` 的期望 3）：

```ts
type ListState = 'loading' | 'ready' | 'error';
```
`VideoProjectListView` 用 `listState` 取代裸 `loading`；`error` 分支渲染 `t.videoProjects.loadError` + `t.common.retry` 按钮（`onClick={fetchProjects}`）。`fetchProjects` 失败时**保留**上一次 `projects`，不得清空（避免"一次抖动把已有列表清掉"）。

7. `fetchProjects` 的 `catch` 里去掉 `showError` 的重复播报：错误已由页面内联分支表达，toast 只在**手动重试再次失败**时出现。当前代码 `error` 与 toast 双报，是同一事实的两次表达。

#### B-2 删除即撤销 + 软删除（修 `#13`）

**设计选择。** 审计给了三个方案（撤销 toast / 回收站 / 软删除 + 筛选）。采用**软删除**，理由是它同时满足三条验收标准（撤销恢复脚本内容、超期彻底清除、配合 `#1` 处理指向已删项目的失效 id），且不需要改动前端的乐观更新时序。

**数据模型（追加列，非破坏性）。** `video_projects` 新增：

```python
deleted_at = Column(DateTime(timezone=True), nullable=True, index=False)
```

`__table_args__` 追加 `Index("ix_video_projects_user_deleted", "user_id", "deleted_at")`。启动迁移按既有约定在 `app/database.py` 的幂等函数内 `ADD COLUMN "deleted_at" DATETIME`（带 `checkfirst` 语义：先读 `inspector.get_columns` 判断存在性），**绝不** `DROP`。

**保留期。** `PROJECT_TRASH_RETENTION_DAYS = 30`（模块级常量，`app/services/video_project_service.py`）。清理在 `delete_project` 之外单独提供 `purge_expired_trash`。

**触发点（评审 R-07 钉死，不再是二选一）。** `purge_expired_trash(db)` 在 `app/main.py` 的 lifespan 启动钩子里调用**一次**，用独立 session，`try/except` 包住并只记 warning —— 清理失败不得阻塞启动（与 `init_db` 的既有容错取向一致）。HTTP 路径上不做清扫，避免一次请求里做无界删除。这样 `#13` 的"超保留期彻底清除"有唯一、可测的触发点，`B-BE-4` 也能直接调函数断言。

**与既有级联删除的关系（评审 R-02，软删除不得绕过它）。** 现 `delete_project`（`video_project_service.py:477-502`）的编排是三层锁 + 副作用，软删除必须**原样保留前半段、只替换最后一步**：

| 阶段 | 现状 | 软删除后的行为 |
|---|---|---|
| `project_locks` / `deletion_lock` / `project_lock` | 三层锁，防并发改 | **不变** |
| `mark_closing(project_id, True)` | 阻止新任务进入 | **不变**（撤销时 `mark_closing(False)`） |
| `_mark_effects_cancelling` + `effect_render_service.cancel_project` | 取消在跑的特效渲染 | **不变** —— 否则渲染进程会继续往"已删除"项目里写产物 |
| `_delete_project`（物理删行 + pack/封面/frame pack 级联） | 立即执行 | **`delete_project` 不调用**；只置 `deleted_at` |

**`purge_expired_trash` 必须复用 `_delete_project` 的级联**，不能裸 `DELETE FROM video_projects`：

```python
async def purge_expired_trash(self, db: AsyncSession) -> int:
    """Physically remove trash rows past retention, reusing the cascade.

    A bare DELETE would orphan storyboard pack ownership rows, cover rows
    and frame packs (they are cleaned inside `_delete_project`). Retention
    therefore expires into the SAME path a hard delete always used; the
    only thing soft delete bought is the 30-day delay.
    """
    cutoff = datetime.now(timezone.utc) - timedelta(days=PROJECT_TRASH_RETENTION_DAYS)
    rows = (await db.execute(
        select(VideoProject.id).where(
            VideoProject.deleted_at.is_not(None),
            VideoProject.deleted_at < cutoff,
        )
    )).scalars().all()
    purged = 0
    for pid in rows:
        # Reuse the cascade instead of a bare row delete (review R-02).
        if await self._delete_project(db, LOCAL_OWNER_ID, str(pid)):
            purged += 1
    await db.commit()
    return purged
```

`deleted_at` 的比较一律用 UTC aware 值（`_iso` 归一后同一口径）。`purge_expired_trash` 只按 `deleted_at` 筛选，**不**看 `user_id`：本应用只有 `LOCAL_OWNER_ID` 一个owner，`_delete_project` 内部仍会校验归属。

**接口（见 §5）。** `DELETE /api/video-projects/{id}` 改为软删除并返回 `deleted_at`；新增 `POST /api/video-projects/{id}/restore`；`GET /api/video-projects` 默认 `include_deleted=false`，`?include_deleted=true` 供"已删除"筛选用。

**前端。** `handleDeleteProject` 成功后：`fetchProjects()` + `showSuccess` 变体 `t.videoProjects.deletedWithUndo`，其 action 按钮调用 `restoreVideoProject(project.id)` 并再次 `fetchProjects()`。撤销窗口即 toast 存活期（`NotificationContext` 既有能力），不做自定义计时器。破坏色 `rgb(242,72,34)` 与"此操作不可撤销"文案**必须改动**：软删除让这句话变成假话，改为 `t.videoProjects.deleteConfirmSoft`（`删除后 30 天内可从「已删除」恢复`）。审计明确要求"不要回退破坏色"，因此颜色不动，只改措辞。

#### B-3 空列表单一主操作（修 `#7` `#19` `#20`）

**`#7`。** 空状态时 `新建项目` 出现在两处且同级（工具栏 `bg-primary` + 空状态 `bg-primary`）。设计：工具栏按钮在 `projects.length === 0 && !search.trim()` 时降级为 `bg-muted text-foreground`（次要样式），空状态正文下方那颗保持 `bg-primary` 主样式。判据必须用"渲染结果为空"而不是"`total===0`"——搜索零结果时工具栏按钮仍应是主样式（用户正需要新建来走出零结果）。

**`#19`。** 抽出 `src/components/video/projects/ProjectEmptyState.tsx`，内容为：图标 + 标题（`emptyTitle` / `noResults`）+ 说明 + **主按钮**`新建项目` + **次要入口**`从示例项目开始`（`t.videoProjects.startFromSample`，`variant="outline"`）。次要入口的行为：创建项目时写入同一份样板脚本（与 D-1 的"示例内容"同源），成功后直接打开编辑器。这样"AI 生成"这个卖点在空状态可见，而不需要用户先建空项目。

**`#20`。** `ProjectSidebar` 的"分类"区块改为可折叠分组：`<button aria-expanded>` 标题（`分类` + 计数徽标）+ 悬停/聚焦时出现的 `新建分类` 图标按钮；`未分类` 作为分组内**平级筛选项**渲染，与 `全部项目`/`最近打开` 同视觉层级，不再与分组标题并列。分类数为 0 时分组默认收起，但 `新建分类` 在收起状态下仍可达（放在标题行右侧，不放进折叠内容）。这同时修掉 `#17` 里 `新建分类` 只有 `14×14` 的问题（见 C-2）。

#### B-4 搜索清除与无障碍名（修 `#8` `#15`）

搜索框（`VideoProjectListView.tsx:313-330`）三处改动：

1. `aria-label={t.videoProjects.search}`（已有 `search` 键：`Search` / `搜索`），稳定可读，不依赖 placeholder（`#15`）。
2. `search` 非空时在输入框右侧渲染清除按钮：`aria-label={t.videoProjects.clearSearch}`（新增键），`onClick={() => setSearch('')}`，`className` 用 `absolute right-2 ... w-6 h-6`（≥24px，呼应 `#17`），`type="button"`。
3. 零结果空状态追加"清除筛选"按钮（`t.videoProjects.clearFilters`），行为是把 `search` 置空**且**把 `selection` 复位为 `{kind:'all'}`。审计验收明确要求"清空搜索时分类筛选保持用户原选择"，因此输入框内的 ✕ 只清 `search`，两种入口语义分开——这是两个不同粒度，不是重复。

#### B-5 排序控件去重名（修 `#9`）

`recent`（页签）= "按最近打开筛选"，`sortRecent`（下拉）= "按最近打开排序"，`en` 与 `zh` 两个键**同值**（`i18n.ts:5636` / `10341`）。设计：下拉控件加可见前缀，不改页签文案（页签改名会牵连 `headingLabel` 与侧栏选中态）。新增 `t.videoProjects.sortLabel`（`排序` / `Sort`），`<select>` 前置一个 `<span aria-hidden>{sortLabel}：</span>`；同时给 `<select>` 加 `aria-label={t.videoProjects.sortLabel}`，让无障碍名也不含歧义。`sortRecent` 的值改为 `最近打开时间` / `Recently opened time`，与页签 `最近打开` 区分。

---

### 3.3 WP-C：布局遮挡、命中区与窄屏（修 `#4` `#10` `#17`）

#### C-1 开发横幅不得覆盖任务栏（修 `#4`）

**根因（已用几何确认）。** 横幅是 `position: static` 但排在任务栏**之后**的 DOM 位置、且外层是纵向堆叠容器，实测横幅矩形 `0,40,1937,29` 与标签 `8,52,31,32` 相交 17px（占标签高度 53%）。`elementFromPoint` 在 `y=55`/`y=68` 命中横幅、`y=81` 命中标签，故"点中心无反应、键盘 Enter 正常"。

**设计（参与布局，不叠层）。** `page.tsx` 的纵向容器改为"横幅 → 任务栏 → 工作区"的固定顺序，横幅作为**流内**块渲染。

> **评审 R-14 更正。** v1 称 `data-native-inflow` 是"仓库既有约定"——实测 `src/` 与 `desktop/` 现有代码中该属性
> **无任何先例**（`computeOcclusion` / `data-native-occluder` 同样只在 `CLAUDE.md` 文字里出现，代码中未检索到）。
> 因此它是本轮**新增**标记：必须同时登记进 `desktop/main/browserWorkspace` 的遮挡判定白名单，
> 否则"新增一个未知属性"既不起作用、又会让 `R-FE-1` 的棘轮测试无从判断。

> **评审 R-08（P1）更正：`GateNotices` 现在是模块私有符号。** `useGateNotices()` 与 `GateNotices`
> 定义在 `SessionGate.tsx:31-63` 且未导出，`page.tsx` 无法拿到它们"提升到容器里渲染"。同时认证分支当前把
> 横幅包在 `fixed top-10 z-[9999]` 里（`SessionGate.tsx:147-152`）—— 这正是 `#4` 的成因（`fixed` 脱离文档流
> 压到任务栏上）。若 `page.tsx` 再渲染一份，会出现**双横幅**。落地必须：

1. **`SessionGate.tsx` 导出** `GateNotices`（或导出 `useGateNotices` 与组件二者之一），并把
   认证分支（`status.state === 'authenticated'`）里的 `fixed top-10 z-[9999]` 包裹**删除**，改为把
   `notices` 交给 `children` 侧的 `page.tsx` 渲染。**认证态下横幅只在一个地方渲染**：
   `page.tsx` 的流内容器。`PreAuthFrame` 的横幅（booting / 未登录 / blocked）保持原位不动 ——
   那三态没有任务栏，不存在遮挡。
2. `page.tsx` 从 `useGateNotices()`（或从 `SessionGate` 透传的 props）取值，在 `AppTitleBar` **之后**、
   `flex-1` 工作区**之前**渲染横幅。
3. 落地细节：

- 横幅容器：`shrink-0`，不设 `absolute`/`fixed`/负 margin。
- 任务栏容器：`min-h-[48px] shrink-0`。
- 若横幅高度变化（多行文案），布局自动下推，无需硬编码高度；不引入 `--app-notice-h` 变量（避免两处维护同一事实）。
- `data-native-inflow` 加在横幅容器上，并同步登记到主进程遮挡判定白名单（见上方 R-14 注）。

**验收锚点（R-08 的直接回归）。** 认证态 + 存在 notice 时，`document` 中带 `role="status"` 的告警条
**恰为 1 个**；且其 `getBoundingClientRect().bottom <= 任务栏 rect.top`。

#### C-2 命中区下限 24px（修 `#17`）

| 控件 | 位置 | 现状 | 目标 |
|---|---|---|---|
| 任务栏标签 | `VerticalTaskbar.tsx:187` `.taskbar-tab` | `31×32` | `min-w-[40px] min-h-[40px]` |
| 关闭标签按钮 | 同文件 | `20×20` | `24×24` |
| `新建分类` | `ProjectSidebar` | `14×14` | 图标仍 14px，热区 `24×24`（`p-[5px] -m-[5px]`） |
| `项目操作` | `ProjectCard.tsx:91-108` | `24×24` | 保持 ≥24，加断言 |

**硬约束（审计注意事项）：** 扩大热区**不得改变视觉尺寸**，只用 `padding` + 负 `margin`（或伪元素 `::after` 铺满热区），否则任务栏图标会肉眼变粗。`.taskbar-tab` 是 CSS 类（非 Tailwind 原子类），改动落在对应样式表，需同步检查 390px 下 3 个标签 + `新建任务` 是否仍不换行。

#### C-3 窄屏工具栏可达（修 `#10`）

390px 下越界元素：搜索框容器 `x=354 w=256`（右边缘 610）、工具按钮 `x=735`（右边缘 795）。`scrollWidth === innerWidth` 是裁切造成的假象。

**设计。**

1. 工具栏容器由 `flex items-center gap-3 px-6 py-4` 改为 `flex flex-wrap items-center gap-2 sm:gap-3 px-3 sm:px-6 py-3 sm:py-4`（窄屏换行）。
2. 搜索框 `w-64` → `w-full sm:w-64`，外层 `relative` 加 `min-w-0 flex-1 sm:flex-none`（弹性而非固定宽）。
3. 排序控件在 `<640px` 隐藏文字只留图标? **不做。** 审计要求"视觉规则一致"，隐藏控件会制造第二种不可发现的缺失。改为排序控件 `w-full sm:w-auto` 换行到第二行。
4. 验收用 `elementFromPoint` 命中测试（审计已给出方法），不是只读 `scrollWidth`。

**边界声明。** 审计同时指出"桌面产品可以不做移动端适配，但被切掉一半比明确提示更困惑"。本设计选择**修到可达**而非加"请在大屏使用"遮罩，因为 `npm run dev` 的浏览器路径是真实调试面，遮罩会让调试者无法在窄窗口工作。此取舍已记入 §8 风险 R-4。

---

### 3.4 WP-D：空项目语义与时长口径（修 `#5` `#21`）

#### D-1 新项目真空白（修 `#5`，方案 A）

**根因。** `src/components/video/data/mockScriptSegments.ts` 由 `i18n.ts:11986` 的 `defaultContent.scriptSegments` 生成 3 段 12 句样板，作为"初始脚本"进入编辑器状态；同一面板的空状态判定又独立地看"脚本是否为空"，两者不同源，于是"3 个片段 · 12 句"与"还没有脚本。点击「生成初稿」开始创作。"并存。

**设计（采用审计推荐的方案 A）。**

> **评审 R-01 更正（P0）。** v1 写"`mockScriptSegments.ts` 改名为 `sampleScriptSegments.ts` 并删除所有默认注入点"，
> 并在 R-9 要求"`grep mockScriptSegments src/` 必须为空"。这与既有**占位符子系统**冲突：该模块除样板外还导出
> `PLACEHOLDER_SEGMENT_IDS` / `isPlaceholderScript`（`mockScriptSegments.ts:107-123`），是"系统样板 id 集合"的
> 单一来源，被 6 个生产文件 + 2 个测试文件消费。改名等于把一条已验证的判定链整体打散，且与 `#5` 的修复目标
> （"不要默认注入样板"）毫无关系 —— **要删的是注入，不是模块**。因此本轮**保留模块路径与两个导出**，只做第 2、4 步。

1. **保留** `src/components/video/data/mockScriptSegments.ts` 的文件名与全部既有导出（`getMockScriptSegments`、
   `PLACEHOLDER_SEGMENT_IDS`、`isPlaceholderScript`、`mockScriptSegments`）。理由：`isPlaceholderScript` 是
   "这堆片段是不是系统样板"的唯一判据，`narrationSegmentsWrite.ts:25`（写入前判空/样板）、
   `useEditorExportWiring.ts:99`（导出闸门）、`SegmentCardList.tsx:165,266`（样板徽标 + "清空样板"）都依赖它。
2. **删除所有默认注入点**：新建项目路径不得调用它，编辑器初始脚本为 `[]`。当前唯一的注入点是
   `VideoEditingInterface.tsx:2202` 的 `content?.scriptSegments || getMockScriptSegments(locale)` —— 改为
   `content?.scriptSegments ?? []`，`locale` 若因此不再被使用则一并清理该依赖。
   `:2204` 的 `isPlaceholderScript: !content?.scriptSegments` 沿用既有判据即可，不需改动。
3. **同步修一个连带语义**：上一步之后"空脚本"不再等于"样板"。`useEditorExportWiring.ts:99` 的 `hasScript`
   判据保持 `!isPlaceholderScript`，因为 `[]` 时 `isPlaceholderScript([]) === false`（`mockScriptSegments.ts:121`
   的 `segments.length > 0` 前置），导出闸门行为不变 —— 这一点必须在 `D-FE-1` 之外的
   `useEditorExportWiring` 既有测试上回归确认。
4. `ScriptPanel` 头部计数显示 `0 个片段`（不再是 `3 个片段 · 12 句`），空状态只保留一个主操作 `生成初稿`；
   可能与它并列的其它入口降级为次要（`variant="ghost"`）或移入更多菜单。
5. 样板内容改为**用户主动选用**：`ProjectEmptyState` 的"从示例项目开始"（B-3）与编辑器脚本空状态里的
   "载入示例脚本"次要链接。两者都调 `getMockScriptSegments(locale)`（**不新增** `buildSampleScriptSegments`：
   既有函数已按 locale 取值，再加一层包装只会产生第二个来源）。写入的片段**每段带 `origin: 'sample'` 标记**
   （见 §6 数据模型），面板在这些片段上显示 `示例` 徽标并提供"清空样板"（复用 `PLACEHOLDER_SEGMENT_IDS` 判定）。
6. **不做**"顺手把时间轴补上 70s"。审计明确警示：当前 `时长: 0:00.00` / `素材: 0` 是真实状态，补上会掩盖问题。

`i18n.ts` 的 `defaultContent.scriptSegments` 保留（示例功能要用），但**不再作为任何默认值**。`useAIAssistant.ts:61` 对 `documentDefault` 的 `originalContent === defaultContent` 判定不变——那是 markdown 文档，不是脚本片段。

#### D-2 预估时长 vs 实际时长（修 `#21`）

脚本片段标注 `15.0s/25.0s/30.0s`（合计 70s）与时间轴 `时长: 0:00.00` 都用"时长"表达，且无任何区分。

**设计（只改文案与一次提示，不改数值）。**

1. `ScriptPanel` 头部与片段卡的面板级汇总标签改为 `t.videoProjects.estimatedDuration`（`预估时长` / `Est. duration`）；片段卡上的单段标注保持 `15.0s` 不加前缀（空间不足，且父级已说明"预估"）。
2. `TimelinePanel` 的读数标签改为 `t.timeline.actualDuration`（`实际时长` / `Actual`）。
3. 当 `scriptSegments.length > 0` 且时间轴 clip 数为 0 时，在时间轴上方渲染**一次性可关闭**提示条：`t.timeline.scriptNotOnTimeline`（`脚本还没有生成到时间轴`），关闭状态按项目 id 存 `sessionStorage`（键 `ecliptrix-hint-dismissed:<projectId>:script-not-on-timeline`），刷新本项目不再重复弹出，换项目仍会提示。**不用** `localStorage` 持久化——这是会话级引导，不是用户偏好。

---

### 3.5 WP-E：设置可检索与内部术语（修 `#11` `#16`）

#### E-1 设置侧栏搜索（修 `#11`）

`SettingsSidebar.tsx:52-192` 三组 15 项、一次性平铺、无搜索。设计：

1. 侧栏顶部加 `<input type="search" aria-label={t.adminSettings.searchSettings} placeholder={t.adminSettings.searchSettingsPlaceholder}>`，状态 `query` 留在 `SettingsSidebar` 内部（不提升到 `SettingsPage`，因为只影响渲染）。
2. 过滤按 `label + description` 双字段、大小写不敏感的子串匹配；命中项高亮其所属分组，**分组标题在无命中项时整体隐藏**（这是审计"分类可折叠"要求的同源处理）。
3. 零命中时显示 `t.adminSettings.noMatchingSettings` + 清除按钮（与 B-4 同构，不另发明模式）。
4. `Ctrl/Cmd+K` 聚焦搜索框：在侧栏组件上用 `useEffect` 绑 `keydown`，判 `(e.ctrlKey || e.metaKey) && e.key === 'k'` 时 `preventDefault()` 并 `focus()`。**仅当设置中心已挂载时生效**，不在全局注册快捷键（避免与编辑器快捷键冲突——`TimelineToolbar` 已占用 `E`/`M`/`S` 等单键）。
5. **不做**"合并或重命名语义重叠的三项"。审计提出该建议，但它会牵动 `CATEGORY_METADATA` 与 5 处注册点（CLAUDE.md 记录的既有约定），且属于产品命名决策而非缺陷修复。搜索已解决"找不到"这个问题本身。此点记入 §8 R-5。

#### E-2 账号菜单去除内部术语（修 `#16`）

`AccountMenu` 副标题当前直接显示 `gate-disabled`（身份闸门未启用的内部枚举值）。设计：

- 开发态（`gate === 'disabled'`）且非打包构建：显示 `t.auth.gateDisabled.title`（`仅限本机使用` / `Local only`）+ 一个 `DEV` 徽标（`aria-label={t.auth.gateDisabled.devBadge}`）。
- 生产态若仍走到该分支：**不显示该行**（生产态不该出现"闸门未启用"，出现即说明配置异常，由 `SessionGate` 的告警条负责，不在菜单里重复）。
- 顶部横幅（`#4`）与本菜单的关系：横幅说明"为什么没有登录"，菜单说明"当前账号是谁"。两者不重复，因此横幅保留、菜单该行改写而非删除。

---

### 3.6 WP-F：未上线功能、AI 对话空态、i18n 快照（修 `#12` `#22` `#6`）

#### F-1 转场按钮视觉降级（修 `#12`）

`TimelineToolbar.tsx:345-355` 里 `transitions` 已 `disabled: true`，但渲染与可用按钮同级（同样 `w-7 h-7` 实心风格），且无障碍名为 `转场 — 该功能即将推出`。更糟：它与 `特效` 共享快捷键字母 `E`。

**设计。**

1. 工具栏项接口扩展 `badge?: 'soon'`；`transitions` 置 `badge: 'soon'`，渲染为右上角 `8px` 圆点 + `title` 追加 `t.timeline.toolbar.comingSoon`（`即将推出`，键已存在：`i18n.ts:12115`）。
2. 视觉弱化：`disabled && badge === 'soon'` 时 `opacity-40`（现有 `disabled` 只给内部 `<span>` 加 `opacity-50`），并在其左侧插入 `w-px h-5 bg-border` 分隔线，把它与可用工具分开。
3. 快捷键：`transitions` 的 `shortcut` 置空（不再声明 `(E)`），保证 `E` 只落在 `effects` 上。审计验收"按 `E` 触发可用功能"由此满足；`shortcuts.transitionsShortcut` 键保留但不再渲染。
4. **不移除按钮**：审计允许"若确实近期上线，保留入口但必须视觉上可区分"，降级已满足；移除会让已习惯位置的用户找不到。

#### F-2 AI 对话空状态单主操作（修 `#22`）

当前四个"开聊"入口：侧栏 `开始新对话`、主区 `开始对话`（措辞还不一致）、`创意助手`、`知识助手`。

**设计。**

1. 侧栏 `ConversationList.tsx`：无会话时只显示 `暂无对话`，**移除**侧栏内的 `开始新对话` 按钮。
2. 主区（`ChatInterface.tsx` 空态）：唯一主按钮 `开始新对话`（`bg-primary`），删除 `开始对话` 这第二种措辞。
3. 两张预设卡片保留但降级：`variant="outline"`、无 `bg-primary`，标题上方加分组小标题 `t.chat.startFrom`（`从这里开始` / `Start from`）。
4. 点击预设卡片：直接创建会话**并把该预设的提示词填入输入框**（审计验收原文），不自动发送——自动发送会消耗额度且用户无法先改。

#### F-3 i18n 文案快照（修 `#6`）

**根因。** 字典两个键都已存在且正确（`en` 5697 / `zh` 10402 同路径 `tools.videoProjects.loadError`），但 `showError(t.videoProjects.loadError)` 在**触发时**把字符串求值并存入通知队列，之后切语言不会再算一遍。

**设计（存 key，不存字符串）。** `NotificationContext` 的 message 类型扩展为：

```ts
export type LocalizedText =
  | string
  | { i18nKey: string; params?: Record<string, string | number> };
```

- 渲染端（toast 组件）在每次 render 时用当前 `locale` 从 `t` 解析 `i18nKey` 取文案；`params` 做 `{name}` 模板替换（复用 `VideoProjectListView` 已有的 `split('{name}').join(name)` 约定）。
- 兼容策略：`string` 分支原样渲染，因此**不要求**本次一次性改完所有调用点。新增调用点必须传 `{i18nKey}`；本次改动范围内（`VideoProjectListView`、`VideoEditorContainer`、`AccountMenu`）全部改为传 key。
- `i18nKey` 的解析用既有 `t` 对象路径取值的辅助函数（若仓库无此工具，则在 `src/lib/i18n.ts` 旁新增 `resolveI18nKey(t, key)`，用 `key.split('.')` 逐级下钻，缺失时返回 key 本身并 `console.warn` 一次）。**不引入** i18next 之类的依赖。
- 审计注意事项要求"不要靠切换语言时整页 reload"——本方案不 reload，编辑器未保存改动不受影响。

> **评审 R-09（P1）更正：去重会因对象身份而失效。** 现 `showNotification` 用
> `prev.find(t => t.message === message && t.type === type)` 去重（`NotificationContext.tsx:44-48`）。
> `message` 改成对象后是**按引用比较**，而每次调用都新建字面量 → 去重永久失效，
> 同一错误在连续失败时会连发多条 toast（`#6`/`#1` 的复现场景正好会连发）。
> 必须引入一个稳定比较键：

```ts
/** Identity used for de-duplication. Strings compare by value; localized
 *  objects compare by (i18nKey + serialised params), which is stable across
 *  renders even though the object literal is not. */
function notificationKey(message: LocalizedText): string {
  if (typeof message === 'string') return `s:${message}`;
  const params = message.params
    ? JSON.stringify(Object.entries(message.params).sort())
    : '';
  return `k:${message.i18nKey}|${params}`;
}
// …and than find(t => notificationKey(t.message) === notificationKey(message) && t.type === type)
```

**同一处必须同步的三个类型**（否则 `type-check` 会逐个报错，或悄悄留下字符串快照）：

| 位置 | 现状 | 改为 |
|---|---|---|
| `NotificationContext.tsx` | `showNotification/showSuccess/showError/showInfo/showWarning: (message: string, …)` | `LocalizedText` |
| `NotificationContext.tsx` 的 `showConfirm` | `message: string` + `options.confirmLabel/cancelLabel?: string` | `message: LocalizedText`，两个 label 也改 `LocalizedText`（撤销按钮文案要跟着切语言） |
| `ToastItem`（`ui/ToastContainer.tsx:6-16`）与 `Toast`（`ui/Toast.tsx`） | `message: string`、`confirmLabel?: string` | `LocalizedText`，并在 `Toast` 的 render 内解析 |

`Toast.tsx` 已经 `useLocale()`（`Toast.tsx:22`），所以解析放在它内部即可 —— 它每次 render 都拿当前 `t`，
这正是"切语言后 toast 文案跟着变"所要求的时机，无需订阅额外事件。

审计同时指出同类风险面（保存状态、任务中心等存了字符串快照的组件）。本设计的 `LocalizedText` 是**全局可用**的机制，`SaveStatusIndicator` 已通过 `t.workbench.topBar` 实时取值（本就安全），因此在 §9 验收里列为回归项而非改造项。

---

## 4. 文件 / 模块变更计划

### 前端（`src/`）

| 文件 | 动作 | 意图 |
|---|---|---|
| `src/lib/apiTime.ts` | 新增 | 唯一的时间解析/相对/绝对格式化入口，未来时间兜底为"刚刚" |
| `src/lib/relativeTime.ts` | 改 | 降级为 `apiTime` 的转发壳，`@deprecated` |
| `src/lib/__tests__/apiTime.test.ts` | 新增 | UTC 解析、时区偏移、未来时间、跨天/跨年格式化 |
| `src/components/Container.tsx` | 改 | 传 `onProjectUnavailable`，清除失效 `selectedProjectId` |
| `src/components/video/projects/VideoEditorContainer.tsx` | 改 | 404 → 恢复流程；其余错误 → 错误页 + 重试 |
| `src/components/video/projects/VideoProjectListView.tsx` | 改 | `listState` 三态 + 重试；搜索 `aria-label` 与清除；排序前缀；空态主按钮降级；软删除 + 撤销 toast；已删除筛选 |
| `src/components/video/projects/ProjectEmptyState.tsx` | 新增 | 空状态单一主操作 + 示例次要入口（`#7` `#19`） |
| `src/components/video/projects/ProjectSidebar.tsx` | 改 | 分类改折叠分组、`未分类` 降为平级筛选项、`新建分类` 热区 24px（`#20` `#17`） |
| `src/components/video/projects/ProjectCard.tsx` | 改 | 时间改用 `apiTime`；`项目操作` 命中区断言 ≥24（`#2` `#17`） |
| `src/components/video/projects/index.ts` | 改 | 导出 `ProjectEmptyState` |
| `src/components/video/projects/__tests__/*` | 改/增 | 失效 id 恢复、零结果清除、空态单按钮、时间格式化 |
| `src/components/video/workbench/SaveStatusIndicator.tsx` | 改 | `idle` 渲染为 `已保存`（`#18`） |
| `src/components/video/workbench/__tests__/EditorTopBar.test.tsx` | 改 | 补 `idle → 已保存` 断言 |
| `src/components/video/data/mockScriptSegments.ts` | **保留不改名** | 仅作为样板与占位符判定的单一来源（评审 R-01：不改名、不删导出） |
| `src/components/video/VideoEditingInterface.tsx` | 改 | **删除默认注入**：`:2202` 的 `\|\| getMockScriptSegments(locale)` → `?? []`（`#5`，评审 R-01） |
| `src/components/video/workbench/useEditorExportWiring.ts` | 查（预期不改） | 复核 `:99` 的 `hasScript = !isPlaceholderScript` 在空脚本下行为不变（评审 R-01 第 3 步） |
| `src/components/video/hooks/useSegmentLinks.ts` | 查（预期不改） | 依赖 `isPlaceholderScript` 判定样板，模块名保留后无需改动 |
| `src/components/video/utils/narrationSegmentsWrite.ts` | 查（预期不改） | `:25` 用 `isPlaceholderScript` 判空/样板，行为随 D-1 变化但逻辑不需改 |
| `src/components/video/components/SegmentCard/SegmentCardList.tsx` | 改 | `:266` 的"清空样板"复用既有判定；补 `示例` 徽标（`#5`） |
| `src/components/video/data/index.ts` | 查（预期不改） | 导出名不变，无需改（评审 R-01） |
| `src/components/video/data/__tests__/isPlaceholderScript.test.ts` | 查（预期不改） | 占位符判定测试，保留即回归 |
| `src/components/video/utils/__tests__/narrationSegmentsWrite.test.ts` | 查（预期不改） | 同上 |
| `src/components/video/ScriptPanel.tsx` | 改 | 空项目 `0 个片段`；`预估时长` 标签；`示例` 徽标 + 清空样板（`#5` `#21`） |
| `src/components/video/timeline/TimelineToolbar.tsx` | 改 | 转场降级 + `soon` 徽标 + 移除 `E` 冲突；**清空 shortcut 时删除快捷键表项而非置空**（R-20） |
| `src/components/video/timeline/TimelinePanel.tsx` | 改 | `实际时长` 标签 + 脚本未上轴提示（`#21`） |
| `src/components/VerticalTaskbar.tsx` | 改 | 标签 ≥40×40、关闭按钮 ≥24×24（`#4` `#17`） |
| `src/styles/globals.css` | 改 | `.taskbar-tab`（`:416-435`）热区扩容，视觉尺寸不变（`#17`；C-2 已注明这是 CSS 类而非原子类） |
| `src/components/auth/SessionGate.tsx` | 改 | 导出 `GateNotices`；**删除认证分支的 `fixed top-10 z-[9999]` 包裹**（评审 R-08） |
| `src/components/auth/AccountMenu.tsx` | 改 | `gate-disabled` → `仅限本机使用` + `DEV` 徽标，文案走 `i18nKey`（`#16` `#6`） |
| `src/app/page.tsx` | 改 | 纵向布局：标题栏 → 横幅（流内）→ 任务栏 → 工作区（`#4`，评审 R-08） |
| `src/app/api/video-projects/[projectId]/restore/route.ts` | **新增** | `createPassthroughRoute` 转发 `POST`（评审 R-05 附注） |
| `src/components/settings/SettingsSidebar.tsx` | 改 | 搜索框 + 过滤 + `Ctrl/Cmd+K` + 零命中清除（`#11`） |
| `src/components/settings/SettingsPage.tsx` | 改 | 传递/容纳侧栏搜索（若需选中态联动） |
| `src/components/settings/__tests__/SettingsSidebar.test.tsx` | 新增 | 过滤按名称与描述、空组隐藏、快捷键聚焦 |
| `src/components/chat/ConversationList.tsx` | 改 | 空会话只显示 `暂无对话`（`#22`） |
| `src/components/chat/ChatInterface.tsx` | 改 | 单主操作 + 预设卡片降级 + 填词不发送（`#22`） |
| `src/contexts/NotificationContext.tsx` | 改 | `LocalizedText`、**稳定去重键**（评审 R-09）、`i18nKey` 解析、撤销 action 支持（`#6` `#13`） |
| `src/components/ui/ToastContainer.tsx` | 改 | `ToastItem.message` / `confirmAction.*` 改 `LocalizedText`（评审 R-09） |
| `src/components/ui/Toast.tsx` | 改 | 在 render 内解析 `LocalizedText`（已具备 `useLocale()`） |
| `src/lib/i18n.ts` | 改 | 新增/调整键（见下），`en`/`zh` 与 `Translations` 接口三处同步 |
| `src/types/index.ts` | 改 | `VideoProjectListItem` / `VideoProject` 增 `deleted_at`；`ScriptSegment` 增 `origin?: 'user' \| 'sample'` |

**`i18n.ts` 新增键必须先查同名（评审 R-13）。** 实测 `clearSearch` 与 `estimatedDuration` 在字典中**已存在同名键**
（`sortRecent`/`recent` 亦同值，见 B-5）。因此 §4 原文的"新增"改为"**先查后定**"：
`clearSearch` / `estimatedDuration` 若语义匹配则**复用**，只在语义不同（例如 `estimatedDuration` 属于 `timeline`
命名空间而非 `videoProjects`）时才在目标命名空间新建，**禁止**在同一对象字面量里出现重复键（`tsc` 对重复键报错，
但 `en`/`zh` 两个字面量可能各自不同步，容易出现只在一侧重复）。逐键处置：

| 键 | 处置 |
|---|---|
| `clearSearch` | 已存在 → 复用（确认在 `videoProjects` 命名空间下） |
| `estimatedDuration` | 已存在 → 复用；`actualDuration` 需新增到 `timeline` 命名空间 |
| `clearFilters` / `sortLabel` / `startFromSample` / `scriptNotOnTimeline` / `searchSettings` / `noMatchingSettings` / `deletedWithUndo` / `trashFilter` / `deleteConfirmSoft` / `startFrom` / `devBadge` / `actualDuration` | 新增，`en`/`zh`/`Translations` 三处同步 |
| `retry` | 已存在（`common.retry`）→ 复用，不新增 |
| `sortRecent` | 改值（`Recently opened time` / `最近打开时间`），见 B-5 |
| `comingSoon` | 已存在（`i18n.ts:12115`）→ 复用（F-1 已注明） |
| `workbench.topBar.idle` | **保留键不改值**（A-4 已说明；`zh` 仍为 `未修改`） |

### 后端（`backend-services/basic-service/`）

| 文件 | 动作 | 意图 |
|---|---|---|
| `app/services/video_project_service.py` | 改 | `_iso()` 输出 UTC+`Z`；`touch_opened()` 不写 `updated_at`；软删除 + `restore` + `purge_expired_trash` |
| `app/models/db_models.py` | 改 | `VideoProject.deleted_at` 列 + `ix_..._user_deleted` 索引 |
| `app/models/video_project_models.py` | 改 | 记录/列表项增 `deleted_at`；`RestoreVideoProjectResponse` |
| `app/routers/video_project_router.py` | 改 | `DELETE` 软删除响应；新增 `POST /{id}/restore`；`GET` 支持 `include_deleted` |
| `app/database.py` | 改 | 幂等 `ADD COLUMN deleted_at`（只增不删） |
| `tests/test_video_projects_audit_261202.py` | 新增 | `_iso` 带 `Z`、打开不写 `updated_at`、软删除/恢复/超期清理、404 契约 |

---

## 5. 接口设计

### 5.1 `GET /api/video-projects`

| 项 | 值 |
|---|---|
| 查询参数 | `category_id?`、`search?`、`sort=recent\|created\|name`、`limit`、`offset`、**新增 `include_deleted=false`** |
| 响应 | `{success, message, timestamp, data:{items[], total, limit, offset}}`（`BaseResponse` 不变） |
| `items[]` 每条 | `{id, name, description, category_id, cover_url, created_at, updated_at, last_opened_at, deleted_at}`，时间戳**全部**形如 `2026-12-02T21:16:54Z` |
| 语义 | 默认 `WHERE deleted_at IS NULL`；`include_deleted=true` 时返回全部，供"已删除"筛选 |

### 5.2 `GET /api/video-projects/{project_id}`

| 项 | 值 |
|---|---|
| 200 | `VideoProjectRecord`，**不再**写入 `updated_at`；仅推进 `last_opened_at` |
| 404 | 前端据此走 `#1` 自愈 |
| 404 的 `error_code` | **现状 `HTTP_404`，本轮改为显式 `PROJECT_NOT_FOUND`**（见下） |
| 软删行 | 默认 404（等价于不存在）；`?include_deleted=true` 时返回记录（仅供"已删除"筛选取元信息，前端不据此进编辑器） |

**关于 `error_code`（评审 R-05）。** v1 直接承诺 `error_code:"PROJECT_NOT_FOUND"`，但当前
`get_video_project` 抛的是裸 `HTTPException(404, detail="Project not found")`，而全局处理把
所有 `HTTPException` 归一成 `error_code=f"HTTP_{exc.status_code}"`（`app/main.py:465,497`），
实际返回的是 `HTTP_404`。断言 `error_code == "PROJECT_NOT_FOUND"` 的 `B-BE-5` 会红。两条路只能选一条：

- **采用**：路由改抛 `ErrorResponse` 形状的显式错误（把 `detail` 换成
  `{"error_code": "PROJECT_NOT_FOUND", "message": ...}`），并让全局处理识别 dict 形式的
  `detail` 里的 `error_code`（仓库已有先例：`frame_pack_router.py:325,517`、
  `media_proxy_router.py:82` 都是这么传的）。**这是本轮选定的做法**，因为它让前端能按码分支，
  而不是靠字符串 `detail` 匹配。
- 不采用：保留 `HTTP_404`，把 `B-BE-5` 的断言改成 `HTTP_404`。仅当不敢动全局异常处理时用。

前端 `B-1` 只判 `status === 404`，两条路都不受影响 —— `error_code` 是给测试与排障用的，不是控制流。

### 5.3 `DELETE /api/video-projects/{project_id}`（语义变更：软删除）

| 项 | 值 |
|---|---|
| 200 | `{success:true, data:{id, deleted_at, purge_after}}`，`purge_after = deleted_at + 30d` |
| 404 | 项目不存在 |
| 副作用 | 取消在跑的效应渲染（既有 `_mark_effects_cancelling` + `cancel_project`，见 §3.2 B-2 表）；**不**删除磁盘素材、**不**删除 `project_data`、**不**触发 pack/封面级联（撤销必须能连脚本一起恢复） |
| 重复删除 | **幂等 200（评审 R-11）**：对已软删行再次 `DELETE` 返回同一 `deleted_at` 与 `purge_after`，不改写时间戳、不 404 |

幂等的理由：撤销 toast 的 action 可能被连点两次，或"删除 → 撤销 → 再删除"产生同一 id 的第二次调用；
若第二次返回 404，前端会把"我已经删了"报成错误。**不**刷新 `deleted_at` 同样重要 —— 否则连点会把
30 天保留期往后推，`B-BE-4` 的清理断言也会随之不稳定。

### 5.4 `POST /api/video-projects/{project_id}/restore`（新增）

| 项 | 值 |
|---|---|
| 200 | `{success:true, data: VideoProjectRecord}`，`deleted_at` 置 `null` |
| 404 | 不存在 |
| 409 | `PROJECT_TRASH_EXPIRED`：`deleted_at` 已超保留期（不可恢复），提示用户不可撤销 |
| 幂等 | 对未删除（`deleted_at is null`）的项目调用 → 200 且不变（撤销按钮的重复点击不报错） |

### 5.5 保留不变的契约

分类相关 4 个端点、缩略图端点、`POST /api/video-projects` 请求体均不改。`BaseResponse`/`ErrorResponse` 形状不变（CLAUDE.md 的既有约定）。Next BFF 层 `src/app/api/video-projects/**` 为后端代理模式 —— 实测 `[projectId]/route.ts` 是 `createPassthroughRoute`（三行），因此**新增的 `/restore` 子路径需要新建一个 `[projectId]/restore/route.ts`**（同样用 `createPassthroughRoute` 转发 `POST`），`include_deleted` 查询参数随既有通配直接透传无需改动。`src/lib/api/videoProjects.ts` 增 `restoreVideoProject()` 与 `listVideoProjects({includeDeleted})`。

**封面时间戳仍是裸格式（评审 R-12）。** `video_cover_service.py:43` 另有一个同样 `isoformat()` 的 `_iso`，
本轮按 R-3 不扩大范围。因此封面相关接口返回的时间戳**不带 `Z`**。前端约束：这些字段**不得**直接喂给
`parseApiTimestamp`/`formatRelativeTime`（会被当 UTC，产生 5 小时级偏差），只用于非时间展示或原样透传。
若将来要统一，属于独立的跨服务时间口径条目，不在本轮。

---

## 6. 数据模型

### 6.1 `video_projects`（SQLite，增量演进）

| 列 | 类型 | 变化 | 说明 |
|---|---|---|---|
| `id` | UUID PK | — | |
| `user_id` | VARCHAR(36) | — | 恒为 `LOCAL_OWNER_ID` |
| `category_id` | UUID NULL | — | |
| `name` | VARCHAR(200) | — | |
| `description` | TEXT NULL | — | |
| `cover_url` | VARCHAR(1000) NULL | — | |
| `project_data` | JSON NULL | — | 完整 `VideoEditingTaskContent` |
| `created_at` | DATETIME | — | 语义收紧：只在创建时写 |
| `updated_at` | DATETIME (`onupdate=now`) | 语义收紧 | **只在 `project_data` 等实质字段变化时推进**；打开动作不再触发 |
| `last_opened_at` | DATETIME NULL | 语义保持 | 唯一表达"上次打开" |
| `deleted_at` | DATETIME NULL | **新增** | 非空即软删除；`purge_expired_trash` 据此清理 |

索引：既有三条不变，新增 `ix_video_projects_user_deleted (user_id, deleted_at)`。

迁移：`app/database.py` 的幂等函数内，`inspector.get_columns` 判不存在后 `ALTER TABLE "video_projects" ADD COLUMN deleted_at DATETIME`。**不得**出现 `DROP`/`ALTER ... DROP`（CLAUDE.md 明令）。

### 6.2 内存形状（前端）

```ts
// 一个事实一个字段：打开用 last_opened_at，修改用 updated_at
interface VideoProjectListItem {
  id: string;
  name: string;
  description?: string | null;
  category_id?: string | null;
  cover_url?: string | null;
  created_at: string;        // ISO-8601 UTC，带 Z
  updated_at: string;
  last_opened_at?: string | null;
  deleted_at?: string | null; // 新增
}

// 示例内容必须可识别，否则用户无法判断"这是不是我自己写的"
interface ScriptSegment {
  // …既有字段
  origin?: 'user' | 'sample';
}
```

### 6.3 会话级提示状态（`sessionStorage`，非持久偏好）

| 键 | 值 | 用途 |
|---|---|---|
| `ecliptrix-hint-dismissed:<projectId>:script-not-on-timeline` | `"1"` | `#21` 引导条只提示一次 |

不用 `localStorage`：这是会话级引导，不是用户偏好；也不用后端表：为一次提示建表不值。

---

## 7. 测试与验收标准

### 7.1 后端（pytest，`tests/test_video_projects_audit_261202.py`）

| ID | 用例 | 断言 |
|---|---|---|
| A-BE-1 | `_iso` 归一 | `_iso(datetime(2026,12,2,21,16,54))` 与 `_iso(datetime(...,tzinfo=utc))` 均以 `Z` 结尾且相等 |
| A-BE-2 | 时间戳全出口 | `_project_to_record`/`_project_to_list_item`/`_category_to_record` 的每个非空时间戳 `endswith("Z")` |
| A-BE-3 | **打开不写 `updated_at`** | 建项目 → `get_project(touch_last_opened=True)` ×3 → `updated_at` 三次均等 |
| A-BE-4 | 保存仍推进 | 上述之后再 `update_project(project_data=…)` → `updated_at` 严格增大且**只增大一次** |
| A-BE-5 | `last_opened_at` 仍推进 | 三次打开后 `last_opened_at` 单调不减 |
| B-BE-1 | 软删除 | `DELETE` 后默认列表不含该项，`include_deleted=true` 含且 `deleted_at` 非空 |
| B-BE-2 | 撤销恢复 | `restore` 后 `project_data` 与原值逐字段相等、`deleted_at is None` |
| B-BE-3 | 超期不可恢复 | 把 `deleted_at` 改到 31 天前 → `restore` 返回 409 `PROJECT_TRASH_EXPIRED` |
| B-BE-4 | 清理 | `purge_expired_trash` 只删超期行，30 天内的保留 |
| B-BE-5 | 404 契约 | `GET` 不存在 id → 404 且 `error_code == "PROJECT_NOT_FOUND"`（**前提**：按 §5.2 采用显式 `error_code` 路线；若保留现状则断言 `HTTP_404`，见评审 R-05。二者只能选一，测试注释须写明选了哪条） |
| B-BE-6 | **软删除不跳过级联**（评审 R-02） | 有在跑特效渲染的项目被软删后，该渲染任务状态为 `cancelling`/`cancelled`（`_mark_effects_cancelling` 已执行）；而 storyboard pack ownership 行与封面行**仍然存在**（撤销的前提） |
| B-BE-7 | **清理复用级联**（评审 R-02） | `deleted_at` 改到 31 天前 → `purge_expired_trash` → 项目行消失**且**其 pack ownership 行与封面行同时消失（证明走的是 `_delete_project` 而非裸删） |
| B-BE-8 | **幂等删除/恢复**（评审 R-11） | 连续两次 `DELETE` → 第二次 200 且 `deleted_at` 与第一次**完全相同**；对未删项目调 `restore` → 200 不报错 |
| B-BE-9 | **`touch_opened` 未知 id 不报错**（评审 R-03） | `touch_opened(db, user_id, <随机 uuid>)` → 无异常、`rowcount == 0`；`touch_opened` 对非法 uuid 字符串直接返回 |
| A-BE-6 | 排序不受影响 | `created` 排序结果与改造前一致（同一夹具） |

### 7.2 前端（vitest）

| ID | 用例 | 断言 |
|---|---|---|
| A-FE-1 | UTC 解析 | `parseApiTimestamp('2026-12-03T02:16:54')` 在 `TZ=America/New_York` 下等于 `Date.parse('2026-12-03T02:16:54Z')` |
| A-FE-2 | 未来兜底 | 把系统时间 mock 到 21:19，`formatRelativeTime('2026-12-03T02:16:54Z')`… 换成 `+5h` 的未来值 → 输出 `刚刚`，且**不含** `后`/`later` |
| A-FE-3 | 绝对时间 | 今天 → `今天 21:21`；去年 → 含年份 |
| B-FE-1 | **失效 id 自愈** | `VideoEditorContainer` 的 fetch reject `new ApiError(404,…)` → 调用 `onProjectUnavailable`，**不**渲染 `加载项目失败` |
| B-FE-2 | 列表 500 有重试 | reject 500 → 渲染 `加载项目失败` + `重试`，点击触发第二次 fetch |
| B-FE-3 | 零结果可清除 | 搜索 `zzzz` → 存在可点击清除；点击后 `search === ''` 且分类 `selection` 不变 |
| B-FE-4 | 空态单主按钮 | `projects=[]` 时页面内 `新建项目` 的 `bg-primary` 元素恰为 1 个 |
| B-FE-5 | 撤销 | 删除 → toast 有 `撤销` → 点击调用 `restoreVideoProject(id)` 并 refetch |
| C-FE-1 | 命中测试 | 横幅可见时对标签几何中心 `elementFromPoint` 返回值满足 `tab.contains(el)` |
| C-FE-2 | 命中区 | 四个控件 `getBoundingClientRect()` 宽高均 ≥24 |
| C-FE-3 | 窄屏无越界 | 视口 390 时所有可见控件 `rect.right ≤ innerWidth`，且点击搜索框中心使其 `document.activeElement` 为该 input |
| D-FE-1 | 空项目 | 新建后 `0 个片段`，且**不存在**"还没有脚本"与片段列表并存 |
| D-FE-2 | 示例可识别 | 载入示例后每段 `origin === 'sample'` 且渲染 `示例` 徽标 |
| D-FE-3 | 时长口径 | 脚本非空且时间轴空 → 出现一次提示，关闭后同项目不再出现 |
| E-FE-1 | 设置搜索 | 输入 `声音` 过滤到 TTS 项；无命中显示清除 |
| E-FE-2 | `Ctrl+K` | 按 `Ctrl+K` 后 `document.activeElement` 为设置搜索框 |
| E-FE-3 | 无内部术语 | 账号菜单文本不含 `gate-disabled` |
| F-FE-1 | 转场降级 | `转场` 仍 `disabled`，带 `即将推出` 徽标，且其 `aria-label` 不含 `(E)` |
| F-FE-2 | 单开聊按钮 | 空态主按钮恰 1 个；点预设卡片后输入框含该预设提示词且**未**发送 |
| F-FE-3 | **语言快照** | 英文渲染错误 toast → 切 `中文` → toast 文本变 `加载项目失败`；且编辑器未保存改动仍在 |
| R-FE-1 | 遮挡棘轮 | `src/components/browser/__tests__` 的已知遮挡清单**不增长**（新增浮层必须带 `role` 或 `data-native-occluder`） |

### 7.3 审计原文验收标准逐条对齐

| 审计编号 | 本文档落点 | 审计验收标准 |
|---|---|---|
| `#1` | B-1 | 失效 id → 渲染列表且无"加载项目失败"；`localStorage` 中该字段被清除；列表 500 显示错误 + 可点击"重试" |
| `#2` | A-1 A-3 | 3 分钟前（UTC）显示"3分钟前"；任意时区不出现"后"；列表与编辑器指向同一时刻 |
| `#3` | A-2 | 连续打开刷新 3 次 `updated_at` 不变；改动后恰好更新一次；浏览过的项目不跳到首位 |
| `#4` | C-1 | 点标签几何中心能切换；`elementFromPoint` 属于标签子树；390px 仍可切换 |
| `#5` | D-1 | 不出现与"还没有脚本"并存的片段列表；`0 个片段` + 唯一主操作 |
| `#6` | F-3 | 切语言后提示变新语言；`已保存`→`Saved`；未保存改动不丢失 |
| `#7` | B-3 | 空列表主按钮恰 1 个；非空时工具栏存在主按钮 |
| `#8` | B-4 | 零结果有清除入口；点击后恢复全部；分类筛选保持 |
| `#9` | B-5 | 不出现两个语义不同的同名字符串并排；选中项仍可识别 |
| `#10` | C-3 | 390px 下所有控件 `right ≤ innerWidth`；点搜索框中心可聚焦；≥1280px 布局不变 |
| `#11` | E-1 | 输入"声音"过滤到相关分类；Tab 顺序与视觉顺序一致 |
| `#12` | F-1 | 转场 `disabled` 或带"即将推出"且视觉弱于相邻；按 `E` 触发可用功能 |
| `#13` | B-2 | 撤销期内点"撤销"→ 项目连同脚本恢复；超保留期 → 彻底清除 |
| `#14` | A-3 | 编辑器显示带日期的绝对时间；两处指向同一时刻 |
| `#15` | B-4 | 聚焦搜索框无障碍名非空且不依赖 placeholder |
| `#16` | E-2 | 菜单不出现 `gate-disabled`；开发态以明确措辞出现 |
| `#17` | C-2 | 各控件宽高 ≥24；边缘 2px 内仍触发 |
| `#18` | A-4 | 未编辑项目显示 `已保存`；保存完成显示 `已保存` + 时间 |
| `#19` | B-3 | 空态存在"AI 生成/示例"次要入口；点击进入可用内容 |
| `#20` | B-3 | `分类` 作为分组标题只出现一次；无分类时收起且 `新建分类` 可达 |
| `#21` | D-2 | 两处时长措辞可区分"预估/实际"；时间轴空而脚本非空时出现一次可关闭提示 |
| `#22` | F-2 | 开聊主按钮恰 1 个；点预设卡片创建会话并填词 |

### 7.4 回归门（必须全绿才算完成）

```bash
npm run type-check
npm run lint
npx vitest run src/lib src/components/video/projects src/components/settings src/components/chat src/components/video/timeline
npx vitest run src/components/auth src/components/video/data src/components/video/utils
cd backend-services/basic-service && pytest tests/test_video_projects_audit_261202.py tests/ -k "video_project" -v
npm run test:browser          # 确认遮挡棘轮与浏览器工作台未受影响
```

第二行 `vitest run` 是本轮评审新增（R-18）：`SessionGate` 被 C-1 改动、`mockScriptSegments` 的占位符判定被 D-1 改变语义，这两处的既有测试必须在回归门内，否则"改了却没人跑"。

`i18n.ts` 双语言三处同步（`Translations` 接口、`en`、`zh`）由 `type-check` 兜底：任一新增键漏写会直接编译失败。但**重复键**`tsc` 只在同一字面量内报错（TS1117），若 `en` 有而 `zh` 漏（或反之）不会报错 —— 该风险由 `E-FE-1`/`F-FE-3` 的双语渲染断言覆盖。

---

## 8. 风险与缓解

| ID | 风险 | 影响 | 缓解 |
|---|---|---|---|
| R-1 | 软删除引入后，**任一**未加 `deleted_at IS NULL` 的查询都会把已删项目露出来 | 高（数据泄露给用户视觉） | 过滤集中在 `VideoProjectService` 的私有查询构造器；新增 pytest 用例 `B-BE-1` 覆盖默认列表、`include_deleted`、按 id 取、分类计数四处；分类计数显式排除已删除 |
| R-2 | `updated_at` 语义收紧后，"最近修改"依赖它的排序/显示可能与旧数据不一致 | 中 | `A-BE-6` 用同一夹具比对排序；旧数据只体现为"历史上被打开过"，不做数据修复（无可靠来源区分） |
| R-3 | `_iso` 加 `Z` 改变传输格式，任何**其它**服务也有自己的 `_iso`，可能出现两种格式并存 | 中 | 本次只改 `video_project_service`；§7.1 `A-BE-2` 断言该服务全出口；其它服务的同类问题另立条目（不在本轮扩大范围） |
| R-4 | 窄屏改造（C-3）与桌面产品定位冲突 | 低 | 只在 `<640px` 生效，`≥1280px` 布局不变（`#10` 验收第三条即此）；取舍理由写入本节而非隐藏 |
| R-5 | 设置分类不重命名/合并（`#11` 建议项未做） | 低 | 搜索解决了"找不到"；重命名牵动 `CATEGORY_METADATA` 与 5 处注册点，属产品决策，另立条目 |
| R-6 | 撤流转场/保留入口可能被误认为可用 | 低 | `soon` 徽标 + `opacity-40` + 分隔线 + 无快捷键，四重区分；`F-FE-1` 断言 |
| R-7 | 横幅改流内布局可能触发遮挡棘轮测试失败 | 中 | 横幅用 `data-native-inflow`（**本轮新增标记，非既有约定**，见评审 R-14），且需同步登记到主进程遮挡白名单；不改 `computeOcclusion` 的判定逻辑；`R-FE-1` 要求清单不增长 |
| R-8 | `NotificationContext` 类型扩展波及大量调用点 | 中 | 联合类型保留 `string` 分支，只强制新调用点传 key；本次仅改 3 个调用点，其余编译通过即安全。**但去重键必须同步改造**（评审 R-09），否则对象 message 会让既有去重失效 |
| R-9 | ~~`mockScriptSegments.ts` 改名可能漏改导入点~~ | — | **已撤销（评审 R-01）**：模块不改名、导出不变，本风险随之消失。D-1 的实际风险改为"漏删默认注入点"，缓解是 `D-FE-1` 断言 `0 个片段` |
| R-10 | 长文件超限：`VideoProjectListView.tsx` 实测 469 行，改造后（含软删除 + 撤销 + 已删除筛选 + 空态抽件 + 侧栏折叠）预计 >600，触达 800 行阈值 | 中 | 按仓库 Clean Code 约定（文件 ≤800、方法 ≤50）拆分：`ProjectEmptyState.tsx`、`ProjectToolbar.tsx`、`useProjectList.ts`（数据与筛选）、`useProjectDialogs.ts`（对话框与删除流程）；改动后该文件应回到 ≤300 行。**评审 R-16** 已将 §9 第 6 步工时上调，承认拆分本身是工作量 |
| R-11 | `Ctrl/Cmd+K` 聚焦设置搜索可能与编辑器快捷键冲突（评审 R-15） | 低 | 只在设置中心挂载时绑定，且 `preventDefault()`；`src/components/video/workbench/useWorkbenchShortcuts.ts` 已在册单键（`E`/`M`/`S` 等），实施时先跑 `useWorkbenchShortcuts.test.ts` 确认无抢键 |
| R-12 | 软删除 + 撤销是全文最贵的两项，与 F-3 的 `LocalizedText` 全局改造叠加可能互相拖累 | 中 | 严格按 §9 串行（评审 R-17），不做并行；`LocalizedText` 保留 `string` 分支使其可独立落地 |

---

## 9. 实施顺序与工作量

| 序 | 工作包 | 交付判据 | 预估 |
|---|---|---|---|
| 1 | **A-1** 后端 `_iso` + 全出口 | `A-BE-1/2` 绿 | 0.5d |
| 2 | **A-2** `touch_opened`（内联查询，评审 R-03） | `A-BE-3/4/5`、`B-BE-9` 绿 | 0.5d |
| 3 | **A-3/A-4** 前端时间与保存态 | `A-FE-1/2/3` 绿 | 1d |
| 4 | **B-1** 失效 id 自愈（P0，含 ref 承载回调与"已删除"入口分流） | `B-FE-1/2` 绿 | 0.5d |
| 5 | **B-2** 软删除 + 撤销 + 启动期清理钩子 + 级联复用 | `B-BE-1..8`、`B-FE-5` 绿 | **2d**（评审 R-02/R-07 把级联与钩子计入本步，原估 1.5d 偏低） |
| 6 | **B-3/B-4/B-5** 列表出口与文案（含抽件拆分） | `B-FE-3/4` 绿 | **1.5d**（评审 R-16 上调：软删除 + 撤销 + 已删除筛选 + 空态抽件 + 侧栏折叠全部压在这一个文件上，拆分本身是工作量） |
| 7 | **C-1/C-2/C-3** 布局与命中区（含导出 `GateNotices`、删 fixed 包裹、`data-native-inflow` 登记） | `C-FE-1/2/3`、`R-FE-1` 绿 | 1.5d |
| 8 | **D-1/D-2** 空项目与时长（只删注入，不动占位符模块） | `D-FE-1/2/3` 绿 | 1d |
| 9 | **E-1/E-2** 设置与菜单 | `E-FE-1/2/3` 绿 | 1d |
| 10 | **F-1/F-2/F-3** 转场、AI 空态、i18n（含去重键与三处类型同步） | `F-FE-1/2/3` 绿 | **2d**（评审 R-09 把 `Toast`/`ToastItem`/`showConfirm` 的类型同步与去重键计入） |
| 11 | 全量回归 + 审计 22 条逐条复核 | §7.4 全绿 + §7.3 表全部可勾 | 1d |

**合计约 12.5 人日**（v1 为 11d）。上调的 1.5 天全部来自评审发现的**实现细节**，不是新范围：B-2 的级联复用（R-02/R-07）、第 6 步的拆分（R-16）、F-3 的类型同步（R-09）。

先做 `A` 的理由：`B-2` 的撤销文案要引用"30 天"与时间格式，`D-2` 的提示要引用项目 id 与会话键，都在 `A` 落地后才能写死。`B-1` 是全篇唯一 P0，紧随 `A` 之后先交付，避免被后续工作包拖住。

**串行，不并行（评审 R-17）。** `B-2`（软删除 + 撤销，改后端数据模型与写路径）与 `F-3`（`LocalizedText` 全局类型）是本篇最贵的两项，且都会波及 `VideoProjectListView` 与 `NotificationContext`。二者并行会在同一批文件上冲突，因此按序号串行推进。

---

## 10. 实施过程发现的方案缺陷（待实施时填写）

按本仓库既有约定，本小节在实施期间逐条追加**偏离本设计的每一次改动及其原因**，格式为：编号 / 原设计 / 实际做法 / 原因 / 可否回退的条件。

### 实施记录（第 1 轮）

| # | 原设计 | 实际做法 | 原因 | 可否回退 |
|---|---|---|---|---|
| I-1 | §4 i18n 行称 `retry` 已在 `common.retry`，"复用，不新增" | 在 `common` 命名空间**新增** `retry` 键（`Retry` / `重试`），三处同步 | 实测 `Translations.common` 里**没有** `retry`（`src/lib/i18n.ts:795-811` 只有 14 个键）。`retry` 出现在 17 个其它命名空间下，复用任意一个都会让 `videoProjects` 的按钮文案借用无关分类的名字 | 可。若将来需要统一动词表，把 `common.retry` 与各处同名键合并即可，语义一致 |
| I-2 | §3.3 E-2 用 `t.auth.gateDisabled.title` + `devBadge` 新增 | 合并进**既有** `t.auth.gateDisabled`（原只有 `badge`） | 我第一版按"新增一个同名对象"写入，导致 `en` / `zh` 两个对象字面量里出现**重复键**（TS1117）。改为把 `title` / `devBadge` 并入既有对象 | 否（重复键是硬错误）。字段语义未变 |
| I-3 | §4 称 `ProjectCard.tsx:6` 导入 `@/lib/relativeTime`，A-3 要求保留该路径 | 保留 `@/lib/relativeTime` 导入不变，**不**改成 `@/lib/apiTime` | `ProjectCard.test.tsx:58` 是源码级棘轮断言，明确要求该导入串。设计原文也是"保留转发壳因为已导入该路径"。功能等价（`relativeTime` 再导出 `apiTime` 的实现），故按设计原意执行 | 可。改成直接导入 `apiTime` 需同步改该断言 |
| I-4 | §7.1 `B-BE-5` 断言 `error_code == "PROJECT_NOT_FOUND"` | 采用**显式 error_code 路线**（放行条件 C-1 的选定分支）：路由抛 `detail={error_code, message}`，`main.py` 新增 `_split_http_detail()` 透出 | 原全局处理把字符串 `detail` 归一成 `HTTP_404`。新增的辅助函数对**字符串** detail 保持原行为（仍返回 `HTTP_<status>`），因此对其它路由零影响 | 可。删掉 `_split_http_detail` 调用并改断言为 `HTTP_404` 即可 |
| I-5 | §7.1 `A-BE-4` 断言"保存后 `updated_at` 严格增大" | 保留该断言，但在同一秒内未增大时先 `sleep 1.05s` 再保存一次 | SQLite 的 `CURRENT_TIMESTAMP` 只有**秒级**精度；同一秒内的两次写入不可能"严格增大"。放宽断言会丢掉审计要求的语义，故改为等待时钟走一格 | 可。若将来换成高精度时间源可删掉该等待 |
| I-6 | 未提及 `tests/conftest.py` | 在 `conftest.py` 补 `import app.models.effects_db_models` | `EffectRenderJob` 等模型定义了但从未被导入，`Base.metadata.create_all` 因此不建 `effect_render_jobs` 表，任何走 `delete_project` 的用例都报 `no such table`。**该失败在本次改动前就存在**（已用 `git stash` 对照验证） | 可，但不建议：不回退则 `B-BE-6` 无法验证 |
| I-7 | §3.2 B-2 只说"软删除只置 `deleted_at`" | 既有用例 `test_delete_project_cascades_storyboard_pack_ownership` 的断言改为"删除**不**级联，超期清理**才**级联" | 软删除的目的就是保住 pack/封面行以便撤销（评审 R-02）。原断言"删除即级联"与新的数据模型直接矛盾，必须随语义一起改 | 否。回退等于回到物理删除 |
| I-8 | §7.2 未列 `apiTime` 之外的时间测试 | 新增 `src/lib/__tests__/apiTime.test.ts`（10 例） | §4 文件表已列该测试文件，实现时按 A-FE-1/2/3 落成 | 可 |

**实施期确认的既有失败（非本轮引入，未修）**

| 位置 | 现象 | 取证 |
|---|---|---|
| `backend-services/.../tests/test_video_project_service.py::test_create_get_update_delete_project` | `no such table: effect_render_jobs` | `git stash` 掉全部后端改动后在同一份代码上复现同样的报错；`I-6` 修好表注册后该用例转绿 |
| `src/lib/video-editing-agent/**`、`src/lib/effects/__tests__/provenance.test.ts`（49 个套件） | `Error: No such built-in module: node:` | `git status --porcelain -- src/lib/video-editing-agent src/lib/effects` 无输出，本轮**未改动**这两个目录 |
| `src/components/video/projects/__tests__/VideoEditorContainer.recoveryBackup.test.ts` 的 1 条 | 断言 `setContent((current) => withCurrentRecoveryBackup(current, next))` | `git show HEAD:` 的原文同样是 `setContent((current) => withCoverSchemaVersion(current,` + 换行，与断言的正则本就不匹配 |
| `src/components/skillrouter/__tests__/SkillRouterSettingsPanel.test.tsx` | TS2322 `stale` 缺失 | `npm run type-check` 在本次改动前即报此错；该文件不在本轮范围 |

---

## 评审结论

**有条件通过。**

### 结论

v1 的方案骨架是成立的：22 条审计结论 → 6 个工作包的收敛正确，主线（单一时间口径 + 失效选择自愈 + 单一主操作）抓住了这批缺陷的共同成因，且每条结论都给了源码级落点与可断言的验收标准 —— 这在同类设计文档里属于完成度较高的。**不需要推翻重做，也不建议重新划分工作包。**

但 v1 有 **2 条 P0** 会让照本文实现的工程师**直接卡住或改错方向**：

1. **D-1 的"改名 `mockScriptSegments`"会拆掉一条已验证的占位符判定链**（6 个生产文件 + 2 个测试文件），而它与 `#5` 要修的问题（默认注入样板）毫无关系。已改为"保留模块、只删注入"。
2. **B-2 的软删除没有交代与既有级联删除的关系**：现 `delete_project` 的编排里含特效渲染取消与 pack/封面级联，照 v1 实现要么让渲染进程继续往已删项目写产物，要么在 30 天清理时留下孤儿数据。已补齐级联复用。

9 条 P1 中，**5 条属"照抄即报错"级别**（`_load_row` 不存在、`onProjectUnavailable` 会造成无限重取、`GateNotices` 未导出且会双横幅、`LocalizedText` 会让 toast 去重永久失效、§4 文件表漏 9 处消费者），**4 条属契约不可达**（`PROJECT_NOT_FOUND` 与全局异常归一冲突、`purge_expired_trash` 无唯一触发点、软删行与 `#1` 自愈交互未定义、`DELETE` 二次调用行为未定义）。以上均已在正文修正，并在 §7.1/§7.2 补了对应断言（新增 `B-BE-6` ~ `B-BE-9`、`R-08` 的横幅计数锚点）。

### 放行条件（实施前必须满足）

| # | 条件 | 判据 |
|---|---|---|
| C-1 | §5.2 的 `error_code` 路线二选一，并在 `B-BE-5` 测试注释里写明所选路线 | 测试文件里能看到明确选择，断言与实现一致 |
| C-2 | `purge_expired_trash` 的调用点落在 `app/main.py` lifespan，且失败不阻塞启动 | 后端启动日志中可见清理结果或 warning，启动不因清理失败而中断 |
| C-3 | `SessionGate` 认证态横幅只在一处渲染 | `C-FE-1` 同批新增"`role="status"` 恰 1 个"断言 |
| C-4 | `NotificationContext` 去重改用稳定键，且 `ToastItem` / `Toast` / `showConfirm` 三处类型同步 | `F-FE-3` 通过 + 同一错误连发两次只出现 1 条 toast 的用例 |
| C-5 | D-1 不动 `mockScriptSegments.ts` 的文件名与导出 | `grep -r isPlaceholderScript src/` 命中数与改造前一致；`isPlaceholderScript.test.ts` 未改而全绿 |

### 不在本轮范围（已明确记录，非遗漏）

- 设置项重命名/合并（`#11` 的建议项）→ §8 R-5
- 封面相关服务的 `_iso` 统一（`video_cover_service.py:43`）→ §5.5
- 其它服务的时间格式统一 → §8 R-3
- 移动端适配（只做"修到可达"，不做遮罩提示）→ §8 R-4

### 对下游的直接要求

1. **严格按 §9 串行**，不要并行 `B-2` 与 `F-3`（R-17）：二者都改 `VideoProjectListView` 与 `NotificationContext`。
2. 每完成一步就跑 §7.4 的回归门，其中第二条 `vitest`（`src/components/auth`、`video/data`、`video/utils`）是本次评审新增，不可省略。
3. 实施中若发现与本文不符之处，按 §10 的格式追加记录 —— **不要静默偏离**。本文档已声明 v2 的每一处修订都可追溯到上表的 R 编号，实施期的偏离应保持同一可追溯性。

### 一句话总结

**方案方向正确、范围合理、验收可测；v1 的 9 处实现级缺陷（2 P0 + 7 P1）已全部在 v2 修正。满足上表 C-1~C-5 后即可进入实施。**
