# 剪辑 Agent 实时/真实素材获取策略（agent-realtime-material-sourcing）设计文档

> 状态：设计定稿（**v2**，已按评审记录 P0/P1 修订）　范围：后端 `backend-services/basic-service/app/services/{web_research,browser_workspace,agent_skills}` · 前端 `src/lib/video-editing-agent/**` · 桌面主进程 `desktop/main/browserWorkspace/**`
> 本文档只描述设计，不含实现代码。下游工程师可据此逐行实现，无需再做决策；凡是「实现时自行判断」的地方，本文都给了确定值。
> v2 的修订来源见紧随其后的 `## 评审记录`；**凡与 v1 冲突之处，以 v2 正文为准**。

---

## 评审记录（Review Notes）

评审基线：本文 v1。评审方式＝逐节对照当前代码实测（文件行数、常量值、既有字段语义、既有棘轮测试），
不以 v1 的自述为准。严重度定义：**P0**＝方案前提错误或按字面实现必然失败；**P1**＝不修则实现阶段返工或既有测试变红；
**P2**＝可延后，但需在正文留明确说明。

| # | 严重度 | 位置 | 问题（实测依据） | 处置 |
|---|---|---|---|---|
| P0-1 | **P0** | §2 现状表、§3.3.2、§4.3 | 「浏览器没有任何带 cookie 的真实视频落地通道」是**错的**。`desktop/main/browserWorkspace/resourceFetch.js` 的 `KIND_PREFIXES` 已含 `media: ['image/','video/','audio/']`，`fetchResource({kind:'media'})` 早已可用；`browser_workspace_router` 的 `POST /browser/save-resource` 已对 `kind='media'` 生效（用户右键保存）；`resources.fetch_via_tab(..., kind='media')` 已带分区会话 Cookie + `Referer`。真实缺口只是 **Agent 侧没有「视频候选闭集」与闭集保存路由**，字节通道已存在。v1 据此新建 `mediaFetch.js` 属重复实现，且会把同一个抓取面扩成两套校验。 | 已改：§2 现状表重写；§3.3.2 改为**复用 `resourceFetch.js`**（只加 `Range` 与超时入参），新增文件仅 `mediaCandidates.js`（页面侧候选脚本）与后端 `media.py`（闭集）；§4.3 文件表同步删除 `mediaFetch.js`。 |
| P0-2 | **P0** | §3.3.2、§4.2 | 媒体抓取要 185 s，但 `driver.fetch_resource()` 的超时是**硬编码常量** `FETCH_TIMEOUT_S = 55`，且与 `BROWSER_IMAGE_SAVE_TIMEOUT_MS = 60_000`、`resourceFetch.js` 的 `FETCH_TIMEOUT_MS = 55_000` 构成 CLAUDE.md 不变式 11 的「三端必须同改」链。按 v1 字面实现只有两条路：媒体在 55 s 被掐断并把错误伪装成 `upstream_timeout`，或把常量改成 185 从而**同时破坏图片链**。 | 已改：`fetch_resource(tab_id, url, kind, max_bytes, timeout_s=None)` 增加**可选超时入参**（图片仍传 55 走原链，媒体传 185）；`resourceFetch.js` 同样把 `FETCH_TIMEOUT_MS` 改为入参。新超时档在 §3.3.2 明列为第五档，并要求同一次提交更新 `browserTools.ts` 的「不新开第四档」注释与 CLAUDE.md 不变式 11。 |
| P1-1 | P1 | §3.3.2、§6.2 | `cached_materials.source='web-browser'` 与既有实现冲突：`web_media_download._commit` 固定写 `material.metadata.source='web'`（源码注释点名「前端 `localMaterial()` 依赖它，spec P1-2」），工作台来源另写 `provenance.source='workspace'`。新增第二个 `source` 值会让前端素材归一化静默失效。 | 已改：**不新增 `source` 值**。沿用 `metadata.source='web'` + `provenance.source='workspace'`；真正的判定字段是新增的 `provenance.capture_mode`。 |
| P1-2 | P1 | §3.5 | `provenance.source_kind` 与后端**同名既有字段**语义冲突：`web_media_download.py` 已写 `source_kind="browser"`（表示「来源通道」），v1 想用同一个字段名承载 `'news'/'official'/'social'/'stock'`（表示「来源性质」）。同名字段两种枚举＝两处各说各话。 | 已改：保留字段名 `source_kind`，把枚举**扩展**为 `'browser' | 'news' | 'official' | 'social' | 'stock' | 'unknown'`；既有 `'browser'` 值不变（向后兼容），前端 `classifyCapture` 把 `'browser'` 视作「通道正确、性质未知」，不得当 `stock`。 |
| P1-3 | P1 | §4.2 | 文件表**指错了文件**：① magic number 校验不在 `browser_workspace/images.py`（该文件只有候选归一化与闭集保存，146 行，无任何魔数逻辑），而在 `web_research/web_media_download.media_signature()`；② 入库与去重不在 `web_research/media_worker.py`（它只提供 `image_async/probe_async/temporary_root`），而在 `web_media_download._commit()`。按 v1 表施工会改错文件、且改完缺口仍在。另：`media_signature` 目前**不接受 FLV**，v1 的 `FLV` 魔数属对共享函数的行为变更。 | 已改：§4.2 改为 `web_media_download.py`（魔数表与 `capture_mode` 写入）；`media_worker.py` 只保留「时长探测」一句；§3.3.2 明确**本轮不支持 FLV**，只 `ftyp`(mp4/mov) 与 Matroska(webm)。 |
| P1-4 | P1 | §3.3.2、§5.1 | `MAX_MEDIA_BYTES = 268 435 456`（256 MiB）与既有上限冲突两处：`browser_workspace/resources.py` 的 `LIMITS = {"image": 10 MiB, "media": 100 MiB}`，以及 `web_media_download.download_material()` 的 `maximum = (10 if image else 100) * 1024 * 1024`。只改新模块会在 `_validated` 处被 100 MiB 拒。 | 已改：`MAX_MEDIA_BYTES = 104_857_600`（100 MiB，与既有两处一致）；若将来要 256 MiB，必须三处同上，另立方案。请求体里的客户端 `max_bytes` 删除（服务端上限唯一）。 |
| P1-5 | P1 | §3.3.3 | 「单条 190 s 仍能在 `BATCH_DEADLINE_MS = 240_000` 前完成」只在**一批 ≤3 条媒体**时成立：并发 3，第 2 波从 190 s 才开始，撞 240 s 截止必然被跳过（`acquireWebMaterials.ts` 的 `canStart` 即按此判定）。写 6 条真实视频进去，后 3 条稳定 `skipped: batch_deadline`。 | 已改：同一批 `kind='page_media'` **最多 3 条**（schema `maxItems` 层面约束，不是提示词劝阻）；要 6 条须同时把 `BATCH_DEADLINE_MS` 提到 400 000，本轮不动该常量。 |
| P1-6 | P1 | §4.2、§7 | 行数棘轮未纳入：`dispatch.py` **当前正好 200 行、预算 200**，任何一行净增即红；`research_browser_router.py` 当前 143 行、预算 150，加一条路由（≈8 行）即 151 > 150 即红。v1 只提了 `service.py/dispatch.py/media.py` 三个数。 | 已改：§4.2 明确 `dispatch.py` **净增 0 行**（媒体逻辑全部落 `media.py`，dispatch 只复用既有委托路径）；`research_browser_router.py` 预算 150 → **165**；`media.py ≤260` 新入 `NEW_BUDGETS`。§7 AC-16 同步。 |
| P1-7 | P1 | §4.1、§7 AC-12/13 | L0 预算口径与既有棘轮冲突：`__tests__/fixtures/promptBudget.ts` 写明「12 个分段键名固定（基线 JSON 的键名即这 12 个，**不得增删**）」，而 v1 要为素材顺序**新增一个独立提示词段**并在棘轮表登记。另外 `BROWSER_WORKSPACE_GUIDANCE` 受 1 200 字节硬上限（现约 1 059 字节），v1 想往 L1 加视频步骤却未给字节预算。 | 已改：**不新增第 13 段**——新文字全部并入既有 `rules`（改写 `BROWSER_RULE`）与 `recipes`（新增一条配方）两段；`SOURCING_RULE_MAX_CHARS` 只作段内长度断言，不参与 `L0_PROMPT_CHAR_CEILING` 推导。L1 明确「净增 ≤ 141 字节，必须压缩既有措辞自付」。 |
| P1-8 | P1 | §3.1 vs §3.4、§5.3 | 兜底闸门覆盖范围自相矛盾：§3.1 的 S3 列了四个工具（`search_video / search_image / fetch_web_image / download_web_media`），§3.4 与 §5.3 只给两个工具加 `fallback_reason`。且 `download_web_media` 的 `next_step` 改动落在 `tools/webTools.ts`，而 §4.1 文件表**没有这一行**。 | 已改：统一为**四工具同闸门**（`stockFallback.ts` 一份实现，四处调用）；`tools/webTools.ts` 补入 §4.1 文件表。`acquire_web_materials` 在 realtime 意图下同样过闸门（它内部走 `download_web_media` 的同一端）。 |
| P1-9 | P1 | §3.3.2、§8 R-8 | 新增媒体超时档与既有注释/文档冲突：`browserTools.ts` 的注释写明 `browser_read`「shares this ceiling rather than opening a fourth timeout tier」，CLAUDE.md 不变式 11 只描述图片三端链。v1 事实上开了第五档却未声明，实现者会以为可随意调。 | 已改：§3.3.2 用一张**超时档位表**把五档一次列全，并明确「新增档位必须同一次提交更新 `browserTools.ts` 注释 + CLAUDE.md 不变式 11」，否则视为缺陷。 |
| P1-10 | P1 | §3.5、§4.1 | `qualityLint.ts` 的 `LINT_RULE_CODES` 是**定长 16 条**元组，且源码注释写明「16 条规则，顺序即 §4.10 的表格顺序（`checked_rules` 原样回显）」。v1 新增 3 条（2 blocker + 1 warning）却不提改注释与计数断言，`qualityLint.licenseRule.test.ts` 一类既有断言会红。 | 已改：§3.5 明确 16 → **19**，并列出「同一次提交必须改：注释、`LINT_RULE_CODES` 顺序、抽屉里 `checked_rules` 的计数断言」。 |
| P1-11 | P1 | §3.5、§6.2 | provenance 的**写入方**未定：v1 既让后端 `_commit` 返回 `capture_mode`，又让前端 `webMaterialProvenance.ts` 产出分类，两处都能写同一字段，等于留了一个「前端可自证实时」的漏洞（`bash` 存在时前端数据不可信）。 | 已改：**后端是唯一写入方**（`capture_mode / captured_at / source_kind / published_at`），前端只做只读分类 `classifyCapture`，永不写这些字段；`stock_fallback` 由前端写（它描述的是「模型为何降级」，只有前端知道）。 |
| P2-1 | P2 | §3.3.2 | v1 写 `session.fetch(url, {headers:…})`；实测 `resourceFetch.js` 走的是 `deps.net.request({url, session, method:'GET', redirect:'manual', useSessionCookies:true})` + 逐跳 `checkUrl`。 | 已改：正文改为 `net.request` + `useSessionCookies`，并要求保留逐跳守卫（`MAX_HOPS = 5`）。 |
| P2-2 | P2 | §8 R-2 | 「每会话浏览器开启次数上限 6」在 v1 只出现在风险缓解里，没有实现位置与错误码，属于纸面缓解。 | 已改：§3.4 落到 `tabs.js` 的 `open` 计数 + 错误码 `browser_open_limit`，超限的 `next_step` 指向「带 reason 兜底」。 |
| P2-3 | P2 | §9 | 整轮范围偏大（三个子系统一次交付），风险集中在「视频通道」上，而闸门与质量规则的价值独立于通道。 | 已改：§9 拆成两期，第 1 期只交付纯前端闸门（零后端风险、可独立验收）。 |
| P2-4 | P2 | §5.3 | `acquire_web_materials` 的 `items[]` 从「XOR 二选一」变三选一，`oneOf` 从 2 支变 3 支；v1 未写明 `kind` 与 `video_id/image_id` 的配对约束（`kind:'page_media'` + `video_id` 缺一不可）。 | 已改：§5.3 给出确切 `oneOf` 结构与配对规则。 |
| P2-5 | P2 | §7 AC-5 | 用例名写「`web-user`：…」，指代不明（应为某个 `session_id` 夹具）。 | 已改：改为「给定一个已 `browser_open` 的 workspace 会话」。 |
| P2-6 | P2 | §4.2 | 新配置键 `media_save_enabled`、`media_max_bytes` 未给默认值与 kill switch 语义；五注册点只说了「漏了会 404」。 | 已改：给出默认值（`true` / `104857600`）与「关闭后 `browser_save_video` 移出注册表而非运行时报错」。 |
| P2-7 | P2 | §3.2 | `now` 的时区固定 `+08:00`，对非中国时区用户会把「今日」算错一天。 | 已改：取运行环境本地时区偏移（`Date#getTimezoneOffset`），`{now}` 形如 `2026-11-27 09:59 +09:00`。 |
| P2-8 | P2 | §3.4 | `context.browserAttempted` 只由 `browser_open` 成功置位，但 `find_web_images`（`extract_web_images` + `session_id`）也能拿到候选；v1 未说明它算不算「试过浏览器」。 | 已改：明确**不算**——只有 `browser_open` 成功才置位，防止用「从别的会话捞候选」绕过首选通道。 |

**结论摘要**：v1 的意图闸门（S1）、兜底闸门（S3）与质量规则（S5）方向正确，可保留；**视频落地通道（S2）的前提判断错误、且会重复实现既有能力**，是本次重构的重点。上列 P0 与 P1 已全部落进 v2 正文，P2 已在正文留明确说明。

---

## 1. 概述（Overview）

用户在用 Agent 剪辑视频时，真实需求分两类：一类是「随便配个画面就行」，另一类是「我要**今天**的热点新闻画面、真实照片、真实现场视频」。当前 Agent 对第二类的处理是**概率性**的：提示词里有一句 `BROWSER_RULE` 提示「实时/真实内容走浏览器」，但 Pexels / Unsplash 的 `search_video` / `search_image` 与浏览器工具处于**同等可选**的地位，模型在检索阶段经常先调图库、拿到一堆过期商业图就收工；`CATEGORY_USAGE_HINTS[search_tools]` 甚至把「搜索工具查询 Pexels/Unsplash/Freesound」当成默认首选。结果是用户拿到一条「今天新闻」的视频，画面上却是一张 2019 年的库存照片，而界面没有任何提示。

更硬的缺口在**能力**上，但要**精确描述**（v1 在这里判错了）：浏览器通道的**图片**链路是完整的（`browser_read {images:true}` → `browser_save_image`，图片 id 闭集 `i1…i99`，字节经标签页 partition 的会话 cookie 抓取），**字节抓取层对媒体也早已可用**（`resourceFetch.js` 的 `KIND_PREFIXES.media` 覆盖 `video/*`、`audio/*`；`resources.fetch_via_tab(kind='media')` 带分区会话 Cookie + `Referer`；用户右键「保存到素材库」对 `kind='media'` 已生效）。真正缺的是 **Agent 侧那一段**：没有「视频候选闭集」可枚举，没有闭集保存路由，没有入库时的实时性溯源。于是模型即使判断对了「要真实视频」，也只能去调只吃公开直链的 `download_web_media`，遇到防盗链、登录墙、页面内嵌播放器时必然失败——**失败原因是入口不对，不是没有通道**。

本设计要交付三件事：**(1) 一个确定性的素材获取策略闸门**——一旦识别出「实时/真实/新闻播报」意图，就先走浏览器取真实素材，图库检索降级为**必须申报理由的兜底**；**(2) 打通 Agent 侧的视频闭集通道**——`browser_read {media:true}` 暴露视频候选闭集 `m1…m99`，`browser_save_video` 只收闭集 id，字节复用既有 `resourceFetch` 通道（不再另建一套抓取器）；**(3) 让「素材是实时的还是库存的」变成可观测、可校验、可对外披露的事实**——溯源字段扩展、质量规则新增阻断项、界面双语披露。

设计的边界很明确：不新增模型、不改编辑操作语义（`add_materials` / `add_to_track` 一个字节都不变）、不新增工具类别（复用 `browser_tools` / `search_tools` / `web_tools`）、不新建第二条字节抓取通道，并且**守住 L0 提示词预算**（`L0_PROMPT_CHAR_CEILING = 19 800 = L0_NO_INDEX_CHAR_MAX 18 500 + SKILL_INDEX_TOTAL_MAX_CHARS 1 300`）——本轮新增的提示词文字必须靠压缩既有措辞自付成本，不得抬高任何上限数字。

---

## 2. 现状与缺口（代码事实，v2 逐条实测）

| 位置 | 现状（实测） | 缺口 |
|---|---|---|
| `src/lib/video-editing-agent/promptParts.ts` · `BROWSER_RULE` | 132 字符上限的 L0 规则：「实时/真实内容走浏览器」；`BROWSER_RULE_YOLO` 为 119 字符变体 | 只说「也走」，未规定**优先级**与**兜底需申报**；无「今日是哪天」的时钟 |
| 同文件 · `CATEGORY_USAGE_HINTS[SEARCH_TOOLS]` | 「Search tools query external APIs (Pexels, Unsplash, Freesound)」 | 措辞把图库写成检索的**默认**入口，与真实意图冲突 |
| 同文件 · `WORKFLOW_RECIPES_MD` | 只有「仅入库 vs 上轨」「字幕」两条配方 | 没有「实时素材流程」这一条 |
| `tools/browserTools.ts`（143 行） | `browser_open/read/act/close` + `browser_save_image`（`image_id` 闭集 `^i[1-9][0-9]?$`）；`browser_read` 无 `media` 参数 | **没有 `browser_save_video`**；`browser_read` 无法枚举视频候选 |
| `tools/webTools.ts`（61 行） | `download_web_media` 吃 `candidate_id` 或公开直链，`timeout: 185000` | 防盗链/登录/内嵌播放器一律失败，且 `next_step` 只说「换一个地址」，不指向浏览器通道 |
| `tools/searchImage.ts` / `searchVideo.ts` | 无条件可调用，`materialized:false` 的候选也会入库 | 无「实时意图下必须先走浏览器」的闸门 |
| `tools/webMaterialProvenance.ts`（79 行） | 只有 `isLicenseDeclared` + 两个 `collect*`，只看 `isWeb` / `license_status` | 无法区分**真实抓取**与**库存替代**，无法做实时性校验 |
| `tools/qualityLint.ts` · 规则 `web_material_license_unknown` | 16 条定长规则元组，第 16 条是授权不明告警 | 没有「实时意图 → 库存替身」阻断项 |
| `agent_skills/builtin/`（8 个技能） | 有 `web-footage-sourcing`、`news-digest-video`，但「检索」第一步就是 `web_search` | 未表达「浏览器优先、图库兜底」；无实时热点专项技能 |
| `desktop/main/browserWorkspace/resourceFetch.js` | **已支持 `kind='media'`**：`KIND_PREFIXES.media = ['image/','video/','audio/']`，`net.request({session, useSessionCookies:true})` + `Referer` + 逐跳 `checkUrl` + `MAX_HOPS=5` + 55 s 超时 | **没有 Range 能力**、超时是硬编码常量、无媒体专属大小/时长约束 |
| `desktop/main/browserWorkspace/pageScripts/snapshot.js` | 有 `collectImages`（产出图片候选） | **没有 `collectMedia`**（`<video>/<source>/og:video/JSON-LD`） |
| `backend-services/.../browser_workspace/resources.py`（76 行） | `LIMITS = {"image": 10 MiB, "media": 100 MiB}`，`fetch_via_tab` 已带 cookie | 媒体上限 100 MiB（不是 v1 写的 256 MiB）；无闭集校验 |
| `backend-services/.../web_research/web_media_download.py`（121 行） | `media_signature()` 接受 `ftyp`/Matroska/`ID3`/MP3 帧/WAV；`_commit()` 写 `metadata.source='web'` + `provenance.source='workspace'` + `source_kind='browser'` | **不接受 FLV**；无 `capture_mode`；去重靠 `store_research_download_async` 既有幂等路径 |

---

## 3. 技术设计（Technical design）

### 3.1 总体决策顺序（唯一权威链路）

一次素材获取的判定顺序被固化为五步，任何一步命中即停止向下：

```
S1 意图闸门 sourcingIntent(userText) → tier ∈ {realtime, evergreen, unspecified}
         │  realtime / real_media
         ▼
S2 浏览器优先：browser_open → browser_read{images|media|article} →
         browser_save_image / browser_save_video（会话 cookie，闭集 id）
         │  失败（登录墙、验证码、防盗链、无候选、HLS 流）
         ▼
S3 兜底闸门：图库/直链工具（search_video / search_image / fetch_web_image / download_web_media）
         必须携带 fallback_reason，写进 provenance.stock_fallback
         ▼
S4 溯源登记：capture_mode / captured_at / source_kind / license_status
         ▼
S5 质量规则：realtime 意图下出现「纯库存替身」→ 阻断导出前复核
```

关键原则：**闸门是确定性的、在工具边界执行的**，不依赖模型是否读懂了提示词。提示词只负责「让模型知道有这个顺序」，工具负责「不按顺序就报错」。

S3 覆盖的是**四个**工具，不是两个：`search_video`、`search_image`、`fetch_web_image`、`download_web_media`。`acquire_web_materials` 是 `download_web_media` 的批量形态，同一闸门在它开工前先过一遍（见 §3.4）。

### 3.2 S1 意图闸门（`sourcingIntent.ts`，纯函数、无 IO）

```ts
export type SourcingTier = 'realtime' | 'evergreen' | 'unspecified';
export type SourcingNeed = 'news' | 'real_photo' | 'real_video' | 'none';

export interface SourcingIntent {
  tier: SourcingTier;              // realtime = 必须实时；evergreen = 库存 OK；unspecified = 未表态
  need: SourcingNeed;              // 需要什么类型的真实素材
  reasons: string[];               // 命中的词元，便于审计与测试断言
  browserRequired: boolean;        // = tier === 'realtime'
  stockAllowed: boolean;           // = tier !== 'realtime'
  decidedAt: string;               // ISO 时间，写入溯源
}

export function detectSourcingIntent(text: string, now?: Date): SourcingIntent;
```

判定规则（按顺序，命中即累加 reasons，不短路）：

1. **实时词元**（中文 + 英文双表，`REALTIME_LEXICON`）：
   `今日/今天/最新/刚刚/实时/目前/现在/本周/本月/热点/热搜/头条/新闻/资讯/播报/股价/汇率/天气/台风/地震/选举/比赛结果/发布会/刚刚发生` 与 `today/latest/breaking/live/current/this week/news/headline/just happened/update`。
   同句出现**时间锚点 + 事件类名**（如「新闻」「发布会」「赛事」）即判 `realtime`。
2. **真实素材词元**（`REAL_MATERIAL_LEXICON`）：`真实照片/真实图片/实拍/现场/真实现场/真实视频/实景/纪实/不要库存图/不要网图/AI 图不要/unsplash 不要` 与 `real photo/real footage/actual/on-site/not stock/no AI image`。
3. 命中 2 而未命中 1 → `tier='realtime'`（用户明确要真实素材），`need` 取具体类型。
4. 显式**否定实时**（`不用实时/随便配个图/库存图就行/素材而已`、`stock is fine`）→ `tier='evergreen'`（否定词优先级高于 1、2 的裸命中，且 `reasons` 记 `negated`）。
5. 其余 → `tier='unspecified'`（走默认：先用 `web_search` 探一次，若候选明显过期则自然落到浏览器）。

`decidedAt` 与 `now` 注入提示词的「当前时间」段，使「今日新闻」可解析为具体日期；**这是本设计唯一的非确定性来源，也是必须存在的**——没有当前时间，模型无法判断「最新」到底指哪天。`{now}` 形如 `2026-11-27 09:59 +09:00`，时区偏移取**运行环境本地时区**（`Date#getTimezoneOffset`），不硬编码 `+08:00`（否则非中国时区用户会把「今日」算错一天）。

`detectSourcingIntent` 在 `agent.ts` 每次运行开始时调用一次，结果放进 `ToolContext.sourcingIntent`，同时传进 `buildSystemPrompt({ sourcingIntent, now })`。禁止在工具内部重新扫历史消息（历史会被压缩，扫描结果不稳定）。

### 3.3 S2 浏览器真实素材通道

#### 3.3.1 读：`browser_read {media:true}`

新增参数 `media?: boolean`、`media_max?: 1..50`。返回 `media[]`，每项**只暴露闭集 id**：

```jsonc
{ "video_id": "m1", "source": "video_tag|source_tag|og_video|jsonld", "mime": "video/mp4",
  "width": 1920, "height": 1080, "duration_s": 42.5, "has_audio": true,
  "progressive": true, "page_url": "https://…", "poster_url": "https://…",
  "needs_session": true }
```

候选由**新增**的页面脚本 `desktop/main/browserWorkspace/pageScripts/mediaCandidates.js`（`collectMedia`）产出，与既有 `collectImages` 同构：扫描 `<video>` / `<video><source>` / `og:video` / JSON-LD `contentUrl`，按 URL 去重后编号 `m1…m99`。后端在 `browser_workspace/media.py` 里归一化并登记 `TabEntry.media` 闭集（与 `images.py` 的 `normalise/attach` 一一对应），**截断发生在后端**，主进程固定取前 100。

`progressive=false`（HLS `m3u8` / DASH `mpd` / `blob:`）的候选**必须**带 `unsupported_reason`，并**不进入可保存闭集**——本轮明确不支持分段流（见风险 R-3）。

#### 3.3.2 写：`browser_save_video`（新工具）

与 `browser_save_image` 同构的三层防线：

1. **Schema 层**：`video_id` 必须匹配 `^m[1-9][0-9]?$`，`additionalProperties:false`，**绝不接受 URL**；
2. **后端层**：`TabEntry.media` 是闭集，`video_id` 不在其中 → `422 media_not_in_closed_set`（错误码与既有 `image_not_found` 分开，便于模型区分）；
3. **主进程层**：抓取前再过一次 URL 守卫（`navigationGuard` 同源规则），拒绝私网/非 http(s)，**逐跳重检**（沿用 `resourceFetch` 的 `MAX_HOPS = 5`）。

**字节抓取复用既有通道**：调用 `resourceFetch.js` 的 `fetchResource({tab_id, url, kind:'media', max_bytes, timeout_ms})`，即 `net.request({ url, session, method:'GET', redirect:'manual', useSessionCookies: true })` 并带 `Referer: page_url` —— 这是「真实视频能落地」的关键差别，也是**不新建 `mediaFetch.js`** 的理由（v1 的新建会导致同一抓取面存在两套校验与两套守卫）。本轮对 `resourceFetch.js` 只做三处增量：

- 新增可选 `timeout_ms`（默认仍是 55 000，图片链不受影响）；
- `kind='media'` 时带上 `Range: bytes=0-`（若服务端回 206 则按分段拼接并在总量处校验，回 200 则整段收，两条路都过同一 `maxBytes`）；
- 媒体分支新增 `content-length` 预检：超过上限直接 `resource_too_large`，不下载一个字节。

落地后：

- magic number 校验 `ftyp`(mp4/mov) / `1A45DFA3`(webm)，**复用 `web_media_download.media_signature()`**，不为新通道另写一份。**FLV 本轮不支持**（`media_signature` 现在也不接受 FLV，本轮不改这个共享函数）；
- `size === 0` 一律按失败上报（沿用 `download_url` 的既有纪律）；
- 上限 `MAX_MEDIA_BYTES = 104_857_600`（100 MiB，与 `resources.LIMITS['media']` 和 `download_material` 的 `maximum` 三处一致），时长上限 600 s，超限 `media_too_large`（不截断、不转码）；
- 入库复用 `web_media_download.download_material(...)`（与 `browser_save_image` 完全同一条严格路径），因此素材标记沿用既有口径：`material.metadata.source='web'`、`provenance.source='workspace'`、`provenance.tab_id=<session_id>`，**不新增 `source` 枚举值**；本设计新增的只有 `provenance.capture_mode='browser_session'`；
- 去重沿用既有幂等路径（`store_research_download_async`，identifier `web-<sha256[:24]>`），同页同 URL 二次保存命中后返回 `already_in_library=true` 而不是重复写盘。

**超时档位（全表，五档一次列清）**：

| 档 | 用途 | 前端 | 后端 | 主进程 |
|---|---|---|---|---|
| T1 | 普通 `browser_read` | 15 000 ms | — | 快照 10 s |
| T2 | `browser_read {images\|article\|media}` | 25 000 ms（`BROWSER_READ_IMAGES_TIMEOUT_MS`，不新开档） | — | 脚本 10 s |
| T3 | 可能等人类的 `open/act/request_user` | 140 000 ms | 135 s | — |
| T4 | `browser_save_image` | 60 000 ms | 55 s（`FETCH_TIMEOUT_S`） | 55 000 ms |
| **T5** | **`browser_save_video`** | **190 000 ms（`BROWSER_MEDIA_SAVE_TIMEOUT_MS`）** | **185 s（`SAVE_MEDIA_TIMEOUT_S`）** | **185 000 ms（入参）** |

T5 是**本轮新开的档位**，因此同一次提交必须：① 更新 `browserTools.ts` 里「shares this ceiling rather than opening a fourth timeout tier」这句注释的边界（它只针对 `browser_read`，T5 属 save 链）；② 在 CLAUDE.md 不变式 11 补一条 T5 三端同行。`driver.fetch_resource()` 相应增加 `timeout_s=None` 可选入参：图片仍传 55（T4 链不变），媒体传 185。**禁止**直接把 `FETCH_TIMEOUT_S` 改成 185——那会让图片链的三端等式失效。

#### 3.3.3 批量：`acquire_web_materials` 扩展

`items[]` 由「`candidate_id` XOR `url`」扩展为三选一：`candidate_id` XOR `url` XOR `{ session_id, video_id | image_id }`。`kind` 增加 `'page_media'`。确切约束：

- `kind: 'page_media'` 时**必须**给 `session_id` **且**给 `video_id` 或 `image_id` 之一（schema `oneOf` 第 3 支，`required: ['session_id','kind']` + `anyOf: [required video_id, required image_id]`），并禁止同时出现 `candidate_id`/`url`；
- `kind: 'image' | 'media'` 保持原有「`candidate_id` XOR `url`」两支，行为零变化；
- **同一批 `kind='page_media'` 最多 3 条**：并发仍为 3，单条超时按 kind 取 35 000 / 190 000 ms，批总截止 `BATCH_DEADLINE_MS = 240_000` **不变**。3 条×190 s 恰好一波完成；若允许 6 条，第 2 波必然撞截止被 `skipped: batch_deadline`（这是 v1 的自相矛盾处），故在 schema 的 `maxItems` 层面按 kind 约束，不靠提示词劝阻；
- 合并入库仍是**一次** `add_materials`（既有 `publishCollected` 不变）。

#### 3.3.4 登录墙与 YOLO

- 互动模式：登录/验证码 → `browser_request_user`（`login|` 前缀那套既有契约不变）。
- YOLO：`browser_request_user` 不注册（既有事实：`createBrowserTools` 在 `autonomy === 'yolo'` 时提前返回），此时真实素材通道可能整段不可用。YOLO 下**允许**落到 S3 兜底，但 `fallback_reason` 必须是 `browser_blocked`，且**必须在最终消息里说明**「实时素材因登录墙未获取到，使用了库存素材」；禁止静默替代。
- 研究小队成员（`delegate_research`）按既有 `dispatch.pick_mode` 落 `isolated`，**不参与**本通道；`sourcingIntent` 只影响主循环。沙盒里 `browser_read {media:true}` 只回清单并标记 `media_save_supported:false`（与 `images.isolated_candidates` 同一处置），不假装成功。

### 3.4 S3 兜底闸门（图库降级必须申报）

`search_video` / `search_image` / `fetch_web_image` / `download_web_media` 增加可选参数 `fallback_reason?: 'browser_unavailable' | 'browser_blocked' | 'not_found_after_browser' | 'user_approved_stock'`。

执行逻辑（四个工具同一份实现，抽到 `tools/stockFallback.ts`）：

```
if (context.sourcingIntent.tier !== 'realtime') → 正常执行（并记 capture_mode='stock_search'）
else if (!context.webCapabilities?.workspace_browser?.available
          && !context.webCapabilities?.browser?.available) → 允许，
        capture_mode='stock_search', stock_fallback='browser_unavailable'
else if (context.sourcingIntent.stockAllowed) → 允许
else if (!fallback_reason) → 拒绝：error_code='realtime_source_required'
        next_step='Open the real page first: explore_tools(browser_tools) → browser_open → browser_read{media|images} → browser_save_video/browser_save_image. Add fallback_reason only if browser failed.'
else if (fallback_reason !== 'user_approved_stock' && !context.browserAttempted) → 拒绝：
        error_code='stock_fallback_unearned'，next_step 同上（必须先真的试过浏览器）
else → 允许，provenance 记 stock_fallback=<reason>，user_approved = (reason==='user_approved_stock')
```

`context.browserAttempted` 由 `browser_open` **首次成功**时置 `true`（`ToolContext` 内一个布尔位，会话级）。注意两个边界：

- `extract_web_images` 用一个 `session_id` 捞候选**不算**「试过浏览器」，不置该位——否则模型可以绕过首选通道；
- 该位一旦置 `true` 不回退（一次性），避免「失败→重开→再失败」的循环。

**循环硬闸**：`tabs.js` 的 `open` 路径按 `run_id` 计数，同一 run 超过 6 次返回 `browser_open_limit`；闸门在拒绝时给出的 `next_step` 恒指向「带 reason 兜底」，不再鼓励重开。

拒绝返回体统一为 `{ success:false, error_code, next_step, sourcing:{tier,need,reasons} }`，文本不超过既有 `RESULT_BYTE_CAP`。

### 3.5 S4 溯源与 S5 质量规则

`WebMaterialProvenance` 扩展（新增字段全部 optional，向后兼容；既有必填字段 `source_page_url/final_url/title/retrieved_at/sha256` 不变）：

```ts
capture_mode?: 'browser_session' | 'direct_url' | 'stock_search' | 'ai_generated';
captured_at?: string;        // 抓取时刻（ISO8601，带时区）
source_kind?: 'browser' | 'news' | 'official' | 'social' | 'stock' | 'unknown';
                             // 既有后端写 'browser'（通道语义）；本轮允许细化，'browser' 保持合法
publisher?: string;          // 站点名/作者（来自 article.byline 或 og:site_name）
published_at?: string;       // 原文发布时间（可能缺失，缺失就不写）
realtime_verified?: boolean; // capture_mode==='browser_session' 且 captured_at 距今 ≤ 意图窗口
stock_fallback?: 'browser_unavailable' | 'browser_blocked' | 'not_found_after_browser' | 'user_approved_stock';
user_approved?: boolean;
```

**写入方唯一**：`capture_mode / captured_at / source_kind / published_at` 一律由**后端**在入库时写（`web_media_download._commit` 已有 `captured_at` 与 `source_kind` 的写入点，本轮只是补 `capture_mode` 并让 `source_kind` 可细化）；前端**只读**，永不写这四个字段。`stock_fallback` / `user_approved` 是唯一由前端写的两个（它们描述的是「模型为何降级」，只有模型侧知道）。这条分工的理由与 `isLicenseDeclared` 相同：同一事实只有一个判定点，否则 `bash` 存在时前端数据不可信。

`webMaterialProvenance.ts` 新增两个纯函数：`classifyCapture(entry)`（按上面字段归纳出 `'realtime' | 'stock' | 'unknown'`；`source_kind === 'browser'` 视为「通道正确、性质未知」，**不得**归为 `stock`）与 `summarizeSourcing(entries)`（给披露文案与质量规则共用一份判定）。

`qualityLint.ts` 新增三条规则（`LINT_RULE_CODES` 由 **16 条变 19 条**，追加在末尾以保持既有 16 条的序号与 `checked_rules` 回显不变）：

- `realtime_material_missing`（**blocker**，仅当 `sourcingIntent.tier==='realtime'`）：时间线上没有任何 `classifyCapture === 'realtime'` 的网络素材 → 阻断「导出前复核」，文案说明「用户要求实时/真实素材，当前全部为库存或生成素材」。
- `stock_substitute_unlabeled`（**blocker**）：存在 `capture_mode='stock_search'` 且 `stock_fallback` 缺失的素材（即静默替代）→ 阻断；补齐理由后自动消失。
- `capture_time_missing`（warning）：`browser_session` 但无 `captured_at`。
- 既有 `web_material_license_unknown` 不变，三条新规则与它共用 `collectTimelineWebMaterials`。

同一次提交必须同步：`LINT_RULE_CODES` 上方的「16 条规则」注释、规则顺序表、以及任何断言规则条数的既有用例（`qualityLint.licenseRule.test.ts` 属回归保护集，先红后绿的证据要在 PR 里给出）。

---

## 4. 文件 / 模块变更计划

### 4.1 前端（`src/`）

| 文件 | 新/改 | 意图 |
|---|---|---|
| `src/lib/video-editing-agent/sourcingIntent.ts` | 新 | S1 意图闸门纯函数 + 词表 + 类型 |
| `src/lib/video-editing-agent/tools/stockFallback.ts` | 新 | S3 兜底闸门共用实现与拒绝文案（四工具共用） |
| `src/lib/video-editing-agent/promptParts.ts` | 改 | `BROWSER_RULE`/`BROWSER_RULE_YOLO` 改写（并入素材顺序，**不新增段**）、`SEARCH_TOOLS` hint 改写、`WORKFLOW_RECIPES_MD` 增一条配方、`WEB_TOOLS`/`EGRESS_TOOLS` hint 增 next_step、`BROWSER_WORKSPACE_GUIDANCE`（L1）增媒体步骤且**净增 ≤141 字节** |
| `src/lib/video-editing-agent/systemPrompt.ts` | 改 | `BuildSystemPromptInput` 增 `sourcingIntent`/`now`；`now` 渲染进既有 `rules`/`projectState` 段；新增段内长度断言常量 `SOURCING_RULE_MAX_CHARS`（**不新增段、不改 L0 上限推导**） |
| `src/lib/video-editing-agent/tools/browserTools.ts` | 改 | `browser_read{media,media_max}`、新工具 `browser_save_video`、`BROWSER_MEDIA_SAVE_TIMEOUT_MS = 190_000`、更新 T2/T5 注释边界 |
| `src/lib/video-editing-agent/tools/acquireWebMaterials.ts` | 改 | items 支持 `{session_id, video_id\|image_id}`、`kind:'page_media'`、按 kind 的 3 条上限 |
| `src/lib/video-editing-agent/tools/searchImage.ts` | 改 | 接入兜底闸门 + 溯源 `capture_mode` |
| `src/lib/video-editing-agent/tools/searchVideo.ts` | 改 | 同上 |
| `src/lib/video-editing-agent/tools/webTools.ts` | 改 | `fetch_web_image` / `download_web_media` 接同一闸门；失败 `next_step` 指向 `browser_open` |
| `src/lib/video-editing-agent/tools/webMaterialProvenance.ts` | 改 | `classifyCapture` / `summarizeSourcing`（只读分类，不写字段） |
| `src/lib/video-editing-agent/tools/qualityLint.ts` | 改 | 三条新规则（16→19）+ 注释与顺序表同步 |
| `src/lib/video-editing-agent/types.ts` | 改 | `ToolContext.sourcingIntent` / `browserAttempted` / `webCapabilities` 可读化 |
| `src/types/webResearch.ts` | 改 | `WebMaterialProvenance` 字段扩展、`BrowserMediaCandidate` |
| `src/lib/video-editing-agent/agent.ts` | 改 | 运行开始计算 `sourcingIntent`、传入 prompt 与 context |
| `src/lib/i18n.ts` | 改 | 「实时素材未获取/已用库存替代」中英双语披露（须同时登记 freeze 或 live 台账） |
| `src/lib/video-editing-agent/__tests__/sourcingIntent.test.ts` | 新 | 词表/否定/边界 |
| `src/lib/video-editing-agent/__tests__/stockFallback.test.ts` | 新 | 闸门矩阵（realtime×browser×reason），四工具各一组 |
| `src/lib/video-editing-agent/__tests__/browserMediaTools.test.ts` | 新 | schema 闭集、T5 三端常量、YOLO 不注册 |
| `src/lib/video-editing-agent/__tests__/qualityLint.realtimeRule.test.ts` | 新 | 两条阻断项 + 条数 19 |
| `src/lib/video-editing-agent/__tests__/promptBudgetRatchet.test.ts` + `fixtures/prompt-budget-baseline.json` | 改 | **12 段名不变**，只重测基线（同一次提交）；断言等式不变 |
| `src/lib/video-editing-agent/tools/__tests__/webTools.test.ts` | 改 | `browser_read{media}` 参数与返回、`download_web_media` 的 next_step |

### 4.2 后端（`backend-services/basic-service/`）

| 文件 | 新/改 | 意图 |
|---|---|---|
| `app/models/web_research_models.py` | 改 | `BrowserMediaCandidate`、`BrowserSaveMediaRequest`（`extra="forbid"`，**无 `max_bytes`**）、`BrowserReadRequest.media/media_max` |
| `app/services/browser_workspace/media.py` | **新** | 视频闭集归一化 + 保存委派（**逻辑全在此**，与 `images.py` 对称） |
| `app/services/browser_workspace/images.py` | 不改 | 图片链路零改动（v1 误列为改动点，已纠正） |
| `app/services/browser_workspace/driver.py` | 改 | `fetch_resource(..., timeout_s=None)`；新增 `SAVE_MEDIA_TIMEOUT_S = 185`；`FETCH_TIMEOUT_S = 55` **保持不变** |
| `app/services/browser_workspace/service.py` | 改（≤350 行，净增 ≤2） | `read(media=…)` 透传 + `save_video` 委托，全部一行式委托 |
| `app/services/browser_workspace/dispatch.py` | 改（**净增 0 行，保持 200**） | 仅登记新模式，禁止内联逻辑；预算已满，任何净增即 `test_line_budgets_bw.py` 变红 |
| `app/routers/research_browser_router.py` | 改（预算 150 → **165**） | `POST /browser/{session_id}/save-video` |
| `app/services/web_research/web_media_download.py` | 改 | `media_signature` 保持现状（不加 FLV）；`_commit` 补 `capture_mode='browser_session'`；`source_kind` 允许细化值 |
| `app/services/web_research/media_worker.py` | 改 | 仅「视频时长探测」（`probe_async` 复用）；**入库与去重不在此文件** |
| `app/services/web_research/egress_policy.py` | 改 | `media_fetch` 模式的 reason 码（与 `navigationGuard` 共享 fixture 同步） |
| `app/services/web_research/web_research_service.py` | 改 | 浏览器媒体候选透传（不含字节） |
| `app/services/agent_skills/builtin/web-footage-sourcing/SKILL.md` | 改 | 浏览器优先、图库兜底须申报 |
| `app/services/agent_skills/builtin/news-digest-video/SKILL.md` | 改 | 配图步骤改为「先浏览器抓原页真实图/视频」 |
| `app/services/agent_skills/builtin/realtime-news-sourcing/SKILL.md` | **新** | 新技能：实时热点素材一条龙（≤3500 码点且 ≤10240 字节） |
| `config/browser-workspace-config.yaml` | 改 | `media_save_enabled: true`（关闭时 `browser_save_video` **移出注册表**而非运行时报错）、`media_max_bytes: 104857600`（> `resources.LIMITS` 时以 LIMITS 为准） |
| `app/services/system_settings_{service,models}.py` + `system_settings_router.CATEGORY_METADATA` + 前端设置面板 | 改 | 五个注册点同上，漏 `CATEGORY_METADATA` 会让面板静默 404 |
| `tests/test_browser_workspace_media.py` | 新 | 闭集/超时/体积/去重/FLV 拒绝 |
| `tests/test_line_budgets_bw.py` | 改 | `media.py ≤260` 新入表；`research_browser_router.py` 150 → 165 |
| `tests/test_builtin_skills.py`（既有技能套件） | 改 | 新技能 frontmatter 与字节上限 |

### 4.3 桌面主进程（`desktop/`）

| 文件 | 新/改 | 意图 |
|---|---|---|
| `desktop/main/browserWorkspace/pageScripts/mediaCandidates.js` | **新** | 页面脚本 `collectMedia`：`<video>`/`<source>`/`og:video`/JSON-LD，产出 `m1…m99` 闭集（与 `snapshot.js` 的 `collectImages` 同构） |
| `desktop/main/browserWorkspace/resourceFetch.js` | 改 | `timeout_ms` 入参、`kind='media'` 的 `Range` 与 `content-length` 预检；**不新建 `mediaFetch.js`** |
| `desktop/main/browserWorkspace/controlServer.js` | 改 | `/v1/resources/fetch` 透传 `timeout_ms` |
| `desktop/main/browserWorkspace/commands.js` | 改 | 注册 `readMedia`（`saveMedia` 复用既有 `fetchResource` 路径） |
| `desktop/main/browserWorkspace/tabs.js` | 改 | 按 `run_id` 的 `open` 计数上限 6 → `browser_open_limit` |
| `desktop/main/browserWorkspace/hardening.js` | 改 | 放行 `media/*` 响应（每个 `webRequest` 事件仍只注册一次） |
| `desktop/main/browserWorkspace/pageScripts/mediaCandidates.test.js` | 新 | jsdom：候选去重、`progressive` 判定、`m` 编号闭集 |
| `desktop/main/browserWorkspace/resourceFetch.media.test.js` | 新 | 假 Electron：206 拼接、`content-length` 预检、超限、size=0、超时入参 |
| `desktop/package.json` | 改 | `test:browser` 纳入新套件 |

---

## 5. 接口设计

### 5.1 `POST /api/web-research/browser/{session_id}/save-video`（新）

路由前缀为 `/web-research`，主应用挂在 `/api` 下，与既有 `/browser/{session_id}/save-image` 同级。

```jsonc
// 请求（extra="forbid"；session_id 只在 path，绝不回显 body；无 max_bytes）
{ "video_id": "m1", "name": "现场.mp4", "snapshot_version": 7 }
```

响应（`BaseResponse` 外壳）：

```jsonc
{ "success": true, "message": "saved", "timestamp": "…",
  "data": { "material": { "id": "web-…", "name": "现场.mp4", "type": "video",
             "duration": 42.5, "width": 1920, "height": 1080, "size": 18874368,
             "local_url": "/api/storage/files/cached_materials/…/abc.mp4",
             "metadata": { "source": "web", "provenance": { "…": "…" } } },
            "provenance": { "source_url": "…", "source_page_url": "…",
                            "final_url": "…", "source": "workspace",
                            "tab_id": "…", "captured_at": "…",
                            "capture_mode": "browser_session",
                            "source_kind": "news", "license_status": "unknown" },
            "already_in_library": false } }
```

错误码（HTTP / `error_code`）：`423 workspace_locked`（身份闸门锁定，与既有 `control_client` 一致）、`422 media_not_in_closed_set`、`422 media_stream_unsupported`（m3u8/DRM/blob）、`422 resource_too_large`（**沿用既有码**，不新造 `413 media_too_large`，避免同一语义两种码）、`403 <verdict.code>`（URL 守卫）、`504 upstream_timeout`（**沿用既有码**）、`503 browser_unavailable`、`409 stale_snapshot`（与图片链路同一处置）。

### 5.2 `browser_read` 请求扩展

`media?: boolean`、`media_max?: 1..50`、`media_from?: 0..199`（分页）。`media` 与 `images`/`article` 可并存；任一为真就使用 T2（25 000 ms）天花板，不新开档。

### 5.3 工具签名（模型可见）

| 工具 | 变化 |
|---|---|
| `browser_read` | 新增 `media`、`media_max`；返回 `media[]`（闭集 `m` 前缀） |
| `browser_save_video` | **新**：`{session_id, video_id, name?, snapshot_version?}`，永不接受 URL |
| `acquire_web_materials` | `items[]` 三选一；`kind` 增 `page_media`（`page_media` 一批 ≤3，且必须 `session_id` + `video_id｜image_id`） |
| `search_video` / `search_image` / `fetch_web_image` / `download_web_media` | 新增 `fallback_reason`；实时意图下无理由 → `realtime_source_required`；没试过浏览器 → `stock_fallback_unearned` |
| `download_web_media` / `fetch_web_image` | 失败时 `next_step` 指向 `browser_open`（不再只说「换一个地址」） |

---

## 6. 数据模型

### 6.1 内存态

```ts
interface ToolContext {           // 既有接口，仅新增字段
  sourcingIntent: SourcingIntent; // 运行开始计算一次
  browserAttempted: boolean;      // browser_open 首次成功置 true（一次性，不回退）
  webCapabilities?: WebCapabilitySnapshot; // 既有字段，闸门读它判断浏览器是否可用
}
```

`SourcingIntent`、`WebMaterialProvenance`（扩展后）、`BrowserMediaCandidate` 见 §3.2 / §3.5 / §3.3.1。

### 6.2 持久化

- **素材**：沿用既有 `cached_materials` 行与既有落盘路径；**不新增 `source` 枚举值**（`metadata.source` 仍是 `'web'`，工作台来源仍是 `provenance.source='workspace'`）。identifier 沿用 `web-<sha256[:24]>`，去重沿用 `store_research_download_async` 的既有幂等路径与 `already_in_library` 标志。
- **实时性标记**：全部写入 `MaterialItem.metadata.provenance`（JSON，随项目落盘）。理由：SQLite 表由 `create_all` 建立，新增列不会落到既有数据库文件，改列属于需要 PRAGMA 守卫的风险动作。判定字段是 `capture_mode`，不是 `source`。
- **可选增强（同一 PR，默认关闭）**：`app/database.py` 增 `ensure_column(table, column, ddl)`（`PRAGMA table_info` 探测 + 幂等 `ALTER TABLE … ADD COLUMN`），仅新增可空列 `capture_mode VARCHAR(16)`、`captured_at DATETIME`。**禁止**任何 `DROP`/重建；此路径必须配 `tests/test_database_additive_column.py`，否则不启用。

---

## 7. 测试与验收标准

| # | 验收项 | 检查方式 |
|---|---|---|
| AC-1 | 「今天的新闻」「最新热点」「真实照片，不要库存图」判为 `realtime`；「随便配个图」「不用实时」判为 `evergreen` | `sourcingIntent.test.ts` 词表逐条断言 `reasons` |
| AC-2 | 实时意图 + 浏览器可用 + 无 `fallback_reason` → 四个图库/直链工具**均**返回 `realtime_source_required`，文本含 next_step | `stockFallback.test.ts` 4×矩阵 |
| AC-3 | 实时意图 + 未调用过 `browser_open` + 给了 `browser_blocked` → 仍拒绝（`stock_fallback_unearned`） | 同上 |
| AC-4 | 浏览器不可用 → 允许兜底，素材 `capture_mode='stock_search'`、`stock_fallback='browser_unavailable'` | 同上 |
| AC-5 | 给定一个已 `browser_open` 的 workspace 会话：`browser_read{media:true}` 返回 `m1…mN`；`progressive=false` 的候选带 `unsupported_reason` 且不可保存 | `browserMediaTools.test.ts` + `test_browser_workspace_media.py` |
| AC-6 | `browser_save_video` 传 URL 或 `i1`/`m0`/`m100` → schema 校验失败（0 次网络请求） | 前端 schema 断言 + 后端 422 |
| AC-7 | 保存成功 → `provenance.capture_mode='browser_session'`、`provenance.source='workspace'`、`metadata.source` 仍为 `'web'`、`captured_at` 存在、`realtime_verified=true` | 后端集成测试 |
| AC-8 | 同 URL 二次保存 → `already_in_library=true`，磁盘只有一个文件 | 同 AC-7 用例 |
| AC-9 | 超时五档表：T2 25 000 / T4 60 000·55·55 000 / T5 190 000·185·185 000；`browserMediaTools.test.ts` 断言 T5 三端常量，且 `FETCH_TIMEOUT_S` 仍为 55 | `browserMediaTools.test.ts` + `test_browser_workspace_media.py` |
| AC-10 | `realtime_material_missing` 在纯库存时间线上是 blocker；补一条真实素材后消失 | `qualityLint.realtimeRule.test.ts` 先红后绿 |
| AC-11 | `stock_substitute_unlabeled` 在缺失 `stock_fallback` 时阻断，补齐后通过 | 同上 |
| AC-12 | L0 预算：`L0_PROMPT_CHAR_CEILING === L0_NO_INDEX_CHAR_MAX + SKILL_INDEX_TOTAL_MAX_CHARS` 仍成立，且**分段数仍为 12**、最坏实测 ≤ 18 500 | `promptBudgetRatchet.test.ts` |
| AC-13 | 新增文字落在既有 `rules`/`recipes` 段内（无第 13 段）；`SOURCING_RULE_MAX_CHARS` 断言生效；`BROWSER_WORKSPACE_GUIDANCE` 仍 ≤ 1 200 字节（且净增 ≤141） | 同上 + 字节断言 |
| AC-14 | 新技能 `realtime-news-sourcing` 通过 `invalid_skill` 契约（id 合法、body ≤3500 码点且 ≤10240 字节） | 既有技能测试套件 |
| AC-15 | YOLO 下 `browser_request_user` 仍不注册；YOLO 落兜底必须在终态说明「实时素材未取到」 | `agent.yolo.test.ts` + `toolkitTools.yolo.test.ts` |
| AC-16 | 行数预算：`service.py` ≤350（净增 ≤2）、`dispatch.py` ≤200（净增 0）、`media.py` ≤260、`research_browser_router.py` ≤165 | `test_line_budgets_bw.py` |
| AC-17 | `page_media` 一批 4 条 → schema 拒绝；3 条 → 全部在 240 s 内完成 | `acquireWebMaterials` 用例 |
| AC-18 | 同 run 第 7 次 `browser_open` → `browser_open_limit`，且闸门 next_step 指向带 reason 兜底 | 主进程 `tabs` 用例 + `stockFallback.test.ts` |
| AC-19 | `npm run type-check`、`npm run lint`、后端 `pytest tests -k "browser or workspace"`、`npm run test:browser` 全绿 | CI 复跑 |

**回归保护**：`webTools.test.ts`、`browserWorkspace.surface.test.ts`、`qualityLint.licenseRule.test.ts`、`creditsTool.test.ts`、`test_no_direct_credential_reads.py`、`test_line_budgets_bw.py` 必须保持绿；任何一条变红先判断是否被本轮改动破坏。

---

## 8. 风险与缓解

| # | 风险 | 影响 | 缓解 |
|---|---|---|---|
| R-1 | 词表误判：把「最新款手机」这类非实时需求判成 `realtime`，导致图库被拦 | 中 | 否定词与「时间锚点 + 事件类名」双条件；`fallback_reason='user_approved_stock'` 允许用户一句话放行；`reasons` 全程可审计 |
| R-2 | 闸门让模型陷入「开浏览器→失败→再开」的循环 | 高 | `browserAttempted` 一次性置位；`tabs.js` 按 run 计数上限 6 → `browser_open_limit`；失败后 next_step 明确「带 reason 兜底」 |
| R-3 | 真实视频多为 HLS/DASH 或 DRM，本轮只支持渐进式 mp4/mov/webm | 中 | 候选显式标 `progressive=false` + `unsupported_reason`，提示词说明改用页面截图/图片序列（`still_to_clip`），不静默失败 |
| R-4 | 防盗链与 `Referer` 校验导致抓取 403 | 中 | 抓取带页面会话 cookie + `Referer: page_url`（复用既有 `resourceFetch`）；仍失败则如实上报，不重试同一地址 |
| R-5 | 版权/ToS：真实新闻画面多为受限素材 | **高** | 溯源强制 `license_status`，`unknown` 必须向用户披露；`build_credits` 生成来源清单；不代用户判断可商用 |
| R-6 | 磁盘膨胀（100 MiB × N） | 中 | 单文件 100 MiB 上限（与既有 LIMITS 一致）+ `page_media` 每批 ≤3 + 工作区配额既有机制 + `already_in_library` 去重 |
| R-7 | 提示词预算击穿 | 高 | 新增文字必须自付：压缩 `SEARCH_TOOLS` hint 与 `WORKFLOW_RECIPES_MD` 既有措辞；**不新增 L0 段**；棘轮测试按名报错 |
| R-8 | 主进程 token/凭据外泄（抓取需要 cookie 上下文） | **高** | 抓取只在主进程内，前端只见 material；`save_image` 既有的「cookie 不出主进程」纪律原样适用于视频；`loginHeuristics` 的 `name\|domain\|path` 限制不放宽；**不新建第二套抓取器**（少一个可漂移的守卫点） |
| R-9 | 桌面与后端行数预算被突破 | 中 | `dispatch.py` 当前已满 200 行，逻辑全落 `media.py`；`service.py` 只留一行式委托；`research_browser_router.py` 预算显式提到 165 |
| R-10 | 旧包冒烟误判（证据来自旧 `win-unpacked`） | 中 | `assert-fresh-build.js` 仍跑在最前；新增 `browser_media` 冒烟断言 |

---

## 9. 实施顺序（建议，分两期）

**第 1 期（纯前端，零后端风险，可独立验收）**

1. S1 `sourcingIntent.ts` + 单测（纯函数，零依赖，先红后绿）。
2. 提示词改造 + 棘轮基线重测（预算先收紧再新增，**不新增段**）。
3. 兜底闸门 `stockFallback.ts` 接入四个工具。
4. 溯源分类 `classifyCapture` → 质量规则三条 → 披露文案（i18n 台账同步）。

**第 2 期（视频闭集通道）**

5. 主进程 `collectMedia` + `resourceFetch` 的 `timeout_ms`/`Range`（先测主进程，再接后端）。
6. 后端 `media.py` 闭集 → `save-video` 路由 → `capture_mode` 写入（逐层测）。
7. 工具层 `browser_read{media}` / `browser_save_video` / `acquire_web_materials` 扩展。
8. 技能库三份 SKILL.md + 设置五注册点 + 行数预算。
9. 全量回归 + 打包冒烟。

第 1 期完成即可独立解决「用户要今天热点却拿到库存图」的主诉；第 2 期才解决「真实视频下不下来」。两期之间不产生半成品状态：第 1 期的闸门在没有 `browser_save_video` 时，`browser_read{images}` + `browser_save_image` + `still_to_clip` 已能覆盖图片类实时需求。

## 10. 不在本轮范围

- HLS/DASH 拉流与转码（含 `yt-dlp` 兜底）：另立方案。
- FLV 容器（`media_signature` 现不接受，改动它会影响既有的直链下载链路）：不做。
- 256 MiB 以上单文件：需要同时改 `resources.LIMITS`、`download_material` 的 `maximum` 与安全出口策略：不做。
- 需要登录/付费墙的站点批量抓取、验证码识别：明确不做。
- 研究小队成员直接使用浏览器通道：保持 `isolated`，另议。
- 素材「实时性」的自动事实核验（如比对事件日期）：仅做时间戳与来源登记，不做事实判断。

---

## 评审结论（Review Verdict）

**有条件通过（approved with conditions）**

方向正确：把「实时/真实素材优先」从提示词里的概率性建议，变成工具边界上的确定性闸门，是本设计最有价值的部分；S1/S3/S5 三层可以原样实现。

以下条件已全部落进 v2 正文，**未按修订实现即视为缺陷**：

1. **S2 的视频通道改为复用 `resourceFetch.js`**，不新建 `mediaFetch.js`；本轮只新增页面侧 `mediaCandidates.js` 与后端 `media.py` 闭集层。（对应 P0-1）
2. **`driver.fetch_resource` 增加 `timeout_s` 可选入参**，图片链 `FETCH_TIMEOUT_S = 55` 不得改动；T5 三端 190 000 / 185 / 185 000 同一次提交更新 `browserTools.ts` 注释与 CLAUDE.md 不变式 11。（对应 P0-2、P1-9）
3. **不新增 `cached_materials.source` 枚举值**，实时性判定唯一依赖新增的 `provenance.capture_mode`；`source_kind` 沿用既有字段名并向后兼容既有 `'browser'` 值。（对应 P1-1、P1-2）
4. **文件表按实测纠正**：魔数、入库、去重在 `web_media_download.py`；`images.py` 不改；FLV 不支持。（对应 P1-3）
5. **媒体上限 100 MiB**，与 `resources.LIMITS` 与 `download_material` 三处一致；请求体不带 `max_bytes`。（对应 P1-4）
6. **`page_media` 每批 ≤3 条**，`BATCH_DEADLINE_MS = 240_000` 不动。（对应 P1-5）
7. **行数棘轮同步**：`dispatch.py` 净增 0、`service.py` 净增 ≤2、`research_browser_router.py` 150 → 165、`media.py ≤260` 入表。（对应 P1-6）
8. **不新增 L0 第 13 段**，新文字并入既有 `rules`/`recipes`；L1 `BROWSER_WORKSPACE_GUIDANCE` 净增 ≤141 字节。（对应 P1-7）
9. **兜底闸门覆盖四个工具**（含 `fetch_web_image` / `download_web_media`），`tools/webTools.ts` 进文件表。（对应 P1-8）
10. **`LINT_RULE_CODES` 16 → 19**，注释与计数断言同一次提交更新。（对应 P1-10）
11. **provenance 写入方唯一**：四个字段后端写，`stock_fallback` / `user_approved` 前端写。（对应 P1-11）

另需在第 1 期结束时提供「先红后绿」证据的用例：`promptBudgetRatchet.test.ts`（预算）、`qualityLint.realtimeRule.test.ts`（两条 blocker）、`stockFallback.test.ts`（四工具矩阵）、`test_line_budgets_bw.py`（行数）。

P2 事项（`net.request` 措辞、`browser_open_limit` 落点、分期、`oneOf` 结构、时区、设置默认值等）已在正文留明确说明，可随实现就近处理，不构成通过条件。

## 实施过程发现的方案缺陷

以下条目是桌面主进程（`desktop/main/browserWorkspace/`）按 §3.3.1 / §3.3.2 / §3.4 / §4.3 施工时，
与实测代码对不上的地方。每条给出「文档原写法 → 实测 → 本轮做法」，后续改动请以本轮做法为准。

1. **§4.3 说 `readMedia` 注册在 `commands.js`，仓库里没有这个文件。**
   实测：Agent 命令 handler 全在 `actions.js` 的 `handlers` 对象里（`images(ctx)` 那种形状），
   而命令类型白名单是 `controlServer.js` 的 `COMMAND_TYPES`。
   本轮做法：handler 加在 `actions.js`（`readMedia(ctx)`，与 `images(ctx)` 逐字同构），
   同时把 `'readMedia'` 加进 `COMMAND_TYPES`——**两处缺一即 `unsupported_command`**，
   文档只写了一处。

2. **§4.3 要 `hardening.js`「放行 `media/*` 响应」，但 hardening 没有响应侧钩子。**
   实测：`hardening.js` 只有 `onBeforeRequest`（判 agent 的 mainFrame 导航 + 自家端口）
   与 `onBeforeSendHeaders`（改写 `sec-ch-ua`）；media 子资源本来就不被拦。
   真正会坏事的是**压缩**：`gzip/br` 之后容器魔数（`ftyp`/`1A45DFA3`）与 `Range` 偏移都不再成立。
   本轮做法：不新增 `webRequest` 事件（守住「每个事件只注册一次」，R2-4），
   把「媒体请求 → `Accept-Encoding: identity`」这条职责并进既有的
   `onBeforeSendHeaders` 监听器（`isMediaRequest` / `withMediaHeaders`）。

3. **§4.3 / §7 说 `desktop/package.json` 的 `test:browser` 是 glob 或枚举，实际是第三个文件。**
   实测：`package.json` 的 `test:browser` 只调用 `scripts/test-browser-workspace.js`，
   套件枚举在同文件的 `LOADERS` 常量里。
   本轮做法：新套件登记进 `scripts/test-browser-workspace.js` 的 `LOADERS`。

4. **新运行时模块必须同时登记进打包 payload 清单，否则打包门禁必红。**
   实测：`scripts/build.js` 的 `BROWSER_WORKSPACE_MODULES` + `scripts/lib/assert-fresh-build.js`
   的 `checkPayloads` 是「磁盘上存在即必须登记」的反向检查（`pageScripts/` 目录整个扫）。
   本轮做法：`scripts/build.js` 增补 `pageScripts/mediaCandidates`。
   §4.3 文件表未列这一行，照字面施工会在 `npm run smoke-test` 上红。

5. **§3.3.1 的「按 URL 去重后编号 `m1…m99`」不能放在页面脚本里。**
   实测：编号、闭集登记、`media_max` 截断、`media_from` 分页全在
   `browser_workspace/media.py`（与 `images.py` 的 `normalise/attach` 对应）。
   本轮做法：`collectMedia` **只回数组**，不产出 `video_id`；`mediaCandidates.test.js`
   因此不断言 `m` 编号（§4.3 的「`m` 编号闭集」用例名与实际职责不符）。

6. **§3.3.2 的 `content-length` 预检在 206 上不成立。**
   实测：206 的 `content-length` 是**这一段**的长度，总量只在 `Content-Range: bytes a-b/total` 里。
   本轮做法：总量取 `Content-Range` 的 `total`，缺失时才退回 `content-length`；
   两处都超过 `maxBytes` 才拒绝，且拒绝发生在 `data` 事件之前（真的一个字节不读）。

7. **§3.3.2 的「206 按分段拼接」需要续传，文档未给续传上限。**
   实测：`Range: bytes=0-` 时服务端可以只回一段（如每段 1 字节），不续传就永远拿不到完整资源。
   本轮做法：按 `Content-Range` 的 `total` 与已收字节继续追加，上限 `MAX_SEGMENTS = 8`；
   补齐失败按 `upstream_error`（`range_mismatch` / `range_incomplete`）上报，不无限重连。
   超时预算整条下载共用一份，续传不重置。

8. **图片链与媒体链的返回 `status` 语义要固定。**
   实测：后端 `fetch_via_tab` 只消费「完整资源」；把 206 透传上去会让上层把半截当成功。
   本轮做法：`download()` 对外恒回 `status: 200`（分段已在主进程拼好），
   半截资源一律抛错。

9. **`size === 0` 的裁定点。**
   §3.3.2 写「`size === 0` 一律按失败上报」，但那属于后端 `download_url` 的既有纪律。
   本轮做法：主进程把空体如实交回（`body.length === 0`），由后端按 `size === 0` 拒；
   主进程不在这里伪造错误码，避免同一语义在两个进程各有一套。

---

## 实施过程发现的方案缺陷（后端实施）

后端实施（`backend-services/basic-service/`）逐条按 v2 正文施工时，以下 6 处与实测代码冲突，已按「修正后的做法」落地并逐项复跑验证。

1. **`dispatch.read` 的位置参数约定与「净增 0 行」不可同时成立。** 既有 `tests/test_browser_workspace_article.py::test_dispatch_forwards_article` 用 `args[-1]` 断言转发的是 `article`；若把 `media/media_max/media_from` 作为位置参数追加在 `article` 之后，该用例立刻变红（实测确认）。修正：媒体三参数以**关键字**传给 `service.read(..., media=..., media_max=..., media_from=...)`，调用行数不变，`dispatch.py` 仍是 200 行。

2. **§3.3.2 的「185 s 透传到既有取字节通道」在纯委托下无法实现。** `web_media_download.download_material` 的 `via == 'workspace_tab'` 分支内部调用 `resources.fetch_via_tab`，后者不接收超时入参、用的是驱动缺省档（55 s）；而 §4.2 明确 `resources.py`/`images.py` 不改。只在 `driver.fetch_resource` 加 `timeout_s` 时，185 s 永远传不到，媒体会在 55 s 被掐断。修正：`media.py` 自己发这一次 `service.fetch_resource(..., SAVE_MEDIA_TIMEOUT_S)`，把结果按既有的 `fetched=` 形参交给 `download_material`（该形参本就存在），魔数/时长/入库仍是同一条严格路径。即 `media.py` 不是纯委托，而是「显式取字节 + 复用严格入库」。

3. **§4.2 要求 `egress_policy.py` 加 `media_fetch` 模式的 reason 码，实测已是等价枚举。** 用途由 `safe_http_client.FetchPolicy.document`（`document=False` 即非文档取回）表达，本模块的判定与用途无关；媒体字节实际走主进程 `resourceFetch.js` + `navigationGuard`，被拒时给的是它自己的 code。加一个与用途耦合的 reason 会让同一拒绝原因出现两种说法。修正：只加注释说明为何**不**加，判定代码零改动；「与 `navigationGuard` 共享 fixture 同步」不成立（该 fixture 是 URL 判定向量，不含 reason 码）。

4. **闭集编号上限 99 与「主进程固定取前 100」自相矛盾。** schema `^m[1-9][0-9]?$` 最大只到 `m99`，第 100 条候选会拿到 `m100` —— 一个永远过不了 schema 的 id。修正：后端归一化只登记前 99 条（`MAX_MEDIA = 99`），与页面脚本的 100 条上限解耦。

5. **`media_max` 不能像 `images_max` 那样用于闭集登记。** 视频有分页参数 `media_from`（§5.2），若按 `media_max` 截断登记，翻页会翻到不存在的编号。修正：闭集完整登记（≤99 条），`media_max`/`media_from` 只切**回给模型的窗口**（`media.py::_window`），窗口另有 6000 字节独立预算并重跑 `fit_result`。

6. **`service.py` 净增 ≤2 需要压缩 8 行既有代码。** 新增 `TabEntry.media`、`read` 三参数、`save_video` 委托、`fetch_resource` 的 `timeout_s`，逐行相加超过 +2。修正（均在额度内、不改语义）：`EXTRA_KEYS`/截图命令/`images()`/`request_user`/`_tab_info` 的长调用各合成一行，`save_image` 的 docstring 收成行尾注释。实测 348 → 350 行。

另记两条已按正文实现、未偏离的实测事实，供后续复核：`media_save_enabled=false` 时后端 `save_for_dispatch` 额外返回 403（注册表移出由前端线负责，后端只做纵深防御）；`tests/browser_workspace_fakes.py` 的 `FakeWorkspaceDriver.fetch_resource` 必须跟随协议新增可选 `timeout_s`，否则既有图片用例会因签名不匹配 TypeError（已实测确认并同步）。
