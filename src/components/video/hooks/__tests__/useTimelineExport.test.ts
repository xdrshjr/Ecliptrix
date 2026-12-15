/**
 * useTimelineExport — exported JSON must keep the complete item shape.
 *
 * Regression: the hook used to rebuild every item from a closed field
 * whitelist, silently stripping audioDetached / transitionIn / transitionOut /
 * cameraMotion / cacheUrl / storageKey / sentenceSegments before the data ever
 * reached TimelineRepository (whose own export writes them).
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { getTranslations } from '@/lib/i18n';
import type { TimelineState, MaterialItem } from '@/types';

const notify = vi.hoisted(() => ({
  showSuccess: vi.fn(),
  showError: vi.fn(),
  showWarning: vi.fn(),
  showInfo: vi.fn(),
}));
vi.mock('@/contexts/NotificationContext', () => ({ useNotification: () => notify }));
vi.mock('@/contexts/LocaleContext', () => ({
  useLocale: () => ({ locale: 'zh-CN', setLocale: () => {}, t: getTranslations('zh-CN') }),
}));

import { useTimelineExport } from '../useTimelineExport';
import { TimelineRepository } from '../../timeline/infrastructure/TimelineRepository';

const CAMERA = {
  version: 1 as const,
  mode: '2d' as const,
  presetId: 'push-in',
  intensity: 1,
  easing: 'easeInOut' as const,
  start: { scale: 1, x: 0.5, y: 0.5, roll: 0, rotateX: 0, rotateY: 0, dolly: 0 },
  end: { scale: 1.2, x: 0.5, y: 0.5, roll: 0, rotateX: 0, rotateY: 0, dolly: 0 },
};

const SENTENCE_SEGMENTS = {
  sentences: [{ text: 'hi', startTime: 0, duration: 1 }],
  total_duration: 1,
  segment_id: 'seg-1',
};

function buildTimelineState(): TimelineState {
  return {
    currentTime: 0,
    totalDuration: 10,
    zoomLevel: 1,
    selectedItems: [],
    playbackRate: 1,
    isPlaying: false,
    snapToGrid: true,
    gridSize: 1,
    scrollLeft: 0,
    tracks: [
      {
        id: 'video-track-1',
        name: '',
        type: 'video',
        height: 80,
        isLocked: false,
        isMuted: false,
        isVisible: true,
        volume: 100,
        order: 1,
        items: [
          {
            id: 'clip-1',
            name: 'clip.mp4',
            type: 'video',
            startTime: 0,
            duration: 5,
            trackId: 'video-track-1',
            color: '#111',
            materialId: 'mat-vid',
            clipStart: 0,
            clipEnd: 5,
            originalDuration: 10,
            audioDetached: true,
            transitionIn: { type: 'fade', duration: 0.5 },
            transitionOut: { type: 'dissolve', duration: 0.75 },
            cameraMotion: CAMERA,
            cacheUrl: '/api/storage/files/cached_materials/v.mp4',
            storageKey: 'video/cached/v.mp4',
            sentenceSegments: SENTENCE_SEGMENTS,
          },
        ],
      },
      {
        id: 'subtitle-track-1',
        name: '',
        type: 'subtitle',
        height: 40,
        isLocked: false,
        isMuted: false,
        isVisible: true,
        volume: 100,
        order: 2,
        items: [
          {
            id: 'sub-1',
            name: 'subtitle',
            type: 'subtitle',
            startTime: 0,
            duration: 2,
            trackId: 'subtitle-track-1',
            color: '#333',
            text: 'Hello',
            volume: 0.5, // must not leak onto a subtitle item in the export
          },
        ],
      },
    ],
  } as TimelineState;
}

const MATERIALS: MaterialItem[] = [
  {
    id: 'mat-vid',
    name: 'clip.mp4',
    type: 'video',
    duration: 10,
    url: '/api/storage/files/video/clip.mp4',
    createdAt: new Date(0),
    format: 'mp4',
    size: 1,
  } as MaterialItem,
];

describe('useTimelineExport — complete item passthrough', () => {
  let captured: Blob | null = null;

  beforeEach(() => {
    captured = null;
    notify.showSuccess.mockReset();
    notify.showError.mockReset();
    vi.spyOn(URL, 'createObjectURL').mockImplementation((obj: Blob | MediaSource) => {
      captured = obj as Blob;
      return 'blob:test';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  });

  async function exportJson() {
    const { result } = renderHook(() => useTimelineExport('task-test'));
    await act(async () => {
      await result.current.exportTimelineToJSON(buildTimelineState(), MATERIALS);
    });
    expect(captured).not.toBeNull();
    return JSON.parse(await captured!.text());
  }

  it('keeps audioDetached / transitionIn / transitionOut / cameraMotion / cacheUrl / storageKey / sentenceSegments', async () => {
    const json = await exportJson();
    const item = json.tracks[0].items[0];

    expect(item.audioDetached).toBe(true);
    expect(item.transitionIn).toEqual({ type: 'fade', duration: 0.5 });
    expect(item.transitionOut).toEqual({ type: 'dissolve', duration: 0.75 });
    expect(item.cameraMotion).toEqual(CAMERA);
    expect(item.cacheUrl).toBe('/api/storage/files/cached_materials/v.mp4');
    expect(item.storageKey).toBe('video/cached/v.mp4');
    expect(item.sentenceSegments).toEqual(SENTENCE_SEGMENTS);
  });

  it('still omits volume from a subtitle item', async () => {
    const json = await exportJson();
    const subtitle = json.tracks[1].items[0];

    expect('volume' in subtitle).toBe(false);
    expect(subtitle.text).toBe('Hello');
  });

  it('round-trips all seven fields through TimelineRepository.importFromJSON', async () => {
    const json = await exportJson();
    const repo = new TimelineRepository();
    const file = new File([JSON.stringify(json)], 'timeline-export.json', {
      type: 'application/json',
    });
    const { timelineData } = await repo.importFromJSON(file);
    const item = timelineData.tracks[0].items[0];

    expect(item.audioDetached).toBe(true);
    expect(item.transitionIn).toEqual({ type: 'fade', duration: 0.5 });
    expect(item.transitionOut).toEqual({ type: 'dissolve', duration: 0.75 });
    expect(item.cameraMotion).toEqual(CAMERA);
    expect(item.cacheUrl).toBe('/api/storage/files/cached_materials/v.mp4');
    expect(item.storageKey).toBe('video/cached/v.mp4');
    expect(item.sentenceSegments).toEqual(SENTENCE_SEGMENTS);
  });
});
