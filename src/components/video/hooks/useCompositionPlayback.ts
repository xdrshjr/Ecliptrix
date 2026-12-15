'use client';

/**
 * useCompositionPlayback — the multi-track preview ORCHESTRATION hook
 * (spec 02 §2.1 / §2.6 / §3, S3). Replaces useVideoPlayback's responsibility on
 * the new compositor path (the new path coexists with v1 until S4 deletes v1).
 *
 * Given `compositionPlayback` (videoSequences + audioSequences +
 * subtitleSequences + passthrough fields), the live materials, and a
 * {@link PreviewCanvasHandle}, it:
 *
 *   1. Builds the {@link VideoTrackGroup}[] / {@link AudioSyncGroup}[] the
 *      {@link MultiTrackPlaybackEngine} consumes — grouping sequences by track,
 *      carrying z / opacity / transition / audioDetached, and tagging audio
 *      groups so a detached video track's embedded audio is owned by its paired
 *      audio sequence (no double audio, spec 01 §2.4).
 *   2. Injects `resolveSequencePlaybackUrl(seq, liveMaterials, lockedOpts)` as
 *      the engine's source resolver with the SAME locked options on every call,
 *      so the VideoSourcePool's "did the source change?" key equals the value it
 *      assigns (RC-B "比对键 == 赋值"). Options are locked at first build.
 *   3. Owns the engine lifecycle: attach to the PreviewCanvas refs, play / pause
 *      / seek / scrub from the single composition clock, dispose on unmount.
 *   4. Applies the readiness gate: a direct local material is ready as soon as
 *      `canPreviewDirectLocalMaterial(material)` is true — never blocked on a
 *      missing proxy / download state.
 *   5. Feeds REAL overlay data (subtitle items + image items) to the engine, so
 *      the new path assembles layers itself and does NOT depend on the old v2
 *      `v2OverlaysProvider` `[]` stub.
 *
 * Pure decision logic (group building, readiness, image extraction) is exported
 * as functions so it is jsdom-testable WITHOUT a real engine or canvas.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CanvasFit, MaterialItem, TimelineState } from '@/types';
import { isStillImageItem } from '../timeline/infrastructure/renderableTimeline';
import type {
  CompositionPlayback,
  VideoSequenceItem,
  AudioSequenceItem,
  SubtitleSequenceItem,
} from '../types';
import {
  MultiTrackPlaybackEngine,
  type MultiTrackAttachDeps,
  type MultiTrackTimelineFacade,
  type MultiTrackPhase,
  type VideoTrackGroup,
  type AudioSyncGroup,
} from '../playback';
import type { ImageOverlayInput } from '../playback/ImageOverlayLayer';
import {
  resolveSequencePlaybackUrl,
  type ResolveSequencePlaybackUrlOptions,
} from '../lib/resolveSequencePlaybackUrl';
import { canPreviewDirectLocalMaterial } from '../lib/localMaterial';
import { cameraMotionFingerprint } from '../playback/camera/fingerprint';
import {
  REACT_PLAYHEAD_THROTTLE_MS,
  PLAYBACK_SCRUB_ECHO_TOLERANCE_SEC,
} from '../playback/internal/constants';
import type { PreviewCanvasHandle } from '../components/VideoPlayerPanel/PreviewCanvas';
import { imageOverlaySourceUrl } from '../components/VideoPlayerPanel/imageOverlays';
import type { OutputSize } from '../lib/subtitleLayout';
import { isPreviewVolumeBoostEnabled } from '@/lib/playbackFlags';

// ---------------------------------------------------------------------------
// Pure group / overlay builders (jsdom-testable without an engine or canvas).
// ---------------------------------------------------------------------------

/**
 * Group video sequences into per-track {@link VideoTrackGroup}s ordered bottom→
 * top. `z` is taken from each track's first item `trackZ` (lower draws first),
 * falling back to first-seen track order so the result is deterministic even
 * when `trackZ` is absent. Item order within a track is preserved (the upstream
 * extractor keeps them startTime-ordered, satisfying TrackScheduler INV-5).
 * `volumeScale` is the preview master volume carried onto every group (PV3-03).
 */
export function buildVideoTrackGroups(
  sequences: readonly VideoSequenceItem[],
  volumeScale = 1,
): VideoTrackGroup[] {
  const byTrack = new Map<string, VideoSequenceItem[]>();
  const order: string[] = [];
  for (const seq of sequences) {
    const trackId = seq.trackId;
    let bucket = byTrack.get(trackId);
    if (!bucket) {
      bucket = [];
      byTrack.set(trackId, bucket);
      order.push(trackId);
    }
    bucket.push(seq);
  }
  const groups = order.map((trackId, index) => {
    const items = byTrack.get(trackId) ?? [];
    const z = items[0]?.trackZ ?? index;
    return { trackId, z, items, volumeScale };
  });
  // Stable z-ascending order (bottom→top) regardless of insertion order.
  groups.sort((a, b) => a.z - b.z);
  return groups;
}

/**
 * Build the audio sync groups the {@link AudioSyncPool} ticks — one `'audio'`
 * group per INDEPENDENT audio sequence track. RISK 2 routing decision: a video
 * track's EMBEDDED audio is NOT routed here; it plays from the track's own
 * decode `<video>` element (the VideoSourcePool unmutes a non-detached active
 * clip and mutes a detached one). The AudioSyncPool therefore owns only
 * independent audio tracks (including the audio sequence DETACHED from a video
 * via spec 01 §2.4), which is exactly what keeps "no double audio" intact:
 * a detached video track's decode element is muted, and its paired audio
 * sequence (an independent `'audio'` group here) carries the sound.
 *
 * Track volume is already normalized into each sequence's `volume` by the
 * CompositionAdapter (item.volume × track.volume / 100, clamped [0,2]); the
 * per-group `volume` is therefore NOT the track scalar but the preview master
 * volume (PV3-03, default 1), which the pool multiplies into every clip.
 */
export function buildAudioSyncGroups(
  audioSequences: readonly AudioSequenceItem[],
  masterVolume = 1,
): AudioSyncGroup[] {
  const groups: AudioSyncGroup[] = [];

  const audioByTrack = new Map<string, AudioSequenceItem[]>();
  const audioOrder: string[] = [];
  for (const seq of audioSequences) {
    let bucket = audioByTrack.get(seq.trackId);
    if (!bucket) {
      bucket = [];
      audioByTrack.set(seq.trackId, bucket);
      audioOrder.push(seq.trackId);
    }
    bucket.push(seq);
  }
  for (const trackId of audioOrder) {
    groups.push({
      trackId,
      muted: false,
      volume: masterVolume,
      kind: 'audio',
      items: (audioByTrack.get(trackId) ?? []).map((seq) => ({
        id: seq.id,
        startTime: seq.startTime,
        duration: seq.duration,
        clipStart: seq.clipStart,
        clipEnd: seq.clipEnd,
        volume: seq.volume,
        // Carry the source URL so the AudioSyncPool can assign it to the audio
        // element's `src` before play (the missing link that left audio silent).
        url: seq.url,
      })),
    });
  }

  return groups;
}

/**
 * Extract the active-able image-overlay inputs from the timeline state: still-
 * image items (`isStillImageItem`, the same rule export uses) on a visible
 * track, as a TIME-INDEPENDENT input list (the ImageOverlayLayer does the
 * per-frame `t` filter). The image URL is the same local reference export sends
 * (PV3-02, {@link imageOverlaySourceUrl}). Items whose material has no usable URL
 * are dropped.
 */
export function buildImageOverlayInputs(
  timelineState: TimelineState | undefined,
  materials: readonly MaterialItem[],
): ImageOverlayInput[] {
  if (!timelineState) return [];
  const byId = new Map(materials.map((m) => [m.id, m] as const));
  const inputs: ImageOverlayInput[] = [];
  for (const track of timelineState.tracks) {
    if (!track.isVisible) continue;
    for (const item of track.items) {
      const material = item.materialId ? byId.get(item.materialId) : undefined;
      if (!isStillImageItem(item, material)) continue;
      const src = material ? imageOverlaySourceUrl(material) : '';
      if (!src) continue;
      inputs.push({
        id: item.id,
        src,
        startTime: item.startTime,
        duration: item.duration,
        position: item.imagePosition ?? null,
        opacity: item.opacity ?? null,
        // Stills take the same camera motion as video clips; the layer decides
        // per frame whether there is anything to do (camera-motion-stills §4.3.1).
        cameraMotion: item.cameraMotion ?? null,
      });
    }
  }
  return inputs;
}

/**
 * Readiness gate (spec 02 §2.6): the timeline is previewable when EVERY video
 * sequence either resolves to a playable URL via the live material OR its
 * material is a direct-local material (ready the moment
 * `canPreviewDirectLocalMaterial` is true — NOT blocked on proxy/download).
 * An empty timeline is trivially ready. A sequence whose material is missing or
 * whose URL cannot be resolved yet (e.g. a still-uploading remote placeholder)
 * holds the gate.
 */
export function isCompositionReady(
  videoSequences: readonly VideoSequenceItem[],
  materials: readonly MaterialItem[],
  opts: ResolveSequencePlaybackUrlOptions,
): boolean {
  if (videoSequences.length === 0) return true;
  const byId = new Map(materials.map((m) => [m.id, m] as const));
  for (const seq of videoSequences) {
    const material = seq.materialId ? byId.get(seq.materialId) : undefined;
    if (material && canPreviewDirectLocalMaterial(material)) continue;
    const resolved = resolveSequencePlaybackUrl(seq, materials as MaterialItem[], opts);
    if (resolved?.url) continue;
    return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

export interface UseCompositionPlaybackOptions {
  compositionPlayback: CompositionPlayback | undefined;
  materials: readonly MaterialItem[];
  timelineState?: TimelineState;
  /** Locked at mount by the caller (preview-proxy flag). */
  preferPreviewProxy: boolean;
  /** Locked at mount by the caller (local-preview flag). */
  preferLocalProxy: boolean;
  /** The current composition time (timeline cursor), driven by the parent. */
  currentTime: number;
  /**
   * Transport state driven by the parent. The hook drives the engine PROP-
   * DRIVEN: `isPlaying` true → `engine.play()`, false → `engine.pause()` — the
   * panel never has to call play()/pause() imperatively.
   */
  isPlaying: boolean;
  /** Push composition time back to the parent as the clock advances. */
  onTimeUpdate?: (t: number) => void;
  /**
   * 引擎进入 `ended`（播放到 timeline 结尾）时回调一次，用于把 React 播放态
   * 回落为「暂停」，让下一次播放键点击直接触发重播而不是先暂停。
   */
  onEnded?: () => void;
  /** Letterbox aspect ratio for fixed-ratio preview, e.g. 16/9. */
  aspectRatio?: number;
  /** Exported frame size for the project aspect ratio; subtitles lay out against it (EXO-09). */
  outputSize: OutputSize;
  /**
   * Preview master volume in [0,1] (PV3-03). Read through a ref on every tick,
   * so a change never re-attaches the engine; monitoring only, never exported.
   */
  masterVolume: number;
  /**
   * Project canvas fit for video layers (`canvasSettings.fit`, spec
   * segment-centric-editor-workbench-r2 §3.9.2). Read through a ref every
   * frame, so a change repaints without re-attaching. Absent = `'contain'`.
   */
  videoFit?: CanvasFit;
  /** Whether the new compositor path is active (flag on). Off → fully inert. */
  enabled: boolean;
}

export interface UseCompositionPlaybackReturn {
  /**
   * Callback ref to bind onto the PreviewCanvas host
   * (`<PreviewCanvas ref={hook.hostRef} />`). Implemented as a callback ref so
   * the engine attaches the moment the host's imperative handle commits,
   * regardless of parent/child effect ordering.
   */
  hostRef: (handle: PreviewCanvasHandle | null) => void;
  play: () => void;
  pause: () => void;
  captureCoverFrame: () => Promise<Blob>;
  seek: (t: number) => void;
  /** Current engine phase (idle/playing/paused/ended/disposed). */
  getPhase: () => MultiTrackPhase;
  /** True when every video material is previewable (readiness gate). */
  isReady: boolean;
  /**
   * A 3D camera frame fell back to the 2D approximation at least once since
   * this engine attached (camera-motion-stills §4.3.5). Edge-triggered, so it
   * costs one setState for the whole session, not one per frame.
   */
  camera3DDegraded: boolean;
}

/**
 * Orchestrate the multi-track compositor for the v2 preview path. Owns one
 * {@link MultiTrackPlaybackEngine} for the lifetime of the enabled mount.
 */
export function useCompositionPlayback(
  options: UseCompositionPlaybackOptions,
): UseCompositionPlaybackReturn {
  const {
    compositionPlayback,
    materials,
    timelineState,
    preferPreviewProxy,
    preferLocalProxy,
    currentTime,
    isPlaying,
    onTimeUpdate,
    onEnded,
    aspectRatio,
    outputSize,
    masterVolume,
    videoFit,
    enabled,
  } = options;

  const hostHandleRef = useRef<PreviewCanvasHandle | null>(null);
  const engineRef = useRef<MultiTrackPlaybackEngine | null>(null);
  // BUG 1 fix: the seek guard reads THIS ref, which is updated ONLY after a seek
  // actually fires — NOT the render-body `currentTimeRef` write. Without a
  // separate ref the render-body `currentTimeRef.current = currentTime` ran
  // BEFORE the scrub effect, so `|currentTimeRef - currentTime| < epsilon` was
  // always true and `engine.seek()` never fired on a prop-driven paused scrub.
  const lastSeekedTimeRef = useRef<number | null>(null);
  // Bumped whenever the host handle (un)binds so the attach effect re-runs once
  // the PreviewCanvas imperative handle is available — robust to effect order.
  const [hostVersion, setHostVersion] = useState(0);

  const hostRef = useCallback((handle: PreviewCanvasHandle | null) => {
    if (hostHandleRef.current === handle) return;
    hostHandleRef.current = handle;
    setHostVersion((v) => v + 1);
  }, []);

  // Locked resolver options — built once and never mutated, so the resolver's
  // compare key equals its assigned value across every call (RC-B).
  const resolverOptsRef = useRef<ResolveSequencePlaybackUrlOptions | null>(null);
  if (resolverOptsRef.current === null) {
    resolverOptsRef.current = { preferPreviewProxy, preferLocalProxy };
  }
  // ME-06 rollback switch, locked at mount like the resolver flags.
  const volumeBoostEnabledRef = useRef<boolean | null>(null);
  if (volumeBoostEnabledRef.current === null) {
    volumeBoostEnabledRef.current = isPreviewVolumeBoostEnabled();
  }

  // Latest-value refs so the engine's per-tick closures read fresh data without
  // re-attaching (re-attach would reset the engine state machine every render).
  const compositionRef = useRef(compositionPlayback);
  const materialsRef = useRef(materials);
  const timelineStateRef = useRef(timelineState);
  const currentTimeRef = useRef(currentTime);
  const onTimeUpdateRef = useRef(onTimeUpdate);
  const onEndedRef = useRef(onEnded);
  const masterVolumeRef = useRef(masterVolume);
  const outputSizeRef = useRef(outputSize);
  const videoFitRef = useRef<CanvasFit>(videoFit ?? 'contain');
  compositionRef.current = compositionPlayback;
  materialsRef.current = materials;
  timelineStateRef.current = timelineState;
  currentTimeRef.current = currentTime;
  onTimeUpdateRef.current = onTimeUpdate;
  onEndedRef.current = onEnded;
  masterVolumeRef.current = masterVolume;
  outputSizeRef.current = outputSize;
  videoFitRef.current = videoFit ?? 'contain';

  // timeline-preview-playback-stutter fix (A): throttle the engine→React clock
  // push. The engine reports composition time at ~60Hz; pushing every tick into
  // the parent's `timelineCurrentTime` re-rendered (and formerly re-serialised)
  // the whole editing tree per frame, starving the compositor's rAF loop. We
  // push to React at most every REACT_PLAYHEAD_THROTTLE_MS (~10Hz); pass
  // `force` on discrete events (pause flush) that must bypass the throttle.
  const lastReactPushMsRef = useRef(0);
  const pushReactTime = useCallback((t: number, force: boolean) => {
    const now =
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : Date.now();
    if (!force && now - lastReactPushMsRef.current < REACT_PLAYHEAD_THROTTLE_MS) {
      return;
    }
    lastReactPushMsRef.current = now;
    onTimeUpdateRef.current?.(t);
  }, []);

  // Tracks whether the engine was playing, so the prop-driven transport effect
  // only flushes the precise stop position on a real playing→pause transition
  // (not on an initial paused mount, where the restored position is owned by the
  // scrub effect and the idle clock has no meaningful advanced time).
  const wasPlayingRef = useRef(false);

  const isReady = useMemo(
    () =>
      isCompositionReady(
        compositionPlayback?.videoSequences ?? [],
        materials,
        resolverOptsRef.current as ResolveSequencePlaybackUrlOptions,
      ),
    [compositionPlayback?.videoSequences, materials],
  );

  // The engine's per-tick timeline facade. Reads live refs so it always sees the
  // freshest sequences without re-attaching the engine.
  const buildTimelineFacade = useCallback((): MultiTrackTimelineFacade => {
    return {
      getVideoTrackGroups: () =>
        buildVideoTrackGroups(
          compositionRef.current?.videoSequences ?? [],
          masterVolumeRef.current,
        ),
      getAudioSyncGroups: () =>
        buildAudioSyncGroups(
          compositionRef.current?.audioSequences ?? [],
          masterVolumeRef.current,
        ),
      getSubtitleItems: (): SubtitleSequenceItem[] =>
        compositionRef.current?.subtitleSequences ?? [],
      getImageItems: () =>
        buildImageOverlayInputs(timelineStateRef.current, materialsRef.current),
      getTotalDuration: () =>
        compositionRef.current?.totalCompositionDuration ?? 0,
      getCurrentTime: () => currentTimeRef.current ?? 0,
      setCurrentTime: (t: number) => {
        // Keep the engine-rate refs PRECISE (full ~60Hz): the prop-driven scrub
        // effect's echo detection and the next play()/seek() must read the
        // freshest position. `lastSeekedTimeRef` also marks this as a self-
        // originated update so the scrub effect does NOT fight the clock.
        currentTimeRef.current = t;
        lastSeekedTimeRef.current = t;
        // …but THROTTLE the React-state mirror (fix A): a ~60Hz push re-rendered
        // the whole editing tree every frame and starved the compositor rAF.
        pushReactTime(t, false);
      },
    };
    // resolverOpts is locked; the facade closures read refs + the stable
    // throttled pushReactTime, so this stays stable across renders.
  }, [pushReactTime]);

  // Attach / dispose the engine for the lifetime of the enabled mount. We
  // attach once (deps = [enabled]) and read live data through refs, so changing
  // materials / sequences never tears the engine down mid-playback.
  useEffect(() => {
    if (!enabled) return undefined;
    const host = hostHandleRef.current;
    const canvas = host?.getCanvas();
    if (!host || !canvas) return undefined;

    const engine = new MultiTrackPlaybackEngine();
    engineRef.current = engine;

    const deps: MultiTrackAttachDeps = {
      canvas,
      resolveTrackElements: (trackId) => host.resolveTrackElements(trackId),
      resolveAudioElement: (trackId) => host.resolveAudioElement(trackId),
      // RC-B: the SAME locked resolution drives both the change-decision and the
      // assignment inside the VideoSourcePool. Do NOT pass two resolvers.
      resolveSource: (seq) =>
        resolveSequencePlaybackUrl(
          seq,
          materialsRef.current as MaterialItem[],
          resolverOptsRef.current as ResolveSequencePlaybackUrlOptions,
        )?.url ?? null,
      timeline: buildTimelineFacade(),
      viewport: aspectRatio ? { aspectRatio, letterboxColor: '#000' } : null,
      outputSize: outputSizeRef.current,
      getVideoFit: () => videoFitRef.current,
      // 真预取（timeline-preview-stutter-many-clips §六 A）：把宿主池的 A/B 角色交换
      // 通路交给 VideoSourcePool。与 volumeBoost 无关（交换本身不写 src），所以刻意
      // 放在下面的开关分支之外 —— 否则关掉音量增强就等于关掉了预取。
      swapTrackElements: (trackId) => host.swapTrackElements(trackId),
      // Without the flag the pools keep writing element volume clamped to [0,1].
      ...(volumeBoostEnabledRef.current
        ? {
            applyVolume: (element, volume) => host.applyVolume(element, volume),
            prepareElementForSrc: (trackId, role, element, url) =>
              host.prepareElementForSrc(trackId, role, element, url),
          }
        : {}),
    };

    try {
      engine.attach(deps);
    } catch {
      // Attach failure (no 2d context, disposed instance) is non-fatal: the
      // panel still renders; the engine simply never drives frames. S4's sole
      // path will surface this via the kill-switch; here we fail soft.
      engine.dispose();
      engineRef.current = null;
      return undefined;
    }

    // Bug 1 修复：引擎 phase 状态机 → React 播放态。引擎订阅通道早已存在
    // （MultiTrackPlaybackEngine.subscribe），此前无生产订阅方，导致播放到
    // 结尾后 UI 永远停在「播放中」。只在 `ended` 时回调一次（_setPhase 同值早退）。
    let unsubPhase: (() => void) | undefined;
    if (typeof engine.subscribe === 'function') {
      unsubPhase = engine.subscribe((phase) => {
        if (phase === 'ended') onEndedRef.current?.();
      });
    }

    return () => {
      engineRef.current = null;
      unsubPhase?.();
      try {
        engine.dispose();
      } catch {
        // ignore — already torn down
      }
    };
    // The output size changes together with the aspect ratio; both re-attach.
  }, [enabled, aspectRatio, outputSize.width, outputSize.height, buildTimelineFacade, hostVersion]);

  // A paused preview must show a new canvas fit at once; a playing one picks
  // it up from the ref on its next frame.
  useEffect(() => {
    if (!enabled) return;
    engineRef.current?.repaint?.();
  }, [videoFit, enabled]);

  const play = useCallback(() => {
    engineRef.current?.play();
  }, []);

  const pause = useCallback(() => {
    engineRef.current?.pause();
  }, []);

  const seek = useCallback((t: number) => {
    currentTimeRef.current = t;
    lastSeekedTimeRef.current = t;
    engineRef.current?.seek(t);
  }, []);

  const getPhase = useCallback<() => MultiTrackPhase>(
    () => engineRef.current?.getPhase() ?? 'idle',
    [],
  );

  // BUG 1b fix — PROP-DRIVEN transport. The parent toggles `isPlaying`; the hook
  // drives the engine so the panel never calls play()/pause() imperatively.
  useEffect(() => {
    if (!enabled) return;
    const engine = engineRef.current;
    if (!engine) return;
    if (isPlaying) {
      wasPlayingRef.current = true;
      // A suspended AudioContext would silence gain-routed elements (ME-06).
      hostHandleRef.current?.resumeAudio?.();
      engine.play();
    } else {
      // fix A-c: on a real playing→pause, capture the exact displayed-frame
      // time BEFORE pausing (engine.pause() stops the clock) and flush it to
      // React bypassing the throttle, so the timecode/playhead snap to where
      // playback stopped instead of lagging up to one throttle window. Skip on
      // an initial paused mount (wasPlayingRef false) — there the restored
      // position is owned by the scrub effect below.
      let stoppedAt = NaN;
      if (
        wasPlayingRef.current &&
        typeof engine.getCompositionTime === 'function'
      ) {
        stoppedAt = engine.getCompositionTime();
      }
      engine.pause();
      if (Number.isFinite(stoppedAt)) {
        currentTimeRef.current = stoppedAt;
        lastSeekedTimeRef.current = stoppedAt;
        pushReactTime(stoppedAt, true);
      }
      wasPlayingRef.current = false;
    }
  }, [isPlaying, enabled, hostVersion, pushReactTime]);

  // BUG 1 fix — prop-driven SCRUB. When the parent moves the timeline cursor,
  // re-seek the engine so the preview repaints at the new time. The guard reads
  // `lastSeekedTimeRef` (updated only AFTER a seek fires), so the render-body
  // `currentTimeRef` write cannot pre-satisfy it: a scrub past epsilon DOES
  // seek; a scrub within epsilon does NOT re-seek. The engine's seek() preserves
  // the playing/paused phase, so this handles both paused-scrub (repaint one
  // frame) and a playing-scrub (jump the clock) with one effect.
  useEffect(() => {
    if (!enabled) return;
    const engine = engineRef.current;
    if (!engine) return;
    const last = lastSeekedTimeRef.current;
    if (last !== null && Math.abs(last - currentTime) < 1e-6) return;

    // fix D: while the engine drives its OWN clock (playing), a `currentTime`
    // prop change is almost always the throttled echo of the engine's own
    // advance — NOT a user scrub. Re-seeking to that (slightly stale) echo
    // yanks the playhead backward and re-anchors the clock (§3.5 jitter, made
    // unavoidable once fix A throttles the prop). Treat it as a real scrub only
    // when it diverges from the engine's LIVE composition time by more than the
    // throttle+render lag tolerance; a genuine ruler drag lands well outside it.
    // Paused scrubs (phase !== 'playing') keep the immediate-seek behaviour so
    // a paused user scrub still repaints the new frame at once.
    if (
      engine.getPhase() === 'playing' &&
      typeof engine.getCompositionTime === 'function'
    ) {
      const live = engine.getCompositionTime();
      if (
        Number.isFinite(live) &&
        Math.abs(live - currentTime) <= PLAYBACK_SCRUB_ECHO_TOLERANCE_SEC
      ) {
        return;
      }
    }

    lastSeekedTimeRef.current = currentTime;
    currentTimeRef.current = currentTime;
    engine.seek(currentTime);
  }, [currentTime, enabled, hostVersion]);

  // §5.3 (H5) — viewport (canvas size) changes while paused do NOT repaint by
  // themselves (the rAF loop is stopped). Subscribe to the host's viewport
  // signal and, when NOT playing, re-seek the engine to the current comp time so
  // it repaints one frame at the new size (re-letterbox the last frame). The
  // engine's seek() preserves the paused/idle phase; the playing path is left to
  // the rAF loop. Guarded with typeof so a host without the method is a no-op.
  useEffect(() => {
    if (!enabled) return undefined;
    const host = hostHandleRef.current;
    if (!host || typeof host.subscribeViewportChange !== 'function') return undefined;
    const unsubscribe = host.subscribeViewportChange(() => {
      const engine = engineRef.current;
      if (!engine) return;
      if (engine.getPhase() === 'playing') return;
      engine.seek(currentTimeRef.current ?? 0);
    });
    return unsubscribe;
  }, [enabled, hostVersion]);

  // image-overlay-drag-ghost-duplicate fix (方案 A) — a paused-state companion to
  // the H5 viewport effect above. While paused the rAF/tick loop is stopped, so
  // moving / resizing an image overlay in the preview repaints ONLY the React
  // <ImageOverlay> handle (z=10); the copy the canvas rasterised (z=2) stays put
  // and is left behind as a ghost at the old spot. Derive a signature of the
  // image-overlay inputs the canvas actually reads (id + src + time range +
  // x/y/w/h/zIndex + opacity) so any move / resize / opacity / add / remove
  // changes it, while unrelated edits and pure scrubs do not.
  const imageOverlaySignature = useMemo(() => {
    const inputs = buildImageOverlayInputs(timelineState, materials);
    return JSON.stringify(
      inputs.map((it) => {
        const p = it.position;
        return [
          it.id,
          it.src,
          it.startTime,
          it.duration,
          p?.x ?? null,
          p?.y ?? null,
          p?.width ?? null,
          p?.height ?? null,
          p?.zIndex ?? null,
          it.opacity ?? null,
        ];
      }),
    );
  }, [timelineState, materials]);

  // When the image-overlay signature changes while NOT playing, re-seek the
  // engine to the SAME comp time so it folds the live image items into a fresh
  // frame — snapping the canvas-rasterised copy onto the moved React handle so
  // no duplicate is left behind. The playing path is owned by the rAF loop (skip
  // it). Seeking to currentTimeRef.current does not move the playhead, so the
  // scrub effect's echo guard (`Math.abs(last - currentTime) < 1e-6`) absorbs
  // it — no seek self-loop.
  useEffect(() => {
    if (!enabled) return;
    const engine = engineRef.current;
    if (!engine) return;
    if (engine.getPhase() === 'playing') return;
    engine.seek(currentTimeRef.current ?? 0);
  }, [imageOverlaySignature, enabled, hostVersion]);

  // camera-motion-2d-3d §4.3.4 — same shape as the image-overlay companion
  // above: applying a motion while PAUSED must repaint immediately (A3), and
  // while paused the rAF loop is stopped, so nothing else would. The signature
  // folds every video item's motion fingerprint, so applying / editing /
  // clearing a motion changes it while scrubs and unrelated edits do not.
  const cameraMotionSignature = useMemo(() => {
    if (!timelineState) return '';
    const parts: string[] = [];
    for (const track of timelineState.tracks) {
      if (track.type !== 'video') continue;
      for (const item of track.items) {
        if (!item.cameraMotion) continue;
        parts.push(`${item.id}:${cameraMotionFingerprint(item.cameraMotion)}`);
      }
    }
    return parts.join('#');
  }, [timelineState]);

  useEffect(() => {
    if (!enabled) return;
    const engine = engineRef.current;
    if (!engine) return;
    if (engine.getPhase() === 'playing') return;
    engine.seek(currentTimeRef.current ?? 0);
  }, [cameraMotionSignature, enabled, hostVersion]);

  // camera-motion-stills §4.3.5 / G5 — a 3D preview that silently fell back to
  // 2D is worse than one that says so: the user starts redesigning a motion
  // that will export perfectly. One edge-triggered callback, one setState, no
  // per-frame reads (D20).
  const [camera3DDegraded, setCamera3DDegraded] = useState(false);
  useEffect(() => {
    if (!enabled) return undefined;
    const engine = engineRef.current;
    // Optional-chained on purpose: an injected/stubbed engine that predates this
    // signal must degrade to "no badge", never to a crashed preview.
    if (typeof engine?.onCamera3DDegrade !== 'function') return undefined;
    return engine.onCamera3DDegrade(() => setCamera3DDegraded(true));
  }, [enabled, hostVersion, aspectRatio, buildTimelineFacade]);

  const captureCoverFrame = useCallback(async (): Promise<Blob> => {
    const engine = engineRef.current;
    if (!engine) throw new Error('COVER_RENDER_FAILED: preview unavailable');
    engine.pause();
    const dataUrl = engine.compositor.captureFrame();
    if (!dataUrl) throw new Error('COVER_RENDER_FAILED: empty preview');
    const response = await fetch(dataUrl);
    return response.blob();
  }, []);
  return { hostRef, play, pause, seek, getPhase, isReady, camera3DDegraded, captureCoverFrame };
}
