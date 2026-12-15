/**
 * 音画分离入口：TimelineItem 右键菜单出现「分离音频 / Detach audio」，点击后
 * 通过 onDetachAudio 回调触发 detachAudioAction，生成独立音频条目并记录历史。
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import * as React from 'react';
// @ts-expect-error -- Vite resolves ?raw imports; this repo has no ambient typing for them
import itemSource from '../TimelineItem.tsx?raw';
import { getTranslations } from '@/lib/i18n';
import * as storeModule from '../store';
import * as updateItemFields from '../store/actions/updateItemFields';
import * as sentenceWindow from '../lib/sentenceWindow';
import * as timeFormat from '../timeFormat';
import * as zoomLevelModule from '../domain/value-objects/ZoomLevel';
import * as dragMachine from '../domain/machines/dragMachine';
import * as selectPlaybackUrl from '../../lib/selectPlaybackUrl';
import * as itemStyles from '../timelineItemStyles';
import * as segmentLinksContext from '../../lib/segments/SegmentLinksContext';
import * as presetLabels from '../../components/CameraMotionModal/presetLabels';
import * as eligibility from '../../playback/camera/eligibility';
import * as audioClipDisplayPref from '../audioClipDisplayPref';
import type { TimelineData, TimelineItemData } from '../domain/types';
import { compileComponent, localeContextModule, reactModules } from './test-utils/compileComponent';

type ItemProps = {
  item: TimelineItemData;
  pixelsPerSecond: number;
  trackHeight: number;
  onDetachAudio?: (itemId: string) => void;
};

const { useTimelineStore } = storeModule;
const Nothing = () => null;

/** Stub for the named ClipContextMenu export: renders each action as a button. */
function ClipContextMenuStub(options: {
  x: number;
  y: number;
  onClose: () => void;
  actions: { label: string; run: () => void; disabled?: boolean }[];
}) {
  return React.createElement(
    'div',
    { role: 'menu' },
    options.actions.map(action =>
      React.createElement(
        'button',
        {
          key: action.label,
          type: 'button',
          role: 'menuitem',
          disabled: action.disabled,
          onClick: () => { options.onClose(); action.run(); },
        },
        action.label,
      ),
    ),
  );
}

const clip: TimelineItemData = {
  id: 'clip-1',
  name: 'clip',
  type: 'video',
  startTime: 0,
  duration: 4,
  trackId: 'video-track-1',
  color: '#3b82f6',
  materialId: 'mat-1',
};

function timeline(): TimelineData {
  return {
    currentTime: 0, totalDuration: 4, zoomLevel: 1, playbackRate: 1, isPlaying: false,
    snapToGrid: false, gridSize: 1, scrollLeft: 0,
    tracks: [{
      id: 'video-track-1', name: 'Video 1', type: 'video', height: 80,
      isLocked: false, isMuted: false, isVisible: true, volume: 100, order: 0,
      items: [clip],
    }],
  };
}

let TimelineItem: React.FC<ItemProps>;

beforeAll(() => {
  TimelineItem = compileComponent<ItemProps>(itemSource, {
    ...reactModules(),
    ...localeContextModule(),
    '@/contexts/NotificationContext': {
      useNotification: () => ({ showInfo: () => {}, showWarning: () => {} }),
    },
    './store': storeModule,
    './store/actions/updateItemFields': updateItemFields,
    './SentenceSegmentBar': Nothing,
    './lib/sentenceWindow': sentenceWindow,
    './AudioWaveformCanvas': Nothing,
    './SentenceHitLayer': Nothing,
    './audioClipDisplayPref': audioClipDisplayPref,
    './timeFormat': timeFormat,
    './domain/value-objects/ZoomLevel': zoomLevelModule,
    './domain/machines/dragMachine': dragMachine,
    '../lib/filmstrip/filmstripCache': {
      filmstripCache: { framesFor: () => [], ensure: () => Promise.resolve() },
    },
    '../lib/selectPlaybackUrl': selectPlaybackUrl,
    './timelineItemStyles': itemStyles,
    '../components/CameraMotionModal/presetLabels': presetLabels,
    '../playback/camera/eligibility': eligibility,
    './TimelineItemFilmstrip': Nothing,
    './TimelineItemDownloadOverlay': Nothing,
    './ClipContextMenu': { ClipContextMenu: ClipContextMenuStub },
    './ClipTransitionBadge': Nothing,
    '../lib/segments/SegmentLinksContext': segmentLinksContext,
  });
});

beforeEach(() => {
  useTimelineStore.getState().initTimeline(timeline());
  useTimelineStore.getState().clearHistory();
});

afterEach(() => {
  cleanup();
});

describe('TimelineItem detach-audio context menu entry', () => {
  it('shows the detach audio menu item and calls onDetachAudio with the item id', () => {
    const onDetachAudio = (itemId: string) => { calls.push(itemId); };
    const calls: string[] = [];
    const { container } = render(React.createElement(TimelineItem, {
      item: clip, pixelsPerSecond: 50, trackHeight: 80, onDetachAudio,
    }));
    fireEvent.contextMenu(container.querySelector('[data-clip-id="clip-1"]')!);

    const label = getTranslations('en').effects.labels.detach;
    const button = screen.getByRole('menuitem', { name: label });
    expect(button).toBeTruthy();
    fireEvent.click(button);
    expect(calls).toEqual(['clip-1']);
  });

  it('wired to the real detachAudioAction, clicking creates an audio item and a DETACH_AUDIO history entry', () => {
    const { container } = render(React.createElement(TimelineItem, {
      item: clip, pixelsPerSecond: 50, trackHeight: 80,
      onDetachAudio: (itemId) => {
        storeModule.detachAudioAction(
          () => useTimelineStore.getState(), itemId, { type: 'video', hasAudio: true },
        );
      },
    }));
    fireEvent.contextMenu(container.querySelector('[data-clip-id="clip-1"]')!);
    fireEvent.click(screen.getByRole('menuitem', { name: getTranslations('en').effects.labels.detach }));

    const state = useTimelineStore.getState();
    const audioTrack = state.tracks.find(t => t.type === 'audio');
    expect(audioTrack).toBeDefined();
    expect(audioTrack!.items.some(i => i.type === 'audio')).toBe(true);
    const video = state.tracks.find(t => t.id === 'video-track-1')!.items.find(i => i.id === 'clip-1')!;
    expect(video.audioDetached).toBe(true);
    const history = state._historyService.getHistory();
    expect(history[history.length - 1].type).toBe('DETACH_AUDIO');
  });

  it('omits the detach entry when onDetachAudio is not supplied', () => {
    const { container } = render(React.createElement(TimelineItem, { item: clip, pixelsPerSecond: 50, trackHeight: 80 }));
    fireEvent.contextMenu(container.querySelector('[data-clip-id="clip-1"]')!);
    expect(screen.queryByRole('menuitem', { name: getTranslations('en').effects.labels.detach })).toBeNull();
  });
});
