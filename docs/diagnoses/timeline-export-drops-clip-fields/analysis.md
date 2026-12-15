# 诊断报告：时间线 JSON 导出在 useTimelineExport 手工重建 item 时丢失 audioDetached / transitionIn / transitionOut / cameraMotion

- **Bug slug**: `timeline-export-drops-clip-fields`
- **节点**: Subtask #0 — Bug Localization & Analysis（只做定位与根因分析，不写修复代码、不 `git commit`）
- **日期**: 2026-12-15
- **报告语言**: 中文（与任务描述一致）
- **基线提交**: `b22275fe`（`fix: 重载恢复同时收敛 videoScriptStatus / aiVideoPromptStatus 的 generating 为 failed`）
- **结论一句话**：`useTimelineExport.exportTimelineToJSON` 在把 `TimelineState` 转成 `TimelineData` 时，用**手工白名单**逐个字段重建每个 item（`useTimelineExport.ts:108-137`），白名单里没有 `audioDetached` / `transitionIn` / `transitionOut` / `cameraMotion` / `cacheUrl` / `storageKey` / `sentenceSegments`；随后用 `} as TimelineData`（`:144`）把类型断言强转，静默吞掉缺失。`TimelineRepository.exportToJSON` 明明已经为其中四个字段写了序列化（`TimelineRepository.ts:293-298`），但它们在进入 repository **之前**就被 hook 剥掉了，所以最终下载的 `timeline-export-*.json` 里这些字段全是缺失。

---

## 一、问题描述（Problem description）

时间线工具栏「导出 JSON」下载的 `timeline-export-<taskId>-<ts>.json` 中，片段的下列编辑状态全部丢失：

| 字段 | 含义 | 丢失后的表现 |
|---|---|---|
| `audioDetached` | 视频片段内嵌音轨已分离到独立 audio item | 重新导入后该视频片段不再静音，与派生 audio item 重复出声 |
| `transitionIn` / `transitionOut` | 片段首/尾的淡入淡出 / 叠化转场 | 重新导入后转场消失（预览与导出都不再淡入淡出） |
| `cameraMotion` | 片段的 2D/3D 运镜（Ken Burns） | 重新导入后运镜消失 |
| `cacheUrl` / `storageKey` | 本地缓存/存储引用（同源播放与 storage 定位） | 重新导入后本地播放引用缺失（需靠 materialId 回查 live material 兜底） |
| `sentenceSegments` | TTS 音频的分句时间轴（时间线上的句子色块/点击跳段） | 重新导入后音频片段不再显示句子分段 |

用户期望：导出文件应忠实包含这些字段，重新导入后编辑状态原样恢复。

---

## 二、复现步骤（Reproduction steps）

### 2.1 应用内复现（人工，约 1 分钟）

1. 仓库根目录 `npm run dev`（或 `desktop/` 下 `npm run dev`），浏览器打开 `http://localhost:3000`，进入任意视频编辑任务。
2. 在视频轨放一个视频片段，给它设置一个转场（右键菜单「转场」/ `setClipTransitionAction`）或运镜（「运镜」/ `setCameraMotionAction`）；或对视频片段执行「分离音频」（`detachAudioAction`，使视频 item 带上 `audioDetached: true`）。
3. 点击时间线工具栏的「导出 JSON」（`TimelineToolbar.onExportJSON` → `TimelinePanel.handleExportJSON`，`TimelinePanel.tsx:1532-1535`）。
4. 打开下载的 `timeline-export-<taskId>-<时间戳>.json`，查看 `tracks[].items[]` 里对应片段的对象：
   - **实际**：只有 `id/name/type/startTime/duration/trackId/color/materialId/metadata/url/serverUrl/clipStart/clipEnd/originalDuration/thumbnailUrl/waveformData/text/opacity/isSelected/originalMaterialType/subtitleStyle/imagePosition`（非字幕 item 多一个 `volume`）——**`audioDetached`、`transitionIn`、`transitionOut`、`cameraMotion`、`cacheUrl`、`storageKey`、`sentenceSegments` 全部缺失（`undefined`，JSON 里根本没有这些键）**。
5. 把该 JSON 通过工具栏「导入 JSON」重新导入：转场/运镜/音画分离/句子分段全部静默丢失。
   - 注意：`TimelineRepository.importFromJSON`（`TimelineRepository.ts:399-432`）只读 `audioDetached` / `transitionIn` / `transitionOut` / `cameraMotion`（`:425-431`），**不读** `cacheUrl` / `storageKey` / `sentenceSegments`。所以对前四个字段不是导入端丢的，而是导出文件里本来就没有；后三个字段则是导出端与导入端都没有映射（见评审结论）。

### 2.2 最小自动复现（vitest，无需后端/浏览器，任何人可跑）

诊断件已放在本目录：

```bat
npx vitest run --config docs/diagnoses/timeline-export-drops-clip-fields/repro.config.ts --reporter=verbose --no-color
```

- `repro.test.ts` 用**真实** `useTimelineExport` hook（`renderHook` + 真实 `TimelineRepository`），构造一个带 `audioDetached: true`、`transitionIn: {type:'fade',duration:0.5}`、`transitionOut: {type:'dissolve',duration:0.75}`、`cameraMotion`、`cacheUrl`、`storageKey`、`sentenceSegments` 的视频片段。因为 hook 内部会调 `URL.createObjectURL(blob)`，测试 spy 住它拿到即将下载的 blob 并 `JSON.parse(await blob.text())`。
- 实测输出（原文见同目录 `repro-output.txt`）：

```
[REPRO item keys] clipEnd,clipStart,color,duration,id,materialId,name,originalDuration,startTime,trackId,type
[REPRO audioDetached] undefined
[REPRO transitionIn] undefined
[REPRO transitionOut] undefined
[REPRO cameraMotion] undefined
[REPRO cacheUrl] undefined
[REPRO storageKey] undefined
[REPRO sentenceSegments] undefined
FAIL  AssertionError: expected undefined to be true // Object.is equality
      at expect(item.audioDetached).toBe(true)
 Test Files  1 failed (1)
      Tests  1 failed (1)
```

（该断言写的是**期望行为**：修复落地后此用例应转绿；未修复时它失败，就是缺陷的机器可执行证据。）

### 2.3 既有测试基线（证明修复前全绿，且未覆盖 hook → repository 这一段）

```bat
npx vitest run src/components/video/timeline/infrastructure/__tests__/TimelineRepository.persistence.test.ts src/components/video/timeline/infrastructure/__tests__/TimelineRepository.cameraMotion.test.ts --reporter=dot --no-color
```

实测：**2 files / 22 tests 全通过**。盲区说明：

- `TimelineRepository.persistence.test.ts:185-218` 直接构造 `TimelineData` 调 `repository.exportToJSON(...)`，**绕过了 `useTimelineExport` hook**，所以它证明「repository 会把 audioDetached / transitionIn / transitionOut 写进 blob」，却完全覆盖不到 hook 的白名单重建。
- `TimelineRepository.cameraMotion.test.ts:91-96` 同样直接调 repository。
- 全仓搜索 `useTimelineExport`，在 `src/**/*.test.*` 里**没有任何测试**（只有 `trackActions.rename.test.ts` 注释里提到名字）。即 hook 的 item 重建逻辑处于无测试覆盖状态。

---

## 三、根因分析（Root cause analysis）

### 3.1 主因：hook 用白名单手工重建 item，用 `as TimelineData` 掩盖字段缺失

调用链：

```
TimelineToolbar（onClick: onExportJSON，TimelineToolbar.tsx:311）
  → TimelinePanel.handleExportJSON（TimelinePanel.tsx:1532-1535）
      const ts = toTimelineState(useTimelineStore.getState());
      timelineExport.exportTimelineToJSON(ts, materials);
  → useTimelineExport.exportTimelineToJSON（useTimelineExport.ts:58-214）
      手工构造 timelineData（:85-144）
      → repository.exportToJSON(timelineData, materialData, …)（:160-169）
  → TimelineRepository.exportToJSON（TimelineRepository.ts:218-332）
```

**关键代码片段（`src/components/video/hooks/useTimelineExport.ts:108-144`）：**

```ts
items: track.items.map(item => {
  const itemBase = {              // ← 白名单，逐个字段抄
    id: item.id,
    name: item.name,
    type: item.type as 'video' | 'audio' | 'subtitle',
    startTime: item.startTime,
    duration: item.duration,
    trackId: item.trackId,
    color: item.color,
    materialId: item.materialId,
    metadata: item.metadata,
    url: item.url,
    serverUrl: item.serverUrl,
    clipStart: item.clipStart,
    clipEnd: item.clipEnd,
    originalDuration: item.originalDuration,
    thumbnailUrl: item.thumbnailUrl,
    waveformData: item.waveformData,
    text: item.text,
    opacity: item.opacity,
    isSelected: item.isSelected,
    originalMaterialType: item.originalMaterialType,
    subtitleStyle: item.subtitleStyle,
    imagePosition: item.imagePosition,
    // ← 没有 audioDetached / transitionIn / transitionOut / cameraMotion /
    //    cacheUrl / storageKey / sentenceSegments
  };
  return item.type === 'subtitle'
    ? itemBase
    : { ...itemBase, volume: item.volume };
}),
...
} as TimelineData;                 // :144 类型断言，缺失字段被静默吞掉
```

- 白名单里**没有** `audioDetached`、`transitionIn`、`transitionOut`、`cameraMotion`、`cacheUrl`、`storageKey`、`sentenceSegments`。
- 末尾的 `} as TimelineData;`（`:144`）绕过了 TypeScript 的结构检查（`TrackData.items: TimelineItemData[]` 的必填字段都在，可选字段缺失不报错），所以编译器**不会**提示少了字段——正是 Task 描述所说「type 断言把缺失字段静默吞掉」。

**证据：源数据里确实有这些字段。**
- `TimelineItemData`（`src/components/video/timeline/domain/types.ts:49-98`）定义了 `cacheUrl?: string`（:60）、`storageKey?: string`（:61）、`sentenceSegments?: AudioSentenceSegment`（:71）、`audioDetached?: boolean`（:83）、`transitionIn?: SequenceTransitionData`（:89）、`transitionOut?: SequenceTransitionData`（:91）、`cameraMotion?: CameraMotionData`（:97）。
- 源头 `TimelineState` 的 item 类型 `TimelineItem`（`src/types/index.ts:906-957`）也有这些字段：`cacheUrl`(:920)、`storageKey`(:921)、`audioDetached`(:938)、`transitionIn`(:942)、`transitionOut`(:943)、`cameraMotion`(:947)、`sentenceSegments`(:956)。
- 上游 store 的 item 来自 `TimelineAggregate.toPlainObject()` → `TimelineItem.toPlainObject()`（`src/components/video/timeline/domain/entities/TimelineItem.ts:523-558`），该函数**完整输出**了 `cacheUrl`(:538)、`storageKey`(:539)、`sentenceSegments`(:549)、`audioDetached`(:553)、`cameraMotion`(:554)、`transitionIn`(:555)、`transitionOut`(:556)。也就是说，数据一路到 `toTimelineState(...)`（`TimelinePanel.tsx:93-106`，`tracks: state.tracks as Track[]` 原样透传）时**这些字段都还在**，是 hook 的白名单在这一步把它们筛掉的。
- 写这些字段的编辑动作也都真实存在：`setClipTransitionAction`（`store/actions/setClipTransition.ts:63-65` 经 `updateItemTransition`）、`setCameraMotionAction`（`store/actions/setCameraMotion.ts:43-49` 经 `updateItemCameraMotion`）、`detachAudioAction`（`store/actions/detachAudio.ts`）。即用户能够真实制造出带这些字段的 item。

**证据：repository 端确实期望并序列化这些字段。**
- `TimelineRepository.exportToJSON`（`src/components/video/timeline/infrastructure/TimelineRepository.ts:264-299`）显式写了：

```ts
// spec 01/02 §2.4: persist split products carry these via the
// items array; the detach flag + transition metadata are explicit.
audioDetached: item.audioDetached,      // :295
transitionIn: item.transitionIn,        // :296
transitionOut: item.transitionOut,      // :297
cameraMotion: item.cameraMotion,        // :298
```

但 `item` 是从 hook 传进来的 `TimelineData`，此时 `item.audioDetached` 等已经是 `undefined`，所以 repository 写出的是 `undefined`（`JSON.stringify` 直接省略该键）。

**证据：已有测试只在 repository 层验证，不在 hook 层。**
- `TimelineRepository.persistence.test.ts:205-209` 断言 `left.audioDetached === true`、`left.transitionIn` 等于 `{type:'fade',duration:0.5}`、`right.transitionOut` 等于 `{type:'dissolve',duration:0.75}`——但那是直接构造 `TimelineData` 调 repository，没有经过 hook。
- 因此「repository 有测试」给了虚假的安全感：测试通过，真实导出链路仍然丢字段。

**证据：复现测试输出（§2.2）** 直接证明经过 hook 后 item 的键集合只剩 11 个白名单键，7 个目标字段全为 `undefined`。

### 3.2 次因 / 同源缺陷：repository 自己的 item 白名单也不含 cacheUrl / storageKey / sentenceSegments

即使修复了 hook（把完整 item 交给 repository），`TimelineRepository.exportToJSON` 的 item 对象（`TimelineRepository.ts:264-299`）**也没有**写 `cacheUrl`、`storageKey`、`sentenceSegments` 这三个字段（实测全文件搜索：这三个词在 `TimelineRepository.ts` 中出现 **0 次**——导出端 `:264-299` 没有，导入端 `:399-432` 也没有读取；见评审补正）。同时注意既有测试 `TimelineRepository.persistence.test.ts:220-232`「items store only materialId — no live preview URL is persisted」断言导出 item 里 `url`、`serverUrl`、`cacheUrl` **均为 `undefined`**，但 `buildTimeline()`（`:49-160`）与 `MATERIALS`（`:29-45`）都没有给 item 设这三个字段（item 都没有 `url/serverUrl/cacheUrl`），所以这三条断言目前是**空过**、不是真实约束。把 `cacheUrl` 加进导出后，只要 fixture 不设 `cacheUrl`，`expect(cacheUrl).toBeUndefined()` 仍会通过（JSON.stringify 会省略 `undefined`），**不会变红**；若要让它成为新契约的真实断言，需给 fixture 补 `cacheUrl` 并改断言。另注：该测试标题与导出现状矛盾——`TimelineRepository.ts:282-283` 实际写出 `url: item.url`、`serverUrl: item.serverUrl`，只是 fixture 没有值。

> 说明：`url` / `serverUrl` 在导出端其实会被写出（`TimelineRepository.ts:282-283`），只是测试夹具没给它们赋值。`cacheUrl` 是否应当持久化是**设计取舍**（测试注释把它当作「实时预览 URL 不持久化」），而任务验收明确要求至少覆盖 `cacheUrl`、`storageKey`、`sentenceSegments`。这一点需要在修复时一并明确取舍（见 §五）。

### 3.3 为什么长期没被发现（成因链，附时间线）

- `2fe1b152`（2026-03-20）DDD 重构把导出逻辑拆到 hook + repository，hook 里这份手工白名单就是那时落下的（`git log -S "imagePosition" -- useTimelineExport.ts` 只命中 `2fe1b152`；`git log -S "cameraMotion" / -S "audioDetached" -- useTimelineExport.ts` 无任何命中——说明后续加字段的提交都只改了 `TimelineItem` / domain / repository，从未回头补 hook）。
- `02a24a3e`（2026-06-10）project persistence 给 `TimelineRepository.exportToJSON` 加了 `audioDetached/transitionIn/transitionOut`、`TimelineItem.toPlainObject` 也补了字段，但 hook 没动。
- `603994d7`（2026-08-05）camera motion 特性给 repository 加了 `cameraMotion: item.cameraMotion`（:298）和测试，但 hook 没动。
- 同时，项目自动保存（`useProjectAutosave` / `hydrateTimeline`）走的是 `store.exportToData()` → `aggregate.toPlainObject()`（`timelineSlice.ts:576-578`），**不经过这个 hook**；所以「项目保存/重开」不丢这些字段，只有「导出 JSON → 导入 JSON」这一条路径丢——这也让缺陷更难在日常使用中暴露。
- hook 没有任何单测（§2.3），所以没有任何回归网。

---

## 四、影响面（Impact surface）

- **受影响功能**：时间线工具栏「导出 JSON」→ 重新「导入 JSON」这一整条文件往返链路。
  - 转场（`transitionIn` / `transitionOut`，`setClipTransitionAction` 写入或 Agent `update_clip_effects` 写入）：导出再导入后消失。
  - 运镜（`cameraMotion`，运镜面板 / Agent）：导出再导入后消失。
  - 音画分离（`audioDetached`，右键「分离音频」/ `detachAudioAction`）：导出再导入后该视频片段恢复出声，与派生 audio item 重复出声。
  - 句子分段（`sentenceSegments`，TTS 配音）：导出再导入后音频片段不再显示句段色块/点击跳段。
  - 本地/缓存播放引用（`cacheUrl` / `storageKey`）：导出再导入后片段快照不再带同源本地引用（`resolveSequencePlaybackUrl` 仍可按 `materialId` 回查 live material 兜底，但源快照已丢失）。
- **不受影响**：
  - 项目自动保存 / 重开（走 `aggregate.toPlainObject()`，不经过该 hook）。
  - 视频导出（`useVideoExport` / `CompositionAdapter` 直接读 store 的 live 数据）。
  - 视频封面导出（`coverPersistence.test.ts` 直接调 repository，不经 hook）。
- **受影响用户**：所有使用「导出 JSON」做项目备份 / 跨机迁移 / 分享时间线的用户；使用 Agent 编辑过转场/运镜/音画分离后导出 JSON 的用户（Agent 写入的这些字段会静默丢失，用户重新导入后误以为「Agent 没生效」或「编辑没保存」）。
- **数据完整性**：属于**静默数据丢失**（无报错、toast 显示「导出成功」），是偏高风险的一类缺陷。

---

## 五、候选修复方案（Candidate fixes）

| # | 方案 | 做法 | 侵入性 | 风险 | 工作量 |
|---|---|---|---|---|---|
| **A** | **hook 透传完整 item**（B 的基础） | 在 `useTimelineExport.ts:108-137` 不再逐个字段白名单重建，改成直接展开 `...item`（或 `{ ...item }` 保留全部字段），只剔除明确不持久化的字段（如无）；仍保留 `type` 的窄化、`volume` 修饰与轨道 `name` 派生 / `kind` 推导逻辑。 | 低（只改 hook 一个函数） | 中：会把之前被白名单意外过滤掉的字段（`cacheUrl`、`storageKey`、`sentenceSegments`，以及未来新增字段）**一并**带出去；若 repository 不写这三个字段，仍会在 repository 层被筛掉（见 B）；另外 `isSelected` 目前被保留，行为不变。 | 小（~10 行） |
| **B** | **A + 补齐 repository 导出白名单** | 在 A 的基础上，于 `TimelineRepository.ts:264-299` 的 item 对象里补 `cacheUrl: item.cacheUrl`、`storageKey: item.storageKey`、`sentenceSegments: item.sentenceSegments`（并按设计取舍决定是否保留 `cacheUrl`），并补 `TimelineExportData` 的 item 类型（`:142-180`）与 `importFromJSON` 的读取（`:399-432`，与已有 `url`/`serverUrl` 读取 `:414-415` 同位对称）。既有测试 `TimelineRepository.persistence.test.ts:220-232` 的 fixture 未设这三个字段，断言当前是空过；补字段后不会变红，可顺手把注释/测试名改为与现状一致（`url`/`serverUrl` 本来就写出）。 | 中（hook + repository + 1 个既有测试注释） | 低-中：`cacheUrl`/`storageKey` 为字符串快照、导入端按不可信 JSON 处理即可；`sentenceSegments` 体积很小。无并发/错误路径影响。 | 中（~15 行 + 3 行 import + 类型 + 测试） |
| **C** | **让 repository 直接接收 `TimelineState`（或走 `aggregate.toPlainObject()`）** | hook 不做任何 item 转换，直接把 store 的 `TimelineData`（`exportToData()` 的结果）交给 repository；轨道显示名派生与 `getSerializedTrackKind` 的拆轨道名处理仍留在 hook 或下沉到 repository。`handleExportJSON` 改为 `useTimelineStore.getState().exportToData()`。 | 中（改 hook 调用入口 + `TimelinePanel`） | 中：会改变 `timelineData` 的构造职责边界（`deriveTrackDisplayName`、track kind 映射、subtitle/image 轨不带 `volume` 的既有约定），需要小心保持导出格式兼容；触及 `TimelinePanel.tsx:1532-1535`。 | 中（~30-50 行） |

> 交叉注意（对 A/B 都是约束）：`useTimelineExport.ts:131-137` 还有既有约定——字幕 item 不带 `volume`、`image`/`subtitle` 轨不带 `volume`、轨道 `name` 走 `deriveTrackDisplayName`（`:98`）、type 经 `getSerializedTrackKind`（`:95`）。任何修复都必须保留这些约定（`trackActions.rename.test.ts:36-37` 经 `deriveTrackDisplayName` 断言导出名；`trackDisplayName.test.ts` 覆盖派生；`TimelineRepository.persistence.test.ts` 与 `cameraMotion.test.ts` **并无**直接断言 track kind 或 item volume 的用例——该说法此前不准确，已按实测更正）。

---

## 六、推荐修复（Recommended fix）

**推荐方案 B（A + 补齐 repository 白名单），加一条 hook 层单测。**

**理由：**

1. 任务验收原文：「hook 应把完整 item 交给 TimelineRepository（只剔除它明确要剔除的非持久字段），不要在 hook 里用白名单重建；至少需覆盖 audioDetached、transitionIn、transitionOut、cameraMotion、cacheUrl、storageKey、sentenceSegments。」——方案 A 的「透传完整 item」正好对应任务描述；但只做 A 无法覆盖验收里的 `cacheUrl` / `storageKey` / `sentenceSegments`，因为 **repository 自己的 item 白名单（`TimelineRepository.ts:264-299`）也不写这三个字段**，所以必须配 B 的 repository 端补齐。
2. 方案 A 改动最小、零侵入到其它模块，保留 hook 现有的全部既有约定（轨道名派生、kind 映射、字幕/图片轨无 volume）。用 `...item` 透传后，**未来新增在 `TimelineItemData` 上的字段会自动随导出存活**，从根上消除「每加一个字段就要记得回头改 hook」的问题（这正是这次三个提交（`02a24a3e`、`603994d7`）都漏改 hook 的原因）。唯一的显式剔除点应写在注释里（例如若确定要剔除 `isSelected`——目前它被原样保留，`TimelineRepository.importFromJSON` 会在导入时置 `false`，保持现状即可）。
3. 补齐 repository 白名单时需要同时看 `TimelineRepository.persistence.test.ts:220-232`「items store only materialId — no live preview URL is persisted」：该测试断言 `cacheUrl` 为 `undefined`，但其 fixture（`buildTimeline()` `:49-160`、`MATERIALS` `:29-45`）根本没给 item 设 `url`/`serverUrl`/`cacheUrl`，所以这三条断言是**空过**（不是真实约束）。**补上 `cacheUrl: item.cacheUrl` 后该测试不会变红**（fixture 里 `cacheUrl` 仍是 `undefined`，`JSON.stringify` 会省略该键）。建议：`storageKey`、`sentenceSegments` 直接补；`cacheUrl` 按任务验收要求补；测试无需删断言（可选：把测试名/注释更新为与现状一致，因为 `url`/`serverUrl` 实际已在 `:282-283` 写出）。
4. 方案 C 虽然更彻底（直接复用 `aggregate.toPlainObject()` 的完整输出），但它要把轨道名派生、track kind 映射、无 volume 约定一起挪位置，改动面更大、回归风险更高；而 `aggregate.toPlainObject()` 的 item 输出本来就已经包含全部字段（`TimelineItem.ts:523-558`），所以只有在「hook 透传」遇到不可解的结构差异时才值得升级到 C。当前不建议首选。
5. **验收单测**（实施时补）：
   - 把 `docs/diagnoses/timeline-export-drops-clip-fields/repro.test.ts` 的期望行为用例转正到 `src/components/video/hooks/__tests__/useTimelineExport.test.ts`（或等价位置）：带 `audioDetached / transitionIn / transitionOut / cameraMotion / cacheUrl / storageKey / sentenceSegments` 的 `TimelineState` 经 `useTimelineExport` 导出的 blob 解析后仍保留它们，且值与原时间线一致（`toEqual`）。
   - 保留/补 `TimelineRepository.persistence.test.ts` 对 `cacheUrl/storageKey/sentenceSegments` 的 round-trip 断言。
   - 跑 `npx vitest run src/components/video/hooks/__tests__/useTimelineExport.test.ts src/components/video/timeline/infrastructure/__tests__/TimelineRepository.persistence.test.ts src/components/video/timeline/infrastructure/__tests__/TimelineRepository.cameraMotion.test.ts` 全绿。

**一句话落地清单（给实施节点，详见文末评审结论）：**
`useTimelineExport.ts:108-137` 把 `const itemBase = { …white list… }` 换成 `{ ...item }` 透传（**字幕 item 仍显式剔除 `volume`**：`const { volume: _v, ...rest } = item; return item.type === 'subtitle' ? rest : { ...rest, volume: item.volume };`）；`TimelineRepository.ts:264-299` 导出补 `cacheUrl` / `storageKey` / `sentenceSegments` 三行；`TimelineExportData` item 类型（`:142-180`）与 `importFromJSON`（`:399-432`）同步补这 3 个字段的读回；新增 hook 层单测；`TimelineRepository.persistence.test.ts:220-232` 的断言无需删（fixture 未设值，空过，不会变红，可只更新注释）；跑 hook + persistence + cameraMotion 三条测试文件 + `npm run type-check`。

---

## 附：本节点产出物与约束

- 本节点**未修改任何生产代码**，只新增本目录下的诊断件（`analysis.md`、`repro.test.ts`、`repro.config.ts`、`repro-output.txt`）。
- 复现件可直接重跑；`repro.test.ts` 的断言写成「期望行为」，修复落地后会转绿。
- 未运行 `git commit`。

---

## 评审结论 (Review Verdict)

- **节点**: Subtask #1 — 评审（只修改本 `analysis.md`；不写修复代码、不 `git commit`）
- **评审日期**: 2026-12-15
- **评审基线**: `b22275fe`（与 §首页一致；`git status` 下仅 `analysis.md` 所在目录为未跟踪）
- **核验方式**: 对照当前源码逐行复核；重跑诊断复现件与基线测试；`git log -S` 复核成因时间线。

### 1. 根因证据链核验（逐条对照代码）

| 证据 | 所引位置 | 复核结果 |
|---|---|---|
| `handleExportJSON` 是导出入口并调用 hook | 任务描述写 `TimelinePanel.tsx:1501-1504`；**现源码实际是 `TimelinePanel.tsx:1532-1535`**（`const ts = toTimelineState(...)` → `timelineExport.exportTimelineToJSON(ts, materials)`） | ✅ 已执行；行号已按实测更新。另 `:742-747` 的 `export` 快捷键走 `handleExportJSONRef.current()`，同样落到该函数；工具栏 `TimelineToolbar.tsx:309-311` 的 `export-json` 按钮直接 `onClick: onExportJSON`。**唯一导出入口**，无旁路。 |
| store 的 item 到达 hook 时字段仍在 | `TimelineAggregate.toPlainObject()`（`:678-690`）→ `Track.toPlainObject()`（`Track.ts:315-329`）→ `TimelineItem.toPlainObject()`（`TimelineItem.ts:523-558`）；`toTimelineState`（`TimelinePanel.tsx:93-106`）`tracks: state.tracks as Track[]` 原样透传；`_syncDerivedState`（`timelineSlice.ts:590-604`）每次写入后刷新 `state.tracks` | ✅ 实证：`TimelineItem.ts:538` `cacheUrl`、`:539` `storageKey`、`:549` `sentenceSegments`、`:553` `audioDetached`、`:554` `cameraMotion`、`:555` `transitionIn`、`:556` `transitionOut` 均在 `toPlainObject()` 中按「非 null 才写」输出。**不是 store 丢的**。 |
| hook 白名单重建剥掉字段 | `useTimelineExport.ts:108-137` 的 `itemBase` 22 个键，末尾 `:143` `? itemBase : { ...itemBase, volume: item.volume }`、`:144` `} as TimelineData;` | ✅ 已复读源码：白名单确实不含 7 个目标字段（`audioDetached` / `transitionIn` / `transitionOut` / `cameraMotion` / `cacheUrl` / `storageKey` / `sentenceSegments`）。`:144` 的 `as TimelineData` 掩盖可选字段缺失。 |
| repository 导出端已写 4 个字段 | `TimelineRepository.ts:293-298`（`audioDetached: item.audioDetached` 等） | ✅ 复核成立。`audioDetached/transitionIn/transitionOut` 由 `02a24a3e` 加入（`git show 02a24a3e` 命中导出 149-151 行）；`cameraMotion` 由 `603994d7` 加入（`git show 603994d7` 命中导出 58 行）。但它们的输入是已被 hook 剥离成 `undefined` 的对象，`JSON.stringify` 直接省略键 → 导出无这些键。 |
| repository 端缺 3 个字段 | §3.2 称「`cacheUrl`/`storageKey`/`sentenceSegments` 只出现在导入端附近」 | ⚠️ **原表述有误，已按实测更正**：这三个词在 `TimelineRepository.ts` 中出现 **0 次**（导出 `:264-299` 没有、导入 `:399-432` 也没有、`TimelineExportData` 类型 `:142-180` 也没有）。所以只修 hook/repo 导出，`cacheUrl/storageKey/sentenceSegments` 仍不能往返；**导入端也要补读**。 |
| 导入端会读 4 个字段 | `TimelineRepository.ts:425-431` | ✅ 复核成立，但只读 `audioDetached/transitionIn/transitionOut/cameraMotion`；**不读** `cacheUrl/storageKey/sentenceSegments`（上文已更正 §2.1 第 5 条）。 |
| 编辑动作能真实造出这些字段 | `setClipTransitionAction`（`setClipTransition.ts:63-65`）、`setCameraMotionAction`（`setCameraMotion.ts:43-49`）、`detachAudioAction`（`detachAudio.ts:71-104`，`TimelineAggregate.ts:414` 写 `item.audioDetached = true`） | ✅ 复核成立；`updateItemTransition`（`timelineSlice.ts:420-431`）与 `updateItemCameraMotion`（`:407-418`）直接写 entity 并 `_syncDerivedState()`。 |
| 复现件可复跑 | `docs/diagnoses/timeline-export-drops-clip-fields/repro.test.ts` | ✅ 本次评审已重跑：`npx vitest run --config .../repro.config.ts --reporter=verbose --no-color` → 输出 `[REPRO item keys] clipEnd,clipStart,color,duration,id,materialId,name,originalDuration,startTime,trackId,type`，7 个字段均为 `undefined`，断言失败（该断言写的是期望行为，失败即缺陷证据）。补充说明：键只剩 11 个是 `JSON.stringify` 省略 `undefined` 所致（白名单里 22 个键大多为 `undefined`），**不代表白名单只有 11 个键**。 |
| 既有测试基线全绿且覆盖不到 hook | `TimelineRepository.persistence.test.ts`、`TimelineRepository.cameraMotion.test.ts` | ✅ 已重跑：**2 files / 22 tests passed**。全仓 `src/**/*.test.*` 中只有 `trackActions.rename.test.ts` 注释提到 `useTimelineExport`，**hook 本身零测试**（`src/components/video/hooks/__tests__/` 下无 `useTimelineExport.test.ts`）。 |
| 成因时间线 | `2fe1b152`（2026-03-20）DDD 重构、`02a24a3e`（2026-06-10）、`603994d7`（2026-08-05） | ✅ `git log -1 --date=short` 核实日期与提交标题一致；`git log -S "imagePosition" -- useTimelineExport.ts` 仅命中 `2fe1b152`；`git log -S "cameraMotion"/"audioDetached" -- useTimelineExport.ts` 无命中。**补一条遗漏的历史事实**：`677d26cf`（2026-09-28，封面工作室重建）在 `TimelineRepository.exportToJSON` 加了 `url: item.url`（:282）与 `serverUrl: item.serverUrl`（:283），因此 §3.2 里「导出端不写 url/serverUrl」的测试注释（`persistence.test.ts:226`）已过时——实测 fixture 没有给 item 赋这两个值，所以测试「空过」。 |

**是否存在其它解释 / 被漏掉的边界：**

1. **是不是导入端丢的？** 对 `audioDetached/transitionIn/transitionOut/cameraMotion` 不是：导入端 `:425-431` 明确读取；是导出文件本身就不含这些键。对 `cacheUrl/storageKey/sentenceSegments` **两端都丢**（导出无、导入也不读）——这是本报告 §3.2 已指出、本节进一步补充「导入端需同步补读」的部分。
2. **是不是 store / 自动保存路径丢的？** 不是：项目自动保存走 `exportToData()` → `TimelineAggregate.toPlainObject()`（`timelineSlice.ts:576-578`），`normaliseProjectDataForSave`（`videoProjects.ts:262-306`）只剥离 `data:` 内联缩略图与瞬态键，不触碰这 7 个字段；`hydrateTimeline` → `TimelineAggregate.fromPlainObject` → `TimelineItem.fromPlainObject`（`TimelineItem.ts:297-331`，读 `cacheUrl:309/storageKey:310/sentenceSegments:322/audioDetached:326/cameraMotion:327/transitionIn:328/transitionOut:329`）能完整恢复。**只有「导出 JSON → 导入 JSON」这一条路径丢**，与用户复现现象一致。
3. **是不是 hook 后面另一层又筛一次？** `repository.exportToJSON` 的 item 对象 `:264-299` 是不含 3 个字段、但含 4 个字段的显式拷贝；所以「只改 hook」只能让 4 个字段活下来，3 个仍会被 repository 的显式拷贝筛掉——这是方案 A 单独不够的直接证据。
4. **转场/运镜的校验是否会影响导出？** 无：`cameraMotion` 在导入时才 `sanitizeCameraMotion`（`:431`），导出端原样写；`transitionIn/Out` 导入端直接 `as` 断言（`:426-427`）。导出无校验、无失败路径。
5. **`TimelineRepository.persistence.test.ts:220-232` 会不会在补 `cacheUrl` 后变红？** **不会**——该测试的 `buildTimeline()`（`:49-160`）与 `MATERIALS`（`:29-45`）从未给 item 设 `url/serverUrl/cacheUrl`，`cacheUrl: item.cacheUrl` 写出 `undefined`，`JSON.stringify` 省略该键，`expect(cacheUrl).toBeUndefined()` 仍通过。**原 §3.2/§五 说「会变红、需要删断言」不准确，已按实测更正为「空过、无需删断言」**（可顺手把测试标题/注释与现状对齐）。
6. **`isSelected` 行为**：现状 hook 白名单保留 `isSelected`，repository 导出 `:286` 也写它，导入 `:418` 一律置 `false`——透传后不变，不需要在 hook 剔除。

### 2. 候选修复方案核验（边界 / 最小性 / 回归）

| 方案 | 边界情况核验 | 是否为最小改动 | 回归风险 |
|---|---|---|---|
| **A：hook 透传 `...item`** | ⚠️ 有一个真实边界：**字幕 item 不能带 `volume`**（现有 `:134-136` 对 `type==='subtitle'` 返回 `itemBase` 不含 volume）。单纯 `{ ...item }` 会把 `TimelineItem.toPlainObject()` 在 `_volume !== 1.0` 时（`TimelineItem.ts:550`）写出的 `volume` 也带给字幕 item，破坏既有约定。必须显式剔除：`const { volume: _ignored, ...rest } = item; return item.type === 'subtitle' ? rest : { ...rest, volume: item.volume };`。其余：`isSelected` 保留（同现状）；轨道级 `name`/`kind`/`volume` 逻辑不动 ✓。 | 是（hook 单处 ~10 行） | 会把未来新增字段一并带出——正向收益。**但单独做 A 不满足验收**：3 个字段仍被 repo 的显式拷贝筛掉。 |
| **B：A + 补齐 repository 导出/导入/类型 3 字段** | 导出：`cacheUrl` / `storageKey` / `sentenceSegments` 写入。导入：`importFromJSON` 与既有 `url/serverUrl`（`:414-415`）同位补读，且按不可信 JSON 处理（`cacheUrl`/`storageKey` 仅字符串快照；`sentenceSegments` 原样传递，与 `subtitleStyle`/`imagePosition` 的既有做法一致）。无并发/错误路径变化（函数是纯同步映射）。 | **是**：hook 1 处 + repo 导出 3 行 + repo 导入 3 行 + `TimelineExportData` 类型 3 行 + 1 个新测试。 | 低。既有 `persistence.test.ts:220-232` 空过不会变红（见核验第 5 条）；`cameraMotion.test.ts` 不受影响；`coverPersistence.test.ts` 用 `toMatchObject` 不受新字段影响。 |
| **C：repository 直接收 `TimelineData` / `exportToData()`** | `aggregate.toPlainObject()` 的 item 确实已含全部 7 个字段（`TimelineItem.ts:523-558`），但轨道 `name` 显示名派生、`getSerializedTrackKind` 的 image→image 映射、`image/subtitle` 轨无 `volume` 等约定必须跟着搬，改 `TimelinePanel.tsx:1532-1535` 入口。 | 否（改 2 个文件、跨层边界） | 中：容易破坏 `trackActions.rename.test.ts` 依赖的导出名派生与现有导出格式兼容性；收益不高于 B。不推荐。 |

**最小性结论**：要同时满足「导出 JSON 保留 7 字段」和「重新导入后值与原时间线一致」，B 是**最小且完整**的改动；单独 A 不完整（3 字段被 repo 筛掉），C 过度。

### 3. 最终推荐修复（唯一方案：B，精确落地）

实施节点按以下清单修改 **3 个源码文件 + 1 个新测试文件**（不改 `TimelinePanel.tsx`、不改 `TimelineItem.ts`）：

1. **`src/components/video/hooks/useTimelineExport.ts:108-137`** —— 删除 `itemBase` 白名单，改为展开透传，字幕仍剔除 `volume`：
   ```ts
   items: track.items.map(item => {
     const { volume: _ignored, ...rest } = item;
     // Subtitle items do not carry a volume field
     return item.type === 'subtitle' ? rest : { ...rest, volume: item.volume };
   }),
   ```
   保留 `:94-107` 的轨道 `displayName` / `kind` / 轨道级 `volume` 逻辑不动。若 `:144` 的 `as TimelineData` 在修改后仍编译通过可保留，否则改为显式 `TimelineData` 类型标注（以 `npm run type-check` 为准）。

2. **`src/components/video/timeline/infrastructure/TimelineRepository.ts:264-299`（导出端）** —— 在 `cameraMotion: item.cameraMotion,` 之后补 3 行：
   ```ts
   cacheUrl: item.cacheUrl,
   storageKey: item.storageKey,
   sentenceSegments: item.sentenceSegments,
   ```

3. **`src/components/video/timeline/infrastructure/TimelineRepository.ts:142-180`（`TimelineExportData` item 类型）** —— 补 `cacheUrl?: string; storageKey?: string; sentenceSegments?: unknown;`（与已有 `url?/serverUrl?` 并列）。

4. **`src/components/video/timeline/infrastructure/TimelineRepository.ts:399-432`（导入端）** —— 在 `serverUrl: item.serverUrl,`（`:415`）之后补：
   ```ts
   cacheUrl: item.cacheUrl,
   storageKey: item.storageKey,
   sentenceSegments: item.sentenceSegments as TimelineItemData['sentenceSegments'],
   ```
   （目的：让「重新导入后值与原时间线一致」对 7 个字段全部成立；不改导入端则 3 个字段只在导出文件里、导入时再次丢失。）

5. **新增 `src/components/video/hooks/__tests__/useTimelineExport.test.ts`** —— 把 `repro.test.ts` 的期望行为用例转正（`renderHook` + 真实 `TimelineRepository`，spy `URL.createObjectURL` 捕获 blob），并补全断言：
   - `audioDetached`、`transitionIn`、`transitionOut`、`cameraMotion`、`cacheUrl`、`storageKey`、`sentenceSegments` 在导出 JSON 中 `toEqual` 原值；
   - 一条 `subtitle` item 用例：导出 item **不含** `volume` 键（守住既有约定）；
   - 一条「导出 blob → `repository.importFromJSON` → 7 个字段仍在」的往返用例（验证第 4 步）。

6. **`src/components/video/timeline/infrastructure/__tests__/TimelineRepository.persistence.test.ts:220-232`** —— **无需删断言**（fixture 未设 `cacheUrl`，空过、不会变红）；可选：把注释 `// The serialized item shape carries no url/serverUrl/cacheUrl fields.` 更正为与现状一致（`url`/`serverUrl` 已由 `:282-283` 写出，仅 `cacheUrl` 按本修复随快照持久化）。

**验证命令（实施节点必须跑）：**
```bat
npx vitest run src/components/video/hooks/__tests__/useTimelineExport.test.ts src/components/video/timeline/infrastructure/__tests__/TimelineRepository.persistence.test.ts src/components/video/timeline/infrastructure/__tests__/TimelineRepository.cameraMotion.test.ts
npx vitest run --config docs/diagnoses/timeline-export-drops-clip-fields/repro.config.ts
npm run type-check
```

**验收对应关系：**
| 任务验收条目 | 本方案覆盖 |
|---|---|
| 导出 JSON 中带转场/运镜/音画分离片段的 `audioDetached/transitionIn/transitionOut/cameraMotion` 值与原时间线一致 | 第 1 步（hook 透传）+ 第 2 步（repo 已写这 4 字段，修 hook 后即生效） |
| 至少覆盖 `cacheUrl`、`storageKey`、`sentenceSegments` | 第 1 + 2 + 3 + 4 步（导出写、导入读） |
| 补一条单测：带这些字段的 `timelineState` 经 `useTimelineExport` 导出的 blob 解析后仍保留它们 | 第 5 步 |
| 不引入回归 | 第 1 步字幕无 `volume` 分支、第 2-4 步与既有 `url/serverUrl` 对称；三条既有测试 + `type-check` 全绿 |

**明确不做（非本次最小修复范围）：** 不把整个导出重构为走 `aggregate.toPlainObject()`（方案 C）；不改 `TimelinePanel.tsx`；不改 `TimelineItem`；不删改既有测试断言；不 `git commit`。
