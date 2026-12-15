/**
 * 最小复现（诊断件，不改生产代码）：
 *
 *   Bug 1 — 播放到时间线结尾后引擎进入 ended，但 React 播放状态停在「播放中」，
 *           下一次点击播放键变成「暂停」而不是重播。
 *   Bug 2 — 预览引擎 pause() 用陈旧时钟基准重绘：播放中点暂停时画面回卷到起播点
 *           （before = 5s → after = 0s）。
 *
 * 运行：
 *   npx vitest run --config docs/diagnoses/playback-end-state-and-pause-rewind/repro.config.ts
 */
import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { PlaybackClock } from '@/components/video/playback/PlaybackClock';
import { MultiTrackPlaybackEngine } from '@/components/video/playback/MultiTrackPlaybackEngine';
import { CanvasCompositor } from '@/components/video/playback/CanvasCompositor';
import { PlayheadController } from '@/components/video/playback/PlayheadController';
import type { VideoElementLike } from '@/components/video/playback/VideoSourcePool';
import type { VideoTrackGroup } from '@/components/video/playback/types';
import type { CompositionPlayback, VideoSequenceItem } from '@/components/video/types';
import { useCompositionTransport } from '@/components/video/components/VideoPlayerPanel/useCompositionTransport';

// ---------------------------------------------------------------------------
// 最小手控时钟（与生产同一 PlaybackClock，只是把 rAF / now 换成手动）
// ---------------------------------------------------------------------------

function controlledClock() {
  let nowMs = 0;
  const queue: FrameRequestCallback[] = [];
  const clock = new PlaybackClock({
    raf: (cb) => {
      queue.push(cb);
      return queue.length;
    },
    caf: () => {
      queue.length = 0;
    },
    now: () => nowMs,
  });
  return {
    clock,
    advance(ms: number) {
      nowMs += ms;
    },
    tick() {
      const cb = queue.shift();
      if (cb) cb(nowMs);
    },
  };
}

function makeMockCanvas() {
  const ctx = {
    drawImage: vi.fn(),
    fillRect: vi.fn(),
    fillText: vi.fn(),
    measureText: vi.fn(() => ({ width: 50 })),
    save: vi.fn(),
    restore: vi.fn(),
    fillStyle: '#000',
    globalAlpha: 1,
    textAlign: 'center',
    textBaseline: 'middle',
    font: '',
    imageSmoothingQuality: 'high',
  };
  return { width: 1280, height: 720, getContext: vi.fn(() => ctx), toDataURL: vi.fn(() => 'data:') } as unknown as HTMLCanvasElement;
}

type FakeVideo = VideoElementLike & {
  paused: boolean;
  videoWidth: number;
  videoHeight: number;
  muted: boolean;
};

function fakeVideoEl(): FakeVideo {
  const el: FakeVideo = {
    src: '',
    currentTime: 0,
    readyState: 4,
    videoWidth: 1920,
    videoHeight: 1080,
    paused: true,
    muted: false,
    play() {
      el.paused = false;
    },
    pause() {
      el.paused = true;
    },
  };
  return el;
}

function vseq(over: Partial<VideoSequenceItem> & { id: string }): VideoSequenceItem {
  return {
    name: over.id,
    url: '',
    startTime: 0,
    duration: 10,
    trackId: 't1',
    clipStart: 0,
    clipEnd: 10,
    ...over,
  } as VideoSequenceItem;
}

function composition(total: number): CompositionPlayback {
  return {
    isCompositionMode: true,
    videoSequences: [],
    audioSequences: [],
    subtitleSequences: [],
    currentSequenceIndex: 0,
    totalCompositionDuration: total,
    compositionCurrentTime: 0,
  };
}

function buildEngine(opts: { total: number; videoGroups: VideoTrackGroup[] }) {
  const control = controlledClock();
  const engine = new MultiTrackPlaybackEngine({
    clock: control.clock,
    compositor: new CanvasCompositor(() => 0),
    playhead: new PlayheadController({ throttleMs: 0, now: () => 0 }),
    now: () => 0,
  });
  const videoEl = fakeVideoEl();
  const currentTime = { value: 0 };
  engine.attach({
    canvas: makeMockCanvas(),
    resolveTrackElements: () => ({ active: videoEl, prewarm: null }),
    resolveAudioElement: () => null,
    resolveSource: (s) => `/api/storage/files/video/${s.id}.mp4`,
    outputSize: { width: 1920, height: 1080 },
    timeline: {
      getVideoTrackGroups: () => opts.videoGroups,
      getAudioSyncGroups: () => [],
      getSubtitleItems: () => [],
      getImageItems: () => [],
      getTotalDuration: () => opts.total,
      getCurrentTime: () => currentTime.value,
      setCurrentTime: (t) => {
        currentTime.value = t;
      },
    },
  });
  return { engine, control, videoEl, currentTime };
}

// ---------------------------------------------------------------------------
// Bug 2 —— PlaybackClock.stop() 丢掉当前位置；pause() 用陈旧基准重绘 → 回卷
// ---------------------------------------------------------------------------

describe('Bug 2 复现：暂停时画面回卷到起播点', () => {
  it('2a. PlaybackClock.stop() 后 getCompositionTime() 返回当前位置（5），不回卷到起播基准（0）', () => {
    const c = controlledClock();
    c.clock.start(0, 0, 1);
    c.advance(5000);
    expect(c.clock.getCompositionTime()).toBeCloseTo(5, 5); // 运行中 = 5
    c.clock.stop();
    console.log('[REPRO 2a] after stop getCompositionTime =', c.clock.getCompositionTime());
    expect(c.clock.getCompositionTime()).toBeCloseTo(5, 5); // 修复后：冻结当前位置
  });

  it('2b. 引擎从 0 播放 5 秒后 pause()：渲染时间/解码元素停留在 5（不再回卷到 0）', () => {
    const h = buildEngine({
      total: 10,
      videoGroups: [{ trackId: 't1', z: 0, items: [vseq({ id: 'a', duration: 10 })] }],
    });
    h.engine.play();
    h.control.advance(5000);
    h.control.tick();

    const before = { comp: h.engine.getCompositionTime(), el: h.videoEl.currentTime };
    h.engine.pause();
    const after = { comp: h.engine.getCompositionTime(), el: h.videoEl.currentTime };

    console.log('[REPRO 2b] pause before =', before, 'after =', after);
    expect(before.comp).toBeCloseTo(5, 1);
    expect(before.el).toBeCloseTo(5, 1);
    // 修复后：暂停后停在当前位置 5，不回卷到起播点 0
    expect(after.comp).toBeCloseTo(5, 1);
    expect(after.el).toBeCloseTo(5, 1);
  });

  it('2c. 同源连带：暂停态 seek(4) 后再 pause()（如 captureCoverFrame 的 engine.pause()）停在 4', () => {
    const h = buildEngine({
      total: 10,
      videoGroups: [{ trackId: 't1', z: 0, items: [vseq({ id: 'a', duration: 10 })] }],
    });
    h.engine.seek(4);
    expect(h.engine.getCompositionTime()).toBeCloseTo(4, 5);
    h.engine.pause();
    console.log('[REPRO 2c] paused seek(4) then pause() -> comp =', h.engine.getCompositionTime(), 'el =', h.videoEl.currentTime);
    expect(h.engine.getCompositionTime()).toBeCloseTo(4, 5);
    expect(h.videoEl.currentTime).toBeCloseTo(4, 5);
  });
});

// ---------------------------------------------------------------------------
// Bug 1 —— 到达 totalDuration 后引擎进入 ended，但 React 播放态仍为 true
// ---------------------------------------------------------------------------

describe('Bug 1 复现：播放到结尾后状态停在「播放中」', () => {
  it('1a. 到达 totalDuration 时引擎进入 ended（subscribe 通道有信号，但生产代码无订阅方）', () => {
    const h = buildEngine({
      total: 3,
      videoGroups: [{ trackId: 't1', z: 0, items: [vseq({ id: 'a', duration: 3 })] }],
    });
    const phases: string[] = [];
    h.engine.subscribe((p) => phases.push(p));
    h.engine.play();
    h.control.advance(3500);
    h.control.tick();

    console.log('[REPRO 1a] phases =', phases, 'phase =', h.engine.getPhase());
    expect(h.engine.getPhase()).toBe('ended');
    expect(phases).toEqual(['playing', 'ended']);
  });

  it('1b. 修复后：ended 经 onEnded 回落 React 播放态后，下一次点击播放键发出「播放」（true）→ 重播', async () => {
    const setIsCompositionPlaying = vi.fn();
    const { result } = renderHook(() =>
      useCompositionTransport({
        ref: { current: null },
        playbackMode: 'composition',
        compositionPlayback: composition(10),
        compositionPreview: { seek: vi.fn(), getPhase: () => 'ended' } as never,
        isPlaying: false,
        currentTime: 0,
        isCompositionPlaying: false, // onEnded 已把 React 播放态回落为「暂停」
        setIsCompositionPlaying,
        compositionCurrentTime: 10,
        updateCompositionCurrentTime: vi.fn(),
        localPreviewEnabled: false,
        surfaceMaterialsDownloading: vi.fn(),
        handlePlayPause: vi.fn(),
        handleTimeSeek: vi.fn(),
      }),
    );

    expect(result.current.getCurrentlyPlaying()).toBe(false);
    await result.current.handlePlayPauseClick();

    console.log('[REPRO 1b] setIsCompositionPlaying called with =', setIsCompositionPlaying.mock.calls);
    // 修复后：下一次点击直接触发重播（发出 true），而不是先发出一次暂停
    expect(setIsCompositionPlaying).toHaveBeenCalledWith(true);
  });

  it('1d. 联动：ended 之后再被 pause() 仍停在结尾帧（total），不回卷到起播点', () => {
    const h = buildEngine({
      total: 3,
      videoGroups: [{ trackId: 't1', z: 0, items: [vseq({ id: 'a', duration: 3 })] }],
    });
    h.engine.play();
    h.control.advance(3500);
    h.control.tick();
    expect(h.engine.getPhase()).toBe('ended');
    expect(h.engine.getCompositionTime()).toBeCloseTo(3, 5); // 结尾帧

    h.engine.pause(); // React 状态回到 false 时 useCompositionPlayback 的效果会调用它
    console.log('[REPRO 1d] after ended -> pause(): phase =', h.engine.getPhase(), 'comp =', h.engine.getCompositionTime());
    expect(h.engine.getPhase()).toBe('ended');
    expect(h.engine.getCompositionTime()).toBeCloseTo(3, 5); // 修复后：结尾帧停在 total
  });

  it('1c. 对照：若引擎 play() 在 ended 后再次被调用，它本身会从头重播（0 秒）', () => {
    const h = buildEngine({
      total: 3,
      videoGroups: [{ trackId: 't1', z: 0, items: [vseq({ id: 'a', duration: 3 })] }],
    });
    h.engine.play();
    h.control.advance(3500);
    h.control.tick();
    expect(h.engine.getPhase()).toBe('ended');
    expect(h.currentTime.value).toBeCloseTo(3, 5);

    // 先模拟 React 状态回落触发的 prop-driven pause()（phase 保持 ended）
    h.engine.pause();
    expect(h.engine.getPhase()).toBe('ended');

    // 再模拟下一次点击 → engine.play()：内部把 comp 归零并 forceSet(0) 重播
    h.engine.play();
    console.log('[REPRO 1c] replay phase =', h.engine.getPhase(), 'comp =', h.currentTime.value);
    expect(h.engine.getPhase()).toBe('playing');
    expect(h.currentTime.value).toBe(0);
  });
});
