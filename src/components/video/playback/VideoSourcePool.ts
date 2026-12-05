/**
 * VideoSourcePool — per-track A/B decode-source pool for the multi-track
 * compositor (spec 02 §2.2 / §2.6).
 *
 * Evolves the single-global A/B idea of {@link ./AbBufferController} into a
 * PER-VISIBLE-TRACK pair: each visible video track owns one active decode
 * `<video>` plus one prewarm `<video>` (A/B), so two tracks can be decoded and
 * composited in the same frame. The legacy controller multiplexed one A/B pair
 * across the single active sequence and therefore could only ever paint one
 * video; that is exactly the limitation S2 removes.
 *
 * Two hard invariants, both inherited from spec 02:
 *
 *   1. RC-B "比对键 == 赋值" (spec 02 §2.6): the key used to decide "did this
 *      track's source change?" is the SAME `resolveSource(seq)` result that is
 *      actually assigned to the element's `src`. We never compare a stale
 *      snapshot URL against a freshly-resolved one — that mismatch is the
 *      documented black-screen root cause. The planner returns `desiredUrl` and
 *      the applier assigns exactly that string. A caller injects `resolveSource`
 *      = `resolveSequencePlaybackUrl(seq, liveMaterials, lockedOpts)` so live
 *      material is authoritative and the locked options are identical on both
 *      the compare and the assign.
 *
 *   2. Source time goes through spec 01 `mapTimelineTimeToSourceTime` via
 *      {@link TrackScheduler.activeClipAt} — never hand-rolled cumulative
 *      offsets. Seek de-bounce uses {@link VIDEO_SEEK_TOLERANCE_SEC}.
 *
 * Structure (mirrors the S1 AudioSyncPool split so the decision logic is
 * jsdom-testable WITHOUT real `<video>`):
 *   - `computeSourcePlan(groups, t, currentState, resolveSource)` → one
 *     {@link TrackSourcePlan} per track. PURE.
 *   - `VideoSourcePool` class → applies the plan to injected
 *     {@link VideoElementLike} objects. The only DOM-touching code, minimal.
 */

import { activeClipAt, prewarmNextAt } from './TrackScheduler';
import { mapTimelineTimeToSourceTime } from '../timeline/domain/services/ClipTimeMapping';
import { VIDEO_SEEK_TOLERANCE_SEC } from './internal/constants';
import { MAX_EFFECTIVE_VOLUME } from '../timeline/infrastructure/effectiveVolume';
import type { VideoTrackGroup } from './types';
import type { VideoSequenceItem } from '../types';

/**
 * Minimal `<video>` surface the pool reads/writes. Real `HTMLVideoElement`
 * satisfies it; tests pass a plain object. Kept structural so the decision path
 * never touches raw DOM.
 */
export interface VideoElementLike {
  src: string;
  currentTime: number;
  readonly readyState: number;
  /**
   * Whether this decode element's own audio is silenced. A NON-detached video
   * track's embedded audio plays from THIS element (so it must be unmuted); a
   * detached track is muted because its audio is owned by a paired independent
   * audio sequence (spec 01 §2.4 / RISK 2 routing). Optional so plain test fakes
   * need not declare it.
   */
  muted?: boolean;
  /**
   * Output loudness of this decode element's OWN (embedded) audio, in [0,1].
   * Carries the active clip's effective per-clip volume (item × track, already
   * composited upstream by `CompositionAdapter.extractVideoSequences`) so a
   * non-detached video track's preview loudness follows live track/clip volume
   * drags — mirroring `AudioSyncPool` for independent audio tracks. Real
   * `HTMLVideoElement` exposes it; optional so plain structural test fakes that
   * predate volume need not declare it.
   */
  volume?: number;
  /**
   * Whether the element is currently paused (not advancing). Read by the §5.2
   * per-frame state machine to decouple "make it paint" (start MUTED so muted
   * autoplay — allowed by every policy — gets it decoding) from "restore its
   * audio route" (only once it is CONFIRMED playing, by THIS frame's plan, so
   * there is no stale-closure mis-route). Real `HTMLVideoElement` exposes it;
   * test fakes already declare it. Optional + read-only so a bare structural
   * fake still satisfies the interface.
   */
  readonly paused?: boolean;
  /**
   * Whether a seek is currently in flight (a `currentTime` assignment that has
   * not yet settled to a `seeked`). Read by the in-flight seek guard in
   * {@link VideoSourcePool._ensureSeeked} so the per-frame planner never
   * re-assigns `currentTime` while a seek is still running — repeatedly
   * interrupting a mid-clip seek while the free-running composition clock raced
   * ahead is exactly what kept the element stuck below `readyState 2`, i.e. the
   * play-from-middle black screen
   * (timeline-preview-midclip-play-black-screen 方案 B). Real `HTMLVideoElement`
   * exposes it; plain test fakes may omit it (treated as "not seeking"). Optional
   * + read-only.
   */
  readonly seeking?: boolean;
  play(): Promise<void> | void;
  pause(): void;
}

/**
 * Resolves the playable URL for a sequence at play time. Callers inject
 * `(seq) => resolveSequencePlaybackUrl(seq, liveMaterials, lockedOpts)?.url`
 * so the SAME live-material resolution drives both the change-decision and the
 * assignment (RC-B). Returning `null` means "no playable source right now".
 */
export type SequenceSourceResolver = (seq: VideoSequenceItem) => string | null;

/**
 * Current per-track element state the planner needs to make de-bounce
 * decisions without touching DOM. The pool reads these off live elements before
 * planning; tests supply them directly.
 */
export interface TrackElementState {
  /** The element's currently-assigned src (normalized by the caller / empty). */
  currentSrc: string;
  /** The element's current decode time (seconds). */
  currentTime: number;
  /** Whether a prewarm element exists for this track (enables prewarm planning). */
  hasPrewarm: boolean;
  /** The prewarm element's currently-assigned src (for prewarm de-dupe). */
  prewarmSrc?: string;
  /**
   * The prewarm element's current decode time. Lets the planner tell
   * "already warmed AND parked on the right frame" (nothing to do) from
   * "same url, different in-point" (two adjacent clips cut from ONE material),
   * which still needs a re-park or the promotion lands off-target. Optional:
   * callers that predate prewarmed seating omit it and keep the url-only de-dupe.
   */
  prewarmTime?: number;
}

export type CurrentStateByTrack = Readonly<Record<string, TrackElementState>>;

/** Per-track decision for one frame. */
export interface TrackSourcePlan {
  trackId: string;
  /** Z-order (lower draws first) — carried through for layer assembly. */
  z: number;
  /**
   * URL the active element must hold this frame, or null when the track has no
   * active clip / unresolvable source (the track contributes nothing).
   */
  desiredUrl: string | null;
  /** Mapped source-media time to read (via ClipTimeMapping), or null when idle. */
  desiredSourceTime: number | null;
  /** True when `desiredUrl` differs from the element's current src (needs assign). */
  needsSrcSwap: boolean;
  /** True when |currentTime - desiredSourceTime| exceeds the seek tolerance. */
  needsSeek: boolean;
  /** Active clip id (for diagnostics / per-track scheduling), or null when idle. */
  activeClipId: string | null;
  /** URL of the next clip to prewarm into the B element, or null when none. */
  prewarmUrl: string | null;
  /**
   * Source-media time the prewarm element must already sit on, so promoting it to
   * `active` needs no cold seek. Computed with the SAME spec 01
   * `mapTimelineTimeToSourceTime` that {@link activeClipAt} uses, against the next
   * clip's own `startTime` — parking on the raw `clipStart` would be off by a frame
   * for a trimmed clip and the promotion would be wasted (见 analysis §3.8(d)).
   */
  prewarmSourceTime: number | null;
  /**
   * Whether the active element's OWN audio must be muted this frame. True when
   * the active clip's audio is detached (paired audio track owns it → no double
   * audio); false otherwise so a non-detached track's embedded audio plays from
   * its decode element (RISK 2 routing). Idle tracks are muted.
   */
  muteAudio: boolean;
  /**
   * Effective loudness [0, MAX_EFFECTIVE_VOLUME] for the active element's OWN
   * audio this frame: the clip's volume (`seq.volume`, already item × track)
   * times the preview master volume; defaults to 1. Carried unclamped above 1 so
   * the injected `applyVolume` can boost it (ME-06); the default writer clamps
   * it into the element's [0,1]. Idle/detached tracks carry 1 here but never
   * sound (the `muteAudio` route silences them).
   */
  desiredVolume: number;
}

/**
 * Clamp to the effective range export applies ([0, MAX_EFFECTIVE_VOLUME]);
 * NaN/±∞ → 0. `seq.volume` is already the item × track composite, so never
 * re-multiply by track volume here (that would double-apply).
 */
function clampEffectiveVolume(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.min(value, MAX_EFFECTIVE_VOLUME);
}

/** The default volume writer: the element's own [0,1] range, no gain. */
function writeElementVolume(_trackId: string, element: VideoElementLike, volume: number): void {
  element.volume = Math.min(1, clampEffectiveVolume(volume));
}

function normalizeSrc(src: string | null | undefined): string {
  if (!src) return '';
  try {
    const base =
      typeof window !== 'undefined' && window.location
        ? window.location.href
        : 'http://localhost/';
    return new URL(src, base).href;
  } catch {
    return src;
  }
}

/**
 * Compute the per-track source plan at composition time `t`. PURE.
 *
 * For each visible video track:
 *   - find the active clip (`activeClipAt` → spec 01 source time),
 *   - resolve its desired URL via the injected resolver (SAME resolution used
 *     for assignment — RC-B),
 *   - decide `needsSrcSwap` by comparing the resolved URL against the element's
 *     CURRENT src (both normalized), not against any stale sequence snapshot,
 *   - decide `needsSeek` by the {@link VIDEO_SEEK_TOLERANCE_SEC} de-bounce,
 *   - resolve the next clip's URL to prewarm (when a B element exists).
 */
export function computeSourcePlan(
  groups: readonly VideoTrackGroup[],
  t: number,
  currentState: CurrentStateByTrack,
  resolveSource: SequenceSourceResolver,
  seekToleranceSec: number = VIDEO_SEEK_TOLERANCE_SEC,
): TrackSourcePlan[] {
  return groups.map((group) => {
    const state = currentState[group.trackId];
    const hit = activeClipAt(group.items, t);
    // GAP 预取（analysis §3.8(c) 的第 2 处断点）：没有 active 片段时也必须继续算
    // `prewarmUrl` —— 片段之间的空隙是唯一的「免费预取窗口」。`prewarmNextAt`
    // 本来就实现了 gap 语义（TrackScheduler.ts:98-104），此前被这里的提前 return
    // 与 `idlePlan` 里硬编码的 `prewarmUrl: null` 一起掐死。
    if (!hit) {
      return idlePlan(
        group.trackId,
        group.z,
        null,
        computePrewarm(group.items, t, resolveSource, state, seekToleranceSec),
      );
    }

    const desiredUrl = resolveSource(hit.clip);
    if (!desiredUrl) {
      return idlePlan(
        group.trackId,
        group.z,
        hit.clip.id,
        computePrewarm(group.items, t, resolveSource, state, seekToleranceSec),
      );
    }

    const currentSrc = state ? state.currentSrc : '';
    const needsSrcSwap = normalizeSrc(currentSrc) !== normalizeSrc(desiredUrl);

    const desiredSourceTime = hit.sourceTime;
    const currentTime = state ? state.currentTime : 0;
    // A fresh src always needs an initial seek; otherwise debounce.
    const needsSeek =
      needsSrcSwap ||
      Math.abs(currentTime - desiredSourceTime) > seekToleranceSec;

    return {
      trackId: group.trackId,
      z: group.z,
      desiredUrl,
      desiredSourceTime,
      needsSrcSwap,
      needsSeek,
      activeClipId: hit.clip.id,
      ...prewarmFields(
        computePrewarm(group.items, t, resolveSource, state, seekToleranceSec, desiredUrl),
      ),
      // Embedded audio plays from this element unless the clip is detached.
      muteAudio: hit.clip.audioDetached === true,
      // Per-clip effective loudness (item × track, already composited into
      // `seq.volume` upstream) times the preview master volume (PV3-03).
      desiredVolume: clampEffectiveVolume((hit.clip.volume ?? 1) * (group.volumeScale ?? 1)),
    };
  });
}

function idlePlan(
  trackId: string,
  z: number,
  clipId: string | null = null,
  prewarm: PrewarmTarget | null = null,
): TrackSourcePlan {
  return {
    trackId,
    z,
    desiredUrl: null,
    desiredSourceTime: null,
    needsSrcSwap: false,
    needsSeek: false,
    activeClipId: clipId,
    ...prewarmFields(prewarm),
    // An idle track contributes no audio — keep its decode element muted.
    muteAudio: true,
    // Idle tracks are silenced via `muteAudio`; the value here is inert.
    desiredVolume: 1,
  };
}

/** What the B element should be warmed to: the next clip's url + park time. */
interface PrewarmTarget {
  url: string;
  /** Source time to park the B element on, so promotion needs no seek. */
  sourceTime: number;
}

/**
 * Resolve the next clip to warm into the B element (url + the source time to park
 * on), or null when there is no next clip, no prewarm element, or it is already
 * warmed to that URL.
 */
function computePrewarm(
  items: readonly VideoSequenceItem[],
  t: number,
  resolveSource: SequenceSourceResolver,
  state: TrackElementState | undefined,
  seekToleranceSec: number = VIDEO_SEEK_TOLERANCE_SEC,
  activeUrl: string | null = null,
): PrewarmTarget | null {
  if (!state || !state.hasPrewarm) return null;
  const next = prewarmNextAt(items, t);
  if (!next) return null;
  const url = resolveSource(next.clip);
  if (!url) return null;
  // 下一个片段用的就是当前正在播的那个文件（同一素材切成相邻片段）→ 提升毫无意义
  // （`needsSrcSwap` 本就会是 false），预热只会让第二路 `<video>` 把同一个文件再解一
  // 遍、白抢一个解码通道（analysis §3.8(b) 的并发解码上限问题）。直接跳过。
  if (activeUrl && normalizeSrc(activeUrl) === normalizeSrc(url)) return null;
  // 与 `activeClipAt` 用同一个星等映射（analysis §3.8(d)）：直接赋 `clipStart`
  // 对被 trim 过的片段会差一帧，换源后仍会被 0.25s 容差判为「需要 seek」，等于白
  // 预热。
  const sourceTime = mapTimelineTimeToSourceTime(next.clip, next.clip.startTime);
  if (state.prewarmSrc && normalizeSrc(state.prewarmSrc) === normalizeSrc(url)) {
    // B 已经装着这个 url → 不需要重新加载。但「同一素材切成相邻片段」时 url 相同而
    // in-point 不同，仍然要把它 park 到新的源时间点，否则提升过去会差一帧（随后又
    // 被 0.25s 容差判为需要 seek，等于白预热）。宿主没报 prewarmTime 时就只能按
    // url 去重（保持旧行为）。
    const parked = state.prewarmTime;
    if (parked === undefined) return null;
    if (Math.abs(parked - sourceTime) <= seekToleranceSec) return null;
  }
  return { url, sourceTime };
}

/** Spread a prewarm target into the two plan fields (null → both null). */
function prewarmFields(prewarm: PrewarmTarget | null): {
  prewarmUrl: string | null;
  prewarmSourceTime: number | null;
} {
  return prewarm
    ? { prewarmUrl: prewarm.url, prewarmSourceTime: prewarm.sourceTime }
    : { prewarmUrl: null, prewarmSourceTime: null };
}

/** One physical A/B element pair for a track. */
export interface TrackElements {
  active: VideoElementLike;
  prewarm: VideoElementLike | null;
}

/** Resolves (or lazily creates) the A/B element pair bound to a track id. */
export type TrackElementResolver = (trackId: string) => TrackElements | null;

/** Preview audio hooks injected by the host (ME-06). Both default to plain element writes. */
export interface VideoSourcePoolOptions {
  /** Writes an effective [0, MAX_EFFECTIVE_VOLUME] volume to the element. */
  applyVolume?: (trackId: string, element: VideoElementLike, volume: number) => void;
  /**
   * Called before `src` is assigned; returns the element to assign on — a fresh
   * one when the current element is gain-routed and cannot play `url`.
   */
  prepareElementForSrc?: (
    trackId: string,
    role: 'active' | 'prewarm',
    element: VideoElementLike,
    url: string,
  ) => VideoElementLike;
  /**
   * Persist an A/B ROLE SWAP for a track in the HOST's element pool (active
   * <-> prewarm) and return whether it happened. Required for real prewarm: the
   * pool decides WHEN to promote, but only the host owns the
   * `Map<trackId, {active, prewarm}>` every later `_snapshotState` reads
   * (timeline-preview-stutter-many-clips §3.3: 全仓没有 prewarm -> active 提升路径).
   * Absent -> promotion stays disabled and the applier keeps the old cold swap on
   * `active`, so plain fakes and pre-existing tests are unaffected.
   */
  swapTrackElements?: (trackId: string) => boolean;
}

/**
 * Thin stateful applier. Reads each track's live element state, runs the pure
 * planner, then assigns src / seeks / prewarms. The assigned src is byte-equal
 * to the `desiredUrl` the planner compared against (RC-B).
 */
export class VideoSourcePool {
  private readonly _resolveElements: TrackElementResolver;
  private readonly _resolveSource: SequenceSourceResolver;
  private readonly _seekTolerance: number;
  private readonly _applyVolume: NonNullable<VideoSourcePoolOptions['applyVolume']>;
  private readonly _prepareElementForSrc: VideoSourcePoolOptions['prepareElementForSrc'];
  private readonly _swapTrackElements: VideoSourcePoolOptions['swapTrackElements'];

  constructor(
    resolveElements: TrackElementResolver,
    resolveSource: SequenceSourceResolver,
    seekToleranceSec: number = VIDEO_SEEK_TOLERANCE_SEC,
    options: VideoSourcePoolOptions = {},
  ) {
    this._resolveElements = resolveElements;
    this._resolveSource = resolveSource;
    this._seekTolerance = seekToleranceSec;
    this._applyVolume = options.applyVolume ?? writeElementVolume;
    this._prepareElementForSrc = options.prepareElementForSrc;
    this._swapTrackElements = options.swapTrackElements;
  }

  /**
   * Plan + apply one frame. Returns, per track, the active `<video>` element to
   * draw (or null when idle) plus the plan (for diagnostics / layer assembly).
   * Assignment never re-resolves the URL — it uses the planned `desiredUrl`.
   */
  sync(
    groups: readonly VideoTrackGroup[],
    t: number,
    isPlaying: boolean,
  ): { plan: TrackSourcePlan; element: VideoElementLike | null }[] {
    const currentState = this._snapshotState(groups);
    const plans = computeSourcePlan(
      groups,
      t,
      currentState,
      this._resolveSource,
      this._seekTolerance,
    );
    return plans.map((plan) => ({
      plan,
      element: this._apply(plan, isPlaying),
    }));
  }

  private _snapshotState(groups: readonly VideoTrackGroup[]): CurrentStateByTrack {
    const out: Record<string, TrackElementState> = {};
    for (const group of groups) {
      const els = this._resolveElements(group.trackId);
      if (!els) continue;
      out[group.trackId] = {
        currentSrc: els.active.src ?? '',
        currentTime: els.active.currentTime ?? 0,
        hasPrewarm: els.prewarm !== null,
        prewarmSrc: els.prewarm?.src ?? '',
        prewarmTime: els.prewarm?.currentTime,
      };
    }
    return out;
  }

  private _apply(plan: TrackSourcePlan, isPlaying: boolean): VideoElementLike | null {
    const els = this._resolveElements(plan.trackId);
    if (!els) return null;
    let el = els.active;

    if (plan.desiredUrl === null || plan.desiredSourceTime === null) {
      // Idle track — mute + pause its decode source so it is not heard / not
      // advancing.
      el.muted = true;
      this._pauseQuietly(el);
      // GAP 预取（analysis §3.8(c) 第 3 处断点）：空闲轨仍要给 B 元素预热下一片段
      // —— 片段之间的空隙是唯一的「免费预取窗口」，此前这里直接 return 跳过了。
      this._warmFromPlan(plan, els);
      return null;
    }

    // 真预取（analysis §3.3 / §六 A）：换源时若 B 元素已预热到目标源且可绘制，就做
    // 「角色交换」而不是在 active 上重赋 src —— 后者把 readyState 打回 0，触发一次
    // 跨越 clip 边界的冷加载（即用户可感知的数百毫秒冻结）。
    // 提升前的 active 先记下：交换后它就是「刚退位的旧 active」。用捕获的引用而不是
    // 重新取 `els.active`，是为了不依赖宿主以哪种方式写回池子（建新对象或就地修改）。
    const previousActive = el;
    const promoted =
      plan.needsSrcSwap && this._promotePrewarm(plan.trackId, els, plan.desiredUrl);
    if (promoted) {
      // 交换已写回宿主池，重新解析才能拿到新的 active 角色。
      el = this._resolveElements(plan.trackId)?.active ?? els.active;
      // 退位的旧 active 必须立刻静音并停下：它此刻仍是 play() 状态且未被静音，而本帧
      // 末尾的 `_warmFromPlan` 未必会覆盖它（最后一个片段没有下一段可预热），那样它就
      // 成了一路「既在解码又出声」的孤儿元素，与刚提升的 active 叠成双路解码 + 双份
      // 音频 —— 恰好是本次优化要消灭的那类浪费。
      this._silenceDemoted(previousActive);
    } else if (plan.needsSrcSwap) {
      el = this._prepareForSrc(plan.trackId, 'active', el, plan.desiredUrl);
      // RC-B: assign exactly the planned URL (== the compare key).
      el.src = plan.desiredUrl;
    }
    // 刚提升的元素已经停在正确的源时间点上（_warm 会 park 到那里），因此不按「刚
    // 换源」处理：走正常容差 + in-flight 守卫，避免把它再拽进一次无谓的 seek。
    this._ensureSeeked(el, plan.desiredSourceTime, !promoted && plan.needsSrcSwap);

    if (isPlaying) {
      // §5.1 / §5.2: decouple "make the element decode/paint" from "should it be
      // heard". An element not yet confirmed playing is (re)started MUTED — muted
      // autoplay is allowed under every autoplay policy, so this guarantees it
      // decodes and paints. Only once it is CONFIRMED playing do we restore this
      // frame's audio route, reading the CURRENT plan.muteAudio (never a captured
      // closure) so switching to a detached clip mutes on the very next frame.
      if (el.paused === true) {
        el.muted = true;
        this._kickPlay(el);
      } else {
        // Confirmed playing — route embedded audio: a non-detached track's
        // decode element carries its own audio (unmuted); a detached track is
        // muted so its paired audio sequence is the sole source (no double
        // audio). RISK 2.
        el.muted = plan.muteAudio;
        // Apply this frame's per-clip loudness so live track/clip volume drags
        // are heard immediately (mirrors AudioSyncPool for audio tracks).
        this._applyVolume(plan.trackId, el, plan.desiredVolume);
      }
    } else {
      // Paused: hold the final audio route but make no sound.
      el.muted = plan.muteAudio;
      this._applyVolume(plan.trackId, el, plan.desiredVolume);
      this._pauseQuietly(el);
    }

    // 顺序很关键：必须在提升之后再预热 —— 交换后 els.prewarm 已经是「刚退下来的旧
    // active」，正好拿去装再下一个片段；若放在前面，会把刚预热好的 B 覆盖掉。
    this._warmFromPlan(plan, this._resolveElements(plan.trackId) ?? els);
    return el;
  }

  /**
   * Silence and park an element that just LOST the `active` role in a promotion.
   *
   * A demoted element is the one that was playing a moment ago: `paused === false`,
   * unmuted, still holding the previous clip's audio route. Nothing else in this
   * frame is guaranteed to touch it — the prewarm branch is skipped when there is
   * no next clip or it resolves to the same url — so without this it keeps
   * decoding and sounding alongside the promoted element (double decode + double
   * audio, the very waste this optimisation exists to remove).
   */
  private _silenceDemoted(el: VideoElementLike | null): void {
    if (!el) return;
    el.muted = true;
    this._pauseQuietly(el);
  }

  /** Warm the B element to this frame's prewarm target (no-op when none). */
  private _warmFromPlan(plan: TrackSourcePlan, els: TrackElements): void {
    if (!plan.prewarmUrl || !els.prewarm) return;
    this._warm(plan.trackId, els.prewarm, plan.prewarmUrl, plan.prewarmSourceTime);
  }

  /**
   * Promote the B element to `active` when it already holds the target source and
   * is drawable, so the clip boundary costs NO cold load (analysis §3.3 / §六 A).
   *
   * Guards, each load-bearing:
   *   - the host must be able to persist the swap, else the next
   *     {@link _snapshotState} still reads the old element and we oscillate;
   *   - B must hold exactly the target url (normalized — the same comparison the
   *     planner uses, so RC-B "比对键==赋值" is untouched);
   *   - B must be at `HAVE_CURRENT_DATA` or better: promoting into a still-loading
   *     element just trades one cold element for another and the compositor draws
   *     neither (`CanvasCompositor` skips `readyState < 2`).
   *
   * @returns true when the roles were swapped in the host pool.
   */
  private _promotePrewarm(
    trackId: string,
    els: TrackElements,
    desiredUrl: string,
  ): boolean {
    const prewarm = els.prewarm;
    if (!prewarm || !this._swapTrackElements) return false;
    if (normalizeSrc(prewarm.src) !== normalizeSrc(desiredUrl)) return false;
    if (prewarm.readyState < 2) return false;
    return this._swapTrackElements(trackId);
  }

  /** The element to assign `url` on — the host may swap a gain-routed one (ME-06). */
  private _prepareForSrc(
    trackId: string,
    role: 'active' | 'prewarm',
    el: VideoElementLike,
    url: string,
  ): VideoElementLike {
    return this._prepareElementForSrc ? this._prepareElementForSrc(trackId, role, el, url) : el;
  }

  /**
   * Seek the element to `targetSourceTime` only when outside tolerance (or when
   * the src was just swapped, which always needs the initial seek). De-bounced
   * so steady playback never re-seeks every frame.
   *
   * In-flight seek guard (timeline-preview-midclip-play-black-screen 方案 B):
   * once a seek is already running (`el.seeking === true`) or the element has
   * dropped below `HAVE_CURRENT_DATA` (`readyState < 2`, i.e. mid seek/buffer),
   * do NOT re-assign `currentTime`. Re-assigning it every frame while the
   * free-running composition clock raced ahead is what kept restarting the
   * mid-clip seek, so the element never reached a drawable state and the
   * compositor only ever painted the black letterbox. A fresh src swap bypasses
   * the guard because the new element genuinely needs its initial seek to the
   * target; once it settles the readiness path picks the seek back up.
   */
  private _ensureSeeked(
    el: VideoElementLike,
    targetSourceTime: number,
    srcJustSwapped: boolean,
  ): void {
    if (srcJustSwapped) {
      this._assignCurrentTime(el, targetSourceTime);
      return;
    }
    // Never interrupt an in-flight / mid-buffer seek (方案 B).
    if (el.seeking === true || el.readyState < 2) return;
    if (Math.abs(el.currentTime - targetSourceTime) > this._seekTolerance) {
      this._assignCurrentTime(el, targetSourceTime);
    }
  }

  private _assignCurrentTime(el: VideoElementLike, targetSourceTime: number): void {
    try {
      el.currentTime = targetSourceTime;
    } catch {
      // jsdom / unsupported element — the next ready tick reconciles.
    }
  }

  private _warm(
    trackId: string,
    prewarm: VideoElementLike,
    url: string,
    parkSourceTime: number | null,
  ): void {
    if (normalizeSrc(prewarm.src) === normalizeSrc(url)) {
      // Same source but a new in-point (two adjacent clips cut from one material)
      // still needs re-parking, else the promotion lands off-target.
      this._parkWarm(prewarm, parkSourceTime);
      return;
    }
    const target = this._prepareForSrc(trackId, 'prewarm', prewarm, url);
    target.src = url;
    // Keep the prewarm element parked so it decodes without driving the clock.
    this._pauseQuietly(target);
    this._parkWarm(target, parkSourceTime);
  }

  /**
   * Park the prewarm element on the source time its clip starts at, so promoting
   * it to `active` lands on the right frame with NO seek (analysis §3.8(d): the
   * old `_warm` left it at 0s, so a promotion still had to seek — 白预热). Reuses
   * the same `currentTime` write as the fresh-src branch of {@link _ensureSeeked}
   * and skips while a seek is in flight, so the prewarm element is never
   * interrupted into never becoming ready.
   */
  private _parkWarm(prewarm: VideoElementLike, parkSourceTime: number | null): void {
    if (parkSourceTime === null) return;
    if (prewarm.seeking === true) return;
    if (Math.abs(prewarm.currentTime - parkSourceTime) <= this._seekTolerance) return;
    this._assignCurrentTime(prewarm, parkSourceTime);
  }

  /**
   * Ensure the element is decoding/painting (§5.1). Starts it MUTED — muted
   * autoplay is allowed by every autoplay policy — so the canvas can `drawImage`
   * it; the audio route is restored by {@link _apply} once `el.paused === false`.
   *
   * If `play()` rejects (autoplay gate / interrupted by a near-simultaneous
   * seek), retry ONCE when the element next fires `canplay` — but ONLY when it is
   * a real `EventTarget`. The structural {@link VideoElementLike} stub has no
   * `addEventListener` (R-4), so a plain fake keeps the old swallow-the-rejection
   * behavior and never throws. `__ecliptrixPlayKick` de-dupes the listener so a
   * rejection every frame does not stack listeners (idempotent).
   */
  private _kickPlay(el: VideoElementLike): void {
    el.muted = true;
    const result = el.play();
    if (!result || typeof (result as Promise<void>).catch !== 'function') {
      return;
    }
    (result as Promise<void>).catch(() => {
      this._scheduleCanplayRetry(el);
    });
  }

  private _scheduleCanplayRetry(el: VideoElementLike): void {
    const target = el as VideoElementLike & {
      addEventListener?: (
        type: string,
        listener: () => void,
        opts?: { once?: boolean },
      ) => void;
      __ecliptrixPlayKick?: boolean;
    };
    if (typeof target.addEventListener !== 'function' || target.__ecliptrixPlayKick) {
      // Plain object stub (no EventTarget) → mirror the old behavior: the
      // rejection is already swallowed by the .catch above. Already-armed → skip.
      return;
    }
    target.__ecliptrixPlayKick = true;
    target.addEventListener(
      'canplay',
      () => {
        target.__ecliptrixPlayKick = false;
        target.muted = true;
        const retry = el.play();
        if (retry && typeof (retry as Promise<void>).catch === 'function') {
          (retry as Promise<void>).catch(() => undefined);
        }
      },
      { once: true },
    );
  }

  private _pauseQuietly(el: VideoElementLike): void {
    try {
      el.pause();
    } catch {
      // ignore — non-fatal
    }
  }
}
