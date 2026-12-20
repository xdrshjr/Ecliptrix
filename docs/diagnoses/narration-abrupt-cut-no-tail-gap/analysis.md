# 旁白切换处过于突兀（无尾音缓冲 / 无片段间隔）— 问题定位与分析

- **Bug slug**: `narration-abrupt-cut-no-tail-gap`
- **报告日期**: 2026-12-18
- **分析节点**: Subtask #0（问题定位与分析）
- **约束**: 本节点只做定位与分析，不编写修复代码（fix 由后续节点按本文「推荐方案」落地）
- **任务语言**: 中文（按任务描述语言，本文与复现文件注释均为中文）

---

## 一、问题描述（Problem description）

用户让 AI 视频剪辑助手「剪一个视频」：助手把多个视频片段挨个剪好，再给每段配上对应的解说旁白，结果成片的观感很突兀：

1. 某一段画面剪出来是 2.8 秒，对应的旁白音频也正好是 2.8 秒；
2. 旁白最后一个字刚说完（有时甚至「话还没说完」的听感），时间轴立刻切到下一段画面 + 下一段旁白；
3. 每个时间段落的末尾没有呼吸感 / 停顿间隔，段与段之间的转场很硬。

用户明确的期望（可直接作为验收目标）：

- 一段 2.8 秒的视频，对应的旁白音频应当**略短于 2.8 秒**；或者一段 2.8 秒的音频，对应画面长度应当**略长于 2.8 秒**；
- 每一段旁白都能完整说完，且说完之后到下一段旁白开始之间要留出**合理的停顿/间隔**；
- 这个要求要落成**系统默认提示词**里的固定条款，让后续视频剪辑自动遵守，保证成片质量。

一句话概括：**当前流水线把「旁白时长」当成 `timeline` 的唯一时间脊柱（timing spine），段长严格等于音频时长，段与段首尾相接、间隙为 0；系统提示词又同时禁止留尾、要求片段首尾相连不留空隙，于是任何「留一点停顿」的做法都会被磁吸重排机制还原为零。**

---

## 二、复现步骤（Reproduction steps）

### A. 纯函数级复现（最快，约 3 秒，不依赖后端 / 界面 / 凭证）

复现文件已固定在：

- `docs/diagnoses/narration-abrupt-cut-no-tail-gap/repro.test.ts`
- `docs/diagnoses/narration-abrupt-cut-no-tail-gap/repro.config.ts`
- 实测输出：`docs/diagnoses/narration-abrupt-cut-no-tail-gap/repro-output.txt`

运行命令（仓库根目录）：

```
npx vitest run --config docs/diagnoses/narration-abrupt-cut-no-tail-gap/repro.config.ts --environment node
```

复现脚本断言了当前代码的两条**既成事实**（即 Bug 的机器证据）：

1. `planScriptAutoMix` 排布「2.8s 旁白 + 10s 素材」两段：
   - 音频轨：`tts-1 [0, 2.8]` → `tts-2 [2.8, 4.8]`，**间隙 = 0**；
   - 视频轨：`video-1 [0, 2.8]` → `video-2 [2.8, 4.8]`，**画面被裁到与旁白等长**。
2. `packFlushTrack`（= Agent 侧 `reconcile` + 编辑器 `autoOrganize` 的同款算法）：即使手工把第二段放在 3.1s（留 0.3s 停顿），重排后也被拉回 2.8s，**间隙被清零**。

实测输出（2026-12-18，本机，`v4.1.5`）：

```
 ✓ docs/diagnoses/narration-abrupt-cut-no-tail-gap/repro.test.ts (2 tests) 7ms
   Test Files  1 passed (1)
        Tests  2 passed (2)
```

### B. 端到端复现（桌面端 / `npm run dev` 界面内）

前置：TTS 凭证可用，素材库里有可用的视频素材。

1. 启动应用（桌面端或 `npm run dev` 后打开一个视频编辑任务）。
2. 对 AI 助手说：「帮我做一个 30 秒左右的解说视频，主题 XXX」，或「用这些素材剪一个带旁白的视频」。
3. 观察助手执行链：`generate_video_script` → `batch_generate_tts` → `search_video` / `add_to_track` → `check_timeline`。
4. 在时间轴上查看视频轨与旁白轨：
   - 第 k 段旁白末端 `startTime + duration` 与第 k+1 段旁白起点严格相等；
   - 第 k 段视频 clip 的 `duration` 与第 k 段旁白 `duration` 相等（被裁到等长）。
5. 播放 / 导出成片：在每一段旁白收尾处，下一段画面和下一句旁白在同一时刻压上来，听感上是「上一句最后一个字刚出来就被切掉」。
6. （可选验证「手工补停顿也会被还原」）在时间轴手工把第 k+1 段拖后 0.3s、留出停顿 → 任何一次编辑（拖拽、resize、增删）后执行 `autoOrganize`，间隙自动消失。

---

## 三、根因分析（Root cause analysis）

根因不是单一处的代码错误，而是**「时间脊柱 = 旁白精确时长」这一设计 + 两处硬约束**共同锁死的结果。证据链如下。

### 根因 1：自动混剪把旁白时长直接当段长，段与段 `cursor` 无缝累加

`src/components/video/lib/aiMix/planScriptAutoMix.ts:4-8` 的模块注释直说了设计：

```
 * Pure and deterministic. The voice-over is the timing spine (AS-02): a
 * segment lasts exactly as long as its current TTS audio and its videos are
 * trimmed or looped to cover that span without a hole (AS2-03), so segment
 * k+1 starts in sync on both lanes ...
```

实现处 `src/components/video/lib/aiMix/planScriptAutoMix.ts:323-339`：

```ts
function planVoiceOver(segments: readonly Segment[]) {
  ...
  segments.forEach((segment, index) => {
    ...
    const span = roundTime(audio.duration ?? 0);            // ← 段长 = 音频时长（2.8s）
    const source = pickVideoSource(segments, index);
    const coverage = coverWithVideos(source?.videos ?? [], cursor, span, segmentNumber);
    placements.push(place(audio, 'audio', cursor, span, segmentNumber), ...coverage.placements);
    reports.push(coverageReport(segment, source, coverage));
    cursor = roundTime(cursor + span);                      // ← 下一段起点 = 上一段终点，间隙恒为 0
  });
```

- `coverWithVideos` → `coverSpanWithSources`（`src/components/video/lib/segments/fillSpanWithMaterial.ts:51`）把视频**裁到 `span`（= 音频时长）**，所以「2.8s 画面 ↔ 2.8s 旁白」；
- `cursor = cursor + span` 意味着下一段旁白起点 == 上一段旁白终点，**没有任何停顿预算**；
- 复现脚本第 1 条断言实测：`audio: [['tts-1',0,2.8], ['tts-2',2.8,2.0]]`，`gap = 0`。

### 根因 2：磁吸重排（reconcile / autoOrganize）把一切人为间隙都清成 0

即使某个环节想让画面「略长于音频」，编辑器的磁吸轨道也会把它拉平：

- Agent 侧：`src/lib/video-editing-agent/reconcile.ts:105-112` `packFlushTrack`：

```ts
let cursor = 0;
for (const item of sorted) {
  if (Math.abs(item.startTime - cursor) > epsilon) {
    moved.push({ id: item.id, from: item.startTime, to: cursor });
    item.startTime = cursor;
  }
  cursor += item.duration;
}
```

- 编辑器侧：`src/components/video/timeline/domain/aggregates/TimelineAggregate.ts:252-272` `organizeVideoAudioTracks()`（在每次增删改拖后由 `addItem.ts:61`、`resizeItem.ts:71`、`moveItem.ts:53`、`removeItem.ts:52/86`、`reorderItem.ts:42`、`splitItem.ts:104` 调用）：

```ts
let cursor = 0;
for (const item of sorted) {
  if (item.startTime.value !== cursor) {
    item.moveTo(TimePosition.create(cursor));
  }
  cursor += item.duration.value;
}
```

- 复现脚本第 2 条断言实测：手工放在 3.1s 的 clip 被重排回 2.8s，并返回一条 `move_clip { newStartTime: 2.8 }`。

→ 只要「把下一段往后挪一点点」来制造停顿，下一次任何结构性编辑都会把它复位；同时 `reconcileOverlapsAfterAgentOp`（`reconcile.ts:214-243`，由 `OperationApplier.ts:615,647` 与 `agent.ts:833` 调用）对每个 `add_clip/resize_clip/...` 都会 `packAlways` 重排受影响轨迹。

### 根因 3：系统默认提示词明确禁止「留尾」并强制「首尾相连、不留空隙」

`src/lib/video-editing-agent/systemPrompt.ts:770-774` 的「强制约束：视频轨道时长规则」段：

```
- **[HARD CONSTRAINT] 视频轨道必须是最长的轨道**：视频末端 >= 音频/字幕末端。
- 明确时长只能由用户修改：按 TTS 实测在目标内调脚本、语速、镜头和字幕，不留尾；audio_gap 仅查独立音轨，原声/留白可说明，不为消警告延长总长。
- 多个视频片段首尾相连，不留空隙。
```

而这段又被 `promptBudgetRatchet.test.ts:60-73` 的 12 条规则锚点钉死（锚点 #2「明确时长只能由用户修改」、#3「不为消警告延长总长」、#4「多片段首尾相连不留空隙」），任意改字都会让棘轮测试变红；同时 L0 提示词有字符上限（`systemPrompt.ts:483-497`，`L0_NO_INDEX_CHAR_MAX = 18_500`、`L0_PROMPT_CHAR_CEILING = 19_800`，基线 JSON `src/lib/video-editing-agent/__tests__/fixtures/prompt-budget-baseline.json` 实测 `trackDuration: 223`）。

→ 当前的系统提示词里**没有任何一条**要求「旁白说完后留停顿 / 画面略长于旁白 / 音频略短于画面」，反而有「不留尾」「首尾相连不留空隙」的硬约束把方向钉在了「严丝合缝」。这就是用户说「这块应该作为一个系统默认的提示词要求」时，缺失的正是这一块。

### 根因 4：旁白音频本身是「裸时长」，没有尾部静音缓冲，也没有可插入的间隔层

- TTS 合成后只探测总时长：`backend-services/basic-service/app/services/tts_service.py:445-451`：

```python
def _audio_result(self, text: str, output_path: str, options: dict, file_size: int) -> Dict[str, Any]:
    duration = self._get_audio_duration_with_ffmpeg(output_path)
```

  生成出来的 mp3 时长 = 语音实际时长，**没有给句末追加静音尾巴**（`tts_service.py` / `batch_tts_service.py` / `sentence_tts_service.py` 全文无 `apad` / `silence` 追加逻辑；`composition/audio_mix.py:99-103` 的 `apad=pad_dur={total_duration}` 只是在混音时把整条源垫到全片长度，不是「每段结束后留停顿」）。
- 剪辑侧把旁白当「时间脊柱」消费：`add_to_track`（`src/lib/video-editing-agent/tools/addToTrack.ts:175`）按素材原长 `const duration = material.duration || 5;` 上轨，然后磁吸重排把段与段紧贴。

### 根因 5（佐证）：另一条「AI 混剪」流程其实写出了正确意图，但 Agent 流程没用它

`backend-services/basic-service/app/services/ai_mixed_editing_service.py:412-416` 的旧 AI 混剪提示词明确写着：

```
- 如果音频比视频长，必须缩短音频的duration或clip_end，使其不超过视频总时长
- 视频轨道应比音频轨道略长 1-2 秒
```

但这条只存在于 `ai_mixed_editing_service` 的 LLM prompt 里（AI 混剪旧流程），**没有被引入视频剪辑 Agent 的 systemPrompt / built-in skill / qualityLint 规则**。这既证明了「产品上本来就承认要留缓冲」的方向是对的，也证明当前 Agent 主链路缺少这条约束。

### 根因 6（放大器）：lint 规则只查「长空洞」，不查「零间隙切换」

`src/lib/video-editing-agent/tools/qualityLint.ts:98-99`：

```ts
/** §4.10 规则 8：视频时长内连续无音频超过这个秒数就是"静音空洞"。 */
const AUDIO_GAP_SECONDS = 2;
```

`lintAudioGaps`（`qualityLint.ts:344-365`）只在**无音频空洞 > 2s** 时才报 `audio_gap` 警告；`lintTimelineGaps`（`:423-439`）只在同一视频轨道上出现 **> 0.5s 的洞**（会导致黑帧）才报 `timeline_gap`。而「段间间隙 = 0」（即旁白首尾紧贴）不会触发任何 lint——反过来，若在视频轨留间隙还会触发 `timeline_gap`（note）「nothing is drawn there, so the frame goes black」，等于**结构性反对**在视频轨留空隙。同时 `lintTimeline` 中 `visual_coverage_mismatch`（`:679-682`）要求非视频内容不能超出最后画面。

因此，本问题没有任何自动检查兜底；`check_timeline` 会显示一切正常，模型不会察觉。

---

## 四、影响面（Impact surface）

| 场景 | 是否受影响 | 说明 |
|---|---|---|
| 视频剪辑 Agent「做解说视频 / 带旁白视频」（`explainer-video` 技能） | ✅ 直接命中 | 旁白从 `batch_generate_tts` 来，段长 = 音频时长，段间 0 间隙 |
| `news-digest-video`（资讯速览视频） | ✅ 直接命中 | 同样走 `generate_video_script` → `batch_generate_tts` → `add_to_track` |
| 脚本面板「AI 自动混剪」（`planScriptAutoMix`） | ✅ 直接命中 | 复现脚本命中的正是这条纯函数：`span = audio.duration`，`cursor += span` |
| 手动在时间轴给每段旁白配画面（`segmentCommands` 的配音应用） | ✅ 受影响 | 旧旁白 → 新旁白时长 delta 驱动画面伸缩，画面始终 = 旁白长 |
| 仅图片幻灯片（`still-to-clip`，有旁白按句时长） | ✅ 受影响 | `SKILL.md:11`「有旁白就按每句时长（duration ≈ 该句时长）」→ 也是等长 |
| 旧「AI 混剪」LLM 流程（`ai_mixed_editing_service`） | ⚠️ 部分免疫 | 其 prompt 已写「视频轨道应比音频轨道略长 1-2 秒」（`:416`），但未约束「段间停顿」；且该流程是独立旧链路 |
| 无旁白的纯素材拼剪 / 纯 BGM | ❌ 不受影响 | 无「旁白与下一句」切换问题 |
| `check_timeline` 自检 | ❌ 无告警 | 如上，规则只查长空洞/黑帧，不查零间隙切换 |

用户感受：所有带「AI 生成旁白 + 逐段配音」的成片都会出现段落切换突兀、末尾字被截断的听感——这正是用户报障时描述的情形。

---

## 五、候选修复方案（Candidate fixes）

| 方案 | 做法 | 侵入性 | 风险 | 工作量 | 风险点 |
|---|---|---|---|---|---|
| **方案 A：提示词层（默认约定 + 施工手势）** | 在 Agent systemPrompt 的「强制约束」/ `WORKFLOW_RECIPES_MD` 新增「旁白切换留缓冲」条款，并同步 `explainer-video` / `news-digest-video` / `still-to-clip` 的 SKILL.md；写清操作口径：**每段画面比旁白长 0.3–0.6s**（或每段旁白比画面短 0.3–0.6s），用「画面 clip 的 duration = 旁白时长 + 尾垫」，并在 `add_subtitles` 时对齐旁白原长；配合 `add_to_track`/`resize_clip` 的可执行手势。 | 低（只改提示词/SKILL 文本） | **中**：受 L0 字符预算棘轮限制（`promptBudgetRatchet.test.ts` 的 12 锚点 + `prompt-budget-baseline.json` 分段基线），且模型「说了不一定做」；更关键是**当前磁吸重排（根因 2）会把任何手工留出的间隔清零**，纯提示词方案在「同轨首尾相连」规则存在时不自洽 | 小（文案 + 基线重测） | 若只改提示词不改排布算法，模型照做也被 `reconcile`/`autoOrganize` 拉平，等于白说 |
| **方案 B：排布算法层（结构留白）** | 在 `planScriptAutoMix.ts` 的 `planVoiceOver` 中为每段引入「段尾缓冲 `TAIL_PAD`（如 0.3s）」：画面 span = `audio.duration + TAIL_PAD`，音频仍占 `audio.duration`，于是下一段旁白起点落在画面切换之后；同时必须调整 `TimelineAggregate.organizeVideoAudioTracks` / `reconcile.packFlushTrack`（不能一律 `cursor += duration`），或把间隔建模为「视频段 = 旁白 + 隐式尾垫的单一 clip」，让磁吸重排天然保留间隙。 | **高**（改两处核心不变量 + 相关 30+ 测试，且触碰 S8 不变量与 `reconcile` 幂等性） | 高：`organizeVideoAudioTracks` / `packFlushTrack` 被 `addItem`/`resizeItem`/`moveItem`/`removeItem`/`reorderItem`/`splitItem`/`dragSlice`/`TimelinePanel` 等大量调用；任何改动都牵动「S8 写入即固定点」不变量；`reconcile.test.ts`、`autoOrganize.integration.test.ts` 等成套断言会变 | 大（1–2 天） |
| **方案 C：TTS 音频层（尾部加静音垫）** | 在 TTS 产出后给 mp3 末尾追加固定静音（如 `apad=pad_dur=0.35`，ffmpeg 重编码）；这样音频素材本身时长 = 语音 + 尾静音，旁白与画面「等长」自然就有了停顿；同时可给「语音结束点」留元数据（如 `speech_end_duration`）供字幕对齐。 | 中（改 `tts_service._audio_result` / 存储路径 + 前端按新时长上轨） | 中：会改变全产品 TTS 素材时长（影响已有字幕对齐、`sentence_tts_service` 拼接、`useSegmentVoiceGeneration` 的 `total_duration`、配音时长变化对话框 `voice-duration` 判定、以及 `resize_clip` 源长上限）；也会让「剩余时长不足」类提示变化；但和「磁吸重排」自洽（因为音频本身就长出了一个尾巴，画面等长就有停顿） | 中（0.5–1 天） |
| **方案 D（组合/推荐）：提示词层 + 排布层最小改动** | 以 A 为核心（满足用户「作为系统默认提示词要求」的明确诉求），并在 `planScriptAutoMix.planVoiceOver` 给画面 `span` 加一个小缓冲常量，且该缓冲**不靠「视频轨留空格」实现**（= 让画面 clip 本身延长，旁白在画面内提前结束），从而不与「视频轨不留空隙」的硬约束冲突、不触碰磁吸重排的 `cursor += duration` 语义。 | 中 | 低–中：不改变磁吸重排的「首尾相接」语义（间隙仍然是 0，只是「画面比声音长」），因此无需改 `TimelineAggregate`/`reconcile`；但需小心 lint 的 `audio_gap`（>2s 才告警，0.3s 缓冲不会触发）、`visual_coverage_mismatch`（画面是更长的一方，不会超尾）、以及 `target_duration_mismatch`（缓冲会让总长增加约 0.3s×段数，需在目标时长预算内扣除）。 | 中（0.5 天，含测试与基线重测） |

> 补充候选（记录但不推荐单独采用）：**E. 在 `qualityLint` 增加「旁白收尾预紧」note 规则**（如相邻旁白间隔 `< 0.2s` 时给出 note 提示）。侵入性低、但只报不修，单独无法解决问题，适合作为 D 的伴随护栏（需同步 `LINT_RULE_CODES`、测试与文档，注意 19 条规则的顺序契约）。

---

## 六、推荐修复方案（Recommended fix）

> ⚠️ **评审结论（Subtask #1，见文末评审结论一节）：本节推荐的方案 D 中 `planVoiceOver` 画面尾垫**不可行**——音频轨本身也会被 `autoOrganize`/`packFlushTrack` 磁吸从 0 贴齐，`span=voiceSpan` 留下的音频轨间隙会在下一次编辑被清零并造成音画累计漂移（破坏 S8 固定点，现有 `applyScriptAutoMix.test.ts:152` 会红）。**最终推荐改为「方案 C（TTS 尾部静音垫，最小范围）+ 提示词层默认条款」，详见文末评审结论。本节保留为原始候选记录。**

**推荐采用方案 D（提示词层为主 + `planScriptAutoMix` 画面尾垫最小改动），辅以 lint 护栏（方案 E）作为第二批可选。**

### 为什么推荐 D 而不是 B / C

1. **用户的原始诉求明确点名「作为系统默认提示词要求」** → 提示词层是必做项，不是可选项。方案 A 是重心，且要同时覆盖：
   - `src/lib/video-editing-agent/systemPrompt.ts` 的强制约束段（在 `:770-774` 的「视频轨道时长规则」里增补「旁白切换留缓冲」条款，或 `WORKFLOW_RECIPES_MD` 新增配方；需遵守 `promptBudgetRatchet.test.ts` 的 12 条锚点 + 逐段基线，**新增段落必须在基线内**，必要时同步重测 `prompt-budget-baseline.json`）；
   - 三份 built-in SKILL：`explainer-video/SKILL.md:12`（旁白与预算）、`explainer-video/SKILL.md:14`（上轨）、`news-digest-video/SKILL.md`（上轨）、`still-to-clip/SKILL.md:11`（定时长）；
   - 可参考 `ai_mixed_editing_service.py:416` 已写出的正确方向「视频轨道应比音频轨道略长 1-2 秒」，但需要把它从「全片多 1-2 秒」细化为「**每个切换点前 0.3–0.6 秒的尾垫**」。

2. **只改提示词不够**：根因 2 证明，模型一旦真按提示词在视频轨留空隙，`reconcile`/`autoOrganize` 会立刻清零，而且 `check_timeline` 的 `timeline_gap` note 还会报「会黑帧」。所以必须选一个**与磁吸重排自洽**的物理实现：
   - 方案 D 选择「**画面 clip 比旁白长**」而非「视频轨留空隙」：`planVoiceOver` 里 `span = audio.duration + TAIL_PAD`（仅画面覆盖 `coverWithVideos` 用 `span`，音频 `place(audio, ...)` 仍用 `audio.duration`），于是画面轨 `cursor` 仍首尾相连、间隙 0（满足 `视频片段首尾相连，不留空隙` 的硬约束与磁吸重排），但每个旁白在画面内**提前 `TAIL_PAD` 秒结束**，下一段旁白在下一段画面开始之后才开读 → 切换有声画缓冲，且完全不用碰 `TimelineAggregate`/`reconcile` 的不变量。

3. **方案 C（TTS 加静音尾巴）不推荐做主修复**：它会让全产品所有 TTS 消费方（字幕对齐、`sentence_tts_service` 拼接、配音时长变化对话框、`resize_clip` 源长上限）一并改变语义，波及面大于收益；且用户要的是「剪辑时留下的间隔」，不是「把静音录进 TTS 文件」。

4. **方案 B（改磁吸重排允许多个间隙）不推荐**：触碰 S8「每次 Agent 编辑后布局就是 autoOrganize 固定点」不变量和 30+ 处集成测试，性价比最低，且与用户「合理的间隔」可以通过更轻的方式达成相悖。

### 推荐落地的具体改法（供 fix 节点执行，本节点不写代码）

1. **`src/lib/video-editing-agent/systemPrompt.ts`（`buildSystemPrompt`，`rules` 段或 `hardConstraints` 段，`~:744-781`）**
   - 新增一行硬约定（措辞需精简，为 L0 基线留出余量）：
     - 「**旁白切换留缓冲**：每个分镜/片段的画面须比该段旁白**长 0.3–0.6 秒**（或旁白比画面短同样的量），保证每段旁白说完再切；不得让上一段最后一个字与下一段画面/旁白同一时刻切换。用户明确固定总时长时，尾垫从各段预算里扣，不得撑破目标。」
   - 注意：`promptBudgetRatchet.test.ts:60-73` 的 12 条锚点逐字匹配必须保持通过；新增文本会改变 `trackDuration` 或 `rules` 段长度 → 需用 `WRITE_PROMPT_BUDGET_BASELINE=1` 重写 `prompt-budget-baseline.json`，并确保 `noIndexTotal ≤ 18 500` / `total ≤ 19 800`（基线文件 `measuredAt: 2026-12-05` 的书面数字是 18 486 / 19 583，但 **2026-12-20 实测 HEAD `159935a1` 上 `promptBudgetRatchet.test.ts` 已是红的**：`noIndexTotal = 18 540 > 18 500`、`coreWorkflowTools = 9 600 > 9 536`、总量 18 540 > 基线 18 486，3 条失败——见 §八 E6。修复节点**不能**把「14 字符余量」当现状，必须先压缩现有文本恢复余量，再新增条款）。
2. **`backend-services/basic-service/app/services/agent_skills/builtin/explainer-video/SKILL.md`**
   - 第 12 行「旁白与预算」或第 14 行「上轨」补一条：每段画面时长 = 旁白实测时长 + 0.3~0.6s 尾垫；`check_timeline` 允许画面略长（视频轨最长约束本来就要求画面 ≥ 音频）。
   - 同步 `news-digest-video/SKILL.md`（上轨步骤）与 `still-to-clip/SKILL.md:11`（有旁白时 `duration ≈ 该句时长 + 0.3~0.6s`）。
3. **`src/components/video/lib/aiMix/planScriptAutoMix.ts`（`planVoiceOver`，`:323-339`）**
   - 新增常量 `NARRATION_TAIL_PAD_SECONDS = 0.35`（名称与取值需与设计确认，建议 0.3~0.6 可配置）；
   - `const voiceSpan = roundTime(audio.duration ?? 0);` → 画面覆盖用 `const pictureSpan = roundTime(voiceSpan + TAIL_PAD_SECONDS);`
   - `placements.push(place(audio, 'audio', cursor, voiceSpan, segmentNumber), ...coverWithVideos(source?.videos ?? [], cursor, pictureSpan, segmentNumber).placements)`
   - 重要：`cursor` 推进应按 `pictureSpan`（画面轨道仍首尾相接、无空隙），而音频只占 `voiceSpan` → 两段之间自然空出 `TAIL_PAD`，且**不产生视频轨间隙**（所以不触发 `timeline_gap`、不需要改 `reconcile`/`organizeVideoAudioTracks`）；下一段音频起点 = 下一段画面起点（同步）；需检查 `viscoverage`「`coverWithVideos` 循环填满」/ `videoShort` 判定 / `fillSpanWithMaterial` 的尾部余量处理 / `planScriptAutoMix.test.ts` 现有断言（如 `['tts-1',0,4], ['tts-2',4,3]` 会变成 `['tts-2',4.35,3]` 等），并覆盖 `totalDuration` 变化对 `target_duration_mismatch` 的影响。
4. **可选第二批（方案 E）**：在 `qualityLint.ts` 增加「相邻旁白切换无缓冲」的 note 规则（阈值如 0.1~0.2s），并在 `LINT_RULE_CODES` 追加（只可往后加，不得改序号），同时更新测试与 `checked_rules` 文档。**注意 19 条规则的顺序契约（`qualityLint.ts:49-70`），新增只能追加到末尾。**
5. **测试与验证**
   - 跑 `npx vitest run src/lib/video-editing-agent/__tests__/promptBudgetRatchet.test.ts --environment node` 验证 L0 预算棘轮；
   - 跑 `npx vitest run src/components/video/lib/aiMix/__tests__/planScriptAutoMix.test.ts` 及 `reconcile.test.ts`、`autoOrganize.integration.test.ts`；
   - 跑 `npx vitest run --config docs/diagnoses/narration-abrupt-cut-no-tail-gap/repro.config.ts --environment node` 验证复现场景已转为期望行为（`gap > 0`）。

### 风险与注意事项（给 fix 节点）

- **L0 余量极小**：当前 `noIndexTotal = 18 486`，上限 18 500 → 只剩 14 字符。提示词新增必须压缩或删改其他段，否则 `promptBudgetRatchet.test.ts` 直接红。这是设计上刻意保留的棘轮，不要手改基线数字绕过——若确需增长，必须 `WRITE_PROMPT_BUDGET_BASELINE=1` 按实测重写并在评审里说明。
- **注释里的 12 条锚点正则**：`promptBudgetRatchet.test.ts:60-73`；其中锚点 #2「明确时长只能由用户修改」、#3「不为消警告延长总长」与新增「尾垫」条款要措辞兼容（不能删改原句以免锚点失效）。
- **lint 语义**：`audio_gap` 的阈值是 `AUDIO_GAP_SECONDS = 2`（`qualityLint.ts:99`），0.3–0.6s 缓冲不会触发；但 `visual_coverage_mismatch`（`:679-682`）要求非视频内容不超出最后画面——画面比旁白长，不会超。不要为了消 `timeline_gap` 又在视频轨留洞。
- **`resize_clip` 的源长上限**：画面延长仍受 `sourceDuration - clipStart` 限制（`resizeClip.ts:44-52`）；素材本身就比旁白短时会走 `coverSpanWithSources` 的循环覆盖（`fillSpanWithMaterial.ts:51-87`），尾垫会被循环续上而非失败。
- **`add_to_track` 直接上轨路径**（非 autoMix）也需要同样约束：Agent 若手工 `resize_clip` 画面，提示词条款要给出这个可执行手势（当前 `add_to_track` 用 `material.duration` 原长，`addToTrack.ts:175`）。

---

## 七、端到端复现证据摘要（给后续节点）

| 证据 | 位置 |
|---|---|
| `planScriptAutoMix` 把 `span = audio.duration` 且 `cursor += span` | `src/components/video/lib/aiMix/planScriptAutoMix.ts:333-338` |
| 「旁白是时间脊柱，段长 = TTS 音频长度」的设计注释 | `src/components/video/lib/aiMix/planScriptAutoMix.ts:4-8` |
| 画面覆盖到与旁白等长（循环 / 裁剪） | `src/components/video/lib/segments/fillSpanWithMaterial.ts:51-87` |
| Agent reconcile 无条件 flush-pack | `src/lib/video-editing-agent/reconcile.ts:105-112, 214-243` |
| 编辑器 `autoOrganize` 无条件 flush-pack | `src/components/video/timeline/domain/aggregates/TimelineAggregate.ts:252-272`，调用点 `addItem.ts:61` 等 7 处 |
| 系统提示词「不留尾」「多个视频片段首尾相连，不留空隙」 | `src/lib/video-editing-agent/systemPrompt.ts:770-774` |
| L0 预算上限与 12 条锚点 | `src/lib/video-editing-agent/systemPrompt.ts:483-497`；`__tests__/promptBudgetRatchet.test.ts:60-73`；`fixtures/prompt-budget-baseline.json`（`trackDuration: 223`，总量 18 486 / 19 583） |
| TTS 只探测总时长、不追加尾部静音 | `backend-services/basic-service/app/services/tts_service.py:445-451` |
| 旧 AI 混剪 prompt 已写「视频比音频略长 1-2 秒」 | `backend-services/basic-service/app/services/ai_mixed_editing_service.py:412-416` |
| lint 只查 >2s 的静音空洞，不查零间隙切换 | `src/lib/video-editing-agent/tools/qualityLint.ts:98-99, 344-365` |
| 复现测试 + 实测输出 | `docs/diagnoses/narration-abrupt-cut-no-tail-gap/repro.test.ts`、`repro.config.ts`、`repro-output.txt` |

---

## 八、评审补充证据（Subtask #1，2026-12-20，HEAD `159935a1`）

评审复跑了三条命令：

| 命令 | 结果 |
|---|---|
| `npx vitest run --config docs/diagnoses/narration-abrupt-cut-no-tail-gap/repro.config.ts --environment node` | 2 passed（复现成立） |
| `npx vitest run --environment node src/components/video/lib/aiMix/__tests__/planScriptAutoMix.test.ts src/components/video/timeline/store/actions/__tests__/applyScriptAutoMix.test.ts` | 32 passed |
| `npx vitest run --environment node src/lib/video-editing-agent/__tests__/promptBudgetRatchet.test.ts` | **3 failed**（见 E4） |

### E1（重要纠正）根因 1 的 `planScriptAutoMix` 不在用户描述的 Agent 主链路上

- `planScriptAutoMix` 的非测试调用方只有 `src/components/video/hooks/useScriptAutoMix.ts:162`，由 `src/components/video/VideoEditingInterface.tsx:1888` 使用，绑定到素材面板的「AI 自动混剪」按钮（`VideoEditingInterface.tsx:2306` → `onAutoMixAudio={scriptAutoMix.requestAutoMix}`；`MaterialsPanel.tsx:1734-1735` 定义该菜单项）。
- `src/lib/video-editing-agent/` 全目录与 `backend-services/basic-service/app` 均没有 `planScriptAutoMix` / `applyScriptAutoMixAction` / `auto_mix` 的引用。用户说的「我让它去剪一个视频」的 Agent 工具链**不会执行** §三 根因 1 的代码。
- Agent 链路的「等长段长」来自：
  - `add_to_track` 按素材原长上轨：`src/lib/video-editing-agent/tools/addToTrack.ts:174-175`（`duration = material.duration || 5`）；
  - `backend-services/basic-service/app/services/agent_skills/builtin/explainer-video/SKILL.md:12`「按返回的真实时长重新分配镜头和字幕……**视频覆盖音频即可，不能增加固定留尾扩大用户目标**」＋ `systemPrompt.ts:770-774`「视频轨道必须是最长的轨道 / 不留尾 / 多个视频片段首尾相连，不留空隙」→ 模型把每段画面 `resize_clip` 到刚好等于旁白时长、零余量。
- **结论**：复现用例证明的是「AI 自动混剪」按钮路径的同一种病，不是用户报障路径的唯一根因；修 Agent 主链路必须同时动**系统提示词**与**TTS 旁白物证**（E2/E3）。

### E2（决定性反例）方案 D 只在画面 span 加 pad 会破坏 S8 固定点并造成音画累计漂移

原报告 §六 称方案 D「画面轨 cursor 仍首尾相连、间隙 0……下一段音频起点 = 下一段画面起点（同步）……完全不用碰 `TimelineAggregate`/`reconcile` 的不变量」。**该立论不成立**：

1. 两条轨是**各自独立**从 0 贴齐的：
   - 编辑侧 `TimelineAggregate.organizeVideoAudioTracks()`（`TimelineAggregate.ts:252-272`）对每个 video/audio 轨**各自** `let cursor = 0; cursor += item.duration.value`；每次结构性编辑后都会跑（`addItem.ts:61`、`resizeItem.ts:71`、`moveItem.ts:53`、`removeItem.ts:52/86`、`reorderItem.ts:42`、`splitItem.ts:104`、`dragSlice.ts:222` 等）。
   - Agent 侧 `packFlushTrack`（`reconcile.ts:105-112`）同样**每轨独立** cursor；且 `reconcileOverlapsAfterAgentOp` 对**任意带 operation 的调用**都 `packAlways`（`reconcile.ts:187-189`，调用点 `agent.ts:833`、`OperationApplier.ts:615,647`）。
2. 按方案 D 排布后：音频轨是 `tts-1 [0, 2.8]`、`tts-2 [3.15, 5.15]`（**音频轨出现 0.35s 间隙**），视频轨 `[0,3.15]`、`[3.15,5.15]` 连续。
3. 下一次任意结构性编辑触发 `organizeVideoAudioTracks`：音频轨按自己的 cursor 重排 → `tts-2` 从 3.15 被拉回 2.8 → **旁白 2 比画面 2 早 0.35s 开始**；第 k 段累计提前 `0.35·(k−1)` 秒。这与「S8：写入即 organize 固定点」直接冲突，`applyScriptAutoMix.ts:140-142` 的注释「already is a fixed point of organizeVideoAudioTracks (S8)」也会变成假话。
4. 现有测试会直接变红：`src/components/video/timeline/store/actions/__tests__/applyScriptAutoMix.test.ts:152-171`（`keeps segment boundaries aligned after an unrelated edit repacks the tracks`）用 `findOrganizeDrift(get().exportToData())` 断言 `drift: []` 且两轨第 2 段起点同为 10.05；方案 D 下音频轨非贴齐 → `drift` 非空 → 失败。

### E3（封死另一条路）裸旁白音频无法靠裁剪「变长」

- `resize_clip` 上限 `sourceDuration - clipStart`：`tools/resizeClip.ts:43-52`（超出直接报错 `can be at most …s (source ends there)`）；
- `trim_clip` 拒绝 `clipEnd > originalDuration`：`tools/trimClip.ts:65-68`；
- 导出按 `clip_end` 截源文件：`video_composition_service.py:2424-2444`（`-t str(audio_clip_end - audio_clip_start)`）。

**推论**：在「两轨各自从 0 flush-pack」＋「音频不能超源长」两点保持不变的约束下，唯一能让「旁白先说完、留 0.3–0.6s 停顿、下一段才开嗓」的物理载体是**旁白音频文件本身比语音长出一段静音**（其 duration 含尾垫）。也就是方案 C 的形态，而不是方案 D 的单边画面加长。

### E4（实测）L0 预算棘轮在 HEAD 已是红的，原文「余量仅 14/217」为过期数字

- `src/lib/video-editing-agent/__tests__/fixtures/prompt-budget-baseline.json`：`measuredAt: "2026-12-05"`、`noIndexTotal: 18486`、`coreWorkflowTools: 9536`。
- 该基线之后 `3e77fa71`（12-18）扩写了 `promptParts.ts` 的 CLIP_EFFECTS hint（`git show 3e77fa71 -- src/lib/video-editing-agent/promptParts.ts`），12-20 实测 `promptBudgetRatchet.test.ts` **3 条失败**：
  - `expected 18540 to be less than or equal to 18500`（`noIndexTotal` 越过 `L0_NO_INDEX_CHAR_MAX`）
  - `coreWorkflowTools: 9600 > 9536`
  - `expected 18540 to be less than or equal to 18486`（总量越过书面基线）
- 修复节点**不能**把「14 字符余量」当现状：写新提示词前必须先处理这笔已存在的越界（压缩旧文恢复 ≤18 500；若确需增长按项目流程 `WRITE_PROMPT_BUDGET_BASELINE=1` 重测，禁止手改基线数字）。

### E5（补齐引用）TTS 段级 vs 句级的三个真实入口

| 入口 | 前端调用方 | 后端路径 | 是否「段级旁白」 |
|---|---|---|---|
| `/api/tts/convert` | `tools/generateTts.ts:163`（Agent 单段） | `tts_router.py:54-67` → `TTSService.convert_text_to_speech` → `_convert_audio` | 是 |
| `/api/tts/batch-convert`（后端 `/api/tts/convert-batch`） | `tools/batchGenerateTts.ts:124`（Agent 多段） | `batch_tts_service.py:77-84` → `TTSService.convert_text_to_speech` → `_convert_audio` | 是 |
| `/api/tts/convert-sentences` | `hooks/useSegmentVoiceGeneration.ts:268`（脚本面板逐段配音） | `sentence_tts_service.py:160-166` 逐句 `convert_text_to_speech_local`，再 `_concatenate_audio_files`（`:385-424`）拼整段 | 拼完的整段是段级；逐句不是 |

追加尾静音必须落在**段级**：`TTSService._convert_audio`（`tts_service.py:373-403`，在 `:393-397` 的 `file_size` 与 `_audio_result` 之前）；`sentence_tts_service` 只在 `_concatenate_audio_files` 拼完整段后追加一次并重新 ffprobe `total_duration`（`:419-423`），不得改逐句时长（否则 `sentence_results` 的 `start_time/end_time` 与字幕会整体漂移，一段 4 句会多出 4×尾垫）。

---

## 评审结论

**最终推荐修复：方案 C′ —— 段级 TTS 尾部静音垫 + 系统默认提示词条款（推翻原推荐方案 D）。**

### 判定（逐条）

- **保留**：根因 2（`reconcile`/`organizeVideoAudioTracks` 独立贴齐两轨）、根因 3（`systemPrompt.ts:770-774`「不留尾 / 首尾相连不留空隙」＋ `promptBudgetRatchet` 12 锚点约束）、根因 4（`tts_service.py:445-451` 只探测时长、无尾静音）、根因 6（`qualityLint.ts:98-99,344-365,423-439` 的 2s/0.5s 阈值不查「零间隙切换」）。
- **修正**：根因 1 的 `planScriptAutoMix` 只命中脚本面板「AI 自动混剪」按钮，不是用户描述的 Agent 主链路（E1）；Agent 主链路的等长来自 `explainer-video/SKILL.md:12`「视频覆盖音频即可、不能增加固定留尾」＋ `systemPrompt.ts:770-774` 驱动的 `resize_clip` 决策。
- **推翻方案 D**：只在画面 span 加 pad 会让音频轨留洞 → 下一次 `autoOrganize`/`packFlushTrack` 按音频自己的 cursor 拉平 → 第 k 段旁白累计提前 `0.35·(k−1)` 秒，直接破坏 S8 固定点，现有 `applyScriptAutoMix.test.ts:152-171` 必红（E2）。
- **不可行补充**：裸音频 clip 不能靠 `resize_clip`/`trim_clip` 拉长（E3），所以「画面更长」在现有排布律下必须落成「旁白音频素材本身含尾静音」。

### 单一推荐修复（供 Subtask #2 执行）

1. **后端：段级 TTS 默认尾部静音（0.35s，常量 `NARRATION_TAIL_PAD_SECONDS`，可在 0.3–0.6 范围内配置）**
   - 在 `TTSService._convert_audio`（`tts_service.py:373-403`）合成落盘之后、`file_size`/`_audio_result` 之前，调用私有 `_append_tail_silence(output_path, seconds)`：`ffmpeg -y -i out.mp3 -af apad=pad_dur=0.35 -c:a libmp3lame … tmp.mp3` → `os.replace` 回原路径；再由 `_get_audio_duration_with_ffmpeg` 重新探测（`duration` 自然含尾垫，`file_size` 取新文件大小）。
   - **仅 `convert_text_to_speech` 默认 `tail_pad=0.35`**（覆盖 `/api/tts/convert` 与 `/api/tts/convert-batch`，即 Agent 的 `generate_tts` / `batch_generate_tts`）；`convert_text_to_speech_local` 默认 `0`（`sentence_tts_service` 逐句调用不得加垫）；`sentence_tts_service._concatenate_audio_files`（`:385-424`）在拼完整段后追加一次尾静音并重新 ffprobe 更新 `total_duration`（逐句 `start_time/end_time` 不动）。
   - `ffmpeg` 不可用（`_get_ffmpeg_path()` 为 `None`）时跳过并 `logger.warning`，不阻断 TTS、不改既有返回契约；`MOCK_MODE` 跳过。注意 `backend-services/basic-service/tests/test_tts_error_details.py:26-28` 已把 `_get_ffmpeg_path` 猴补为 `None`，`:56,71,167` 断言合成文件字节等于 provider 字节——「ffmpeg 不可用即不垫」同时也是这些测试保持绿色的必要写法。
2. **系统默认提示词与技能（用户点名要求的那一半）**
   - `src/lib/video-editing-agent/systemPrompt.ts:770-774`「强制约束：视频轨道时长规则」新增一条极简条款、保留 12 条锚点原句：「**旁白切换留缓冲**：每段旁白 TTS 时长已含 0.3–0.6s 尾静音；画面 clip 按旁白返回时长（≥）裁剪，不得裁到语音结束点，不得额外再加尾垫；用户固定总时长时，尾垫从脚本/语速预算里先扣，不得撑破目标。」
   - 同步 `backend-services/basic-service/app/services/agent_skills/builtin/explainer-video/SKILL.md:12,14`（把「视频覆盖音频即可、不能增加固定留尾」改为「视频覆盖旁白（含尾垫）即可」）、`news-digest-video/SKILL.md:19`、`still-to-clip/SKILL.md:11`（`duration ≈ 该句旁白返回时长（已含尾垫）`）。
   - 锚点相容性：锚点 #4 `/首尾相连[\s\S]{0,6}不留空隙/` 仍成立——两轨仍各自 flush，停顿在旁白音频**内部**；锚点 #2「明确时长只能由用户修改」、#3「不为消警告延长总长」通过「尾垫从预算扣除」的措辞保留。
   - **先处理 E4**：`promptBudgetRatchet.test.ts` 在 HEAD 已红（18 540 > 18 500、`coreWorkflowTools` 9 600 > 9 536）；先压缩现有提示词回到 ≤18 500/基线内，或在确需增长时按项目流程 `WRITE_PROMPT_BUDGET_BASELINE=1` 重测（严禁手改基线数字），再落新条款。
3. **不动的东西（最小性）**
   - 不改 `planScriptAutoMix` 的 `span = audio.duration` / `cursor += span`：因为 `audio.duration` 已含尾垫，段长随之含停顿，两轨仍严格对齐、固定点仍是固定点（S8 / AS2-03 全绿）。
   - 不改 `TimelineAggregate.organizeVideoAudioTracks` / `reconcile.packFlushTrack` / `applyScriptAutoMix` 的 flush 语义；不新增 lint 规则（原方案 E 作为第二批可选，不进本次最小修复）。
4. **验收（更新复现断言）**
   - 纯函数：给 `planScriptAutoMix` 喂「旁白 3.15s（其中语音 2.8s）+ 视频 10s」两段，断言两轨均为 `[0,3.15]`、`[3.15,5.15]`，且 `findOrganizeDrift` 为空（S8 固定点）。
   - 后端：对 stub mp3 走 `_append_tail_silence`/合成路径后，`duration` 增量 ≈ 0.35 ± 0.05；`ffmpeg` 缺失 / `MOCK_MODE` 时无变化。
   - 回归：`promptBudgetRatchet.test.ts` 绿（含 12 锚点与 18 500 上限）；`planScriptAutoMix.test.ts` 24 条与 `applyScriptAutoMix.test.ts` 8 条保持绿；`test_tts_error_details.py` 全绿。
   - `repro.test.ts` 目前断言的是旧行为（等长段长、零间隙），修复后需按新预期改写（见上「纯函数」一条）。
5. **为什么不选其它方案**
   - **方案 A 纯提示词**：Agent 链路上模型即使照做（把画面裁长 0.35s），两轨独立 flush-pack 也会把它拉成音画错位（E2/E3）；只改提示词不成立。
   - **方案 B 改磁吸重排保留间隙**：牵动 S8 不变量与 30+ 处测试，且与产品长期写入的「首尾相连」硬约束相反，性价比最低。
   - **方案 D**：如 E2 证明，破坏固定点，已推翻。
   - **方案 C′** 是唯一同时满足「段尾有真实停顿、两轨仍严格对齐、不触碰排布不变量、满足用户『写进系统默认提示词』诉求」的最小改动；且顺带修好脚本面板「AI 自动混剪」路径（`convert-sentences` 拼完整段后追加尾垫 → `planScriptAutoMix` 的 `audio.duration` 含尾垫 → 段长含停顿）。



---

## 实施过程发现的方案缺陷（Subtask #2，2026-12-20）

1. **提示词条款压缩后仍需在别处腾字符**：新增「旁白切换留缓冲」条款使 `trackDuration` 从 223 涨到 266（+43）。评审结论称「先压缩现有提示词回到 ≤18 500/基线内，再落新条款」，但未指明压缩点；实测需同时压缩 `generateAiImage.ts` 的 width/height 参数描述（−72）、`getTimeline.ts` 的 cameraMotion 描述（−24）与 `formatCoreToolkit` 的引导句（−20），才把 `noIndexTotal` 从 18 540 降到 18 491（≤18 500）、`coreWorkflowTools` 9508（≤9536）。
2. **条款长度受 `systemPromptTail.test.ts` T4 约束**：83 字符的初版条款让满索引最坏 base 升到 19 595、room 仅 205，脚本尾段降到 `none`，T4 断言 `[compact, ids, notice]` 失败。把条款压到 76 字符（`base` 19 588、room 212、goal 132 + notice 79 = 211 ≤ 212）后 T4 恢复通过。后续若再改 prompt，需同时守住 `promptBudgetRatchet` 与 `systemPromptTail` 两条预算线。
3. **`sentence_tts_service` 的尾垫探测依赖 ffmpeg**：`_append_tail_silence` 在 `_get_ffmpeg_path()` 为 None 时直接跳过（与 `test_tts_error_details.py` 夹具的猴补一致），因此句子级拼接路径在无 ffmpeg 环境下 `total_duration` 也不会虚增；ffprobe 失败时才回退 `total_duration + 0.35`。