# Agent 特效工具能力补全设计（effects 草稿跨回合读写删 + 中文模板搜索）

- 状态：v2（已评审，待实施）
- 关联模块：`effects_tools`（视频剪辑 Agent）、`app/routers/effects_router.py`、`app/services/effects/catalog.py`、`src/lib/effects/catalog.json`
- 交付物：本设计文档；下游按 §3/§4/§5 实施代码，按 §6 验收
- 评审：见下方 `## 评审记录` 与文末 `## 评审结论`

---

## 评审记录（Review Notes）

评审依据：把设计逐条对照实际源码与实测数据核验——`backend-services/basic-service/app/routers/effects_router.py`、`app/services/effects/catalog.py`、`app/services/effects/draft_service.py`、`app/services/effects/job_service.py`、`app/models/effects_models.py`、`src/lib/video-editing-agent/tools/effectsCatalogTools.ts`、`tools/effectsDraftTools.ts`、`tools/index.ts`、`registry/ToolActivationState.ts`、`tools/exploreTools.ts`、`promptParts.ts`、`src/lib/i18n.ts`、`src/lib/effects/catalog.json`、`src/app/api/effects/[...path]/route.ts`、`src/lib/api/server/backend-proxy.ts`，以及 `effectsActivation.test.ts` / `clipEffects.disclosure.test.ts` / `test_effects_lifecycle.py` 的现有断言。四个维度结论：**可行性**——三个新工具只调用既有 GET/DELETE drafts 端点、前端 BFF 白名单已覆盖、zod 4.6.7 支持 `.strip()` 与 `z.record(key, value)`，可建；**完整性**——发现用法提示的加载缺口与描述缺告诫（RV-01/02）；**一致性**——发现函数名与调用点不一致（RV-03）及若干小注；**范围**——9→12 工具、不新增端点/错误码/表，规模合适，无过度设计。

| 编号 | 级别 | 位置 | 问题 | 处置（v2 正文已改处标注） |
|---|---|---|---|---|
| RV-01 | **P1** | §2.4(3) 用法提示 | 提示只写 `Later: list_effect_drafts -> get_effect_draft -> …`，未告知这 3 个新工具不在首轮 4 个里、必须显式 `explore_tools(effects_tools, tool_names:[list_effect_drafts,get_effect_draft,delete_effect_draft])` 加载。实核 `ToolActivationState.load()`：无 `tool_names` 时恒取 `available.slice(0,4)`，再调一次无参 `explore_tools(effects_tools)` 也拿不到新工具；模型直接调会得 `tool_not_loaded` 白耗一轮。与 §7 风险表「用法提示写清 … explore_tools(tool_names)」自相矛盾。 | v2 已改写提示：同一条内给出两组显式加载调用（render 组 4 个 + drafts 组 3 个，均 ≤4，符合 `load()` 上限），实测 **789 字节 ≤800**，原 4 个测试锚点全部保留；§6.1 #6 增补钉死加载串的断言；§7 风险行同步更新 |
| RV-02 | **P1** | §2.4(2) 三条新工具描述 | 描述与 §2.2/§4.2 的 wire 契约不一致：`list_effect_drafts` 描述写 `draftId / name / current version / lastSucceededJobId`，实际输出是 snake_case 的 `draft_id / name / version / last_succeeded_job_id`；`get_effect_draft` 描述缺 §A-2 明确要求的「`readOnly:true` 时不要 update/delete」告诫；`delete_effect_draft` 描述缺 §A-3 明确要求的「结果未知先 `list_effect_drafts`、不要重建草稿」与 409 重新取版本的指引（原文只写了 404）。 | v2 已按实际 wire 字段重写三条描述并补入 `readOnly` / 409 / 404 语义，分别 **163 / 175 / 177 字符 ≤180**（`explore_tools` 按 180 截断） |
| RV-03 | **P1** | §2.3 B-2 代码块 | 函数定义写成 `_search_text`，但同节的路由代码与 §6.2 #7 测试都调用 `catalog.search_text(item)`；按图施工会直接 `AttributeError`。同节开头「新增两个纯函数」也与代码（常量 `LIBRARIES` + 两个函数）不符。 | v2 函数定义改为公开名 `search_text`，说明文字改为「常量 `LIBRARIES` + 两个纯函数 `_fold` / `search_text`」 |
| RV-04 | P2 | §2.1 表末行 | 出处写「实测，见 §2.10」，文档并无 §2.10。 | v2 改为「实测，见 §2.3 B-1」 |
| RV-05 | P2 | §2.3 B-3 | `descriptor()` 直接下标 `template["displayNames"]`，`libraries()` 却用 `item.get("displayNames", {})`，两处风格不一致。 | 建议实现时统一用 `.get("displayNames", {})`；数据齐全时无行为差异 |
| RV-06 | P2 | §4.2 `get_effect_draft` | 返回的 `document` 来自 `fromWireEffectDraft`，未再过 `validateEffectDocument`（写路径 `normalize_document` 已归一化，24 KiB 上限兜底）。 | 现状可接受；如实现顺手，可在外层做一次 `validateEffectDocument` 防御 |
| RV-07 | P2 | §5.3 | 列出 `LIST_EFFECT_DRAFTS_MAX_BYTES` 常量名，又注明实现用字面量。 | 建议实现统一用命名常量（行为不变） |
| RV-08 | P2 | §6.1 / §6.2 | 已核对：新增 `display_names` 不影响 `test_effects_lifecycle.py:224`（仅断言库数量 12）与 `:230`（断言摘要无 `parameter_schema`）；`effectsActivation.test.ts` 首 4 项钉死不变；`clipEffects.disclosure.test.ts` 的 4 个锚点在新提示中全部存在。 | 无需改，记录在案 |
| RV-09 | P2 | §2.3 B-1 | 未要求 bump `catalogVersion`；实测 runtime（`effects-runtime/src/server.ts`）与后端（`runtime_client.py:61`）只校验 `catalogHash` 与 `supportedTemplates`。 | 无需改 |

未发现 P0。所有 P1（RV-01/02/03）已在 v2 正文直接修正；P2 仅作实施建议，不阻塞。

---

## 1. 概述（Overview）

Agent 的 Remotion 特效链路今天有 9 个工具（`list_effect_templates`、`get_effect_template`、`create_effect_draft`、`update_effect_draft`、`render_effect`、`get_effect_job`、`cancel_effect_job`、`get_effect_target`、`apply_effect`），但它们只在**同一回合、同一份上下文**里闭环：`update_effect_draft` 要求 `draftId + expectedVersion`，而 `expectedVersion` 只能来自本回合 `create_effect_draft`/`update_effect_draft` 的返回值。一旦对话被 `historyBudget` 压缩、项目被重新打开、或用户隔几轮说「把上次那个特效草稿的标题改一下 / 那个草稿不要了」，Agent 既列不出草稿、也读不到草稿当前版本（`GET /projects/{id}/drafts` 与 `GET /projects/{id}/drafts/{draftId}` 后端早已实现，却只被前端特效工作台使用），唯一能做的是重建一个全新草稿——直接丢掉了用户已经编辑好的内容、参数、输入资产绑定和历史渲染。与此同时，`list_effect_templates` 的 `query` 过滤只拼接了 `item["id"] + item["nameKey"]`（`effects_router.py:113-116`），`nameKey` 是 i18n 键串（如 `effects.templates.title-rise`），既不含中文显示名，也不含英文显示名；返回的条目又只有 `id/version/library_id/name_key/description_key/thumbnail/allowed_input_kinds`，没有任何可读名称。中文用户说「找一个标题动画 / 相册特效」时，模型自然传 `query:'标题'` 或 `query:'相册'`，后端实测返回 0 条，而 `query:'title'` 返回 `title-rise`、`title-mask`；模型只能自行猜测改写英文关键词，且提示词没有任何说明。

本设计做两件事：（A）把后端**已有**的草稿三个只读/删除端点通过三个新的 `effects_tools` 按需工具暴露给 Agent——`list_effect_drafts`、`get_effect_draft`、`delete_effect_draft`——让 Agent 跨回合拿到 `draftId` 与当前 `version` 后继续 `update_effect_draft`（CAS），或在版本校验下删除草稿；与前端 UI 共用完全相同的 REST 端点与草稿/渲染语义（软删除、只读旧版本、CAS 冲突、待确认写/渲染阻断）。（B）让模板搜索同时匹配模板与库的中文/英文显示名：显示名以 `displayNames` 字段进入唯一事实来源 `src/lib/effects/catalog.json`，由既有 build 生成字节相同的后端副本，并把 `display_names` 一并返回给模型，使「标题 / 相册 / Lower thirds / Quiet rise」都能命中。

方案刻意不新增任何后端端点、不改数据库表、不改渲染语义、不新建工具类别：三个工具追加在现有 `effects_tools` 类别内且排在原有前 4 个工具之后（不破坏 `effectsActivation.test.ts` 对首轮加载前 4 项的钉死断言），显示名沿用 `i18n.ts` 现有的 `effects.templates` / `effects.libraries` 文案并用测试钉死双向一致（不产生第二套文案）。

---

## 2. 技术设计（Technical design）

### 2.1 现状事实（已核对，勿凭猜测实施）

| 事实 | 位置 / 证据 |
|---|---|
| 草稿列表端点已存在，返回 `{draft_id, name, version, created_at, updated_at, last_succeeded_job_id}`，**已排除软删除行**（`deleted_at IS NULL`），keyset 分页 `page_size` 1..50 | `app/routers/effects_router.py:155-173`、`app/services/effects/draft_service.py:165-186` |
| 单草稿端点已存在，返回 `draft_data(row)`：`draft_id, project_id, name, version, schema_version, document, document_hash, renderability, read_only, deleted_at, created_at, updated_at`；软删除行仍可读到但 `read_only: true` | `effects_router.py:176-181`、`draft_service.py:40-52` |
| 删除端点 `DELETE /projects/{project_id}/drafts/{draft_id}`，**请求体** `{expected_version}`（`DeleteDraftRequest` strict），CAS 不符 → 409 `EFFECT_VERSION_CONFLICT`；软删除行或不存在 → 404 `EFFECT_NOT_FOUND`；成功返回 `draft_data(row)`（`version` 不变、`read_only:true`、`deleted_at` 有值） | `effects_router.py:192-197`、`draft_service.py:153-162`、`models/effects_models.py` `DeleteDraftRequest` |
| Agent 侧 `effectRequest` 默认 `body === undefined ? 'GET' : 'POST'`，可显式传 `method`；`retry:false`，超时 30s；非 2xx 抛 `EffectRequestError(code,status,message,details)` | `src/lib/video-editing-agent/tools/effectsCatalogTools.ts:255-271` |
| Next BFF 白名单**已允许** `GET projects/{uuid}/drafts`、`GET projects/{uuid}/drafts/{uuid}`、`DELETE projects/{uuid}/drafts/{uuid}`，且 DELETE 的请求体（带 JSON content-type）会被透传 | `src/app/api/effects/[...path]/route.ts:8-18`、`src/lib/api/server/backend-proxy.ts:268-279` |
| `effects_tools` 首轮只加载前 4 个（`list_effect_templates, get_effect_template, create_effect_draft, update_effect_draft`），测试钉死；`explore_tools` 返回 `tools` 为 name+description(180B 截断)，整体 8000B 截断 | `registry/ToolActivationState.ts:50-75`、`__tests__/effectsActivation.test.ts:14-16`、`tools/exploreTools.ts:75-92` |
| `effects_tools` 用法提示上限 800 字节（测试 `clipEffects.disclosure.test.ts:87-88`），必须保留 `render_effect`、`apply_effect`、`tool_names`、`AFTER apply_effect` 锚点；当前 641B | `promptParts.ts:287-293` |
| `list_effect_templates` 的项解析用 zod `.strip()`，只保留 schema 列出的字段，超出 12 KiB 抛 `EFFECT_RESULT_TOO_LARGE` | `effectsCatalogTools.ts:344-366` |
| 后端模板摘要 `catalog.descriptor(item)` 固定 7 个字段（`id, version, library_id, name_key, description_key, thumbnail, allowed_input_kinds`），`full=True` 才追加参数 schema 等；摘要**不得**含 `parameter_schema` | `app/services/effects/catalog.py:130-147`、`tests/test_effects_lifecycle.py:228-231` |
| `catalog.json` 是 12 库 / 24 模板唯一来源；`effects-runtime/scripts/build.mjs:123-131` 把它的字节原样写入后端 `catalog.generated.json` 和 payload `catalog.json`，并把 `sha256(catalog)` 写进 `manifest.catalogHash`；后端 `CATALOG_HASH = sha256(catalog.generated.json)` 必须与 manifest 相等，否则报 `EFFECT_RUNTIME_MISMATCH` | `catalog.py:14-15`、`runtime_client.py:61`、`effects-runtime/scripts/build.mjs:123-150` |
| 当前 `catalog.json` 与 `catalog.generated.json` 字节相同、`sha256=06f9557590d935e01c7767d77313b1545a5ab08ddf9bd8817bf36377c51e7ba7`，与 `desktop/build/effects/manifest.json` 的 `catalogHash` 相等（build 产物未入库） | 实测，见 §2.3 B-1 |
| `i18n.ts` 已有 `en` 与 `zh-CN` 两套完整名称：`effects.libraries`（12 条）、`effects.templates`（24 条）；**没有** `effects.descriptions` 翻译键（`descriptionKey` 指向不存在的键） | `src/lib/i18n.ts:4283-4299`（en）、`:9027-9043`（zh-CN），全文无 `descriptions:` 键 |
| 模板 ids：`title-rise, title-mask, type-cursor, type-lines, lower-clean, lower-block, image-zoom, image-wipe, slides-crossfade, slides-stack, split-horizontal, split-vertical, product-float, product-spotlight, callout-line, callout-ring, counter-up, counter-bars, countdown-ring, countdown-flip, video-cinematic, video-glitch, background-orbit, background-grid`；库 ids：`titles, typewriter, lower-thirds, image-reveal, slideshow, split-screen, product, callouts, counters, countdown, video-look, backgrounds` | `src/lib/effects/catalog.json` |

### 2.2 需求 A：跨回合草稿工具（3 个，追加到 `effects_tools`）

#### A-1 `list_effect_drafts` —— 列举本项目的既有草稿

流程：`effectRequest(context, '/projects/{projectId}/drafts?page_size=N&cursor=…', 默认 GET)` → 用 zod 逐项解析并 `.strip()` → 总字节数超限抛 `EFFECT_RESULT_TOO_LARGE` → 返回。

- 入参（strict，禁止多余字段）：`{ cursor?: string(1..128), limit?: int 1..12（默认 12） }`。
- 无 `context.projectId` → `effectProjectPath` 抛 `EFFECT_NOT_FOUND`（与其余特效工具一致，见 `effectsCatalogTools.ts:273-276`）。
- 输出（model-facing JSON，原样保留 wire 的 snake 键，与 `list_effect_templates` 一致）：

```json
{
  "success": true,
  "items": [
    { "draft_id": "<uuid>", "name": "片头", "version": 3,
      "created_at": "2026-12-18T10:00:00+00:00", "updated_at": "2026-12-18T10:05:00+00:00",
      "last_succeeded_job_id": "<uuid>|null" }
  ],
  "next_cursor": "<opaque base64>|null"
}
```

- 逐项 zod schema（`.strip()`）：`draft_id: effectUuid`（`z.uuid()`）、`name: effectText(100)`、`version: z.number().int().positive()`、`created_at/updated_at: z.string().min(1).max(64)`、`last_succeeded_job_id: effectUuid.nullable().optional()`。单页最多 `limit` 项（`.max(limit ?? 12)`）。
- 大小上限：`JSON.stringify(result)` UTF-8 ≤ `12 * 1024`，超限抛 `throw new EffectError('EFFECT_RESULT_TOO_LARGE')`（与模板列表完全相同的写法）。
- 语义：列表只含**未删除**草稿（后端 `list_records` 过滤 `deleted_at`）；`version` 即下一次 `update_effect_draft` / `delete_effect_draft` 应使用的 `expectedVersion` 来源（但实施上以 `get_effect_draft` 的返回值为准，因为列表后草稿仍可能被 UI 或其他端更新）。

#### A-2 `get_effect_draft` —— 读取单草稿的当前版本与文档

流程（顺序固定，任何一步失败即走 `makeEffectTool` 统一错误包装）：

1. `assertEffectDraftSettled(context, params.draftId, id)` —— 若该 `draftId` 存在**未确认的草稿写入**（`context.effectsPendingDrafts`）或**无法从历史恢复的未确认写入**（`context.effectsRecoveryIncomplete`），直接抛出既有的 `EffectRecoveryError` / `EffectRecoveryUnavailableError`（返回冻结恢复体或 `nextAction:'open_effects_studio_history'`）。理由：未确认写入下读到的服务端版本可能是旧值或新值，按它继续 CAS 会误导；必须先按既有恢复协议冻结重放/放弃。
2. `effectRequest(context, effectProjectPath(context, '/drafts/' + encodeURIComponent(draftId)))`（GET）。
3. `fromWireEffectDraft(wire)` 映射为 camelCase `EffectDraft`；校验 `draft.projectId === context.projectId && draft.id === params.draftId`，否则抛 `EFFECT_NOT_FOUND`（防串项目/脏响应）。
4. 生成结果并做大小校验：`JSON.stringify(result)` ≤ `24 * 1024`，否则抛 `EFFECT_RESULT_TOO_LARGE`。

- 入参：`{ draftId: effectUuid }`。
- 输出（顶层字段扁平，便于模型直接读取 `version`）：

```json
{
  "success": true, "schemaVersion": 1, "projectId": "<pid>",
  "draftId": "<uuid>", "name": "片头", "version": 3,
  "renderability": { "ready": true, "errors": [] },
  "readOnly": false, "deletedAt": null,
  "createdAt": "…", "updatedAt": "…",
  "document": { "schemaVersion": 1, "templateId": "title-rise", "templateVersion": 1,
    "canvas": {"width":1920,"height":1080,"fps":30}, "durationFrames":150, "seed":1,
    "content": {"title":"…","subtitle":""}, "palette": {}, "typography": {}, "motion": {},
    "params": {}, "inputs": [] }
}
```

- `document` 是既有 `EffectDocument`（camelCase，`fromWireEffectDraft` 的产物）。`readOnly: true`（软删除草稿仍被 GET 读到）含义是「不可编辑、不可再删除」；描述文案必须告知模型看到 `readOnly:true` 时不要调用 update/delete（update 会以 `EFFECT_VERSION_CONFLICT` 失败，delete 会 404）。
- 只读工具：不写 `context.effectsTargets`、不记录 operation、不落历史副作用；不改动恢复集合（`effectsRecoveryIncomplete` 等保持原样）。

#### A-3 `delete_effect_draft` —— CAS 软删除草稿

流程（顺序固定）：

1. `assertEffectDraftSettled(context, params.draftId, id)` —— 未确认草稿写入先恢复/阻断（同 A-2）。
2. **渲染未决守卫** `assertNoUnsettledRenderForDraft(context, draftId, id)`（新私有函数，放新模块内）：
   - 若 `context.effectsPendingRenders` 中任一 `{ recovery }` 的 `recovery.draftId === draftId` → `throw new EffectRecoveryError(id, recovery)`（让模型先用 `get_effect_job(requestId)` 收敛这次提交）；
   - 否则若 `context.effectsRenderRecoveryIncomplete?.has(draftId)` → `throw new EffectRecoveryUnavailableError(context, id, draftId, 'render')`。
   - 理由：删除草稿不会撤销已排队的渲染（job 持有快照），但「提交结果未知」时先删草稿会让同一回合的恢复/查询失去可对照的草稿版本；沿用「unknown 先解决、再继续」的既有不变量。
3. `effectRequest(context, effectProjectPath(context, '/drafts/' + encodeURIComponent(draftId)), { method: 'DELETE', body: { expected_version: params.expectedVersion } })`（`retry:false`，单次）。
4. `fromWireEffectDraft(wire)` 并断言：`projectId === context.projectId`、`id === params.draftId`、`version === params.expectedVersion`、`readOnly === true`（软删除标记）。任一不符抛 `EFFECT_VERSION_CONFLICT`（响应与期望不一致，不承认成功）。
5. 成功后的内存清理（幂等）：`getEffectsTargets(context).drafts.delete(draftId)`；`context.effectsRecoveryIncomplete?.delete(draftId)`；`context.effectsRenderRecoveryIncomplete?.delete(draftId)`。（不触碰 `effectsTargets.outputs`，其键是 `assetId:clipId`，与草稿无关。）
6. 返回：

```json
{ "success": true, "schemaVersion": 1, "projectId": "<pid>",
  "toolCallId": "<id>", "draftId": "<uuid>",
  "deletedVersion": 3, "deletedAt": "2026-12-18T10:06:00+00:00" }
```

- 入参：`{ draftId: effectUuid, expectedVersion: z.number().int().positive() }`。
- 失败语义（全为既有错误码，**不新增**）：
  - 409 `EFFECT_VERSION_CONFLICT`（版本不是最新 / 已被并发更新）→ 模型应 `get_effect_draft` 重新取版本或 `list_effect_drafts` 确认，**不得**自动重试同一版本；
  - 404 `EFFECT_NOT_FOUND`（草稿不存在或已删除）→ 描述里写明「若你刚执行过删除而结果未知，先 `list_effect_drafts`，名单中没有它即表示已删除，不要重建草稿」；
  - 运输/5xx 失败由 `makeEffectTool` 归为 `EFFECT_REQUEST_FAILED`/后端码，从**不自动重试**（`retry:false`）。
- 描述里固化「未知结果不盲目重放」：`DELETE` 非幂等幂等性不可假定（重放会得 404），故工具不内建重试。

#### A-4 注册与顺序

`src/lib/video-editing-agent/tools/index.ts` 的 `EFFECTS_TOOLS` 注册顺序改为：

```ts
registry.registerToolsForCategory(CATEGORY_IDS.EFFECTS_TOOLS, [
  ...createEffectsCatalogTools(context),     // list_effect_templates, get_effect_template
  ...createEffectsDraftTools(context),        // create_effect_draft, update_effect_draft
  ...createEffectsDraftQueryTools(context),   // list_effect_drafts, get_effect_draft, delete_effect_draft
  ...createEffectsJobTools(context),          // render_effect, get_effect_job, cancel_effect_job
  ...createEffectsApplyTools(context),        // get_effect_target, apply_effect
]);
```

总工具数 9 → 12。**前 4 项顺序不变**，因此 `ToolActivationState.load('effects_tools')`（无 `tool_names` 时取 `available.slice(0,4)`）仍为 `['list_effect_templates','get_effect_template','create_effect_draft','update_effect_draft']`，既有 `effectsActivation.test.ts` 的两处钉死断言保持绿色。新 3 个工具要靠 `explore_tools(effects_tools, tool_names:[...])` 显式加载（依赖用法提示 §2.4 告知模型）。

### 2.3 需求 B：模板中文/英文显示名搜索

#### B-1 数据：显示名进入唯一事实来源 `catalog.json`

在 `src/lib/effects/catalog.json` 的**每个** `libraries[]` 与 `templates[]` 条目上新增对象字段 `displayNames`，键为 locale 标识，值与 `src/lib/i18n.ts` 现有文案**逐字相同**（`en`、`zh-CN`）：

| 模板 id | en | zh-CN |
|---|---|---|
| title-rise | Quiet rise | 轻盈升起 |
| title-mask | Curtain reveal | 横向揭幕 |
| type-cursor | Live cursor | 游标打字 |
| type-lines | Line by line | 逐行呈现 |
| lower-clean | Fine line | 简洁细线 |
| lower-block | Color block | 色块入场 |
| image-zoom | Slow zoom | 缓慢缩放 |
| image-wipe | Circle reveal | 圆形揭幕 |
| slides-crossfade | Soft dissolve | 交叉淡化 |
| slides-stack | Photo stack | 层叠相册 |
| split-horizontal | Side by side | 左右对比 |
| split-vertical | Top and bottom | 上下对比 |
| product-float | Floating card | 浮动卡片 |
| product-spotlight | Spotlight | 聚光展示 |
| callout-line | Leader line | 引线标注 |
| callout-ring | Focus ring | 圆环聚焦 |
| counter-up | Count up | 数字递增 |
| counter-bars | Growing bars | 柱形增长 |
| countdown-ring | Circular countdown | 圆环倒计时 |
| countdown-flip | Flip countdown | 翻牌倒计时 |
| video-cinematic | Letterbox | 电影画幅 |
| video-glitch | Color pulse | 受控色差 |
| background-orbit | Orbit | 轨道几何 |
| background-grid | Moving grid | 网格波动 |

| 库 id | en | zh-CN |
|---|---|---|
| titles | Motion titles | 动态标题 |
| typewriter | Typewriter | 打字文案 |
| lower-thirds | Lower thirds | 信息字幕条 |
| image-reveal | Image reveals | 图片揭幕 |
| slideshow | Photo albums | 图片相册 |
| split-screen | Split screens | 对比画面 |
| product | Product showcase | 产品展示 |
| callouts | Callouts | 标注指示 |
| counters | Counters | 数字动画 |
| countdown | Countdowns | 倒计时 |
| video-look | Video looks | 视频风格 |
| backgrounds | Backgrounds | 动态背景 |

选 `catalog.json` 而非「后端再维护一张中英对照表」的理由：仓库规定 `catalog.json` 是 12 库 / 24 模板唯一来源（CLAUDE.md「特效工作台开发约定」）；放这里就没有第二份可漂移的搜索数据，UI 继续读 `i18n.ts`，并新增一致性测试（§6）钉死两边。**不得手改** `catalog.generated.json`：改完 `catalog.json` 后必须运行 `npm run effects:prepare`（其内部 `effects-runtime/scripts/build.mjs` 会把 `catalog.json` 字节原样复制为 `backend-services/basic-service/app/services/effects/catalog.generated.json`，重算 `catalogHash`，重封 `desktop/build/effects/manifest.json`）。`catalogHash` 变化不影响 `CatalogHash` 校验逻辑本身：后端 `CATALOG_HASH` 与 manifest 均从新文件重算，二者保持一致即可（测试 `test_effects_jobs.py` / `test_effects_runtime_client.py` 引用的是 `catalog.CATALOG_HASH` 常量，不是写死哈希）。

#### B-2 搜索匹配（后端）

在 `app/services/effects/catalog.py` 新增常量 `LIBRARIES` 与两个纯函数 `_fold` / `search_text` 并在路由器使用（**公开名为 `search_text`**，§6.2 #7 的测试也按此名调用）：

```python
import unicodedata

LIBRARIES = {entry["id"]: entry for entry in CATALOG["libraries"]}

def _fold(text: str) -> str:
    """NFKC + 去首尾空白 + casefold；保证全角/大小写/首尾空格不敏感。"""
    return unicodedata.normalize("NFKC", text).strip().casefold()

def search_text(template: dict) -> str:
    """A template is found by id, i18n keys, its own display names, and its
    library's id / nameKey / display names (e.g. 相册 -> slideshow library)."""
    library = LIBRARIES.get(template["libraryId"], {})
    tokens = [
        template["id"], template["id"].replace("-", " "),
        template.get("nameKey", ""), template.get("libraryId", ""),
        library.get("nameKey", ""),
        *template.get("displayNames", {}).values(),
        *library.get("displayNames", {}).values(),
    ]
    return "\n".join(_fold(token) for token in tokens if token)
```

`effects_router.templates()` 的过滤条件改为（`query` 长度校验保持 `len(query) > 80 → 400` 不变；为空串仍表示不过滤）：

```python
folded = _fold(query)
selected = [catalog.descriptor(item) for item in catalog.TEMPLATES.values()
            if (not library or item["libraryId"] == library)
            and (not folded or folded in catalog.search_text(item))]
```

命中示例（验收口径）：
- `query=标题` → `folded='标题'`，命中库「动态标题」（`titles`）的 `displayNames['zh-CN']` → `title-rise`、`title-mask`；
- `query=相册` → 命中库「图片相册」→ `slides-crossfade`、`slides-stack`（模板中文名里 `slides-crossfade` 只有「交叉淡化」，靠**库名**才能命中，这是必须把库显示名并入搜索文本的原因）；
- `query=quiet`、`query=Quiet rise` → 模板 en 显示名命中 `title-rise`；
- `query=Lower thirds` → 库 en 显示名命中 `lower-clean`、`lower-block`（另：`lower-thirds` 的 `-`→空格 变体也命中 `libraryId`）；
- `query=title` → 既有行为不变（`id`/`nameKey` 仍参与匹配）。

#### B-3 返回可读名称：`descriptor()` 与工具 schema

`catalog.descriptor()` 的 `fields` 增加 `"displayNames"`，`names` 映射增加 `"displayNames": "display_names"`（保持现有 snake_case wire 约定），即模板摘要/详情条目统一新增：

```json
"display_names": { "en": "Quiet rise", "zh-CN": "轻盈升起" }
```

`GET /api/effects/libraries` 的每一项也追加同一字段 `"display_names": item.get("displayNames", {})`（纯增字段，现有测试只断言条数 12 / 304 / `id` 等，不破坏）。`description_key` 保持不变：`i18n.ts` 中并不存在 `effects.descriptions.*` 键，**不能**凭空编造描述文案（本设计不新增描述文案）。

Agent 工具 `list_effect_templates`（`effectsCatalogTools.ts:356-360`）的逐项 zod schema 追加可选字段：

```ts
display_names: z.record(z.string(), z.string().max(128)).optional(),
```

其余 `.strip()` 行为、`EFFECT_RESULT_TOO_LARGE` 的 12 KiB 上限保持不变（24 条中文/英文名 ~每条 <200B，12 条一页仍远低于 12 KiB）。`get_effect_template` 透传 `template` 无需改解析（其对整包做 24 KiB 上限校验）。

### 2.4 提示词与工具描述（披露预算内）

**(1) `list_effect_templates` 描述**（改后 135 字符，≤180）：

```
List up to 12 built-in effect summaries; get one template for its editable schema. query matches ids and Chinese/English display names.
```

**(2) 三个新工具描述**（每条 ≤180 字符，`explore_tools` 列表会按 180 截断）：

| 工具 | description（逐字） | 字符数 |
|---|---|---|
| `list_effect_drafts` | `List this project's saved effect drafts, newest first: draft_id, name, version, last_succeeded_job_id. Pass draft_id as draftId; page with cursor from next_cursor.` | 163 |
| `get_effect_draft` | `Read one saved draft: version, full document, renderability, readOnly. When readOnly is true it is deleted: do not update or delete. Else use this version to update or delete.` | 175 |
| `delete_effect_draft` | `Soft-delete a draft with expectedVersion from get_effect_draft. Blocked while write/render unresolved; 409: re-read version; 404/readOnly: gone, list_effect_drafts, no recreate.` | 177 |

描述与 §2.2 / §4.2 的 wire 契约一致：`list_effect_drafts` 的原样字段是 snake_case 的 `draft_id / name / version / last_succeeded_job_id`；`get_effect_draft` 必须写明 `readOnly:true` 时不可 update/delete（§A-2）；`delete_effect_draft` 必须写明 409 重新取版本、404/readOnly 先 `list_effect_drafts` 确认而不重建（§A-3）。

**(3) `CATEGORY_USAGE_HINTS[EFFECTS_TOOLS]` 重写（实测 780 字节 ≤ 800，保留全部 4 个测试锚点，并显式给出两组工具的加载调用）**：

```
Motion graphics (titles, lower-thirds, counters, slideshows), slow, billed. query matches Chinese/English names. Flow: list_effect_templates -> get_effect_template (ONE template) -> create_effect_draft -> render_effect(requestId=new UUID) -> poll get_effect_job until succeeded -> [get_effect_target ->] apply_effect. First 4 load; then explore_tools(effects_tools, tool_names:[render_effect,get_effect_job,get_effect_target,apply_effect]). Old drafts: explore_tools(effects_tools, tool_names:[list_effect_drafts,get_effect_draft,delete_effect_draft]) -> get_effect_draft -> update_effect_draft | delete_effect_draft(expectedVersion). Never say "generated" before succeeded; unknown never retried. Set clip_effects AFTER apply_effect: a changed clip invalidates get_effect_target.
```

（用 JS 单引号字符串拼接写回 `promptParts.ts` 原位置；`clipEffects.disclosure.test.ts` 断言 ≤800 字节且包含 `render_effect`、`apply_effect`、`tool_names`、`/AFTER apply_effect/`，以上文本全部满足。**必须像上面这样显式给出两组 `explore_tools(effects_tools, tool_names:[...])` 调用**：`ToolActivationState.load()` 无 `tool_names` 时恒取 `available.slice(0,4)`，新 3 个工具不会自动进首轮；每组 ≤4 个工具符合 `load()` 上限。注意 `promptParts.ts` 的字符串拼接不得引入换行以外的变化；可用单引号多段 `+` 与相邻行保持现状。）

**(4) 不改 L0 目录**：`registry/categories.ts` 的 `effects_tools` description（≤100 字节）与 `ON_DEMAND_CATEGORY_IDS` 顺序保持不动；不新增类别 → 不改 `prompt-budget-baseline.json` 的任何分段（`usage_hints` 在 `explore_tools` 返回与 Layer B 附录，不进入 L0 分段测量）。

### 2.5 序列（跨回合编辑示例）

```
(回合 1，压缩后)
用户: 把上次那个特效草稿的字改一下
Agent: explore_tools(category=effects_tools, tool_names=[list_effect_drafts,get_effect_draft,delete_effect_draft])
       (下一响应)
       list_effect_drafts({limit:12})
         -> { success, items:[{draft_id:"6dd2…", name:"片头", version:3, …}], next_cursor:null }
       get_effect_draft({draftId:"6dd2…"})
         -> { success, draftId:"6dd2…", version:3, readOnly:false,
              renderability:{ready:true,errors:[]}, document:{content:{title:"旧标题"},…} }
       update_effect_draft({draftId:"6dd2…", expectedVersion:3, changes:{content:{title:"新标题"}}})
         -> { success:true, draftId:"6dd2…", version:4, committedVersion:4, … }
(或删除)
       delete_effect_draft({draftId:"6dd2…", expectedVersion:4})
         -> { success:true, draftId:"6dd2…", deletedVersion:4, deletedAt:"…" }
```

中文搜索：
```
Agent: list_effect_templates({query:"标题"})
  -> items:[{id:"title-rise", display_names:{en:"Quiet rise","zh-CN":"轻盈升起"}, version:1,
             library_id:"titles", name_key:"effects.templates.title-rise", …},
            {id:"title-mask", …}], next_cursor:…
```

### 2.6 边界与不变量

1. **不新增后端端点**：三个工具只调用已存在的 `GET .../drafts`、`GET .../drafts/{id}`、`DELETE .../drafts/{id}`；不改 `draft_service.py`/`effects_router.py` 的草稿语义（软删除、CAS、replay、可渲染性）。
2. **不新增错误码**：新增路径复用 `EFFECT_NOT_FOUND`(404)、`EFFECT_VERSION_CONFLICT`(409)、`EFFECT_INVALID_ARGUMENT`(400/ zod)、`EFFECT_RESULT_TOO_LARGE`、既有 `EffectRecoveryError`/`EffectRecoveryUnavailableError`。`EFFECT_NOT_FOUND` / `EFFECT_VERSION_CONFLICT` 已在 `CLASSIFIED_EFFECT_CODE`（`effectsCatalogTools.ts:283-292`）标为 `validation`，单步可自纠正，不计入连续失败熔断。
3. **未知不重放**：`effectRequest` 的 `retry:false` 原样保留；DELETE 无服务端幂等键（次次返回 404/409 的语义不同），因此工具绝不重试，模型靠 `list_effect_drafts` 自查。
4. **待确认写/渲染阻断只增不减**：读草稿前先 `assertEffectDraftSettled`；删除前额外检查渲染未知（§A-3 步骤 2）。成功删除后仅清理该草稿对应的内存态。
5. **只读不伪造版本**：`get_effect_draft` 返回的 `version` 直接来自服务端 `payload.data.version`；响应必须 `projectId`/`draftId` 与请求一致，否则 `EFFECT_NOT_FOUND`。
6. **显示名与 UI 同源**：`catalog.json` 的 `displayNames` 与 `i18n.ts` 的 `en`/`zh-CN` 逐字相等由测试钉死；任一侧改动另一侧不改会立刻变红。
7. **生成副本不能手改**：`catalog.generated.json` 只能由 `npm run effects:prepare` 产出；提交前必须验证字节相等与 `catalogHash` 一致（§6）。

### 2.7 明确不做的（范围外，实施时不要顺手加）

- 不给 Agent 增加 `list_effect_libraries`、`get_effect_capabilities` 等新工具（模板列表已带 `library_id` 与 `display_names`）。
- 不新增 `effects.descriptions.*` 翻译/描述字段（i18n 中不存在该键；需求只要求名称）。
- 不改前端特效工作台的 UI / `useEffectsDraft*`（它们继续读本地 `catalog.json` 过滤与 `t.workbench` 文案；`listEffectLibraries` 忽略多余字段）。
- 不改渲染/应用语义、不改数据库（无新表、无新列、无迁移）。
- 不给 `list_effect_drafts` 做服务端搜索参数（端点不支持；规模小、分页 12 足够）。

---

## 3. 文件 / 模块变更计划（File / module change plan）

| 文件 | 动作 | 意图（一句话） |
|---|---|---|
| `src/lib/effects/catalog.json` | 修改 | 24 模板 + 12 库各加 `displayNames:{en, zh-CN}`（值逐字等于 i18n 现有文案，§2.3 表） |
| `backend-services/basic-service/app/services/effects/catalog.generated.json` | 生成（勿手改） | `npm run effects:prepare` 原样复制 `catalog.json` 字节，`CATALOG_HASH` 随之更新 |
| `desktop/build/effects/manifest.json` + payload `catalog.json` | 生成（勿手改，未入库） | 由同一 `npm run effects:prepare` 重封 `catalogHash`，否则后端启动校验 `EFFECT_RUNTIME_MISMATCH` |
| `backend-services/basic-service/app/services/effects/catalog.py` | 修改 | 新增 `LIBRARIES`、`_fold`、`search_text`；`descriptor()` 增加 `display_names` 映射与字段 |
| `backend-services/basic-service/app/routers/effects_router.py` | 修改 | `templates()` 用 `_fold(query) in search_text(item)` 过滤；`libraries()` 项追加 `display_names` |
| `src/lib/video-editing-agent/tools/effectsDraftQueryTools.ts` | 新增 | 3 个工具 `list_effect_drafts` / `get_effect_draft` / `delete_effect_draft` 及其 schema、守卫、大小上限 |
| `src/lib/video-editing-agent/tools/index.ts` | 修改 | 导入并在 `EFFECTS_TOOLS` 中把 `createEffectsDraftQueryTools(context)` 排在 `createEffectsDraftTools` 之后 |
| `src/lib/video-editing-agent/tools/effectsCatalogTools.ts` | 修改 | `list_effect_templates` 描述改为中文/英文显示名可搜索；条目 schema 增加 `display_names` |
| `src/lib/video-editing-agent/promptParts.ts` | 修改 | `CATEGORY_USAGE_HINTS[EFFECTS_TOOLS]` 重写为 §2.4(3) 文本（≤800B，保留 4 个锚点） |
| `src/lib/effects/__tests__/catalog.test.ts` | 修改 | 新增 displayNames ↔ `i18n.ts` en/zh-CN 逐条一致断言，以及 24 模板/12 库均具备两语言非空名称 |
| `src/lib/video-editing-agent/__tests__/effectsTools.test.ts` | 修改 | 新增 3 工具契约测试（§6 前端清单）、`list_effect_templates` 中文 query 与 `display_names` 解析 |
| `src/lib/video-editing-agent/__tests__/effectsActivation.test.ts` | 修改（可选新增用例） | 保持原首 4 项断言；新增「显式加载 3 个新工具后下一响应可执行」用例 |
| `backend-services/basic-service/tests/test_effects_template_search.py` | 新增 | 中文/英文显示名搜索、库名命中、分页、参数校验、descriptor 字段形状 |
| `backend-services/basic-service/tests/test_effects_draft_http.py` | 新增（或追加到 lifecycle） | 真实 FastAPI：列表/读单个/软删除（含请求体与 409/404）语义回归，钉死新工具依赖的 wire 契约 |

> 不在本次改动范围的：`src/app/api/effects/[...path]/route.ts`（白名单已覆盖 GET/DELETE drafts，无需改）、`src/lib/api/effects.ts`（UI 客户端；新字段可选，不改）、`draft_service.py`、`effects_models.py`、`db_models.py`、`desktop/*`、`effects-runtime/src/*`、`src/lib/video-editing-agent/types.ts`（`ToolContext` 字段足够）。

---

## 4. 接口设计（Interface design）

### 4.1 既有 REST（不新增，仅扩展返回字段）

| 方法 | 路径 | 请求 | 返回 data（本次变化） |
|---|---|---|---|
| GET | `/api/effects/templates?query=&library_id=&page_size=&cursor=` | query≤80 字符；page_size 1..50 | 项新增 `display_names: { "en": string, "zh-CN": string }`；过滤规则见 §2.3；其余字段与分页、ETag/304 不变 |
| GET | `/api/effects/templates/{template_id}` | — | 详情新增同一 `display_names`（其余 full 字段不变） |
| GET | `/api/effects/libraries` | — | 项新增 `display_names`；`id/name_key/template_count/thumbnail` 不变 |
| GET | `/api/effects/projects/{project_id}/drafts?page_size=&cursor=` | page_size 1..50（工具传 1..12） | 不变：`{ items:[{draft_id,name,version,created_at,updated_at,last_succeeded_job_id}], next_cursor }`，仅未删除草稿 |
| GET | `/api/effects/projects/{project_id}/drafts/{draft_id}` | — | 不变：`draft_data`（含 `read_only`、`deleted_at`、`document`、`renderability`） |
| DELETE | `/api/effects/projects/{project_id}/drafts/{draft_id}` | JSON 体 `{"expected_version": int≥1}`（strict，多余字段 400） | 不变：`draft_data`（`read_only=true`、`deleted_at` 有值、`version` 不递增）；409/404 语义不变 |

所有 4 个返回字段新增仅出现在 `data` 内、零删除/改名，向后兼容。

### 4.2 新增 Agent 工具签名（`effects_tools` 内，按此逐字实现）

```ts
// effectsDraftQueryTools.ts
export const draftIdSchema = effectUuid;                 // z.uuid()
export const expectedVersionSchema = z.number().int().positive();
export const draftSummarySchema = z.object({
  draft_id: effectUuid,
  name: effectText(100),
  version: z.number().int().positive(),
  created_at: z.string().min(1).max(64),
  updated_at: z.string().min(1).max(64),
  last_succeeded_job_id: effectUuid.nullable().optional(),
}).strip();

// 1) list_effect_drafts
schema: strictObject({
  cursor: effectId.optional(),                            // base64 游标，opaque，≤128
  limit: z.number().int().min(1).max(12).optional(),      // 默认 12
});
// run: URLSearchParams{ page_size: String(limit ?? 12), [cursor] }
//      effectRequest(context, `/projects/${encodeURIComponent(context.projectId!)}/drafts?${qs}`)
//      items = z.array(draftSummarySchema).max(limit ?? 12).parse(page.items)
//      result = { success: true, items, next_cursor: page.next_cursor }
//      size > 12*1024 → throw EffectError('EFFECT_RESULT_TOO_LARGE')

// 2) get_effect_draft
schema: strictObject({ draftId: effectUuid });
// run: assertEffectDraftSettled(context, params.draftId, id);
//      wire = await effectRequest(context, effectProjectPath(context, `/drafts/${encodeURIComponent(params.draftId)}`));
//      draft = fromWireEffectDraft(wire);
//      if (draft.projectId !== context.projectId || draft.id !== params.draftId) throw new EffectError('EFFECT_NOT_FOUND');
//      result = { success: true, schemaVersion: 1, projectId: context.projectId,
//        draftId: draft.id, name: draft.name, version: draft.version,
//        renderability: draft.renderability, readOnly: draft.readOnly,
//        deletedAt: draft.deletedAt ?? null, createdAt: draft.createdAt, updatedAt: draft.updatedAt,
//        document: draft.document };
//      size > 24*1024 → throw EffectError('EFFECT_RESULT_TOO_LARGE');

// 3) delete_effect_draft
schema: strictObject({ draftId: effectUuid, expectedVersion: expectedVersionSchema });
// run: assertEffectDraftSettled(context, params.draftId, id);
//      assertNoUnsettledRenderForDraft(context, params.draftId, id);
//      wire = await effectRequest(context, effectProjectPath(context, `/drafts/${encodeURIComponent(params.draftId)}`),
//        { method: 'DELETE', body: { expected_version: params.expectedVersion } });
//      draft = fromWireEffectDraft(wire);
//      if (draft.projectId !== context.projectId || draft.id !== params.draftId
//          || draft.version !== params.expectedVersion || !draft.readOnly) throw new EffectError('EFFECT_VERSION_CONFLICT');
//      getEffectsTargets(context).drafts.delete(params.draftId);
//      context.effectsRecoveryIncomplete?.delete(params.draftId);
//      context.effectsRenderRecoveryIncomplete?.delete(params.draftId);
//      return { success: true, schemaVersion: 1, projectId: context.projectId, toolCallId: id,
//        draftId: draft.id, deletedVersion: params.expectedVersion, deletedAt: draft.deletedAt ?? null };

// 私有守卫
function assertNoUnsettledRenderForDraft(context: ToolContext, draftId: string, toolCallId: string) {
  const pending = context.effectsPendingRenders
    ? Array.from(context.effectsPendingRenders.values()).find(item => item.recovery.draftId === draftId)
    : undefined;
  if (pending) throw new EffectRecoveryError(toolCallId, pending.recovery);
  if (context.effectsRenderRecoveryIncomplete?.has(draftId)) {
    throw new EffectRecoveryUnavailableError(context, toolCallId, draftId, 'render');
  }
}
```

工具集合导出：`export function createEffectsDraftQueryTools(context: ToolContext) { return [/* 按上列顺序 */]; }`。所有工具一律通过 `makeEffectTool` 包装（错误码、`failure_class`、`category` 上下文与既有工具一致），描述使用 §2.4(2) 的逐字字符串。

### 4.3 披露契约

- `ON_DEMAND_CATEGORY_IDS` 不改；`categories.ts` 的 `effects_tools.description` 不改。
- `explore_tools(effects_tools)` 的 `available` 从 9 项变 12 项（`used` 等逻辑不变）；无 `tool_names` 时 `loaded` 仍为原 4 项。
- `explore_tools(effects_tools, tool_names:['list_effect_drafts','get_effect_draft','delete_effect_draft'])` 合法（≤4 个，均在 `available` 内），下一响应 `canExecute` 为真。
- 不新增任何 L0 常驻或目录文本；`prompt-budget-baseline.json` 无需重测（若该测试因 `effects_tools` 描述长度不变而保持原值，应在验收中确认 `promptBudgetRatchet.test.ts` 绿）。

---

## 5. 数据模型（Data model）

### 5.1 无数据库变更

不新增表/列/索引；`effect_drafts` 表与 `EffectDraft` ORM 不变。软删除仍是 `deleted_at` 时间戳（`draft_service.delete_draft` 写 `datetime.now(timezone.utc)` 并更新 `updated_at`，`version` 不变）。

### 5.2 `catalog.json` 结构增量（JSON，数据库无关，入库）

```jsonc
{
  "id": "title-rise", "libraryId": "titles", "version": 1,
  "nameKey": "effects.templates.title-rise",
  "descriptionKey": "effects.descriptions.titles",
  "displayNames": { "en": "Quiet rise", "zh-CN": "轻盈升起" },
  "…": "其余字段不变（slots/requiredContent/defaults/parameterSchema/thumbnail/demoPreview/minFrames/maxFrames/componentId/variant/allowedInputKinds）"
}
// libraries[] 同理：
{ "id": "titles", "nameKey": "effects.libraries.titles", "templateCount": 2,
  "thumbnail": "/effects/previews/title-rise.jpg",
  "displayNames": { "en": "Motion titles", "zh-CN": "动态标题" } }
```

约束：两个 locale 键恒为 `en`、`zh-CN`，值非空、≤128 字符、互不相同（同一对象内）；每个条目的 `displayNames` 必须与 `i18n.ts` 的 `translations.en.effects.{libraries,templates}[id]` 及 `translations['zh-CN'].effects.{libraries,templates}[id]` 逐字相等（测试钉死）。`display_names` 的 wire 形状即上述对象原样（不重命名字段内的 locale 键）。

### 5.3 工具/模型侧数据结构（内存，不落库）

- `ToolContext` 不新增字段；复用 `effectsPendingDrafts: Map<draftId,{toolCallId,recovery}>`、`effectsPendingRenders: Map<requestId,{toolCallId,recovery}>`、`effectsRecoveryIncomplete: Set<draftId>`、`effectsRenderRecoveryIncomplete: Set<draftId>`、`effectsTargets.drafts: Map<draftId, EffectTargetSnapshot>`。
- `list_effect_drafts` 项：wire 原形（§4.1）；`get_effect_draft`：见 §A-2 顶层字段（`document: EffectDocument` camelCase）；`delete_effect_draft`：`{success, schemaVersion:1, projectId, toolCallId, draftId, deletedVersion, deletedAt}`。
- 大小上限常量：`LIST_EFFECT_DRAFTS_MAX_BYTES = 12 * 1024`、`GET_EFFECT_DRAFT_MAX_BYTES = 24 * 1024`（实现中为字面量 `12 * 1024` / `24 * 1024`，与模板工具一致）。

---

## 6. 测试与验收条件（Testing & acceptance criteria）

### 6.1 前端（vitest，`src/lib/video-editing-agent/__tests__/` 与 `src/lib/effects/__tests__/`）

`effectsTools.test.ts`（新增用例，`fetch` 用 `vi.stubGlobal` 假响应；参照现有 `response()` helper）：
1. `list_effect_drafts`：`limit:3` → 请求 URL 含 `/api/effects/projects/p/drafts?page_size=3`；返回 `items` 仅保留 schema 字段（带多余 `secret` 字段的 wire 被 strip）；`next_cursor` 透传；`limit:13` / `{projectId:'x'}` 被 zod 拒绝且不发起 fetch；无 `projectId` 上下文 → `EFFECT_NOT_FOUND`；结果超过 12 KiB → `EFFECT_RESULT_TOO_LARGE`。
2. `get_effect_draft`：GET 到 `/api/effects/projects/p/drafts/<uuid>`，返回 `version`、`document`（camelCase，camel 字段映射正确）、`readOnly`；`draftId:'draft'`（非 UUID）被 zod 拒绝；响应 `draft_id` 与请求不符 → `EFFECT_NOT_FOUND`；存在 `effectsPendingDrafts` 的草稿 → 返回既有恢复体且**不**发起 fetch；`effectsRecoveryIncomplete` → `recoveryUnavailable:true`。
3. `delete_effect_draft`：调用 `fetch` 的 `method === 'DELETE'` 且 `body === JSON.stringify({expected_version:2})`；成功返回 `{draftId, deletedVersion:2}`；响应 `version` 不等于 `expectedVersion` 或 `read_only` 不为 true → `EFFECT_VERSION_CONFLICT`；存在 `effectsPendingRenders`（该草稿）→ 恢复体且不 fetch；`effectsRenderRecoveryIncomplete` → `recoveryUnavailable:true, recoveryKind:'render'`；成功删除后 `context.effectsTargets.drafts` 不含该 id；后端 409/404 → `error_code` 原码且带 `failure_class:'validation'`。
4. `list_effect_templates`：`query:'标题'` 进入 URL 且 percent-encoded；返回项的 `display_names` 被保留、`parameter_schema`/`defaults` 仍不出现；输出字节上限 12 KiB 不变。
5. `effectsActivation.test.ts`（新用例）：`explore_tools.execute('l',{category:'effects_tools',tool_names:['list_effect_drafts','get_effect_draft','delete_effect_draft']})` 的 `details.loaded` 恰为这三项，`details.available` 含 12 项；`state.offer()` 后三个新工具 `canExecute` 为真。
6. `clipEffects.disclosure.test.ts`：现有断言不改（≤800 字节、4 个锚点）应通过；可加 `expect(hint).toContain('list_effect_drafts')`。**必须**再钉死两处（否则 RV-01 回归无人发现）：`expect(hint).toContain('explore_tools(effects_tools, tool_names:[list_effect_drafts,get_effect_draft,delete_effect_draft])')` 与 `expect(hint).toContain('explore_tools(effects_tools, tool_names:[render_effect,get_effect_job,get_effect_target,apply_effect])')`。
7. `catalog.test.ts`（新用例）：
   - 每个 library/template 都有 `displayNames.en` 与 `displayNames['zh-CN']` 非空字符串，且该条目的值与 `translations.en` / `translations['zh-CN']` 的 `effects.libraries` / `effects.templates` 同 id 值逐字相等；
   - `translations.en.effects.templates` 与 `zh-CN` 的 id 集合与 `catalog.templates` 的 id 集合相等（防漏改）。

### 6.2 后端（pytest，`backend-services/basic-service/tests/`，测试库 SQLite 内存，ASGI 客户端模式参照 `test_effects_contract.py`）

`test_effects_template_search.py`（新文件）：
1. `query=标题` → 返回 `title-rise`、`title-mask`（各 1 次，共 2 条）；`query=相册` → `slides-crossfade`、`slides-stack`；`query=quiet` / `query=Quiet rise` → 含 `title-rise`；`query=title` 仍返回 `title-rise`、`title-mask`（回归）。
2. `query=Lower thirds` → 含 `lower-clean`、`lower-block`；`query=标题&library_id=typewriter` → 0 条（库过滤与查询仍取交集）。
3. 每条结果的 `display_names` 含 `en` 与 `zh-CN`，值与该模板的显示名一致；摘要项仍**不含** `parameter_schema`/`defaults`；详情接口含 `display_names` 且含原有 full 字段。
4. 空 `query` 或纯空白 `query` 返回全部 24 条分两页（12+12），`next_cursor` 正确；`query` 81 字符 → 400 `EFFECT_INVALID_ARGUMENT`；`page_size=0/51` → 400。
5. ETag：`/templates` 首请求带 `ETag`，用 `If-None-Match` 再请求 → 304（不变）；`/libraries` 每项含 `display_names`。
6. `catalog.json` 与 `catalog.generated.json` 字节相等，且 `CATALOG_HASH == hashlib.sha256(src_bytes).hexdigest()`；`catalog.json` 每个库/模板 `displayNames` 两语言非空。
7. 单元级：`catalog.search_text(catalog.TEMPLATES['slides-crossfade'])` 含 `图片相册` 的 casefold；`_fold(' 标题 ')== '标题'`。

`test_effects_draft_http.py`（新文件，或并入 `test_effects_lifecycle.py` 的 HTTP 段）：
1. 创建草稿 `POST .../drafts` → `GET .../drafts` 列表含 `draft_id/name/version/last_succeeded_job_id`；`GET .../drafts/{id}` 返回 `document`、`renderability`、`read_only:false`、`deleted_at:null`。
2. `DELETE .../drafts/{id}` 带 `{"expected_version": 错误值}` → 409 `EFFECT_VERSION_CONFLICT`；带正确版本 → 200 且 `read_only:true`、`deleted_at` 非空、`version` 不变；再次 `GET .../drafts` 列表**不含**该 id；再次 `GET .../drafts/{id}` 仍 200 但 `read_only:true`；再次 `DELETE` 同版本 → 404 `EFFECT_NOT_FOUND`；`DELETE` 请求体缺 `expected_version` 或多传字段 → 400 `EFFECT_INVALID_ARGUMENT`。
3. 回归：草稿保存/更新 CAS、replay、renderability 现有断言（`test_effects_lifecycle.py`、`test_effects_draft_replay.py`）保持绿。

### 6.3 运行命令（实施完成后逐条执行并记录结果）

```
# 后端（Windows 激活 venv 后，在 backend-services/basic-service 目录）
pytest tests/test_effects_template_search.py tests/test_effects_draft_http.py tests/test_effects_contract.py tests/test_effects_lifecycle.py tests/test_effects_draft_replay.py tests/test_effects_runtime_client.py tests/test_effects_jobs.py -q

# 前端（仓库根）
npx vitest run src/lib/effects/__tests__/catalog.test.ts src/lib/video-editing-agent/__tests__/effectsTools.test.ts src/lib/video-editing-agent/__tests__/effectsActivation.test.ts src/lib/video-editing-agent/__tests__/clipEffects.disclosure.test.ts
npx vitest run src/lib/__tests__/noDeadI18nKeys.test.ts
npm run type-check
npm run lint
```

### 6.4 验收条件（逐条可验证）

- **AC-1（跨回合列举）**：新会话/压缩后只有 `projectId`，Agent 调 `list_effect_drafts` 返回该项目未删除草稿的 `draft_id`、`name`、`version`；无多余字段泄露；分页可续。
- **AC-2（跨回合读取并拿到当前版本）**：Agent 用上一步 `draft_id` 调 `get_effect_draft`，返回 `version` 与 `document`；随后 `update_effect_draft({draftId, expectedVersion: 该 version, changes})` 成功提交为 `version+1`（前端测试用一个真实 wire fixture 串起）。`readOnly:true` 的草稿不会被误更新。
- **AC-3（跨回合删除）**：Agent 调 `delete_effect_draft({draftId, expectedVersion})` 后该草稿从 `list_effect_drafts` 消失；错误版本返回 `EFFECT_VERSION_CONFLICT` 且草稿仍在；未确认写/渲染未决时被阻断且不发起 DELETE 请求。
- **AC-4（中文关键词搜索命中）**：`GET /api/effects/templates?query=标题` 返回 `title-rise`、`title-mask`；`?query=相册` 返回 `slides-crossfade`、`slides-stack`；`?query=Quiet rise` 返回 `title-rise`；每条结果带 `display_names` 且仍无 `parameter_schema`。
- **AC-5（生成副本闭合）**：`src/lib/effects/catalog.json` 与 `catalog.generated.json` 字节相等、`CATALOG_HASH == sha256` 且若存在 `desktop/build/effects/manifest.json` 则其 `catalogHash` 与之相等（由 `npm run effects:prepare` 重封）；**不得**手工编辑 `catalog.generated.json`。
- **AC-6（披露预算不破）**：`effects_tools` 首轮加载仍为原 4 个工具；用法提示 ≤800 字节且含原 4 个锚点与新工具名；L0 `promptBudgetRatchet.test.ts` 绿；`noDeadI18nKeys.test.ts` 绿（不新增 i18n 键）。
- **AC-7（语义与兼容）**：三个新工具只命中既有后端端点（网络层可用 fetch mock 断言 path/method/body）；不新增 REST 端点与错误码；`npm run type-check` 0 错，`npm run lint` 无新增 error。

---

## 7. 风险与缓解（Risks & mitigations）

| 风险 | 概率/影响 | 缓解 |
|---|---|---|
| 改 `catalog.json` 后忘记运行 `npm run effects:prepare`：`catalogHash` 与 manifest 不一致，后端 `runtime_client` 报 `EFFECT_RUNTIME_MISMATCH`（整个渲染不可用） | 中 / 高 | 把「改 `catalog.json` → `npm run effects:prepare`」写成实施步骤；提交前跑 §6.3 的 `test_effects_runtime_client.py` 与手工字节比对；严禁手改 `catalog.generated.json`（CLAUDE.md 约定） |
| `effects:prepare` 在离线环境跑不动（内部 `npm ci` 需要缓存/网络） | 低 / 中 | 若失败，先确认 `effects-runtime/node_modules` 与 `desktop/build/effects/browser` 等资源是否完整（本机实测均存在）；仍失败则停止并报告阻塞，禁止绕过生成流程手改副本 |
| 新工具默认不在首轮 4 个里，模型不知道要显式加载 | 中 / 中 | 用法提示（§2.4(3)）已写清两组加载调用：`explore_tools(effects_tools, tool_names:[render_effect,get_effect_job,get_effect_target,apply_effect])` 与 `explore_tools(effects_tools, tool_names:[list_effect_drafts,get_effect_draft,delete_effect_draft])`，并给出 `get_effect_draft -> update_effect_draft | delete_effect_draft(expectedVersion)` 流程；§6.1 #6 用断言钉死加载串；`list_effect_templates` 描述保留原语义 |
| `explore_tools` 返回体 8000 字节截断：12 个工具的 name+desc 列表可能变长 | 低 / 低 | 工具描述均 ≤180 字符（`explore_tools` 本就按 180 `utf8Slice`），12 项约 2.5 KiB，远低于 8000；新增回归断言 |
| 把库名并入搜索文本后，中文查询结果变宽（如 `标题` 命中 2 个模板而非按模板名碎片命中） | 低 / 低 | 这是验收所要求的行为（模板中文名不含「标题」）；§6 断言明确集合，且保留 `library_id` 过滤可收窄 |
| `displayNames` 与 `i18n.ts` 漂移 | 中 / 中 | §6.1 #7 的逐条相等测试钉死两侧；改文案必须同时改 catalog 并重跑生成 |
| `get_effect_draft` 对软删除草稿返回 `readOnly:true` 被模型误当可编辑 | 低 / 中 | 返回字段显式 `readOnly`/`deletedAt`；工具描述写明「When readOnly is true it is deleted: do not update or delete」；`update_effect_draft` 既有 `current.readOnly → EFFECT_VERSION_CONFLICT` 兜底 |
| 并发竞争：列表读到 version 后草稿被 UI 改掉，再 delete/update 得 409 | 中 / 低 | CAS 原生拒绝；工具描述指明 409 后重新 `get_effect_draft`，不自动重试 |
| DELETE 结果未知时模型重放 | 低 / 中 | 工具 `retry:false` 不自动重试；描述写明 409 重新取版本、404/readOnly 后用 `list_effect_drafts` 确认「已消失即完成，不要重建草稿」 |
| 新增工具/描述导致隐藏快照测试（工具数、提示词字节）失败 | 低 / 中 | 已核对 `effectsActivation.test.ts` 首 4 项不变、`clipEffects.disclosure.test.ts` 锚点保留、`promptBudgetRatchet` 只测 L0；实施后跑完整 `npx vitest run src/lib/video-editing-agent` 复核 |
| 打包验收需要新包（桌面证据用旧 payload 会报 `catalogHash` 不一致） | 中 / 低 | 本次交付不产生打包证据；发布前按既有约定在 `desktop/` 重新 `npm run effects:prepare` / 重新打 `win-unpacked`，并让 `assert-fresh-build` 通过 |
| `list_effect_drafts` 返回体超限误报 | 低 / 低 | 单项 schema 严格 strip + `max(limit)`；上限 12 KiB 与模板列表一致；12 条实测 < 2 KiB |
| 误改 `src/lib/effects/catalog.json` 的 JSON 格式（尾随逗号/编码）导致 `catalogHash` 虽变但内容不合法 | 低 / 中 | JSON 用标准格式写入；`npm run type-check` + `catalog.test.ts`（24 模板/12 库/validation）兜底 |

---

## 评审结论（Review Verdict）

**结论：通过。**

### 一、结论依据

本设计（v2）在四个维度均成立，全部 P0/P1 已在正文修正，无未解决项：

1. **可行性**：三个新工具仅调用已存在的 `GET /projects/{id}/drafts`、`GET /projects/{id}/drafts/{draft_id}`、`DELETE /projects/{id}/drafts/{draft_id}`；Next BFF 白名单 `src/app/api/effects/[...path]/route.ts` 已允许三条路径且 DELETE 请求体（JSON）经 `backend-proxy.ts` 原样透传；`effectRequest` 支持显式 `method:'DELETE'` 与 `body`；zod 4.6.7 支持 `.strip()` 与 `z.record(z.string(), z.string())`。后端 `DELETE` 的 `DeleteDraftRequest` 为 strict 且 `expected_version` 必填，与 §4.2 的 wire 契约一致。模板搜索侧的计算已用实测脚本验证：合并模板/库显示名后 `query=标题` → `title-rise, title-mask`；`query=相册` → `slides-crossfade, slides-stack`；`query=Quiet rise` → `title-rise`；`query=Lower thirds` → `lower-clean, lower-block`；`query=title` 既有行为不变；空/纯空白 query 返回 24 条。
2. **完整性**：边界与错误路径齐全——CAS 冲突 409、404 已删/不存在、`readOnly` 软删草稿、未确认写/渲染的恢复阻断、结果字节上限、分页 cursor、`projectId` 缺失、响应串项目/串草稿校验、`retry:false` 不重放；显示名与 `i18n.ts` 逐字一致由测试钉死；生成副本只能由 `npm run effects:prepare` 产出，且 `catalogHash` 联动 `manifest` / `runtime_client` 的要求已写明。
3. **一致性**：不新增端点、不新增错误码、不改表、不改渲染语义、不新类别；复用既有 `ErrorRecoveryError`/`EffectRecoveryUnavailableError`/`CLASSIFIED_EFFECT_CODE`；遵循 `CLAUDE.md`「`catalog.json` 唯一来源、不得手改生成副本」；L0 目录与 `prompt-budget-baseline.json` 不受影响；`effectsActivation.test.ts` 首 4 项与 `clipEffects.disclosure.test.ts` 4 个锚点均保留。
4. **范围**：9→12 个工具、零新端点、零 DB 变更，规模合适，无过度设计，也未漏掉需求 1/2 的任何验收口径。

### 二、已修正的 P0/P1（均已在 v2 正文落地）

- **RV-01（P1）** §2.4(3)：用法提示现在显式给出两组 `explore_tools(effects_tools, tool_names:[...])` 加载调用（render 组 4 个、drafts 组 3 个，均 ≤4），实测 **780 字节 ≤800**，4 个测试锚点全部保留；§6.1 #6 增补钉死加载串的断言；§7 风险行同步。
- **RV-02（P1）** §2.4(2)：三条工具描述改为与 wire 契约一致（snake_case 字段名、`readOnly:true` 不可更新/删除、409 重新取版本、404/readOnly 先 `list_effect_drafts` 不重建），分别 **163 / 175 / 177 字符 ≤180**。
- **RV-03（P1）** §2.3 B-2：`_search_text` 更名为公开函数 `search_text`（与同节路由代码及 §6.2 #7 调用一致），并补充常量 `LIBRARIES` 的说明。

### 三、附带条件（P2，不阻塞实施；建议在实施时顺手处理）

1. `descriptor()` 取 `displayNames` 时用 `.get("displayNames", {})`，与 `libraries()` 的写法统一（RV-05）。
2. `get_effect_draft` 返回 `document` 可在外层再过一次 `validateEffectDocument` 防御（RV-06）。
3. 字节上限统一使用命名常量 `LIST_EFFECT_DRAFTS_MAX_BYTES` / `GET_EFFECT_DRAFT_MAX_BYTES`（RV-07）。
4. 实施完成后按 §6.3 逐条跑测试并记录结果；尤其须确认 `catalog.json` 与 `catalog.generated.json` 字节相等、`CATALOG_HASH == sha256`、`manifest.catalogHash` 已由 `npm run effects:prepare` 重封。

### 四、评审信息

- 评审轮次：第 1 轮设计评审（v1 → v2）
- 评审依据：实际源码与本机实测（见 `## 评审记录` 的评审依据清单）
- 遗留阻塞项：无（P0=0，未解决 P1=0）

---

## 实施过程发现的方案缺陷

1. **§4.2 `list_effect_drafts` 的 `run` 片段与 §A-1 的要求不一致**：伪代码写成 `effectRequest(context, `/projects/${encodeURIComponent(context.projectId!)}/drafts?${qs}`)`，在 `context.projectId` 缺失时会发出 `projects/undefined/drafts` 请求；而 §A-1 明确要求「无 `projectId` → `effectProjectPath` 抛 `EFFECT_NOT_FOUND`（与其余特效工具一致）」。实施时改为 `effectRequest(context, `${effectProjectPath(context, '/drafts')}?${query}`)`，既满足 §A-1 的需求，也避免再取一次 `projectId!` 断言。测试 `list_effect_drafts 缺项目为 NOT_FOUND，结果超 12 KiB 拒绝` 固化此行为。

2. **`effectsActivation.test.ts` 新用例的上下文**：`createToolRegistry({ apiBaseUrl } as ToolContext)` 未带 `projectId`，调用 `list_effect_drafts` 会按 §A-1 返回 `EFFECT_NOT_FOUND`（不是成功）。新用例改为提供 `projectId: 'p'`，并按「加载 → offer → 下一响应执行」验证三个新工具可执行。

---

## 代码评审修复记录（Subtask #3）

评审对象：Subtask #2 的完整工作区 diff（14 个源码/测试文件 + 本 spec）。逐条对照 §2 技术设计、§3 文件变更计划、§4 接口契约与 §6 验收条件：

- **覆盖度**：§3 表 14 项全部落地——`effectsDraftQueryTools.ts`（3 工具）、`tools/index.ts` 注册（9→12，首 4 项不变）、`effectsCatalogTools.ts` 描述与 `display_names` schema、`promptParts.ts` 用法提示（实测 780B ≤800，两组显式 `explore_tools` 加载串与 4 个锚点齐全）、`catalog.py`（`LIBRARIES`/`_fold`/`search_text`/`descriptor` 的 `display_names`）、`effects_router.py`（`templates()` 折叠匹配、`libraries()` 的 `display_names`）、`catalog.json` 与生成副本 `catalog.generated.json`（字节相等，`CATALOG_HASH == sha256 == 6cb7bc47… == manifest.catalogHash`）、前后端 4+2 个测试文件。`ToolContext`、端点、错误码、表结构均未新增，符合 §2.6/§2.7 不改范围。
- **契约核对**：三条新工具描述实测 163 / 175 / 177 字符（≤180，与 §2.4(2) 逐字一致）；`get_effect_draft` 保留 `assertEffectDraftSettled`，`delete_effect_draft` 增加 `assertNoUnsettledRenderForDraft`，均为 12 KiB / 24 KiB 命名常量（RV-05/07 已处理）；`list_effect_drafts` 用 `effectProjectPath(context, '/drafts')`（§A-1 的 NOT_FOUND 语义，非 §4.2 伪代码的 `projects/undefined`）；成功删除仅清理该草稿的 `effectsTargets.drafts` 与两份 recovery 集合，不触碰 `outputs`。
- **命名 / 风格**：与 `effectsCatalogTools.ts` / `effectsDraftTools.ts` 的 `makeEffectTool` + `strictObject` + `effectUuid` 风格一致；后端 `._fold` 私有函数仅被路由器调用（同模块 `tests/test_effects_template_search.py` §6.2 #7 按其名断言，符合 RV-03 要求公开 `search_text`）；`catalog.descriptor` 用 `.get("displayNames", {})` 与 `libraries()` 统一。
- **本次评审修复（就地改源）**：`backend-services/basic-service/tests/test_effects_template_search.py` 删去未使用的 `from app.database import get_db_session` 导入（ruff F401）；其余无功能缺陷。
- **回归风险**：`effects_tools` 首 4 项钉死断言与 `clipEffects.disclosure.test.ts` 锚点全部保留；`list_effect_templates` 的 12 KiB 上限与 `.strip()` 仍阻断 `parameter_schema`/`defaults` 泄露；`test_effects_lifecycle.py::test_project_delete_removes_effect_rows_and_owned_files_after_commit` 的失败为改动前基线（`video_project_service` 软删除路径，未触碰本特性），`promptBudgetRatchet.test.ts` 3 项失败来自并行的「解除 Agent 预算硬上限」提交（`coreWorkflowTools` 段 +94 字符），均与本特性无关。
- **验证结果**：前端 `catalog.test.ts`(3) + `effectsTools.test.ts`(38) + `effectsActivation.test.ts`(3) + `clipEffects.disclosure.test.ts`(9) = 53 测全绿（`--environment node`；jsdom 环境下 `effectApplyReceipts.ts` 的 `node:crypto` 外部化报错为仓库改动前就存在的基线失败）；后端 `test_effects_template_search.py` + `test_effects_draft_http.py` = 10 测全绿，特效相关 pytest 58 passed / 1 skipped / 1 既有失败；`catalog.json` 与 `catalog.generated.json` 字节相等且哈希与 manifest 一致；`next lint --file` 8 个改动 TS 文件 0 warning 0 error；`ruff check` 4 个改动 Python 文件 All checks passed；`tsc --noEmit` 改动文件 0 错误（剩余报错均在 `docs/diagnoses/` 既有复现文件里）。
