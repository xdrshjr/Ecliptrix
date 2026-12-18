# Agent 片段运镜自定义窗口/关键帧与片段透明度写入能力（agent-clip-motion-opacity）

- 状态：v2（评审修订后设计文档，待实施；本轮评审记录见下方「评审记录」，修订点以 `〔v2 修订 RV-xx〕` 标注）
- 关联模块：`clip_effects` 工具类别（`src/lib/video-editing-agent/tools/clipEffectsTools.ts`）、`update_clip_effects` 时间线操作、`playback/camera/*` 运镜数学内核、timeline store（`setCameraMotion` / `setClipTransition` 同族 action）、workbench 属性面板（`ClipInspector`）
- 交付物：本设计文档；下游按 §2/§3/§4/§5 实施代码，按 §6 验收
- 约束：本节点只产出设计文档，不改任何源码

---

## 评审记录

评审对象：`docs/plans/agent-clip-motion-opacity/spec.md`（v1）。逐节对照可行性 / 完整性 / 一致性 / 规模适当性；核对范围为仓库当前源码（含 `playback/camera/wire.ts`、`keyframes.ts`、`easing.ts`、`identity.ts`、`clipEffectsOperation.ts`、`clipEffectsTools.ts`、`getTimeline.ts`、`promptParts.ts`、`systemPrompt.ts`、`TimelineItem.ts`、`setClipTransition.ts`、`trackActions.ts`、`operationGuards.ts`、`reconcile.ts`、`OperationApplier.ts`、`agent.ts`、`ClipInspector.tsx`、`InspectorPanel.test.tsx` 及相关测试）。

| ID | 严重度 | 位置 | 问题 | 处置（已在 v2 正文落地） |
|---|---|---|---|---|
| RV-01 | P1 | §2.2.2 规则 3 / 规则 4 | **mode 推断两套规则互相矛盾**：规则 3 说「预设 id + keyframes 时 `mode = params.mode ?? preset.mode`」，规则 4 又说「`mode = params.mode ?? (任一 stop 带非零 3D 分量 ? '3d' : '2d')`」。按规则 3 执行，模型给 `presetId:'push-in'`（2d 预设）+ 带 `rotateY` 的 3D 关键帧会命中 `preset.mode='2d'`，`normalizeCameraKeyframes`/`sanitizeCameraMotion` 随后把 3D 分量**静默清零**，且不报错。同一输入两种实现会产出不同画面。 | 统一为一条规则：`mode = params.mode ?? (任一 stop 带非零 rotateX/rotateY/dolly ? '3d' : preset?.mode ?? '2d')`；显式 `mode:'2d'` 时 3D 分量按文档归零并含在回执 `note` 里。 |
| RV-02 | P1 | §6.1 `clipEffects.test.ts` 用例 ② | **窗口夹取期望值算错**：`a` 是 3s、`img` 是 4s，输入 `startOffset:2.8, duration:5`。按 §2.2.2 的公式 `w0 = min(2.8, clipDuration − MIN_WINDOW)`：`a` 的 `3 − 0.05 = 2.95 > 2.8`，所以 `a` 的 `startOffset` **仍是 2.8**（不会被夹到 2.95），只有 `duration` 被夹到 `3 − 2.8 = 0.2`；`img` 为 `startOffset 2.8, duration 1.2`。照原文写测试必然红，实施者会误改公式或误改测试。 | 用例 ② 期望改为 `a: {startOffset:2.8, duration:0.2}`、`img: {startOffset:2.8, duration:1.2}`，并保留「两者都进 note」的断言。 |
| RV-03 | P1 | §2.2.2 第 6 步 / §2.2.3 / §6.1 | **回执 `camera` 是单个对象，但逐 clip 夹取后各 clip 的窗口并不相同**（见 RV-02：`a` 的 duration 0.2、`img` 的 1.2）。原文把 `camera` 写成 `expandStops` 的摘要，实施时若取最后一个 clip 的 motion 就与前面 clip 不符；`note` 只点名 clipId，不给出实际生效值，模型无法据此修正。 | 定义：`camera = summarizeCameraMotion(<请求的、未夹取的运动>)`（回显模型输入意图）；夹取发生时 `note` 改为逐 clip 给出实际值，如 `Window clamped: shot-1 startOffset=2.8 duration=0.2; img startOffset=2.8 duration=1.2.`（`operations` 仍是唯一权威）。 |
| RV-04 | P1 | §2.3.4 (c) `OpacityControl` 手势 | **提交路径缺少「无进行中手势」守卫**：原文让 `onPointerUp` 与 `onBlur` 都调用 `commitClipOpacityAction(..., gestureStartRef.current, draft)`「然后清空 ref」。range 控件 pointerUp 之后必然触发 blur，此时 ref 已是 `undefined`，`preGestureOpacity` 落成 `undefined` → `clampOpacity` 回 1 并被当作「手势前值」写回，产生一次多余（且值错误）的撤销步骤。同时 `disabled` 态下事件仍可能冒泡、组件卸载时未处理。 | 新增明确规则：`commit` 仅在 `gestureStartRef.current !== null` 且未禁用时执行，执行后立即置 `null`；`blur` 只在手势中提交；`onPointerCancel` / 卸妆 / `window blur` 走「还原到 `preGestureOpacity` 并清 ref、不记历史」；禁用时 onChange/onPointerDown 直接 return。 |
| RV-05 | P1 | §6.2 第 7 条门禁 / §8 | **门禁清单缺失已存在的红测试，且 §8 有与实测不符的数字**：在仓库当前状态运行 `npx vitest run --environment node src/lib/video-editing-agent/__tests__/promptBudgetRatchet.test.ts` 是 **红的**（`coreWorkflowTools: 9600 > 9536`；`noIndexTotal: 18550 > 18486`），与本设计无关。设计既没列这条门禁，也没声明该红为既有基线漂移；实施者为了跑绿可能直接 `WRITE_PROMPT_BUDGET_BASELINE=1` 重写基线，把真实回归永久掩盖。另外 §8 写「L0 新描述实测 70 字节」「替换文本 789 字节」，与实测（67 / 793，见 RV-06）不符。 | §6.2 增补门禁条目，明确「`promptBudgetRatchet.test.ts` 为**既有红**，本设计 L0 净变化为 −1 字节（`clip_effects` 目录行 68→67），不得通过重写 `prompt-budget-baseline.json` 使其变绿」；§8 数字改为实测值。 |
| RV-06 | P1 | §2.2.4 用法提示逐字文本 | 提示写 `keyframes = 2-8 custom stops {at, easing?, scale, x, y, roll, rotateX?, rotateY?, dolly?}` —— `scale / x / y / roll` 没带 `?`，而 §2.2.1 的 schema 只把 `at` 设为必填（其余七分量全部 `Optional`，缺省取 `DEFAULT_KEYFRAME`）。模型是照提示写参数的，这会诱导它每次都补全 7 个分量（token 与出错面都变大），也与 schema 自相矛盾。 | 提示文本改为 `{at, easing?, scale?, x?, y?, roll?, rotateX?, rotateY?, dolly?}`，实测 **793 字节 ≤ 800**，既有 5 个锚点全部仍在、两个禁用串仍不在（已实测）；`clipEffects.disclosure.test.ts` 增断言「`at` 必填、其余可选」与本字节数。 |
| RV-07 | P1 | §2.2.2 判定表 | `presetId:'custom'` 与 `findPreset` 的先后未定死：`findPreset('custom')` 返回 `undefined`，若实施者沿用现有 `const preset = params.presetId === 'none' ? null : findPreset(params.presetId)` 的形状，`custom` 会先落到「未知 presetId → `unknown_camera_preset`」，自定义关键帧整条路径失效。 | 明确执行顺序：`none` → `custom` → `findPreset` → 未知 id 报 `unknown_camera_preset`；`unknown_camera_preset` 的 `Valid:` 列表只列真实预设 + `'none'`（不含 `'custom'` —— 它不是预设，缺 keyframes 时应报 `invalid_camera_motion`）。 |
| RV-08 | P1 | §2.3.4 (a) / §2.2.2 | **`presetId` 回执文案与存储不一致**：预设 id + keyframes 时存储的 `presetId` 是 `'custom'`（规则 3），但原文 `message` 仍是 `Camera move "${params.presetId}" set on ...`（会告诉模型"已设 push-in"，而 `get_timeline` 回显 `custom`）。 | 传了 keyframes 时 `message` 改为 `Custom camera curve (N stops) set on ...; presetId stored as "custom".`；未传时保持原文案。 |
| RV-09 | P2 | §2.2.1 `duration` 行 | 「`exclusiveMinimum` 或 `minimum: 0.05`」二选一未定。 | 定为 `minimum: MIN_WINDOW`（`0.05`），运行时再判一次 `< MIN_WINDOW` 拒绝；`0` 不合法。 |
| RV-10 | P2 | §2.2.2 规则 1 | 模型常顺手带 `mode:'2d'`；`'none'` + `mode` 直接拒绝可能造成无谓重试。 | 接受 `presetId:'none'` 只带 `mode` 的情形时**仍拒绝**（保持「不静默丢弃参数」），但在 `error` 里直接点名可执行的改法（去掉 mode 再调一次）。保留原文案 + 追加这一句。 |
| RV-11 | P2 | §2.3.4 (c) | `OpacityControl` 若从深层路径 `../../timeline/store/actions/setClipOpacity` 直接 import，`InspectorPanel.test.tsx` 的 `ModuleMap` 需多挂一条映射，且与 `AudioClipControls`（从 `../../timeline/store` 桶导入）不一致。 | 统一从 `../../timeline/store` 桶导入（`store/index.ts` 已按 §2.3.4 (b) 导出）；`ModuleMap` 只多 `'./OpacityControl'` 一条。 |
| RV-12 | P2 | §2.3.3 / §5 | 「`opacity:1` 与缺省等价」已说明，但未说明写入端应「写 1」而不是「删字段」。 | 明确：`applyClipEffectsToState` 对 `1` 照写 `item.opacity = 1`（实体 `toPlainObject` 本就只在 ≠1 时输出、`get_timeline` 亦只在 ≠1 时回显），只有 `null` 才 `delete`；不为此加特判。 |
| RV-13 | P2 | §2.2.2 第 4 步（intensity） | 「给 intensity=0 + 自定义曲线」时 `isIdentityCameraMotion` 会判恒等并走快路径，模型会以为曲线失效。 | 在 §2.2.2 补一句说明并纳入 §6.1 ⑥：`intensity:0` 的语义是「停在第 0 帧」，自定义曲线同理；不要为此改 `identity.ts`。 |
| RV-14 | P2 | §3 文件表第 17 行 | `disclosure.test.ts` 的 `it('两个工具的 schema 合计 < 2.5 KiB')` 行有**两处**需要改（断言体 + 测试标题）以及第 19 行 L0 描述的 `<=90` 仍需成立——设计只写了断言体。 | 文件表第 17 行补「同步改测试标题与第 19 行 L0 用例（新增 `/opacity/i` 匹配，保留原有三条正则）」；已核对新句命中 `/camera/i`、`/fade|dissolve/i`、`/no render/i`、`/opacity/i`，67 字节 ≤ 90。 |
| RV-15 | P2 | §2.3.4 (c) | 未说明 `InspectorPanel` 的 `key={item.id}` 已负责换片重挂，`OpacityControl` 的 `draft` 无需自行按 item 重置。 | 补一句复用现有 `key` 机制，避免实施者再加 `useEffect` 重挂逻辑。 |

**核对后确认无问题的关键点（供实施者放心落地）**

- `TimelineItem` 实体的 `opacity` setter 已钳制 `[0,1]` 且 `toPlainObject` 仅在 `!== 1.0` 时输出（`TimelineItem.ts:231-232, 551`）；`get_timeline` 也已只在 `!== 1` 时回显（`getTimeline.ts:45`）——写入 0.5 后回显与导出的链路成立。
- 预览：`assembleLayers.ts:102, 128`（`itemOpacity(clip) × alphaFor` 再 `clamp01`）、`ImageOverlayLayer.ts:169-171, 221`（`effectiveImageOpacity`）、`useTimelineComposition.ts:58-70`（early-return 与指纹都含 `v.opacity`）、`useCompositionPlayback.ts:189, 644-661`（图片叠加签名含 `opacity`）——UI 与 Agent 写 `item.opacity` 后预览确实会重绘，无需改预览代码。
- 导出与后端：`videoExportItems.ts:167, 193`（图片用 `effectiveImageOpacity`，视频用 `item.opacity ?? 1`，0 不丢）、`filtergraph_builder.py:180, 286-288, 370-372`（`needs_alpha` / `colorchannelmixer=aa` / `_visible_clips` 跳过 0）——两端均已消费 `opacity`。
- `applyClipEffectsToState` 是服务端本地副本（`agent.ts:824`）与浏览器 `OperationApplier.ts:698` 共用的唯一纯函数，`reconcile.ts:168-169` 对 `update_clip_effects` 返回空集合（不重排），`AgentEventRouter.ts:650` 的 `isTimelineOperation` 名单已含该类型，`operationGuards.ts:142-155, 249-254` 的守卫链与 `touchedTrackIds` 已覆盖该类型（新增 `opacity` 只落在 `clipEffectsPayloadProblem` 与 `applyClipEffectsToState`，不动守卫）。
- `trackPatch.ts:104` 的语义键已把 `opacity: roundForKey(item.opacity ?? 1)` 计入；`timelineWriters`（`tools/index.ts:582-585`）与 `UNDOABLE_TOOL_NAMES`（`trackPatch.ts:34-45`）确实需要且仅需要各加 `'set_clip_opacity'` 一处（计划表第 8/9 行已列）。
- `CAMERA_PRESETS` 17 个预设 + `'none'`，`CAMERA_RANGES` 七分量、`CAMERA_MAX_KEYFRAMES=8`、`MIN_WINDOW=0.05`、`CAMERA_INTENSITY_RANGE=[0,2]` 均实读确认；`sanitizeCameraMotion` 确实清掉未知字段并按 `mode` 把 3D 分量归零、`normalizeCameraKeyframes` 确实做 9 步归一化并在 2 点时删 `keyframes`（D38）；`expandStops`/`hasKeyframeCurve`/`KEYFRAME_EPSILON` 均为既有导出。
- `clip_effects` 类别不在 `CORE_TOOLKIT_TOOL_NAMES`（19 项里没有它），故本设计的工具 description 变化不进入 L0 的 `coreWorkflowTools` 段；L0 唯一变化是 `categories.ts` 的 `clip_effects` 目录行（68→67 字节，−1）。
- `ToolActivationState.load` 缺省取 `available.slice(0, 4)`，3 个工具全部在一轮 `explore_tools` 后激活——`loaded` 期望改三项成立。

---

## 1. 概述（Overview）

本轮要补齐「片段级参数型特效」的两处写入缺口。第一处：运镜的数据模型与界面早已支持关键帧曲线、起始偏移与时长窗口——`CameraMotion` 已有 `startOffset / duration / keyframes`（`src/types/index.ts:892-908`），`CameraMotionModal/ParameterControls.tsx` 可逐项编辑 `at`、七分量、逐段缓动，`normalizeCameraKeyframes` 与 `sanitizeCameraMotion` 是唯一写入门（`camera/keyframes.ts:205`、`camera/wire.ts:161`），预览（`assembleLayers.ts` + `CanvasCompositor`）与导出（`toCameraMotionWire` → 后端 `camera_motion.py`）都按同一份数学契约消费它们。但 Agent 的 `set_camera_motion`（`clipEffectsTools.ts:33-52, 152-204`）的 schema 只有 `presetId + intensity + easing`，实现固定走 `applyPreset`，模型无法表达「开头 1 秒停住再慢慢推到 1.2 倍」这类窗口或曲线请求，只能退化为最近预设。

第二处：`TimelineItem.opacity` 是全链路已经打通的字段——预览按 `item.opacity × 转场 alpha` 绘制（`playback/internal/assembleLayers.ts:101-128, 146-155`，`CanvasCompositor.ts:375-384`），导出把 `item.opacity ?? 1` 送到后端（`hooks/videoExportItems.ts:193`），后端滤镜图用 `format=rgba + colorchannelmixer=aa` 消费它并据此走 alpha 路径（`composition/filtergraph_builder.py:180, 286-288`），持久化（`TimelineRepository.ts:288, 427`）与 `get_timeline` 回显（`tools/getTimeline.ts:45`）也都已有。可是全仓库没有任何写入入口：Agent 的 `update_clip_effects` 只有 `cameraMotion / transitionIn / transitionOut`（`src/types/index.ts:247-253`、`clipEffectsOperation.ts:25, 88-101`），timeline store 只有 `updateItemCameraMotion / updateItemTransition`（`timelineSlice.ts:407-431`），`ClipInspector` 与 `TimelineItem.tsx` 都没有透明度控件。用户说「把片段调到半透明做叠影」时，Agent 与界面都做不到。

本设计只做**写入端补齐**，不新增渲染语义、不改数据库、不动后端：把 `set_camera_motion` 扩成渐进式小 schema——在保留 `presetId` 主路径的同时追加可选高级参数 `startOffset / duration / mode / keyframes`，统一由现有 `sanitizeCameraMotion`（内含 `normalizeCameraKeyframes`）校验并把摘要回显到 `get_timeline`；在 `clip_effects` 类别内新增 `set_clip_opacity` 工具（1..12 个 `clipIds` + `opacity 0..1`），复用 `update_clip_effects` 操作并给该操作补一个三态 `opacity?: number | null` 字段；界面侧在属性面板 `ClipInspector` 增加不透明度滑块，经由新的 store action 写入，整批一步撤销、编辑锁/锁轨拒绝，预览与导出因现有透传链自动生效。

---

## 2. 技术设计（Technical design）

### 2.1 现状事实（已逐文件核对，勿凭猜测实施）

| 事实 | 位置 / 证据 |
|---|---|
| `CameraMotion` 已含 `startOffset?`（秒，clip 内起点，可为负）、`duration?`（秒，缺省=clip 剩余时长）、`keyframes?: CameraKeyframeStop[]`（2–8 项，`at` 归一化到窗口内 [0,1]，首帧恒 0 末帧恒 1，D31） | `src/types/index.ts:871-908`；`camera/types.ts:78-107` |
| `normalizeCameraKeyframes(motion)` 是曲线唯一写入门：钳制分量/`at`、稳定排序、端点钉死、按 `MIN_KEYFRAME_GAP=0.02` 合并过近点、截断至 `CAMERA_MAX_KEYFRAMES=8`、补齐每段缓动、回写 `start/end/easing` 镜像（D31）、2 点时删除 `keyframes` 字段（D38） | `camera/keyframes.ts:205-277` |
| `sanitizeCameraMotion(raw)` 是导入闸门：`version!==1` 丢弃；读 `startOffset`（任意有限数，允许负）、`duration`（>0 才保留）、`keyframes`（≥2 才保留），钳制 intensity 到 `[0,2]`，再调 `normalizeCameraKeyframes`；**要求 `mode` 为 `'3d'` 否则按 `'2d'`（3D 分量归零）** | `camera/wire.ts:161-194`；`camera/keyframes.ts:163` |
| `applyPreset(presetId, mode)` 返回两点运动（`presetId` 为真实预设 id，`intensity:1`，`easing:'easeInOut'`），未知 id/`'none'` 返回中性运动；`findPreset` 对未知返回 `undefined` | `camera/cameraPresets.ts:66-104` |
| 坐标范围：`CAMERA_RANGES` = scale[1,4], x[0,1], y[0,1], roll[-45,45], rotateX[-45,45], rotateY[-45,45], dolly[-0.6,0.6]；`DEFAULT_KEYFRAME` = {scale:1,x:0.5,y:0.5,roll:0,rotateX:0,rotateY:0,dolly:0}；`CAMERA_INTENSITY_RANGE`=[0,2]；`MIN_WINDOW=0.05` | `camera/types.ts:33-107` |
| 窗口求解 `resolveWindow(motion, clipDuration)`：`w0 = clamp?`（实际上 `min(startOffset, max(0, clipDuration - MIN_WINDOW))`，不设下限，允许负）；`duration` 显式时只做 `max(duration, MIN_WINDOW)`，**不按 clip 长度截断**（分割后半段要延续窗口）；窗口外保持首/末帧 | `camera/easing.ts:80-119` |
| 强度语义（D35）：`keyframeAtTrajectory` 以首帧为基做 `base + (from-base + (to-from)*s) * intensity`；关键帧存的是**未乘强度**的轨迹值——工具绝不能把 intensity 预先乘进 keyframes | `camera/easing.ts:160-180`；`camera/keyframes.ts:296-321` |
| `isIdentityCameraMotion`：首帧为默认且（intensity≈0 或所有 stop 为默认）才算无运动；**首帧默认+中间帧推近的曲线不会被误判为恒等**（真曲线在 `expandStops` 里优先于 start/end） | `camera/identity.ts:43-50`；`keyframes.ts:62-69` |
| `update_clip_effects` 载荷合法性：`EFFECT_FIELDS = ['cameraMotion','transitionIn','transitionOut']`，至少给一个，`cameraMotion` 非空必须通过 `sanitizeCameraMotion`，转场走 `transitionProblem` | `clipEffectsOperation.ts:25, 55-69` |
| `applyClipEffectsToState`：三态（缺省=不动，`null`=删除，对象=写入）写 `item.cameraMotion/transitionIn/transitionOut`，不动时间字段；浏览器 `OperationApplier.ts:698` 与服务端 `agent.ts:824` **共用这同一份纯函数** | `clipEffectsOperation.ts:88-101`；`OperationApplier.ts:698`；`agent.ts:824` |
| `validateUpdateClipEffects`：clip 存在 + 载荷合法 + 可视可编辑类型（`isClipEffectsEligible`：`track.type==='video' && item.type==='video' && !locked`，与 `canApplyCameraMotion` 同值）；锁定轨由 `findLockedTrackId` 另行拦截；**不新增拒绝原因码** | `operationGuards.ts:142-155, 220-221`；`clipEffectsOperation.ts:34-36` |
| `reconcile.ts:168-169` 对 `update_clip_effects` 返回空集合（不重排任何轨）；`AgentEventRouter.ts:650` 的 `isTimelineOperation` 名单含 `update_clip_effects` | `reconcile.ts:143-170`；`AgentEventRouter.ts:645-652` |
| `clipEffectsTools.ts` 结构：`MAX_CLIPS_PER_CALL=12`；`cameraParameters` strict；`buildCameraMotion` 走 `applyPreset` 再 `sanitizeCameraMotion`；`commit()` 消费 `updateTimeline` 回执 `{applied:false}`；拒绝走 `refusalEnvelope`（顶层 `failureClass` + `error_details.failure_class`）；多 clip 走 `result.operations` 批次 | `clipEffectsTools.ts:22-204` |
| 注册：`createClipEffectsTools(context)` 目前返回 2 个工具，注册在 `CATEGORY_IDS.CLIP_EFFECTS`；`timelineWriters` 集合（`effectsApplyUncertain` 拦截包装）与 `UNDOABLE_TOOL_NAMES` 均显式列了 `set_camera_motion / set_clip_transition` | `tools/index.ts:44, 532-533, 582-585`；`trackPatch.ts:34-45` |
| 渐进展露：`clip_effects` 类别描述的 L0 行要求 ≤90 字节、需命中 `/camera/i`、`/fade|dissolve/i`、`/no render/i`；首轮加载取前 4 个；用法提示（`CATEGORY_USAGE_HINTS[CLIP_EFFECTS]`）当前 **667 字节**、上限 **800 字节**，已有锚点：`set_camera_motion`、`no render`、`set_clip_transition(clipIds<=12`、`NOT a cross-dissolve`、`transitionIn?/transitionOut?`，且禁止出现 `set_clip_transition(clipId,` 与 `in?/out?`；schema 合计上限测试当前为 2560 字节（2 个工具） | `registry/categories.ts:110-117`；`promptParts.ts:295-302`；`__tests__/clipEffects.disclosure.test.ts:19-126` |
| `get_timeline` 的 `describeCameraMotion` 目前只输出 `{presetId, mode, intensity}`，注释写「keyframes 会膨胀，模型不可编辑」——本轮起模型**可**编辑，需改为紧凑摘要 | `tools/getTimeline.ts:18-21, 44` |
| `opacity` 预览：视频层 `opacity = clamp01(itemOpacity × alphaFor)`；图片层 `effectiveImageOpacity(item.opacity)`；`useTimelineComposition.compositorPassthroughFields` 的 early-return 守卫与数组都含 `v.opacity` | `assembleLayers.ts:101-128`；`ImageOverlayLayer.ts:169-172, 221`；`useCompositionPlayback.ts:189, 644-661`；`useTimelineComposition.ts:53-70` |
| `opacity` 导出：视频 `opacity: item.opacity ?? 1`（`??` 保留 0）；图片 `effectiveImageOpacity`；后端 `_visible_clips` 跳过 opacity≤ε 的片段，`_needs_alpha` 对 opacity<1 走逐片段 alpha 链（`colorchannelmixer=aa`） | `videoExportItems.ts:167, 193`；`filtergraph_builder.py:180, 286-288, 370-372` |
| `opacity` 持久化/回显：导出/导入均带上；`TimelineItem` 实体 setter 钳制 [0,1]，`toPlainObject` 仅在 ≠1 时写字段；`trackPatch.ts:104` 的语义键已含 `opacity` | `TimelineRepository.ts:288, 427`；`domain/entities/TimelineItem.ts:231-232, 551`；`trackPatch.ts:93-112` |
| `get_timeline` 已回显 `opacity`（仅 ≠1 时） | `tools/getTimeline.ts:45` |
| store 写入口既有写法：`setCameraMotionAction`（`isEditLocked` → `canApplyCameraMotion` 过滤 → `recordAction('UPDATE_ITEM',{itemIds,kind})` → 逐项 slice 写入 → `captureNextState`）；`setClipTransitionAction` 额外「补丁不改变任何东西就跳过」；批量音量用「预览不改历史 + 提交还原手势前值再记录一步」 | `store/actions/setCameraMotion.ts:27-51`；`store/actions/setClipTransition.ts:42-67`；`store/actions/trackActions.ts:52-130` |
| 属性面板 `ClipInspector` 当前只读展示 + 动作按钮；`VisualClipDetails` 有 `lockReason`（编辑锁）与 `cameraAllowed`；`InspectorPanel.test.tsx` 用 `?raw` 源码编译并给 `ModuleMap` 显式注入模块；`trackActions.test` / `editLock.test.ts` 把每个用户编辑列进 `EDITS` 数组验证编辑锁拒绝 | `workbench/inspector/ClipInspector.tsx:115-177`；`workbench/InspectorPanel.tsx:80-115`；`store/__tests__/editLock.test.ts:92-113`；`workbench/__tests__/InspectorPanel.test.tsx:57-100` |
| i18n 三处结构声明：类型（`workbench.inspector`，`i18n.ts:3881-3913`）、en（`:8580-8612`）、zh-CN（`:13319-13348`）；`noDeadI18nKeys.test.ts` 要求新键必须被真实渲染 | `src/lib/i18n.ts`；`CLAUDE.md` i18n 段 |
| 后端**无需改动**：`filtergraph_builder.py` 已消费 `opacity`、`camera_motion` 已消费 `start_offset/duration/keyframes`（`camera_motion.py:347, 401, 1069-1071`） | 实读确认 |

### 2.2 需求 1：`set_camera_motion` 支持窗口与自定义关键帧

#### 2.2.1 schema 扩展（`clipEffectsTools.ts`）

保持「一个小工具 + 可选高级参数」的渐进式形态，不把整张关键帧表变成必填。`cameraParameters` 在原有 `clipIds / presetId / intensity / easing` 基础上追加四个可选字段，仍 `additionalProperties:false`：

```ts
const STOP_COMPONENT_KEYS = Object.keys(DEFAULT_KEYFRAME) as Array<keyof CameraKeyframe>;
// presetId 取值：CAMERA_PRESETS 全部 id + 'none' + 'custom'
const PRESET_IDS = ['none', ...CAMERA_PRESETS.map(p => p.id), 'custom'];
```

| 字段 | 类型 / 约束 | 说明 |
|---|---|---|
| `presetId` | 必填，枚举 `PRESET_IDS`（由 `CAMERA_PRESETS` 派生 + `'none'` + `'custom'`） | 保留原语义；`'none'` 清除；`'custom'` 要求给 `keyframes`；真实预设 id 仍走 `applyPreset` |
| `intensity` | 可选 number `CAMERA_INTENSITY_RANGE` [0,2] | 不变 |
| `easing` | 可选 enum `linear|easeIn|easeOut|easeInOut` | 不变 |
| `startOffset` | 可选 number `minimum: 0` | 运镜窗口在 clip 内的起点（秒）；例：「开头 1 秒停住再推」= `startOffset: 1` |
| `duration` | 可选 number `exclusiveMinimum` 或 `minimum: 0.05`（`MIN_WINDOW`） | 窗口时长（秒）；缺省 = clip 剩余时长 |
| `mode` | 可选 enum `'2d'|'3d'` | 仅自定义关键帧或覆盖预设模式时用；缺省见 2.2.2 推断规则 |
| `keyframes` | 可选数组，`minItems: 2, maxItems: CAMERA_MAX_KEYFRAMES (8)`；元素为 strict 对象：`at: number [0,1]` 必填，`easing?: enum`，`scale?: [1,4]`、`x?: [0,1]`、`y?: [0,1]`、`roll?: [-45,45]`、`rotateX?: [-45,45]`、`rotateY?: [-45,45]`、`dolly?: [-0.6,0.6]` | 自定义关键帧曲线（2–8 个 stop）；各分量上下界全部由 `CAMERA_RANGES` 派生，不手写数字。未给的分量默认 `DEFAULT_KEYFRAME` |

实现要点：用 `Object.entries(CAMERA_RANGES)` 生成每个 stop 的属性 schema（`Type.Optional(Type.Number({ minimum: range.min, maximum: range.max }))`），避免与 `camera/types.ts` 的常量漂移；`at` 用 `Type.Number({ minimum: 0, maximum: 1 })`。字段描述（description）各 ≤120 字符，写清「秒」「clip 内」「窗口外保持起/末帧」「自定义曲线替换预设起终点、presetId 用 custom」以及「例：开头 1 秒停住再推到 1.2 倍 = presetId push-in + startOffset 1」（模型靠 description 选参）。

#### 2.2.2 构建判定表（execute 内，顺序固定）

输入先做一次去重 `clipIds = Array.from(new Set(params.clipIds))`。随后按以下规则得到「是否清除 / 基础运动 / 目标 mode」——**判定顺序固定为 `none` → `custom` → `findPreset` → 未知 id**〔v2 修订 RV-07：不可沿用现有 `const preset = presetId === 'none' ? null : findPreset(presetId)` 的形状，否则 `'custom'` 会先落进未知 preset 分支〕：

1. **`presetId === 'none'`**：若同时给了 `keyframes`、`startOffset`、`duration` 或 `mode` 任一字段 → 拒绝 `refusalEnvelope('user_input', { error_code: 'invalid_camera_motion', error: 'presetId "none" clears the motion; do not send keyframes/startOffset/duration/mode with it. To clear and also set a mode, call set_camera_motion again without mode.' })`（不静默丢弃参数；〔v2 修订 RV-10〕在 error 里直接点名可执行改法）。否则 `cameraMotion = null`，走原有清除流程。
2. **`presetId === 'custom'`**：必须给 `keyframes`（否则 `invalid_camera_motion`: `presetId "custom" requires keyframes (2-8 stops)`）。`custom` **不是**预设 id：`unknown_camera_preset` 的 `Valid:` 列表只列 `'none'` + `CAMERA_PRESETS` 真实 id。
3. **真实预设 id**：`const preset = findPreset(params.presetId)`；找不到 → `unknown_camera_preset`（不变）。
   - 构造基础：`base = applyPreset(presetId, preset.mode)`；
   - 无 `keyframes`：沿用现状（`intensity` / `easing` 覆盖）；
   - 有 `keyframes`：`keyframes` 替换起止轨迹（见步骤 4），最终存储的 `presetId` 为 `'custom'`（预设只提供命名与 mode 缺省值，曲线由 keyframes 决定）。
4. **`keyframes` 构造（公共）**：
   - 解析 `mode` — **全节唯一一条规则**〔v2 修订 RV-01：原文规则 3 的 `?? preset.mode` 与规则 4 的「按 3D 分量推断」互相矛盾，会让 `push-in` + 带 `rotateY` 的关键帧被静默清零〕：
     `mode = params.mode ?? (任一 stop 带非零 rotateX/rotateY/dolly ? '3d' : preset?.mode ?? '2d')`。
     显式 `mode:'2d'` 时 3D 分量由 `normalizeCameraKeyframes` 归零（文档写明，并在回执 `note` 说明 `3D components were zeroed by mode "2d"`，仅当输入里确有非零 3D 分量时）。
   - 组装原始对象并用唯一写入门校验：
     ```ts
     const raw = {
       version: 1, mode, presetId: 'custom',
       intensity: params.intensity ?? 1,
       easing: params.easing ?? 'easeInOut',
       startOffset: params.startOffset, duration: params.duration,
       start: { ...DEFAULT_KEYFRAME }, end: { ...DEFAULT_KEYFRAME },
       keyframes: params.keyframes,
     };
     const motion = sanitizeCameraMotion(raw);
     ```
     `sanitizeCameraMotion` → `readKeyframeStops` → `normalizeCameraKeyframes` 完成：分量钳制、`at` 排序与端点钉死（首 0 末 1）、近点合并、截断 8、逐段缺省缓动补齐（用 `motion.easing` 兜底 `'easeInOut'`）、`start/end/easing` 镜像回写、**2 点时删除 `keyframes` 字段（D38）**；且 `keyframes` 保持未乘 intensity（D35）。
   - `sanitizeCameraMotion` 返回 `undefined` → `invalid_camera_motion`（正常路径下不会发生，因为 version=1 且 stop 结构合法）。
   - 〔v2 修订 RV-13〕**`intensity:0` + 自定义曲线**：按 D35 `intensity` 是整体倍率，`0` 的语义就是「停在第 0 帧」，`isIdentityCameraMotion` 因此会判恒等并走快路径——这是既有语义，**不要为此改 `identity.ts`**；`intensity` 未给时默认为 `1`。
   - 判定完成后若 `motion` 非空：若 `!hasKeyframeCurve(motion)` 且 `motion.start` 与 `motion.end` 完全一样（`isIdentityCameraMotion(motion)` 且 `keyframes` 缺省）→ 仍允许写入（与今天预设 `roll-slight` 等一致，不额外拒绝）；但若模型给了所有 stop 相同的默认帧，写入后 `resolveCameraDraw` 会走恒等快路径（无害）。
5. **窗口字段（无/有 keyframes 都适用）**：
   - 校验：`startOffset !== undefined` 必须有限且 ≥0（schema 已 `minimum:0`，运行时再判一次防服务端镜像/直调）；`duration !== undefined` 必须有限且 ≥`MIN_WINDOW`（〔v2 修订 RV-09〕schema 与运行时均为 `minimum: 0.05`，不采用 `exclusiveMinimum`）。违规 → `refusalEnvelope('user_input', { error_code: 'invalid_camera_motion', error: ... })`。
   - 预设路径（无 keyframes）：`const motion = applyPreset(...); if (intensity!==undefined) motion.intensity = intensity; if (easing!==undefined) motion.easing = easing; if (startOffset!==undefined) motion.startOffset = startOffset; if (duration!==undefined) motion.duration = duration; return sanitizeCameraMotion(motion)`——`sanitizeCameraMotion` 保留有限 `startOffset` 与 `>0` 的 `duration`。
   - **每 clip 独立钳制**（因为 1..12 个 clip 时长可不同，窗口字段是同一个值）：`clampWindowForClip(motion, clipDuration)`：
     - `w0 = Math.min(Math.max(motion.startOffset ?? 0, 0), Math.max(0, clipDuration - MIN_WINDOW))`；
     - 仅当工具输入显式给了 `duration` 时：`wd = Math.min(Math.max(duration, MIN_WINDOW), Math.max(MIN_WINDOW, clipDuration - w0))`；未给 `duration` 时保持 `undefined`（让 `resolveWindow` 自动取 clip 剩余时长）。
     - `w0` 或 `wd` 被改动时把该 clipId 记入 `clampedClipIds`。
     - 〔v2 修订 RV-03〕夹取发生时 `note` **逐 clip 给出实际生效值**（`operations` 仍是唯一权威）：`Window clamped: shot-1 startOffset=2.8 duration=0.2; img startOffset=2.8 duration=1.2.`
     - `clampWindowForClip` 只是对 `motion` 的浅拷贝写入 `startOffset/wd`；`keyframes` 与 `start/end` 原样保留。
   - 若一个 clip 也找不到（时长 0）→ 后续 `findRefusals` 会以 `clip-not-found` 拒绝整批，不会落到这里。
6. 每个 clip 生成 `{ type:'update_clip_effects', clipId, cameraMotion }`；`findRefusals` 全有或全无；`commit` 消费回执；成功结果：

```json
{
  "success": true,
  "operations": [ { "type": "update_clip_effects", "clipId": "shot-1", "cameraMotion": { "version": 1, "mode": "2d", "presetId": "push-in", "intensity": 1, "easing": "easeInOut", "startOffset": 1, "duration": 2, "start": {…}, "end": {…} } } ],
  "clips": [ { "id": "shot-1", "name": "shot-1" } ],
  "camera": { "presetId": "push-in", "mode": "2d", "intensity": 1, "easing": "easeInOut", "startOffset": 1, "duration": 2, "keyframeCount": 2 },
  "note": "Window clamped: …"   // 仅在有夹取/3D 归零时出现
}
```

〔v2 修订 RV-03〕`camera` 字段 = `summarizeCameraMotion(<请求的、未夹取的运动>)`（回显模型输入意图，且与 `get_timeline` 同一摘要函数，见 2.2.3）：`startOffset` 仅当 `!== undefined` 输出；`duration` 仅当 `!== undefined` 输出；`keyframeCount = expandStops(motion).length`；当 `hasKeyframeCurve(motion)` 时追加 `keyframes`（紧凑 stop）。逐 clip 的夹取差异不在 `camera` 里体现，只由 `note` 与 `operations` 表达。`presetId === 'none'` 时 `camera: 'cleared'` 不变。
〔v2 修订 RV-08〕`message`：传入 `keyframes` 时为 `Custom camera curve (N stops) set on … clip(s); presetId is stored as "custom".`，未传时保持原 `Camera move "<presetId>" set on … clip(s); preview and export both use it.`（避免回执声称设置了 `push-in` 而 `get_timeline` 回显 `custom`）。

工具 `description` 同步增补一句（不超长）：`Optional startOffset/duration (motion window in clip seconds, e.g. hold 1s then push) and keyframes (2-8 custom stops; presetId "custom") for curves.`

#### 2.2.3 `get_timeline` 运镜摘要（`tools/getTimeline.ts`）

替换现有 `describeCameraMotion`（并删掉过时的「越界膨胀」注释）：

```ts
function compactStop(stop: CameraKeyframeStop) {
  const out: Record<string, unknown> = { at: stop.at };
  if (stop.easing) out.easing = stop.easing;
  for (const key of Object.keys(DEFAULT_KEYFRAME) as Array<keyof CameraKeyframe>) {
    if (Math.abs(stop[key] - DEFAULT_KEYFRAME[key]) > KEYFRAME_EPSILON) out[key] = stop[key];
  }
  return out;
}
export function describeCameraMotion(motion: CameraMotion) {
  const stops = expandStops(motion);
  return {
    presetId: motion.presetId, mode: motion.mode, intensity: motion.intensity, easing: motion.easing,
    ...(motion.startOffset !== undefined && motion.startOffset !== 0 ? { startOffset: motion.startOffset } : {}),
    ...(motion.duration !== undefined ? { duration: motion.duration } : {}),
    ...(hasKeyframeCurve(motion)
      ? { keyframeCount: stops.length, keyframes: motion.keyframes!.map(compactStop) }
      : {}),
  };
}
```

- 两点运动保持回显极简（新增 `easing`，与工具输入同名字段一致；`startOffset` 零值、`duration` 未显式给时不输出），不破坏 `clipEffects` / `getTimeline.fields.test.ts` 现有断言（该测试只断言 `opacity`、`audioDetached`、`transitionIn`，不逐字比对 cameraMotion）。
- 曲线（>2 stops）输出 `keyframeCount` 与紧凑 `keyframes`（`at` + 非默认分量 + 段缓动），7 分量停靠默认值时不重复输出，一屏 40 片段每段曲线约 8×≤100 字节以内，可接受；模型可据此在 `set_camera_motion` 中重述关键帧继续编辑。
- 不输出 `start/end` 镜像（曲线时由 keyframes 决定；两点时 `start/end` 仍可由预设名+intensity 推断，与现状一致，不扩字段）。

#### 2.2.4 用法提示（`promptParts.ts` → `CATEGORY_USAGE_HINTS[CLIP_EFFECTS]`）

现有提示 667 字节，上限 800 字节且由 `clipEffects.disclosure.test.ts` 断言。**必须替换为以下逐字内容**（〔v2 修订 RV-06〕实测 UTF-8 **793 字节 ≤ 800**；仍含全部既有锚点 `set_camera_motion`、`no render`、`set_clip_transition(clipIds<=12`、`NOT a cross-dissolve`、`transitionIn?/transitionOut?`，且不含禁用串 `set_clip_transition(clipId,` 与 `in?/out?`；每个 stop 仅 `at` 必填、其余七分量均带 `?`，与 §2.2.1 schema 一致）

```text
Instant, free, no render: set_camera_motion(clipIds<=12, presetId, intensity?, easing?, startOffset?, duration?, mode?, keyframes?), set_clip_transition(clipIds<=12, transitionIn?/transitionOut? or null), set_clip_opacity(clipIds<=12, opacity 0..1). startOffset/duration = motion window in clip seconds (hold 1s then push: startOffset 1). keyframes = 2-8 custom stops {at, easing?, scale?, x?, y?, roll?, rotateX?, rotateY?, dolly?} with presetId custom; none clears. fade/dissolve ramp only the clip own alpha; same-track neighbours never overlap, so NOT a cross-dissolve between two clips. Works on unlocked video-track visual clips (stills too); get_timeline echoes results. Use effects_tools for rendered titles, not these. Do this after the cut is final: resize/split re-bases the window.
```

〔v2 修订 RV-06〕逐字文本里每个 stop **只有 `at` 是必填**，其余七分量全部带 `?`（与 §2.2.1 的 schema 一致：`scale/x/y/roll/rotateX/rotateY/dolly` 都是 `Optional`，缺省取 `DEFAULT_KEYFRAME`）。v1 文本把 `scale, x, y, roll` 写成必填会诱导模型每次补全 7 个分量。本版已实测：**793 字节 ≤ 800**，既有 5 个锚点 `set_camera_motion` / `no render` / `set_clip_transition(clipIds<=12` / `NOT a cross-dissolve` / `transitionIn?/transitionOut?` 全部仍在，禁用串 `set_clip_transition(clipId,` 与 `in?/out?` 均不在（`transitionIn?/transitionOut?` 里的子串不构成 `in?/out?`）。

注意这条提示里 `set_clip_transition(clipIds<=12, transitionIn?/transitionOut? or null)` 仍保留了测试锚点 `transitionIn?/transitionOut?` 且不含 `in?/out?`。实施后请用测试实测字节数（`bytes(getCategoryUsageHints('clip_effects')) <= 800`）。

`categories.ts` 的 `CLIP_EFFECTS` L0 描述改为：

```ts
description: 'Camera motion, fade/dissolve, opacity; instant, no render.',
```

〔v2 修订 RV-05/RV-14〕实测 **58 字节 ≤ 90**（v1 的 `…fade/dissolve and opacity on clips…` 实为 67 字节，比 v1 自称的 70 更小；此处用 58 字节版本，给 90 字节上限留余量）；命中 `/camera/i`、`/fade|dissolve/i`、`/no render/i`、`/opacity/i`。相较现状（`'Camera motion and fade/dissolve on placed clips; instant, no render.'`，**68 字节**）L0 净变化 **−10 字节**——不增长，`promptBudgetRatchet` 的 `onDemandCatalog` 段不会因此变红。

### 2.3 需求 2：片段透明度写入

#### 2.3.1 操作模型扩展（`src/types/index.ts`）

```ts
export interface UpdateClipEffectsOperation {
  type: 'update_clip_effects';
  clipId: string;
  cameraMotion?: CameraMotion | null;
  transitionIn?: ClipTransition | null;
  transitionOut?: ClipTransition | null;
  /** 片段不透明度 [0,1]；缺省 = 不改动，null = 清除（回到默认 1），number = 写入。 */
  opacity?: number | null;
}
```

- 三态与其余字段一致；数值承载在 `applyClipEffectsToState` 里再钳一次 `[0,1]`（与 `sanitizeCameraMotion` 一样做防御，因为导入/服务端镜像可能绕过工具 schema）。
- `@/types` 的 `AgentTimelineOperation` 已含 `UpdateClipEffectsOperation`，无需另改；`types.ts`（agent）的 `TimelineOperation` 同样复用。

#### 2.3.2 纯函数与守卫（`clipEffectsOperation.ts` / `operationGuards.ts`）

- `EFFECT_FIELDS` 增 `'opacity'`：`['cameraMotion', 'transitionIn', 'transitionOut', 'opacity'] as const`。
- `clipEffectsPayloadProblem` 增加 opacity 分支：

```ts
if (operation.opacity !== undefined && operation.opacity !== null) {
  const value = operation.opacity;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) {
    return 'opacity must be a number between 0 and 1';
  }
}
```

  返回非 null 时 `validateUpdateClipEffects` 仍复用 `'invalid-time'` 拒绝原因（**不新增原因码**，UI 文案表不动）。
- `applyClipEffectsToState` 追加：

```ts
if (operation.opacity === null) delete item.opacity;
else if (operation.opacity !== undefined) {
  item.opacity = Math.min(1, Math.max(0, operation.opacity));
}
```

- 守卫链不变：`findClipWithTrack` → `clipEffectsPayloadProblem` → `isClipEffectsEligible`（视频轨上的可视片段，图片可）；锁定轨由 `findLockedTrackId` 拦截；`reconcile.ts` 已返回空集合（不重排）；`AgentEventRouter.ts:650` 已识别类型；`OperationApplier.ts` / `agent.ts` 共用 `applyClipEffectsToState`，两端天然同输入同输出。
- `trackPatch.ts` 的 `toSemanticItem` 已含 `opacity: roundForKey(item.opacity ?? 1)`（第 104 行），无需改；补一条回归测试钉住「Agent 轮结束后用户改了 opacity → 撤销该轮被冲突拒绝而不是静默抹掉」。

#### 2.3.3 新工具 `set_clip_opacity`（`clipEffectsTools.ts`）

```ts
const opacityParameters = Type.Object({
  clipIds: Type.Array(Type.String(), { minItems: 1, maxItems: MAX_CLIPS_PER_CALL,
    description: 'IDs of the video/image clips (from get_timeline) to make semi-transparent or opaque.' }),
  opacity: Type.Number({ minimum: 0, maximum: 1,
    description: 'Clip opacity 0..1: 1 = fully opaque (default), 0.5 = half-transparent overlay, 0 = invisible picture (audio still plays).' }),
}, { additionalProperties: false });
```

- `name: 'set_clip_opacity'`, `label: 'Set Clip Opacity'`。
- `description`（≤约 380 字符）：`Instant, no render: set the opacity of up to 12 existing video/image clips (0..1; 1 = opaque, 0.5 = see-through overlay for double-exposure, 0 = hidden picture; audio still plays). Opacity multiplies with fade/dissolve transitions. All-or-nothing: if any clip is refused (missing, locked, audio/subtitle) none changes. Does not move or resize clips.`（实现时保持单词级一致即可，测试只断 `NOT a cross-dissolve` 属于 transition 工具）。
- `execute`：
  1. 若 `params.opacity` 非有限或 <0 或 >1（schema 已拦，运行时再拒）→ `refusalEnvelope('user_input', { error_code: 'invalid_clip_opacity', error: 'opacity must be a number between 0 and 1.' })`；
  2. `clipIds = Array.from(new Set(params.clipIds))`；
  3. `operations = clipIds.map(clipId => ({ type:'update_clip_effects', clipId, opacity: params.opacity }))`；
  4. `findRefusals`（复用，`REFUSAL_TEXT` 不变：`clip-not-found / track-not-found / target-track-missing / invalid-time / locked-track`；`target-track-missing` 文案改为更中性的 `'only clips on a video track can take clip effects'`——两处测试只断言错误码/包含 clipId，不断言该句，若担心回归可保留原句不动）；
  5. `commit(context, toolCallId, operations)`；失败 `toolErrorResponse(failure)`；
  6. 成功返回：

```json
{ "success": true, "operations": [ { "type": "update_clip_effects", "clipId": "a", "opacity": 0.5 } ],
  "clips": [ { "id": "a", "name": "a" } ],
  "opacity": 0.5,
  "message": "Opacity 0.5 set on 1 clip(s); preview and export both use it." }
```

- 注册与清单：
  - `createClipEffectsTools` 返回 `[createSetCameraMotionTool(context), createSetClipTransitionTool(context), createSetClipOpacityTool(context)]`（顺序固定：新工具追加在末尾，`ToolActivationState.load('clip_effects')` 无 `tool_names` 时取前 4 个——3 个全部会在首轮 explore 后激活，`disclosure.test.ts:54/81` 的两处 `loaded` 期望数组改为三项）。
  - `tools/index.ts:582-585` 的 `timelineWriters` 加入 `'set_clip_opacity'`（否则 `effectsApplyUncertain` 拦截不到它）。
  - `trackPatch.ts:34-45` 的 `UNDOABLE_TOOL_NAMES` 加入 `'set_clip_opacity'`（否则 Agent 轮撤销不吃它）。

#### 2.3.4 界面写入口

**(a) slice（`store/slices/timelineSlice.ts`）**：接口与实现各增一项，位置紧邻 `updateItemCameraMotion` / `updateItemTransition`（约 `:65-70` 与 `:431` 之后）：

```ts
/** Write a clip's opacity [0,1] (null → default 1). Does not record history. */
updateItemOpacity: (itemId: string, opacity: number | null) => void;
```

```ts
updateItemOpacity: (itemId, opacity) => {
  const state = get();
  const found = state._aggregate.findItem(itemId);
  if (!found) { console.warn(`[timelineSlice] updateItemOpacity: item "${itemId}" not found.`); return; }
  found.item.opacity = opacity === null ? 1 : opacity;   // entity setter clamps [0,1]
  state._syncDerivedState();
},
```

**(b) 新 action 文件 `store/actions/setClipOpacity.ts`**（与 `setClipTransition.ts` 同构，函数签名如下）：

```ts
const OPACITY_EPSILON = 1e-4;

/** One undo step for a batch; skips items already at the target; edit-lock/locked-track/eligibility refused. */
export function setClipOpacityAction(get: () => TimelineStore, itemIds: string[], opacity: number): boolean

/** Live preview without history (drag / arrow keys); refused while the agent holds the edit lock. */
export function setClipOpacityPreviewAction(get: () => TimelineStore, itemId: string, opacity: number): void

/** Commit a gesture as ONE undo entry that reverts to `preGestureOpacity` (same pattern as commitTrackVolumeAction). */
export function commitClipOpacityAction(get: () => TimelineStore, itemId: string, preGestureOpacity: number, finalOpacity: number): void
```

实现规则（逐条落地，勿加新规则）：

- `clampOpacity = (v) => Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 1`。
- `setClipOpacityAction`：
  1. 空 `itemIds` 或非有限 `opacity` → `false`；
  2. `const state = get(); if (isEditLocked(state)) return false;`
  3. `targets = itemIds.filter(id => { const found = state._aggregate.findItem(id); if (!found) return false; if (!canApplyCameraMotion(found.item.toPlainObject(), found.track.toPlainObject())) return false; return Math.abs(found.item.opacity - clampOpacity(opacity)) > OPACITY_EPSILON; })`（与 `setClipTransitionAction:53-60` 同一谓词：可视片段 + 未锁轨）；
  4. `if (targets.length === 0) return false;`
  5. `state.recordAction('UPDATE_ITEM', { itemIds: targets, kind: 'OPACITY' });`
  6. `targets.forEach(id => get().updateItemOpacity(id, clampOpacity(opacity)));`
  7. `get().captureNextState(); return true;`
- `setClipOpacityPreviewAction`：`if (isEditLocked(get())) return;` 然后 `get().updateItemOpacity(itemId, clampOpacity(opacity))`（不记录历史；要求调用方 rAF 节流）。
- `commitClipOpacityAction`：先 `get().updateItemOpacity(itemId, clampOpacity(preGestureOpacity))` 把手势前值放回（不记历史），再 `if (isEditLocked(get())) return;`，再 `setClipOpacityAction(get, [itemId], finalOpacity)`——若最终值与手势前一致，action 返回 false 且无历史条目；若编辑锁中途被 Agent 拿走，store 停在手势前值且不产生条目（与 `commitTrackVolumeAction:105-114` 完全一致）。
- 在 `store/index.ts` 增加导出：`export { setClipOpacityAction, setClipOpacityPreviewAction, commitClipOpacityAction } from './actions/setClipOpacity';`。

**(c) 面板控件（`workbench/inspector/ClipInspector.tsx` 的 `VisualClipDetails`）**：

- 在 `InspectorRows` 内 `ImagePositionRow` 之后增加一行（仅视觉片段，含图片），并在 `InspectorActions` 上方放一个紧凑控件；为此新增一个文件内/同目录小组件 `OpacityControl`（可放新文件 `inspector/OpacityControl.tsx`，便于 `InspectorPanel.test.tsx` 的 `load()` 注册与单元测试；推荐新文件，避免 `ClipInspector.tsx` 继续膨胀）：
  - props：`{ itemId: string; opacity: number; disabledReason: string | null }`；
  - DOM：`<label htmlFor>` 文本 `t.workbench.inspector.opacity`；`<input type="range" min={0} max={1} step={0.05}>`（`aria-label` 同名标签，`disabled={disabledReason!==null}`，`title={disabledReason ?? undefined}`，`data-testid="clip-opacity-slider"`）；右侧 `<span className="ws-tabular">{Math.round(opacity*100)}%</span>`；再配一个 `<input type="number" min={0} max={1} step={0.05}>` 吗？**不需要**——滑块 + 百分数已满足可达性（原生 range 可键盘步进），不扩大实现面。
   - 状态与提交（照抄音量手势三分法）：`const [draft, setDraft] = useState(opacity)`；`useEffect` 在非聚焦拖动中跟随外部 `opacity`（undo / Agent 写入）刷新；`gestureStartRef = useRef<number | null>(null)`，仅在 `onPointerDown` / `onKeyDown` 且 ref 仍为 `null` 时，用 `useTimelineStore.getState()` 取该 item 的当前值记入手势前值（不是取 `draft`）；`onChange`（拖动 / 方向键）→ `if (disabledReason !== null) return;` 后 `setDraft(next)` + `setClipOpacityPreviewAction(() => useTimelineStore.getState(), itemId, next)`。
   - 〔v2 修订 RV-04，P1〕**提交路径必须带「进行中手势」守卫**（v1 原文让 `onPointerUp` 与 `onBlur` 都无条件 `commitClipOpacityAction(..., gestureStartRef.current, draft)`「然后清空 ref」：range 的 pointerUp 之后浏览器必然再触发 blur，此时 ref 已是 `undefined`，`preGestureOpacity` 落成 `undefined` → `clampOpacity` 回 1 被当作「手势前值」写回，留下一次值错误的额外撤销步骤）。规则如下，逐条落地：
     - `commitIfGesture()`：`if (gestureStartRef.current === null) return;` → `const pre = gestureStartRef.current; gestureStartRef.current = null; commitClipOpacityAction(() => useTimelineStore.getState(), itemId, pre, draft);`
     - `onPointerUp` / `onKeyUp` / `onBlur` 都调用 `commitIfGesture()`（后到的两个因 ref 已 `null` 而为 no-op）；
     - `onPointerCancel` / 组件卸载清理 / `window` 的 `blur`：`if (gestureStartRef.current === null) return;` → `const pre = gestureStartRef.current; gestureStartRef.current = null; commitClipOpacityAction(() => useTimelineStore.getState(), itemId, pre, pre);`（还原到手势前值，不产生历史）；
     - `disabled={disabledReason !== null}` 时所有 handler 首行 `if (disabledReason !== null) return;`（避免 disabled 态下的合成事件冒泡造成写入）；
     - `InspectorPanel` 的 `<ClipInspector key={item.id}>`（`InspectorPanel.tsx:97`）已负责换片重挂，`draft` / ref 随组件重建，**不要再加按 itemId 的手动重置 effect**〔v2 修订 RV-15〕。
   - `disabledReason` 优先取 `lockReason`（Agent 编辑锁），其次 `track.isLocked ? t.timeline.track.trackLocked : null`（与 `cameraReason` 同源，`ClipInspector.tsx:122`）；`track.type === 'video' && item.type === 'video'` 才渲染。
   - `VisualClipDetails` 传 `lockReason ?? (track.isLocked ? t.timeline.track.trackLocked : null)`。
   - 〔v2 修订 RV-11〕控件与 `ClipInspector` 统一从 **`../../timeline/store` 桶** 导入 `setClipOpacityPreviewAction` / `commitClipOpacityAction`（与 `AudioClipControls` 的导入路径一致；桶已在 §2.3.4 (b) 增加导出），不直接 import 深层文件——这样 `InspectorPanel.test.tsx` 的 `ModuleMap` 只需多 `'./OpacityControl'` 一条，无需为 action 文件另挂映射。
- **预览自动生效**：`tracks` 派生状态变化 → `CompositionAdapter.extractVideoSequences` / `extractImageSequences` 已把 `item.opacity` 放进序列（`CompositionAdapter.ts:181, 336`）→ `useTimelineComposition.compositorPassthroughFields` 的签名包含 `v.opacity` → 组合状态刷新；`useCompositionPlayback` 的图片叠加签名（`:644-661` 注释明列 `opacity`）亦包含它。无需改预览代码。
- **导出自动生效**：`toVideoCompositionItem` 用 `item.opacity ?? 1`（0 保留）；`toImageCompositionItem` 用 `effectiveImageOpacity(item.opacity)`；后端 `filtergraph_builder` 已有 `opacity<1` 走 alpha 链（`needs_alpha` + `colorchannelmixer=aa`）与 `opacity=0` 跳过输入的测试。无需改导出/后端。
- **持久化自动生效**：`TimelineRepository` 导出 `opacity: item.opacity`（`:288`）与导入 `opacity: item.opacity`（`:427`）已有；`TimelineItem` 实体 setter 钳制且 `toPlainObject` 仅 ≠1 输出（`:551`）。

**(d) i18n**：三处同步增加 `workbench.inspector.opacity`：
- 类型声明（`i18n.ts:3902` 附近，`cameraMotion: string;` 之后）：`opacity: string;`
- en（`:8601` 附近）：`opacity: 'Opacity',`
- zh-CN（`:13340` 附近）：`opacity: '不透明度',`
- 该键必须由 `OpacityControl` 真实渲染（否则撞 `noDeadI18nKeys.test.ts` 的死亡键棘轮）；不新增其他键，百分比直接由数值渲染。

### 2.4 紧凑关键帧摘要复用与数值约定

- `get_timeline` 与 `set_camera_motion` 回执共用同一个摘要函数（建议把 `describeCameraMotion` 从 `getTimeline.ts` 移到新小模块 `tools/cameraSummary.ts` 或留在 `getTimeline.ts` 并导出，二者择一但只保留一份实现；推荐新建 `tools/cameraSummary.ts`，避免 `clipEffectsTools.ts` 反向 import `getTimeline.ts` 拖入 `ItemPlacementService` 等查询依赖）。函数签名：

```ts
export function summarizeCameraMotion(motion: CameraMotion): {
  presetId: string; mode: CameraMotionMode; intensity: number; easing: CameraEasing;
  startOffset?: number; duration?: number;
  keyframeCount?: number;
  keyframes?: Array<Record<string, number | string>>;
}
```

- 数值不四舍五入（JSON 序列化原样）；`at` 已在 `normalizeCameraKeyframes` 中按 `floor(x·1e6+0.5)/1e6` 量化。`easing` 在曲线时取 `motion.easing`（= 首段缓动，D31 镜像）。
- `startOffset === 0` 视为缺省不输出；`duration` 显式给出即输出（即使等于 clip 时长）。负 `startOffset`（分割产物）照常输出。
- 曲线存在判据统一用 `hasKeyframeCurve`（`keyframes.length > 2`）；2 点镜像已被 normalize 删除，不输出 `keyframes`。

### 2.5 端到端操作序列

**Agent 场景 A（窗口运镜）**：用户：「开头 1 秒停住再慢慢推到 1.2 倍」→ Agent `explore_tools({category:'clip_effects'})` → 下一轮 `set_camera_motion({clipIds:['shot-1'], presetId:'push-in', intensity:0.8, startOffset:1})` → 工具 `buildCameraMotion` 走 `applyPreset('push-in','2d')` + 覆盖 + `sanitizeCameraMotion`（`startOffset:1` 保留，`duration` 缺省）→ 逐 clip `clampWindowForClip`（按各自时长夹 `w0`，不改 `duration:undefined`）→ `findRefusals` 全检 → `commit` 逐条 `context.updateTimeline(toolCallId, op)`（服务端本地副本 `applyClipEffectsToState` + `reconcile` 空集）→ 回执含 `operations` 批次 → `AgentEventRouter` 见 `result.operations` 走 `applyBatch`（浏览器 `OperationApplier` 同纯函数落地）→ 预览签名因 `cameraMotionFingerprint`（含 `startOffset`）变化重绘；导出 `toCameraMotionWire` 发 `start_offset: 1` → 后端 `resolve_window` 在 tLocal∈[0,1) 保持 1×、随后 1s→?（剩余窗口）推到 1.2×。`get_timeline` 回显 `{presetId:'push-in', mode:'2d', intensity:0.8, easing:'easeInOut', startOffset:1}`。

**Agent 场景 B（自定义曲线）**：用户：「0 到 1 秒快速拉近，中间慢一下，最后 1 秒回到原位，再往左摇」→ `set_camera_motion({clipIds:['shot-1'], presetId:'custom', mode:'2d', keyframes:[{at:0, scale:1, x:0.5, easing:'easeOut'}, {at:0.35, scale:1.3, x:0.5, easing:'linear'}, {at:0.65, scale:1.3, x:0.42, easing:'easeIn'}, {at:1, scale:1, x:0.38}]})` → `sanitizeCameraMotion` 归一化（排序、端点钉死、缓动补齐、镜像写 `start/end`）→ 若 2 点则退化为 start/end 两点（D38）→ `update_clip_effects` 同路径落地。

**Agent 场景 C（半透明叠影）**：用户：「把上层那个片段调到 50% 做叠影」→ `set_clip_opacity({clipIds:['overlay'], opacity:0.5})` → 每 clip 一个 `update_clip_effects{clipId, opacity:0.5}` → 校验（可视片段、未锁轨、opacity∈[0,1]）→ `applyClipEffectsToState` 写 `item.opacity = 0.5` → 预览该层 `globalAlpha = 0.5 × alphaFor`；导出 `opacity: 0.5` → 后端 `needs_alpha` 走 `colorchannelmixer=aa=0.5` 叠加下层；`get_timeline` 回显 `opacity: 0.5`；撤销按 `UNDOABLE_TOOL_NAMES` 整批恢复。

**界面场景 D（滑块调透明度）**：属性面板选中视频片段 → `OpacityControl` 滑块拖到 50%（拖动中 `setClipOpacityPreviewAction` 实时预览、无历史）→ 松手 `commitClipOpacityAction` 整手势一步撤销 → 预览/导出/保存重开均保留 0.5；Agent 持编辑锁时控件 disabled + `title` 为 `editLocked`；锁轨时 disabled + `trackLocked` 提示。

---

## 3. 文件 / 模块修改计划

| # | 文件 | 动作 | 意图 |
|---|---|---|---|
| 1 | `src/types/index.ts` | 修改 | `UpdateClipEffectsOperation` 增 `opacity?: number | null`（三态）及 JSDoc |
| 2 | `src/lib/video-editing-agent/clipEffectsOperation.ts` | 修改 | `EFFECT_FIELDS` 加 `opacity`；`clipEffectsPayloadProblem` 校验 0..1；`applyClipEffectsToState` 写/删 `item.opacity`（钳制） |
| 3 | `src/lib/video-editing-agent/tools/clipEffectsTools.ts` | 修改 | `cameraParameters` 增 `startOffset/duration/mode/keyframes` 与 `'custom'`；`PRESET_IDS` 派生；构建判定表、`clampWindowForClip`、紧凑 `camera` 回执；新增 `set_clip_opacity` 工具并追加到 `createClipEffectsTools` 返回数组 |
| 4 | `src/lib/video-editing-agent/tools/cameraSummary.ts` | 新建 | `summarizeCameraMotion`（`get_timeline` 与 `set_camera_motion` 回执共用，含 `compactStop`） |
| 5 | `src/lib/video-editing-agent/tools/getTimeline.ts` | 修改 | `describeCameraMotion` 改为调用 `summarizeCameraMotion`，删过时注释，更新工具 description 文案提及窗口/关键帧 |
| 6 | `src/lib/video-editing-agent/promptParts.ts` | 修改 | 用 §2.2.4 的 **793 字节**逐字文本替换 `CATEGORY_USAGE_HINTS[CLIP_EFFECTS]`（〔v2 修订 RV-06〕每 stop 仅 `at` 必填） |
| 7 | `src/lib/video-editing-agent/registry/categories.ts` | 修改 | `CLIP_EFFECTS` 描述改为 **58 字节**含 opacity 的新句（`'Camera motion, fade/dissolve, opacity; instant, no render.'`；现存为 68 字节，L0 净 −10 字节，不触碰 `promptBudgetRatchet` 基线）〔v2 修订 RV-05/RV-14〕 |
| 8 | `src/lib/video-editing-agent/tools/index.ts` | 修改 | `timelineWriters` 加入 `'set_clip_opacity'` |
| 9 | `src/lib/video-editing-agent/trackPatch.ts` | 修改 | `UNDOABLE_TOOL_NAMES` 加入 `'set_clip_opacity'` |
| 10 | `src/components/video/timeline/store/slices/timelineSlice.ts` | 修改 | 增接口 + 实现 `updateItemOpacity(itemId, opacity: number | null)` |
| 11 | `src/components/video/timeline/store/actions/setClipOpacity.ts` | 新建 | `setClipOpacityAction` / `setClipOpacityPreviewAction` / `commitClipOpacityAction`（同构 setClipTransition + 音量手势三分法） |
| 12 | `src/components/video/timeline/store/index.ts` | 修改 | 导出上述三个 action |
| 13 | `src/components/video/workbench/inspector/OpacityControl.tsx` | 新建 | 属性面板不透明度滑块（label + range + 百分数；预览/提交/还原手势；disabled 原因） |
| 14 | `src/components/video/workbench/inspector/ClipInspector.tsx` | 修改 | `VisualClipDetails` 渲染 `<OpacityControl>`（视觉片段、`lockReason` 与锁轨原因） |
| 15 | `src/lib/i18n.ts` | 修改 | 三处新增 `workbench.inspector.opacity`（类型 / en `'Opacity'` / zh-CN `'不透明度'`） |
| 16 | `src/lib/video-editing-agent/__tests__/clipEffects.test.ts` | 修改 | 增 `set_camera_motion` 窗口/关键帧/拒绝用例、`set_clip_opacity` 全链路与守卫用例、`update_clip_effects` opacity 载荷/三态/两端一致/撤销 |
| 17 | `src/lib/video-editing-agent/__tests__/clipEffects.disclosure.test.ts` | 修改 | `loaded` 期望改三项；**测试标题与断言体两处**改为 `3 个工具的 schema 合计 < 4 KiB（含关键帧高级参数）` 且 `< 4096`；提示字节 ≤800 且实测 793；第 19-32 行 L0 用例同步改：`<=90` 保留并新增 `expect(clip.description).toMatch(/opacity/i)`（原三条正则保留）；新增 `set_clip_opacity` 与关键帧字段（`at` 必填、其余可选）的 schema/提示锚点断言〔v2 修订 RV-14〕 |
| 18 | `src/lib/video-editing-agent/__tests__/clipEffects.agentLoop.test.ts` | 修改 | 增加一个脚本化回合调用 `set_clip_opacity`（或窗口运镜），断言 `offered` 含三工具、时间线落地 |
| 19 | `src/lib/video-editing-agent/__tests__/getTimeline.fields.test.ts`（或新文件 `getTimeline.cameraSummary.test.ts`） | 修改/新建 | 断言两点运动摘要含 easing/startOffset/duration（缺省不输出）、曲线含 keyframeCount 与紧凑 keyframes |
| 20 | `src/components/video/timeline/store/actions/__tests__/setClipOpacity.test.ts` | 新建 | 批量一步撤销、无变化不记历史、锁轨/音频/字幕/编辑锁拒绝、预览不记历史、commit 一步撤销回手势前值 |
| 21 | `src/components/video/timeline/store/__tests__/editLock.test.ts` | 修改 | `EDITS` 增 `['clip opacity', () => setClipOpacityAction(get, ['v1'], 0.5)]` |
| 22 | `src/components/video/workbench/__tests__/InspectorPanel.test.tsx` | 修改 | `ModuleMap` 注册 `setClipOpacity` 与 `OpacityControl`；新增选中视频显示滑块、滑动一步撤销、编辑锁/锁轨禁用用例 |
| 23 | `src/lib/video-editing-agent/__tests__/trackPatch.test.ts` | 修改 | 补「Agent 轮后用户改 opacity → 撤销冲突拒绝」回归（语义键已含 opacity） |

不改：后端 `composition/filtergraph_builder.py`、`composition/camera_motion.py`、`hooks/videoExportItems.ts`、`playback/*`、`TimelineRepository.ts`、`OperationApplier.ts`、`agent.ts`、`reconcile.ts`、`operationGuards.ts`（守卫零改动，复用原因码）。

---

## 4. 接口设计

### 4.1 Agent 工具 schema（`clip_effects` 类别，3 个工具）

**`set_camera_motion`（扩展后）**

```json
{
  "type": "object",
  "additionalProperties": false,
  "required": ["clipIds", "presetId"],
  "properties": {
    "clipIds": { "type": "array", "items": { "type": "string" }, "minItems": 1, "maxItems": 12 },
    "presetId": { "enum": ["none", "push-in", "pull-out", "pan-left", "pan-right", "pan-up", "pan-down", "zoom-pan-diagonal", "roll-slight", "dolly-in-3d", "dolly-out-3d", "orbit-left", "orbit-right", "tilt-down", "tilt-up", "parallax-push", "sway-3d", "custom"] },
    "intensity": { "type": "number", "minimum": 0, "maximum": 2 },
    "easing": { "enum": ["linear", "easeIn", "easeOut", "easeInOut"] },
    "startOffset": { "type": "number", "minimum": 0, "description": "Motion window start in clip seconds (e.g. hold 1s then push: 1)." },
    "duration": { "type": "number", "minimum": 0.05, "description": "Motion window length in seconds; omit for the rest of the clip." },
    "mode": { "enum": ["2d", "3d"], "description": "Only with keyframes or to override the preset mode." },
    "keyframes": {
      "type": "array", "minItems": 2, "maxItems": 8,
      "description": "Custom curve stops (advanced); replaces start/end. at is normalized 0..1 within the motion window.",
      "items": {
        "type": "object", "additionalProperties": false, "required": ["at"],
        "properties": {
          "at": { "type": "number", "minimum": 0, "maximum": 1 },
          "easing": { "enum": ["linear", "easeIn", "easeOut", "easeInOut"] },
          "scale": { "type": "number", "minimum": 1, "maximum": 4 },
          "x": { "type": "number", "minimum": 0, "maximum": 1 },
          "y": { "type": "number", "minimum": 0, "maximum": 1 },
          "roll": { "type": "number", "minimum": -45, "maximum": 45 },
          "rotateX": { "type": "number", "minimum": -45, "maximum": 45 },
          "rotateY": { "type": "number", "minimum": -45, "maximum": 45 },
          "dolly": { "type": "number", "minimum": -0.6, "maximum": 0.6 }
        }
      }
    }
  }
}
```

（实际由 `CAMERA_PRESETS`、`CAMERA_RANGES`、`CAMERA_MAX_KEYFRAMES`、`MIN_WINDOW` 派生；上面是期望的等价形状，不得手抄数字。）

**`set_clip_transition`**：不变。

**`set_clip_opacity`（新增）**

```json
{
  "type": "object",
  "additionalProperties": false,
  "required": ["clipIds", "opacity"],
  "properties": {
    "clipIds": { "type": "array", "items": { "type": "string" }, "minItems": 1, "maxItems": 12 },
    "opacity": { "type": "number", "minimum": 0, "maximum": 1 }
  }
}
```

### 4.2 错误码（不新增 UI 拒绝原因码）

| 场景 | 工具返回 |
|---|---|
| `presetId:'none'` 同时给窗口/关键帧/mode、`presetId:'custom'` 缺 `keyframes`、`startOffset<0`、`duration<0.05`、`sanitizeCameraMotion` 失败 | `success:false, error_code:'invalid_camera_motion', failureClass:'user_input'`（`refusalEnvelope`） |
| 未知 `presetId` | `success:false, error_code:'unknown_camera_preset', failureClass:'user_input'`（不变） |
| `opacity` 越界（绕过 schema） | `success:false, error_code:'invalid_clip_opacity', failureClass:'user_input'` |
| 任一 clip 不可写（缺失/锁轨/音频/字幕） | `success:false, error_code:'clip_effects_refused', failureClass:'user_input'`，点名 clipId 与原因，整批不落地 |
| 时间线回执 `applied:false` | `success:false, error_code:'clip_effects_apply_refused', failureClass:'validation'` |
| 守卫层看到坏 `opacity` / 空效果载荷 | `validateOperationTargets` → `{ok:false, reason:'invalid-time'}`（不新增 `OperationRejectReason`） |

### 4.3 Timeline 操作接口

```ts
// src/types/index.ts
interface UpdateClipEffectsOperation {
  type: 'update_clip_effects';
  clipId: string;
  cameraMotion?: CameraMotion | null;
  transitionIn?: ClipTransition | null;
  transitionOut?: ClipTransition | null;
  opacity?: number | null;             // 0..1；null 清除（回到 1）
}
```

服务端本地副本（`agent.ts::applyOperationLocally`）与浏览器 `OperationApplier.apply` 共用 `applyClipEffectsToState`；批量仍通过工具结果 `result.operations` 数组（`AgentEventRouter` 统一 `applyBatch`，整批撤销一步）。

### 4.4 Store / UI 接口

```ts
// timelineSlice
updateItemOpacity(itemId: string, opacity: number | null): void;

// store/actions/setClipOpacity.ts (re-exported from store/index.ts)
setClipOpacityAction(get, itemIds: string[], opacity: number): boolean;
setClipOpacityPreviewAction(get, itemId: string, opacity: number): void;
commitClipOpacityAction(get, itemId: string, preGestureOpacity: number, finalOpacity: number): void;
```

`OpacityControl` DOM 契约（给 `InspectorPanel.test.tsx`）：`<label>` 文本 = `t.workbench.inspector.opacity`；`<input type="range" min=0 max=1 step=0.05 data-testid="clip-opacity-slider">`，`aria-label` 与 label 文本一致、`disabled` 由 `disabledReason` 决定；右侧百分数 `<span>` 显示 `Math.round(opacity*100)+'%'`。

### 4.5 `get_timeline` 回显形状（模型可见）

```json
"cameraMotion": {
  "presetId": "custom", "mode": "2d", "intensity": 1, "easing": "easeOut",
  "startOffset": 1, "duration": 3,
  "keyframeCount": 3,
  "keyframes": [
    { "at": 0, "easing": "easeOut", "scale": 1 },
    { "at": 0.5, "easing": "linear", "scale": 1.3, "x": 0.5 },
    { "at": 1, "scale": 1.3 }
  ]
}
```

两点运动：`{ "presetId": "push-in", "mode": "2d", "intensity": 0.8, "easing": "easeInOut", "startOffset": 1 }`（`startOffset:0` 不输出；无曲线不输出 `keyframes/keyframeCount`）。`opacity` 回显规则不变（仅 ≠1 时输出 `opacity: 0.5`）。

---

## 5. 数据模型

| 结构 | 字段 | 类型 / 默认 | 说明 |
|---|---|---|---|
| `CameraMotion`（不改结构） | `startOffset?` | number，缺省 = 窗口从 clip 起点（0）开始；允许负（分割右半段） | 工具输入只允许 ≥0；`sanitizeCameraMotion` 保留任意有限数 |
| | `duration?` | number > 0，缺省 = clip 剩余时长（`resolveWindow` 计算） | 工具显式给时按 clip 时长夹到 `[MIN_WINDOW, clipDuration - w0]`；无显式时保持 undefined |
| | `keyframes?` | 2–8 个 `CameraKeyframeStop`：`at`[0,1] 首 0 末 1、七分量受 `CAMERA_RANGES` 约束、`easing?` 仅非末帧有意义；2 点时被规范化删除（D38） | 存的是**未乘 intensity** 的轨迹值（D35），镜像写入 `start/end/easing`（D31） |
| | `intensity` | [0,2]，默认 1 | 全局倍率，作用在 `traj−S0` 上；不得预乘进 keyframes |
| | `mode` | `'2d'|'3d'` | `2d` 时 3D 分量恒为 0（normalize/sanitize 双处钳制） |
| `TimelineItem.opacity`（不改结构） | `opacity?` | 0..1；缺省/`undefined` 等效 1；实体 setter 钳制；`toPlainObject`/`get_timeline` 仅在 ≠1 时写出 | 与转场 alpha 相乘：`effective = clamp01(opacity × alphaFor)`；opacity=0 画面跳过但音频照常 |
| `UpdateClipEffectsOperation.opacity?` | 三态 | 缺省：不动；`null`：删除字段（回默认 1）；number：`clamp01` 后写入 | 无 DB 变更；项目 JSON 持久化路径已有 `opacity` 字段与导入回填 |

不变量：
1. `update_clip_effects` 永不改变任何 item 的 `startTime` / `duration` / 轨道顺序（`reconcile.ts` 返回空集合已保证）。
2. `applyClipEffectsToState` 对 `opacity` 与 `cameraMotion` 都做幂等写：同一值重复写入不改语义。
3. 两端一致：同一操作在 `agent.ts` 本地副本与 `OperationApplier` 产生的 `tracks` 深等（通过同一纯函数保证）。
4. 〔v2 修订 RV-12〕`opacity === 1` 时语义上等同缺省，但写入端**照写 `item.opacity = 1`**，只有 `null` 才 `delete item.opacity`（实体 `toPlainObject` 仅在 ≠1 时输出、`get_timeline` 亦只在 ≠1 时回显，无需加特判）；工具不会把 1 写成 ±Infinity/NaN（钳制）。

---

## 6. 测试与验收条件

### 6.1 必须新增/更新的自动化测试

| 文件 | 用例（名称与断言要点） |
|---|---|
| `clipEffects.test.ts` | ① 「startOffset/duration 写入并原样落在 cameraMotion」：`execute({clipIds:['a'],presetId:'push-in',startOffset:1,duration:2})` → `findItem(...).cameraMotion` 匹配 `{presetId:'push-in', startOffset:1, duration:2}`，layout 逐位不变；② 「窗口按各 clip 时长夹取并 note 点名」〔v2 修订 RV-02：原期望值算错——`w0 = min(2.8, clipDuration − 0.05)`，a(3s) 的 2.95 > 2.8 故 startOffset 不被改，只有 duration 被夹〕：clip a 3s、img 4s，`startOffset:2.8, duration:5` → **a 的 `startOffset=2.8, duration=0.2`、img 的 `startOffset=2.8, duration=1.2`**，`note` 逐 clip 写出实际值（`a` 与 `img` 均在 note 中）；③ 「自定义 3 点曲线经 normalize 落地」：keyframes at=[0,0.5,1]、mode 推断/显式 2d，写后 `keyframes` 长 3、首 `at=0` 末 `at=1`、`presetId:'custom'`、`start/end` 与首末镜像、末帧无 easing；④ 「2 点 keyframes 退化为 start/end 两点（D38）」：`keyframes[1]` 缺省、`sanitizeCameraMotion` 后 `keyframes` undefined；⑤ 「3D keyframe 自动 mode:'3d' / 显式 mode:'2d' 时 3D 分量归零」**（含 presetId:'push-in' + 带 rotateY 的 keyframes → 推断为 3d 且 rotateY 保留——RV-01 的回归钉）**；⑥ 「intensity 不双乘」：给 `intensity:0.5` + 3 点 keyframes，存下的 stop 值不被乘（等于输入），resolved 由 `keyframeAtTrajectory` 施加；⑦ 拒绝表：`presetId:'none'` 带 startOffset、`presetId:'custom'` 无 keyframes、`startOffset:-1`、`duration:0.01` → `invalid_camera_motion`；未知 `whoosh` → `unknown_camera_preset`（**且 `custom` 不落进 unknown——RV-07 回归钉**）；⑧ AJV 校验（`validateToolArguments`）：keyframes 1 项 / 9 项 / at=1.5 / scale=9 → 抛错；合法 3 点 + startOffset 通过，**且 `{at:0}` 与 `{at:1, scale:1.2}` 这种只给 `at` 的 stop 必须通过（RV-06 回归钉）**；⑨ 「set_clip_opacity 多 clip 写入 0.5、operations 批次、layout 不变、两端 tracks 深等」；⑩ 「set_clip_opacity 任一 clip 被拒（voice/frozen/ghost）→ 整批不落地」；⑪ 「set_clip_opacity 参数校验：opacity -0.1 / 1.1 / 缺省 / 13 个 clipIds 抛错，空 clipIds 抛错」；⑫ 「update_clip_effects 守卫：opacity 2 / NaN / '0.5' 字符串 → invalid-time；opacity 0.3 合法；空载荷仍 invalid-time」；⑬ 「三态：opacity 缺省不动已有 0.3，null 清除字段，number 覆盖；撤销还原」；⑭ 「UNDOABLE_TOOL_NAMES 含 set_clip_opacity；effectsApplyUncertain 下 set_clip_opacity 被 EFFECT_TIMELINE_RESYNC_REQUIRED 拦截；AgentEventRouter 单条 operation 路径写 opacity」；⑮ 「既有 2 点预设行为不回归」：原有用例全绿，`set_camera_motion` 预设默认结果无 startOffset/duration/keyframes 多出（除摘要新增 easing 字段——回执 `camera` 断言用 `toMatchObject` 兼容） |
| `clipEffects.disclosure.test.ts` | `loaded` 期望 `['set_camera_motion','set_clip_transition','set_clip_opacity']`（两处）；schema 合计 `< 4096` 字节（原 2560 改为 4096，测试标题同步写明「3 个工具含关键帧高级参数」）；`bytes(getCategoryUsageHints('clip_effects')) <= 800` 仍成立（实测 793）且含 `startOffset`、`keyframes`、`set_clip_opacity`、`set_camera_motion`、`no render`、`set_clip_transition(clipIds<=12`、`NOT a cross-dissolve`、`transitionIn?/transitionOut?`，不含 `set_clip_transition(clipId,` 与 `in?/out?`；`cameraParameters` schema 含 `keyframes/startOffset/duration/mode/custom`，**每个 keyframe stop 的 `required` 仅 `['at']`（RV-06 回归钉）**，`opacityParameters` schema 含 `clipIds/opacity` 且 `additionalProperties:false`；L0 描述 `<=90` 字节且命中 `/camera/i`、`/fade|dissolve/i`、`/no render/i`、`/opacity/i`（更新第 19-32 行用例） |
| `clipEffects.agentLoop.test.ts` | 现有「explore → set_camera_motion + set_clip_transition」保持；`offered` 追加断言含 `set_clip_opacity`；新增脚本化回合验证 `set_clip_opacity` 真实写入时间线与 `get_timeline` 能回显 `opacity:0.5`、`startOffset`、`keyframes` 摘要 |
| `getTimeline.fields.test.ts`（或新 `getTimeline.cameraSummary.test.ts`） | 两点运动：无 startOffset 时摘要无 `startOffset`、`duration:undefined` 不输出、`easing` 存在；`startOffset:1,duration:2` 时输出；曲线：`keyframeCount`、`keyframes` 每项仅含 `at`+非默认分量+`easing`；默认帧分量不出现于 stop；`opacity` 仅 ≠1 输出（既有断言保持） |
| `store/actions/__tests__/setClipOpacity.test.ts`（新建） | ① 批量 `[a,b]` 设 0.5 → 两 item opacity 0.5，`canUndo` 历史长度 +1，一次 `undoAction` 全还原；② 目标值等于现值（含 `1` 对 `undefined` 实体 1）→ 返回 false 且历史不增；③ 锁轨（track.isLocked）→ false 不改；④ 音频片段 / 字幕 item → false；⑤ `externalEditLock='agent'` 下 action/preview/commit 全拒且无历史；⑥ `setClipOpacityPreviewAction` 改 store 不增历史；⑦ `commitClipOpacityAction(get,id,1,0.5)` 后一步撤销回到 1（不是中间预览值）；⑧ commit 时已被编辑锁占用 → store 回到 preGesture 值且无历史；⑨ 0 与 1 边界可写（0 不被 `??` 兜成 1） |
| `store/__tests__/editLock.test.ts` | `EDITS` 增 `['clip opacity', () => setClipOpacityAction(get, ['v1'], 0.5)]`（现有逐项断言自动覆盖） |
| `workbench/__tests__/InspectorPanel.test.tsx` | `ModuleMap` 增加 `'../../timeline/store/actions/setClipOpacity': setClipOpacityModule` 与 `'./OpacityControl': opacityControlModule`（`load('./OpacityControl', opacitySource)`）；新增：选中 `vid-1` 渲染 `en.workbench.inspector.opacity` 的 range 且初始值 1；`fireEvent.change(slider,{target:{value:'0.5'}})` + `pointerUp`（或 `blur`）后 store 中 `vid-1.opacity` 为 0.5 且 `canUndo` 为 true；编辑锁下 slider `disabled` 且 title 为 `editLocked`；锁轨下 disabled 且 title 为 `trackLocked`；选中音频/字幕后不渲染 opacity 控件 |
| `trackPatch.test.ts` | 新回归：「agent 轮结束后用户把某 clip opacity 改成 0.7 → `revertTrack` 返回 `{ok:false}` 冲突列表含该轨（语义键已含 opacity）」，防止将来有人从 `toSemanticItem` 删掉 `opacity` |

### 6.2 验收条件（Definition of Done）

1. **Agent 窗口运镜**：`set_camera_motion({clipIds, presetId:'push-in', intensity, startOffset:1, duration:2})` 成功，存储的 `cameraMotion.startOffset===1`、`duration===2`，`get_timeline` 回显两者；预览与导出（`progressAt`/`resolveWindow`、`toCameraMotionWire.start_offset/duration`）行为一致：窗口外停首/末帧，窗口内走完曲线。
2. **Agent 自定义关键帧**：`set_camera_motion({clipIds, presetId:'custom', mode, keyframes:[...3..8 项]})` 成功，经 `sanitizeCameraMotion`/`normalizeCameraKeyframes` 规范化后写入时间线，`get_timeline` 摘要含 `keyframeCount` 与紧凑 `keyframes`；2 点输入按 D38 退化；越界/非法输入被拒绝或钳制，不产生静默错误。
3. **Agent 透明度**：`set_clip_opacity({clipIds, opacity:0.5})` 写入 `item.opacity=0.5`，`get_timeline` 回显 `opacity:0.5`，预览（`assembleLayers` 的 `opacity=clamp01(itemOpacity×alpha)` 与 `ImageOverlayLayer` 的 `effectiveImageOpacity`）和导出（`videoExportItems` 的 `opacity ?? 1` → 后端 `colorchannelmixer=aa`）自动生效；`opacity:0` 不失效（保留 0，不兜成 1）。
4. **界面透明度**：属性面板选中视觉片段出现不透明度滑块，拖动即时预览、松手一步撤销；Agent 编辑锁/锁轨时禁用并给出原因；改动持久化（`TimelineRepository` 已有）后重开保留。
5. **守卫与撤销**：所有写入口（Agent 工具、UI action）均拒绝锁定轨、非视觉片段与 Agent 编辑锁；`update_clip_effects` 撤销整批一步；`trackPatch` 语义键可检测用户对 opacity 的手工修改；`reconcile` 不重排任何片段（布局逐位不变）。
6. **渐进展露与预算**：`clip_effects` 仍为按需类别，首轮不暴露 schema，`explore_tools` 后 3 个工具全部可执行；L0 描述 ≤90 字节；用法提示 ≤800 字节且既有锚点全部保留；3 工具 schema 合计 <4096 字节。
7. **门禁**：`npx vitest run --environment node src/lib/video-editing-agent/__tests__/clipEffects*.test.ts src/lib/video-editing-agent/__tests__/getTimeline.fields.test.ts src/lib/video-editing-agent/__tests__/trackPatch.test.ts` 全绿；`npx vitest run src/components/video/timeline/store/actions/__tests__/setClipOpacity.test.ts src/components/video/timeline/store/__tests__/editLock.test.ts src/components/video/workbench/__tests__/InspectorPanel.test.tsx` 全绿；`npm run type-check` 0 错；`npm run lint` 0 错；`src/lib/__tests__/noDeadI18nKeys.test.ts` 通过（新键真实渲染，棘轮不升）。〔v2 修订 RV-05〕`npx vitest run --environment node src/lib/video-editing-agent/__tests__/promptBudgetRatchet.test.ts` **在仓库当前状态下已经是红的**（`coreWorkflowTools: 9600 > 9536`、`noIndexTotal: 18550 > 18486`，与本设计无关，为既有基线漂移）——本设计的 L0 净变化为 **−10 字节**（`clip_effects` 目录行 68→58），**不得**通过 `WRITE_PROMPT_BUDGET_BASELINE=1` 重写 `prompt-budget-baseline.json` 使其变绿；该条门禁单独记录为「既有红，与本设计无关」，不阻塞本设计验收。
8. **非目标**：不改后端、不改渲染数学、不改数据库、不新增 `OperationRejectReason`、不新增 `clip_effects` 以外的工具类别。

---

## 7. 风险与缓解

| 风险 | 影响 | 缓解 |
|---|---|---|
| **渐进披露预算被突破**：`clip_effects` 的用法提示硬上限 800 字节（现有测试）、L0 类别描述 ≤90 字节、工具 schema 合计测试原 2560 字节 | 超限即测试红或被上游截断，模型看不到关键说明 | 提示使用 §2.2.4 的**逐字压缩文本**（〔v2 修订 RV-06〕实测 **793 字节** ≤ 800）；描述 **58 字节**（≤90，较现状 −10 字节）；schema 预算测试明确改为 `<4096` 并在测试名注明新增关键帧高级参数的原因；`keyframes` 分量全部由常量派生（`Object.entries(CAMERA_RANGES)`），每个 stop 只把 `at` 设为必填，不写多余 description；禁止在 schema 里塞示例对象 |
| **intensity 双乘**：把 intensity 乘进 keyframes 后，`keyframeAtTrajectory` 再次乘，画面幅度错 | 静默视觉错误（最坏一类） | 构建时**绝不**改 stop 分量；keyframes 走 `sanitizeCameraMotion` 原样入；加 ⑥ 号测试「intensity=0.5 时 stop 值不被乘」 |
| **2 点曲线被 D38 删除 `keyframes`**：模型传入恰好 2 个 keyframes 后看到回执/摘要里没有 `keyframes`，困惑或以为失败 | 模型重试 | 回执带 `keyframeCount:2`；工具 description/提示写明「2 stops collapse to start/end (identical to a preset)」；测试 ④ 钉住 |
| **presetId 与 keyframes 同时给的优先级不明**：不同实现各写一套 | 行为不一致 | §2.2.2 判定表逐条定义（〔v2 修订 RV-01/RV-07〕）：判定顺序 `none` → `custom` → `findPreset` → 未知 id；`none` 带其他参数=拒绝；`custom` 必须有 keyframes；预设 id + keyframes → 曲线替换起终点、存储 `presetId:'custom'`；**`mode` 全节唯一规则**：`params.mode ?? (任一 stop 带非零 rotateX/rotateY/dolly ? '3d' : preset?.mode ?? '2d')`，显式 `'2d'` 归零 3D 分量并在 `note` 说明 |
| **窗口夹取因 clip 时长为 0 或不同产生漂移**：同一 motion 对 12 个不同时长 clip 直接写入会越界或丢窗口 | 部分 clip 画面错误 | `clampWindowForClip` 逐 clip 计算并记 `clampedClipIds`；`note` **逐 clip 写出实际生效值**（`startOffset=… duration=…`，〔v2 修订 RV-03〕），回执 `camera` 只回显请求值（`operations` 为唯一权威）；`findRefusals` 在构建前拦住不存在的 clip；`duration` 未显式给时保持 `undefined` 让 `resolveWindow` 自行按各自时长求解；测试 ② 已按实算修正（〔v2 修订 RV-02〕） |
| **opacity 0 被 `||` 吞** | 用户设 0 却全不透明 | 所有新代码用 `??` 与显式 `!== undefined`；`applyClipEffectsToState`/`updateItemOpacity` 用 `Math.min(1,Math.max(0,v))`；加 0/1 边界测试；不动既有 `effectiveImageOpacity` |
| **滑块拖动产生几十条撤销历史** / **blur 二次提交写坏手势前值** | Ctrl+Z 一步步倒；或 pointerUp 后的 blur 把 `undefined` 当 pre 值写回 | 采用「预览不记历史 + commit 还原手势前值再记录一步」三分法（照 `trackVolume`）；〔v2 修订 RV-04〕`commitIfGesture` 以 `gestureStartRef !== null` 为唯一提交条件并在提交时立即置 `null`，blur / keyUp 后到为 no-op，cancel/卸载/失焦走「还原不记历史」；测试 ⑦ 钉住「一步回到 1」 |
| **Agent 编辑锁 / 锁轨被绕过**：新工具或新 UI action 未接守卫 | 用户与 Agent 同时写坏时间线 | 工具复用 `findRefusals`（含 `findLockedTrackId`）与 `isClipEffectsEligible`；UI 三个 action 首行 `isEditLocked` + `canApplyCameraMotion` 过滤（与 `setClipTransitionAction` 同源）；`editLock.test.ts` 的 `EDITS` 增条目；`timelineWriters` 加入 `'set_clip_opacity'` 使 `effectsApplyUncertain` 也拦截 |
| **忘记登记造成静默失效**：`UNDOABLE_TOOL_NAMES` 漏加 → Agent 轮撤销不吃 opacity；`AgentEventRouter.isTimelineOperation` / `reconcile` 已有 `update_clip_effects` 无需改；`tools/index.ts` 的 `timelineWriters` 漏加 → 不确定状态不拦 | 撤销或熔断保护缺口 | 修改计划表显式列出 8/9 两个登记点与对应测试（⑭） |
| **`get_timeline` 回放膨胀**：每段曲线输出 8 个完整 stop × 7 字段 | 40 片段回放超预算 | 紧凑 stop：只输出 `at`、非空 `easing` 与非默认分量（`KEYFRAME_EPSILON` 比较）；两点运动不输出 `keyframes`；`describeCameraMotion` 仅新增少量标量字段 |
| **i18n 死亡键棘轮**：新增 `workbench.inspector.opacity` 未渲染/未同步三处 | `noDeadI18nKeys.test.ts` 红 | 三处同时加、由 `OpacityControl` label 真实渲染；不在别处加任何多余键 |
| **`InspectorPanel.test.tsx` 源码编译模块图缺项**：新组件/action 未注入 ModuleMap 导致测试炸 | 测试失败 | 计划表第 22 行明确补 `ModuleMap` 与 `load('./OpacityControl', ...)`；〔v2 修订 RV-11〕`OpacityControl` 统一从 `../../timeline/store` 桶导入 action（与 `AudioClipControls` 同路径），故无需为 action 文件另挂映射；组件只依赖 `react`、`LocaleContext`、store 桶与 `OpacityControl` 自身 |
| **既有测试假绿**：旧 `clipEffects.test.ts` 只断言 `presetId/intensity/easing`（`toMatchObject`），新字段加入不报；`schema` 大小断言会因新工具/关键帧变红 | 要么漏测要么阻塞 | 逐条更新 `disclosure.test.ts` 的 `loaded` 与 4096 预算；所有新行为有正反用例；既有断言保持（`enabled` 的「预设 enum 由 CAMERA_PRESETS 派生并含 none」为 `toContain`，加 `'custom'` 不会破坏） |
| **分割/修剪后窗口重定基**：显式 `duration` 的窗口在拆分时由 `rebaseCameraMotionForSplit` 保留，右半段 `startOffset` 变负 | 用户以为坏 | 这是既有语义（`splitRebase.ts` 注释与测试），文档与提示写明「Do this after the cut is final: resize/split re-bases the window」；工具输入仍只许 `startOffset ≥ 0`，负值只来自分割产物 |
| **Windows/命令环境**：测试需 `--environment node` 才避开 `node:crypto` 外部化（实测默认 jsdom 下 `clipEffects.disclosure.test.ts` 报 `No such built-in module: node:`） | 误以为测试坏了 | 验收命令统一带 `--environment node`；本轮已实测：`clipEffects.disclosure.test.ts` 9/9、`clipEffects.test.ts` 36/36 通过。〔v2 修订 RV-05〕另：`promptBudgetRatchet.test.ts` 当前为**既有红**（与本设计无关），不得靠重写基线变绿；本设计 L0 净 −10 字节 |

---

## 8. 附：本轮已实测的基线事实（供实施者复核）

- `clipEffects.disclosure.test.ts` 在 `--environment node` 下 9 passed；默认 jsdom 下失败于 `node:crypto` 外部化（非本设计引入）。
- `CATEGORY_USAGE_HINTS[CLIP_EFFECTS]` 当前拼接后实测 UTF-8 **667 字节**；§2.2.4 的替换文本〔v2 修订 RV-06 后〕实测 **793 字节 ≤ 800**，且包含全部 5 个既有锚点、不含 2 个禁用串（v1 写的 789 对应的是未修正 `?` 的旧文本）。
- `clip_effects` 新 L0 描述（`'Camera motion, fade/dissolve, opacity; instant, no render.'`）实测 **58 字节 ≤ 90**，命中 `/camera/i`、`/fade|dissolve/i`、`/no render/i`、`/opacity/i`；现存句为 68 字节，故 L0 净 **−10 字节**（v1 写的 70 字节与实测不符）。〔v2 修订 RV-05/RV-14〕
- `src/lib/video-editing-agent/__tests__/clipEffects.test.ts` 383 行、`clipEffects.disclosure.test.ts` 127 行、`clipEffects.agentLoop.test.ts` 84 行、`InspectorPanel.test.tsx` 279 行；`ClipInspector.tsx` 250 行、`clipEffectsTools.ts` 294 行、`clipEffectsOperation.ts` 102 行。
- `UpdateClipEffectsOperation` 定义在 `src/types/index.ts:247-253`；`EFFECT_FIELDS` 在 `clipEffectsOperation.ts:25`（第 58 行附近 `present` 过滤、第 60-67 行 payload 校验）；`timelineWriters` 在 `tools/index.ts:582-585`；`UNDOABLE_TOOL_NAMES` 在 `trackPatch.ts:34-45`；`loaded` 断言在 `clipEffects.disclosure.test.ts:54, 81`；schema 大小断言在 `:61-66`；`describeCameraMotion` 在 `getTimeline.ts:19-21`（注释「keyframes would bloat … never model-editable」需删）。
- 〔v2 修订 RV-05〕`promptBudgetRatchet.test.ts` 当前为 **既有红**（`coreWorkflowTools: 9600 > 9536`、`noIndexTotal: 18550 > 18486`）；`clip_effects` 不在 `CORE_TOOLKIT_TOOL_NAMES`（19 项），故工具 description 变化不进 L0 的 `coreWorkflowTools` 段；本设计 L0 只动 `categories.ts` 的 `clip_effects` 行（68→58 字节）。
- `ToolActivationState.load` 缺省 `available.slice(0, 4)`，3 个 clip_effects 工具全部会在一次 `explore_tools` 后激活；`clipEffects.disclosure.test.ts` 在 `--environment node` 下当前 9/9 通过，`clipEffects.test.ts` 36/36 通过（本轮实测）。


---

## 评审结论

**有条件通过**（approved with conditions）。

设计整体成立：两处缺口与现状事实核对无误（`CameraMotion` 的 `startOffset/duration/keyframes`、`sanitizeCameraMotion`/`normalizeCameraKeyframes` 写入门、`TimelineItem.opacity` 的预览/导出/持久化/回显全链路均已存在，缺的正是写入端），方案只补写入端、不动后端/渲染数学/数据库/拒绝原因码，范围与仓库既有约定（渐进披露预算、三态操作、编辑锁与锁轨守卫、整批一步撤销、`trackPatch` 语义键、i18n 死亡键棘轮）一致，属恰当规模。

本轮共记录 15 条评审意见（P1×8、P2×7），**全部已在 v2 正文落地**，无未解决的 P0/P1：

- **RV-01**（mode 推断两套规则矛盾）→ §2.2.2 统一为一条规则（3D 分量优先于预设默认 mode）。
- **RV-02**（窗口夹取测试期望算错）→ §6.1 用例 ② 修正为 `a: startOffset 2.8 / duration 0.2`、`img: startOffset 2.8 / duration 1.2`。
- **RV-03**（回执 `camera` 与逐 clip 夹取不一致）→ `camera` 回显请求值，`note` 逐 clip 给出实际生效值。
- **RV-04**（`OpacityControl` 提交缺「进行中手势」守卫）→ 新增 `commitIfGesture()` 与 disabled/cancel/卸载规则。
- **RV-05**（门禁缺既有红测试、§8 数字失实）→ §6.2 第 7 条与 §8 明确 `promptBudgetRatchet.test.ts` 为既有红、不得重写基线；实测数字改正为 793 / 58 字节。
- **RV-06**（提示把非必填 stop 分量写成必填）→ §2.2.4 逐字文本改为 `scale?, x?, y?, roll?, rotateX?, rotateY?, dolly?`（793 字节，锚点保持）。
- **RV-07**（`custom` 会被 `findPreset` 先截走）→ 判定顺序定死为 `none` → `custom` → `findPreset` → 未知 id。
- **RV-08**（回执 `message` 与存储的 `presetId:'custom'` 不一致）→ 传 keyframes 时改文案。
- RV-09..RV-15（P2）：`duration` 下限定为 `MIN_WINDOW`；`none`+`mode` 拒绝文案点名改法；`OpacityControl` 统一走 store 桶导入；`opacity:1` 照写不特判；`intensity:0`+曲线语义写明；disclosure 测试标题与 L0 `/opacity/i` 用例补齐；`key` 重挂复用说明。

**放行条件（实施节点须一并满足）**：
1. 交付实现时按 §6.1 新增/更新全部用例（含 RV-01/02/06/07 的回归钉），并按 §6.2 第 7 条执行门禁；
2. 不得修改后端、渲染数学、数据库与 `OperationRejectReason`；除 §3 计划表列出的文件外不得扩大改动面；
3. §2.2.4 的用法提示必须在 `--environment node` 下实测 `bytes <= 800`（当前 793），L0 描述 `<= 90` 字节（当前 58）；
4. `promptBudgetRatchet.test.ts` 的既有红另行跟踪，不得在本任务内通过重写 `prompt-budget-baseline.json` 使其变绿。


---

## 实施过程发现的方案缺陷

实施节点按 §2/§3 落地时发现两处设计细节需要修正，均已在代码中按修正后方案实现（测试已钉住）：

1. **窗口夹取产生浮点噪声**：§2.2.2 的 `wd = min(duration, clipDuration − w0)` 在 `clipDuration=3, w0=2.8` 时算得 `0.20000000000000018`，而 §6.1 用例 ② 期望 `duration: 0.2` 的逐值相等断言必红。修正：`clampWindowForClip` 对 `startOffset` / `duration` 按微秒量化（`floor(v·1e6 + 0.5) / 1e6`，与 `normalizeCameraKeyframes` 的 `at` 量化同法），测试 ② 通过。`get_timeline` 与回执 `note` 显示的都是 `0.2`。
2. **三工具 schema 合计按 §4.1 描述逐字实现为 4435 字节（> 4096）**：主要来自 `set_camera_motion`（2952B）与字段 description。修正：压缩 `presetId` / `startOffset` / `duration` / `keyframes` / keyframe stop 的 description（保留语义：例 `startOffset 1`、`custom + keyframes`、`at 0..1 in the window`），压缩后实测 **4050 字节 < 4096**（`set_camera_motion` 2590、`set_clip_transition` 1014、`set_clip_opacity` 442）；§6.1/§6.2 的 `<4096` 与 `at` 仅必填的回归钉均通过。
