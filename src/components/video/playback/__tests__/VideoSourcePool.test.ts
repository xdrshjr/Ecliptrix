/**
 * VideoSourcePool tests (spec 02 §2.2 / §2.6).
 *
 * Covers the PURE planner (`computeSourcePlan`) — per-track active clip + source
 * plan, seek-tolerance de-bounce, RC-B same-key src-swap, prewarm selection —
 * and the thin applier (`VideoSourcePool`) against fake VideoElementLike objects
 * (no real <video>). Mirrors the AudioSyncPool test split.
 */

import { describe, it, expect, vi } from 'vitest';
import {
  computeSourcePlan,
  VideoSourcePool,
  type VideoElementLike,
  type CurrentStateByTrack,
  type SequenceSourceResolver,
  type TrackElements,
} from '../VideoSourcePool';
import { VIDEO_SEEK_TOLERANCE_SEC } from '../internal/constants';
import type { VideoTrackGroup } from '../types';
import type { VideoSequenceItem } from '../../types';

/** Same-origin absolute form of a path, as the browser/normalizeSrc resolves it. */
function abs(path: string): string {
  return new URL(path, window.location.href).href;
}

function seq(over: Partial<VideoSequenceItem> & { id: string }): VideoSequenceItem {
  return {
    name: over.id,
    url: '',
    startTime: 0,
    duration: 5,
    trackId: 't',
    clipStart: 0,
    clipEnd: 5,
    ...over,
  } as VideoSequenceItem;
}

function group(trackId: string, z: number, items: VideoSequenceItem[]): VideoTrackGroup {
  return { trackId, z, items };
}

/** Resolver keyed by clip id → url. */
function resolverFrom(map: Record<string, string | null>): SequenceSourceResolver {
  return (s) => map[s.id] ?? null;
}

describe('computeSourcePlan — per-track active clip + source plan', () => {
  it('selects the active clip per track and resolves its source time via ClipTimeMapping', () => {
    const groups = [
      group('top', 1, [seq({ id: 'a', startTime: 0, duration: 5, clipStart: 2, clipEnd: 7 })]),
      group('bottom', 0, [seq({ id: 'b', startTime: 0, duration: 5, clipStart: 0, clipEnd: 5 })]),
    ];
    const resolve = resolverFrom({ a: '/a.mp4', b: '/b.mp4' });
    const state: CurrentStateByTrack = {};
    const plans = computeSourcePlan(groups, 3, state, resolve);

    const top = plans.find((p) => p.trackId === 'top')!;
    expect(top.activeClipId).toBe('a');
    expect(top.desiredUrl).toBe('/a.mp4');
    // clipStart 2 + local 3 → source time 5
    expect(top.desiredSourceTime).toBeCloseTo(5, 6);
    expect(top.z).toBe(1);

    const bottom = plans.find((p) => p.trackId === 'bottom')!;
    expect(bottom.desiredSourceTime).toBeCloseTo(3, 6);
  });

  it('returns an idle plan (null url) when a track has no active clip at t', () => {
    const groups = [group('t1', 0, [seq({ id: 'a', startTime: 10, duration: 5 })])];
    const plans = computeSourcePlan(groups, 2, {}, resolverFrom({ a: '/a.mp4' }));
    expect(plans[0].desiredUrl).toBeNull();
    expect(plans[0].desiredSourceTime).toBeNull();
    expect(plans[0].needsSrcSwap).toBe(false);
    expect(plans[0].activeClipId).toBeNull();
  });

  it('returns idle (no swap) when the resolver yields no url for the active clip', () => {
    const groups = [group('t1', 0, [seq({ id: 'a', startTime: 0, duration: 5 })])];
    const plans = computeSourcePlan(groups, 1, {}, resolverFrom({ a: null }));
    expect(plans[0].desiredUrl).toBeNull();
    expect(plans[0].activeClipId).toBe('a');
  });
});

describe('computeSourcePlan — RC-B "比对键==赋值" same-key src swap', () => {
  it('needsSrcSwap is FALSE when the element already holds the live-resolved url', () => {
    const groups = [group('t1', 0, [seq({ id: 'a', startTime: 0, duration: 5 })])];
    const resolve = resolverFrom({ a: abs('/api/storage/files/video/x.mp4') });
    const state: CurrentStateByTrack = {
      t1: {
        currentSrc: abs('/api/storage/files/video/x.mp4'),
        currentTime: 1,
        hasPrewarm: false,
      },
    };
    const plans = computeSourcePlan(groups, 1, state, resolve);
    // Same resolved url as the element's current src → no swap, no forced seek.
    expect(plans[0].needsSrcSwap).toBe(false);
  });

  it('needsSrcSwap is TRUE when the live material patches a NEW url (root-cause of black screen)', () => {
    const groups = [group('t1', 0, [seq({ id: 'a', startTime: 0, duration: 5 })])];
    // Element currently has the empty/stale src; live material now resolves a real local url.
    const state: CurrentStateByTrack = {
      t1: { currentSrc: '', currentTime: 0, hasPrewarm: false },
    };
    const resolve = resolverFrom({ a: '/api/storage/files/video/patched.mp4' });
    const plans = computeSourcePlan(groups, 1, state, resolve);
    expect(plans[0].needsSrcSwap).toBe(true);
    // A fresh src always needs the initial seek.
    expect(plans[0].needsSeek).toBe(true);
    // The url the planner compared is the url assigned — same key.
    expect(plans[0].desiredUrl).toBe('/api/storage/files/video/patched.mp4');
  });

  it('normalizes relative vs absolute forms so a same-origin path is not a false swap', () => {
    const groups = [group('t1', 0, [seq({ id: 'a', startTime: 0, duration: 5 })])];
    const resolve = resolverFrom({ a: '/api/storage/files/video/x.mp4' });
    const state: CurrentStateByTrack = {
      t1: {
        currentSrc: abs('/api/storage/files/video/x.mp4'),
        currentTime: 0,
        hasPrewarm: false,
      },
    };
    const plans = computeSourcePlan(groups, 1, state, resolve);
    expect(plans[0].needsSrcSwap).toBe(false);
  });
});

describe('computeSourcePlan — seek-tolerance de-bounce', () => {
  it('does NOT request a seek when currentTime is within tolerance of the target', () => {
    const groups = [group('t1', 0, [seq({ id: 'a', startTime: 0, duration: 5 })])];
    const resolve = resolverFrom({ a: '/a.mp4' });
    const target = 2;
    const state: CurrentStateByTrack = {
      t1: {
        currentSrc: abs('/a.mp4'),
        currentTime: target + VIDEO_SEEK_TOLERANCE_SEC / 2,
        hasPrewarm: false,
      },
    };
    const plans = computeSourcePlan(groups, 2, state, resolve);
    expect(plans[0].needsSrcSwap).toBe(false);
    expect(plans[0].needsSeek).toBe(false);
  });

  it('DOES request a seek when currentTime exceeds tolerance', () => {
    const groups = [group('t1', 0, [seq({ id: 'a', startTime: 0, duration: 5 })])];
    const resolve = resolverFrom({ a: '/a.mp4' });
    const state: CurrentStateByTrack = {
      t1: {
        currentSrc: abs('/a.mp4'),
        currentTime: 2 + VIDEO_SEEK_TOLERANCE_SEC + 0.1,
        hasPrewarm: false,
      },
    };
    const plans = computeSourcePlan(groups, 2, state, resolve);
    expect(plans[0].needsSeek).toBe(true);
  });
});

describe('computeSourcePlan — prewarm selection', () => {
  it('resolves the NEXT clip url to prewarm when a prewarm element exists', () => {
    const groups = [
      group('t1', 0, [
        seq({ id: 'a', startTime: 0, duration: 5 }),
        seq({ id: 'b', startTime: 5, duration: 5 }),
      ]),
    ];
    const resolve = resolverFrom({ a: '/a.mp4', b: '/b.mp4' });
    const state: CurrentStateByTrack = {
      t1: { currentSrc: abs('/a.mp4'), currentTime: 4, hasPrewarm: true, prewarmSrc: '' },
    };
    const plans = computeSourcePlan(groups, 4, state, resolve);
    expect(plans[0].prewarmUrl).toBe('/b.mp4');
  });

  it('does NOT prewarm when the B element is already warmed to that url', () => {
    const groups = [
      group('t1', 0, [
        seq({ id: 'a', startTime: 0, duration: 5 }),
        seq({ id: 'b', startTime: 5, duration: 5 }),
      ]),
    ];
    const resolve = resolverFrom({ a: '/a.mp4', b: '/b.mp4' });
    const state: CurrentStateByTrack = {
      t1: {
        currentSrc: abs('/a.mp4'),
        currentTime: 4,
        hasPrewarm: true,
        prewarmSrc: abs('/b.mp4'),
      },
    };
    const plans = computeSourcePlan(groups, 4, state, resolve);
    expect(plans[0].prewarmUrl).toBeNull();
  });

  it('does NOT prewarm when there is no prewarm element', () => {
    const groups = [
      group('t1', 0, [
        seq({ id: 'a', startTime: 0, duration: 5 }),
        seq({ id: 'b', startTime: 5, duration: 5 }),
      ]),
    ];
    const resolve = resolverFrom({ a: '/a.mp4', b: '/b.mp4' });
    const state: CurrentStateByTrack = {
      t1: { currentSrc: abs('/a.mp4'), currentTime: 4, hasPrewarm: false },
    };
    const plans = computeSourcePlan(groups, 4, state, resolve);
    expect(plans[0].prewarmUrl).toBeNull();
  });
});

describe('computeSourcePlan — embedded-audio mute routing (RISK 2)', () => {
  it('muteAudio is FALSE for a non-detached active clip (its decode element carries audio)', () => {
    const groups = [group('t1', 0, [seq({ id: 'a', startTime: 0, duration: 5 })])];
    const plans = computeSourcePlan(groups, 1, {}, resolverFrom({ a: '/a.mp4' }));
    expect(plans[0].muteAudio).toBe(false);
  });

  it('muteAudio is TRUE for a detached active clip (paired audio track owns the sound)', () => {
    const groups = [
      group('t1', 0, [seq({ id: 'a', startTime: 0, duration: 5, audioDetached: true })]),
    ];
    const plans = computeSourcePlan(groups, 1, {}, resolverFrom({ a: '/a.mp4' }));
    expect(plans[0].muteAudio).toBe(true);
  });

  it('muteAudio is TRUE for an idle track', () => {
    const groups = [group('t1', 0, [seq({ id: 'a', startTime: 100, duration: 5 })])];
    const plans = computeSourcePlan(groups, 1, {}, resolverFrom({ a: '/a.mp4' }));
    expect(plans[0].muteAudio).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Applier — against fake VideoElementLike (no real <video>).
// ---------------------------------------------------------------------------

type FakeEl = VideoElementLike & { paused: boolean; playCalls: number; muted: boolean };

function fakeEl(over: Partial<FakeEl> = {}): FakeEl {
  return {
    src: '',
    currentTime: 0,
    readyState: 4,
    paused: true,
    muted: false,
    playCalls: 0,
    play() {
      this.paused = false;
      this.playCalls += 1;
    },
    pause() {
      this.paused = true;
    },
    ...over,
  } as FakeEl;
}

describe('VideoSourcePool applier (fake elements)', () => {
  it('assigns EXACTLY the planned desiredUrl to the active element (RC-B assign==compare)', () => {
    const active = fakeEl();
    const prewarm = fakeEl();
    const elements = new Map<string, TrackElements>([
      ['t1', { active, prewarm }],
    ]);
    const pool = new VideoSourcePool(
      (id) => elements.get(id) ?? null,
      resolverFrom({ a: '/api/storage/files/video/x.mp4' }),
    );
    const groups = [group('t1', 0, [seq({ id: 'a', startTime: 0, duration: 5 })])];
    const result = pool.sync(groups, 1, true);
    expect(active.src).toBe('/api/storage/files/video/x.mp4');
    expect(result[0].element).toBe(active);
    expect(active.paused).toBe(false); // playing → element driven to play
  });

  it('seeks the element to the mapped source time on a fresh src', () => {
    const active = fakeEl();
    const elements = new Map<string, TrackElements>([['t1', { active, prewarm: null }]]);
    const pool = new VideoSourcePool(
      (id) => elements.get(id) ?? null,
      resolverFrom({ a: '/a.mp4' }),
    );
    const groups = [group('t1', 0, [seq({ id: 'a', startTime: 0, duration: 5, clipStart: 2, clipEnd: 7 })])];
    pool.sync(groups, 1, true);
    // clipStart 2 + local 1 → 3
    expect(active.currentTime).toBeCloseTo(3, 6);
  });

  it('does NOT re-seek within tolerance on a steady second tick', () => {
    const active = fakeEl({ src: abs('/a.mp4'), currentTime: 1, readyState: 4 });
    const elements = new Map<string, TrackElements>([['t1', { active, prewarm: null }]]);
    const pool = new VideoSourcePool(
      (id) => elements.get(id) ?? null,
      resolverFrom({ a: '/a.mp4' }),
    );
    const groups = [group('t1', 0, [seq({ id: 'a', startTime: 0, duration: 5 })])];
    // target at t=1.1 is 1.1; element at 1 → within tolerance → currentTime untouched.
    const before = active.currentTime;
    pool.sync(groups, 1.1, true);
    expect(active.currentTime).toBe(before);
  });

  it('pauses the active element on an idle track', () => {
    const active = fakeEl({ paused: false });
    const elements = new Map<string, TrackElements>([['t1', { active, prewarm: null }]]);
    const pool = new VideoSourcePool(
      (id) => elements.get(id) ?? null,
      resolverFrom({ a: '/a.mp4' }),
    );
    const groups = [group('t1', 0, [seq({ id: 'a', startTime: 100, duration: 5 })])];
    const result = pool.sync(groups, 1, true);
    expect(active.paused).toBe(true);
    expect(result[0].element).toBeNull();
  });

  it('warms the prewarm element to the next clip url', () => {
    const active = fakeEl({ src: abs('/a.mp4'), currentTime: 4 });
    const prewarm = fakeEl();
    const elements = new Map<string, TrackElements>([['t1', { active, prewarm }]]);
    const pool = new VideoSourcePool(
      (id) => elements.get(id) ?? null,
      resolverFrom({ a: '/a.mp4', b: '/b.mp4' }),
    );
    const groups = [
      group('t1', 0, [
        seq({ id: 'a', startTime: 0, duration: 5 }),
        seq({ id: 'b', startTime: 5, duration: 5 }),
      ]),
    ];
    pool.sync(groups, 4, true);
    expect(prewarm.src).toBe('/b.mp4');
  });

  it('parks all elements when not playing', () => {
    const active = fakeEl({ paused: false });
    const elements = new Map<string, TrackElements>([['t1', { active, prewarm: null }]]);
    const pool = new VideoSourcePool(
      (id) => elements.get(id) ?? null,
      resolverFrom({ a: '/a.mp4' }),
    );
    const groups = [group('t1', 0, [seq({ id: 'a', startTime: 0, duration: 5 })])];
    pool.sync(groups, 1, false);
    expect(active.paused).toBe(true);
  });

  it('UNMUTES the decode element for a non-detached active clip ONCE it is playing (RISK 2 — embedded audio audible)', () => {
    // §5.2 two-frame routing: frame 1 (el.paused) starts MUTED for paint; frame 2
    // (el.paused===false, confirmed playing) restores the embedded-audio route.
    const active = fakeEl({ muted: true });
    const elements = new Map<string, TrackElements>([['t1', { active, prewarm: null }]]);
    const pool = new VideoSourcePool(
      (id) => elements.get(id) ?? null,
      resolverFrom({ a: '/a.mp4' }),
    );
    const groups = [group('t1', 0, [seq({ id: 'a', startTime: 0, duration: 5 })])];
    // Frame 1 — not yet confirmed playing → muted for paint, play() kicked.
    pool.sync(groups, 1, true);
    expect(active.muted).toBe(true);
    expect(active.paused).toBe(false); // fake play() flipped it to playing
    // Frame 2 — now playing → restore embedded audio (non-detached → unmuted).
    pool.sync(groups, 1, true);
    expect(active.muted).toBe(false);
  });

  it('MUTES the decode element for a detached active clip (no double audio; paired track owns it)', () => {
    const active = fakeEl({ muted: false });
    const elements = new Map<string, TrackElements>([['t1', { active, prewarm: null }]]);
    const pool = new VideoSourcePool(
      (id) => elements.get(id) ?? null,
      resolverFrom({ a: '/a.mp4' }),
    );
    const groups = [
      group('t1', 0, [seq({ id: 'a', startTime: 0, duration: 5, audioDetached: true })]),
    ];
    pool.sync(groups, 1, true);
    expect(active.muted).toBe(true);
  });

  it('MUTES the decode element on an idle track', () => {
    const active = fakeEl({ muted: false, paused: false });
    const elements = new Map<string, TrackElements>([['t1', { active, prewarm: null }]]);
    const pool = new VideoSourcePool(
      (id) => elements.get(id) ?? null,
      resolverFrom({ a: '/a.mp4' }),
    );
    const groups = [group('t1', 0, [seq({ id: 'a', startTime: 100, duration: 5 })])];
    pool.sync(groups, 1, true);
    expect(active.muted).toBe(true);
  });

  it('swallows a rejected play() promise (interrupted by near-simultaneous seek)', () => {
    const rejecting = fakeEl();
    rejecting.play = () => Promise.reject(new Error('interrupted'));
    const elements = new Map<string, TrackElements>([['t1', { active: rejecting, prewarm: null }]]);
    const pool = new VideoSourcePool(
      (id) => elements.get(id) ?? null,
      resolverFrom({ a: '/a.mp4' }),
    );
    const groups = [group('t1', 0, [seq({ id: 'a', startTime: 0, duration: 5 })])];
    expect(() => pool.sync(groups, 1, true)).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// 方案 B — in-flight seek guard (timeline-preview-midclip-play-black-screen).
// Re-assigning currentTime every frame while the free-running composition clock
// raced ahead kept restarting a mid-clip seek, so the element never reached a
// drawable state → permanent black. The guard skips re-assigns while a seek is
// in flight / the element is buffering, but a fresh src still gets its initial
// seek.
// ---------------------------------------------------------------------------

describe('VideoSourcePool applier — 方案 B in-flight seek guard', () => {
  // Single 10s clip; the free clock at t=5 wants source time 5 (clipStart 0).
  const guardGroups = [
    group('t1', 0, [seq({ id: 'a', startTime: 0, duration: 10, clipStart: 0, clipEnd: 10 })]),
  ];
  const resolve = resolverFrom({ a: '/a.mp4' });
  const poolWith = (active: FakeEl) => {
    const elements = new Map<string, TrackElements>([['t1', { active, prewarm: null }]]);
    return new VideoSourcePool((id) => elements.get(id) ?? null, resolve);
  };

  it('does NOT re-assign currentTime while a seek is in flight (el.seeking === true)', () => {
    // Element already holds the src and is mid-seek far from the target → the old
    // code would have yanked currentTime to 5 and restarted the seek every frame.
    const active = fakeEl({ src: abs('/a.mp4'), currentTime: 0, readyState: 1, seeking: true });
    poolWith(active).sync(guardGroups, 5, true);
    expect(active.currentTime).toBe(0);
  });

  it('does NOT re-assign currentTime while buffering below HAVE_CURRENT_DATA (readyState < 2)', () => {
    const active = fakeEl({ src: abs('/a.mp4'), currentTime: 0, readyState: 1, seeking: false });
    poolWith(active).sync(guardGroups, 5, true);
    expect(active.currentTime).toBe(0);
  });

  it('STILL issues the initial seek on a fresh src at readyState 0 (srcJustSwapped bypasses the guard)', () => {
    const active = fakeEl({ src: '', currentTime: 0, readyState: 0, seeking: false });
    poolWith(active).sync(guardGroups, 5, true);
    expect(active.currentTime).toBeCloseTo(5, 6);
  });

  it('resumes the de-bounced seek once the element settles (readyState >= 2, not seeking)', () => {
    const active = fakeEl({ src: abs('/a.mp4'), currentTime: 0, readyState: 4, seeking: false });
    poolWith(active).sync(guardGroups, 5, true);
    expect(active.currentTime).toBeCloseTo(5, 6);
  });
});

// ---------------------------------------------------------------------------
// §5.1 / §5.2 — paused-state-machine: muted-first paint, audio restored once
// playing, and the play()-rejection canplay retry (R-4 guards).
// ---------------------------------------------------------------------------

describe('VideoSourcePool applier — §5.2 paused-state machine (decode/audio decoupling)', () => {
  it('starts_muted_when_paused: a not-yet-playing element is muted + play()-kicked (paint first)', () => {
    const active = fakeEl({ paused: true, muted: false });
    const elements = new Map<string, TrackElements>([['t1', { active, prewarm: null }]]);
    const pool = new VideoSourcePool(
      (id) => elements.get(id) ?? null,
      resolverFrom({ a: '/a.mp4' }),
    );
    const groups = [group('t1', 0, [seq({ id: 'a', startTime: 0, duration: 5 })])];
    pool.sync(groups, 1, true);
    // Muted autoplay is allowed under every policy → started muted for paint.
    expect(active.muted).toBe(true);
    expect(active.playCalls).toBe(1);
  });

  it('restores_embedded_audio_once_playing: non-detached → unmuted, detached → muted (by THIS frame plan)', () => {
    // Non-detached, already playing → embedded audio restored (unmuted).
    const nonDetached = fakeEl({ paused: false, muted: true });
    const e1 = new Map<string, TrackElements>([['t1', { active: nonDetached, prewarm: null }]]);
    const p1 = new VideoSourcePool((id) => e1.get(id) ?? null, resolverFrom({ a: '/a.mp4' }));
    p1.sync([group('t1', 0, [seq({ id: 'a', startTime: 0, duration: 5 })])], 1, true);
    expect(nonDetached.muted).toBe(false);

    // Detached, already playing → muted (paired audio track owns the sound).
    const detached = fakeEl({ paused: false, muted: false });
    const e2 = new Map<string, TrackElements>([['t1', { active: detached, prewarm: null }]]);
    const p2 = new VideoSourcePool((id) => e2.get(id) ?? null, resolverFrom({ a: '/a.mp4' }));
    p2.sync(
      [group('t1', 0, [seq({ id: 'a', startTime: 0, duration: 5, audioDetached: true })])],
      1,
      true,
    );
    expect(detached.muted).toBe(true);
  });

  it('no stale closure: switching a playing track from non-detached to detached mutes next frame', () => {
    const active = fakeEl({ paused: false, muted: false });
    const elements = new Map<string, TrackElements>([['t1', { active, prewarm: null }]]);
    const pool = new VideoSourcePool(
      (id) => elements.get(id) ?? null,
      resolverFrom({ a: '/a.mp4' }),
    );
    // Frame with a non-detached clip → unmuted.
    pool.sync([group('t1', 0, [seq({ id: 'a', startTime: 0, duration: 5 })])], 1, true);
    expect(active.muted).toBe(false);
    // Next frame the active clip is detached → muted is read from THIS frame's
    // plan (per-frame el.paused machine, no captured-plan closure).
    pool.sync(
      [group('t1', 0, [seq({ id: 'a', startTime: 0, duration: 5, audioDetached: true })])],
      1,
      true,
    );
    expect(active.muted).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Eventful fake (real-ish EventTarget) for the canplay-retry path.
// ---------------------------------------------------------------------------

type EventfulEl = VideoElementLike & {
  paused: boolean;
  muted: boolean;
  playCalls: number;
  rejectPlay: boolean;
  addEventListener(type: string, cb: () => void, opts?: { once?: boolean }): void;
  removeEventListener(type: string, cb: () => void): void;
  dispatchEvent(type: string): void;
  listenerCount(type: string): number;
};

function eventfulEl(over: Partial<EventfulEl> = {}): EventfulEl {
  const handlers: Array<{ type: string; cb: () => void; once: boolean }> = [];
  const el = {
    src: '',
    currentTime: 0,
    readyState: 0,
    paused: true,
    muted: false,
    playCalls: 0,
    rejectPlay: true,
    play(): Promise<void> {
      el.playCalls += 1;
      return el.rejectPlay
        ? Promise.reject(new Error('NotAllowedError'))
        : Promise.resolve();
    },
    pause() {
      el.paused = true;
    },
    addEventListener(type: string, cb: () => void, opts?: { once?: boolean }) {
      handlers.push({ type, cb, once: !!(opts && opts.once) });
    },
    removeEventListener(type: string, cb: () => void) {
      for (let i = handlers.length - 1; i >= 0; i--) {
        if (handlers[i].type === type && handlers[i].cb === cb) handlers.splice(i, 1);
      }
    },
    dispatchEvent(type: string) {
      const matched = handlers.filter((h) => h.type === type);
      for (const h of matched) {
        if (h.once) {
          const idx = handlers.indexOf(h);
          if (idx >= 0) handlers.splice(idx, 1);
        }
        h.cb();
      }
    },
    listenerCount(type: string) {
      return handlers.filter((h) => h.type === type).length;
    },
    ...over,
  };
  return el as unknown as EventfulEl;
}

describe('VideoSourcePool applier — §5.1 canplay retry on play() rejection (R-4 guard)', () => {
  const groups = [group('t1', 0, [seq({ id: 'a', startTime: 0, duration: 5 })])];

  it('retry_on_canplay: a rejected play() arms ONE canplay retry; idempotent; re-plays on event', async () => {
    const el = eventfulEl({ rejectPlay: true });
    const elements = new Map<string, TrackElements>([['t1', { active: el, prewarm: null }]]);
    const pool = new VideoSourcePool((id) => elements.get(id) ?? null, resolverFrom({ a: '/a.mp4' }));

    pool.sync(groups, 1, true); // play() #1 rejects → schedules a canplay retry
    await Promise.resolve();
    await Promise.resolve();
    expect(el.playCalls).toBe(1);
    expect(el.listenerCount('canplay')).toBe(1);

    // Still rejecting + paused → frame 2 kicks play() #2 but must NOT stack a
    // second canplay listener (__ecliptrixPlayKick de-dupe).
    pool.sync(groups, 1, true);
    await Promise.resolve();
    await Promise.resolve();
    expect(el.playCalls).toBe(2);
    expect(el.listenerCount('canplay')).toBe(1);

    // canplay fires → the once-listener re-plays (#3) and unbinds itself.
    el.rejectPlay = false;
    el.dispatchEvent('canplay');
    expect(el.playCalls).toBe(3);
    expect(el.listenerCount('canplay')).toBe(0);
  });

  it('plain object stub (no addEventListener) whose play() rejects does NOT throw and binds nothing', () => {
    const plain = fakeEl();
    plain.play = () => Promise.reject(new Error('interrupted'));
    const elements = new Map<string, TrackElements>([['t1', { active: plain, prewarm: null }]]);
    const pool = new VideoSourcePool((id) => elements.get(id) ?? null, resolverFrom({ a: '/a.mp4' }));
    expect(() => pool.sync(groups, 1, true)).not.toThrow();
    // No addEventListener on the stub → no marker was attached.
    expect((plain as unknown as { __ecliptrixPlayKick?: boolean }).__ecliptrixPlayKick).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// V1 (timeline-preview-track-volume-not-live) — per-clip preview loudness. The
// video path used to write only el.muted and never el.volume, so a video
// track's embedded-audio preview always played at native 1.0 and ignored live
// volume drags. The planner now carries a clamped desiredVolume and the applier
// writes el.volume on the "confirmed playing" / "paused hold" branches. The
// §3.C minimal-repro assertions are REVERSED here into a regression test.
// ---------------------------------------------------------------------------

describe('computeSourcePlan — per-clip desiredVolume (V1)', () => {
  it('carries the active clip volume clamped to [0,1]', () => {
    const groups = [group('t1', 0, [seq({ id: 'a', startTime: 0, duration: 5, volume: 0.2 })])];
    const plans = computeSourcePlan(groups, 1, {}, resolverFrom({ a: '/a.mp4' }));
    expect(plans[0].desiredVolume).toBeCloseTo(0.2, 6);
  });

  it('defaults desiredVolume to 1 when the clip has no volume', () => {
    const groups = [group('t1', 0, [seq({ id: 'a', startTime: 0, duration: 5 })])];
    const plans = computeSourcePlan(groups, 1, {}, resolverFrom({ a: '/a.mp4' }));
    expect(plans[0].desiredVolume).toBe(1);
  });

  it('carries an effective volume above 1 for the gain stage, capped at 2 (ME-06)', () => {
    // seq.volume is already item × track (CompositionAdapter clamps to [0,2]); a
    // >100% setting must NOT be re-multiply — the element writer decides the gain.
    const groups = [
      group('t1', 0, [seq({ id: 'a', startTime: 0, duration: 5, volume: 1.5 })]),
      group('t2', 1, [seq({ id: 'b', startTime: 0, duration: 5, volume: 3 })]),
    ];
    const plans = computeSourcePlan(groups, 1, {}, resolverFrom({ a: '/a.mp4', b: '/b.mp4' }));
    expect(plans.map((plan) => plan.desiredVolume)).toEqual([1.5, 2]);
  });
});

describe('computeSourcePlan — preview master volume (PV3-03)', () => {
  it('desiredVolume scales clip volume by the group master volume', () => {
    const groups: VideoTrackGroup[] = [
      { ...group('t1', 0, [seq({ id: 'a', startTime: 0, duration: 5, volume: 0.8 })]), volumeScale: 0.5 },
    ];
    const plans = computeSourcePlan(groups, 1, {}, resolverFrom({ a: '/a.mp4' }));
    expect(plans[0].desiredVolume).toBeCloseTo(0.4, 6);
  });
});

describe('VideoSourcePool applier — per-clip preview volume (V1, §3.C reversed)', () => {
  it('writes el.volume = the clip volume for a non-detached, confirmed-playing clip', () => {
    // Reversal of §3.C: the video pool now DOES apply the track/clip volume.
    const active = fakeEl({ paused: false, muted: false });
    const elements = new Map<string, TrackElements>([['t1', { active, prewarm: null }]]);
    const pool = new VideoSourcePool(
      (id) => elements.get(id) ?? null,
      resolverFrom({ a: '/a.mp4' }),
    );
    const groups = [group('t1', 0, [seq({ id: 'a', startTime: 0, duration: 5, volume: 0.2 })])];
    pool.sync(groups, 1, true);
    expect(active.muted).toBe(false); // non-detached → audible
    expect(active.volume).toBeCloseTo(0.2, 6);
  });

  it('follows a live track/clip volume change on the next frame', () => {
    const active = fakeEl({ paused: false, muted: false });
    const elements = new Map<string, TrackElements>([['t1', { active, prewarm: null }]]);
    const pool = new VideoSourcePool(
      (id) => elements.get(id) ?? null,
      resolverFrom({ a: '/a.mp4' }),
    );
    pool.sync([group('t1', 0, [seq({ id: 'a', startTime: 0, duration: 5, volume: 1 })])], 1, true);
    expect(active.volume).toBe(1);
    // User drags the volume down → next composition frame carries the new value.
    pool.sync([group('t1', 0, [seq({ id: 'a', startTime: 0, duration: 5, volume: 0.3 })])], 1, true);
    expect(active.volume).toBeCloseTo(0.3, 6);
  });

  it('applies el.volume on the paused (hold) branch too', () => {
    const active = fakeEl({ paused: false, muted: false });
    const elements = new Map<string, TrackElements>([['t1', { active, prewarm: null }]]);
    const pool = new VideoSourcePool(
      (id) => elements.get(id) ?? null,
      resolverFrom({ a: '/a.mp4' }),
    );
    const groups = [group('t1', 0, [seq({ id: 'a', startTime: 0, duration: 5, volume: 0.4 })])];
    pool.sync(groups, 1, false); // not playing → hold branch
    expect(active.volume).toBeCloseTo(0.4, 6);
    expect(active.paused).toBe(true);
  });

  it('clamps a >100% effective volume to 1.0 at the element (no re-multiply, no gain)', () => {
    const active = fakeEl({ paused: false, muted: false });
    const elements = new Map<string, TrackElements>([['t1', { active, prewarm: null }]]);
    const pool = new VideoSourcePool(
      (id) => elements.get(id) ?? null,
      resolverFrom({ a: '/a.mp4' }),
    );
    const groups = [group('t1', 0, [seq({ id: 'a', startTime: 0, duration: 5, volume: 1.5 })])];
    pool.sync(groups, 1, true);
    expect(active.volume).toBe(1);
  });

  it('writes the effective volume through the injected applyVolume (ME-06)', () => {
    const active = fakeEl({ paused: false, muted: false });
    const writes: Array<[string, number]> = [];
    const pool = new VideoSourcePool(
      () => ({ active, prewarm: null }),
      resolverFrom({ a: '/a.mp4' }),
      VIDEO_SEEK_TOLERANCE_SEC,
      { applyVolume: (trackId, _element, volume) => writes.push([trackId, volume]) },
    );
    pool.sync([group('t1', 0, [seq({ id: 'a', startTime: 0, duration: 5, volume: 1.5 })])], 1, true);
    expect(writes).toEqual([['t1', 1.5]]);
  });

  it('a routed element is recycled before a cross-origin src is assigned', () => {
    const routed = fakeEl({ paused: true });
    const fresh = fakeEl({ paused: true });
    const elements = new Map<string, TrackElements>([['t1', { active: routed, prewarm: null }]]);
    const prepared: Array<[string, string]> = [];
    const pool = new VideoSourcePool(
      (id) => elements.get(id) ?? null,
      resolverFrom({ a: 'https://cdn.example.com/a.mp4' }),
      VIDEO_SEEK_TOLERANCE_SEC,
      {
        prepareElementForSrc: (trackId, role, element, url) => {
          prepared.push([role, url]);
          if (element !== routed) return element;
          elements.set(trackId, { active: fresh, prewarm: null });
          return fresh;
        },
      },
    );

    const [{ element }] = pool.sync([group('t1', 0, [seq({ id: 'a', startTime: 0, duration: 5 })])], 1, false);

    expect({
      prepared,
      drawn: element === fresh,
      routedSrc: routed.src,
      freshSrc: fresh.src,
    }).toEqual({
      prepared: [['active', 'https://cdn.example.com/a.mp4']],
      drawn: true,
      routedSrc: '',
      freshSrc: 'https://cdn.example.com/a.mp4',
    });
  });

  it('keeps a detached clip muted regardless of its volume (no double audio)', () => {
    const active = fakeEl({ paused: false, muted: false });
    const elements = new Map<string, TrackElements>([['t1', { active, prewarm: null }]]);
    const pool = new VideoSourcePool(
      (id) => elements.get(id) ?? null,
      resolverFrom({ a: '/a.mp4' }),
    );
    const groups = [
      group('t1', 0, [seq({ id: 'a', startTime: 0, duration: 5, volume: 0.5, audioDetached: true })]),
    ];
    pool.sync(groups, 1, true);
    expect(active.muted).toBe(true); // muted route dominates → not heard
  });

  it('keeps an idle track muted (volume never makes it sound)', () => {
    const active = fakeEl({ paused: false, muted: false });
    const elements = new Map<string, TrackElements>([['t1', { active, prewarm: null }]]);
    const pool = new VideoSourcePool(
      (id) => elements.get(id) ?? null,
      resolverFrom({ a: '/a.mp4' }),
    );
    const groups = [group('t1', 0, [seq({ id: 'a', startTime: 100, duration: 5, volume: 1 })])];
    pool.sync(groups, 1, true);
    expect(active.muted).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// timeline-preview-stutter-many-clips — 真预取（A/B 提升）、gap 预取、park 时间点。
//
// 修复前：`_apply` 全程只写 `els.active`，`prewarm` 元素被赋 src 后**永不参与绘制**，
// 于是播放头每跨过一次 clip 边界都要在 active 上从 readyState=0 冷加载（读者可见的
// 数百毫秒冻结）；且 `idlePlan` 把 prewarmUrl 硬编码为 null、`_apply` 在空闲时提前
// return，把「片段之间的空隙」这个唯一的免费预取窗口也扔掉了。
// ---------------------------------------------------------------------------

describe('computeSourcePlan — gap 预取（三个断点全部接通）', () => {
  const twoClips = [
    seq({ id: 'a', startTime: 0, duration: 4 }),
    seq({ id: 'b', startTime: 4.5, duration: 4 }),
  ];

  it('空闲轨（t 落在 gap 内）仍然给出下一片段的 prewarmUrl —— 断点 #1 idlePlan', () => {
    const state: CurrentStateByTrack = {
      t1: { currentSrc: '', currentTime: 0, hasPrewarm: true, prewarmSrc: '' },
    };
    const plans = computeSourcePlan(
      [group('t1', 0, twoClips)],
      4.2, // 0..4 与 4.5..8.5 之间的空隙
      state,
      resolverFrom({ a: '/a.mp4', b: '/b.mp4' }),
    );
    expect(plans[0].desiredUrl).toBeNull();
    expect(plans[0].prewarmUrl).toBe('/b.mp4');
    expect(plans[0].prewarmSourceTime).toBeCloseTo(0, 6);
  });

  it('空闲轨在第一个片段之前也预取第一个片段', () => {
    const state: CurrentStateByTrack = {
      t1: { currentSrc: '', currentTime: 0, hasPrewarm: true, prewarmSrc: '' },
    };
    const plans = computeSourcePlan(
      [group('t1', 0, [seq({ id: 'a', startTime: 3, duration: 4 })])],
      0,
      state,
      resolverFrom({ a: '/a.mp4' }),
    );
    expect(plans[0].prewarmUrl).toBe('/a.mp4');
  });

  it('gap 预取不会退回「重扫全表」：只取 start >= t 的最近一个片段', () => {
    const state: CurrentStateByTrack = {
      t1: { currentSrc: '', currentTime: 0, hasPrewarm: true, prewarmSrc: '' },
    };
    const plans = computeSourcePlan(
      [
        group('t1', 0, [
          seq({ id: 'a', startTime: 0, duration: 2 }),
          seq({ id: 'b', startTime: 5, duration: 2 }),
          seq({ id: 'c', startTime: 9, duration: 2 }),
        ]),
      ],
      6, // a 已过、b 在 gap 之后 → 下一个是 b？不，6 落在 5..7 内 → b 是 active
      state,
      resolverFrom({ a: '/a.mp4', b: '/b.mp4', c: '/c.mp4' }),
    );
    expect(plans[0].activeClipId).toBe('b');
    expect(plans[0].prewarmUrl).toBe('/c.mp4');
  });

  it('没有 prewarm 元素时不做 gap 预取（宿主关闭 A/B 仍然安全）', () => {
    const state: CurrentStateByTrack = {
      t1: { currentSrc: '', currentTime: 0, hasPrewarm: false },
    };
    const plans = computeSourcePlan(
      [group('t1', 0, twoClips)],
      4.2,
      state,
      resolverFrom({ a: '/a.mp4', b: '/b.mp4' }),
    );
    expect(plans[0].prewarmUrl).toBeNull();
    expect(plans[0].prewarmSourceTime).toBeNull();
  });
});

describe('computeSourcePlan — prewarmSourceTime 用 ClipTimeMapping（不是裸 clipStart）', () => {
  it('对被 trim 过的下一片段 park 到 clipStart，而不是 0', () => {
    const groups = [
      group('t1', 0, [
        seq({ id: 'a', startTime: 0, duration: 5 }),
        seq({ id: 'b', startTime: 5, duration: 5, clipStart: 2, clipEnd: 7 }),
      ]),
    ];
    const state: CurrentStateByTrack = {
      t1: { currentSrc: abs('/a.mp4'), currentTime: 4, hasPrewarm: true, prewarmSrc: '' },
    };
    const plans = computeSourcePlan(groups, 4, state, resolverFrom({ a: '/a.mp4', b: '/b.mp4' }));
    expect(plans[0].prewarmUrl).toBe('/b.mp4');
    // mapTimelineTimeToSourceTime(b, b.startTime=5) === clipStart 2
    expect(plans[0].prewarmSourceTime).toBeCloseTo(2, 6);
  });
});

describe('VideoSourcePool applier — A/B 提升（真预取，切源不再冷加载）', () => {
  /** A pool whose swappable role pair is persisted back, like PreviewCanvas does. */
  function swapPool(
    elements: Map<string, TrackElements>,
    resolve: SequenceSourceResolver,
    options: {
      /** Extra pool options (e.g. omit the swap provider for the fallback case). */
      noSwap?: boolean;
    } = {},
  ) {
    return new VideoSourcePool(
      (id) => elements.get(id) ?? null,
      resolve,
      VIDEO_SEEK_TOLERANCE_SEC,
      options.noSwap
        ? {}
        : {
            swapTrackElements: (trackId) => {
              const pair = elements.get(trackId);
              if (!pair || !pair.prewarm) return false;
              elements.set(trackId, { active: pair.prewarm, prewarm: pair.active });
              return true;
            },
          },
    );
  }

  const crossBoundary = [
    group('t1', 0, [
      seq({ id: 'a', startTime: 0, duration: 5 }),
      seq({ id: 'b', startTime: 5, duration: 5 }),
    ]),
  ];

  it('B 已预热到目标源且可绘制 → 角色交换，旧 active 不再被重赋 src', () => {
    const active = fakeEl({ src: abs('/a.mp4'), currentTime: 4.9, readyState: 4 });
    // B 预热过且已经 ready —— 这正是 _warm 之后、跨边界之前的状态。
    const prewarm = fakeEl({ src: abs('/b.mp4'), currentTime: 0, readyState: 4 });
    const elements = new Map<string, TrackElements>([['t1', { active, prewarm }]]);
    const pool = swapPool(elements, resolverFrom({ a: '/a.mp4', b: '/b.mp4' }));

    const [{ element }] = pool.sync(crossBoundary, 5.1, true);

    // 提升：绘制的是 B 元素，且它的 src 从未被重新赋值（无冷加载）。
    expect(element).toBe(prewarm);
    expect(prewarm.src).toBe(abs('/b.mp4'));
    // 旧 active 退居 prewarm，没被重写成 b（避免把它也拽进一次加载）。
    expect(active.src).toBe(abs('/a.mp4'));
    // 宿主池里的角色确实被写回了，下一帧 _snapshotState 会读到新的 active。
    expect(elements.get('t1')!.active).toBe(prewarm);
    expect(elements.get('t1')!.prewarm).toBe(active);
  });

  it('提升后不再出现「每帧 needsSrcSwap」（RC-B 不退化，否则每次换源都冷加载）', () => {
    const active = fakeEl({ src: abs('/a.mp4'), currentTime: 4.9, readyState: 4 });
    const prewarm = fakeEl({ src: abs('/b.mp4'), currentTime: 0.05, readyState: 4 });
    const elements = new Map<string, TrackElements>([['t1', { active, prewarm }]]);
    const pool = swapPool(elements, resolverFrom({ a: '/a.mp4', b: '/b.mp4' }));

    pool.sync(crossBoundary, 5.1, true);
    // 第二帧：active 已经是 b，planner 不应再要求 swap。
    const second = pool.sync(crossBoundary, 5.2, true);
    expect(second[0].plan.needsSrcSwap).toBe(false);
    expect(second[0].plan.desiredUrl).toBe('/b.mp4');
  });

  it('B 还在 readyState<2（真没加载完）→ 不提升，退化为原来的冷换源', () => {
    const active = fakeEl({ src: abs('/a.mp4'), currentTime: 4.9, readyState: 4 });
    const prewarm = fakeEl({ src: abs('/b.mp4'), currentTime: 0, readyState: 1 });
    const elements = new Map<string, TrackElements>([['t1', { active, prewarm }]]);
    const pool = swapPool(elements, resolverFrom({ a: '/a.mp4', b: '/b.mp4' }));

    const [{ element }] = pool.sync(crossBoundary, 5.1, true);

    // 仍绘制旧 active（compositor 也不会画 readyState<2 的那一路）。
    expect(element).toBe(active);
    expect(active.src).toBe('/b.mp4');
    expect(elements.get('t1')!.active).toBe(active);
  });

  it('B 的 src 与目标不一致（预热的是别的片段）→ 不提升', () => {
    const active = fakeEl({ src: abs('/a.mp4'), currentTime: 4.9 });
    const prewarm = fakeEl({ src: abs('/stale.mp4'), currentTime: 0, readyState: 4 });
    const elements = new Map<string, TrackElements>([['t1', { active, prewarm }]]);
    const pool = swapPool(elements, resolverFrom({ a: '/a.mp4', b: '/b.mp4' }));

    pool.sync(crossBoundary, 5.1, true);
    expect(active.src).toBe('/b.mp4');
    expect(elements.get('t1')!.active).toBe(active);
  });

  it('宿主没有提供 swap 通路 → 保持修复前的冷换源（向后兼容）', () => {
    const active = fakeEl({ src: abs('/a.mp4'), currentTime: 4.9 });
    const prewarm = fakeEl({ src: abs('/b.mp4'), currentTime: 0, readyState: 4 });
    const elements = new Map<string, TrackElements>([['t1', { active, prewarm }]]);
    const pool = swapPool(elements, resolverFrom({ a: '/a.mp4', b: '/b.mp4' }), {
      noSwap: true,
    });

    const [{ element }] = pool.sync(crossBoundary, 5.1, true);
    expect(element).toBe(active);
    expect(active.src).toBe('/b.mp4');
  });

  it('提升后退位的旧 active 立即被静音 + 暂停（不与新 active 叠成双路解码/双份音频）', () => {
    // 末尾片段没有下一段可预热，所以这一帧的 `_warmFromPlan` 是空转 —— 退位元素
    // 必须靠 `_apply` 自己静音，否则它会以「仍在 play() 且未静音」的状态与刚提升的
    // active 并存：实测（本用例）修复前 paused=false / muted=false。
    const active = fakeEl({ src: abs('/a.mp4'), currentTime: 4.9, paused: false, muted: false });
    const prewarm = fakeEl({ src: abs('/b.mp4'), currentTime: 0.05, readyState: 4 });
    const elements = new Map<string, TrackElements>([['t1', { active, prewarm }]]);
    const pool = swapPool(elements, resolverFrom({ a: '/a.mp4', b: '/b.mp4' }));

    const [{ element }] = pool.sync(crossBoundary, 5.1, true);

    expect(element).toBe(prewarm);
    // 退位元素还是「上一个片段」的 src（不重赋，避免拖起一次无谓的加载），
    // 但必须静音且停住。
    expect(active.src).toBe(abs('/a.mp4'));
    expect(active.muted).toBe(true);
    expect(active.paused).toBe(true);
  });

  it('gap 期间（轨道空闲）照样预热下一片段 —— _apply 的空闲早退不再吞掉预取', () => {
    const active = fakeEl({ src: abs('/a.mp4'), currentTime: 4 });
    const prewarm = fakeEl({ src: '', currentTime: 0, readyState: 0 });
    const elements = new Map<string, TrackElements>([['t1', { active, prewarm }]]);
    const pool = swapPool(elements, resolverFrom({ a: '/a.mp4', b: '/b.mp4' }));

    const gapGroups = [
      group('t1', 0, [
        seq({ id: 'a', startTime: 0, duration: 4 }),
        seq({ id: 'b', startTime: 4.5, duration: 4, clipStart: 3, clipEnd: 7 }),
      ]),
    ];
    const [{ element }] = pool.sync(gapGroups, 4.2, true);

    expect(element).toBeNull();
    expect(active.paused).toBe(true); // 空闲轨被静音暂停
    expect(prewarm.src).toBe('/b.mp4'); // 但 B 拿到了下一个片段
    // 并且直接 park 在映射后的源时间点（clipStart 3），提升时无需再 seek。
    expect(prewarm.currentTime).toBeCloseTo(3, 6);
  });

  it('_warm 把 B park 在「下一片段的映射源时间」而不是 0（否则提升后仍要 seek）', () => {
    const active = fakeEl({ src: abs('/a.mp4'), currentTime: 4 });
    const prewarm = fakeEl({ src: '', currentTime: 0, readyState: 4 });
    const elements = new Map<string, TrackElements>([['t1', { active, prewarm }]]);
    const pool = swapPool(elements, resolverFrom({ a: '/a.mp4', b: '/b.mp4' }));

    const groups = [
      group('t1', 0, [
        seq({ id: 'a', startTime: 0, duration: 5 }),
        seq({ id: 'b', startTime: 5, duration: 5, clipStart: 2, clipEnd: 7 }),
      ]),
    ];
    pool.sync(groups, 4, true);
    expect(prewarm.src).toBe('/b.mp4');
    expect(prewarm.currentTime).toBeCloseTo(2, 6);
  });

  it('同一素材切成相邻片段（URL 相同）→ 完全不预热，不让第二路再解一遍同一文件', () => {
    // analysis §3.8(b)：常驻的 `preload=auto` 元素数本身就是规模放大器。相邻两个片段
    // 用同一个文件时，提升毫无意义（`needsSrcSwap` 本就是 false），预热只会多占一个
    // 解码通道 —— 必须跳过。
    const active = fakeEl({ src: abs('/same.mp4'), currentTime: 4 });
    const prewarm = fakeEl({ src: '', currentTime: 0, readyState: 4 });
    const elements = new Map<string, TrackElements>([['t1', { active, prewarm }]]);
    const pool = swapPool(elements, resolverFrom({ a: '/same.mp4', b: '/same.mp4' }));

    const groups = [
      group('t1', 0, [
        seq({ id: 'a', startTime: 0, duration: 5, clipStart: 0, clipEnd: 5 }),
        seq({ id: 'b', startTime: 5, duration: 5, clipStart: 6, clipEnd: 11 }),
      ]),
    ];
    const [{ plan }] = pool.sync(groups, 4, true);
    expect(plan.prewarmUrl).toBeNull();
    expect(plan.prewarmSourceTime).toBeNull();
    expect(prewarm.src).toBe('');
  });

  it('同素材相邻片段跨过边界时，active 只 seek 到新的 in-point（零重载）', () => {
    const active = fakeEl({ src: abs('/same.mp4'), currentTime: 4.9, readyState: 4 });
    const prewarm = fakeEl({ src: '', currentTime: 0, readyState: 4 });
    const elements = new Map<string, TrackElements>([['t1', { active, prewarm }]]);
    const pool = swapPool(elements, resolverFrom({ a: '/same.mp4', b: '/same.mp4' }));

    const groups = [
      group('t1', 0, [
        seq({ id: 'a', startTime: 0, duration: 5, clipStart: 0, clipEnd: 5 }),
        seq({ id: 'b', startTime: 5, duration: 5, clipStart: 6, clipEnd: 11 }),
      ]),
    ];
    const [{ element, plan }] = pool.sync(groups, 5.1, true);
    // 同一个元素、同一个 src，没有换源 —— 只有一次 seek 到映射后的源时间
    // （clipStart 6 + 片段内 0.1 = 6.1），即 spec 01 的 ClipTimeMapping 语义。
    expect(element).toBe(active);
    expect(plan.needsSrcSwap).toBe(false);
    expect(active.currentTime).toBeCloseTo(6.1, 6);
  });

  it('prewarm 正在 seek 时不去打断它（否则永远到不了 readyState 2）', () => {
    const active = fakeEl({ src: abs('/a.mp4'), currentTime: 4 });
    const prewarm = fakeEl({ src: '', currentTime: 0, readyState: 1, seeking: true });
    const elements = new Map<string, TrackElements>([['t1', { active, prewarm }]]);
    const pool = swapPool(elements, resolverFrom({ a: '/a.mp4', b: '/b.mp4' }));

    const groups = [
      group('t1', 0, [
        seq({ id: 'a', startTime: 0, duration: 5 }),
        seq({ id: 'b', startTime: 5, duration: 5, clipStart: 2, clipEnd: 7 }),
      ]),
    ];
    pool.sync(groups, 4, true);
    expect(prewarm.currentTime).toBe(0); // 未被中途改写
  });
});

// ---------------------------------------------------------------------------
// analysis §3.8(a) — X/Y 判决性对照（修复后应当 X 平滑、Y 也平滑）。
//
//   X = 同 1 个素材文件切成 20 个相邻片段 → 解析出的 URL 恒定，所以本来就不会有
//       src 重赋（零冷加载），片段数暴涨但画面应完全平滑。
//   Y = 20 个不同素材各 1 段、相邻排布 → 修复前每跨一次边界都在 active 上重赋 src
//       （20 次冷加载）；修复后靠 A/B 提升，只该加载每个 URL 一次。
//
// 这条对照能一次性分开「规划成本」与「切源冷加载」两条根因，也是本修复的验收判据。
// ---------------------------------------------------------------------------

describe('analysis §3.8(a) — X/Y 对照：提升后每个 URL 只加载一次', () => {
  /** Counts every `src` assignment — i.e. every cold load the decoder pays for. */
  function countingEl(initial = ''): { el: FakeEl; writes: string[] } {
    const writes: string[] = [];
    let current = initial;
    const el = fakeEl({ readyState: 4 });
    Object.defineProperty(el, 'src', {
      get: () => current,
      set: (v: string) => {
        current = v;
        writes.push(v);
      },
      configurable: true,
    });
    return { el, writes };
  }

  /** Play across all clip boundaries, returning the total src writes per element. */
  function runAcross(
    clips: VideoSequenceItem[],
    resolve: SequenceSourceResolver,
    steps = 40,
  ): { activeWrites: string[]; prewarmWrites: string[] } {
    const a = countingEl();
    const b = countingEl();
    const elements = new Map<string, TrackElements>([
      ['t1', { active: a.el, prewarm: b.el }],
    ]);
    const pool = new VideoSourcePool(
      (id) => elements.get(id) ?? null,
      resolve,
      VIDEO_SEEK_TOLERANCE_SEC,
      {
        swapTrackElements: (trackId) => {
          const pair = elements.get(trackId);
          if (!pair || !pair.prewarm) return false;
          elements.set(trackId, { active: pair.prewarm, prewarm: pair.active });
          return true;
        },
      },
    );
    const groups = [group('t1', 0, clips)];
    const end = clips[clips.length - 1].startTime + clips[clips.length - 1].duration;
    for (let i = 0; i < steps; i += 1) {
      pool.sync(groups, (end * i) / steps, true);
    }
    return { activeWrites: a.writes, prewarmWrites: b.writes };
  }

  it('X：1 个文件切成 20 个相邻片段 → 该 URL 只被加载一次（片段数不产生冷加载）', () => {
    // 20 个相邻片段，全部指向同一素材 → resolver 对每个片段返回同一 URL。
    const clips = Array.from({ length: 20 }, (_, i) =>
      seq({
        id: `x${i}`,
        startTime: i * 2,
        duration: 2,
        clipStart: i * 2,
        clipEnd: i * 2 + 2,
      }),
    );
    const same = '/api/storage/files/video/one.mp4';
    const { activeWrites, prewarmWrites } = runAcross(clips, () => same);

    // 无论角色怎么交换，两个元素加起来只应见到一次真实加载。
    const all = [...activeWrites, ...prewarmWrites].filter((u) => u === same);
    expect(all).toHaveLength(1);
  });

  it('Y：20 个不同素材各 1 段 → 每个 URL 只加载一次（提升代替冷换源）', () => {
    const clips = Array.from({ length: 20 }, (_, i) =>
      seq({ id: `y${i}`, startTime: i * 2, duration: 2 }),
    );
    const resolve = resolverFrom(
      Object.fromEntries(
        clips.map((c) => [c.id, `/api/storage/files/video/${c.id}.mp4`]),
      ),
    );
    const { activeWrites, prewarmWrites } = runAcross(clips, resolve);
    const all = [...activeWrites, ...prewarmWrites];

    // 修复前：每个片段都要在 active 上重赋一次 → 至少 20 次（+ 预取重复）。
    // 修复后：每个 URL 恰好被赋一次，总数不超过片段数，且没有重复写入同一 URL。
    expect(all.length).toBeLessThanOrEqual(clips.length);
    expect(new Set(all).size).toBe(all.length);
  });
});

// ---------------------------------------------------------------------------
// analysis §五 残余风险 — ME-06（已路由元素不可跨源复用）× A/B 提升的交互。
//
// 交换后，刚退下来的旧 active 会带着它身上的 WebAudio 路由变成 prewarm。若此时给它
// 赋一个跨源 url，必须在赋值前回收 —— 这正是 `PreviewGainRouter.needsRecycleFor`
// 的约束（playback/audio/PreviewGainRouter.ts:118-120）。只要 `_warm` 仍走
// `prepareElementForSrc`，该约束就依然生效；本用例把它钉住。
// ---------------------------------------------------------------------------

describe('ME-06 × 提升：交换后退居 prewarm 的已路由元素仍会被回收', () => {
  it('交换后旧 active 作为 prewarm 接收跨源 url 时先回收（不踩 needsRecycleFor）', () => {
    const routed = fakeEl({ src: abs('/a.mp4'), currentTime: 4.9, readyState: 4 });
    const warmed = fakeEl({ src: abs('/b.mp4'), currentTime: 0, readyState: 4 });
    const recycled = fakeEl({ readyState: 4 });
    const elements = new Map<string, TrackElements>([
      ['t1', { active: routed, prewarm: warmed }],
    ]);
    const prepared: Array<[string, string]> = [];

    const pool = new VideoSourcePool(
      (id) => elements.get(id) ?? null,
      resolverFrom({
        a: '/a.mp4',
        b: '/b.mp4',
        c: 'https://cdn.example.com/c.mp4', // 跨源 → 必须回收
      }),
      VIDEO_SEEK_TOLERANCE_SEC,
      {
        swapTrackElements: (trackId) => {
          const pair = elements.get(trackId);
          if (!pair || !pair.prewarm) return false;
          elements.set(trackId, { active: pair.prewarm, prewarm: pair.active });
          return true;
        },
        prepareElementForSrc: (trackId, role, element, url) => {
          prepared.push([role, url]);
          if (element !== routed) return element;
          // 宿主模拟 PreviewGainRouter：已路由 + 跨源 → 换一个干净元素。
          const pair = elements.get(trackId);
          if (pair) elements.set(trackId, { ...pair, prewarm: recycled });
          return recycled;
        },
      },
    );

    const groups = [
      group('t1', 0, [
        seq({ id: 'a', startTime: 0, duration: 5 }),
        seq({ id: 'b', startTime: 5, duration: 5 }),
        seq({ id: 'c', startTime: 10, duration: 5 }),
      ]),
    ];

    // 第 1 帧：跨过 a→b 边界 → 提升 b，旧 active(a) 退为 prewarm。
    const [{ element }] = pool.sync(groups, 5.1, true);
    expect(element).toBe(warmed);

    // 第 2 帧：把「下一个片段 c」预热进那个退位的元素；跨源 url 必须触发回收。
    pool.sync(groups, 5.2, true);

    expect(prepared).toContainEqual(['prewarm', 'https://cdn.example.com/c.mp4']);
    // 已路由的元素自身没被直接写进跨源 src（否则 WebAudio 会把它静音）。
    expect(routed.src).toBe(abs('/a.mp4'));
    expect(recycled.src).toBe('https://cdn.example.com/c.mp4');
  });
});
