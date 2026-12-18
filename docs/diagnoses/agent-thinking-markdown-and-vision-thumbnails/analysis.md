# 诊断报告：AI 剪辑助手思考过程不渲染 Markdown + 画面审阅卡片缩略图为空

> **Bug slug**：`agent-thinking-markdown-and-vision-thumbnails`
> **节点**：Subtask #0（问题定位与分析）。**本节点只产出诊断与复现件，不写修复代码、不 commit。**
> **日期**：2026-12-18
> **工作区**：`M:/takoAI/Ecliptrix`；HEAD：`990a726a`（分支 `feat/remotion-effects-studio`）
> **报告语言**：中文（与任务描述一致）
> **已阅读**：`README.md`、`CLAUDE.md`、`.claude-index/index.md`，并沿 `src/components/video/components/VideoChatWindow/`、`src/lib/video-editing-agent/`、`backend-services/basic-service/app/routers/agent_vision_router.py` 实读源码。
> **结论一句话**：两条缺陷彼此独立——
> 1. 思考节点 `AgentThinkingNode` 的两个分支都把 `node.content` 当纯文本插值（`{node.content}` + `whitespace-pre-wrap`），**从未接入 `MarkdownRenderer`**，模型按提示词输出的 `### 标题` / `**加粗**` / `- 列表` / `` `code` `` 因此原样显示；
> 2. 后端视觉审阅接口把缩略图放在 `data.details.ui.thumbs`（`agent_vision_router.py:272-275`），而前端适配层 `visionResult()` 只从**顶层** `payload.ui` 取 ui（`visionAdapter.ts:207-210`）——`ui` 恒为 `undefined`，后端 `details.ui` 被当作普通字段并入模型可见内容后，被 `compactToolResult` 把 `data:image/...` 替换成 `[inline media omitted]`（`compactToolResult.ts:66`），再在存储时被 `keepThumbnails` 换成空串 `''`（`compactToolResult.ts:38-52`），卡片 `VisionObservationCard.readThumbs()` 读到空串全部丢弃，只能渲染 `▤` 占位符（`VisionObservationCard.tsx:300-309`）。

---

## 一、问题描述（Problem description）

用户报告「视频剪辑 → AI 剪辑助手」两处展示问题：

1. **思考过程中 Markdown 标记无法正常渲染**
   - 助手执行任务前的「思考中… / 思考过程」折叠面板里，模型输出的 Markdown 标记（`###`、`**粗体**`、`- 列表`、反引号行内代码等）直接以原始字符显示，没有变成对应的标题 / 粗体 / 列表 / 代码样式。
   - 同一对话里「助手正式回复」的 Markdown 渲染是正常的，问题只出现在思考过程节点。

2. **工具调用显示「画面审阅」卡片时没有缩略图**
   - Agent 调用 `review_frames` / `view_image` 后，时间线聊天里出现「画面审阅」卡片框，但卡片左侧本应显示 48×48 的审阅画面缩略图的位置只有一个虚線框里的占位符 `▤`，看不到它审阅了什么画面。
   - 后端实际上已经生成了 `data:image/jpeg;base64,...` 缩略图并随响应返回（见 §三证据），但用户端始终显示不出来。

---

## 二、复现步骤（Reproduction steps）

### 2.1 应用内人工复现（约 1–2 分钟）

前置：仓库根目录执行 `npm run dev`（或 `desktop/` 下 `npm run dev` 起 Electron 全套），浏览器打开 `http://localhost:3000`，进入一个视频编辑任务，并已配置好一个可用的 LLM（视觉审阅需配置视觉模型）。

**Bug 1（思考过程 Markdown）**

1. 在右侧 AI 剪辑助手输入框里发一条需要规划的编辑任务，例如：「帮我把素材库里的视频剪成一条 20 秒的视频」。
2. 观察助手开始执行前的「思考中…」折叠面板（`AgentThinkingNode` 的 `isThinkingPhase` 分支，以及流式思考的 `analyzing` 分支）。
3. **实际**：面板内直接出现 `- **目标**：...`、`### 步骤`、`` `search_video` `` 这类原始 Markdown 标记；没有粗体、标题、列表结构。
4. **期望**：与助手正式回复一样被渲染为标题 / 粗体 / 项目符号列表 / 行内代码。

**Bug 2（画面审阅缩略图）**

1. 在同一个 AI 剪辑助手对话里让 Agent 做一次画面审阅，例如：「用 review_frames 看一下素材 m_xxx 的画面」，或「用 view_image 看一下当前封面」。
2. 等 Agent 执行完毕，展开工具执行步骤（`已执行 (N/N)`）里的「画面审阅」卡片。
3. **实际**：卡片标题「画面审阅」、判定徽章、摘要、issues 都正常出现，但左侧缩略图位置是一个虚线边框里的 `▤` 符号，**没有任何 `<img>`**。
4. **期望**：卡片左侧出现它实际审阅的那张画面（`review_frames` 是抽帧联系表，`view_image` 是源图）的 48×48 缩略图，`alt` 使用 `source_labels[i]`。
5. 对照验证：刷新会话重新打开（从持久化的 `project_data` 恢复）仍显示占位符；说明不是「刚返回时还没加载」，而是数据在适配层就已经丢失。

### 2.2 无凭据、可直接执行的最小复现件（已实跑，8/8 通过 = 成功复现缺陷行为）

复现件放在本目录：

| 文件 | 环境 | 用途 |
|---|---|---|
| `repro.thinking.test.tsx` | jsdom | Bug 1：用真实 `AgentThinkingNode` 源码渲染含 Markdown 的思考内容，断言结构未被解析 + 卡片侧对照 |
| `repro.vision.test.ts` | node | Bug 2：用真实 `createViewImageTool` / `createReviewFramesTool` + 后端真实回包形状（`data.details.ui`）+ 真实 `AgentStateManager` / `VisionObservationCard`，断言缩略图在适配层被抹成占位符、卡片只剩 `▤` |
| `repro.config.ts` | — | 独立 vitest 入口，只包含本目录两个复现件，不改变默认回归测试集（`fileParallelism: false`） |
| `repro-output.txt` | — | 实际执行的 vitest 输出 |

执行命令（仓库根目录，Windows cmd）：

```bat
npx vitest run --config docs/diagnoses/agent-thinking-markdown-and-vision-thumbnails/repro.config.ts
```

实测输出（原文见 `repro-output.txt`）：

```text
docs/diagnoses/agent-thinking-markdown-and-vision-thumbnails/repro.vision.test.ts (4 tests) 3567ms
     ✓ visionTools.view_image 执行后 details.ui 缺失，缩略图退化成占位符
     ✓ review_frames 同样丢缩略图；inspect_export 的嵌套 visual 更不会出现在卡片
     ✓ 经 AgentStateManager 存储后保持同一断链（嵌套 thumbs 变成空串）
     ✓ VisionObservationCard 收到该存储结果时渲染占位符 ▤ 而不是 <img>
docs/diagnoses/agent-thinking-markdown-and-vision-thumbnails/repro.thinking.test.tsx (4 tests) 142ms

 Test Files  2 passed (2)
      Tests  8 passed (8)
```

> 说明：复现件里断言的是**当前缺陷行为**（例如「`details.ui` 是 `undefined`」「没有 `<img>`」「文本里还留着 `### 标题`」）。修复节点落地后应把断言语义反转为期望行为，并移入默认回归测试集。

用例覆盖矩阵：

| 用例 | 断言的行为 | 对应缺陷 |
|---|---|---|
| thinking 用例 1/2 | `isThinkingPhase = true / false` 两种分支下，渲染结果中没有 `<h3>` / `<ul>` / `<strong>` / `<code>`，`textContent` 里保留 `### 标题`、`**第一步**`、`` `search_video` ``，且没有走 `MarkdownRenderer` | Bug 1 |
| vision 用例 1 | `createViewImageTool` 吃后端真实回包 `data.details.ui` 后：`result.details.ui === undefined`；嵌套的 `result.details.details.ui.thumbs === ['[inline media omitted]']`；模型可见 content 里还包含 `"details"` 与 `elapsed_ms` | Bug 2 适配层 |
| vision 用例 2 | `review_frames` 走同一断链；`result.content[0].text` 里还混入 `skipped` 等卡片字段 | Bug 2 同类接口 |
| vision 用例 3 | 生产路径（`agent.ts:617` 取 `event.result.details`）经 `AgentStateManager.updateToolStatus` 存储后：结果无顶层 `ui`，嵌套 `details.ui.thumbs` 从占位符进一步变成 `['']` | Bug 2 持久化阶段 |
| vision 用例 4 | 把该存储结果交给真实 `VisionObservationCard`，DOM 输出里没有 `<img>`，含 `▤` 占位符 | Bug 2 用户可见现象 |

### 2.3 既有测试基线（证明修复前测试全绿、且未覆盖真实形状）

复现前跑过的既有测试：

```bat
npx vitest run src/lib/video-editing-agent/__tests__/visionTools.test.ts
npx vitest run src/components/video/components/VideoChatWindow/timeline/__tests__/AgentThinkingNode.lifecycle.test.tsx
npx vitest run src/components/video/components/VideoChatWindow/timeline/__tests__/AgentExecutionNode.test.tsx
```

实测：**3 个文件、23 + 4 + 8 个测试全通过**。盲区说明见 §三（后端回包形状 vs 前端测试夹具形状不一致，正是测试没抓到 Bug 2 的原因）。

---

## 三、根因分析（Root cause analysis）

### 3.1 Bug 1：思考节点没有接入 Markdown 渲染

#### 证据链

1. **事件来源确实是模型输出的 Markdown 文本**
   - 思考阶段的提示词要求模型按要点输出（`src/app/api/video-editing-agent/chat/thinkingPhase.ts:56-73`）：
     ```
     Output your analysis concisely in bullet points, no more than 300 characters.
     ```
     模型自然输出的就是 `1. **目标**：...` / `- 步骤一：...` / `### ...` 这类 Markdown。
   - 流式转发：`thinkingPhase.ts:176` `send({ type: 'thinking_delta', content: event.text })`。
   - 前端状态：`AgentEventRouter.ts:160-162` `thinking_delta → stateManager.appendThinkingContent(event.content)`；
     `AgentStateManager.ts:100-104` `this.thinkingContent += content`。
   - 节点组装：`src/components/video/components/VideoChatWindow/timeline/utils.ts:224-235`：
     ```ts
     if (hasThinkingContent || message.isThinking) {
       nodes.push({
         kind: 'thinking',
         id: `${message.id}-agent-thinking`,
         ...
         content: message.thinkingContent ?? '',
         isStreaming: message.isThinking === true && isStreaming,
         thinkingContent: message.thinkingContent,
         isThinkingPhase: true,
       });
     }
     ```
     以及 `utils.ts:238-246` 的流式无工具调用分支（`content: message.content`）同样生成 `kind: 'thinking'` 节点。

2. **两个渲染分支都是纯文本插值**
   - 文件 `src/components/video/components/VideoChatWindow/timeline/AgentThinkingNode.tsx` 的 import 区块（`:14-20`）只有 `React`、`framer-motion`、`useLocale`、`./types`、`./utils`、`./TimelineNodeIcon`、`./animations`——**没有 import 任何 Markdown 组件**。
   - `AgentThinkingNode.tsx:74-75`（`isThinkingPhase` 折叠面板内）：
     ```tsx
     <div className="px-3 pb-2 pt-1 text-xs text-foreground/70 dark:text-zinc-400 leading-relaxed border-t border-primary/10 dark:border-primary/8 whitespace-pre-wrap">
       {node.content}
     ```
   - `AgentThinkingNode.tsx:118-119`（默认流式分支）：
     ```tsx
     <div className="text-sm text-foreground/80 dark:text-zinc-300 leading-relaxed">
       {node.content}
     ```
   - `whitespace-pre-wrap` 只保留换行，不会解析 `**` / `#` / `-` / 反引号。

3. **对照组：同一条时间线的回复节点是走 `MarkdownRenderer` 的**
   - `src/components/video/components/VideoChatWindow/timeline/AgentResponseNode.tsx:20` `import MarkdownRenderer from '@/components/chat/MarkdownRenderer';`
   - `AgentResponseNode.tsx:238` `<MarkdownRenderer content={node.content} isUser={false} isStreaming={isStreaming} />`
   - `src/components/video/components/VideoChatWindow/CompactionDivider.tsx:5` 与 `:73` 同样用了 `MarkdownRenderer`。
   - `MarkdownRenderer` 本身是成熟的：`src/components/chat/MarkdownRenderer.tsx:106-297` 基于 `react-markdown` + `remark-gfm`，带流式不完整 Markdown 的清理（`:30-96`）和表格/列表/代码块/链接样式。

4. **最小复现实证**（`repro.thinking.test.tsx`）
   - 用真实 `AgentThinkingNode.tsx?raw` 编译渲染 `content = "### 标题\n\n- **第一步**：搜索素材 \`search_video\`\n- *第二步*：放到轨道"`；
   - 结果：`container.querySelector('h3' / 'ul' / 'strong' / 'code')` 全部为 `null`，`textContent` 里出现原始标记 `### 标题`、`**第一步**`、`` `search_video` ``；即使把 `MarkdownRenderer` 作为可识别的 stub 注入模块表，输出里也没有它出现（源码根本没引用）→ 证明「未接入」而非「接入后渲染失败」。

#### 根因判定

**文件级**：`src/components/video/components/VideoChatWindow/timeline/AgentThinkingNode.tsx`（`:74-75`、`:118-119`）。
**函数级**：`ThinkingContent` 组件的两个返回分支直接用 `{node.content}` 纯文本输出，未调用任何 Markdown 渲染器。
**为什么是缺陷**：这节点承载的正是模型思考文本（提示词要求 bullet points 输出），而同一时间线的回复节点已统一走 `MarkdownRenderer`；此处遗漏导致 Markdown 标记裸露。

---

### 3.2 Bug 2：画面审阅缩略图在适配层被丢失

这是一条跨「后端回包 → 前端适配层 → 状态存储 → 卡片读取」四跳的数据形状错位链。逐跳证据如下。

#### 第 1 跳：后端把缩略图放在 `data.details.ui.thumbs`（正确产出）

- `backend-services/basic-service/app/routers/agent_vision_router.py:268-275`：
  ```python
  def _thumbs(encoded) -> list[str]:
      return [image_encode.thumbnail_data_url(item) for item in encoded]

  def _details(thumbs, labels, model, elapsed_ms) -> dict:
      """卡片专用扩展（§4.7）：`thumbs` 只进 `details`，模型永远看不到。"""
      return {"ui": {"thumbs": thumbs, "source_labels": labels,
                     "model": model, "elapsed_ms": int(elapsed_ms or 0)}}
  ```
- `/describe` 写入：`agent_vision_router.py:402-405`
  ```python
  payload = _payload(result, written["observation_id"], len(encoded))
  payload["details"] = _details(
      thumbs, labels, result.get("model") or model, result.get("elapsed_ms"))
  ```
  缓存命中路径 `:381-384` 同样 `payload["details"] = _details(...)`。
- `/frames` 写入：`:470-475`（缓存命中）与 `:495-499`（正常路径）同样 `payload["details"] = _details([image_encode.thumbnail_data_url(sheet)], ...)`，另在 `:475`/`:499` 写 `payload["details"]["ui"]["skipped"] = skipped`。
- `/export-inspect` 的视觉抽检：`:652-655` 同样把 `details.ui.thumbs` 放进 `payload`，并作为 `data["visual"]` 嵌套返回（`:567-568`）。
- 后端自己的测试断言了真实形状：`backend-services/basic-service/tests/test_agent_vision_router.py:187-189`
  ```python
  assert data["details"]["ui"]["model"] == MODEL
  assert data["details"]["ui"]["source_labels"] == ["素材：pic.png"]
  assert data["details"]["ui"]["thumbs"][0].startswith("data:image/jpeg")
  ```
  以及 `/frames` 测试 `:431-432`：`data["details"]["ui"]["thumbs"][0].startswith("data:image/jpeg")`、`data["details"]["ui"]["skipped"] == []`。
- 上游 BFF 是无损透传的：`src/app/api/agent-vision/[...path]/route.ts:149-155` 直接把 backend upstream body 原样返回；`executeVisionTool` 读出 `envelope.data`（`src/lib/video-editing-agent/tools/visionAdapter.ts:313-322`）。

**结论（第 1 跳）**：后端返回的 `envelope.data` 结构是

```jsonc
{
  "ok": true, "verdict": "concern", "summary": "...", "issues": [...], "images": 1, "cached": false,
  "observation_id": "obs_...",
  "details": {
    "ui": {
      "thumbs": ["data:image/jpeg;base64,..."],
      "source_labels": ["素材：pic.png"],
      "model": {"provider": "openai", "model": "qwen-vl-plus", "source": "database"},
      "elapsed_ms": 1200
    }
  }
}
```

即 `ui` 嵌在 `details` 对象里，**不是**顶层 `ui`。

#### 第 2 跳：前端适配层 `visionResult` 只认顶层 `ui`（根因落点）

- `src/lib/video-editing-agent/tools/visionAdapter.ts:204-215`：
  ```ts
  export function visionResult(payload: Record<string, unknown>): VisionToolResult {
    const { ui, ...rest } = payload;
    const visible = boundModelVisible(rest);
    const details: Record<string, unknown> = { ...visible };
    if (ui !== undefined && ui !== null) details.ui = boundUi(ui);
    return {
      content: [{ type: 'text' as const, text: JSON.stringify(visible) }],
      details,
    };
  }
  ```
  `payload` 来自 `executeVisionTool`（`:313-322`）：
  ```ts
  const data = (envelope.data ?? {}) as Record<string, unknown>;
  return visionResult({ ...data, project_id: ..., untrusted: true, success: true, ... });
  ```
  - 这里解构的 `ui` 是 `payload.ui` → 后端实际放在 `payload.details.ui`，所以 `ui === undefined`。
  - `rest` 里仍带着整个后端 `details` 对象，被 `boundModelVisible(rest)`（`:128-135`）交给 `compactToolResult(value)`（`:129`）。
- `src/lib/video-editing-agent/compactToolResult.ts:66`：
  ```ts
  if (isInlineMediaUrl(value)) return INLINE_MEDIA_PLACEHOLDER;
  ```
  `isInlineMediaUrl`（`src/lib/inlineUrl.ts:10-14`）把 `data:`/`blob:` 字符串全部替换成 `[inline media omitted]`。
  因此 `payload.details.ui.thumbs` 里的 `data:image/jpeg;base64,...` **在这一步已经被替换成占位符**。
- 接着 `const details = { ...visible }` 复制出去，其中 `details.details.ui.thumbs = ['[inline media omitted]']`；由于 `ui === undefined`，`if (ui !== undefined ...) details.ui = boundUi(ui)` 从不执行 → **输出 `details.ui` 恒缺省**。
- 额外副作用：因为 `rest` 没有剔除 `details`，`content[0].text`（模型可见）里多了一整块 `"details": {"ui": {"thumbs": ["[inline media omitted]"], "source_labels": [...], "model": {...}, "elapsed_ms": 1200}}` —— 卡片专用的 `model` / `elapsed_ms` 字段泄露进模型上下文（无用噪声）。

**为什么 bug 没有被前端测试拦住（关键反证）**：
- `src/lib/video-editing-agent/__tests__/visionTools.test.ts:157-181` 里 mock 的 `/describe` 响应是**顶层** `ui`：
  ```ts
  data: { ok: true, ..., preview: thumb, ui: { thumbs: [thumb], source_labels: [...], model: ..., elapsed_ms: 1200 } }
  ```
  而不是后端真实的 `data.details.ui`。
- `src/components/video/components/VideoChatWindow/timeline/__tests__/AgentExecutionNode.test.tsx:67-85` 的 `OBSERVATION` 夹具同样把 `ui` 放在结果对象顶层。
- 前端所有相关测试都在喂「适配层自己以为的形状」，所以全绿；只有真实后端按 spec §4.7 输出 `details.ui`，于是线上必现。

#### 第 3 跳：状态存储把占位符进一步变成空串

- 生产链路中，`src/lib/video-editing-agent/agent.ts:616-617` 从工具结果取出的是 `event.result.details`（即 `visionResult` 返回的 `details` 对象，而不是外层 `{content, details}`），并在 `:662-670` 通过 SSE `tool_result.result` 发给渲染器。
- `src/lib/video-editing-agent/AgentStateManager.ts:129-140` `updateToolStatus`：
  ```ts
  result: compactToolResult(result, 0, { keepThumbnails: true }),
  ```
- `src/lib/video-editing-agent/compactToolResult.ts:38-52` `keepThumbnails`：
  ```ts
  kept.push(
    typeof entry === 'string'
      && entry.startsWith('data:image/')
      && entry.length <= STORED_THUMBNAIL_CHARS   // 16_000（:30）
      ? entry : '',
  );
  ```
  输入第 2 跳已经变成 `'[inline media omitted]'`（不以 `data:image/` 开头）→ 被替换成空串 `''`。
- 复现件用例 3 实测：存储后 `stored.ui === undefined`，`stored.details.ui.thumbs === ['']`。

#### 第 4 跳：卡片读不到任何有效 data URL，只能画占位符

- `src/components/video/components/VideoChatWindow/VisionObservationCard.tsx:268-276`：
  ```ts
  const payload = agentVisionEnvelope(toolCall.result);
  ...
  const ui = recordOf(payload.ui);          // payload.details → ui 来自被包装的嵌套 details
  const model = recordOf(ui.model);
  const thumbs = readThumbs(ui);            // → []
  ```
  `agentVisionEnvelope`（`src/types/agentVision.ts:234-243`）把 `flat` 和 `flat.details` 合并：`stored.details` 在本实现里是 `{ui: {thumbs: ['']}, ...}`，于是 `payload.ui = {thumbs: ['']}`。
- `VisionObservationCard.tsx:190-201` `readThumbs` 逐个检查 `isInlineImage(src)`（`:40-45`：必须 `startsWith('data:image/')` 且含 `;base64,` 且长度 ≤ 40 000）；`src = ''` 不满足 → 跳过 → `thumbs.length = 0`。
- `VisionObservationCard.tsx:299-309`：`thumbs.length > 0 ? <ThumbStrip .../> : <span ...>▤</span>` → 只剩虚线框里的 `▤`。
- 复现件用例 4 用真实组件渲染存储结果：`html` 里没有 `<img>`，含 `▤`；同文件 `repro.thinking.test.tsx` 的 DOM 对照用例证明：若直接给卡片喂 `ui.thumbs = [真实 data URL]`，卡片能正常渲染 `<img src="data:image/jpeg;base64,...">` —— 说明**卡片本身没问题**，断链在适配层。

#### 为什么「缩略图生成了却显示不出」还有第二道潜在坎（P2，同源线）

即使把第 2 跳的形状修好，缩略图仍可能在某些图片上被存储层丢掉，因为三处上限彼此不一致：

| 位置 | 上限 | 代码 |
|---|---|---|
| 后端缩略图编码 | 最长边 ≤ 160 px，JPEG ≤ `DEFAULT_THUMBNAIL_BYTES = 20_000` 字节 → base64 data URL 最长 ≈ **26 691 字符** | `backend-services/basic-service/app/services/agent_vision/image_encode.py:31-32`、`:211-223` |
| 适配层 `boundUi` | 保留 ≤ 40 000 字符、≤ 6 张 | `visionAdapter.ts:185-198`（`thumb.length <= 40_000`） |
| 卡片 `isInlineImage` | 接受 ≤ 40 000 字符、显示 ≤ 4 张 | `VisionObservationCard.tsx:33,38,40-45` |
| 存储层 `compactToolResult` | **≤ 16 000 字符**、≤ 4 张，超限换 `''` | `compactToolResult.ts:30-31,38-52` |

实测（本机 Pillow 13.0.0，走生产 `image_encode.thumbnail_data_url` 默认参数）：
- `public/screenshot-01.png`（2053×1157）→ 缩略图 data URL **6 495** 字符（< 16 000，可存活）；
- 160×160 随机噪声图 → 缩略图 raw 16 070 B → data URL **21 451** 字符（> 16 000，会被 `STORED_THUMBNAIL_CHARS` 换成 `''`）；
- 160×136 随机噪声图 → data URL **18 475** 字符（> 16 000）；
- 160×90 随机噪声图 → data URL **12 987** 字符（< 16 000）。

也就是说：**高纹理/高熵画面**（例如细节很多的缩略图/联系表）的缩略图即使形状修好，仍会因 20 000 B 与 16 000 字符的上限打架而在持久化时变成 `''`，前端同样显示占位符（首次刚返回时在内存里能显示，刷新后消失——另一个隐蔽的坏体验）。这是独立于第 2 跳的第二个根因，修复时应一并处理。

#### 附带发现：`/export-inspect` 的视觉抽检同样嵌套，且目前完全不展示缩略图

- 后端 `agent_vision_router.py:652-655` 把视觉抽检的 `payload` 作为 `data.visual` 返回，其 `details.ui.thumbs` 又深一层（`data.visual.details.ui`）。
- 前端 `visionResult` 只 hoist `payload.details.ui`，不会处理 `payload.visual.details.ui`；
- `src/components/video/components/VideoChatWindow/QualityReportCard.tsx:358-375` 的 `VisualLine` 只显示 `verdict + summary : summary`，本来就不渲染缩略图；且 `QualityReportCard.tsx:382` 走 `agentVisionEnvelope` 后 `visual.details.ui.thumbs` 会被占位符化。
- 这不是用户本次描述的「画面审阅」卡片，但同源；建议作为后续项写入修复说明，不扩大本次修复面。

#### 3.3 评审补引证据（复审补充，2026-12-18 HEAD 实读）

以下为评审节点逐条复核后补充的代码位置，用于把 §3.1 / §3.2 的证据链补到可直接对照源码的程度。

**Bug 1 补充**

- 同一缺陷模式在**非视频剪辑**的通用聊天面也存在：`src/components/chat/MessageBubble.tsx:17-46` 的 `ThinkingPanel` 同样把 `content` 以 `whitespace-pre-wrap` 纯文本插值（`:39-41`）。它只被通用 `ChatWindow`（`src/components/chat/ChatWindow.tsx`）使用，不在「视频剪辑 → AI 剪辑助手」面板上，因此**不是**本次上报症状的路径，但属同类问题（建议记后续项，不在本次修复顺手改）。
- 视频剪辑 AI 助手的另一视图 `surface === 'chat'`（`src/components/video/components/VideoChatWindow/ChatBubbleList.tsx:162-166`）只渲染 `m.content` 的 Markdown，**不渲染** `thinkingContent`；用户看到的「思考过程」只来自时间轴分支 `TimelineChatPanel.tsx:320 → AgentThinkingNode`。因此 Bug 1 的修复点确为 `AgentThinkingNode.tsx` 一处。
- 状态到节点的联接与 §3.1 一致：`AgentStateManager.ts:374` 把 `thinkingContent` 写入 `toMessageUpdate()` 的消息；`timeline/utils.ts:225-235` 在 `hasThinkingContent || isThinking` 时生成 `kind: 'thinking'` 且 `isThinkingPhase: true` 的节点并以 `message.thinkingContent ?? ''` 作为 `content`。
- 接入 `MarkdownRenderer` 会命中测试夹具的硬约束：`src/components/video/timeline/__tests__/test-utils/compileComponent.ts:52-55` 对未映射模块 `throw new Error(\`unmapped import ${id}\`)`，而 `AgentThinkingNode.lifecycle.test.tsx:24-27` 当前的 `modules` 表**没有** `@/components/chat/MarkdownRenderer` → 不加 stub 会直接编译失败。§6.3 已把这个夹具映射列入改动清单（复核确认无误）。
- `agentTimeline.noHardcodedText.test.ts:40-56` 的规则表对新增的 import 语句均不命中；`TimelineChatPanel.visibility.test.tsx:39`、`TimelineChatPanel.errorCard.test.tsx:59`、`AgentChatDock.lifecycle.test.tsx:90` 都把 `./AgentThinkingNode` 换成了 stub，接入 `MarkdownRenderer` 不会波及其他源码级测试。

**Bug 2 补充**

- 第 3 跳的调用点此前只引了 `AgentStateManager.updateToolStatus`，未引其调用方：`AgentEventRouter.handleToolResult`（`src/lib/video-editing-agent/AgentEventRouter.ts:282-291`）对**所有** `tool_result` 按 `isError` 调 `updateToolStatus(..., event.result)`，视觉工具不例外；`event.result` 来自 `agent.ts:617` 的 `event.result?.details ?? event.result`，即 `visionResult()` 返回的 `details` 对象。链路闭合。
- 存储结果进消息时不会被再次压缩：`AgentStateManager.toMessageUpdate()`（`AgentStateManager.ts:356-378`）直接把 `tc.result` 拷入 `agentToolCalls[].result`。
- 回放侧兜底：`messageConverter.ts:135-140` 在发给模型前又对 `tc.result` 跑一次**不带 `keepThumbnails`** 的 `compactToolResult(tc.result)` → 即使存储里保留了 `details.ui.thumbs`，模型上下文只会看到 `[inline media omitted]`（§4.7「像素不进上下文」在修好后仍成立）。
- 刷新后能恢复的前提（报告「刷新后仍显示占位符说明数据在适配层丢失」的佐证）：`normaliseProjectDataForSave`（`src/lib/api/videoProjects.ts:262-306`）只剥 `materials` 与 `uiState.currentTimelineState` 里 item 的 `thumbnailUrl`，**不动** `conversations[].messages[].agentToolCalls[].result`；所以形状修好后，`details.ui.thumbs` 的 data URL 能随 `project_data` 落盘并在重开时还原，不会在保存阶段被二次剥离。
- `boundUi`（`visionAdapter.ts:185-198`）保留 ≤6 张、每张 ≤40 000 字符的 `data:image/` 串并原样展开其余字段（`/frames` 的 `details.ui.skipped` 因此保留）；`VisionObservationCard.tsx:33` `MAX_THUMBS = 4`；`compactToolResult.ts:31` `STORED_THUMBNAIL_COUNT = 4`。不一致只在字符上限：`STORED_THUMBNAIL_CHARS = 16_000`（`:30`）vs 后端可产 26 691 字符。
- `keepThumbnails` 的触发条件是**键名** `'thumbs'` 且值为数组（`compactToolResult.ts:77-79`），**不限深度、不限父键**：现在坏形状里 `details.details.ui.thumbs = ['[inline media omitted]']` 会被换成 `['']`；修复后 `ui → thumbs` 提升到 `details.ui` 正好落在该保留规则内。附带注意：按 key 名的规则意味着任何工具将来若有同名 `thumbs` 数组也会被保留——属既有设计，本缺陷不改它。
- 缩略图上限量级复核（本机 Pillow 13.0.0，走生产 `image_encode.encode_bytes(max_bytes=20_000)` 再 `thumbnail_data_url`）：160×160 纯随机噪声 PNG → raw 17 098 B、data URL **21 423** 字符（> 16 000 → `AgentStateManager` 存储时被换成 `''`）；理论上限 20 000 B × 4/3 + 23 ≈ **26 691** 字符。即第 2 跳形状修好后，高熵缩略图仍会在持久化时变空（`''`）。
- 关于「卡片自身没问题」的反证：`VisionObservationCard.tsx:274` 的 `payload.ui` 来自 `agentVisionEnvelope`（`src/types/agentVision.ts:234-243`）对 `flat` 与 `flat.details` 的合并；现行坏形状里 `flat.details.ui = {thumbs:['']}`，合并后才得到 `payload.ui`；`readThumbs`（`:190-201`）用 `isInlineImage`（`:40-45`）过滤空串 → `[]` → 渲染 `▤`（`:299-309`）。与复现件用例 4 一致。
- `AgentExecutionNode` 的卡片分派门槛：`hasResult`（`AgentExecutionNode.tsx:62-64`）只要求 `result !== undefined`，`:197-198` 在 `settled && isVisionTool(name)` 时渲染 `VisionObservationCard`；因此只要工具落回 `result`，卡片必按上述输入渲染。
- 反例排除：①「BFF 丢字段」不成立——`src/app/api/agent-vision/[...path]/route.ts:152-155` 原样返回 `upstream.body`；②「缩略图没生成」不成立——`_thumbs()`（`agent_vision_router.py:268-269`）在 `/describe`（`:376`/`:383`/`:403-404`）、`/frames`（`:470-472`/`:495-499`）与 `/export-inspect`（`:653-655`）都调用 `thumbnail_data_url`，后端测试 `test_agent_vision_router.py:187-189`、`:431-432` 断言 `data["details"]["ui"]["thumbs"][0].startswith("data:image/jpeg")`；③「只是旧会话数据」不成立——新调用经 `visionAdapter` 同样恒丢 `ui`（复现件用例 1 用真实工具 + 真实后端回包形状实跑得到 `details.ui === undefined`）。

---

## 四、影响面（Impact surface）

| 缺陷 | 影响的功能 / 用户 | 范围与严重度 |
|---|---|---|
| Bug 1 思考过程 Markdown 不渲染 | 所有使用「AI 剪辑助手」的用户；每次 Agent 回合的**思考阶段**（`thinkingPhase` 产出的 `thinkingContent`，`AgentThinkingNode` 的 `isThinkingPhase=true` 分支）以及流式分析文本分支（`isThinkingPhase` 缺省）；历史会话里的思考节点重开也会重现 | 展示层缺陷，不丢数据；但模型思考正文几乎必然是 Markdown（提示词要求 bullet points），等于**每一轮**都裸显标记，严重影响可读性与产品观感 |
| Bug 2 画面审阅缩略图为空 | 所有调用 `view_image`、`review_frames` 的回合中 `VisionObservationCard` 的缩略图区（`画面审阅` 卡片）；**无论**当前在线流式还是刷新后从 `project_data` 恢复；`inspect_export` 的视觉抽检（`visual` 字段）目前无缩略图展示、亦同源丢数据；`/frames` 与 `/describe` 两条后端路径都受影响 | 用户无法「自己核对一眼」Agent 审的什么画面（spec §7.1 的设计目的直接落空）；卡片其余信息（verdict / summary / issues）仍可见，核心编辑流程不被阻断 |
| Bug 2 附带（模型可见文本混入 `details`） | 每次视觉工具调用返回给模型的结果里多出 `details.{ui:{thumbs:占位符, source_labels, model, elapsed_ms, skipped}}` 噪声；模型上下文白耗 token，并泄露卡片专用的 `model` / `elapsed_ms` 字段 | 低危（占位符不含像素、无 base64），但属于同根因的上下文污染，适配层归一化时顺手清掉 |
| Bug 2 附带（存储上限 16k） | 高纹理缩略图在持久化时被换成 `''`；首屏可能显示正常、刷新后变成 `▤` 的间歇性表现 | 取决于素材内容；对细节丰富的画面（如拼贴联系表）必然触发 |

---

## 五、候选修复方案（Candidate fixes）

### 5.1 Bug 1：思考过程 Markdown 渲染

| 方案 | 做法 | 改动面 | 风险 | 工作量 |
|---|---|---|---|---|
| **A（推荐）** 复用 `MarkdownRenderer` | 在 `AgentThinkingNode.tsx` 引入 `@/components/chat/MarkdownRenderer`，两个分支把 `{node.content}` 换成 `<MarkdownRenderer content={node.content} isUser={false} isStreaming={node.isStreaming} />`，保留流式光标；容器保留 `text-xs` 类 | 1 个生产文件 `AgentThinkingNode.tsx`；同步更新 `AgentThinkingNode.lifecycle.test.tsx` 的 `compileComponent` 模块表（当前表里没有 `@/components/chat/MarkdownRenderer`，否则 `unmapped import`） | 低：渲染器已在 `AgentResponseNode` / `CompactionDivider` 使用，含 `remark-gfm` 与流式未闭合标记清理；样式与回复一致，可能需在思考面板的窄栏里收一收段落外边距（如外层加 `[&_p]:mb-1` 或贴近现有 `text-xs` 比例） | S（约 10 行改动 + 1 个测试夹具映射 + 选中/折叠样式轻调） |
| B 手写轻量 Markdown 解析（只支持粗体 / 列表 / 行内代码） | 正则替换为 `<strong>`、`<li>`、`<code>` | 1 个生产文件 | 中：重复实现一套解析器，易与回复的完整 Markdown（表格、标题、链接、流式未闭合）漂移；无 `remark-gfm` 表格/删除线支持；以后新增语法还得再追 | M |
| C 在思考节点直接内嵌 `react-markdown` + `remark-gfm` | 自己配一套 `components` 映射 | 1 个生产文件 | 中：复制了 `MarkdownRenderer` 的流式清理逻辑（`:30-96`）和组件样式，双份真相 | M |

**选择 A**：`MarkdownRenderer` 是仓库中唯一既有的 Markdown 渲染入口（`src/components/chat/MarkdownRenderer.tsx:106-297`），回复节点已统一使用；复用它零新增依赖、带流式安全清理（思考内容是在流式 `thinking_delta` 中逐段到达的）、样式一致。

### 5.2 Bug 2：画面审阅缩略图丢失

| 方案 | 做法 | 改动面 | 风险 | 工作量 |
|---|---|---|---|---|
| **A（推荐）** 在适配层做「信封归一」 | 修改 `visionAdapter.visionResult(payload)`：取出 `const nestedDetails = payload.details`（对象）；`const ui = payload.ui ?? nestedDetails?.ui`；从 `rest` 同时剔除 `ui` 与 `details` 两个键后再 `boundModelVisible`；`details = {...visible}`；`if (ui) details.ui = boundUi(ui)`。一处改动同时修复 `view_image` / `review_frames` 的顶层 `details.ui`，并阻止后端 `details` 噪声泄露进模型可见 `content` | 1 个生产文件 `visionAdapter.ts:204-215`；需修正测试夹具：`visionTools.test.ts:157-181` 改成后端真实形状 `data.details.ui`；按需补一条断言：`result.details.ui.thumbs` 保留原 data URL、`content[0].text` 不含 `details`/`elapsed_ms`；`repro.vision.test.ts` 反转断言后迁入正式测试 | 低：只在适配层入口做一次数据形状归一，卡片与存储层的接口语义（`details.ui.thumbs` data URL）与 spec §4.7 对得上 | S（约 10 行） |
| B 后端把 `ui` 提到 `data.ui` 顶层 | 改 `agent_vision_router.py:272-275` 的 `_details` 返回与各处 `payload["details"] = _details(...)`（`:383`、`:403-404`、`:470-472`、`:495-499`、`:653-655`）改为顶层 `payload["ui"]` | 后端 router + 后端测试（`:187-189`、`:431-432`）+ spec §4.7/§7.1 文档 + 前端任何读 `details.ui` 的地方 | 中：改动契约、牵动多个调用点与测试；若漏一处（例如缓存命中路径）表现不一致；且已在客户端落库的历史消息仍是旧形状 | M |
| C 只改卡片 `VisionObservationCard` 读 `payload.details.ui` | 在 `VisionObservationCard.tsx:274` 兼容 `recordOf(payload.details).ui` | 1 个文件 | **不可行**：thumbs 在到达卡片之前已被 `boundModelVisible` 的 `compactToolResult` 换成 `[inline media omitted]`，存储时再换成 `''`；卡片拿到的已不是 data URL，改读取路径也渲染不出图片；且模型可见文本仍被 `details` 污染 | S（但无效） |
| D 改 `compactToolResult` 放行 `ui.thumbs`（除存储侧外的通用豁免） | 扩展 `compactToolResult` 在压缩阶段就识别 `details.ui.thumbs` 并保留 | `compactToolResult.ts` | 高：压缩函数是全局模型上下文/存储/回放的共同通道，放宽会扩大 base64 进模型上下文的面；模型可见文本与卡片侧本应由 `visionResult` 先分流，不应让底层压缩器承担语义 | M（不推荐） |
| **次级一并修**：对齐缩略图上限 | 将 `STORED_THUMBNAIL_CHARS`（`compactToolResult.ts:30`）从 `16_000` 提到能覆盖后端上限的值（后端 `DEFAULT_THUMBNAIL_BYTES=20_000` → data URL 最长约 26 691 字符，建议 `28_000`）；或反向把后端 `DEFAULT_THUMBNAIL_BYTES` 降到 `10_000`（data URL ≤ 13 357 字符） | 二选一：1 个常量 | 低：只是常量对齐；提高到 28k 会让 `project_data` 里每条视觉工具结果最多多存约 4×12k 字符（4 张 × 约 28k），仍在有界范围；降后端字节数则质量略降但兼容已有契约 | S |

**补充（可选后续，不阻塞本次）**：`/export-inspect` 的 `visual.details.ui` 形状归一（可复用同一适配层逻辑：`executeVisionTool` 对 `data.visual` 的 `details.ui` 也做一次归一）以及 `ExportInspectCard` 的 `VisualLine` 是否展示缩略图——用户本次报告的是「画面审阅」卡片（`view_image` / `review_frames`，标题即 i18n `agentVision.visionTitle = '画面审阅'`，`src/lib/i18n.ts:9581`），建议按最小改动原则先修 A + 上限对齐，把 `inspect_export` 视觉缩略图列为独立小项。

---

## 六、推荐修复方案（Recommended fix）

### 6.1 推荐结论

1. **Bug 1**：采用 **方案 A** —— 在 `src/components/video/components/VideoChatWindow/timeline/AgentThinkingNode.tsx` 的两个内容分支接入现有 `MarkdownRenderer`（`content={node.content} isUser={false} isStreaming={node.isStreaming}`），保留思考面板折叠结构、图标、时间戳、流式光标；同步在 `AgentThinkingNode.lifecycle.test.tsx` 的 `compileComponent` 模块表中补上 `@/components/chat/MarkdownRenderer` 的 stub（否则该测试会因 `unmapped import` 失败），并在正式测试里补一条「思考内容 Markdown 渲染出 `<strong>` / `<ul>` 等结构」的断言。
2. **Bug 2**：采用 **方案 A + 次级上限对齐** ——
   - 在 `src/lib/video-editing-agent/tools/visionAdapter.ts` 的 `visionResult()` 做信封归一：从 `payload.ui ?? payload.details.ui` 取 UI 块，把 `details` 从模型可见的 `rest` 中剔掉，再 `details.ui = boundUi(ui)`；
   - 将 `src/lib/video-editing-agent/compactToolResult.ts:30` 的 `STORED_THUMBNAIL_CHARS` 与后端缩略图上限对齐（建议 `28_000`，或改后端 `DEFAULT_THUMBNAIL_BYTES` 为 `10_000`，二者取其一即可，推荐只改一个前端常量并写注释说明换算：20 000 字节 × 4/3 + 23 前缀 ≈ 26 691 字符）；
   - 修正 `src/lib/video-editing-agent/__tests__/visionTools.test.ts:157-181` 的 mock 响应为后端真实形状 `data.details.ui`，并新增两条断言：`result.details.ui.thumbs` 含原 data URL、`result.content[0].text` 不含 `details`/`elapsed_ms`。

### 6.2 推荐理由

- **Bug 1 选 A**：`MarkdownRenderer` 是仓库唯一的 Markdown 渲染入口、已服务回复节点且自带流式未闭合标记清理；不新增依赖、不复制解析逻辑；风险限定在一个纯展示组件和它的一个 raw-source 编译测试的模块映射表里。手写轻量解析（B）会形成「回复用 react-markdown、思考用自制正则」的双份真相，迟早漂移，且无法覆盖表格/链接等 GFM 语法。
- **Bug 2 选 A**：数据在三处中唯一**应**保留像素的地方就是 `details.ui.thumbs`（spec §4.7 明确写在 `details` 里、模型可见副本由 `compactToolResult` 占位）。当前断链的源头是适配层把「顶层 `ui`」当成了约定（`visionAdapter.ts:207`），而真实上游把 `ui` 放在 `data.details.ui`（`agent_vision_router.py:272-275`，并有后端测试 `test_agent_vision_router.py:187-189` 钉死该形状）。在适配层做一次性归一：
  - 改动面最小（一个文件的一个纯函数）；
  - `view_image` 与 `review_frames` 走同一个 `executeVisionTool → visionResult` 通道，改一处两条路径同时修复；
  - 顺带把 `rest` 里的后端 `details` 剔除，消除模型可见文本里的 `elapsed_ms` / `model` / 占位符噪声，恢复 spec「`ui` 只给卡片、不进模型上下文」的设计；
  - 不触碰后端契约、不破坏后端已有测试与 spec；
  - 也不会把旧会话已持久化的坏数据问题扩大（旧数据本来就没有可用的 data URL；新调用起即刻正确）。
- **上限对齐作为次级必改项**：即使形状修好，`STORED_THUMBNAIL_CHARS=16_000` 仍会把 160 px 高纹理缩略图（data URL 可达 26 691 字符）在存储时替换为空串，出现「刚回来能看、刷新就没了」或画面一复杂就永远没有缩略图的残留症状。两个值必须同源换算，否则修复不完整。推荐只把前端常量抬到 `28_000`（`compactToolResult.test.ts` 现有用例用的是 20 000 字符的非 data URL `'x'*20000`，不受影响；补一条 `<= STORED_THUMBNAIL_CHARS` 的真实 data URL 保留用例即可）。若更在意 `project_data` 体积，也可反向把后端 `DEFAULT_THUMBNAIL_BYTES` 降到 `10_000`，两者选其一，但不要两边都改而不沟通。
- **为什么不是 B / C / D**：B 改变后端与前端共享的响应契约、牵动多个写入点与后端测试，改动面大；C 拿不到原始 data URL，改了也渲染不出图片（只治标不治本）；D 会放宽全局工具结果的模型上下文压缩边界，让 base64 有进入模型可见文本的风险，违背 spec「像素不进上下文」的第一纪律。

### 6.3 修复节点实施清单（供 Subtask #2 直接照做，本节点未改任何生产代码）

| 文件 | 改动 |
|---|---|
| `src/components/video/components/VideoChatWindow/timeline/AgentThinkingNode.tsx` | import `MarkdownRenderer`；`:74-75` 与 `:118-119` 的 `{node.content}` 替换为 `<MarkdownRenderer content={node.content} isUser={false} isStreaming={node.isStreaming} />`；保留流式光标 `|`、时间戳、折叠按钮与图标；按需去掉 `whitespace-pre-wrap` 或在容器上加紧凑 spacing 类 |
| `src/lib/video-editing-agent/tools/visionAdapter.ts` | `visionResult()`：从 `payload.ui ?? payload.details.ui` 取 ui；`rest` 剔除 `ui` 与 `details` 后 `boundModelVisible`；`details.ui = boundUi(ui)`（`boundUi` 原样复用） |
| `src/lib/video-editing-agent/compactToolResult.ts` | `STORED_THUMBNAIL_CHARS` 16_000 → 28_000（或按另一方案改后端 `image_encode.DEFAULT_THUMBNAIL_BYTES` 为 10_000），并更新注释中「≤16 000」的口径 |
| `src/lib/video-editing-agent/__tests__/visionTools.test.ts` | 响应夹具改为 `data.details.ui` 真实形状；补「缩略图保留进 `details.ui.thumbs`」「模型可见文本不含 `details`/`elapsed_ms`」断言 |
| `src/components/video/components/VideoChatWindow/timeline/__tests__/AgentThinkingNode.lifecycle.test.tsx` | `compileComponent` 模块表补 `'@/components/chat/MarkdownRenderer': { __esModule: true, default: ... }` stub（当前模块表没有它，接入后会 `unmapped import`）；补渲染结构断言 |
| `src/components/video/components/VideoChatWindow/timeline/__tests__/AgentExecutionNode.test.tsx` | 对照真实回包形状：`result` 应为 `{..., ui: {thumbs: [...]}}`（即 `visionResult` 归一后的形状），并确保卡片 `<img>` 出现；避免再次出现「夹具与真实形状不一致」的盲区 |

**不列入本次生产改动的项**：`inspect_export` 的 `visual.details.ui` 缩略图展示（见 §五补充，可另开小项）；后端 `/describe`、`/frames` 契约不动；`/export-inspect` 的卡片字段展示不动。

### 6.4 验证要点（修复完成后应满足）

- `repro.thinking.test.tsx`：`### 标题` 等原始标记不再裸露，出现 `h3` / `ul` / `strong` / `code` 结构；
- `repro.vision.test.ts`：后端真实形状 `data.details.ui.thumbs` 经 `createViewImageTool` / `createReviewFramesTool` 后 `result.details.ui.thumbs` 保留原 `data:image/jpeg;base64,...`，`result.content[0].text` 不含 `details`/`elapsed_ms`；经 `AgentStateManager` 存储后缩略图仍在（且 ≤ 28 000 字符的高纹理缩略图不被换成 `''`）；`VisionObservationCard` 渲染出 `<img>` 且 `alt` 来自 `source_labels`；
- 既有回归：`visionTools.test.ts`、`AgentExecutionNode.test.tsx`、`AgentThinkingNode.lifecycle.test.tsx`、`compactToolResult.test.ts`、`agentTimeline.noHardcodedText.test.ts` 全绿（注意 `agentTimeline.noHardcodedText.test.ts:15,32` 把 `AgentThinkingNode` 源码列入了无硬编码文案守卫，新增 import 不会触发其规则，但仍需保持该守卫为绿）。

---

## 评审结论

> 评审节点（Subtask #1）于 2026-12-18 在 HEAD `6c641fa5` 上逐条复核源码、复跑复现件与既有回归测试后给出。**本节点只修改本文件，未改任何生产代码，未 commit。**

### 一、根因证据审计结论：属实，证据链闭合

| 审计项 | 结论 | 依据（已实读 / 实跑） |
|---|---|---|
| 被引用代码确实在失败路径上 | **是**（两处） | Bug 1：`TimelineChatPanel.tsx:320` 的 `node.kind === 'thinking'` 唯一渲染点就是 `AgentThinkingNode`；`AgentStateManager.ts:374` 产出 `thinkingContent` → `timeline/utils.ts:225-235` 生成 `kind: 'thinking'` 节点。Bug 2：`AgentEventRouter.ts:282-291` 对视觉 `tool_result` 调 `updateToolStatus`，其入参来自 `agent.ts:617` 的 `event.result?.details`，即 `visionResult()` 的返回值（§3.3 已补引）。 |
| 是否存在反例 / 替代解释 | **已排除**（§3.3 列了三条反例排除） | ① BFF 无损透传（`agent-vision/[...path]/route.ts:152-155`）；② 缩略图确实生成（`_thumbs()` + 后端测试 `:187-189`/`:431-432` 断言 `data:image/jpeg`）；③ 不是「旧会话数据」——新调用经 `visionAdapter` 同样恒丢 `ui`（复现件用例 1 实跑）。另核对：项目保存路径 `normaliseProjectDataForSave`（`videoProjects.ts:262-306`）**不剥** `conversations[].messages[].toolCalls[].result`，所以形状修好后缩略图能随 `project_data` 持久化与恢复；回放侧 `messageConverter.ts:135-140` 仍不带 `keepThumbnails`，修复不会把 base64 泄露给模型。 |
| 证据是否解释观察到的症状 | **是** | Bug 1：`AgentThinkingNode.tsx:74-75` 与 `:118-119` 两处 `{node.content}` 纯文本插值 → `###`/`**`/反引号 原样显示。Bug 2：`details.ui.thumbs` 在 `visionAdapter.ts:207-210` 未被提升 → `compactToolResult.ts:66` 换占位符 → `keepThumbnails`（`:38-52`）换 `''` → `VisionObservationCard.tsx:190-201,299-309` 得 `[]` 只能画 `▤`。复现件 8/8 通过，既有回归 44/44 通过，均实跑复核。 |
| 报告中「未覆盖的同类问题」 | **属实** | 通用聊天 `MessageBubble.tsx:17-46` 的 `ThinkingPanel` 同病（不在视频剪辑助手面板）；`inspect_export` 的 `visual.details.ui` 无缩略图展示。均列为**后续项**，不纳入本次。 |

**补充证据**：§3.3 已把评审复核的补引（`AgentEventRouter` 调用点、`toMessageUpdate`、`messageConverter` 回放兜底、`normaliseProjectDataForSave`、`compileComponent.ts:52-55` 的 `unmapped import` 硬约束、Pillow 实测 21 423 字符等）写进报告，证据链可直接对照源码。

### 二、候选修复审计

**Bug 1**

- 方案 A（接入 `MarkdownRenderer`）：覆盖两个返回分支；流式经 `isStreaming` 触发 `sanitizeStreamingMarkdown`（未闭合 `**`/`` ` ``/代码围栏在思考流式期可安全渲染）；历史思考（`isStreaming=false`）原样渲染。**最小改动**为一个组件 + 一个测试夹具映射；**回归风险**低——`MarkdownRenderer` 已被 `AgentResponseNode` / `CompactionDivider` / `ChatBubbleList` 使用。**边界**：`MarkdownRenderer` 不接收 `className`，需把外层容器上的 `whitespace-pre-wrap` 去掉并保留 `text-xs`（可选加 `[&_p]:mb-1 [&_ul]:mb-1 [&_h1]:text-sm [&_h2]:text-sm [&_h3]:text-sm` 收紧间距/字号，属样式微调，不入逻辑）。`AgentThinkingNode.lifecycle.test.tsx:24-27` 的 `modules` 必须补 `'@/components/chat/MarkdownRenderer'` stub，否则 `compileComponent.ts:52-55` 直接 `unmapped import` 失败——这是**必改项**，不是可选项。
- 方案 B（手写正则）/ 方案 C（自配 `react-markdown`）：均形成「回复一套解析、思考另一套」的双份真相，GFM 表格/链接/流式清理会漂移，**否决**。

**Bug 2**

- 方案 A（`visionAdapter.visionResult` 信封归一）：一处纯函数同时覆盖 `view_image` / `review_frames`（同走 `executeVisionTool → visionResult`）；具体实现须防御三种边界输入：① `payload.ui` 存在（旧夹具/未来后端）优先；② `payload.details` 不是对象（`undefined`/数组/字符串）时安全回落到 `undefined`；③ `ui` 缺失时不写 `details.ui`（卡片走 `▤` 的失败路径不变）。同时从 `rest` 剔除 `ui` **与** `details` 两个键，才能消除 `elapsed_ms`/`model`/`[inline media omitted]` 进入模型可见 `content` 的噪声（spec §4.7 的「`ui` 只给卡片」）。**不改** `visionFailure`（它用的是 `error_details` 键，无冲突）；`boundUi` 的 `{...raw}` 展开会保留 `/frames` 的 `ui.skipped`，无需额外处理。
- 方案 B（后端把 `ui` 提为顶层 `data.ui`）：改动契约、牵动 6 个写入点、后端测试与 spec §4.7 文档，且对已落库的旧消息与旧夹具造成形状分叉，**否决**。
- 方案 C（只改卡片读 `payload.details.ui`）：thumbs 到卡片前已被抹成 `[inline media omitted]` → `''`，**无效**，**否决**。
- 方案 D（`compactToolResult` 放行 `ui.thumbs` 的通用豁免）：放宽全局模型上下文压缩边界，让 base64 有进模型可见文本的风险，**否决**。
- **次级必改项：上限对齐方向**——报告给了两个方向，评审**选定只改前端**：`compactToolResult.ts:30` 的 `STORED_THUMBNAIL_CHARS` 16_000 → **28_000**（推导：后端 `DEFAULT_THUMBNAIL_BYTES = 20_000` 字节 × 4/3 ≈ 26 667 + `data:image/jpeg;base64,` 23 字符 ≈ **26 690**，取 28 000 留余量），并同步更新 `:26` / `:30` 注释。不选「把后端 `DEFAULT_THUMBNAIL_BYTES` 降到 10_000」：那会改后端契约与视觉质量，且不在本次前端修复面内；同时改两边更不应做（两处真相）。边界：28 000 ≤ `boundUi` 的 40 000 与卡片 `isInlineImage` 的 40 000，三处口径一致；`STORED_THUMBNAIL_COUNT = 4` ≤ 卡片 `MAX_THUMBS = 4`；上限仍为每调用 ≤ 4×28 000 ≈ 112 KB 的有界值。**已知取舍**：`useProjectAutosave` 每次整包 PUT `project_data`，缩略图随对话落盘会让单项目 JSON 增大（历史视觉调用越多越大）——这是有界且已由 `keepThumbnails` 设计的，若后续体积成为问题，应另开小项改为「缩略图外置/降后端字节」，不在本次扩大修复面。

### 三、最终推荐修复（唯一方案，供修复节点照做）

1. **Bug 1 → 方案 A**：`src/components/video/components/VideoChatWindow/timeline/AgentThinkingNode.tsx`
   - 新增 `import MarkdownRenderer from '@/components/chat/MarkdownRenderer';`
   - `:74-75`（`isThinkingPhase` 分支）与 `:118-119`（默认分支）的 `{node.content}` 替换为 `<MarkdownRenderer content={node.content} isUser={false} isStreaming={node.isStreaming} />`；去掉容器上的 `whitespace-pre-wrap`，保留 `text-xs` 与现有流式光标 `|`、时间戳、折叠按钮、图标（光标样式 `.timeline-anim-cursor-blink` 是两个分支共有的测试断言点，必须保留）。
   - 测试：`AgentThinkingNode.lifecycle.test.tsx` 的 `modules` 补 `'@/components/chat/MarkdownRenderer': { __esModule: true, default: (...) => ... }` stub，并补一条「含 Markdown 的思考内容渲染出 `strong`/`ul`/`code` 等结构、不再裸露 `**` 标记」的断言。
2. **Bug 2 → 方案 A**：`src/lib/video-editing-agent/tools/visionAdapter.ts` 的 `visionResult()` 做信封归一：
   - 取 `const nestedDetails = payload.details`；仅当它是非空非数组对象时取 `nestedDetails.ui`；`const ui = payload.ui ?? nestedUi`；
   - 解构剔除 `ui` 与 `details` 两个键得到 `rest`，再做 `boundModelVisible(rest)`（模型可见 `content` 不再含 `details`/`elapsed_ms`/`model`）；
   - `details = { ...visible }`；仅当 `ui` 非空时 `details.ui = boundUi(ui)`。
3. **Bug 2 次级必改 → 前端常量对齐**：`src/lib/video-editing-agent/compactToolResult.ts:30` `STORED_THUMBNAIL_CHARS = 16_000` → `28_000`（注释写明换算来自后端 20 000 B 上限），不改后端常量。
4. **测试夹具修正**（与修复同批）：
   - `src/lib/video-editing-agent/__tests__/visionTools.test.ts:154-182` 的 mock 响应改为后端真实形状 `data.details.ui`（`ui` 嵌在 `details` 下），保留 `text` 不含 `data:image`、`details.ui.thumbs === [thumb]` 的断言，并新增「`content[0].text` 不含 `details` / `elapsed_ms`」断言；可再补一条顶层 `ui` 的向后兼容用例。
   - `src/components/video/components/VideoChatWindow/timeline/__tests__/AgentExecutionNode.test.tsx:67-85` 的 `OBSERVATION` 顶层 `ui` 与 `visionResult()` 归一后的 `details` 形状一致，**无需改夹具**；建议补一条「后端真实形状 → `createViewImageTool` → `AgentStateManager` → `VisionObservationCard` 渲染 `<img>` 且 `alt` 来自 `source_labels`」的端到端回归（即把 `repro.vision.test.ts` 断言反转为期望行为后迁入正式测试）。
   - `docs/diagnoses/agent-thinking-markdown-and-vision-thumbnails/repro.*.test.*` 是复现件，修复后按报告 §2.2 的说明反转断言并迁入正式测试集；不保留「断言缺陷行为」的用例作为回归（否则修复后必红）。
5. **明确不做（另记后续项）**：通用聊天 `MessageBubble.ThinkingPanel` 的同类 Markdown 问题；`inspect_export` 的 `visual.details.ui` 缩略图展示；`QualityReportCard.tsx:359-375` 的 `VisualLine`；后端契约与 `DEFAULT_THUMBNAIL_BYTES`。

### 四、验收判据（修复后逐条核对）

- thought 节点在 `isThinkingPhase=true/false` 两分支都把 `### 标题` / `**第一步**` / `` `search_video` `` 渲染为 `h3` / `strong` / `code` / `ul` 结构，且 `AgentThinkingNode.lifecycle.test.tsx`、`agentTimeline.noHardcodedText.test.ts` 全绿；
- 后端真实形状 `data.details.ui.thumbs` 经 `createViewImageTool` / `createReviewFramesTool` 后：`result.details.ui.thumbs` 保留原 `data:image/jpeg;base64,...`，`result.content[0].text` 不含 `details` / `elapsed_ms` / `data:image`；
- 经 `AgentStateManager.updateToolStatus` 存储后缩略图仍在，且 21 423 字符级别的高熵缩略图不再被换成 `''`；`VisionObservationCard` 渲染 `<img>`，`alt` 为 `source_labels[0]`；
- 回归全绿：`visionTools.test.ts`、`AgentExecutionNode.test.tsx`、`AgentThinkingNode.lifecycle.test.tsx`、`compactToolResult.test.ts`、`agentTimeline.noHardcodedText.test.ts`。

### 五、遗留风险（修复节点需知）

- **旧会话不可回补**：已落库的旧工具结果里缩略图在适配层就丢了（`thumbs: ['']`），修复不会追溯修复历史消息；旧会话仍显示 `▤`。这是数据形状的历史事实，不视为修复失败，但应在修复说明中告知用户「新调用生效」。
- **测试夹具仍需同源**：若下次后端再改 `details` 形状，前端单测夹具必须从「后端真实回包」取样（本缺陷的盲区正是夹具自造形状），建议在 `visionTools.test.ts` 用注释标注该夹具对照的后端源码行。
- **`keepThumbnails` 按 key 名保留**（`compactToolResult.ts:77-79`）：任何工具只要结果里有名为 `thumbs` 的数组都会被存储侧保留——既有规则，本修复不动，但若后续新增工具含同名键需注意。
