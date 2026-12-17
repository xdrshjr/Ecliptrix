# cached_materials 过期 ready 行启动恢复与 404/409 请求风暴消除设计

> 状态：待实施设计稿（v2，经设计评审修订；本节点只产出设计，不修改业务代码）
> 版本：**v2**（2026-12-17，v1 评审后修订，P0/P1 全部回写正文）
> 范围：本地 FastAPI 后端（`backend-services/basic-service`）+ Next.js 前端（`src/`）
> 依据：2026-12-16 本地运行日志与 SQLite 只读统计；代码位置按当前工作区核对

## 评审记录

> 评审对象：v1 设计；评审依据：逐条对照当前工作区源码与既有测试门禁。所有 P0/P1 已在正文修正，
> 处标注「（v2 修订）」。

| 编号 | 级别 | 维度 | 问题 | 修订 |
|---|---|---|---|---|
| RV-01 | **P0** | 可行性（构建门禁） | `backend-services/basic-service/tests/test_line_budgets_bw.py` 的 `GROWTH_LIMITS["main.py"] = 2`：相对 git HEAD 最多净增 **2** 行。实测当前 `app/main.py` 磁盘 904 行 = HEAD 904 行（余量 2 行）。v1 §3.1 给出的 6 行 `try/except` 片段会让净增变 +6，`test_existing_files_do_not_grow_past_limit[main.py-2]` 直接变红。 | §3.1 改为在 `material_download_service.py` 新增模块级 `recover_cached_materials_on_startup()`（内部延迟导入单例、`try/except` 记日志、永不抛出），`main.py` 的 lifespan 只加 **1 行** `await recover_cached_materials_on_startup()`（在 `purge_expired_trash_on_startup()` 之后），净增 1 ≤ 2；§4 / §7.1-12 / §8 同步。 |
| RV-02 | **P1** | 完整性 / 可行性 | `web` 源的缓存行按 `(source, source_id)` 与 `url` **都查不到**：库内 `source_id = "web-" + sha256[:24]`、`source_url = 远端 final_url`；前端 `metadata.sourceId` 是 provenance uuid、`url` 是本地缓存路径（`webToolAdapter.localMaterial`）。revalidate 会把这些行判成 `missing`，拿不到 `remote_url`，与 §3.4「pexels/web/freesound 条目回填 remote_url」矛盾；且 `missing` 被映射为 failed 清坏链接后无远程源可回退。 | §3.3 增加**第三级匹配**：`cache_url` 经既有 `_resolve_cache_url_to_disk` 解析为磁盘文件，在同 `source`、同父目录下按文件名匹配 `local_path`；§3.4 增加 `missing` 时的前端 remote 兜底（`metadata.originalUrl` / `metadata.provenance.final_url`，仅 http(s)）。 |
| RV-03 | **P1** | 完整性 | `resolveSequencePlaybackUrl.ts:147-151` 与 `selectPlaybackUrl.ts:209-215` 都**优先**读 `metadata.localResolvedUrl`，再读 `cacheUrl`。v1 的补丁表只在「无 remote_url」分支删除 `metadata.localResolvedUrl`；有 remote_url 时旧的死 `localResolvedUrl` 仍排第一 → 404 照旧。 | §3.4 补丁表：**任何非 ready 补丁都必须删除指向 `cached_materials/`（或等于被清 `cacheUrl`）的 `metadata.localResolvedUrl`**，与是否回填 remote_url 无关。§6 同步。 |
| RV-04 | **P1** | 完整性（影响 AC-3） | 只改 `MaterialItem` 不会清已上轨片段的时间线快照：`TimelineItem.tsx:321`（filmstrip 源）与 `:376`（波形源）都走 `selectPlaybackUrl(item, …)`（读 `item.url / item.cacheUrl / item.serverUrl / item.metadata.localResolvedUrl` 快照）；`resolveSequencePlaybackUrl` 在 live material 无候选 URL 时还会回退 `seq.url`。持久化的 `item.cacheUrl` 仍是死文件路径，打开项目后 filmstrip 抽帧 / 波形仍请求 `cached_materials/*.mp4|mp3` → 404 无法归零。 | §3.4 新增**时间线片段引用修复**（纯函数 `repairTimelineItemMediaRefs` + `useTimelineStore.importFromData` 同形替换，不写撤销栈）：对同 `materialId` 的 item 快照，清掉等于被清缓存路径的 `cacheUrl / url / serverUrl / metadata.localResolvedUrl`，有远程源时回填 `url / serverUrl`。新增测试 7.2-7；§4 / §8 同步。 |
| RV-05 | **P1** | 完整性 | 补丁表把 `pending` / `downloading` 也清空 `cacheUrl` / `storageKey` 并映射为 `pending` / `downloading`；但 `shouldPrefetch`（`useRemoteMaterialPrefetch.ts:292-294`）对二者返回 `false`，没有任何流程会接手轮询 → 素材停留在永久 spinner；且后端明确「下载中不修改行」，清掉正在写入的 `cacheUrl` 存在竞态。 | §3.4 补丁表：`pending` / `downloading` **一律不产生补丁（返回 `null`）**；`mapStatus` 只把 `failed` / `missing` 映射为 `'failed'`。§8 增加「崩溃遗留 pending/downloading 行不在本次范围」风险行。 |
| RV-06 | **P1** | 一致性 | 分批表述自相矛盾：§3.4 说「一次 `http.post`」，§8 风险表说「201 条以上按每批 200 条切片顺序发送」。 | 统一为：hook 对候选**顺序**分批（每批 ≤200），常见素材数 ≤200 时即 1 次请求；响应 `entry.index` 是全局索引，按索引回填。AC-3 改为「候选 ≤200 条时为 1 次 `POST /api/material/revalidate`」。 |
| RV-07 | P2 | 表述 | §3.2「正常 ready 行零写入、零额外 stat 成本可接受：一次 `os.path.isfile`」自相矛盾。 | 改为「仅 `ready` 行做 1 次 `os.path.isfile`；健康 ready 行零写入」。 |
| RV-08 | P2 | 边界 | revalidate 请求项 `source/source_id/url/cache_url` 全空时语义未定义。 | §5.1 定为 **422**（每项至少要能定位：`(source, source_id)` 或 `url` 或 `cache_url` 之一非空）。 |
| RV-09 | P2 | 测试隔离 | `thumbnailFailureMemory` 的模块级内存 Map 会在同文件用例间泄漏（`localStorage` 清空不会清内存 Map）。 | §7.2-3 要求每个用例 `beforeEach/afterEach` 调 `clearThumbnailFailureMemory()`。 |
| RV-10 | P2 | 范围说明 | 崩溃进程遗留的 `pending` / `downloading` 行（无下载线程继续）本次不修复，启动恢复只处理 `status='ready'`。 | 在 §8 显式列为「已知边界/后续项」，不在本次 AC 内。 |
| RV-11 | P2 | 接口完整 | `POST /api/material/revalidate` 未给响应模型，OpenAPI 与测试契约不稳定。 | §5.1 增加 `MaterialRevalidateResponse` / `MaterialRevalidateEntry` pydantic 模型并声明 `response_model`。 |
| RV-12 | P2 | 测试隔离 | `ProjectThumbnail.test.tsx` 改写后仍用 `vi.useFakeTimers()`，若忘记 `clearThumbnailFailureMemory()` 会污染后续用例。 | 7.2-4 明确 `afterEach(clearThumbnailFailureMemory)`，且现有「项目卡片点击/菜单」用例不受影响（该用例不触发 error）。 |

## 1. 概述

`cached_materials` 表记录远程素材（pexels、freesound、web、workspace、url 等）下载到本地的
缓存行。当前数据库快照显示：682 条带 `local_path` 的行里有 **664 条 `status='ready'` 但磁盘
文件已不存在**（pexels 426、freesound 111、web 89、workspace 33、url 5）；`storage/cached_materials`
下只剩 `freesound`（6 个文件）与 `workspace`（12 个文件），`pexels` 子目录整体缺失。这导致打开
项目列表/项目时：

- 19 次 `GET /api/storage/files/cached_materials/pexels/*.mp4` → 404（前端拿着已持久化的
  `cacheUrl` 直接去取已经不存在的同源文件）；
- 一次项目列表加载中 42 次 `GET /api/video-projects/{id}/thumbnail` → 409
  （`project_thumbnail_media.py` 的 `_STATUSES`：`SOURCE_UNAVAILABLE`/`STALE` → 409），15 个
  不同项目全部退化成渐变占位；重试 `&retry=1` 仍然 409。

根因有四处，缺一不可：

1. `MaterialDownloadService._recover_research_cache`（`material_download_service.py:516-536`）
   只查询 `CachedMaterial.source == "web"` 的 ready 行做「文件缺失 → failed」修复；pexels、
   freesound、workspace、url 的 ready 行在同一个启动里根本不会被检查，永远保持 ready 却指向
   不存在的文件。
2. 这个恢复入口 `recover_research_cache_async` 还被绑在 `app/main.py` 的 web research 可选
   初始化 `try` 块里（`main.py:199-232`），并且先判断 `(cache_dir / "web").is_dir()` 才执行
   （`material_download_service.py:511-514`）——只要 web 目录不存在或 web research 初始化抛错，
   连 web 自己的修复也不会跑。
3. 查询侧不自愈：`_lookup_impl` 返回行时不检查 `local_path` 是否存在，`local_url_for` 只是把
   `local_url` 变成 `None`；`/api/material/lookup` 于是可能返回 `status='ready', local_url=None`，
   `RemoteMaterialPrefetchAdapter.runPoll` 把 `ready` 当终态直接返回，前端拿到 ready 却不更新
   `cacheUrl`，旧的死链接一直留在 `MaterialItem` 上。
4. 缩略图与播放路径无「确定性失败」记忆：`ProjectThumbnail` 对任何一次图片 error 都在 3 秒后
   无条件重试一次；而选中源只剩已缺失的缓存行时，`resolve_thumbnail_source` 每次都返回
   `SOURCE_UNAVAILABLE`（409）。于是每个项目卡片每次列表加载都会重复打出 409；素材面板/时间线
   也反复请求已失效的同源缓存 URL 得到 404。

本设计做四件事：**(A)** 启动恢复覆盖所有 `source` 的 `status='ready'` 行，统一按文件存在性
复核并置为 `failed`（`error_message='cached_file_missing'`）；**(B)** 查询时惰性自愈，任何
`ready` 行被读到但文件缺失即落库修正，从而让 `enqueue` 的 `failed → pending` 重新下载路径
自然生效；**(C)** 新增批量复核接口 `POST /api/material/revalidate`，项目打开时由前端校验
持久化的 `cacheStatus='ready'` 缓存引用，一次请求把死 `cacheUrl` 清掉并回填可用的远程源
（消除 19 次 404）；**(D)** 缩略图自动请求增加按 `(projectId, updatedAt)` 的失败记忆，失败
后不再盲目定时重试，重复打开列表不再产生 409 风暴。

## 2. 现状核对（代码级）

| 位置 | 核对结果 | 本设计用法 |
|---|---|---|
| `app/services/material_download_service.py:511-536` | `_recover_research_cache` 只查 `source == "web"`；对文件缺失的 ready 行置 `failed` + `error_message="cached_file_missing"`；同时清理 `web/` 目录下未被引用的生成文件 | 保留其 web 目录文件清理；把状态修复抽为共享 helper，供所有 source 复用 |
| `app/main.py:199-232` | 恢复调用位于可选 web research 的 `try` 内 | 新增无条件启动步骤（独立 try/except，失败只记日志，不阻塞启动） |
| `material_download_service.py:293-319` | `_lookup_impl` 直接返回行，不校验文件 | 取出共享 `_find_row` 后加惰性自愈 `_heal_stale_ready_row` |
| `material_download_service.py:321-341` | `local_url_for`：非 ready 或文件不存在返回 `None` | 不改语义（现有单测依赖）；自愈后行状态为 failed，路径自然返回 None |
| `material_download_service.py:166-230` | `_enqueue_impl` 遇到 `row.status == "failed"` 会改回 `pending`、清 `error_message` 并 `_submit` 重新下载 | 「转为 failed 后查询能触发重新下载」的既有机制，不新增下载器 |
| `app/routers/material_router.py:176-230` | `/api/material/lookup` 原样回传 `row.status`；失败行回传 `error_message` | 自愈后 lookup 返回 `failed + cached_file_missing + local_url=None`，前端能识别为终态 |
| `app/services/project_thumbnail_media.py:120-143` | 依次试本地引用 → `(source,source_id)` 缓存行 → url 缓存行；只有 `status='ready'` 且 `local_url_for` 非空才用，否则 `SOURCE_UNAVAILABLE`（409） | 不改 409 语义（既有测试固定）；由前端失败记忆停止重复请求 |
| `app/routers/storage_files_router.py:321-325` | 文件不存在返回 404 | 通过前端复核清掉死 `cacheUrl` 避免请求 |
| `src/components/video/projects/ProjectThumbnail.tsx:42-64` | 自动图 error → 占位，3 秒后无条件 `&retry=1` 重试一次 | 改为失败记忆 + 不自动定时重试 |
| `src/components/video/hooks/useRemoteMaterialPrefetch.ts:277-300,395-429` | `cacheStatus==='ready' && cacheUrl` 直接跳过预取；`handleProgress` 只在有 `local_url` 时写 `cacheUrl`，failed 时不清旧值 | 增加打开项目时的复核 hook；failed 补丁清 `cacheUrl` |
| `src/components/video/lib/resolveSequencePlaybackUrl.ts`、`selectPlaybackUrl.ts` | 播放首选 `cacheUrl`（`purpose:'preview'`），本地引用会被当作可播放 | 复核后把死缓存引用清掉并尽量回填远程源 |

## 3. 技术设计

### 3.1 后端：启动恢复覆盖所有 source（A）

新增公开方法 `MaterialDownloadService.recover_cached_materials_async()`（通过既有
`_dispatch` 在下载专属后台事件循环执行），内部 `_recover_cached_materials()`：

1. 单一查询：`select(CachedMaterial).where(CachedMaterial.status == "ready")`（`status` 有索引），
   不走逐源循环。数据上限约 682 行，同步 `Path.is_file()` 的 stat 成本可忽略。
2. 对每一行：`local_path` 为空/空白，或 `Path(local_path).is_file()` 为假（不存在、是目录、
   断链）→ `row.status = "failed"`，`row.error_message = "cached_file_missing"`；其余保持不动。
3. 单事务提交；只统计、不改其他列（`file_size` / `width` / `height` / `local_path` 保留供诊断）。
4. 记录一条汇总日志：`cached_materials 启动复核：检查 N 行，修复 M 行（按 source 计数）`，
   不逐行刷日志。
5. 幂等：同一状态下反复调用不会再改任何行；不删除任何行、不删除任何磁盘文件（除既有 web
   目录未提交文件清理）。

共享 helper `_heal_stale_ready_row(row) -> bool` 与 `_missing_local_file(row) -> bool` 同时供
3.1 与 3.2 使用；原 `_recover_research_cache` 的状态修复段改为调用该 helper，行为不变。

**调用位置（v2 修订，RV-01）**：`app/main.py` 的 `lifespan` 中在 `await init_db()` 与
`await purge_expired_trash_on_startup()` 之后、其它可选能力初始化之前，只加 **1 行**：

```python
await recover_cached_materials_on_startup()
```

`recover_cached_materials_on_startup()` 是 `material_download_service.py` 模块级新增的
`async def`，内部完成延迟导入单例与 `try/except`（失败只 `logger.error(..., exc_info=True)`，
永不抛出）：

```python
async def recover_cached_materials_on_startup() -> None:
    try:
        await get_material_download_service().recover_cached_materials_async()
    except Exception as exc:  # noqa: BLE001 — 启动复核失败不得阻塞启动
        logger.error(f"cached_materials 启动复核失败（不阻塞启动）: {exc}", exc_info=True)
```

**为什么不能把 try/except 写在 main.py**（RV-01）：`tests/test_line_budgets_bw.py` 的
`GROWTH_LIMITS["main.py"] = 2` 是行数棘轮，v1 的 6 行块会让 `test_existing_files_do_not_grow_past_limit`
变红。1 行调用净增 1 ≤ 2，且在 HEAD 904 行的基线上立刻可验证。

这保证与 web research 是否启用、`web/` 目录是否存在、web 初始化是否抛错都无关。原 web
research 块中的 `recover_research_cache_async()` 保留（仅负责 `web/` 目录的孤儿文件清理，以及
同一状态修复的幂等重复）。

### 3.2 后端：查询时惰性自愈（B）

把 `_lookup_impl` 中「先按 `(source, source_id)`，再按 `source_url`」的查询抽成
`_find_row(session, url, source, source_id)`。`_lookup_impl` 拿到 `row` 后：

```
if row is not None and self._heal_stale_ready_row(row):
    await session.commit()
    logger.warning(f"cached_materials 自愈：source={row.source} id={row.source_id} "
                   f"文件中缺失，已置 failed(cached_file_missing)")
```

- 返回同一 `row`（此时 `status == "failed"`、`error_message == "cached_file_missing"`），
  调用方 `/api/material/lookup` 立即看到 failed、`local_url=None`。
- 若之后有人/流程对该 `(source, source_id)` 调 `enqueue`：`_enqueue_impl` 的
  `row.status == "failed"` 分支会置 `pending` 并 `_submit` 重新下载——满足「统一转为 failed
  并在查询时能触发重新下载」。
- 只在文件真的缺失时才写库；仅 `ready` 行做 1 次 `os.path.isfile`，健康 ready 行零写入（v2 修订，RV-07）。
- `_lookup_by_url_impl` 已有存在性过滤（返回 None），不改；`local_url_for` 保持纯函数不改。

### 3.3 后端：新增批量复核接口 `POST /api/material/revalidate`（C 的后端）

前端项目打开时不可能逐条调 `/api/material/lookup`（19+ 次往返）。提供一次批量复核：

- 请求：`{"items": [{source?, source_id?, url?, cache_url?}, ...]}`，`items` 非空，最多 200 条
  （Pydantic `max_length=200`，超出 422）；`model_config = {'extra': 'forbid'}`。
- **每项定位键（v2 修订，RV-02）**：至少给 `(source, source_id)`、`url`、`cache_url` 之一；
  三者全空 → 422。按以下优先级查行：
  1. `(source, source_id)` 精确匹配；
  2. `url` 匹配 `source_url`（按 `created_at desc` 取第一条，与 `_lookup_impl` 相同）；
  3. **`cache_url` 磁盘路径匹配（新增）**：`cache_url` 经既有 `_resolve_cache_url_to_disk`
     解析成真实文件路径（越界/不存在 → 跳过），取其 `(parent 目录, 文件名)`，在同 `source`
     （取 URL 的 `/cached_materials/<source>/` 段）且同父目录的 `ready` 行里按 `local_path`
     的文件名匹配。这是为了让 `web` 源（`source_id="web-"+sha256[:24]`、`source_url=远端
     final_url`，前端 `metadata.sourceId` 是 provenance uuid、`url` 是本地缓存路径、只有
     `cacheUrl` 能对上库内行）也能被定位到并拿到 `remote_url`。
  三级都查不到 → `status="missing"`。
- `cache_url` 解析依赖 `MaterialDownloadService._resolve_cache_url_to_disk`（已存在，带
  `..`/symlink 越界防护）；对文件已不存在的行解析会返回 `None`，此时退回到按
  `cache_url` **字符串**与行上的 `local_url_for(row)` 派生值比对一次（纯字符串，不碰磁盘），
  仍能命中 `ready` 但文件缺失的 `web` 行。
- 含 `ready` 且文件缺失 → 走 `_heal_stale_ready_row` 置 failed 并提交（同 3.2 语义），返回
  `status="failed", error_message="cached_file_missing", local_url=None`。
- 返回行的 `local_url` 用 `svc.local_url_for(row)` 派生；`remote_url` = `row.source_url` 当它
  以 `http://` / `https://` 开头，否则 `null`（供前端回填被清掉的本源地址）。
- 服务端实现为 `MaterialDownloadService.revalidate_async(items) -> list[dict]`，单次
  `_dispatch`、单 session；顶层 `asyncio.gather` 不做并发写，避免 SQLite 锁竞争。
- 路由层空列表 → 400（与 `/ingest` 一致：`items must be a non-empty list`）。
- **响应模型（v2 修订，RV-11）**：`MaterialRevalidateEntry`（`index: int`、`source: str`、
  `source_id: str`、`status: str`、`local_url: Optional[str]`、`remote_url: Optional[str]`、
  `error_message: Optional[str]`）+ `MaterialRevalidateResponse`（`success: bool`、
  `items: List[MaterialRevalidateEntry]`），路由声明 `response_model=MaterialRevalidateResponse`。
  `index` 是请求 `items` 中的**全局序号**（分批发送时，hook 用全局索引回填）。

BFF：新增 `src/app/api/material/revalidate/route.ts`，一行式
`export const { POST } = createPassthroughRoute('/api/material/revalidate')`（与现有
`src/app/api/material/lookup/route.ts` 同形，默认 JSON 缓冲透传，无需 streaming）。

### 3.4 前端：项目打开时批量复核持久化的 ready 缓存引用（C 的前端）

新增纯函数模块 `src/components/video/lib/cacheRevalidation.ts`：

- `isStaleCacheCandidate(material)`：`material.cacheStatus === 'ready'` 且
  `material.cacheUrl` 非空且（去掉协议头后）以 `/api/storage/files/cached_materials/` 开头。
- `buildRevalidateItems(materials)`：对候选去重（按 `${source}::${source_id}` 或 `cacheUrl`），
  产出 `{ source, source_id, url, cache_url }`；`source/source_id` 复用共享
  `materialCompositeKey(material)`（`lib/materialKey.ts`）保证与 ingest/export 一致；`url`
  取 `material.url || material.serverUrl || ''`。
- `revalidatePatch(material, entry)`（纯函数，返回 `Partial<MaterialItem> | null`）规则表
  （**v2 修订：RV-03 / RV-05**）：

  | 后端 entry | 前端补丁 |
  |---|---|
  | `status='ready'` 且有 `local_url` | `null`（健康，不写任何字段） |
  | `status='pending'` 或 `status='downloading'` | `null`（**不产生任何补丁**；`shouldPrefetch` 对二者返回 false，清了会让素材停在永久 spinner，且后端下载进行中不修改行） |
  | 其它状态（`failed` / `missing` / 未知） | `{ cacheStatus: 'failed', cacheUrl: undefined, storageKey: undefined, cacheError: entry.error_message || 'cached_file_missing' }`，并**总是**在 `metadata` 副本里删除指向死缓存的 `localResolvedUrl`（见下） |
  | 同上且 `entry.remote_url` 存在（后端 `http(s)`），或 `missing` 时存在合法 remote 兜底 | 额外 `{ url: remoteUrl, serverUrl: remoteUrl }`（只要当前 `url`/`serverUrl` 是缺失缓存路径、空值或空串） |
  | 同上且无 remote 源，且当前 `url`/`serverUrl` 就是被清的 `cacheUrl` 或 cached_materials 路径 | 额外 `{ url: '', serverUrl: '' }`（`metadata.localResolvedUrl` 已在上一行删除） |

  规则细节：
  - **`metadata.localResolvedUrl` 删除规则（RV-03）**：只要补丁是非 `null` 的失效补丁，
    若 `material.metadata.localResolvedUrl` 是 cached_materials 路径或等于被清的 `cacheUrl`
    （去协议头比较），就必须从 `metadata` 副本中删除该键——`resolveSequencePlaybackUrl.ts:147-151`
    与 `selectPlaybackUrl.ts:209-215` 都把 `metadata.localResolvedUrl` 排在 `cacheUrl` 之前，
    不删的话即使回填了 remote_url，resolver 仍会先拿死链接。
  - **`missing` 时的 remote 兜底（RV-02）**：`entry.status === 'missing'` 时，若
    `metadata.originalUrl` 或 `metadata.provenance.final_url` 是 `http(s)`，视为
    `remoteUrl` 使用（`web` 源行按 `(source_id, url)` 查不到、只能靠 `cache_url` 命中，
    极端情况下即使命中失败也仍能回退出远程源）；否则按无 remote 源处理。
  - **`mapStatus` 仅保留 `failed`/`missing` → `'failed'`**；不再产生 `'pending'`/`'downloading'`。
  - 补丁不得写入 `undefined` 以外的 `cacheUrl` 值：清参用 `cacheUrl: undefined` 键删除语义
    （`patchMaterialCache` 走 `{ ...m, ...patch }`，值为 `undefined` 即覆盖为 undefined）。

- **时间线片段引用修复（v2 修订，RV-04）**：新增纯函数
  `repairTimelineItemMediaRefs(timeline: TimelineData, cleared: Map<materialId, { cacheUrls: Set<string>; remoteUrl?: string }>): TimelineData`
  放在同一 `cacheRevalidation.ts`。对每个 `video` / `audio` item（凭 `item.materialId` 命中
  `cleared`）：
  - 若 `item.cacheUrl` / `item.url` / `item.serverUrl` 属于该 `materialId` 被清掉的缓存路径
    （等于旧 `cacheUrl`，或以 `/api/storage/files/cached_materials/` 开头），则清空这三个键；
    有 `remoteUrl` 时回填 `item.url` 与 `item.serverUrl`；
  - 若 `item.metadata?.localResolvedUrl` 是同样的死缓存路径，则在 `metadata` 副本里删除该键；
  - 修复后的时间线通过 `useTimelineStore.setState({ _aggregate: TimelineAggregate.fromPlainObject(fixed), ... })`
    等价于 `importFromData`（不写撤销栈、不触发 `replaceTimelineAction` 的 history 记录）；
    仅在确实有 item 被改动时才写回，避免无谓的 autosave。
  - 为什么必须做：`TimelineItem.tsx:321`（filmstrip 抽帧源）与 `:376`（波形源）是对
    **item 快照** 调 `selectPlaybackUrl(item, …)`，`resolveSequencePlaybackUrl` 在 live
    material 无候选 URL 时也会回退 `seq.url`；只补 `MaterialItem` 的话，持久化快照里的
    死 `cacheUrl` 仍会让 filmstrip / 波形继续请求 `cached_materials/...` → 404 无法归零。

新增 hook `src/components/video/hooks/useMaterialCacheRevalidation.ts`：
签名 `useMaterialCacheRevalidation(materials: MaterialItem[], patch: (id, patch) => void)`。
- 用 `useRef<Set<string>>` 记录本组件生命周期内已复核过的 `material.id`（幂等，避免
  `patch` 引发重渲染后再发请求形成循环）。
- `useEffect` 收集当前候选；若没有新候选直接返回。候选按 `materialCompositeKey` 的
  `(source, source_id)` 或 `cacheUrl` 去重后**顺序分批**，每批 ≤200 条，逐批
  `http.post('/api/material/revalidate', { items })`（走 `@/lib/api/http-client`）；每批
  响应按 `entry.index`（批内全局索引）与请求项一一对应回填（**v2 修订，RV-06**：候选
  ≤200 条时即 1 次请求，19 条场景仍是 1 次）。
- 请求失败（非 Abort）静默 `console.warn`，不阻塞编辑器、不重试。
- 卸载 `AbortController` 取消；超时交给 http-client 默认。
- 接线：`useMaterialManagement.ts` 中在 `patchMaterialCache`（590 行）与
  `useRemoteMaterialPrefetch(...)`（621 行）之后调用
  `useMaterialCacheRevalidation(materials, patchMaterialCache)`。因为 `patchMaterialCache`
  会同步 `setMaterials` 与 Zustand store，复核补丁自动驱动
  `selectPlaybackUrl` / `resolveSequencePlaybackUrl` / 素材卡片重新选源。
- 时间线快照的清理在 `VideoEditorContainer.tsx` 的 `hydrateTimelineFromProjectData` 之后、
  `setContent(hydrated)` 之前做一步「打开项目时死缓存引用清理」：对 `persisted.materials`
  里所有 `cacheStatus === 'ready'` 且 `cacheUrl` 以 `cached_materials/` 开头的条目，先按
  上面的规则收集候选 `cleared` 集合，再调 `repairTimelineItemMediaRefs(hydrated.uiState.currentTimelineState, cleared)`
  把同一批死缓存路径从时间线快照里清掉（纯函数、不做网络请求；真实的 `ready` 文件随后
  由 revalidate 判定为健康并保持不动）。这避免「打开项目先发一轮 filmstrip 404 再等 revalidate」
  的竞态。

效果：项目一打开，19 条持久化的死 `cacheUrl` 通过 **1 次** `POST /api/material/revalidate`
被清掉；pexels/web/freesound 条目回填 `remote_url`（CDN/原网页地址），播放路径回退到远程或
media-proxy，不再发 19 次 `/api/storage/files/...` 404。workspace 这类本地资源无远程源时
标 `failed` 并清掉死 `url`，由素材卡片显示失败态。

### 3.5 前端：缩略图失败记忆，结束每次列表加载的 409 风暴（D）

新增 `src/components/video/projects/thumbnailFailureMemory.ts`（纯模块、可测）：
- 键：`` `${projectId}::${updatedAt}` ``；值：失败时间戳。TTL 10 分钟；存储用
  `localStorage`（键 `ecliptrix:project-thumbnail-failures`，JSON 对象，最多 64 条，超限丢弃
  最早写入）；读写全部 `try/catch`（隐私模式/配额满时退化为仅内存 Map）。导出
  `isThumbnailSuppressed(projectId, updatedAt, now?)`、`markThumbnailFailed(projectId, updatedAt, now?)`、
  `clearThumbnailFailureMemory()`（测试与登出/清数据用）。更新 `updatedAt` 自动是不同键，保存
  项目后重新允许请求一次。
- 修改 `src/components/video/projects/ProjectThumbnail.tsx`：
  - 初始阶段：`coverUrl` 非空 → `explicit`；否则若 `isThumbnailSuppressed` → `placeholder`；
    否则 `automatic`。被抑制时**不渲染 `<img>`、不发任何请求**。
  - 删除现有的「自动图失败 → 占位 → 3 秒后 `&retry=1` 重试一次」定时器逻辑。
  - `explicit` 封面 error → 若未被抑制则尝试 `automatic` 一次，否则 `placeholder`；
    `automatic` error → `markThumbnailFailed(projectId, updatedAt)` → `placeholder`。
  - 保留 `loading="lazy"`、`decoding="async"`、`aria-hidden`、`alt=""` 与渐变底色不变。
- 结果：项目列表首次加载对每个自动缩略图至多 1 次请求（不再有第二次 `&retry=1`）；同一次会话
  内后续任何一次列表加载/重挂载为 **0 次**缩略图请求（不再出现 42 次 409）；项目保存
  （`updatedAt` 变化）或 TTL 到期后重新尝试一次。`ProjectThumbnail.test.tsx` 中「三秒后只重试
  一次」的既有用例按新契约改写：error → 立即占位且不再出现 `<img>`；fake timers 推进 30s 仍
  无新请求；重新挂载同一 `(id, updatedAt)` 不渲染 `<img>`；换 `updatedAt` 后恢复自动请求。

### 3.6 前端：预取结果失败时清掉旧 `cacheUrl`

`src/components/video/hooks/useRemoteMaterialPrefetch.ts` 的 `handleProgress`：当
`nextStatus === 'failed'`（或 `r.status === 'missing'`）且当前存在 `cacheUrl` 时，补丁同时带
`cacheUrl: undefined, storageKey: undefined`（`cacheError` 仍取 `r.error_message ?? 'cache failed'`）。
这保证轮询期间才发现失效的条目也立即停止被 `selectPlaybackUrl` 首选。`shouldPrefetch` 的
「failed 不自动重试」守卫不变。

### 3.7 时序概览

```
后端启动 lifespan
  ├─ init_db()
  ├─ purge_expired_trash_on_startup()
  ├─ recover_cached_materials_async()          # 全 source ready 行存在性复核 → failed
  ├─ ...其余初始化（web research 可失败，互不影响）...
  └─ 处理任意 GET /api/storage/files/...（已不再被前端指向死文件）

项目列表加载
  ├─ ProjectCard → ProjectThumbnail
  │    已失败键命中 → 直接渐变占位（0 请求）
  │    未命中 → 1 次 /thumbnail：源缺失 → 409 → markThumbnailFailed → 占位（无重试）
  └─ 重复加载：0 请求

打开项目
  ├─ VideoEditorContainer 读 project_data（materials 带旧 cacheStatus='ready'+cacheUrl）
  ├─ VideoEditingInterface → useMaterialManagement
  │    ├─ useRemoteMaterialPrefetch（跳过 canPreviewDirectLocalMaterial 的条目）
  │    ├─ useMaterialCacheRevalidation → 1 次 POST /api/material/revalidate
  │    │     后端逐条查行；ready 且文件缺失 → _heal → failed
  │    │     前端 patch：cacheStatus='failed'，cacheUrl=undefined，回填 remote_url
  │    └─ 播放/素材卡片改用远程源或显示失败态（无 /api/storage/files 404）
  └─ 后续 /api/material/lookup（如仍被调用）读到时同样惰性自愈
```

## 4. 文件 / 模块变更计划

| 文件 | 操作 | 意图 |
|---|---|---|
| `backend-services/basic-service/app/services/material_download_service.py` | 修改 | 新增模块级 `recover_cached_materials_on_startup()`（try/except，永不抛出）与 `recover_cached_materials_async` / `_recover_cached_materials`；`_heal_stale_ready_row` / `_missing_local_file` 共享 helper；`_find_row` 抽出；`_lookup_impl` 惰性自愈；新增 `revalidate_async` / `_revalidate_impl`（含 `cache_url` 第三级匹配）；`_recover_research_cache` 复用 helper |
| `backend-services/basic-service/app/main.py` | 修改 | `lifespan` 中在 `purge_expired_trash_on_startup()` 之后无条件加 **1 行** `await recover_cached_materials_on_startup()`（满足 `test_line_budgets_bw.py` 对 main.py 的 2 行增长上限，RV-01） |
| `backend-services/basic-service/app/routers/material_router.py` | 修改 | 新增 `POST /api/material/revalidate` 及 `MaterialRevalidateItem/Request/Entry/Response` Pydantic 模型；`/lookup` 注释补充失败语义 |
| `backend-services/basic-service/tests/test_cached_materials_recovery.py` | 新增 | 启动恢复、惰性自愈、revalidate 接口（含 cache_url 第三级匹配、参数校验）的 pytest 用例（`tmp_path` + 内存/临时 SQLite） |
| `src/app/api/material/revalidate/route.ts` | 新增 | BFF 透传 `createPassthroughRoute('/api/material/revalidate')` |
| `src/components/video/lib/cacheRevalidation.ts` | 新增 | 纯函数：候选判定、请求体构建、`revalidatePatch` 映射表、`repairTimelineItemMediaRefs`（RV-04） |
| `src/components/video/hooks/useMaterialCacheRevalidation.ts` | 新增 | 打开项目时批量复核 hook（顺序分批 ≤200/批），调用 `http.post` 并 patch；同时导出 `collectStaleCacheRefs(materials)` 供容器层清理时间线快照 |
| `src/components/video/hooks/useMaterialManagement.ts` | 修改 | 在 `useRemoteMaterialPrefetch` 之后接线 `useMaterialCacheRevalidation(materials, patchMaterialCache)` |
| `src/components/video/projects/VideoEditorContainer.tsx` | 修改 | 打开项目时在 `hydrateTimelineFromProjectData` 之后、`setContent(hydrated)` 之前，用 `collectStaleCacheRefs` + `repairTimelineItemMediaRefs` 清掉时间线快照里的死缓存路径（RV-04） |
| `src/components/video/hooks/useRemoteMaterialPrefetch.ts` | 修改 | `handleProgress` 在 failed/missing 时补丁清 `cacheUrl`、`storageKey` |
| `src/components/video/projects/thumbnailFailureMemory.ts` | 新增 | 缩略图失败记忆（10 分钟 TTL、localStorage 兜底内存、上限 64 条） |
| `src/components/video/projects/ProjectThumbnail.tsx` | 修改 | 失败记忆抑制请求、删除 3 秒盲重试；error 后立即占位 |
| `src/components/video/projects/__tests__/ProjectThumbnail.test.tsx` | 修改 | 按新契约改写自动重试用例，新增失败记忆/updatedAt 变化用例 |
| `src/components/video/lib/__tests__/cacheRevalidation.test.ts` | 新增 | 纯函数映射表全分支单测 |
| `src/components/video/hooks/__tests__/useMaterialCacheRevalidation.test.tsx` | 新增 | hook 只请求一次、失败不阻塞、无候选不发请求 |
| `src/components/video/projects/__tests__/thumbnailFailureMemory.test.ts` | 新增 | TTL、上限、损坏 JSON、storage 抛错退化 |
| `src/components/video/hooks/__tests__/useRemoteMaterialPrefetch.test.ts` | 修改 | 新增 failed 补丁清 `cacheUrl` 断言 |

不改：数据库表结构、`local_url_for` 语义、`_STATUSES`（缩略图 409 映射）、`project_thumbnail_media.py`、
`ProjectThumbnail` 的 URL 形式（`/api/video-projects/{id}/thumbnail?v=...`）、i18n 文案（不新增键）。

## 5. 接口设计

### 5.1 `POST /api/material/revalidate`

请求（`extra` 禁止额外字段；`items` 1..200）：

```json
{
  "items": [
    {
      "source": "pexels",
      "source_id": "37563828",
      "url": "https://videos.pexels.com/video-files/37563828/....mp4",
      "cache_url": "/api/storage/files/cached_materials/pexels/37563828.mp4"
    }
  ]
}
```

响应 `200 application/json`（顺序与请求 `items` 一一对应）：

```json
{
  "success": true,
  "items": [
    {
      "index": 0,
      "status": "failed",
      "local_url": null,
      "error_message": "cached_file_missing",
      "remote_url": "https://videos.pexels.com/video-files/37563828/....mp4"
    }
  ]
}
```

- `status` 取值：`ready`（文件在盘）、`failed`（行存在且不可用，或被本次惰性自愈置 failed）、
  `pending` / `downloading`（下载中，不修改行）、`missing`（三级定位都查无行，v2 修订 RV-02）。
- `local_url`：仅 `ready` 且 `local_url_for(row)` 非空时有值。
- `remote_url`：`row.source_url` 以 `http://`/`https://` 开头时原样返回，否则 `null`。
- `items` 为空数组 → `400 {"detail": "items must be a non-empty list"}`；超过 200 条 → 422；
  `items` 中某项的 `(source, source_id)`、`url`、`cache_url` 全部缺失或为空串 → **422**
  （v2 修订 RV-08；Pydantic `model_validator`）。
- 不触发下载、不创建行、不删除文件；只可能把 `ready` 且文件缺失的行置 `failed`。
- 响应模型：`MaterialRevalidateResponse { success: bool, items: MaterialRevalidateEntry[] }`，
  `MaterialRevalidateEntry { index: int, source: str, source_id: str, status: str,
  local_url: Optional[str], remote_url: Optional[str], error_message: Optional[str] }`
  （v2 修订 RV-11）。`source` / `source_id` 在 `missing` 时回显请求键（空则 `""`）。

Python 服务签名（`MaterialDownloadService`）：

```python
async def recover_cached_materials_async(self) -> dict[str, int]: ...
async def revalidate_async(self, items: list[dict]) -> list[dict]: ...
def _missing_local_file(self, row) -> bool: ...           # local_path 空/不存在/是目录/断链
def _heal_stale_ready_row(self, row) -> bool: ...          # ready 且缺失 → failed + 文案，返回是否改动
async def _find_row(self, session, *, url=None, source=None, source_id=None): ...
```

### 5.2 既有接口行为变化（向后兼容）

- `POST /api/material/ingest`、`GET /api/material/lookup`：响应模型不变；当行被惰性自愈时
  `status` 从 `ready` 变为 `failed`，`error_message="cached_file_missing"`，`local_url=null`。
  前端 `statusToCacheStatus` 已把 failed 映射为 `'failed'`，无需改协议。
- `GET /api/video-projects/{id}/thumbnail`：响应不变（缺失源仍 409 `PROJECT_THUMBNAIL_SOURCE_UNAVAILABLE`）。
- `GET /api/storage/files/...`：响应不变（不存在仍 404）。

## 6. 数据模型

- **无 schema 变更**：`cached_materials` 既有列 `status`（`pending | downloading | ready | failed`）
  与 `error_message`（Text）直接复用；不新增列、不新增表、不执行任何 DDL。
- 状态机补充（现有下载器已支持 failed→pending→downloading→ready/failed）：

  ```
  ready ──(启动复核 / 查询自愈：local_path 缺失)──▶ failed(error_message='cached_file_missing')
  failed ──(再次 enqueue / 重新 materialize)────▶ pending ──▶ downloading ──▶ ready | failed
  ```
- 固定的错误文案：`cached_file_missing`（与现有 `_recover_research_cache` 一致，前端/测试以此识别）。
- 前端 `MaterialItem` 不新增字段，仅使用现有 `cacheStatus` / `cacheUrl` / `cacheError` /
  `storageKey` / `url` / `serverUrl` / `metadata`：
  - 复核后失效条目：`cacheStatus='failed'`，`cacheUrl` 与 `storageKey` 删除，`cacheError` 为
    后端文案或 `'cached_file_missing'`；有 `remote_url` 时 `url`/`serverUrl` 回填该远程地址。
- 失败记忆存储形状（localStorage）：
  `{"<projectId>::<updatedAt>": <epochMs>}`，读取时丢弃 `now - ts > 600000` 的项。

## 7. 测试与验收标准

### 7.1 后端 pytest（`tests/test_cached_materials_recovery.py`）

1. `test_startup_marks_all_sources_missing_ready_rows_failed`：构造 pexels/freesound/web/
   workspace/url 五个 source 各一条 `ready` 且 `local_path` 指向不存在文件的行 → 调
   `_recover_cached_materials()` → 全部 `status='failed'`、`error_message='cached_file_missing'`。
2. `test_startup_keeps_existing_ready_rows_and_ignores_other_statuses`：有真实文件的 ready 行保持
   ready；`pending`/`downloading`/`failed` 行原样不改。
3. `test_startup_runs_without_web_directory`：`cache_dir` 无 `web` 子目录时直接调
   `recover_cached_materials_async()` 仍完成修复（证明不再被 web 目录门控）。
4. `test_startup_is_idempotent`：连续两次调用，第二次不改任何行。
5. `test_local_path_directory_is_treated_missing`：`local_path` 指向目录 → failed。
6. `test_lookup_heals_stale_ready_row_and_returns_failed`：`lookup_async(source,source_id)` 对
   ready+缺失行返回 `status=='failed'`、`error_message=='cached_file_missing'`，且再次查库仍
   failed；按 url 查同样生效。
7. `test_lookup_does_not_touch_healthy_ready_row`：文件存在 → 仍 ready，无多余写入。
8. `test_enqueue_after_heal_reschedules_download`：自愈为 failed 后再
   `_enqueue_impl` → 返回 status `pending` 并触发 `_submit`（用 monkeypatch 记录，不真实下载）。
9. `test_revalidate_route_returns_per_item_status`：用 FastAPI `TestClient` 挂
   `material_router`，stub 服务（或真实 tmp SQLite）：ready 存在 → ready+local_url；
   ready 缺失 → failed+cached_file_missing；pending → pending；无键/查无 → missing；
   `remote_url` 仅 http(s) 时返回；响应带 `index` 且与请求顺序一致。
10. `test_revalidate_empty_400_and_over_cap_422` 与 `test_revalidate_item_without_any_key_422`
    （v2 修订 RV-08：`{"items":[{}]}` → 422）。
11. `test_revalidate_heals_database_row`（真实 session）：接口返回 failed 后库内行已为 failed。
12. `test_main_lifespan_wires_recovery`（源码断言）：`app/main.py` 在 web research `try` 之外
    调用 `recover_cached_materials_on_startup`；并**实测** `main.py` 相对 git HEAD 净增行数
    ≤ 2（对照 `tests/test_line_budgets_bw.py` 的 `GROWTH_LIMITS["main.py"]`，v2 修订 RV-01）。
13. `test_revalidate_matches_by_cache_url_for_web_source`（v2 修订 RV-02）：构造
    `source="web"`、`source_id="web-"+sha256[:24]`、`source_url="https://example.com/a.png"`、
    `local_path` 指向已删文件的 ready 行；请求项仅给 `cache_url`（`source="web"` 的本地路径，
    不复用 provenance uuid 的 `source_id`）→ 命中该行、被置 failed、`remote_url` 返回
    `https://example.com/a.png`。
14. `test_revalidate_cache_url_string_fallback_when_file_gone`（v2 修订 RV-02）：文件已不存在导致
    `_resolve_cache_url_to_disk` 返回 None 时，按 `cache_url` 字符串与 `local_url_for(row)`
    派生值比对仍命中行。

### 7.2 前端 vitest

1. `cacheRevalidation.test.ts`：候选判定（ready+cached 路径 → true；本地上传路径/非 ready →
   false）；`buildRevalidateItems` 去重与 composite key；`revalidatePatch` 映射表每一行（ready
   返回 null；**pending/downloading 返回 null**（v2，RV-05）；failed 清 cacheUrl/storageKey；
   remote_url 回填 url/serverUrl 且**仍删除死 `metadata.localResolvedUrl`**（v2，RV-03）；
   无 remote_url 且 url 为死缓存路径时清 url/serverUrl 并删 `metadata.localResolvedUrl`；
   missing 按 failed 且可用 `metadata.originalUrl` / `provenance.final_url` 兜底）；
   `repairTimelineItemMediaRefs`（v2，RV-04）：item 快照的 cacheUrl/url/serverUrl 为死缓存路径时
   清空并在有 remoteUrl 时回填；item.metadata.localResolvedUrl 被删；无变化时返回同一引用。
2. `useMaterialCacheRevalidation.test.tsx`：无候选不发请求；有 2 条候选只发 1 次 POST；patch
   只对失效条目调用；重复渲染不二次请求；请求 reject 不影响渲染、不抛未捕获异常；
   **候选 >200 条时按每批 ≤200 顺序分批，且按全局 `entry.index` 回填**（v2，RV-06）。
3. `thumbnailFailureMemory.test.ts`：TTL 过期失效；超过 64 条淘汰最旧；损坏 JSON 视为空；
   localStorage 抛错时退化内存仍工作；**每个用例 beforeEach/afterEach 调
   `clearThumbnailFailureMemory()` 防止内存 Map 跨用例泄漏**（v2，RV-09）。
4. `ProjectThumbnail.test.tsx`（改写后）：自动图 error → 立即占位、无 `retry=1` 定时重试；
   同 `(projectId, updatedAt)` 重挂载不发 `<img>`；`updatedAt` 改变后重新请求一次；`coverUrl`
   失败仍可尝试自动图一次；既有项目卡片点击/菜单行为用例保持通过；**afterEach 调
   `clearThumbnailFailureMemory()`**（v2，RV-12）。
5. `useRemoteMaterialPrefetch.test.ts`：failed 结果补丁包含 `cacheUrl: undefined` 且带
   `cacheError`；原有 ready / 候选跳过等用例通过。
6. 回归：`npx vitest run src/components/video/lib/__tests__/cacheRevalidation.test.ts
   src/components/video/hooks/__tests__/useMaterialCacheRevalidation.test.tsx
   src/components/video/projects/__tests__/ProjectThumbnail.test.tsx
   src/components/video/projects/__tests__/thumbnailFailureMemory.test.ts
   src/components/video/hooks/__tests__/useRemoteMaterialPrefetch.test.ts` 全绿；
   `npm run type-check`、`npm run lint` 通过。
7. **时间线快照清理接线测试**（v2，RV-04）：`VideoEditorContainer` 打开项目后，
   持久化 `project_data.uiState.currentTimelineState` 里 item.cacheUrl 为死 `cached_materials/`
   路径时，经 `repairTimelineItemMediaRefs` 后不再出现在 store 的 tracks 中（现有
   `hydrateTimeline.repair.test.ts` 或新增 `cacheRevalidation.test.ts` 纯函数用例 +
   `VideoEditorContainer` 源码断言）。

### 7.3 验收标准（对照任务 Acceptance criteria）

- **AC-1** 启动后端后执行只读 SQL：`select count(*) from cached_materials where
  status='ready' and local_path is not null and local_path not in (…)` 经逐条 `os.path.isfile`
  复核为 0（原 664 条全部变为 `failed` 且 `error_message='cached_file_missing'`）。对应测试
  7.1-1/2/3。
- **AC-2** 打开项目列表：同一次会话第一次加载每个自动缩略图至多 1 次请求（无 `&retry=1`
  二次请求），再次加载/切换分类/搜索（同一批项目）缩略图请求数为 0，不再出现 42 次 409。
  对应测试 7.2-3/4。
- **AC-3** 打开任一引用了失效缓存素材的项目：Network 中 `/api/storage/files/cached_materials/…`
  的 404 请求为 0；候选 ≤200 条时出现 **1 次** `POST /api/material/revalidate`（v2 修订 RV-06）；
  失效素材在库内/前端均为 `failed`，有远程源的回填后可正常回退播放；时间线快照里的死缓存
  引用同步清掉（`repairTimelineItemMediaRefs`，v2 修订 RV-04）。对应测试 7.1-9/11/13、
  7.2-1/2/7。
- **AC-4** 重新触发下载路径可用：对已置 failed 的 `(source, source_id)` 再次
  `POST /api/material/ingest`（或 `materialize-video`）会重新进入 `pending → downloading`。
  对应测试 7.1-8。
- **AC-5** 不引入破坏性 DDL / 删除行 / 删除文件；`/lookup` 与 `/thumbnail` 既有契约与测试保持
  兼容（`tests/test_material_router.py`、`tests/test_project_thumbnail_service.py`、
  `tests/test_project_thumbnail_media.py` 全绿）；`tests/test_line_budgets_bw.py` 的行数棘轮
  保持全绿（main.py 净增 ≤2，v2 修订 RV-01）。

### 7.4 手工验证（Windows 本机）

1. 备份 `%APPDATA%\ecliptrix-desktop\data\ecliptrix.db`（只读复制），启动桌面端；
   backend.log 出现一条 `cached_materials 启动复核：检查 N 行，修复 M 行`。
2. 只读查询统计 `status='ready'` 且文件不存在的行数应为 0。
3. 打开项目列表两次：app.log 中 `/thumbnail` 409 第一次至多每个项目 1 次且无 `retry=1`，
   第二次为 0；`/api/storage/files/cached_materials/` 404 为 0。

## 8. 风险与缓解

| 风险 | 缓解 |
|---|---|
| 启动时 `Path.is_file()` 对 664+ 行同步 stat 拖慢启动 | 单次索引查询 + 本地 stat，毫秒级；`recover_cached_materials_on_startup` 内 try/except 不阻塞启动；实测若 >500ms 再改为 `asyncio.to_thread` 分批（留 TODO 不预先做） |
| **main.py 行数棘轮（RV-01）** | `tests/test_line_budgets_bw.py` 的 `GROWTH_LIMITS["main.py"]=2`：实现只加 1 行调用 `recover_cached_materials_on_startup()`；测试 7.1-12 实测净增 |
| 误把暂时不可用（如外接盘/网络盘卸载）的合法路径置 failed | 只针对 `status='ready'` 且 `local_path` 已确定不存在；不改行外数据、保留 `local_path` 供诊断；用户重新 ingest 可恢复；不删除文件 |
| 惰性自愈在 `_lookup_impl` 内写库，可能与下载 worker 并发更新同一行 | 同一 `MaterialDownloadService` 的全部 DB 操作都在专属后台事件循环（`_dispatch`）串行进入；单 session 提交；字段仅 status/error_message |
| 前端复核把正常素材误标 failed（后端瞬时错误/超时） | 只有收到 200 响应才应用补丁；请求失败静默；`ready` 且 `local_url` 非空的条目不产生任何补丁；`pending`/`downloading` 条目不产生任何补丁；每个 material.id 只复核一次 |
| revalidate 清掉 cacheUrl 后，无远程源的条目（workspace）无法播放 | 明确降级为 `cacheStatus='failed'` 并清死 `url`/`serverUrl`，素材卡片显示失败态，不再发死链请求；不虚构 URL |
| **metadata.localResolvedUrl 排在 cacheUrl 之前（RV-03）** | 任何非 ready 补丁都删除指向死缓存的 `metadata.localResolvedUrl`；7.2-1 覆盖 |
| **时间线 item 快照仍持有死 cacheUrl（RV-04）** | `VideoEditorContainer` 打开项目时用 `repairTimelineItemMediaRefs` 同步清理（不写撤销栈）；7.2-7 覆盖 |
| **pending/downloading 被清导致永久 spinner（RV-05）** | 补丁表对二者返回 `null`；`shouldPrefetch` 守卫不变 |
| **崩溃进程遗留的 pending/downloading 行（RV-10，本次范围外）** | 启动恢复只处理 `status='ready'`；`pending`/`downloading` 无消费者时仍会留空转，明确不在本次范围、不新增覆盖，留作后续项（不写 TODO 以免误改行为） |
| **web 源按 (source_id, url) 对不上缓存行（RV-02）** | revalidate 增加 `cache_url` 第三级匹配（磁盘解析 + 字符串回退）；`missing` 时用 `metadata.originalUrl`/`provenance.final_url` 兜底 remote；7.1-13/14 覆盖 |
| 失败记忆导致一次瞬时网络抖动后 10 分钟不重试 | TTL 10 分钟、项目 `updatedAt` 变化立即失效、条目上限 64 且随会话持久；用户重新打开项目/保存后恢复；不写入数据库 |
| 200 条上限被前端大量素材超过 | 后端 `max_length=200` → 422；前端 hook 顺序分批（每批 ≤200），按全局 `entry.index` 回填；候选 ≤200 时为 1 次请求（测试 7.1-10、7.2-2） |
| `ProjectThumbnail` 行为变更破坏既有卡片测试 | 7.2-4 明确改写该文件的定时器用例并在同一次提交中更新；卡片点击/菜单用例保持原样通过；测试 afterEach 清失败记忆 |
| 与 `docs/plans/project-card-auto-thumbnail/spec.md` 的「可重建缓存」设计冲突 | 不改变缩略图接口语义与成功缓存；只在前端失败态增加记忆，项目保存后自然重试，符合「可删除和重建」 |
| i18n 死键 ratchet | 本设计不新增 i18n 键（失败态沿用现有占位图，无新文案） |
| Electron 打包后新旧行为不一致 | 前后端同仓同版本发布；后端即使未部署新接口，前端 `POST /api/material/revalidate` 404 时静默失败不影响编辑器，旧版本仍可运行 |

## 评审结论

**有条件通过**（v2）。

- **P0**：1 项（RV-01：`main.py` 行数棘轮），已在 §3.1 改为「模块级
  `recover_cached_materials_on_startup()` + main.py 仅加 1 行调用」并写入 §4 / §7.1-12 / §8。
- **P1**：5 项（RV-02 `web` 源 `cache_url` 匹配、RV-03 `metadata.localResolvedUrl` 优先级、
  RV-04 时间线 item 快照引用、RV-05 `pending`/`downloading` 不清参、RV-06 分批口径），全部已在正文
  修正并补了对应测试条目（7.1-13/14、7.2-7 等）。
- **P2**：6 项（RV-07 至 RV-12），已作为文字/边界/测试隔离说明回写，不阻塞实施。
- **未解决的 P0/P1**：0。

通过条件（实施节点必须遵守，均已写入正文）：
1. `app/main.py` 只加 1 行调用（净增 ≤2 行，`tests/test_line_budgets_bw.py` 全绿）；
2. revalidate 必须实现 `cache_url` 第三级匹配与字符串回退（否则 `web` 源无法命中，AC-3 对
   `web` 行落空）；
3. 任何非 ready 补丁必须删除指向死缓存的 `metadata.localResolvedUrl`，并在
   `VideoEditorContainer` 打开项目时同步清理时间线 item 快照的死缓存引用；
4. `pending`/`downloading` 不产生前端补丁；
5. 改写的 `ProjectThumbnail.test.tsx` 与新增 `thumbnailFailureMemory.test.ts` 在每个用例
   清理失败记忆（`clearThumbnailFailureMemory()`）。

- 评审日期：2026-12-17
- 评审范围：仅 `docs/plans/cached-materials-stale-ready-recovery/spec.md`（未修改任何源码，
  未执行 `git commit`）
- 下一步：实施节点按正文 §3 / §4 / §7 实现，并以 §7.3 的 AC-1..AC-5 验收。

## 实施过程发现的方案缺陷

实施阶段按 §3 / §4 / §7 落地时发现以下两处设计不完整，已按修正后的做法实现：

1. **`MaterialRevalidateRequest.items` 不能设 `min_length=1`**（§3.3 / §5.1）：
   请求模型若带 `min_length=1`，空数组 `{"items": []}` 会在 Pydantic 校验阶段返回
   422，路由层 `if not request.items: raise HTTPException(400, ...)` 永远到不了，与
   §5.1「`items` 为空数组 → 400」的契约冲突。实现为
   `Field(..., max_length=200)`（不设 min_length），空列表由路由层返回 400；
   7.1-10 实测 400 / 422 两者均成立。
2. **`useMaterialCacheRevalidation` 的 AbortController 不能在 effect cleanup 里
   abort**（§3.4）：「卸载 `AbortController` 取消」若直接写成
   `useEffect(() => { ... return () => controller.abort(); }, [materials])`，
   而 `materials` 数组引用在 `useRemoteMaterialPrefetch` 写回 patch（如把候选
   `pending → ready` / `pending → failed`）后会变化，effect 重跑并 abort 掉仍在途
   的 revalidate 请求；此时候选已写入 `checkedRef`（幂等去重），不会再次复核，
   复核结果会永久丢失。实现改为 `controllerRef` + 空依赖 `useEffect` 的卸载
   cleanup 才 abort，`materials` 变化时复用同一 controller（7.2-2 实测通过）。
