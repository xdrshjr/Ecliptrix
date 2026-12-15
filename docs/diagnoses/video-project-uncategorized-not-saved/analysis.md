# 诊断报告：项目编辑/重命名选「未分类」无法保存（前端发 `category_id: null`，后端当「未提供」跳过）

> **Bug slug**：`video-project-uncategorized-not-saved`
> **节点**：Subtask #0（Bug Localization & Analysis）。**本节点只产出诊断与复现件，不写修复代码、不 commit。**
> **日期**：2026-12-15
> **报告语言**：中文（与任务描述一致）
> **结论一句话**：前端编辑弹窗提交「未分类」时发出 JSON `"category_id": null`（`ProjectFormDialog.tsx:54` → `VideoProjectListView.tsx:282`），请求经 BFF 原样转发到 FastAPI；`UpdateVideoProjectRequest.category_id` 是 `Optional[str] = None`（`video_project_models.py:69`），服务层用值判空 `if payload.category_id is not None:`（`video_project_service.py:532`）决定是否赋值，于是显式 `null` 落进「未提供该字段」分支被跳过——接口返回 **200** 且响应体仍是旧 `category_id`，前端关闭弹窗并弹出「已保存」提示，分类实际上没有变化。后端注释写明解除分类的约定是**空字符串 `""`**（`video_project_service.py:533`），而前端从不发 `""`。已用不改生产代码的复现脚本在内存 SQLite 上端到端复现（`category_id: null` → 200 但分类不变；`category_id: ""` → 200 且分类清空）。

---

## 一、问题描述（Problem description）

**触发路径**：项目卡片 → 编辑（`ProjectCard` 的 `onRename` 打开 `ProjectFormDialog`，模式为 `edit`）→ 分类下拉从某个分类改回「未分类」（选项值 `""`，`ProjectFormDialog.tsx:114`）→ 点击保存。

**实际行为**：

- 对话框关闭，出现「已保存」成功提示（`VideoProjectListView.tsx:285`），列表刷新（`VideoProjectListView.tsx:286`）。
- 重新打开该项目的编辑框 / 列表卡片上的分类徽章，**分类仍是原来的分类**，不是「未分类」。
- 接口返回 `200`，无任何错误提示；后端日志只有普通的 `Response: 200`。

**期望行为**：

- 选「未分类」并保存后，项目的 `category_id` 被清空（数据库 `video_projects.category_id = NULL`）。
- 重新打开页面后，列表卡片/编辑框显示为未分类；按「未分类」筛选时能看到该项目。

**同类操作未受影响（对照）**：新建项目时选「未分类」没问题——`handleCreateProject` 用 `category_id: values.category_id || undefined`（`VideoProjectListView.tsx:215`），JSON 序列化时 `undefined` 字段被丢弃，后端按缺省处理，本来就是空分类。**只有「编辑已有项目、把分类清空」这条路断了。**

---

## 二、复现步骤（Reproduction steps）

### 2.1 应用内人工复现（约 1 分钟）

1. 仓库根目录 `npm run dev`（前端 :3000），并在 `backend-services/basic-service/` 启动后端 `uvicorn app.main:app --host 127.0.0.1 --port 8000`（或 `desktop/` 下 `npm run dev` 起 Electron 全套）。
2. 打开浏览器 `http://localhost:3000` → 进入「视频编辑」任务（项目卡片列表）。
3. 先在侧栏创建一个分类（例如「分类甲」），新建一个项目并把它归到该分类；或对已有归类项目操作。
4. 在项目卡片上点「编辑」（三个点菜单 → 编辑 / `onRename`），把「分类」下拉从「分类甲」选回第一项「未分类」，点「保存」。
5. **观察**：提示「已保存」，但列表卡片上的分类标签没有消失；再次打开编辑框，下拉仍显示「分类甲」。
6. 打开 DevTools → Network，查看那次 `PUT /api/video-projects/<id>`：
   - Request Payload：`{"name":"…","description":"…","category_id":null}`；
   - Response：`200`，`data.category_id` 仍是「分类甲」的 UUID。

### 2.2 纯后端最小复现（不需要前端、凭据或构建）

复现件在本目录，**不修改任何生产代码**：

```bat
cd backend-services\basic-service
python ..\..\docs\diagnoses\video-project-uncategorized-not-saved\repro_backend.py
```

脚本做三层验证（Pydantic 模型层 → 服务层 → FastAPI HTTP 层，SQLite 内存库）：

1. `UpdateVideoProjectRequest` 三个构造：缺省字段 / `category_id=None` / `category_id=""`，打印 `model_fields_set`；
2. 服务层 `video_project_service.update_project` 分别传 `category_id=None` 与 `category_id=""`；
3. `PUT /api/video-projects/{id}`（与前端 `handleRenameProject` 逐字一致的 body：`{"name":"项目B","description":"","category_id":null}`）后用 `GET` 复核落库结果。

实测输出（原文见同目录 `repro-output.txt`，退出码 0，全部断言通过 = 缺陷已复现）：

```
== 1. Pydantic 模型层 ==
[MODEL] absent : None fields_set= ['name']
[MODEL] null   : None fields_set= ['category_id', 'name']
[MODEL] empty  : '' fields_set= ['category_id', 'name']
[MODEL] JSON payloads:
        null  -> {"name": "X", "category_id": null}
        empty -> {"name": "X", "category_id": ""}

== 2. 服务层 ==
[SERVICE] created project category_id = 6e8cba79-5dc7-4b3e-aa00-9ed18ff485ad
[SERVICE] after update(category_id=None) category_id = 6e8cba79-5dc7-4b3e-aa00-9ed18ff485ad   ← 分类没变
[SERVICE] after update(category_id='') category_id = None                                  ← 空串能解除

== 3. HTTP 层（FastAPI ASGI，内存 SQLite） ==
[HTTP] PUT category_id=null -> status = 200
[HTTP] PUT category_id=null -> response category_id = 6c9c2e1d-1784-4f3a-b027-f7c25b13759a   ← 200 但仍是旧分类
[HTTP] PUT category_id=''   -> status = 200 response category_id = None
[HTTP] GET after empty-string update category_id = None

ALL REPRO ASSERTIONS PASSED (即缺陷已复现)
```

| 用例 | 输入 | 观察 | 说明 |
|---|---|---|---|
| M1 | 字段缺省 | `fields_set=['name']`，值 `None` | 与显式 null 值相同，但 `model_fields_set` 可区分 |
| M2 | `category_id=None` | `fields_set` 含 `category_id`，值 `None` | 前端当前发出的形态 |
| M3 | `category_id=""` | `fields_set` 含 `category_id`，值 `''` | 后端注释写明的解除形态 |
| S1 | 服务层 `category_id=None` | 分类保持旧 UUID | **缺陷复现** |
| S2 | 服务层 `category_id=""` | 分类变 `None` | 证明解除通路本身存在 |
| H1 | 真实 `PUT` body `category_id: null` | HTTP 200，响应 `category_id` 仍非空 | **端到端复现「静默成功」** |
| H2 | 真实 `PUT` body `category_id: ""` | HTTP 200，响应 `category_id: null`；`GET` 复核也为 `null` | 证明仅改调用约定即可生效 |

### 2.3 既有测试基线（证明修复前全绿、且未覆盖此路径）

```bat
cd backend-services\basic-service
python -m pytest tests/test_video_project_service.py -q
```

实测：**14 passed in 20.11s**。全仓检索 `category_id` 的更新用例：

- `tests/test_video_project_service.py` 只有创建时带 `category_id`（:91、:257）和按分类筛选（:248-276），**没有任何更新 `category_id` 的用例**；
- `tests/test_video_projects_audit_261202.py` 无 category 更新用例；
- 前端 `src/lib/api/__tests__/videoProjects.test.ts:137-148` 只断言 `updateVideoProject` 原样转发 `{ name: 'X' }`，不含 `category_id`；
- 前端组件测试里 `category` 仅出现在 `VideoProjectListView.sample.test.tsx:57-62`（断言重名探测请求不带 `category_id`）。
- 结论：**前后端都没有覆盖「把分类改为未分类」这条路径的测试**，所以该缺陷一直未被发现。

---

## 三、根因分析（Root cause analysis，含证据）

### 3.0 调用链总览

```
用户点击「保存」（分类 = 未分类 → <select> 值 ''）
  → ProjectFormDialog.tsx:54  category_id: categoryId || null        // '' || null → null
  → VideoProjectListView.tsx:282  category_id: values.category_id ?? null   // null 原样传给 API
  → src/lib/api/videoProjects.ts:175-184  updateVideoProject → http.put('/api/video-projects/<id>', input)
  → src/lib/api/http-client.ts:314-315  JSON.stringify({name, description, category_id: null})
  → Next BFF src/app/api/video-projects/[projectId]/route.ts:3 createPassthroughRoute
      → backend-proxy.ts:268-271  body = await req.text()（原文转发，不裁剪字段）
  → FastAPI PUT /api/video-projects/{project_id}（video_project_router.py:257-273）
      → payload: UpdateVideoProjectRequest(category_id=None)      // models:69 Optional[str] = None
      → video_project_service.py:532  if payload.category_id is not None:   // None → False，整段跳过
      → 返回 200 + 未修改的 category_id
  → 前端忽略返回体，setProjectDialog(null) + showSuccess + fetchProjects()（VideoProjectListView.tsx:284-286）
```

### 3.1 证据 E1 —— 前端把「未分类」编码成 `null`

`src/components/video/projects/ProjectFormDialog.tsx:46-59`：

```ts
const handleSubmit = async (e: React.FormEvent) => {
  e.preventDefault();
  if (!name.trim()) return;
  setSubmitting(true);
  try {
    await onSubmit({
      name: name.trim(),
      description: description.trim(),
      category_id: categoryId || null,        // ← :54
    });
  } finally {
    setSubmitting(false);
  }
};
```

- `categoryId` 是 `<select>` 的字符串状态（`ProjectFormDialog.tsx:34`，初值 `''`）；「未分类」选项的 `value=""`（`:114`）。
- `'' || null` ⇒ `null`；`'<uuid>' || null` ⇒ `'<uuid>'`。
- 对话框类型声明 `ProjectFormValues.category_id: string | null`（`:11`）——**类型上就把 `null` 当作「未分类」的合法取值**。

### 3.2 证据 E2 —— 列表页把 `null` 原样送进更新接口

`src/components/video/projects/VideoProjectListView.tsx:274-291`：

```ts
const handleRenameProject = async (projectId: string, values: ProjectFormValues) => {
  try {
    await updateVideoProject(projectId, {
      name: values.name,
      description: values.description,
      category_id: values.category_id ?? null,   // ← :282，null 被 ?? 原样保留
    });
    setProjectDialog(null);
    showSuccess({ i18nKey: 'videoProjects.saved' });   // ← :285 无论后端是否改了分类都报成功
    void fetchProjects();                              // ← :286 返回体被丢弃，只按响应状态当成功
  } catch (err) { … }
};
```

- 编辑弹窗的 `initial` 也来自同样的字段：`category_id: p.category_id ?? null`（`VideoProjectListView.tsx:569`）。
- 对比新建路径 `handleCreateProject`（`:210-224`）用 `category_id: values.category_id || undefined`（`:215`），JSON 里会**省略**该键，所以新建不受影响——这个 `|| undefined` 与更新路径的 `?? null` 正是两条路径的分叉点。

### 3.3 证据 E3 —— `null` 会被 JSON 序列化并原样转发到后端

- `src/lib/api/http-client.ts:314-315`：PUT 请求体走 `JSON.stringify(effectiveBody)`，`null` 序列化为 `"category_id":null`（不是被删掉的 `undefined`）。
- `src/lib/api/videoProjects.ts:167-173` 接口类型 `category_id?: string | null` 明确允许 `null`；`updateVideoProject` 把 `input` 直接交给 `http.put`（`:175-184`）。
- Next BFF：`src/app/api/video-projects/[projectId]/route.ts:3-5` 是 `createPassthroughRoute`；`src/lib/api/server/backend-proxy.ts:268-271` 对 JSON 请求是 `body = await req.text()` 原文转发，**不会把 `null` 改写或剔除**。

### 3.4 证据 E4 —— 请求模型 `category_id: Optional[str] = None`，服务层按「值是否为 None」判「是否提供」

`backend-services/basic-service/app/models/video_project_models.py:66-71`：

```python
class UpdateVideoProjectRequest(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=200)
    description: Optional[str] = None
    category_id: Optional[str] = None          # ← :69
    cover_url: Optional[str] = Field(None, max_length=1000)
    project_data: Optional[Dict[str, Any]] = None
```

`backend-services/basic-service/app/services/video_project_service.py:528-534`：

```python
if payload.name is not None:
    row.name = payload.name.strip()
if payload.description is not None:
    row.description = payload.description
if payload.category_id is not None:                       # ← :532
    # Empty string = unassign category                   # ← :533
    row.category_id = _as_uuid(payload.category_id) if payload.category_id else None
```

- `null` 在 Pydantic 里被解析为 `category_id = None`，与「字段缺省」的默认值**完全相同**；
- 服务层用 `is not None` 作为「是否提供了该字段」的判据 ⇒ 显式 `null` 被误判为「没传」，直接跳过 `row.category_id = …`；
- `_as_uuid`（`video_project_service.py:142-148`）对 `""` 返回 `None`，所以后端原本设计的「解除分类」输入是**空字符串**（`534` 行的 `if payload.category_id else None` 也印证这一点）。
- 模型其实**能**区分两者——`model_fields_set` 在 `category_id=None` 时包含 `'category_id'`，字段缺省时不含（见 §2.2 的 M1/M2 实测）；只是服务层没有用这个信息。这不是 Pydantic 的能力缺失，而是实现选择。（原任务描述里「Pydantic 无法区分」这一表述需修正为「按值无法区分，`model_fields_set` 可以」。）

### 3.5 证据 E5 —— 端到端复现：200 + 分类不变 + 无任何报错

见 §2.2 输出：

```
[HTTP] PUT category_id=null -> status = 200
[HTTP] PUT category_id=null -> response category_id = 6c9c2e1d-1784-4f3a-b027-f7c25b13759a
```

路由层 `video_project_router.py:257-273` 只要 `update_project` 返回非 `None` 即 `VideoProjectResponse(success=True, message="Project updated successfully")`；服务层没有改动任何列（分类仍在）也照常 `flush/refresh` 并返回记录。**没有任何一层把「传入的 `category_id` 与结果不一致」当成异常**。

### 3.6 证据 E6 —— 同接口其它字段是否也有同类问题（范围界定）

| 字段 | 模型 | 前端清空时发什么 | 是否受影响 |
|---|---|---|---|
| `name` | `Optional[str]` | `name.trim()`（非空） | 否（必填） |
| `description` | `Optional[str]` | `description.trim()` ⇒ `''`（不是 null） | 否：`'' is not None` ⇒ 正常赋值清空 |
| `category_id` | `Optional[str]` | **`null`** | **是（本缺陷）** |
| `cover_url` / `project_data` | 同上 | 前端从不发 null 清空，只在有值时传 | 潜在同类隐患，但当前无调用方 |
| 自保存 / 重命名 | — | `useProjectAutosave.ts:156,168` 只发 `project_data`；`VideoEditorContainer.tsx:299` 只发 `{name}` | 否：缺省该字段，跳过分符合预期 |

这说明缺陷不是「整个更新接口坏了」，而是**仅 `category_id` 的前后端约定不一致**：前端类型/实现约定「`null` = 清空」，后端实现约定「`""` = 清空，`null` = 未提供」。附带一处已有的宽容行为：`_update_project` 里任意非 UUID 的非空字符串也会被 `_as_uuid` 静默映射为 `None`（清空分类），属既有行为，本缺陷不依赖它。

### 3.7 证据 E7 —— 为何一直没有测试发现

- 后端 `tests/test_video_project_service.py` 的更新用例只测 `name` / `project_data`（`:135-146`），无 `category_id` 更新。
- 前端测试是源码级断言（`VideoProjectListView.delete.test.tsx` 风格）或 `http` mock 断言（`src/lib/api/__tests__/videoProjects.test.ts:137-148`），都不检查 `ProjectFormDialog` 提交的 `category_id` 取值。
- 类型检查也拦不住：`UpdateProjectInput.category_id?: string | null` 明确接受 `null`，两端类型各自自洽。

---

## 四、影响面（Impact surface）

| 维度 | 结论 |
|---|---|
| 受影响功能 | 「视频编辑」任务 → 项目卡片列表 → 卡片「编辑 / 重命名」对话框 → 分类下拉改为「未分类」后保存（`ProjectFormDialog` + `VideoProjectListView.handleRenameProject`） |
| 受影响用户 | 所有把已有归类项目改回未分类的用户（单机本地版即本机所有用户）；无权限边界差异 |
| 数据层面 | 无数据损坏、无丢失；只是 `video_projects.category_id` 保持旧值，`updated_at` 因同请求的 name/description 赋值照常刷新，用户可能误以为保存成功 |
| 可见症状 | ① 列表卡片分类徽章不消失；② 编辑框重新打开仍是旧分类；③ 在「未分类」筛选下看不到该项目；④ 无任何错误提示，成功 toast 误导 |
| 不受影响 | 新建项目选「未分类」（发 `undefined`，省略字段）正常；把分类从空改为某分类（发 UUID）正常；自动保存 / 编辑器内改名（不带 `category_id`）正常；删除分类会把关联项目 `category_id` 置 NULL（`video_project_service.py:297`），这是另一条能清空的路径 |
| UI 绕过方式 | 无良性绕过；唯一现实做法是先删分类（会把该分类下**所有**项目一并清空，副作用大），或直接改数据库 |
| 接口契约风险 | 只要 `PUT /api/video-projects/{id}` 继续把显式 `null` 当「未提供」，任何按「JSON null = 清空」直觉编写的调用方（前端、脚本、Agent tool、桌面验收脚本）都会命中同一个静默陷阱；`src/lib/api/videoProjects.ts:170` 与 `ProjectFormValues:11` 的类型声明已经在向调用方承诺「可以传 null」 |
| 严重度判断 | P1（功能不可用且静默失败，误导用户，但无数据损坏；核心的项目编辑路径） |

---

## 五、候选修复方案（Comparison table）

| # | 方案 | 改动点 | 侵入性 | 风险 | 工作量 | 评价 |
|---|---|---|---|---|---|---|
| A | **仅后端**：服务层改用 `model_fields_set` 判断字段是否被显式提供 | `video_project_service.py:532` 条件改为 `if "category_id" in payload.model_fields_set:`；语义：显式 `null` 或 `""` 均清空，字段缺省保持原值 | 极低（1 处条件） | 低：`UpdateVideoProjectRequest` 的其它调用方都不显式传 `category_id=None`（全仓检索仅路由与测试，已核对）；即使有，把显式 null 解释为清空也符合常规「显式即生效」语义 | 1 行实现 + 后端回归测试 | **推荐组合的必需项**。一处改动同时让已发布旧前端（发 null）立即恢复，并覆盖 `""` 旧约定，还修掉接口层的静默陷阱 |
| B | **仅前端**：把「未分类」改发 `''` | `ProjectFormDialog.tsx:54` 改为 `category_id: categoryId \|\| ''`；同步 `ProjectFormValues` / `UpdateProjectInput` 的类型与 `VideoProjectListView.tsx:282`（`values.category_id ?? ''`） | 低（3 处小改） | 低：后端现有逻辑已支持 `""`（§2.2 S2/H2 实测） | 2-3 行 + 前端回归测试 | 能立刻修复本 bug 且与后端注释约定一致；但「后端对显式 null 静默置空失败」的 API 陷阱仍在，其它调用方仍可能踩中，也不满足「null 路径也要被覆盖」的验收语义 |
| C | **两端同改（推荐）**：A + B | A 的后端 1 行 + B 的前端取值显式化（`''`）+ 两侧回归测试 | 低（后端 1 行 + 前端 2-3 行） | 低：任一端单独生效即可修好；两端叠加是「冗余但一致」的双保险，回退任一端都不会回归 | 约 5 行代码 + 前后端测试 | **推荐**。后端定义为权威语义（显式 null 与空串都清空，缺省不变），前端按既有文档约定发 `""`，把隐式约定变成显式契约 |

> 未纳入的方案：新增 `clear_category` 布尔字段或 `PATCH` 语义改造——对当前单调用方场景过度设计，且要改接口契约与类型，侵入性高、收益低。

---

## 六、推荐修复方案（Recommended fix）与理由

**推荐方案 C（后端 `model_fields_set` 为准 + 前端显式发 `""`）**。

### 6.1 理由

1. **一次修好所有已存在的错误请求**：用户当前装的应用/旧前端会继续发 `null`，只改前端不会解决旧请求路径（例如已缓存的前端构建或外部脚本）；后端按 `model_fields_set` 判断后，`null` 立即生效。
2. **同时覆盖验收标准的「null / 空串两条路径」**：后端两条都接受并清空；字段缺省仍保持「不改分类」，对 `useProjectAutosave`、`VideoEditorContainer` 改名等只发部分字段的调用方零影响。
3. **把隐含约定显式化**：`video_project_service.py:533` 的注释已写明 `"" = unassign`，让前端真正按约定发 `""`；`ProjectFormValues.category_id` 仍可保留 `string | null` 以兼容其它来源，但编辑弹窗提交值统一为 `string`。
4. **风险与工作量最小**：不改模型类型、不改路由、不改数据库 schema、不新增字段；修改点可分别独立回滚。

### 6.2 建议改动点（仅供后续修复节点参考，本节点未实施）

| 文件 | 位置 | 建议内容 |
|---|---|---|
| `backend-services/basic-service/app/services/video_project_service.py` | `:532-534` | 条件由 `if payload.category_id is not None:` 改为 `if "category_id" in payload.model_fields_set:`；赋值体保持 `row.category_id = _as_uuid(payload.category_id) if payload.category_id else None`（`None` 与 `""` 都走 `None`）。旁注：可顺手在注释中写明「缺省 = 不改；显式 null 或空串 = 解除分类」 |
| `src/components/video/projects/ProjectFormDialog.tsx` | `:54` | `category_id: categoryId || null` → `category_id: categoryId || ''`（并同步 `ProjectFormValues.category_id` 注释/类型：提交约定为 `'' = 未分类`） |
| `src/components/video/projects/VideoProjectListView.tsx` | `:282` | `category_id: values.category_id ?? null` → `category_id: values.category_id ?? ''`（兜底：任何来源传来的 null 也转成后端认识的解除信号） |

### 6.3 回归测试建议（对应验收标准「补后端/前端回归测试覆盖 null/空串两条路径」）

**后端**（`backend-services/basic-service/tests/test_video_project_service.py` 或新测试文件，沿用 `db_session` fixture 与 `@pytest.mark.asyncio`）：

1. 分类已关联 → `UpdateVideoProjectRequest(category_id=None)` 显式传 null → 更新后 `category_id is None`（**null 路径**）；
2. 分类已关联 → `UpdateVideoProjectRequest(category_id="")` → 更新后 `category_id is None`（**空串路径**）；
3. 分类已关联 → `UpdateVideoProjectRequest(name="新名")` 不带 `category_id` → 更新后 `category_id` 仍为原分类（**缺省不改**，防过度修复）；
4. 可选：HTTP 层（ASGI）发 `PUT` `{"category_id": null}` 断言响应 `data.category_id is None` 且 `GET` 复核为空（可仿照 `test_video_projects_audit_261202.py:304-329` 的 `app.dependency_overrides[get_db_session]` 模式）。

**前端**（沿用仓库现有的两类测试风格）：

1. `src/components/video/projects/__tests__/` 下新增源码/单元断言：`ProjectFormDialog` 中「未分类 ⇒ 提交 `''` 而不是 `null`」——可断言 `ProjectFormDialog.tsx` 的 `handleSubmit` 里 `category_id: categoryId || ''`，并反向断言不再出现 `categoryId || null`；
2. `VideoProjectListView.tsx` 的 `handleRenameProject` 请求体 `category_id` 不再出现 `?? null` 而改为 `?? ''`；
3. 可选：在 `src/lib/api/__tests__/videoProjects.test.ts` 增加一条 `updateVideoProject('p1', { category_id: '' })` 原样透传的断言（纯 mock，无 DOM 需求）。

### 6.4 兼容性与副作用备注（给后续修复/评审批次）

- **不会影响现有「不改分类」的调用方**：自动保存（`useProjectAutosave.ts`）、编辑器内改名（`VideoEditorContainer.tsx:299`）的 body 里**没有** `category_id` 键，`model_fields_set` 不含它 → 照旧跳过。
- **`create` 路径无需改**：`CreateVideoProjectRequest(category_id=...)` 的 `create_project` 直接 `_as_uuid(payload.category_id)`（`:406`），`null` 与 `""` 都映射为 `None`，本来就对。
- **`""` 协议向后兼容**：即便前端改了而后端未改（或回退），后端原逻辑对 `""` 也生效（§2.2 S2/H2）。同理后端改了而旧前端未改也生效。
- **非 UUID 字符串**：`_as_uuid` 的宽容行为（非法字符串 → `None` → 清空分类）保持不变，不在本缺陷范围内；如后续要收紧，应作为单独议题处理，不要与本次修复混做。
- **前端返回体校验**：`handleRenameProject` 目前忽略 `updateVideoProject` 返回体（`:279`）。修复后建议仍保持忽略（不额外加校验），不必扩大改动面；如评审要求可再加「响应 category_id 与期望不一致则报错」的防御，但属可选加强项。

---

## 附：本目录交付物清单

| 文件 | 说明 |
|---|---|
| `analysis.md` | 本诊断报告（任务要求交付物） |
| `repro_backend.py` | 不改生产代码的最小复现脚本（模型层 / 服务层 / HTTP 层三段断言） |
| `repro-output.txt` | 上述脚本在修复前的实测输出（退出码 0，所有断言通过 = 缺陷已复现） |

**本节点未修改任何生产代码，未执行 `git commit`。**

---

## 评审结论

> **评审节点（Subtask #1 · Bug 分析评审）**。逐条复读分析报告引用的代码与行号、重跑复现脚本与既有测试；本轮只改 `analysis.md`，未改生产代码、未 `git commit`。
>
> **最终推荐修复（唯一）：方案 C —— 后端以 `model_fields_set` 判定 `category_id` 是否被显式提供（主修，必须）＋ 前端两处提交值改为 `''`（同批小改，可独立回滚）。改动限定为 3 行生产代码 + 一组后端回归测试 + 一组前端回归测试；不改模型定义、路由、DB schema，不收窄 `ProjectFormValues` / `UpdateProjectInput` 类型。**

### 1. 根因证据审计（逐条重读源码，全部成立）

| 报告引用（文件:行） | 复核结论 | 复核所见的现文 |
|---|---|---|
| `ProjectFormDialog.tsx:54` `category_id: categoryId \|\| null` | ✅ 属实 | `handleSubmit`（:51-55）逐字一致；`categoryId` 初值 `''`（:34），`initial?.category_id ?? ''`（:41），「未分类」`<option value="">`（:114） |
| `ProjectFormDialog.tsx:11` `category_id: string \| null` | ✅ 属实 | `ProjectFormValues` 类型确实把 `null` 当作合法取值；该类型只被 `VideoProjectListView.tsx` 使用（全仓 grep 确认） |
| `VideoProjectListView.tsx:282` `category_id: values.category_id ?? null` | ✅ 属实 | `handleRenameProject`（:274-291）如实转发 `null` |
| `VideoProjectListView.tsx:215` 新建路径 `category_id: values.category_id \|\| undefined` | ✅ 属实 | 两路径分叉点成立；新建时 `undefined` 被 `JSON.stringify` 省略 |
| `VideoProjectListView.tsx:569` 初始值 `category_id: p.category_id ?? null` | ✅ 属实 | 重开编辑框取服务端旧值，与「重新打开仍显示旧分类」症状一致 |
| `http-client.ts:314-315` `JSON.stringify` 保留 `null` | ✅ 属实 | 序列化不删 `null`；`videoProjects.ts:167-184` 的 `UpdateProjectInput.category_id?: string \| null` 与 `updateVideoProject` 透传属实 |
| BFF 原文转发（`backend-proxy.ts:268-271`，`route.ts:3`） | ✅ 属实 | `[projectId]/route.ts:3` 是 `createPassthroughRoute`；JSON 分支 `body = await req.text()`，不改写、不裁剪字段 |
| `video_project_models.py:69` `category_id: Optional[str] = None` | ✅ 属实 | `UpdateVideoProjectRequest`（:66-71）逐字一致 |
| `video_project_service.py:532-534` 值判空跳过 | ✅ 属实 | 现文 `if payload.category_id is not None:` / 注释 `# Empty string = unassign category` / `row.category_id = _as_uuid(payload.category_id) if payload.category_id else None` |
| `_as_uuid`（:142-148）对 `None` / `""` 返回 `None` | ✅ 属实 | 与「`""` = 解除」的后端约定一致 |
| `video_project_router.py:257-273` 一律返回 200 success | ✅ 属实 | 服务层不改列也照常 `VideoProjectResponse(success=True, ...)`，无任何「期望值与落库值不一致」校验 |
| 复现件仍可复现 | ✅ 重跑通过 | 本轮实跑 `repro_backend.py` 退出码 0：`PUT category_id: null → 200 且响应仍是旧 UUID`；`PUT category_id: "" → 200 且 response/GET 均为 null`；模型层 `absent=['name']`、`null=['category_id','name']`、`''=['category_id','name']` |
| 既有测试基线全绿且未覆盖本路径 | ✅ 复测通过 | 本轮实跑 `pytest tests/test_video_project_service.py -q` → **14 passed**；全仓 `category_id` 更新用例检索：后端仅创建/筛选，前端仅 `videoProjects.test.ts:137-148`（`{name:'X'}`，无 `category_id`）与 `sample.test.tsx:57-63`（探测不带 `category_id`） |

### 2. 反例与替代解释排查（均被排除）

1. **前端状态残留/未重置？** 排除：`useEffect`（`ProjectFormDialog.tsx:37-44`）随 `isOpen/initial` 重置，`initial` 取自服务端 `p.category_id ?? null`（`:569`）。若保存已生效，重开必为未分类；现在重开仍是旧分类，只能来自服务端未改。
2. **BFF 把 `null` 改写/裁掉？** 排除：`createPassthroughRoute` + `req.text()` 原文转发（见 §1 表）。
3. **保存其实成功、只是列表筛选隐藏？** 排除：复现件在 HTTP 层直接读回 `GET` 后 `category_id` 仍为旧 UUID；且筛选 `__uncategorized__` 逻辑独立且正常（`video_project_service.py:333-341`）。
4. **并发/后续写入覆盖？** 排除：`update_project` 在 `project_locks(project_id)` 内执行并 `commit`（`:494-501`），同一项目写操作串行；且用户停在对话框期间没有其它写 `category_id` 的调用方（autosave 只写 `project_data`，编辑器改名只写 `name`，见 §3）。
5. **是否 FastAPI/Pydantic 把 JSON `null` 丢掉？（即分析里「`model_fields_set` 可区分」是否在真实 HTTP 解析路径成立）** 已实测：`UpdateVideoProjectRequest.model_validate_json('{"name":"X","category_id":null}')` → `model_fields_set == ['category_id','name']`，`{"name":"X"}` → `['name']`。FastAPI 对 JSON body 走同一模型校验，故 `model_fields_set` 在路由层同样可区分显式 `null` 与缺省。`requirements.txt:31` 钉 `pydantic==2.11.7`，本机运行 `2.14.0`，两者均支持 `model_fields_set`（Pydantic 2.x 自 2.0 起可用）。
6. **还有另一条写 `category_id` 的路径吗？** `delete_category` 会把关联项目置 NULL（`video_project_service.py:287-297`），与编辑路径无关；前端 `updateVideoProject(` 的调用方仅：`VideoProjectListView.tsx:279`（本缺陷）、`VideoEditorContainer.tsx:299`（仅 `{name}`）、`useProjectAutosave.ts:156,168`（仅 `{project_data}`）；`desktop/` 与 `scripts/` 无 `category_id` 调用。**无遗漏的同类入口。**

### 3. 候选修复审计（边界、最小性、回归）

- **方案 A（后端 `if "category_id" in payload.model_fields_set:`）**
  - 三条输入路径闭合：显式 `null` → 进入赋值体 → `_as_uuid(None)` → `None`（清空）；`""` → `None`（清空）；缺省 → 不在 `fields_set` → 不改。合法 UUID → 赋值（不变）；非法非 UUID 字符串 → `_as_uuid` 宽容返回 `None`（既有行为，不变）；不存在/他人项目 → 服务层 `None` → 404（不变）。
  - 回归排查：全仓构造 `UpdateVideoProjectRequest` 的位置仅 `video_project_router.py:260`（HTTP 解析）与 6 处测试构造（`test_video_project_service.py:139,179`；`test_video_projects_audit_261202.py:135,154`；`test_video_cover_project.py:47,54,80`），**无一显式传 `category_id`** → 改为 `model_fields_set` 后这些调用方 `fields_set` 不含该键，行为完全不变。
  - 并发/错误路径：`project_locks` 串行化 + `commit` 语义不变；无新增异常分支。
- **方案 B（仅前端改 `''`）**：能立即修好 UI 缺陷且与后端注释约定（`# Empty string = unassign category`）一致；但 API 层「显式 `null` 静默忽略」陷阱仍在，而 `UpdateProjectInput.category_id?: string | null`（`videoProjects.ts:170`）与 `ProjectFormValues` 类型已向调用方承诺「可以传 null」，其它调用方/脚本仍会踩中。**单独作为终态不充分。**
- **方案 C（A+B，推荐）**：任一端单独生效（复现件 H1/H2 已证：旧前端发 null 由 A 兜住；B 发 `""` 由原逻辑兜住），回退任一端都不回归；工作量最小（3 行 + 测试）。
- **是否「做了额外工作」？** 审计结论：没有多余动作。**不建议顺手改** `cover_url` / `project_data` 的同类 `is not None` 判断（当前无调用方发 null，且涉及 cover v2 逻辑，应另开议题）；**不建议**在 `handleRenameProject` 增加返回体一致性校验（扩大改动面，非本缺陷必需）。
- **前端改动的连带风险（重要，修复节点须遵守）**：分析 §6.2 提到「同步 `ProjectFormValues.category_id` 类型」。若把该类型从 `string | null` 收窄为 `string`，`VideoProjectListView.tsx:569` 的 `initial: { category_id: p.category_id ?? null }`（`Partial<ProjectFormValues>`）会立即类型不通过。**裁定：本批保持 `ProjectFormValues.category_id: string | null` 与 `UpdateProjectInput.category_id?: string | null` 原样，只改两处提交取值；若坚持收窄类型，必须同步把 `:569` 改为 `p.category_id ?? ''`。**

### 4. 最终推荐修复（唯一方案与精确改动清单）

**推荐方案 C**（理由：A 是唯一让已存在的 `null` 请求和未来所有按 JSON 语义调用方都正确的改动；B 把隐含约定显式化为后端注释已写明的 `""`；两者均 1–2 行、互不依赖、可单独回滚；覆盖验收要求的 null / 空串两条路径；对缺省调用方零影响）。

1. `backend-services/basic-service/app/services/video_project_service.py:532-534`
   ```python
   if "category_id" in payload.model_fields_set:
       # 缺省 = 不改；显式 null 或空串 = 解除分类
       row.category_id = _as_uuid(payload.category_id) if payload.category_id else None
   ```
2. `src/components/video/projects/ProjectFormDialog.tsx:54`：`category_id: categoryId || null` → `category_id: categoryId || ''`
3. `src/components/video/projects/VideoProjectListView.tsx:282`：`category_id: values.category_id ?? null` → `category_id: values.category_id ?? ''`
4. 回归测试（必须）：
   - **后端**（`backend-services/basic-service/tests/test_video_project_service.py` 或新文件，沿用 `db_session` + `@pytest.mark.asyncio`）：① 已归类 → `UpdateVideoProjectRequest(category_id=None)` 显式 null → 更新后 `category_id is None`；② 已归类 → `category_id=""` → `None`；③ 已归类 → `UpdateVideoProjectRequest(name="新名")` 不带 `category_id` → 原分类保持不变（**缺省不改**）。可选第 ④ 条：ASGI HTTP 层 `PUT {"name":"X","category_id":null}` 断言响应 `data.category_id is None` 且 `GET` 复核为空（仿 `test_video_projects_audit_261202.py:304-329` 的 `app.dependency_overrides[get_db_session]` 模式）。
   - **前端**（`src/components/video/projects/__tests__/`，沿用 `VideoProjectListView.sample.test.tsx` 的 `readFileSync` 源码断言风格）：`ProjectFormDialog.tsx` 的 `handleSubmit` 含 `category_id: categoryId || ''` 且不再含 `categoryId || null`；`VideoProjectListView.tsx` 的 `handleRenameProject` 段含 `values.category_id ?? ''` 且不再含 `?? null` 转发的该字段；可选在 `src/lib/api/__tests__/videoProjects.test.ts` 加一条 `updateVideoProject('p1', { category_id: '' })` 原样透传断言。

### 5. 评审判定

- **根因证据链：闭合。** 引用代码均在失败路径上真实执行，行号与现文一致，三层复现（模型/服务/HTTP）在本轮重跑仍成立；`model_fields_set` 在真实 JSON 解析下的区分能力已独立实测。无未解释的观察项，无遗漏的替代解释。
- **补救范围：唯一且最小。** 采纳方案 C，按 §4 清单实施（仅此 3 处生产代码 + 两组测试）；类型声明不改，`VideoProjectListView.tsx:569` 不动。
- **验收映射：** 「改为未分类后重新打开为空」← 后端 null/空串两条用例 + 前端 `''` 提交断言；「补前后端回归测试覆盖 null/空串两条路径」← §4.4；「缺省不改」← §4.4 后端③。
