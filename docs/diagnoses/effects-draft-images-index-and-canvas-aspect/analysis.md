# 特效草稿创建/替换链路：images 缺省 index 必失败与偶数取整导致源比例误报

> 诊断节点，不写修复代码。复现用例与原始输出见本目录 `repro.test.ts`、`repro.config.ts`、`repro-output.txt`。
> 基线：分支 `feat/remotion-effects-studio`，`fed6a686`，Windows 10.0.26300 / Node v22.18.0 / Vitest 4.1.5。

## 1. 问题描述

Agent 生成特效并替换时间线原片段这条链路有两个必现失败点，分别位于两个连续环节：

1. **创建/更新特效草稿阶段：`images` 数组按工具 schema 缺省调用必然校验失败。**
   `create_effect_draft` / `update_effect_draft` 的 `images` 参数声明为
   `{ slot, materialId, index? }`（`index` 可选）。模型给 slideshow 模板
   （`slides-crossfade` / `slides-stack`，其 `images` 槽要求 2–8 张图片）绑定图片时，
   按 schema 只传 `{ slot: 'images', materialId }`，本地校验必定抛出
   `EFFECT_INVALID_ARGUMENT`，草稿根本发不出去。

2. **渲染完成后替换阶段：常见手机/相机分辨率源必然 `EFFECT_SOURCE_MISMATCH`。**
   创建草稿时画布按 `Math.floor(dim * scale / 2) * 2` 向下取偶数；渲染时后端还会按
   profile 再做一次 `int(dim * factor / 2) * 2` 向下取偶。两次偶数取整让输出画布比例
   相对源显示比例产生数像素偏差，超过 `assertEffectSourceMatches` 的
   `Math.max(1, displayWidth / asset.width)` 容差。渲染本身成功，但
   `get_effect_target` / `apply_effect` 的 `replace` 阶段必报
   `EFFECT_SOURCE_MISMATCH`，只能另存或插入，整条「生成特效并替换原片段」链路失败。

## 2. 复现步骤

### 2.1 复现用例（可直接运行）

复现用例在 `docs/diagnoses/effects-draft-images-index-and-canvas-aspect/repro.test.ts`，
独立配置 `repro.config.ts` 不接入默认回归集：

```bash
node node_modules/vitest/vitest.mjs run \
  --config docs/diagnoses/effects-draft-images-index-and-canvas-aspect/repro.config.ts \
  --environment node --reporter=verbose --no-color
```

> 说明：该 vitest 配置默认 `jsdom` 环境，而工具链路传递引入了 `node:crypto`
> （`src/lib/video-editing-agent/effectApplyReceipts.ts`），需加 `--environment node`，
> 与仓库现有 `effectsTools.test.ts` 的运行方式一致。

预期（修复后）：前两个用例转绿。当前基线实际结果（`repro-output.txt:53-54`）：
`Tests 2 failed | 1 passed (3)`，失败断言及 stdout 分别对应下面两个 bug。

> 评审注记（已实测）：修复 B1 后，**第三个用例（反向约束）的第一条断言会转红**：
> 它断言 `outputAsset(884, 1920, 1179, 2556)` 对同源目标抛 `EFFECT_SOURCE_MISMATCH`，
> 而这正是本次要放行的「1179×2556 源 → 884×1920 输出」合法配对（新容差 7.78 > 偏差 2.175）。
> 处理办法见末节「评审结论」：修复节点须把该条改为 `not.toThrow()`（保留第二条
> `1920×1080` 声明 → `884×1920` 输出仍抛错的断言作为反向约束），并同步修订用例注释。

### 2.2 Bug A：images 缺省 index

1. 构造 `ToolContext`（`projectId='p'`）并在 `context.materials` 放入两张图片：
   `{ id:'img1', type:'image', url:'/api/storage/files/img1.png' }` 和 `img2`
   （`effectsSourceRef` 只接受 `/api/storage/files/` 前缀，见
   `src/lib/video-editing-agent/tools/effectsDraftTools.ts:76-82`）。
2. mock `fetch`：`/inputs` 返回 `input-image` 资产（`asset_id`、`1080×1920`）；其余
   `/drafts` 返回带 `document` 的 `draftWire`。
3. 调用 `create_effect_draft`：

   ```json
   {
     "templateId": "slides-crossfade",
     "content": { "title": "相册" },
     "images": [
       { "slot": "images", "materialId": "img1" },
       { "slot": "images", "materialId": "img2" }
     ]
   }
   ```

4. 当前实际返回（`repro-output.txt:5`）：
   `{"success":false,"error_code":"EFFECT_INVALID_ARGUMENT"}`；
   期望返回 `success: true`。该失败发生在本地校验，草稿 HTTP 请求尚未发出。

纯代码层复现等价于：模型调用只按 schema 传 `slot` 与 `materialId`，不传可选
`index`，`bindImages` 推入的 binding 无 `index`，`validateEffectDocument` 立刻抛出。
`update_effect_draft` 走同一个 `changeDocument → bindImages → validateEffectDocument`
（`effectsDraftTools.ts:166-184`），同样必失败。

### 2.3 Bug B：偶数取整导致 EFFECT_SOURCE_MISMATCH

1. 取源显示尺寸（旋转归一化后，`probe_video` 返回的 `source["width"]/["height"]`），
   例如 iPhone 屏幕录制竖屏 `1179×2556`、横屏 `2556×1179`、照片 `3024×1964`、
   `2868×1320`。
2. 画布按 `applyCanvas` 公式（`effectsDraftTools.ts:92-99`；UI 同一公式在
   `useEffectsController.ts:439-442`）：
   `scale = min(1, 1920 / max(w, h))`；
   `width = floor(w * scale / 2) * 2`，`height = floor(h * scale / 2) * 2`。
   得 `1179×2556 → 884×1920`，`1920×884` / `1920×1246` / `1920×882` 等。
3. 渲染提交时后端 `job_service._create_snapshot` 再按 profile 上限做一次偶数取整
   （`job_service.py:265-270`）：`mp4-1080p` 上限 1920，`mp4-720p` 上限 1280，
   `actual[canvas][k] = int(actual[k] * factor / 2) * 2`。如 `1179×2556` 1080p 输出
   `884×1920`，720p 输出 `588×1280`。
4. 渲染成功后，以成品 `asset` 的 provenance（`baseVideo.displayWidth/Height` 为源
   显示宽高，`asset.width/height` 为输出实际像素，`asset_service.py:239-268`）对
   目标片段调用 `assertEffectSourceMatches`（`provenance.ts:81-95`）：
   `|asset.width / asset.height * base.displayHeight - base.displayWidth|`
   与 `max(1, base.displayWidth / asset.width)` 比较。
5. 当前实际结果（`repro-output.txt:33-34` 及下表）：`1179×2556` 1080p
   `dev=2.1750 > tol=1.3337` → 抛 `EFFECT_SOURCE_MISMATCH`。期望这些典型源可走完
   `replace` 链路。

同公式数值复现（源 w×h → 草稿画布 → 1080p/720p 实际输出）：

| 源分辨率 | 草稿画布 | 1080p 输出 | dev / 旧容差 | 720p 输出 | dev / 旧容差 |
|---|---|---|---|---|---:|---|
| 1179×2556 | 884×1920 | 884×1920 | 2.1750 / 1.3337 ❌ | 588×1280 | 4.8375 / 2.0051 ❌ |
| 2556×1179 | 1920×884 | 1920×884 | 4.7240 / 1.3313 ❌ | 1280×588 | 10.5306 / 1.9969 ❌ |
| 3024×1964 | 1920×1246 | 1920×1246 | 2.3884 / 1.5750 ❌ | 1280×830 | 4.8193 / 2.3625 ❌ |
| 2868×1320 | 1920×882 | 1920×882 | 5.4694 / 1.4937 ❌ | 1280×588 | 5.4694 / 2.2406 ❌ |

> `dev` 即断言左值绝对差，`旧容差` 即 `Math.max(1, displayWidth / asset.width)`；
> 该表与 `repro.test.ts` 中 `canvasFloorEven` / `profileFloorEven` 的公式一致。

控制组（比例精确的常见源）不会误报：`1920×1080`、`1080×1920`、`3840×2160`、
`1440×1080`、`4032×3024` 的 `dev=0`，旧容差下通过；说明问题只出在不能被偶数像素
整除的长宽比源。

## 3. 根因分析

### 3.1 Bug A 根因：`bindImages` 不按数组顺序补 `index`，而校验与后端强制 `images` 必须连续编号

证据链（全部在本地代码静态可复核）：

1. **模型可见 schema 中 `index` 是可选字段**：
   `src/lib/video-editing-agent/tools/effectsDraftTools.ts:49-50`
   ```ts
   images: z.array(strictObject({ slot: effectId, materialId: effectId,
     index: number.int().min(0).max(7).optional() })).max(8).optional(),
   ```
   规格 §9.2 也把它写成 `images?（最多 8 个 {slot,materialId,index?}）`
   （`docs/plans/remotion-effects-studio/spec.md:1086`），但 §8 又同时规定
   「images 槽位通过 `slot='images',index=0..7` 表示，index 连续且不能重复，其它槽位
   不带 index」（`spec.md:1007-1009`）。契约自身给出的模型入口是可省 index，而
   持久化文档要求必带连续 index。
2. **`bindImages` 只在模型显式给了 index 时才写入**：
   `src/lib/video-editing-agent/tools/effectsDraftTools.ts:186-199`，尤其 191-197 行：
   ```ts
   for (const image of images) {
     ...
     document.inputs.push({ slot: image.slot, assetId: asset.id, kind: 'image',
       fit: 'cover', focalX: 0.5, focalY: 0.5,
       ...(image.index === undefined ? {} : { index: image.index }) });
   }
   ```
   它没有按数组顺序为 `images` 槽生成 `0..n-1`。
   > 评审补注（已核对 `effectsDraftTools.ts:189-190`）：`bindImages` 在循环前先执行
   > `document.inputs = document.inputs.filter(input => input.kind === 'video' || (input.slot === 'base' && !slots.has('base')))`，
   > 它移除了**全部**既有图片绑定（只保留视频与本次未覆盖的 base），因此重建结果天然从 0 起编号，
   > 不存在与旧编号合并的偏移问题。自动编号必须只统计 `slot === 'images'` 的条目序号
   > （`hero`/`left`/`right` 等非 images 槽必须保持无 `index`；实测 24 个模板中没有任何模板
   > 同时含 images 与其它图片槽，但实现仍应按槽位分别处理）。
3. **校验强制 `slot==='images'` 等价于 `index !== undefined`，并要求连续 0..n-1**：
   `src/lib/effects/validation.ts:68-95`，关键条件 76-82 行：
   ```ts
   if ((binding.slot === 'images') !== (binding.index !== undefined)
     ...
     throw new EffectError('EFFECT_INVALID_ARGUMENT', 'inputs.binding');
   ```
   以及 88-93 行：
   ```ts
   if (bindings.length > slot.max || (slot.id === 'images'
     && bindings.map(item => item.index).sort().some((n, i) => n !== i))) {
     throw new EffectError('EFFECT_INVALID_ARGUMENT', `inputs.${slot.id}`);
   }
   ```
4. **校验发生在写草稿 HTTP 之前**：`changeDocument` 在 181 行 `if (changes.images) await bindImages(...)`，紧接着 182 行 `validateEffectDocument(document)`；`executeCreateDraft`（294-295 行）与 `executeUpdateDraft`（316 行）都走这里。因此抛错时 fetch 不会发往 `/drafts`。
5. **后端有同构的第二道硬门槛**：`backend-services/basic-service/app/services/effects/catalog.py:60-76`（`_validate_bindings` 对 `identifier == "images"` 要求 `sorted(index) == list(range(len(selected)))`）与 `backend-services/basic-service/app/models/effects_models.py:67-79`（`EffectBinding.require_valid_binding`，字段在 67 行：`(self.slot == "images") != (self.index is not None)` 即报错）。只改前端校验而不补 index 也无法保存。（评审复核：`normalize_document` 在 `draft_service.py:72,123` 与 `job_service.py:257` 被调用，所以 create/update/render 三处都会走到这两道后端校验，前端不补号一定被拒。）
6. **UI 侧已经自行补号，只有 Agent 的 `bindImages` 漏了**：`src/components/video/effects/useEffectsController.ts:361-371` 的 `attach` 在 369 行写
   `...(slot === 'images' ? { index: inputs.filter(i => i.slot === slot).length } : {})`。
   这解释了为什么用户在特效工作台里手动添加相册图片不会失败，而 Agent 调用必然失败。
7. **缺口为何没被现有测试拦住**：
   - `src/lib/effects/__tests__/validation.test.ts:44-59` 只测了「非法 index 被拒绝」，没有覆盖「Agent 缺省不传 index 应被补齐」。
   - `src/lib/video-editing-agent/__tests__/effectsTools.test.ts:114-133` 用的是 `image-zoom` 的 `hero` 槽（非 images 槽，本来就不带 index），因此测不到 images 槽的缺省调用。
   - 模板 `slides-crossfade` 的 `images` 槽定义为 2–8 张（`src/lib/effects/catalog.json:445-464`，`slides-stack` 同形 494-513），所以 slideshow 模板只要从 Agent 绑定图片就必踩。

补充边界：`split-horizontal` / `split-vertical`（catalog 中的 `left`/`right` 槽）和
`image-zoom` / `image-wipe` / `product-float` / `product-spotlight`（`hero` 槽）虽然
也经 `images` 数组传入绑定，但它们不属于 `images` 槽，validator 对非 images 槽要求
`index === undefined`，因此它们不传 index 本身不报错；真正必炸的是 `slot: 'images'`
的 slideshow 模板（`slides-crossfade`、`slides-stack`，以及任何显式给了非连续/重复
index 的 images 绑定）。任务描述里借用了设计稿/口语化的模板名（`split-screen`、
`product`、`image-reveal`），catalog.json 的 24 个模板中并无这三个 id（实测
`node -e` 列出全部 `id:slots` 已核对），诊断时应按实际模板 `id` 与槽位精确归因。

### 3.2 Bug B 根因：两次独立偶数向下取整使输出比例偏差超出「一像素」容差，而容差没有刻画量化误差

证据与数值推导：

1. **草稿画布向下取偶**：
   - Agent：`src/lib/video-editing-agent/tools/effectsDraftTools.ts:92-99`
     ```ts
     function applyCanvas(document, width, height) {
       const scale = Math.min(1, 1920 / Math.max(width, height));
       ...
       document.canvas = { width: Math.floor(width * scale / 2) * 2,
         height: Math.floor(height * scale / 2) * 2, fps: 30 };
     }
     ```
   - UI：`src/components/video/effects/useEffectsController.ts:439-442`
     ```ts
     if (asset) {
       const scale = Math.min(1, 1920 / Math.max(asset.width, asset.height));
       document.canvas = { width: Math.floor(asset.width * scale / 2) * 2,
         height: Math.floor(asset.height * scale / 2) * 2, fps: 30 };
     ```
   两者都把每个维度向下截断到小于 2 个源缩放后像素（`w*s - cw ∈ [0, 2)`）。
   规格允许此行为且只把容差写成「一像素」：`docs/plans/remotion-effects-studio/spec.md:600-601`（「按比例缩小且向下取偶数」）、`spec.md:859-861`（「画布保持源显示比例（偶数像素量化容差一像素）」）。
2. **profile 缩放在后端再做一次向下取偶**：
   `backend-services/basic-service/app/services/effects/job_service.py:265-270`
   ```python
   actual = copy.deepcopy(document)
   limit = 1280 if payload.output.profile == "mp4-720p" else 1920
   factor = min(1, limit / max(actual["canvas"]["width"], actual["canvas"]["height"]))
   for key in ("width", "height"):
       actual["canvas"][key] = int(actual["canvas"][key] * factor / 2) * 2
   ```
   即使草稿画布取整后比例尚可，720p 会再引入一次每维 <2 像素的向下截断（1080p 时 `factor=1` 且画布本就是偶数，此次不改变尺寸）。
3. **provenance 中记录的是源显示尺寸，而 `assertEffectSourceMatches` 用一像素容差核对比例**：
   - 后端写入：`backend-services/basic-service/app/services/effects/asset_service.py:252-260`
     ```python
     provenance["base_video"] = {
         ..., "display_width": source["width"],
         "display_height": source["height"]}
     ```
     （`source` 来自 job snapshot 的 inputs，经 `probe_video` 旋转归一化，见 `asset_service.py:95-122, 145-153`。）
   - 断言：`src/lib/effects/provenance.ts:81-95`，91-92 行：
     ```ts
     || Math.abs(asset.width / asset.height * base.displayHeight
       - base.displayWidth) > Math.max(1, base.displayWidth / asset.width)) {
       throw new EffectError('EFFECT_SOURCE_MISMATCH');
     }
     ```
   左值是「按实际输出宽高比、在源高下折算出的宽度」与源显示宽度的差（单位：源像素）。旧容差 `max(1, w/aw)` 等价于假设输出宽最多偏 1 个输出像素；但两次 floor-even 叠加后，宽/高各自最多可偏近 2 源缩放像素 + 2 输出像素，映射回源宽度可达约 `4*(w+h)/ah` 源像素，远大于旧的 `~1`。对 `1179×2556 → 884×1920`：`|884/1920*2556 - 1179| = 2.175`，旧容差仅 `1179/884 = 1.334`，必抛。
4. **断言在多处触发，导致 replace 链路整条断开**：
   - `get_effect_target`：`src/lib/video-editing-agent/tools/effectsApplyTool.ts:52-55`；
   - `apply_effect` replace：`effectsApplyTool.ts:65-74`；
   - 前端 Agent bridge 的 `prepareTarget`：`src/components/video/effects/effectsAgentBridge.ts:65-68`；
   - 时间线 replace 规划 `replaceItem`：`src/components/video/effects/effectsTimeline.ts:41-52`（52 行）；
   - 渲染成功后的草稿目标登记：`src/lib/video-editing-agent/tools/effectsJobTools.ts:124-131`（捕获 `EFFECT_SOURCE_MISMATCH` 后静默不登记，后续无可用 `outputs` 目标）。
   注意 `insert` 模式不调用 `assertEffectSourceMatches`（`effectsApplyTool.ts:65-75` 只在 replace 分支校验），所以故障表现是「能生成、能插入，唯独替换原片段必失败」。
5. **反证：仅把 floor 改成 round-nearest 也不够，证明不是简单取整方向问题而是容差模型缺量化项**：
   同公式扫描 `64..4000` 网格（步长 37/41，profile 1920 与 1280 共 20 758 组）：
   - 当前 `floor-even` + 旧容差：失败 **12 288 / 20 758**；
   - `round-even` + 旧容差：复核实测同一 `20 758` 组网格失败 **7 187 / 20 758**
     （评审节点用同公式复跑得到；原报告写的 `2 869 / 10 050` 使用的是另一组更小网格，
     方向一致但口径不可比，此处更正为同口径数值；典型源中 `3024×1964`、`2868×1320`
     720p 等仍失败）；
   - `floor-even` + 推导上界 `4*(w+h)/ah`：失败 **0 / 20 758**（评审节点复跑确认）。
   因此即使改取整方向，第二级 profile 量化仍会超出一像素容差；必须显式把「偶数像素量化」计入容差（或引入最优偶尺寸搜索，见候选方案）。
6. **正确比例仍会被拒绝的数值已由测试输出固定**（`repro-output.txt`）：
   `1179x2556 canvas=884x1920 mp4-1080p=884x1920 dev=2.1750 tol=1.3337 => MISMATCH`。

## 4. 影响面

### Bug A（Agent images 缺省 index）

- 所有通过 Agent `create_effect_draft` / `update_effect_draft` 向 `slot: 'images'` 绑定图片的调用：
  `slides-crossfade`、`slides-stack`（`src/lib/effects/catalog.json:445-464, 494-513`）；
  只要不显式给 `index`（schema 的默认/常规用法）就 100% 返回 `EFFECT_INVALID_ARGUMENT`。
- 显式给了 `index` 但非 0 起连续、重复、或跨 `slot` 混排的调用也会 100% 被同一条校验拒绝。
- 其他槽位（`base`、`hero`、`left`、`right`）不受此 bug 影响（其合法形态本来就禁止 `index`），但由于 schema 把 `images` 数组作为统一入口，Agent 侧「传了 images 却被拒」的体验面覆盖了全部图片类特效模板。
- 后续环节（渲染、替换）无影响，因为草稿来不及保存。UI 手动上传绑定因 `useEffectsController.ts:369` 会自增 index，不受影响。

### Bug B（偶数量化导致 replace 误报）

- 任意在两步偶数取整后比例偏差超过 `max(1, width / asset.width)` 的源视频，主要命中：
  - iPhone 屏幕录制：`1179×2556`、`2556×1179`（及 720/1080p 下同类竖屏）；
  - 手机照片/图片转视频：`3024×1964`、`2868×1320`、`2796×1290`（1080p 与 720p 均失败；
    复核实测 2796×1290 → 1920×884 dev 5.81 > 1.46，720p → 1280×588 dev 12.16 > 2.18）、
    `2532×1170`（1080p 不失败，720p → 1280×590 dev 6.31 > 1.98 失败）等；
  - 任意长宽比不能被偶数像素整除（尺寸为奇数或约分后比例不能落在偶尺寸上）的源。
- 两端受影响：
  - Agent 链路：`create_effect_draft(sourceClipId/sourceMaterialId)` → `render_effect` → `get_effect_target` / `apply_effect(mode:'replace')` 必失败（`get_effect_target` 就已在 `effectsApplyTool.ts:54` 抛错，甚至到不了 apply）；
  - 特效工作台 UI：`prepareEntry` 用同一 floor-even 公式（`useEffectsController.ts:441-442`），渲染后替换同样触发 `assertEffectSourceMatches`（`effectsTimeline.ts:52` / `effectsAgentBridge.ts:68`）。
- 可用的兜底路径仅「插入新轨」（`mode:'insert'`）或另存不使用 replace；对「给原片段套特效并替换原片段」的核心用户目标等于不可用。
- 所有现有正确源（1920×1080、3840×2160、1080×1920、1440×1080、4032×3024 等）不受影响，因此普通测试与日常 16:9/9:16 素材未暴露。

## 5. 候选修复方案（对比表）

### Bug A

| 方案 | 改动位置与做法 | 侵入性 | 风险 | 工作量 |
|---|---|---|---|---|
| **A1（推荐）** 在 `bindImages` 内按 `images` 槽的出现顺序自动编号 `0..n-1`，忽略/校验显式冲突 index | 仅 `src/lib/video-editing-agent/tools/effectsDraftTools.ts:186-199`；可加小型纯函数/测试 | 低（单文件） | 低：与 UI `useEffectsController.ts:369` 的既有约定及 `spec.md:1007-1009` 一致；不改持久化结构、不改后端 | 小 |
| A2. 放宽校验：`images` 槽 `index` 可省，渲染/组合层按数组顺序稳定排序 | `src/lib/effects/validation.ts:76-82, 88-93` + `effects_models.py:67-74` + `catalog.py:74-76` + 文档与所有组合 `Slideshow.tsx:8-9` | 中高（前后端契约同时改） | 中高：历史草稿/已存文档与后端校验双写不同步可能出现「前端能存、后端拒」；违反现有 spec 的持久化契约 | 中 |
| A3. 只在工具 schema 层把 `index` 设为输入必填（让模型必须传） | `effectsDraftTools.ts:49-50` 与工具描述 | 低 | 不满足验收：模型仍会按旧习惯/弱模型漏传；要求的是缺省调用成功，而不是逼模型补字段 | 小 |
| A4. 在 zod schema 用 transform/preprocess 为 `images` 数组自动补 index | `effectsDraftTools.ts` schema | 中 | 中：**评审实测（zod 4.6.7）**：`.transform()` 会让 `z.toJSONSchema(..., {target:'draft-7'})` 抛 `Transforms cannot be represented in JSON Schema`，直接打断 `makeEffectTool`（`effectsCatalogTools.ts:255`）的工具注册，**不可用**；`.preprocess()` 可以生成 schema 但会在 parse 时对任何对象数组无条件重编号，干扰 recovery 体 `document.inputs` 的冻结语义，且仍需约束只能给 `images` 槽编号 | 小中 |

### Bug B

| 方案 | 改动位置与做法 | 侵入性 | 风险 | 工作量 |
|---|---|---|---|---|
| **B1（推荐）** 在 `assertEffectSourceMatches` 把比例容差改为偶数像素量化上界 `Math.max(1, 4 * (displayWidth + displayHeight) / asset.height)`（可加纯函数与注释推导） | 仅 `src/lib/effects/provenance.ts:91-92`（可加测试）；同步更新 `spec.md:859-861` 措辞 | 低（单文件单条件） | 低：不改画布、不改渲染尺寸、不改任何已存草稿；上界由推导得出，网格 20 758 组无误报，且互斥比例对立样本仍全部拒绝（如源 1920×1080 输出 1080×1920 差 1312.5 px/容差 6.25；源 1179×2556 输出 1080×1920 差 258.8 px/容差 7.78） | 小 |
| B2. 取整改为最接近偶数（round-nearest-even 或搜索最优偶尺寸），三端同步 `effectsDraftTools.ts:97-98`、`useEffectsController.ts:441-442`、`job_service.py:269-270` | 3 个文件跨 TS/Python，已存草稿画布尺寸会与旧值不同（新分辨率 1–2 px 变化） | 中 | 中：仍只能减少而不能消除量化误差（同一 20 758 组网格 + 旧容差仍 7 187 组失败），还必须同时放宽容差；且会改变已有渲染快照、golden 输出与 UI 测试 | 中 |
| B3. 画布构造时搜索使 `|cw/ch - w/h|` 最小的相邻偶尺寸，并在 backend profile 缩放做同样最优取偶 | `effectsDraftTools.ts`、`useEffectsController.ts`、`job_service.py` 三处算法 + 兼容旧文档 | 中高 | 中高：可把比例误差压到偶像素最小误差，但仍受输出必须偶数约束（如 720p 最大 1280×720 偶点逼近），且需要处理 1080p/720p 两种量化，需更复杂的确定性规则和大量跨端测试；对已有草稿不回溯 | 大 |
| B4. 放开画布偶数像素限制（允许奇数宽高） | `effects_models.py:31-35`、`validation.ts:24` | 高 | 不可行：输出 H.264 yuv420p 编码要求偶数宽高，`recovery.validate_output` 与渲染链路都依赖偶数，不能取消 | — |

## 6. 推荐修复与依据

### 6.1 Bug A 推荐 A1：`bindImages` 按数组顺序自动补连续 `index`

推荐在 `src/lib/video-editing-agent/tools/effectsDraftTools.ts:186-199` 的 `bindImages`
中，对 `slot === 'images'` 的每一项按数组内出现序号生成 `index`（`0` 起），并保留
非 images 槽不带 index 的现状：

- 与 UI 既有实现完全同构：`src/components/video/effects/useEffectsController.ts:361-371`
  的 `attach` 在 369 行就是按当前 `images` 槽数量自增，且注释明确说明
  `Preserve selection order, including the order of slideshow images.`；
- 与持久化契约 `docs/plans/remotion-effects-studio/spec.md:1007-1009`（images 连续、
  其它槽禁止 index）一致，不放松任何后端校验，也不改文档结构；
- 修改面仅一个函数，天然同时覆盖 `create_effect_draft` 与 `update_effect_draft`
  （两者都经 `changeDocument` 181 行调用），且能保证 `validateEffectDocument`
  （182 行）与后续 backend `normalize_document` 都通过；
- 对显式 `index` 的建议：由于数组顺序就是相册顺序，建议「始终按数组顺序重新编号」，
  或在实现中保留「显式 index 必须与本项在 images 槽中的序号相等，否则抛
  `EFFECT_INVALID_ARGUMENT`」的严格校验，避免模型用显式 index 打乱顺序造成预览与数组
  语义分叉。推荐前者（归一化），因为验收要求是「按数组顺序自动补齐连续 index，
  使缺省调用可通过校验」，且避免额外拒绝弱模型给出的冗余 index；
- 必补回归测试：在 `src/lib/video-editing-agent/__tests__/effectsTools.test.ts` 加
  `slides-crossfade` 仅传 `[{slot:'images',materialId:'img1'},{slot:'images',materialId:'img2'}]`
  的用例，断言成功且写入 document 的 inputs 依次 `index:0` / `index:1`；同时保留
  `validation.test.ts:55-58` 对显式非法 index 的拒绝测试不受影响。

### 6.2 Bug B 推荐 B1：`assertEffectSourceMatches` 使用偶数像素量化上界

推荐仅在 `src/lib/effects/provenance.ts:91-92` 把比例容差从
`Math.max(1, base.displayWidth / asset.width)` 改为显式刻画两次偶数取整误差的上界：

```
Math.max(1, 4 * (base.displayWidth + base.displayHeight) / asset.height)
```

依据：

1. **误差来源可推导**：草稿画布每维向下取偶误差 `< 2` 个源缩放像素
   （`effectsDraftTools.ts:97-98`、`useEffectsController.ts:441-442`）；profile 再
   缩放时 `job_service.py:269-270` 每维向下取偶误差 `< 2` 个输出像素。两次叠加后
   输出宽高比相对源显示比例的偏差**严格上界**为 `4*(w+h)/ah` 源像素（推导见末节
   「评审结论」1.2）；旧容差 `max(1, w/aw)` 只覆盖了一个输出像素，无法覆盖量化误差。
2. **不改变任何实际渲染/画布/草稿数据**：已有草稿、已渲染 asset、历史 provenance
   全部不变，只修正「来源比例核对」这一道本地前置断言，风险严格限制在替换判断。
3. **数值验证通过**：
   - 20 758 组源尺寸网格（64..4000，步长 37/41，1080p+720p 两 profile）当前公式
     失败 12 288 组，新上界失败 0 组；
   - 四组典型问题源全部通过（评审节点按 `4*(w+h)/ah` 复跑更正数值；原报告所列
     6.66/9.99/12.90/19.38/11.28/16.94/14.50/21.75 与公式不符，系笔误）：
     - `1179×2556` 1080p dev 2.1750 / 上界 7.7813；720p dev 4.8375 / 上界 11.6719；
     - `2556×1179` 1080p dev 4.7240 / 上界 16.9005；720p dev 10.5306 / 上界 25.4082；
     - `3024×1964` 1080p dev 2.3884 / 上界 16.0128；720p dev 4.8193 / 上界 24.0386；
     - `2868×1320` 1080p dev 5.4694 / 上界 18.9932；720p dev 5.4694 / 上界 28.4898；
     - 结论不变：8 组典型问题的 dev 均小于对应新上界（最紧的两组是 `1179×2556` 720p
       与 `2556×1179` 1080p，余量仍达 2.41×），全部放行；
   - 仍拒绝真实比例不符：`1920×1080` 声明配 `884×1920` 输出的用例 dev 1422.75 /
     上界 6.25 继续抛 `EFFECT_SOURCE_MISMATCH`（该用例即 `repro.test.ts` 第三条
     断言的第二段；其第一段「`1179×2556` 源 → `884×1920` 输出」属合法配对，
     B1 修复后须改为不抛错，详见末节「评审结论」）。16:9↔9:16 差 1312.5 / 6.25、
     4:3↔16:9 差 224.21 / 8.09、1179×2556↔1080×1920 差 258.75 / 7.78、
     1179×2556↔1920×1080 差 3365 / 13.83，全部远大于新容差，不会漏放。
4. **规格同步**：把 `docs/plans/remotion-effects-studio/spec.md:859-861` 的
   「偶数像素量化容差一像素」更新为上述量化上界公式（或引用 `provenance.ts` 常量），
   并给 `src/lib/effects/__tests__/provenance.test.ts` 增加：
   - 1179×2556 → 884×1920（1080p 与 720p 588×1280）不抛错；
   - 3024×1964 / 2868×1320 同理；
   - 真实比例不符（如 16:9 vs 9:16）仍抛 `EFFECT_SOURCE_MISMATCH`。
5. **为何不选 B2/B3**：改取整方向或搜索最优偶尺寸都要同时改前端两处 + 后端一处、
   影响已存草稿和渲染快照/golden 测试，而且 round-nearest 单独使用仍会被第二级量化
   打穿（同一 20 758 组网格 + 旧容差仍 7 187 组失败），最终仍要放宽容差；因此先做最小、
   可证明且不改变产物尺寸的 B1 是最高性价比修复。若未来希望把容差再收紧，可在 B1 基础上
   把三端统一到「最优偶尺寸 + 更紧容差」作为后续优化项，而不是当前必需。

### 6.3 验收对照

- 模型按 schema 缺省传 `images: [{slot:'images', materialId}]` 即可成功
  `create_effect_draft` / `update_effect_draft`，document.inputs 的 images 绑定为连续
  `index: 0..n-1`（对应复现用例 Bug A 转绿）。
- 上述典型分辨率源（1179×2556、2556×1179、3024×1964、2868×1320）在 1080p / 720p
  下走完 `get_effect_target` → `apply_effect(replace)` 不再报
  `EFFECT_SOURCE_MISMATCH`，且真正不同比例的源仍被拒绝（对应复现用例 Bug B 转绿）。

## 7. 复现证据文件

| 文件 | 作用 |
|---|---|
| `repro.test.ts` | 3 个 Vitest 用例：Bug A（slides-crossfade 缺省 index）期望成功当前失败；Bug B（8 组尺寸 × 2 profile）期望通过当前失败；第三用例当前通过，锁定「真实比例不符仍必须拒绝」的反向约束。**评审注记**：B1 修复后该用例第一段断言（1179×2556 源 → 884×1920 输出应抛错）会转红，因为这是合法配对，修复节点须把它改为不抛错（见「评审结论」§1.3 第 1 条、§4 第 3 条） |
| `repro.config.ts` | 独立 Vitest 配置，仅收录本目录 `*.test.ts`，不进入默认回归集 |
| `repro-output.txt` | 基线运行原始输出：`Tests 2 failed \| 1 passed (3)`，含 Bug A 返回 `{"success":false,"error_code":"EFFECT_INVALID_ARGUMENT"}` 与 Bug B `1179x2556 ... dev=2.1750 tol=1.3337 => MISMATCH` |

---

## 评审结论

> 本节由评审节点追加。只改本文件，不改应用代码；修复留给下一节点。

### 1. 证据链复核

#### 1.1 Bug A（images 缺省 index）

已独立复核、**全部成立**：

- 引用代码确实在失败路径上被执行：`changeDocument`（`effectsDraftTools.ts:181`）在
  `validateEffectDocument`（182 行）之前调用 `bindImages`；复现用例实测返回
  `{"success":false,"error_code":"EFFECT_INVALID_ARGUMENT"}`（`repro-output.txt:5`），
  且 fetch 未发往 `/drafts`。`create_effect_draft`（294-295）与 `update_effect_draft`
  （316）共用该路径。
- 第二道后端门槛真实存在：`catalog.py:60-76` 与 `effects_models.py:67-79`；且
  `normalize_document` 在 `draft_service.py:72,123` 与 `job_service.py:257` 被调用，
  create / update / render 三处都会走到。
- 归因准确：真正必炸的是 `slot === 'images'`（`slides-crossfade` / `slides-stack`）；
  其它图片槽（`hero`、`left`、`right`）本就不带 index。任务描述中的模板名
  `split-screen` / `product` / `image-reveal` 在 `catalog.json` 的 24 个模板中不存在
  （实为 `split-horizontal` / `split-vertical`、`product-float` / `product-spotlight`、
  `image-zoom` / `image-wipe`），已于 §3.1 补正。
- 已补入的边界事实：`bindImages` 循环前会先 `filter` 掉**全部**既有图片绑定
  （`effectsDraftTools.ts:189-190`），因此自动编号从 0 起重建即可，不存在与旧编号
  合并、偏移或重复的问题；实现时只能给 `slot === 'images'` 的条目编号（当前没有模板
  同时含 `images` 与其它图片槽，但不能依赖这一点）。
- 缺口为何没被现有测试拦住（`validation.test.ts` 只测显式非法 index、
  `effectsTools.test.ts` 只测 `hero` 槽）也已复核属实。

#### 1.2 Bug B（偶数取整 → EFFECT_SOURCE_MISMATCH）

已独立复核、**成立**，并补齐了原报告缺失的推导：

- 三处公式均与源码逐字一致：`applyCanvas`（`effectsDraftTools.ts:92-99`，UI 同公式
  `useEffectsController.ts:441-442`）、profile 取偶（`job_service.py:265-270`）、
  断言（`provenance.ts:91-92`）。`asset_service.py:252-260` 的 `display_width/height`
  取自 `probe_video` 旋转归一化后的源尺寸，`asset.width/height` 取自 `validate_output`
  对成品的实际探测（`recovery.py:120-129,172-179`），两者可直接比较。
- **严格上界推导**（原报告只给了「约为」，评审补齐）：设源显示宽高 `w,h`，画布
  缩放 `s = min(1, 1920/max(w,h))`，`cw = w·s − a`、`ch = h·s − b`（`0 ≤ a,b < 2`）；
  profile 缩放 `f = min(1, limit/max(cw,ch))`，`aw = cw·f − c`、`ah = ch·f − d`
  （`0 ≤ c,d < 2`）。则
  `|aw/ah·h − w| = |f·(b·w − a·h) + (w·d − c·h)| / ah < 2(w+h)(f+1)/ah ≤ 4(w+h)/ah`。
  所以 `Math.max(1, 4·(w+h)/ah)` 是覆盖两次取偶偏差的**严格上界**，不是经验系数。
- 反证「只改取整方向不够」成立：评审节点在同一 20 758 组网格上复跑得到
  `floor-even + 旧容差` 失败 12 288 组、`round-even + 旧容差` 失败 **7 187** 组
  （原报告写的 2 869/10 050 是另一组更小网格，方向一致但不可比，已更正）、
  `floor-even + 新上界` 失败 **0** 组。
- 典型源数值已逐一复跑确认：`1179×2556`、`2556×1179`、`3024×1964`、`2868×1320`
  的 dev 分别为 2.175/4.838、4.724/10.531、2.388/4.819、5.469/5.469（1080p/720p），
  旧容差下全部 MISMATCH，新上界下全部放行（最紧余量 2.41×）。原报告所列
  6.66/9.99/12.90/19.38/11.28/16.94/14.50/21.75 与公式不符，已按复跑值更正。
- 影响面已补正：`2532×1170` 在 1080p 下**不**失败（dev 0.799 < 1.320），只有 720p
  失败；`2796×1290` 两个 profile 都失败。
- 评审的补充扫描（不是原报告的方法）：穷举 `64..1000` 全部 1 755 938 组有效
  `(源, profile)` 组合，旧容差失败 314 540 组、新上界失败 **0** 组，最大
  `dev/上界 = 0.235`；对 64..4000 网格（步长 7/11，395 861 组合）最大 0.70；
  对 16 384 上限随机 578 462 组最大 0.61。结论：`4*(w+h)/ah` 稳定成立。

#### 1.3 评审发现的其它问题（已就地修正）

1. **复现用例第 3 个用例的第一条断言，在 B1 修复后会转红**（重要）：
   `repro.test.ts:124-127` 断言 `outputAsset(884, 1920, 1179, 2556)` 必抛
   `EFFECT_SOURCE_MISMATCH`，可这正是本次要放行的合法配对（dev 2.175 < 新上界 7.78）。
   修复节点必须把它改成 `expect(() => assertEffectSourceMatches(asset, target))
   .not.toThrow()`，并保留第二条（`1920×1080` 声明配 `884×1920` 输出，dev 1422.75 >
   6.25）继续抛错。否则「修好 Bug B 会把回归用例打红」。
2. **方案 A4 的 `.transform()` 实测不可用**：zod 4.6.7 下
   `z.toJSONSchema(schema, { target: 'draft-7' })` 对含 `.transform()` 的 schema 直接抛
   `Transforms cannot be represented in JSON Schema`，而 `makeEffectTool`
   （`effectsCatalogTools.ts:255`）在注册期就调用它——整组 effects 工具会注册失败。
   `.preprocess()` 虽能生成 schema，但会对任何对象数组无条件重编号，干扰 recovery
   体 `document.inputs` 的冻结语义，且仍要限制只给 `images` 槽编号。已把这条写进
   A4 的风险列。
3. §2.2 中 mock 的 `/inputs` 尺寸写成了「640×360 等」，实际 `repro.test.ts:45-46`
   返回 `1080×1920`，已更正。

### 2. 反例 / 替代解释审计

- **Bug B 是否有其它解释？** 检查过「源带旋转标签导致宽高颠倒」「`asset` 宽高取自
  画布而非探测值」「`displayWidth` 取自草稿现值」三条可能：(a) `probe_video`
  （`asset_service.py:104-110`）对输入与输出都会按 rotation 归一化，不会颠倒；
  (b) `recovery.py:178` 的 `width=probe["width"]` 就是成品实际像素；(c) provenance
  由 `job.request_json["render_snapshot"]` 推导（`asset_service.py:239-260`），不读
  草稿现值。三条都不成立，取整量化是唯一解释。
- **Bug A 是否有其它解释？** `strictObject` 会拒绝未知字段、zod schema 的 `index`
  是 `.optional()`，不是最外层 zod 先拒；实测 `result.details.error_code =
  EFFECT_INVALID_ARGUMENT` 且 fetch 未调用，排除了后端 422 与网络原因。
- **新上界是否放水太多？** 做了错误比例对立扫描（20 万组随机源对，比例差 > 0.5%）：
  B1 仍放行 343 组，全部是极端长宽比（如 `3904×672` 对 `2944×512`、`1952×128`
  对 `3360×224`），最大相对比例差 2.1%。原因是 `4*(w+h)/ah` 在窄边极小时按 `w`
  线性放大。评估过收紧方式：加 5% `w` 上限会在 64..4000 网格上误杀 39 组真实源
  （`cap=min(bound, 0.05w)` 实测失败 39/394 776），加 2% 上限误杀更多。
  由于真正的来源身份由 `sourceSha256`、`trimStartFrame`、`sourceFrameCount`、
  `durationFrames` 四道精确相等先行把关，比例判断只是防「张冠李戴到另一条同源
  但比例不同的视频」，这个残余放行面可接受，**不建议**在此基础上再加相对上限
  （引入新误杀，且超出最小修复）。

### 3. 候选方案审计

| 方案 | 边界覆盖 | 是否最小 | 回归风险 | 结论 |
|---|---|---|---|---|
| **A1** `bindImages` 按数组顺序重编号 `images` 槽 | 覆盖缺省、显式冲突 index（按顺序归一化）、`update_effect_draft` 同路径、recovery 路径（冻结 document 已合法，`parseEffectDraftRecovery` 会复验）；无并发/异步分支 | 是：只改 `bindImages` 一个函数 | 低：不改持久化结构、后端、UI；与 UI `useEffectsController.ts:369` 与 `spec.md:1007-1009` 一致。需注意只给 `slot==='images'` 编号，其它槽保持无 index | **采用** |
| A2 放宽校验 | 改 4 处前后端契约 + `Slideshow.tsx` | 否 | 高：历史草稿不符新契约、后端同构校验可能漏改 | 不采用 |
| A3 schema 把 index 设为必填 | 不满足验收（缺省调用必须成功） | — | — | 不采用 |
| A4 zod transform/preprocess | 实测 `.transform()` 直接打断 `z.toJSONSchema`；`.preprocess()` 干扰 recovery 体 | 否 | 中高 | 不采用 |
| **B1** `assertEffectSourceMatches` 容差改 `Math.max(1, 4*(w+h)/ah)` | 覆盖 1080p/720p 两 profile、所有满足 `minSide·s ≥ 64` 的源（穷举 1.76M 组 + 随机 16384 上限 578k 组 0 误杀）；错误比例仍 100% 拒绝（见 §1.2/§2） | 是：一行常量替换（可提为命名纯函数加注释） | 低：不改画布/渲染/草稿/已有 asset；只影响 replace 的本地前置断言。已知残余：极端长宽比下相对容差可达 12%，已在 §2 评估为可接受（hash/trim/时长四道精确相等仍把关） | **采用** |
| B2/B3 改取整方向或最优偶尺寸搜索 | 需三端同步（TS×2 + Python）且仍须放宽容差（round-even 同网格仍 7 187 失败） | 否 | 中高：改已存草稿快照、golden 与 UI 测试 | 不采用 |
| B4 去掉偶数限制 | 不可能（H.264 yuv420p 要求偶数，`recovery.validate_output` 依赖） | — | — | 不采用 |

### 4. 最终推荐（唯一）

**A1 + B1，两处独立、各自单文件的最小修复，一次提交一起落地：**

1. **Bug A → A1**：`src/lib/video-editing-agent/tools/effectsDraftTools.ts` 的
   `bindImages`（186-199 行）内，在 `for (const image of images)` 之前/之中维护
   一个只针对 `slot === 'images'` 的计数器（从 0 起），为每个 `slot === 'images'`
   的项写入 `index: counter++`；非 `images` 槽保持不写 `index`（永久忽略模型给的
   冗余 `index`，按数组顺序归一化）。原因：验收要求「按 schema 缺省传 images 即可
   成功」；数组顺序即相册顺序，与 UI 的 `attach` 自增约定同构，且不放松任何后端
   校验。不改 `validation.ts`、不改 Python 侧。
2. **Bug B → B1**：`src/lib/effects/provenance.ts`（91-92 行）把
   `Math.max(1, base.displayWidth / asset.width)` 改为
   `Math.max(1, 4 * (base.displayWidth + base.displayHeight) / asset.height)`
   （建议提为带注释的命名纯函数，注释写明 §1.2 的 `2(w+h)(f+1)/ah ≤ 4(w+h)/ah`
   推导及这是 `floor-even`×2 的严格上界）。不改画布、不改渲染、不改取整方向。
3. **修复节点必须同时做的三件事**（属于验收条件的一部分）：
   - 把 `repro.test.ts` 第 3 个用例的第一条断言由 `toThrow` 改为 `not.toThrow`
     （理由见 §1.3-1），保留第二条错配断言仍 `toThrow`；
   - 在 `src/lib/effects/__tests__/provenance.test.ts` 补 1179×2556（884×1920 与
     588×1280）、3024×1964、2868×1320 不抛错 + 16:9↔9:16 仍抛的用例；
   - 在 `src/lib/video-editing-agent/__tests__/effectsTools.test.ts` 补
     `slides-crossfade` 仅传 `[{slot:'images',materialId:'img1'},
     {slot:'images',materialId:'img2'}]` 成功且 `inputs` 依次 `index:0`/`index:1`
     的用例；并同步更新 `docs/plans/remotion-effects-studio/spec.md:859-861` 的
     「偶数像素量化容差一像素」为上述上界。

### 5. 验收判据（修复节点自检）

1. 上述 `repro.test.ts` 3 个用例 + 新增回归用例全绿（现第 1、2 用例红，第 3 用例
   第一断言改后绿）。
2. `create_effect_draft` 的 `slides-crossfade` 缺省调用返回 `success: true`，
   persisted document.inputs 的 images 绑定为连续 `index: 0..n-1`，
   `update_effect_draft` 同形；`hero`/`left`/`right` 槽仍无 `index`。
3. 1179×2556、2556×1179、3024×1964、2868×1320 在 1080p/720p 下
   `assertEffectSourceMatches` 不抛；`1920×1080` 声明配 `884×1920` 输出仍抛。
4. `git diff` 只含上述允许文件；不跑 `git commit`（由后续节点决定）。
