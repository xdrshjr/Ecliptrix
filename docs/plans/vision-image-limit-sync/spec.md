# view_image 图片上限与后端能力同步 — 设计规格（spec）

**Feature slug:** `vision-image-limit-sync`
**版本:** v2（按 `## 评审记录` 修订后的设计稿，供下游实现节点逐条落地）
**状态:** 设计稿 v2
**关联:** `docs/plans/agent-visual-review/spec.md` §4.4（工具签名 `images: 1..max_images_per_call`）、§5.1（`/capabilities.limits.max_images_per_call`）、§6.4（`agent_vision` 设置）
**日期:** 2026-12-16（v2 评审修订同日）

---

## 评审记录

评审对象：本文件 v1（设计节点产出）。评审维度：可行性 / 完整性 / 一致性 / 规模适当性。
核对依据：`src/lib/video-editing-agent/tools/visionTools.ts`、`backend-services/basic-service/app/routers/agent_vision_router.py:358-364`、`app/services/agent_vision/capabilities.py:73-97`、`app/models/system_settings_models.py:186-198`、`app/services/system_settings_service.py:132-165`、`app/routers/research_run_router.py`（`validate_ui_origin`）、`src/lib/server/agentHostSnapshot.ts`、`src/lib/server/researchRunClient.ts`、`src/app/api/video-editing-agent/chat/route.ts:440-472`、`vitest.config.ts`、`src/test/setup.ts`、`src/lib/video-editing-agent/__tests__/visionTools.test.ts`。

| 编号 | 严重度 | 位置 | 评审意见 | 处置 |
|---|---|---|---|---|
| P1-1 | P1 | §2.2 / §2.3-1 / §3 / §4 / §6-3 | 原方案在 `agentVisionSnapshot.ts` 与 `visionTools.ts` 各声明一份 `VISION_MAX_IMAGES_CEILING` / `VISION_DEFAULT_MAX_IMAGES`，再靠单测断言相等。这正是本缺陷的根因模式（同一上限两处维护）；而 `visionTools.ts` 早已从 `@/types/agentVision` 导入 `VisionImageRef`，该模块是纯类型/常量模块、无 `server-only`，完全可以把两个常量放在那里做单一来源。 | 已修：两个常量移入 `src/types/agentVision.ts`；`agentVisionSnapshot.ts` 与 `visionTools.ts` 均从它导入，删除“两份常量 + 互等断言”。 |
| P1-2 | P1 | §2.2 / §4 | `normalizeVisionLimits(raw)` 的入参契约含糊：后端 `/capabilities` 返回 `{success,message,data:{...}}` 信封，若实现者把整个 JSON 当 `raw`，`raw?.limits` 恒为 `undefined` → 永远回落 4，默认设置下缺陷原样复现。 | 已修：明确 `raw` 是响应信封的 `data` 节点，`agentVisionLimits()` 必须传 `asRecord(result).data`；§6 增“整信封传入 → `null`”用例锁死契约。 |
| P1-3 | P1 | §1 / §2.2 / §7 | 回落论证自相矛盾：§2.2 先写“回落 4 … 任何设置下都不会产生 400”，紧接着括号又承认设置 1–3 时仍可能超限。 | 已修：统一表述为“默认设置 4 下不会产生 400；设置 1–3 且探测失败时仍可能 400，属已接受的残余风险”；§7 同步。 |
| P1-4 | P1 | §2.3-3 / §4 | schema 改为工厂函数后，返回类型标注仍写 `AgentTool<typeof viewImageParameters>` / `type ViewImageParams = Static<typeof viewImageParameters>`；照抄会直接 type-check 失败。 | 已修：明确使用 `AgentTool<ReturnType<typeof buildViewImageParameters>>` 与 `Static<ReturnType<typeof buildViewImageParameters>>`，并写明 `createViewImageTool` 内先取 `const maxImages = resolveMaxImages(context)`。 |
| P1-5 | P1 | §2.4 / §6-2 | 错误路径测试只覆盖“context 缺 `visionLimits`”，未覆盖路由在能力探测失败时实际传入的 `visionLimits: null`（它经 `config.visionLimits ?? undefined` 才变 undefined）。 | 已修：§6 增 `visionLimits: null` → `maxItems 4` 用例，明示 `null` 与 `undefined` 同义。 |
| P2-1 | P2 | §2.4 | 引用的 `chat/route.ts` 行号 `439-445` 与实际 `440-446` 偏差 1 行（“现有 4 项 + 新增第 5 项”的结构判断本身正确）。 | 已修：行号改为 440–446。 |
| P2-2 | P2 | §6-2 | 缺少执行期边界用例：limit=6 时传 6 张应放行且不被截断；limit=1 时传 2 张应本地拒绝。 | 已修：§6-2 增这两条边界用例。 |
| P2-3 | P2 | §6-1 | 新增服务端单测未注明测试环境；同目录 `promptBudgetRatchet.test.ts` 已记录依赖链在默认 jsdom 下不稳。已核实 `vitest.config.ts` 把 `server-only` 别名到 `src/test/server-only-stub.ts`、`src/test/setup.ts` 已注入 `BACKEND_URL`，因此导入可行，但应显式声明 `node` 环境。 | 已修：§6-1 注明 `// @vitest-environment node`，并注明无需 mock 新模块。 |
| P2-4 | P2 | §2.3-4 | `maxImages=1` 时描述出现 `(1-1)`，略生硬，但字节与语义均正确。 | 保留（不为纯文案引入分支）；实现时若改写作 `1 image` 也不影响 180 B 预算。 |
| P2-5 | P2 | §2.5 / 设置面板 | `src/components/settings/AgentVisionSettingsPanel.tsx:61` 内有面板自己的默认 `max_images_per_call: 4`，与本方案不冲突，但同属“默认值多份”。 | 记录不改：属设置面板既有行为，超出本缺陷范围。 |

**可行性 / 一致性核对结论（均已对源码验证）**

- `/api/agent-vision/capabilities` 的 `validate_vision_origin(request, write=False)` 对**缺省** `Origin` 与缺省 `sec-fetch-site` 放行（`validate_ui_origin` 只在 `origin` 存在且不在白名单、或 `sec-fetch-site == 'cross-site'` 时拒绝），服务端 loopback fetch 可直接调用，与 `researchSnapshot()` 一致。
- `/capabilities` 不受能力开关限制，且视觉未配置时仍 **200**（`capabilities.vision_status()` 自行 catch `AgentVisionError`），所以快照读取不会因未配置模型而恒失败。
- `/describe` 的超限判定确在 `agent_vision_router.py:360-364`（`limit = int(settings["max_images_per_call"])`），`DescribeRequest.images` 硬上限 `max_length=6`；`_frames` / `_spot_check_observation` 确**无** `max_images_per_call` 校验（只有配额与 `count le=6`），本方案维持 `review_frames` / `inspect_export` 为 6 正确。
- `visionTools.ts` 当前只有 1 处 `MAX_IMAGES = 6`（`:26`）；既有 `visionTools.test.ts` 14 条断言中无 `maxItems: 6` 断言；`promptBudgetRatchet.test.ts` 的 L0 12 段不含 `view_image` 文案；动态描述在 1–6 下均为 145 B（≤180 B）。
- 全仓仅 `chat/route.ts:447` 一处调用 `createVideoEditingAgent`；小队成员白名单 `CREW_TOOL_ALLOWLIST` 不含视觉工具；其余 20+ 构造点均不传 `visionLimits`（字段可选）。
- 既有 `chatRoute.researchCancellation.test.ts` 在中止前不会进入 `Promise.all`，新增 `import` 不改变其断言。

---

## 1. 概述（Overview）

`view_image` 工具当前把图片数量上限写死为 6（`src/lib/video-editing-agent/tools/visionTools.ts:26` `const MAX_IMAGES = 6`），并在 schema（`maxItems: 6`、描述文案「1-6」）、执行前校验提示（「images must contain 1..6 entries」）与发送前截断（`slice(0, MAX_IMAGES)`）三处都按 6 处理。然而后端 `POST /api/agent-vision/describe` 的真实上限来自用户设置 `agent_vision.max_images_per_call`（出厂值 4，`config/agent-vision-config.yaml:11`、`AGENT_VISION_DEFAULTS`），超过即以 `invalid_argument` 返回 **400**（`agent_vision_router.py:360-364`）。也就是说，模型完全可以按工具 schema「合法」地构造 5 或 6 张图的调用，而它必然在参数校验阶段被拒绝（实测 4 ms、未等模型），白白浪费一轮模型调用。

更根本的问题不是 4 vs 6 这个数字，而是**同一个限制在两个地方各写一份**：后端已经在 `GET /api/agent-vision/capabilities` 的 `data.limits.max_images_per_call` 里公布了当前生效的限额（`capabilities.py:87`），而前端工具层从未读过它。`docs/plans/agent-visual-review/spec.md` §4.4（第 616 行）本来就写明工具签名是 `1..max_images_per_call`——当前实现是对原设计的漂移。

本次修复的目标：让 `view_image` 的 JSON schema（`maxItems` 与全部文案）、本地预检、发送体全部以「后端当前生效的 `max_images_per_call`」为准；该值由 chat 路由在每回合开始时与其它能力快照并行读取一次并注入 `ToolContext`，读不到时回落到后端出厂值 **4**（保守、不大于后端的**默认**限额）。在默认设置 4 下，模型不会再构造出必被 400 的请求；快照读得到时，用户把上限调成 1/2/3/5/6 也会即时跟随。残留情形只有「用户把设置调成 1–3 **且** 本次能力探测同时失败」，此时工具可能放行超过当前设置的数量并收到后端 400——§7 记录为已接受的残余风险。

---

## 2. 技术设计（Technical design）

### 2.1 数据流

```
用户设置 system_settings(agent_vision.max_images_per_call)
        │
        ▼
GET /api/agent-vision/capabilities  →  data.limits.max_images_per_call
        │  (服务端 loopback fetch，1.5s 超时，失败=null)
        ▼
src/lib/server/agentVisionSnapshot.ts   agentVisionLimits(): VisionLimitSnapshot | null
        │
        ▼
chat/route.ts  Promise.all([... memoryDigest, skillIndex, crewSettings, hostCapabilities, agentVisionLimits()])
        │  传入 createVideoEditingAgent({ ..., visionLimits })
        ▼
agent.ts  toolContext.visionLimits = config.visionLimits ?? undefined
        │
        ▼
visionTools.ts  maxImagesFor(context) → 构建 view_image 的 schema（maxItems / 描述文案）与执行期预检
```

每回合读取一次，不跨回合缓存：用户刚在「设置 › 视觉审阅」改完上限，下一次发送消息即生效（与 `agentHostSnapshot()` 同一条「请求即快照」纪律，见 `src/lib/server/agentHostSnapshot.ts` 文件头注释）。

### 2.2 快照读取（新增 `src/lib/server/agentVisionSnapshot.ts`）

与 `researchSnapshot()`（`src/lib/server/researchRunClient.ts` 末尾）和 `agentHostSnapshot()` 同构：

- 直接请求 `backendConfig.joinPath('/api/agent-vision/capabilities')`（**不走** Next BFF，也不带 `Origin` 头：后端 `validate_vision_origin(request, write=False)` 对**缺省** Origin 放行，对缺省 `sec-fetch-site` 也放行；与 `researchSnapshot()` 请求 `/api/web-research/capabilities` 完全一致）。
- `AbortSignal.timeout(1500)` + `cache: 'no-store'`；非 2xx、JSON 解析失败、抛异常 → 返回 `null`，绝不拖垮本回合。
- **入参契约（关键）**：`/capabilities` 返回的是 `{ success, message, data: { ... , limits: { max_images_per_call } } }` 信封。`normalizeVisionLimits(raw)` 的 `raw` 明确是**信封里的 `data` 节点**（不是整个 JSON）；`agentVisionLimits()` 必须调用 `normalizeVisionLimits(asRecord(result).data)`（与 `agentHostSnapshot()` 的 `normalizeCapabilitySnapshot(asRecord(result).data)` 同形）。若把整个信封传进去，`raw?.limits` 恒为 `undefined` → 永远回落 4，默认设置下缺陷原样复现。
- 归一化函数 `normalizeVisionLimits(raw)`：读 `raw?.limits?.max_images_per_call`；必须是有限数字，`Math.trunc` 后夹到 `[1, 6]`（后端 `AGENT_VISION_INT_RANGES["max_images_per_call"] = (1, 6)`，`system_settings_models.py:189`）；不是数字 / 缺字段 / 形状坏掉 → `null`。
- 两个常量**不在此文件声明**：`VISION_MAX_IMAGES_CEILING = 6`（后端硬天花板）与 `VISION_DEFAULT_MAX_IMAGES = 4`（后端出厂值）统一放在 `src/types/agentVision.ts`（纯类型/常量模块，无 `server-only`，`visionTools.ts` 已导入它），由 `agentVisionSnapshot.ts` 与 `visionTools.ts` 共同 import——单一来源，不重复声明、不靠“互等断言”兜底。
- 回落顺序只在工具层体现：`snapshot?.maxImagesPerCall ?? VISION_DEFAULT_MAX_IMAGES`，再夹到 `[1, 6]`。

**为什么回落是 4 而不是 6**：`null` 表示「能力未知」。若回落 6，在后端仍是出厂 4 时就会重现本次缺陷。回落 4（后端出厂值）保证：**默认设置下绝不产生 400**；用户把设置调成 5/6 时，未知快照会给一个更保守但合法的上限（≤真实限额，不会 400）；用户把设置调成 1/2/3 且探测同时失败时，工具仍可能放行超限数量并收到后端 400——这是罕见组合，下一节的本地预检在正常（快照可用）路径上已把必 400 的往返消掉，且后端 400 消息本身含 `at most N images`，模型可据此改用更少图片。

### 2.3 工具层（修改 `src/lib/video-editing-agent/tools/visionTools.ts`）

1. **常量重构**
   - 删除 `const MAX_IMAGES = 6;`。
   - `VISION_MAX_IMAGES_CEILING`（6）与 `VISION_DEFAULT_MAX_IMAGES`（4）**从 `@/types/agentVision` import**（单一来源，定义在纯类型模块，不引入 `server-only`——`visionTools.ts` 已有 `import type { VisionImageRef } from '@/types/agentVision'`，把它改为普通 import 即可）。**不在 `visionTools.ts` 重复声明**。
   - `const MAX_FRAME_COUNT = 6;`（`review_frames` 的 `count` 上限；后端 `FramesRequest.count` 是 `le=6`，**不受** `max_images_per_call` 约束，见 §2.5）。
2. **上限解析**（导出以便测试）：
   ```ts
   export function resolveMaxImages(
     context: Pick<ToolContext, 'visionLimits'>,
   ): number {
     const raw = context.visionLimits?.maxImagesPerCall;
     const value = typeof raw === 'number' && Number.isFinite(raw)
       ? Math.trunc(raw) : VISION_DEFAULT_MAX_IMAGES;
     return Math.min(Math.max(value, 1), VISION_MAX_IMAGES_CEILING);
   }
   ```
3. **schema 工厂化**：`viewImageParameters` 由常量改为函数 `buildViewImageParameters(maxImages: number)`：
   ```ts
   function buildViewImageParameters(maxImages: number) {
     return Type.Object({
       images: Type.Array(imageRefParameters, {
         minItems: 1, maxItems: maxImages,
         description: `Images to review (1-${maxImages}). Each needs a source and its id.`,
       }),
       question: /* 不变 */,
       mode: modeSchema,
       checklist: /* 不变 */,
     });
   }
   ```
   `createViewImageTool(context)` 内先取 `const maxImages = resolveMaxImages(context)`，再用它生成 schema 与类型。注意 `typeof viewImageParameters` 已不存在，类型写法必须改成 `ReturnType` 形式：
   ```ts
   export function createViewImageTool(
     context: ToolContext,
   ): AgentTool<ReturnType<typeof buildViewImageParameters>> {
     const maxImages = resolveMaxImages(context);
     const parameters = buildViewImageParameters(maxImages);
     return { /* ... */ parameters,
       execute: async (toolCallId: string,
         params: Static<ReturnType<typeof buildViewImageParameters>>) => { /* ... */ } };
   }
   ```
   `type ViewImageParams = Static<ReturnType<typeof buildViewImageParameters>>`（`ImageRefParams` 仍可从 `ViewImageParams['images'][number]` 取）。
4. **描述文案动态化**（必须 ≤180 字节，`exploreTools.ts:80` 截断口径、`visionTools.test.ts:276` 断言）：
   ```
   `Look at 1-${maxImages} images and return a TEXT observation (never the image). ` +
   'Copy storage_key verbatim from list_materials/get_timeline; never invent one.'
   ```
   `1-6` 与 `1-4` 同为单字符数字，字节数不变（145 B）；`maxImages` 取值 1..6 全为单字符，无需额外预算。
5. **执行期预检取代静默截断**（行为变更，需在 spec 与测试中明示）：
   - 现状 `params.images.slice(0, MAX_IMAGES)` 会把超限部分悄悄丢掉再发请求，模型以为 6 张都看过、其实只看 4 张——这是「假观察」。
   - 新逻辑：
     ```ts
     if (!params.images?.length) { /* 现有分支改为 `images must contain 1..${maxImages} entries` */ }
     if (params.images.length > maxImages) {
       return visionFailure(
         'invalid_argument',
         { message: `at most ${maxImages} images are allowed per call`, limit: maxImages },
         `Pass at most ${maxImages} images per call; split larger sets into separate view_image calls.`,
       );
     }
     ```
     本地返回、**不发 HTTP**（省掉一次必 400 的往返）。
   - 发送体：`images: params.images.map(ref => toImageRef(context, ref))`（去掉 `slice`）。
6. **`review_frames`**：`count` 的 `maximum` 改引用 `MAX_FRAME_COUNT`（仍为 6），描述文案「Sample 1-6 frames…」保持不变。**不**把 `count` 绑到 `max_images_per_call`：后端 `_frames` 从不校验该设置（`FramesRequest.count` 只有 pydantic `le=6`，而 `_spot_check` 同样如此），若前端擅自收紧到 4，会让用户本来能用的 5/6 帧抽帧变成被工具层拒绝——那是另一项产品决策（需同时修改后端 `/frames` 的校验与设置语义），不属本次缺陷范围。
7. **`inspect_export`**（`exportInspectTool.ts`）：`count` 上限同样维持 6，理由同上（`_spot_check_observation` 用 `body.count or settings["frame_sample_count"]`，没有 `max_images_per_call` 校验）。不动该文件。

### 2.4 注入链

- **`src/types/agentVision.ts`** 新增（与快照类型同处，对外可见）：
  ```ts
  /** `view_image` 单次可带图数的硬天花板 = 后端 `AGENT_VISION_INT_RANGES` 的上界。 */
  export const VISION_MAX_IMAGES_CEILING = 6;
  /** 后端出厂值 `max_images_per_call`；能力未知时的保守回落上限。 */
  export const VISION_DEFAULT_MAX_IMAGES = 4;

  /** `view_image` 等工具的运行时限额快照（来自 `/api/agent-vision/capabilities`）。 */
  export interface VisionLimitSnapshot {
    maxImagesPerCall: number;
  }
  ```
- **`src/lib/video-editing-agent/types.ts`**：
  - `ToolContext` 增加 `visionLimits?: VisionLimitSnapshot | null;`（注释说明缺省 undefined / null 同义 = 未知 → 工具按出厂值 4 处理；`null` 也接受，使“探测失败”的单测可以直接传 `null` 而不必 cast）。
  - `VideoEditingAgentConfig` 增加 `visionLimits?: VisionLimitSnapshot | null;`。
- **`src/lib/video-editing-agent/agent.ts`** `createVideoEditingAgent` 构造 `toolContext` 时加 `visionLimits: config.visionLimits ?? undefined,`（位置放在 `hostCapabilities` 旁）。`null`（探测失败）经此变为 `undefined`，工具层两者同义。
- **`src/app/api/video-editing-agent/chat/route.ts`**：
  - `import { agentVisionLimits } from '@/lib/server/agentVisionSnapshot';`
  - 第 440-446 行那段 `const [memoryDigest, skillIndex, crewSettings, hostCapabilities] = await Promise.all([...])` 增加第 5 项 `agentVisionLimits()`，解构变量 `visionLimits`；
  - `createVideoEditingAgent({ ..., visionLimits })`。
  - 其余构造点（20+ 个单测）全部可选，无需改动。

### 2.5 不改动的部分与理由

| 位置 | 为什么不动 |
|---|---|
| 后端 `agent_vision_router.py` `_describe` 校验、`capabilities.py` | 已是唯一真相源；`/capabilities.limits.max_images_per_call` 已存在且被 `test_capabilities_exposes_limits_and_no_secrets` 锁定 |
| `agent_vision_models.py` `DescribeRequest.images max_length=6` | 协议硬天花板，保留 |
| `exportInspectTool.ts` / `review_frames.count` | 后端不按 `max_images_per_call` 校验，见 §2.3-6 |
| `promptParts.ts` `CATEGORY_USAGE_HINTS[REVIEW_TOOLS]` | 未写数量，不需要跟着变；L0 提示词预算与 `promptBudgetRatchet.test.ts` 不受影响 |
| `backend-services/.../final-qc-and-export/SKILL.md` | 「抽 1–6 帧」指 `review_frames`，与后端 `le=6` 一致 |
| `src/lib/api/agentVision.ts` | 仅更新第 150 行 doc 注释：「看 1..6 张图」→「看 1..`limits.max_images_per_call` 张图」，无逻辑改动 |
| `docs/plans/agent-visual-review/spec.md` | 旧设计基线不改，本文件为增量方案 |

---

## 3. 文件 / 模块变更计划（File / module change plan）

| 文件 | 动作 | 意图 |
|---|---|---|
| `src/lib/server/agentVisionSnapshot.ts` | 新建 | `normalizeVisionLimits(raw)`（`raw` = 响应信封的 `data` 节点）/ `agentVisionLimits()`：1.5 s 超时读 `/api/agent-vision/capabilities`，失败返回 `null`；常量从 `@/types/agentVision` 导入，不在此声明 |
| `src/types/agentVision.ts` | 修改 | 新增 `VisionLimitSnapshot { maxImagesPerCall: number }` 与常量 `VISION_MAX_IMAGES_CEILING=6`、`VISION_DEFAULT_MAX_IMAGES=4`（单一来源，server 与工具层共同 import） |
| `src/lib/video-editing-agent/types.ts` | 修改 | `ToolContext.visionLimits?`、`VideoEditingAgentConfig.visionLimits?` |
| `src/lib/video-editing-agent/agent.ts` | 修改 | `toolContext.visionLimits = config.visionLimits ?? undefined` |
| `src/app/api/video-editing-agent/chat/route.ts` | 修改 | `Promise.all` 并行拉取 `agentVisionLimits()`，传入 `createVideoEditingAgent` |
| `src/lib/video-editing-agent/tools/visionTools.ts` | 修改 | 删除 `MAX_IMAGES=6`；从 `@/types/agentVision` 导入两个上限常量；`resolveMaxImages()`；`buildViewImageParameters(n)`（返回类型用 `ReturnType` 声明）；动态描述；超限本地 `invalid_argument` + `next_step`；去掉 `slice`；`review_frames` 用 `MAX_FRAME_COUNT=6` |
| `src/lib/api/agentVision.ts` | 修改 | 第 150 行注释口径改为 `limits.max_images_per_call` |
| `src/lib/server/__tests__/agentVisionSnapshot.test.ts` | 新建 | 快照归一化 / 夹取 / 失败降级单测（`// @vitest-environment node`，stub `fetch`） |
| `src/lib/video-editing-agent/__tests__/visionTools.test.ts` | 修改 | 新增：schema `maxItems` 与描述跟随 `visionLimits`；缺省/`null`=4；超限本地拒绝不发 HTTP；边界 6/1；全 1..6 描述 ≤180 B |
| `src/lib/video-editing-agent/__tests__/visionLimitWiring.test.ts` | 新建 | `createVideoEditingAgent({ visionLimits })` → registry 中 `view_image.parameters.properties.images.maxItems` 正确；`visionLimits: null` 回落 4；常量单来源（从 `@/types/agentVision` 导入，不再断言“两份常量相等”） |
| `docs/plans/vision-image-limit-sync/spec.md` | 新建 | 本文档 |

---

## 4. 接口设计（Interface design）

**不新增任何 REST 端点**。消费既有接口：

```
GET /api/agent-vision/capabilities
→ 200 { success: true, data: {
    vision: {...}, frames: {...}, probe: {...},
    limits: { max_images_per_call: number, ... },
    usage: {...} } }
```

`src/types/agentVision.ts` 常量（唯一定义处）：

```ts
export const VISION_MAX_IMAGES_CEILING = 6;
export const VISION_DEFAULT_MAX_IMAGES = 4;
```

`src/lib/server/agentVisionSnapshot.ts` 对外签名（常量从上面 import，不重声明）：

```ts
/** @param raw 响应信封的 `data` 节点（`{ limits: { max_images_per_call } }`），不是整个 JSON 信封。 */
export function normalizeVisionLimits(raw: unknown): VisionLimitSnapshot | null;

/** 读 /api/agent-vision/capabilities（取 `result.data` 传入 normalizeVisionLimits）；1.5 s 上限，任何失败 → null。 */
export async function agentVisionLimits(): Promise<VisionLimitSnapshot | null>;
```

`src/lib/video-editing-agent/tools/visionTools.ts` 对外（模块导出，供单测）：

```ts
export function resolveMaxImages(context: Pick<ToolContext, 'visionLimits'>): number;
export function createViewImageTool(context: ToolContext): AgentTool<...>;
```

`view_image` JSON Schema 变化（唯一对模型可见的契约变更）：

| 字段 | 旧 | 新 |
|---|---|---|
| `images.maxItems` | 6（写死） | `resolveMaxImages(context)` ∈ 1..6，默认 4 |
| `images.description` | `Images to review (1-6). Each needs a source and its id.` | `Images to review (1-${n}). Each needs a source and its id.` |
| 工具 `description` | `Look at 1-6 images …` | `Look at 1-${n} images …`（≤180 B） |
| 超限执行结果 | 静默截断后发送 | 本地返回 `{ success:false, error_code:'invalid_argument', message:'at most N images are allowed per call', limit:N, next_step:'Pass at most N images per call; split larger sets into separate view_image calls.' }`，不发 HTTP |
| 空列表结果 | `images must contain 1..6 entries` | `images must contain 1..${n} entries` |

---

## 5. 数据模型（Data model）

**无 DB 变更**（`max_images_per_call` 已存在于 `system_settings`，category=`agent_vision`，范围 1–6，默认 4）。

内存形状：

```ts
// src/types/agentVision.ts
export interface VisionLimitSnapshot {
  maxImagesPerCall: number;   // 已夹到 1..6 的整数
}

// ToolContext / VideoEditingAgentConfig 新增（可选）
visionLimits?: VisionLimitSnapshot | null;   // undefined / null = 未知 → 工具按 4 处理
```

状态归属：`visionLimits` 是**请求级不可变快照**，不写入任何 store、不进历史、不落盘；`crew/deriveMemberContext` 通过 `{ ...parent }` 继承它，但小队成员的工具白名单（`CREW_TOOL_ALLOWLIST`）不含视觉工具，无实际作用。

---

## 6. 测试与验收标准（Testing & acceptance criteria）

新增/修改的测试：

1. **`src/lib/server/__tests__/agentVisionSnapshot.test.ts`**（首行 `// @vitest-environment node`，stub 全局 `fetch`；无需 mock `server-only`/`backendConfig`——已核实 `vitest.config.ts` 把 `server-only` 别名到 `src/test/server-only-stub.ts`，`src/test/setup.ts` 已注入 `BACKEND_URL`）：
   - `normalizeVisionLimits` 的入参是**信封的 `data` 节点**：
     - `{ limits: { max_images_per_call: 4 } }` → `{ maxImagesPerCall: 4 }`；
     - `= 6` → 6；`= 99` → 6（夹取）；`= 0` → 1；非数字 / 缺 `limits` / `data=null` → `null`；
     - **整信封传进去** `{ success: true, data: { limits: { max_images_per_call: 4 } } }` → `null`（锁死入参契约，防“永远回落 4”的实现错误）；
   - `agentVisionLimits()` 端到端（stub `fetch`）：返回 `Response.json({ success: true, data: { limits: { max_images_per_call: 5 } } })` → `{ maxImagesPerCall: 5 }`；非 2xx → `null`；`fetch` 抛 `TypeError` → `null`；被 `TimeoutError` 拒绝 → `null`。
2. **`visionTools.test.ts` 新增 describe 块「image limit follows capabilities」**：
   - 缺省 context（无 `visionLimits`）：`parameters.properties.images.maxItems === 4`，`description` 含 `1-4`，工具 `description` 含 `Look at 1-4 images`；
   - **`visionLimits: null`**（路由探测失败后实际会经 `config.visionLimits ?? undefined` 变成 undefined，但直接传 `null` 的 context 也必须安全）→ `maxItems === 4`，与缺省同义；
   - `visionLimits:{maxImagesPerCall:6}` → `maxItems === 6` 且文案 `1-6`；
   - `visionLimits:{maxImagesPerCall:1}` → `maxItems === 1`；
   - 传 5 张图、limit=4：`fetch` **未被调用**，`details` 匹配 `{ success:false, error_code:'invalid_argument', limit:4 }`，`next_step` 含 `4`；
   - **边界**：limit=6 时传 6 张 → 放行（`fetch` 调用 1 次，请求体 `images.length === 6`）；limit=1 时传 2 张 → 本地拒绝且 `fetch` 未被调用；
   - 传 4 张图、limit=4：正常发 `/describe`，请求体 `images.length === 4`（验证不再 `slice` 丢图）；
   - 既有「keeps every description inside the 180-byte explore_tools budget」对 `maxImages` 1..6 逐一循环仍 ≤180 B；
   - `resolveMaxImages` 夹取：`undefined`→4、`null`→4、`NaN`→4、`7`→6、`0`→1、`3.9`→3。
3. **`visionLimitWiring.test.ts`（新建）**：`createVideoEditingAgent({..., visionLimits:{maxImagesPerCall:2}})` → `registry.getTool('view_image')!.parameters.properties.images.maxItems === 2`，`toolContext.visionLimits.maxImagesPerCall === 2`；`visionLimits` 不传时 `view_image` 的 `maxItems === 4`。**不**再断言“两份常量相等”：常量已单一来源（`@/types/agentVision`），直接断言 `VISION_MAX_IMAGES_CEILING === 6 && VISION_DEFAULT_MAX_IMAGES === 4` 即可。
4. **既有测试不得回退**：`visionTools.test.ts` 现有 14 条全部通过（它们未断言 `maxItems: 6`）；`chatRoute.researchCancellation.test.ts` 在 `Promise.all` 之前即中止，不受新 import 影响；后端 `pytest tests/test_agent_vision_router.py tests/test_agent_vision_settings.py` 保持绿。

**命令**：
- `npx vitest run src/lib/video-editing-agent/__tests__/visionTools.test.ts src/lib/video-editing-agent/__tests__/visionLimitWiring.test.ts src/lib/server/__tests__/agentVisionSnapshot.test.ts`
- `npm run type-check`
- `cd backend-services/basic-service && pytest tests/test_agent_vision_router.py -q`（回归，不改后端）

**验收标准（映射到原缺陷）**：

| ID | 验收条件 | 证据 |
|---|---|---|
| AC-1 | 默认设置 `max_images_per_call=4` 下，`view_image` 的工具 schema `images.maxItems === 4` 且描述写 `1-4`，模型无法再"合法"构造 5–6 张图 | 测试 2 缺省用例 |
| AC-2 | 用户把设置改为 6（或 1）后，下一回合工具 schema 变成 6（或 1）；上限只来自 `/capabilities` | 测试 2 的 6/1 用例 + `agentVisionSnapshot.test.ts` |
| AC-3 | 即使模型仍传出超限数组（例如不支持 schema 校验的兼容端点），工具本地返回 `invalid_argument` + 明确 `limit` 与 `next_step`，**不**向后端发必 400 的请求 | 测试 2 超限用例（`fetch` 未调用） |
| AC-4 | 合法数量（≤limit）的请求体不再被 `slice` 截断，模型询问的图片数 == 实际送审图片数 | 测试 2 的 4 张用例 |
| AC-5 | `review_frames` / `inspect_export` / 后端行为不变，`promptBudgetRatchet` 等提示词预算测试保持绿 | 全量 vitest 相关子集 + 无 L0 文案改动 |
| AC-6 | 能力探测超时/失败时回合照常进行，工具以 4 为上限降级，不会抛异常；默认设置 4 下也不会 400（用户设为 1–3 且探测失败时的 400 为已接受残余风险，见 §7） | 测试 1 的失败用例 + 测试 2 的 `visionLimits: null` / 缺省用例 |

---

## 7. 风险与缓解（Risks & mitigations）

| 风险 | 缓解 |
|---|---|
| 能力快照读取失败（后端慢/未启动）→ 回落 4。若用户实际设为 5/6，回落 4 仍 ≤ 真实限额，不会 400（只会保守地少看几张）；若用户实际设为 1/2/3 且探测同时失败，本地预检用到的是 4 → 可能放行超限数量 → 后端 400 | 罕见组合（1.5 s 内 loopback 读本地 FastAPI，与 `agentHostSnapshot` 同级；且 2/3 需用户主动调低）。超限时后端错误消息已含 `at most N images`，模型可改用更少图片；工具侧 `next_step` 引导拆分。若后续需要，可在 400 响应 `error_details` 加 `limit`——本轮不加。AC-6 的表述已按此收敛为“回落 4 为上限降级” |
| `resolveMaxImages` 与后端上限常量漂移 | 上限常量单一来源：`VISION_MAX_IMAGES_CEILING` / `VISION_DEFAULT_MAX_IMAGES` 只定义在 `@/types/agentVision`，`agentVisionSnapshot.ts` 与 `visionTools.ts` 共同 import（不再两处声明）；后端 `AGENT_VISION_INT_RANGES` 变更时只改这一处 |
| 入参契约误用（把整个 JSON 信封传给 `normalizeVisionLimits`）→ 永远回落 4，缺陷静默复现 | §2.2 写明 `raw` = `data` 节点；§6-1 增“整信封 → `null`”用例 + `agentVisionLimits()` 端到端 stub 用例（走 `result.data`），双保险 |
| 行为变更：超限从「静默截断」变「本地拒绝」 | 更诚实（模型知道哪些图没看）且不烧模型调用；测试锁定；`next_step` 给出可执行动作 |
| 每个 chat 回合多一次 HTTP 探测 | 与 `agentHostSnapshot` 并行、独立 1.5 s 上限，不串行叠加；最坏增加 0 额外延迟（其余探测通常更慢） |
| 其它构造点（20+ 单测）不传 `visionLimits` | 字段可选，缺省按 4 处理，所有既有构造点零改动；schema 从 6 变 4 属于修正，既有测试未断言 6 |
| `review_frames` 仍为 6 而 `view_image` 为 4，模型可能困惑 | 这是后端真实语义（抽帧联系表是一张图、`count` 是采样数，按帧计配额但不受单次图片上限约束）；描述保持准确即可，不在工具层伪造限制 |
| 供应商不严格按 JSON Schema 的 `maxItems` 校验 | 执行期本地预检兜底（AC-3） |

---

## 评审结论

**有条件通过**（v2 已按下方条件修订完毕，条件本身已在本文件落地，无待办阻塞）。

- **P0：0 项。**
- **P1：5 项，全部已在 v2 正文中修正**（P1-1 常量单一来源移入 `src/types/agentVision.ts`；P1-2 `normalizeVisionLimits(raw)` 入参契约定死为响应信封的 `data` 节点并加“整信封→null”测试；P1-3 回落 4 的论证统一，去掉“任何设置下都不会 400”的自相矛盾；P1-4 schema 工厂化后的 `AgentTool<ReturnType<typeof buildViewImageParameters>>` / `Static<ReturnType<...>>` 类型写法写明；P1-5 补 `visionLimits: null` 回落用例，`ToolContext.visionLimits` 同步允许 `null`）。
- **P2：5 项**，其中 P2-1（行号 440–446）、P2-2（边界 6/1 用例）、P2-3（`// @vitest-environment node`）已修，P2-4（`(1-1)` 文案）、P2-5（设置面板自带默认值 4）记录不改。
- **遗留条件（实现节点执行时必须遵守）**：
  1. 上限常量只在 `src/types/agentVision.ts` 定义一次，`agentVisionSnapshot.ts` 与 `visionTools.ts` 只 import，不得再复制常量。
  2. `agentVisionLimits()` 必须把响应信封的 `data` 节点（`asRecord(result).data`）传给 `normalizeVisionLimits`，不得传整个 JSON。
  3. `visionTools.ts` 的 `createViewImageTool` 返回类型用 `AgentTool<ReturnType<typeof buildViewImageParameters>>`，`execute` 的 `params` 用 `Static<ReturnType<typeof buildViewImageParameters>>`。
  4. 新增 `agentVisionSnapshot.test.ts` 首行加 `// @vitest-environment node`。
  5. `review_frames` / `inspect_export` 维持上限 6，不得顺带收紧到 4。
- 结论依据：可行性（`/api/agent-vision/capabilities` 对缺省 Origin 放行、未配置视觉时仍 200、`/capabilities` 不受开关限制）、一致性（与 `agentHostSnapshot` / `researchSnapshot` 同构、`src/types/agentVision.ts` 无 `server-only`、既有 vitest 配置已 stub `server-only`）、规模适当性（仅 1 个新服务端模块 + 5 处小改动，不改后端、不新增 REST 端点、不动 L0 提示词）均已对源码核实。


---

## 实施过程发现的方案缺陷

实现节点按 v2 逐条落地的过程中发现以下两点，均已按修正后的做法完成，特此记录：

1. **`@vitest-environment node` 不是可选项，而是必需项。** §6-1 只要求新增的 `agentVisionSnapshot.test.ts` 写 `// @vitest-environment node`，但 `visionTools.test.ts` 与 `visionLimitWiring.test.ts` 同样要写：本仓库默认 `environment: 'jsdom'`，而 `visionTools.ts` 的导入链会经过 `tools/index.ts` → `effectApplyReceipts.ts` 的 `import ... from 'node:crypto'`，jsdom 下 Vite 直接抛 `Error: No such built-in module: node:`，整份测试文件 0 用例全挂（改动前的基线同样挂，属环境既有问题，非本次引入）。补上首行 `// @vitest-environment node` 后 3 个文件 34 条用例全绿。
2. **npm 的 `tsc --noEmit` 有既有红项，与本次改动无关。** 全仓 type-check 的报错集中在 `docs/diagnoses/**/repro*.test.ts`（缺 `Array.prototype.at` 的 lib 目标、缺失 harness 模块）与 `src/components/skillrouter/__tests__/SkillRouterSettingsPanel.test.tsx`（`SkillRouterLastVerified.stale` 缺失），均非本次改动文件；对本次涉及文件过滤后 0 输出。§6 的 `npm run type-check` 门禁需按“无新增错误”口径理解。
