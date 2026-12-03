# 审计 261202 · 交互契约收口 —— 验收记录

> 设计依据：`docs/plans/audit-261202-interaction-contract-closure/spec.md`（**v2**）
> 实施节点：第 5 轮 / 共 5 轮
> 基线提交：`2b8ab664`
> 实施范围：WP-C / WP-D / WP-E / WP-F（**未执行 `git commit`**，提交留给下一节点）

---

## 0. 结论摘要

| 项 | 结果 |
|---|---|
| §4 变更计划中的代码/测试文件 | 11 个已落地（第 13/14 行属验收文档与可选项） |
| `#22`（唯一契约缺口） | **已闭合**：预设卡片传提示词，输入框终态有断言 |
| `#5` 命名缺陷（P2 品质） | **已修**：示例项目用自己的名字 + 重名序号 |
| `#12` / `#21` 守卫 | **已补**：9 条结构断言，8 次反向验证全部按预期变红 |
| 死文案键棘轮 | **200 → 124**（实测下调 76，未抬高） |
| `type-check` | **27 条 = 基线 27 条，新增 0** |
| `TimelineToolbar.comingSoon.test.ts` | `git diff` 为空（AC-F4 通过） |
| `git commit` | **未执行**（按任务书约束） |

22 条审计判定维持 spec v2 的结论：**FIXED 21 / PARTIAL 1**，其中 `#22` 在本轮闭合，
因此本轮结束时为 **FIXED 22 / PARTIAL 0**。

---

## 1. 逐条验收（spec §7.2）

### WP-C · `#22` 预设卡片传提示词

| ID | 断言 | 判定 | 证据 |
|---|---|---|---|
| `AC-C1` | 点击创意卡片传的是 prompt 值 | **通过** | `ChatWindow.presets.test.tsx` → `expect(onUsePreset).toHaveBeenCalledWith(welcome.creativeAssistantPrompt)` |
| `AC-C2` | 该值**不等于** `creativeAssistantDesc` | **通过** | 同文件 `not.toBe(welcome.creativeAssistantDesc)` |
| `AC-C3` | 卡片正文仍渲染 desc | **通过** | 同文件断言 `card.textContent` 含 desc、**不含** prompt |
| `AC-C4` | 点击后**输入框 value** 等于 prompt 值，且会话已创建 | **通过** | `ChatInterface.presets.test.tsx`：`composer().value === creativeAssistantPrompt`，且 `onUpdateContent` 收到 1 个会话 |
| `AC-C5` | 知识卡片同样传 prompt、同样 `not.toBe(desc)` | **通过** | `ChatWindow.presets.test.tsx` |

补强（超出 spec 要求、同向）：`ChatInterface.presets.test.tsx` 另断言
**不自动发送**（`http.stream` 一次都未被调用）与**只回填一次**（清空后不被重新塞回），
这两条正是 `ChatInterface.tsx:148-152` 注释里声明的设计意图，此前无任何测试盯着。

### WP-D · `#5` 示例项目命名

| ID | 断言 | 判定 | 证据 |
|---|---|---|---|
| `AC-D1` | 示例项目名 ≠ `startFromSample` | **通过** | `VideoProjectListView.sample.test.tsx`：请求体用 `t.videoProjects.sampleProjectName`，且**不得**出现 `startFromSample` |
| `AC-D2` | 重名追加序号 | **通过** | `projectName.test.ts` 11 条：`示例项目 2` / `示例项目 3` / 空洞复用 / 99 上限 |
| `AC-D3` | `existing` 取未过滤全量列表 | **通过** | 探测请求**不带** `search` / `category_id`，且用后端最大页长 `limit: 200`；失败回落到当前已加载名字而非抛错 |
| `AC-D4` | 示例段落仍带 `origin: 'sample'` | **通过** | 同测试断言 `origin: 'sample' as const` 仍在；`ScriptPanel` 相关用例保持绿 |

### WP-F · `#12` / `#21` 守卫

| ID | 断言 | 判定 | 证据 |
|---|---|---|---|
| `AC-F1` | `E` 三处联动存在 | **通过** | `TimelineToolbar.shortcuts.test.ts` 4 条（键位映射 / `case 'effect'` 转发 / ref 赋值 / `onOpenEffects`） |
| `AC-F2` | 转场 `shortcut: undefined` + `comingSoon` + `disabled` | **通过（评审后修正切片）** | 同文件 3 条，见 §7 |
| `AC-F3` | 关闭按钮、`role="status"`、`dismissHint`、`sessionStorage` 按项目隔离 | **通过（评审后修正切片）** | `TimelinePanel.scriptHint.test.ts` 8 条，见 §7 |
| `AC-F4` | 既有 `comingSoon.test.ts` 未被改写 | **通过** | `git diff --stat` 该文件**空输出** |

两个守卫文件共 **15 条**断言（6+7 之外各加 1 条切片自证），当前代码下全绿。

### WP-E · 死键棘轮下调

| ID | 断言 | 判定 | 证据 |
|---|---|---|---|
| `AC-E1` | `ceiling < 200` 且三者相等 | **通过** | `ceiling=124`、`keys.length=124`、`I18N_DEAD_CEILING=124` |
| `AC-E2` | Python 与 Node 扫描结果长度相等 | **通过** | Python 实测 `DEAD 124`；Node 侧 `src/lib/__tests__` 21 文件 196 测试全绿（含 `scanDeadKeys().length === baseline.ceiling`） |
| `AC-E3` | `workbench.segmentRefusals.notOnTimeline` 仍不在死键输出中 | **通过** | 扫描器输出检索该键名 **0 命中**；`dispositions` 5 条保留，其中该键仍登记为 `live` |

---

## 2. 反向验证（spec C3，硬性要求）

WP-F 的守卫在当前代码下**天然为绿**，所以「先红后绿」不适用，改为
**反向验证**：临时删掉实现 → 确认对应断言变红 → 恢复原字节。
每个用例都由脚本自动改、自动跑、自动恢复（`.work-tmp/reverse_verify.py`）。

| # | 用例 | 破坏的实现 | 预期变红的断言 | 结果 |
|---|---|---|---|---|
| 1 | `effect_case` | 删掉 `case 'effect':` 里的 `handleAddEffectRef.current()` | AC-F1 第 2 条 | **RED** ✅ |
| 2 | `effect_ref` | 删掉 `handleAddEffectRef.current = handleAddEffect;` | AC-F1 第 3 条 | **RED** ✅ |
| 3 | `effect_map` | 删掉 `shortcutOwnership.ts` 的 `e: 'effect'` | AC-F1 第 1 条 | **RED** ✅ |
| 4 | `dismiss_onclick` | 把关闭按钮 `onClick` 换成 `() => undefined` | AC-F3 第 2 条 | **RED** ✅ |
| 5 | `role_status` | `role="status"` → `role="presentation"` | AC-F3 第 4 条 | **RED** ✅ |
| 6 | `session_storage` | `sessionStorage` 读改 `localStorage` | AC-F3 第 6 条 | **RED** ✅ |
| 7 | `dismiss_hint` | 关闭按钮文案换成不存在的键 | AC-F3 第 3 条 | **RED** ✅ |
| 8 | `preset_arg` | 传参从 `*Prompt` 退回 `*Desc`（原始 bug） | AC-C1 / AC-C2 | **RED** ✅ |

**8/8 全部按预期变红，且脚本已把 4 个被改文件逐字节恢复**（恢复后重跑全部为绿）。
第 8 条尤其关键：它证明 `#22` 的判据真的能抓住原始缺陷，不是「写完就绿」的空断言。

---

## 3. 回归门（spec §7.3，七条全跑）

| # | 命令 | 结果 |
|---|---|---|
| 1 | `npx vitest run src/lib/__tests__` | **21 文件 / 196 测试全绿** |
| 2 | `npx vitest run src/components/chat` | **2 文件 / 9 测试全绿**（本轮新建的两个 presets 文件） |
| 3 | `npx vitest run src/components/video/timeline/__tests__` | **55 文件 / 315 测试全绿**（含既有 `comingSoon` 8 条 + 本轮 2 个守卫） |
| 4 | `npx vitest run src/components/video/projects` | **20 文件 / 110 测试全绿** |
| 5 | `npx vitest run src/components/video/components/SegmentCard` | **5 文件 / 40 测试全绿** |
| 6 | `npm run type-check` | **27 条 = 基线 27 条，新增 0** |
| 7 | `python -X utf8 .../scan_dead_i18n_keys.py` | **DEAD 124**（实施前 200） |

`type-check` 中途曾出现 **60+ 条**错误，是 WP-E 第一次实施方式造成的真实破坏，
已回滚重做（详见 §4 I-1）。最终 27 条与基线逐条一致，且 **i18n 相关错误为 0**。

---

## 4. 实施过程发现的方案缺陷

按任务书约束，方案错误不静默偏离，全部登记在此（同时写入 `spec.md` 的同名章节）。

### I-1（P0，已修）· WP-E 的删除必须「三段原子」，否则类型检查必崩

spec §3.3 把 WP-E 描述成「删除经实测判死的键」，但**没有说明 i18n 一个键存在三处**
（`Translations` 接口 / `en` 值块 / `'zh-CN'` 值块），也没要求三处同删。

第一次实施按「逐键删一行」执行：`types` 段的键被删掉，而值段因为父块写成
`integrations: Record<'a'|'b', {...}> & {` 这种**交集类型**、行式花括号配对匹配不到，
于是 124 个键的 `types` 行被删、值行保留。结果 `tsc` 从 27 条涨到 **60+ 条**，
每条都是「类型要求 X，值对象缺少 X」。

处置：`git checkout -- src/lib/i18n.ts` 回滚，重新应用 WP-C 的 3 个新键，改为
**「三段各恰好命中 1 行才删，任一缺失则整键跳过」** 的原子规则，并在 `OPEN` 正则里
显式支持 `... & {` 形态。重做后删除 76 键 / 228 行，`type-check` 回到 27 条、
i18n 错误 0、扫描器 200 → 124（**删 76 正好等于扫描器下降 76**，两端自洽）。

教训：**「扫描器说它是死的」不等于「可以只删一处」**。i18n 的三处一致性由类型系统
强制，任何局部删除都必须先在类型层面自证一致。

### I-2（P1，已按修正做法实施）· 「整棵子树无引用」不能推出「块内每个键都死」

spec §3.3 只给了单键取证，我最初尝试更省事的**子树级**删除，实测被自己的护栏拦下：
`namespace` 的**嵌套归属**依赖缩进，而 `i18n.ts` 缩进不规整，导致：
`videoCoverModal.textTools` 声称「全树 0 读取」，但块内 `font/size/color/align/bold`
是活键（`CoverInspector.tsx` 逐字段读取），`upload` 的 `hint/drop`、
`videoPlayerPanel.export` 的 `exportVideo/exporting` 同理。

若按子树删，会在**不报任何错**的情况下删掉正在渲染的文案（正是第 4 轮 P0-1 的同族事故）。
处置：放弃子树级删除，回到 spec 的**逐键**口径，并对每个键额外校验
「`t.<ns>.<leaf>` 字面路径不存在 + 祖先无计算读取/展开/解构/别名」。
最终只删了同时通过两项判据的 76 键，124 键因 `types` 段不可定位而**保守跳过**。

### I-3（P2，已处理）· `findstr` 无法验证中文断言，spec 已提醒但实施仍需绕开

spec 附录 A 的提醒是对的（`findstr` 对中文模式静默返回空）。本轮所有中文断言
改用 `python -X utf8` 读文件断言，或直接由 vitest 读源码。无新增风险，仅记录做法。

### I-4（P2，已处理）· CRLF 让 `edit_file` 的多行锚点全部失配

仓库源文件是 CRLF（`i18n.ts` 13747 处、`ChatWindow.tsx` 427 处），
`edit_file` 的多行 `old_string` 因此匹配失败（单行亦失败）。
处置：所有对 CRLF 文件的写入改走 Python 脚本（读 `newline=''`、按行操作、写回
`newline=''`），并在每次写入后用 `findstr` 复核落点。5 个源码文件均以该方式修改。

### I-5（P2，已处理）· 我自己的两次测试写法错误（如实登记）

- `translations['zh']` 不存在：语言键名是 **`zh-CN`**，失败后改成 `'zh-CN'` 转绿。
- 用 `screen.queryByText(prompt)` 断言「未发送」是错的：jsdom 里 `<textarea>` 的
  value 会作为子文本节点被 `queryByText` 命中，断言必然失败。改为断言
  `http.stream` 未被调用——这才是「没有发送」的真判据。
- 另：测试里用 `.at(-1)` 触发 `TS2550`（lib 目标不含 es2022），改为下标访问，
  这也是 `type-check` 从 28 回到 27 的原因。

---

## 5. 变更文件清单

**修改（5）**

| 文件 | 内容 |
|---|---|
| `src/lib/i18n.ts` | 新增 3 键 ×3 处（`creativeAssistantPrompt` / `knowledgeAssistantPrompt` / `sampleProjectName`）；删除实测判死的 76 键 ×3 处（228 行） |
| `src/components/chat/ChatWindow.tsx` | `:282` / `:297` 改传 `*Prompt`；`:16` 补 JSDoc（**签名未动**） |
| `src/components/video/projects/VideoProjectListView.tsx` | 引入 `uniquifyName`；新增 `fetchAllProjectNames`（未过滤全量、`limit: 200`、失败回落）；示例项目名改用 `sampleProjectName` |
| `src/lib/__tests__/__fixtures__/i18n-dead-baseline.json` | `ceiling` 200 → **124**，`keys` 同步；`dispositions` 5 条原样保留 |
| `src/lib/__tests__/noDeadI18nKeys.test.ts` | `I18N_DEAD_CEILING` 200 → **124**（仅常量，三条互钉断言结构未动） |

**新建（6）**

| 文件 | 内容 |
|---|---|
| `src/components/chat/__tests__/ChatWindow.presets.test.tsx` | 5 条（AC-C1/C2/C3/C5 + 双语语义不等） |
| `src/components/chat/__tests__/ChatInterface.presets.test.tsx` | 4 条（AC-C4 终态 + 不自动发送 + 只回填一次） |
| `src/components/video/projects/projectName.ts` | `uniquifyName(existing, base)` 纯函数 |
| `src/components/video/projects/projectName.test.ts` | 11 条（AC-D2） |
| `src/components/video/projects/__tests__/VideoProjectListView.sample.test.tsx` | 7 条（AC-D1/D3/D4） |
| `src/components/video/timeline/__tests__/TimelineToolbar.shortcuts.test.ts` | 6 条（AC-F1/F2） |
| `src/components/video/timeline/__tests__/TimelinePanel.scriptHint.test.ts` | 7 条（AC-F3） |

---

## 6. 未做与遗留

| 项 | 状态 | 说明 |
|---|---|---|
| `git commit` | **未执行** | 任务书明令禁止；由下一节点提交 |
| `git add` | 未执行 | 同上 |
| CLAUDE.md 中的 `I18N_DEAD_CEILING` 数字 | **未改** | spec §4 第 14 行标为「可选」；CLAUDE.md 只写「可降不可升」的规则、未写具体数字，故无漂移 |
| `#10`（390 px 溢出） | 仍未复测 | 沿用 spec R-4 的登记，本轮不主张加强 |
| 剩余 124 条死键 | 未处置 | 棘轮保证不增；本批 124 条中 124 条因 `types` 段定位限制被保守跳过，留待后续单独裁决 |
| 快捷键统一注册表 | 未做 | spec §10 已显式排除 |
| `.work-tmp/` 临时脚本 | **待清理** | 实施用取证/删除脚本，不属交付物，提交前应删除 |

> 提请下一节点：`git status` 中 `.claude-index/{config,index}.md`、
> `.claude-index/hygiene-*`、`backend-services/.../youtube-runtime/`、`docs/reqs/261202/.work/`
> 均与本轮无关（索引器/运行时产物）。**只 `git add` 上表 12 个文件**，不得 `git add -A`
> （第 4 轮 R-3 已因此返工一次，spec C5）。

---

## 7. 第六轮评审：修复两处「切片退化」导致的平凡为真（本次提交前修正）

> 本节由最终评审/提交节点追加。评审方式：不采信本文档自述，重新打开源码与
> 交付文件核对；并对每条「片段内包含 X」的断言追问一句——**这个片段会不会
> 已经退化成整个文件**。

### R-1（P1，已修）· `hintRender` 切片在 CRLF 源码上失配，退化为「文件剩余全部」

`TimelinePanel.scriptHint.test.ts` 原用：

```ts
panelSrc.split('showScriptHint && (')[1].split(')}\n')[0]
```

但仓库源码是 **CRLF**（`TimelinePanel.tsx` 实测 1656 处 CRLF、0 处纯 LF），
因此字面量 `')}' + '\n'` 在该文件中 **0 命中**。`split` 找不到分隔符时返回
单元素数组，`[0]` 就是「起点之后的全部内容」——切片实测 **4330 字符**
（提示块本身只有 341 字符），连块外的 `<DragTimeBadge />` 都被包含。

后果：`role="status"`、`{t.timeline.trackBar.dismissHint}`、
`{t.timeline.trackBar.scriptNotOnTimeline}` 三条断言**可以被块外任意一处同名字符
点亮**。它们当前为绿是真的，但绿的理由不对——这正是第 5 轮 P0-1/P0-2 的同族
问题（判据搜错对象），只是这次发生在测试里。

**修正**：改按行定位块尾（从 `showScriptHint && (` 那一行起，到**缩进相同**的
`)}` 行为止），并新增一条**切片自证**断言：`hintRender` 必须含起点、
不含 `DragTimeBadge` / `createPortal`、长度 < 2000。切片一旦再次退化，这条先红。

### R-2（P1，已修）· `transitionsEntry` 切片没有终止符，一路吃到文件尾

`TimelineToolbar.shortcuts.test.ts` 原用：

```ts
const transitionsEntry = toolbarSrc.split("id: 'transitions'")[1];
```

`transitions` 是 `comingSoonButtons` 数组的**最后一项**，它后面没有任何兄弟
标记可当终止符，于是切片实测 **6454 字符**（真正的条目 733 字符），把
`tooltipText`、`renderIconButton`、默认导出全吃进来。

后果：`AC-F2` 的三条断言（`shortcut: undefined` / `comingSoon: true` /
`disabled: true`）可被工具栏**后续任何代码**点亮。

**修正**：新增 `objectAt(source, marker)`，按花括号配平切出恰好一个对象字面量；
并新增切片自证断言（长度 < 1200、含 `onClick: onAddTransition`、
不含 `tooltipText` / `renderIconButton`）。

### 反向验证（承 §2 的纪律：守卫必须能红）

| # | 用例 | 破坏方式 | 结果 |
|---|---|---|---|
| 9 | `transitions_slice` | 把 `objectAt(...)` 换回退化 `split(...)` | **RED** ✅（1 failed / 6 passed） |
| 10 | `hint_slice` | 把按行定位换回 `split(')}\n')` | **RED** ✅（1 failed / 7 passed） |

两例均由脚本（`docs/reqs/261202/.work/review_reverse_verify2.py`）自动改、自动跑、
自动恢复；恢复后 SHA-256 与被改前**逐字节一致**，且两个文件重新全绿
（7 passed / 8 passed）。

### 其余复核结论（无问题，记录取证方式）

| 项 | 结论 | 取证 |
|---|---|---|
| 死键 76 条是否真的死 | **成立** | 删掉的键若仍被 `t.x.y` 读取，`tsc` 必报 TS2339；实测 `type-check` 27 条且**逐条与基线完全一致**（新增 0、消失 0），故无活引用。另查 18 处 `const x = t.<ns>` 别名读取，均不使用被删叶子 |
| 基线自洽 | **成立** | `ceiling=124`、`keys.length=124`、`I18N_DEAD_CEILING=124`、`dispositions=5` |
| `AC-E3` | **成立** | 扫描器输出中 `notOnTimeline` **0 命中**；`useSegmentCommands.ts:180-181` 的别名读取仍在 |
| 新键是否被判死 | **成立** | 扫描器输出中三个新键均 0 命中（有消费点，不虚高） |
| `AC-D3` 探测口径 | **成立** | 后端 `list_video_projects` 的 `sort` 正则 `^(recent|created|name)$`、`limit le=200`，前端传 `sort:'name', limit:200` 合法 |
| `AC-F4` | **成立** | `git diff --stat` 该文件**空输出** |
| `CLAUDE.md` 数字漂移 | **无漂移** | 该文件只写「只降不升」的规则，未写具体数字（spec §4 第 14 行的可选项因而无需改） |
| `.work-tmp/` | **已不存在** | 前序节点已清理；本轮取证脚本放在 `docs/reqs/261202/.work/`（不纳入提交） |
| ESLint | **环境不可用** | 仓库是 ESLint 9 但只有 `.eslintrc.json`（未迁移扁平配置），`npx eslint` 直接报 `couldn't find eslint.config.js`；与本次改动无关，静态门以 `type-check` 为准 |
