# 审计 261202 文案落地一致性收口 · 验收记录（第 4 轮 / 共 5 轮）

> 对应设计：`docs/plans/audit-261202-ui-coherence/spec.md`（v2，评审「有条件通过」）
> 上游需求：`docs/reqs/261202/ecliptrix-audit-20261202-212630.md`（22 条结论）
> 实施日期：2026-12-05
> 实施范围：spec §3 表第 1–10 行（9 个代码/测试文件 + 1 个文档）
> 未执行 `git commit`：按任务书，提交由下一节点负责

---

## 一、结论

| 项 | 结果 |
|---|---|
| 新增/修改测试 | **4 个文件，38 条用例全绿** |
| 先红后绿 | **已双向验证**（详见 §二） |
| `npm run type-check` | **27 条**，等于基线，**新增错误 = 0** |
| 死键棘轮 | `scanDeadKeys().length = 200 = I18N_DEAD_CEILING = baseline.ceiling` |
| Python / Node 两端同构 | 均为 **200**，均不含 `notOnTimeline` |
| 回归门 | 8 个目录 + 类型检查，计数均不低于上轮 |
| `git status` | 无越界改动（详见 §六） |

**与 spec 的唯一数字差异**：棘轮基数实际为 **200**，非 spec 推演的 225。
原因是 spec 低估了 D3 的作用面（不是「只救活 1 个键」，而是「整棵被别名下标读取的子树豁免」）。
完整论证见 `spec.md` §「实施过程发现的方案缺陷」I-1，该差异**已按要求登记，未静默偏离**。

---

## 二、先红后绿（§6.1 强制要求）

### 2.1 先红：在未改源码的树上观测失败

做法：`git stash push` 暂存 4 个源码文件（`i18n.ts`、`SegmentCard.tsx`、
`SegmentCardList.tsx`、`TimelineToolbar.tsx`），**保留全部测试文件**，然后复跑。

```
npx vitest run SegmentCard.duration.test.tsx i18nKeysRemoved.test.ts
→ Tests  7 failed | 9 passed (16)
```

红的正是本轮声称要修的那些点：预估语义缺失、3 个死键仍在、`estimatedDuration` 不存在。

### 2.2 后绿：恢复改动后同一批断言全通过

```
git stash pop
npx vitest run SegmentCard.duration.test.tsx i18nKeysRemoved.test.ts \
               noDeadI18nKeys.test.ts TimelineToolbar.comingSoon.test.ts
→ Tests  38 passed (38)
```

这证明这些断言**不是平凡为真**——它们确实能红，也确实因本轮改动而变绿。

---

## 三、逐条验收（§6.2）

### 3.1 WP-A：`#21` 时长双口径（AC-A1 / A1b / A2 / A3）

| ID | 断言 | 结果 | 证据 |
|---|---|---|---|
| `AC-A1` | 估计来源渲染「预估」 | ✅ | zh `预估 15.0s`、en `Est. 15.0s`，`SegmentCard.duration.test.tsx` 2 条用例 |
| `AC-A1b` | 实测来源不得出现「预估」 | ✅ | `source: 'timeline'` 渲染 `15.0s`，且不含 `预估` / `Est.` |
| `AC-A2` | 时间轴侧仍为「实际时长」 | ✅ | 未触碰 `TrackContainer.tsx`（本轮 diff 不含该文件） |
| `AC-A3` | 两侧措辞可区分且不自称「实际」 | ✅ | zh 片段侧 `/预估/`、时间轴侧 `/实际/`；en `/Est\./` vs `/Actual/`；片段侧不含「实际」/`Actual` |

**按来源分流的实现**（spec §2.1，评审 P2-5 / C6）：

- `SegmentCard.tsx`：新增可选 `durationSource?: 'timeline' | 'estimate'`，缺省 `'timeline'`（裸值）；
- `SegmentCardList.tsx`：`durationSource = range && range.end > range.start ? 'timeline' : 'estimate'`，
  与 `segmentLinks.ts:409-412` 的取值链一一对应；
- `i18n.ts`：`duration` **保持裸值** `'{value}s'`（未改），新增
  `estimatedDuration` = `'Est. {value}s'` / `'预估 {value}s'`。

> C6 已满足：实测来源**不会**出现「预估」二字。

### 3.2 WP-B：死键裁决（AC-B1 ~ B6）

| ID | 断言 | 结果 | 证据 |
|---|---|---|---|
| `AC-B1` | `scriptPanel.header.segmentsCount` 不存在 | ✅ | 全文 0 命中 |
| `AC-B2` | `scriptPanel.header.sentencesCount` 不存在 | ✅ | 全文 0 命中 |
| `AC-B3` | `timeline.shortcuts.transitionsShortcut` 不存在 | ✅ | 全文 0 命中 |
| `AC-B4` | **反向**：`notOnTimeline` 仍存在 | ✅ | 类型 + en + zh 共 3 处；别名表与 `refusals[...]` 读取链仍在 |
| `AC-B5` | 3 键类型声明同步删除；保留键的类型不得删 | ✅ | `tsc --noEmit` 新增错误 0 |
| `AC-B6` | 台账自洽 + `live` 不在扫描输出 | ✅ | `ceiling === keys.length === 200`；`workbench.segmentRefusals.notOnTimeline` 不在输出中 |

删除落点（每键 3 处：类型 + en + zh，共 9 行删除）：

| 键 | 删除依据 |
|---|---|
| `transitionsShortcut` | 值 `'T'`，全仓无 `T` 键处理器；转场未上线，渲染不生效的快捷键比不渲染更糟 |
| `scriptPanel.header.segmentsCount` | `ScriptPanel.tsx:1663` 实际用 `workbench.script.summary`，同事实两份实现 |
| `scriptPanel.header.sentencesCount` | 同上 |

**保留**：`workbench.segmentRefusals.notOnTimeline`（活键，`useSegmentCommands.ts:180-181`
经局部别名 `refusals[...]` 读取，`:250/300/309` 渲染为 toast）、
`timeline.toolbar.comingSoonBadge`（本轮接线）、
`storyboardScriptTab.estimatedDuration`（整片总时长，语义不同）。

### 3.3 WP-C：`#12` 可见角标（AC-C1 ~ C4）

| ID | 断言 | 结果 | 证据 |
|---|---|---|---|
| `AC-C1` | 转场按钮 `disabled` | ✅ | `disabled: true` + `comingSoon: true`（原有 5 条断言**全部保留**） |
| `AC-C2` | 有可见文字角标且 `aria-hidden` | ✅ | `button.badge === 'soon'` 分支内渲染 `t.timeline.toolbar.comingSoonBadge`，带 `aria-hidden="true"` |
| `AC-C3` | 角标不被裁切（结构断言） | ✅ | 无 `-top-/-right-/-bottom-/-left-` 负向外扩类，无 `overflow-visible`，含 `absolute inset-0` |
| `AC-C4` | 转场无 `E` 快捷键绑定 | ✅ | `transitions` 段落 `shortcut: undefined`、不含 `effectsShortcut`；`E` 只在 `effects` 段落 |

**裁切根因与修法**：`.timeline-toolbar button`（`src/styles/video-editing.css:560-564`）
设有 `overflow: hidden`，任何 `-top-1 / -right-1` 的外扩必被裁掉（评审 P0-4）。
故采用 spec §2.2 的 **A 案**（padding box 内 `absolute inset-0` 居中），图标降到 `opacity-30`。

> **待人工确认**：真机截图不在本轮自动化范围内（jsdom 的 `getBoundingClientRect`
> 恒返回 0，几何断言会平凡通过）。结构断言已钉住「不引入负向外扩」，视觉效果请在第 5 轮
> 或人工验收时开一次 `npm run dev` 目视确认 `Soon` / `即将推出` 在 28×28 按钮内可读。

### 3.4 WP-D：两条判据 + D3（AC-D1 ~ D6）

| ID | 断言 | 结果 | 证据 |
|---|---|---|---|
| `AC-D1` | 死键数不超上界 | ✅ | `200 <= 200`（spec 原写 `<= 226`，见缺陷 I-1，实际更严） |
| `AC-D2` | 新增死键单独点名 | ✅ | 失败信息列出 `namespace.key` 而非只报数字；构造用例 `dead.__probe_dead__` 被扫出 |
| `AC-D3` | `t.errors[code]` 型命名空间不误报 | ✅ | 构造用例通过 |
| `AC-D4` | 台账与扫描两端同构 | ✅ | Python = 200、Node = 200 |
| `AC-D5` | **别名读取被识别** | ✅ | 两端输出均不含 `workbench.segmentRefusals.notOnTimeline`；构造用例证明「开 D3 不报、关 D3 报」 |
| `AC-D6` | `live` 台账不得掩护误删 | ✅ | `live` 键若从字典消失，测试红（`i18nText.includes('notOnTimeline:')` 反向断言） |

**D3 的真实作用面（实测，非 spec 推演）**：

```
python -X utf8 …/scan_dead_i18n_keys.py       → DEAD 200   （D3 开）
（对照组：D3_ALIAS_ENABLED = False）            → DEAD 226   （D3 关）
```

D3 本身豁免 26 条，其余 6 条差额来自 3 个已删键在「删前」的计数。26 条逐一核实为**活键**：

| 命名空间 | 键数 | 别名读取点 |
|---|---|---|
| `aiMixingProgress` | 6 | `useAIMixedEditing.ts:198` `const messages = t.aiMixingProgress` → `:202` `messages[ERROR_MESSAGE_KEYS.get(...) ?? 'errorInternal']` |
| `setupWizard` | 14 | `WizardStepper.tsx:54` `copy[STEP_LABEL_KEY[step]]`、`ProviderStep.tsx:68` `copy[error.code]`、`IntegrationGroupStep.tsx:91` `copy[item.id]` |
| `workbench.segmentRefusals` | 6 | `useSegmentCommands.ts:180-181` |

**D3 实现要点（两端同构）**：别名表**逐文件作用域**。先试过全局合并，`t` / `copy`
这类通用别名在不同文件指向不同命名空间，全局池会把非死键一起豁免，实测计数塌到 163，
已放弃。逐文件 + 末段匹配后为 200，与缩进栈归属口径自洽。

---

## 四、回归门（§6.3，12 条全跑，未裁剪）

| # | 命令 | 结果 |
|---|---|---|
| ① | `noDeadI18nKeys.test.ts` | **11 passed** |
| ① | `i18nKeysRemoved.test.ts` | **9 passed** |
| ① | `video/components/SegmentCard` | **5 files / 40 passed** |
| ① | `TimelineToolbar.comingSoon.test.ts` | **11 passed**（原有 5 + 新增 6） |
| ② | `src/lib/__tests__`（含 `authI18nParity` / `i18nAgentToolkit` / `i18nYolo`） | **21 files / 196 passed** |
| ③ | `timeline/__tests__/TimelineToolbar`（3 个既有测试） | **3 files / 19 passed** |
| ④ | `video/components` | **90 files / 835 passed**（上轮 828，↑7） |
| ④ | `video/workbench` | **17 files / 104 passed** |
| ④ | `video/projects` | **18 files / 92 passed** |
| ④ | `video/hooks` | **62 files / 544 passed** |
| ④ | `settings` | **15 files / 141 passed**（与上轮持平） |
| ④ | `components/auth`（额外补跑） | **6 files / 40 passed** |
| ④ | `npm run type-check` | **27 条 error TS**（基线 27，新增 **0**） |

注：`video/components` 由上轮 828 增至 835，增量 7 即本轮新增的 `SegmentCard.duration.test.tsx`。

**类型检查新增错误的处理过程（诚实记录）**：首次跑出 **29** 条，多出的 2 条来自我自己写的
`noDeadI18nKeys.test.ts`——`for...of` 直接迭代 `Set` / `Map` 在本项目 `target` 下需要
`downlevelIteration`。已改为 `forEach`，复跑回到 **27**，新增错误归零。

---

## 五、文件清单（本轮实际改动）

**源码（4）**

| 文件 | 改动 |
|---|---|
| `src/lib/i18n.ts` | 新增 `segmentCard.estimatedDuration`（类型 + en + zh）；删除 3 个死键的类型 + en + zh 共 9 行 |
| `src/components/video/components/SegmentCard/SegmentCard.tsx` | 新增 `SegmentDurationSource` 类型与可选 `durationSource` prop；按来源选键渲染 |
| `src/components/video/components/SegmentCard/SegmentCardList.tsx` | 调用点计算 `durationSeconds` + `durationSource` 并传入 |
| `src/components/video/timeline/TimelineToolbar.tsx` | 圆点改为 `absolute inset-0` 文字角标（`comingSoonBadge`），图标 `opacity-30` |

**测试（4）**

| 文件 | 类型 |
|---|---|
| `src/lib/__tests__/noDeadI18nKeys.test.ts` | 新增（D1 棘轮 + D2 规则 + D3 别名 + 台账约束） |
| `src/lib/__tests__/__fixtures__/i18n-dead-baseline.json` | 新增（200 条 keys + 5 条 dispositions） |
| `src/lib/__tests__/i18nKeysRemoved.test.ts` | 新增（3 删 + 2 保的双向钉子） |
| `src/components/video/components/SegmentCard/__tests__/SegmentCard.duration.test.tsx` | 新增（AC-A1 / A1b / A3） |
| `src/components/video/timeline/__tests__/TimelineToolbar.comingSoon.test.ts` | **改（仅追加 6 条，原有 5 条全部保留）** |

**文档（3）**

| 文件 | 改动 |
|---|---|
| `CLAUDE.md` | i18n 小节补「声明了不等于落地」不变量 + 棘轮只降不升 + 时长按来源分流 |
| `docs/plans/audit-261202-ui-coherence/spec.md` | 追加「实施过程发现的方案缺陷」I-1 ~ I-5（任务书要求） |
| `docs/plans/audit-261202-ui-coherence/acceptance.md` | 本文件 |
| `docs/plans/audit-261202-ui-coherence/scripts/scan_dead_i18n_keys.py` | 补 D3 别名识别 + `D3_ALIAS_ENABLED` 对照开关 |

---

## 六、`git status` 边界

本轮**未**执行 `git commit`（任务书要求）。

工作树中的改动分三类：

1. **本轮产物**（上面 §五 列出的文件）；
2. **既有未跟踪目录** `docs/reqs/261202/.work/`：取证脚本与中间输出，属审计工作区，
   已被 `.gitignore` 之外的状态保留，是否入库由下一节点决定；
3. **既有的无关改动**（本轮之前就在）：`.claude-index/*`、`docs/plans/audit-261202-ui-coherence/`
   目录本身、`backend-services/basic-service/static/youtube-runtime/`——**未触碰**。

**未修改**：`TrackContainer.tsx`（`#21` 时间轴侧已合格）、`ScriptPanel.tsx`、
`segmentLinks.ts`、`useSegmentCommands.ts`（活键保护对象，仅读取核对）。

---

## 七、遗留与建议（交下一轮 / 人工）

| 项 | 说明 |
|---|---|
| 真机角标目视 | jsdom 无法验证布局，需 `npm run dev` 人工确认 `Soon` / `即将推出` 在 28×28 内可读 |
| 剩余 200 条死键 | 有意留量：本轮建立「向下棘轮 + 显式台账」两个机制，逐轮清理 |
| 扫描器归属缺陷 | `i18n.ts` 缩进不规范导致 `workbench` 块被挂到 `scriptGenerationModal.workbench` 下（缺陷 I-2）。修它会让基线跨轮不可比，故本轮只登记不改 |
| `E` 快捷键实现 | 属功能开发，本轮只钉住「转场不得声明 `E`」 |
| `src/lib/video-editing-agent` 既有失败 | 与本轮无关，本轮未跑该目录（§6.4 允许） |

---

## 八、评审节点记录（本轮最终审阅，节点 #3）

审阅对象：上述实施成果（`git status` 中 4 个源码文件 + 4 个测试文件 + 3 个文档）。
审阅方式：逐条比对 `spec.md` v2 的 §3 变更计划与 AC-A1..AC-E2；对每个可疑点回到源码与 CSS 实测，
不采信实施节点自述。**发现 2 处真实缺陷，均已直接改源码修复**（不留 TODO）。

### R-1（用户可见缺陷，已修）`#12` 的中文角标会被 `overflow: hidden` 裁掉

实施节点采用 spec §2.2 的 A 案：角标 `absolute inset-0` + `leading-none` 单行居中。
这对英文成立，**对中文不成立**：

| 事实 | 实测值 | 来源 |
|---|---|---|
| 按钮盒 | 28 × 28 px，且 `overflow: hidden` | `TimelineToolbar.tsx` 的 `w-7 h-7` + `video-editing.css:560-564` |
| 原内边距 | `p-1.5` = 6 px/侧 → 内容盒 **16 × 16 px** | 同上 |
| en 角标 `Soon` | 4 字符 ≈ **18 px**（9px 字号） | `i18n.ts:6145` |
| zh 角标 `即将推出` | 4 个全角字 ≈ **36 px** | `i18n.ts:10880` |

`leading-none` 不换行 → 中文 36 px 挤进 16 px 内容盒，首尾各被裁掉约 10 px，
即「即」与「出」各缺一半。**审计 `#12` 的主语言（中文）因此仍不成立**，
而这正是本轮两项目标之一。

**第一次修法也是错的（如实记录，避免后续重犯）**：我先只加 `px-0.5` + `leading-[9px]`，
那只是把内容盒压到 15 px——中文每行只放得下 1 个字，折成 4 行、总高 36 px，比原来更糟。

**最终修法**：角标必须**允许换行 + 加宽内容盒**，且按钮几何不动。

```tsx
// 只有 coming-soon 按钮把内边距降到 p-0.5，内容盒 16 -> 26 px；其余按钮仍是 p-1.5
relative rounded-md ... w-7 h-7
${button.badge === 'soon' ? 'p-0.5' : 'p-1.5'}

// 角标：居中 + 允许换行 + 行高 10px（两行共 20px < 26px）
absolute inset-0 flex items-center justify-center text-center
  text-[9px] font-medium leading-[10px] text-amber-500
```

核算：zh 折成两行各 2 字（约 18 px 宽 × 20 px 高）放进 26 × 26 内容盒，**全部可见**；
en `Soon` 约 18 px 单行，不受影响。`w-7 h-7` 未动，
`TimelineToolbar.toolState.test.ts:120` 钉住的 28 px 命中区仍成立（复跑 19 passed 已证）。
注释里写明「不得再退回 `whitespace-nowrap` / `leading-none`」，因为二者会重新引入裁切。

### R-2（不会生效的类，已删）`opacity-40` 被 `:disabled` 规则按特异性覆盖

`video-editing.css:574-577` 有 `.timeline-toolbar button:disabled { opacity: 0.5 }`——
一个「类 + 伪类」选择器，特异性高于 Tailwind 的单类 `opacity-40`，所以那枚
`button.badge === 'soon' ? ' opacity-40' : ''` **从来没有生效**，只是让读代码的人
以为「角标按钮有额外压暗」。已删除该分支。

顺带纠正一处公开数值：原注释说「图标降到 `opacity-30` 作背景」，实际图标同时承受按钮的
`:disabled { opacity: .5 }`，**有效不透明度 ≈ 0.5 × 0.3 = 0.15**，比设计意图暗一半。
这反而符合「角标比图标更醒目」的目标，故**保留 `opacity-30` 不改**，
但把真实叠加关系写进注释，避免下一轮按 0.3 去算对比度。

### R-3（文档边界，已收回）`CLAUDE.md` 混入了索引刷新的无关改动

实施节点的 `CLAUDE.md` diff 含 4 处与本功能无关的索引刷新
（`Last Updated 2026-11-22 → 11-27`、源文件数 `2,605 → 2,809`、语言占比、
`project-indexer` 时间戳）。这些是 `project-indexer` 的产物，不是本功能的一部分。
已用 `git show HEAD:CLAUDE.md` 取回原文，**只重新加入 i18n 不变量那一段**。
现在 `git diff --stat -- CLAUDE.md` 为 **1 file changed, 1 insertion(+), 1 deletion(-)**，
正是本功能该有的那一行。同类无关改动 `.claude-index/*` 一律**不纳入本次提交**。

### AC-E1 / AC-E2（全局）

| ID | 断言 | 结果 | 证据 |
|---|---|---|---|
| `AC-E1` | 既有 22 条不回归 | ✅ | 本轮只改 `SegmentCard` / `SegmentCardList` / `TimelineToolbar` 三个组件与 `i18n.ts`；其余 21 条的实现文件（`Container.tsx`、`page.tsx`、`VideoEditingInterface.tsx`、`VideoProjectListView.tsx`、`ScriptPanel.tsx`、`TrackContainer.tsx`、`useSegmentCommands.ts`、`segmentLinks.ts`、`apiTime.ts`、`iso_utc.py` 等）**零改动**，`git log -1 --stat` 可核。回归门 8 个宿主目录计数均不低于上轮 |
| `AC-E2` | 类型不劣化 | ✅ | `npm run type-check` = **27** 条 `error TS`，等于基线 27，**新增 0** |

### 复核通过、未改动的部分

| 检查项 | 结论 | 证据 |
|---|---|---|
| WP-A 按来源分流 | 落地正确 | `SegmentCardList.tsx:172-174` 用 `range && range.end > range.start` 判定，与 `segmentLinks.ts:409-412` 取值链逐条对应；`SegmentCard.tsx:176-179` 按 `durationSource` 选键 |
| WP-A 不撒谎（放行条件 C6） | 满足 | 实测来源渲染 `15.0s`，不含「预估」；估计来源渲染 `预估 15.0s` / `Est. 15.0s` |
| WP-B 3 删 2 保 | 落地正确 | `transitionsShortcut` / `segmentsCount` / `sentencesCount` 在 `src` 生产代码 0 命中；`notOnTimeline` 类型 + en + zh 仍各 1 处 |
| WP-D 棘轮两端同构 | 落地正确 | Python 实测 `DEAD 200` / `translated-twice 2999` / `distinct identifiers 6988` / `production files 1075`；Node 端同为 200 |
| `ceiling` 口径 | 自洽 | `baseline.ceiling === baseline.keys.length === I18N_DEAD_CEILING === 200`，测试三重断言 |
| `live` 不是免死金牌（C7） | 满足 | `AC-D6` 反向断言：`live` 键若从字典消失即红 |
| 角标不重复朗读 | 满足 | 角标 `aria-hidden="true"`；`aria-label` 仍为 `${label} — ${featureComingSoon}` |
| 既有 5 条 comingSoon 断言 | 未回退 | 实施节点为**追加**而非重写（放行条件 C2）；本轮只改 `TimelineToolbar.tsx`，测试文件未再动 |

### 评审节点复跑（修复后实测）

```
npx vitest run src/components/video/timeline/__tests__/TimelineToolbar     3 files / 19 passed
npx vitest run src/lib/__tests__/noDeadI18nKeys.test.ts i18nKeysRemoved    2 files / 20 passed
npx vitest run src/components/video/components                             90 files / 835 passed
npx vitest run src/components/video/hooks workbench projects              97 files / 740 passed
npx vitest run src/lib/__tests__                                          21 files / 196 passed
npm run type-check                                                        27 error TS（基线 27，新增 0）
```

### 仍需人工确认（如实登记，未假装已完成）

角标的**像素级观感**在 jsdom 下无法验证（`getBoundingClientRect` 恒返回 0）。
本轮交付的是**可判定的几何核算**（26 px 内容盒 ⊃ 18 px 两行角标），
而不是「看起来没问题」的断言。第 5 轮或人工验收时开 `npm run dev`、
把界面语言切到中文，确认转场按钮内「即将推出」四字完整可读、
且不与图标糊成一团，即为 `AC-C3` 的最终闭环。
