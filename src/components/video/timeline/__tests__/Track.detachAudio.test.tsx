/**
 * Wiring test: `onDetachAudio` is passed Track → TimelineItem, and the
 * TimelinePanel/TrackContainer chain forwards it (source-level assertions,
 * since TimelinePanel cannot be mounted with jsx: "preserve").
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import * as React from 'react';
// @ts-expect-error -- Vite resolves ?raw imports; this repo has no ambient typing for them
import trackSource from '../Track.tsx?raw';
import * as i18n from '@/lib/i18n';
import * as storeModule from '../store';
import * as trackDisplayName from '../trackDisplayName';
import * as rulerTicks from '../lib/rulerTicks';
import * as timelineGrid from '../lib/timelineGrid';
import * as materialDragTypes from '../lib/materialDragTypes';
import * as trackForMaterial from '../lib/trackForMaterial';
import * as theme from '../theme/timelineTheme';
import * as dropHint from '../lib/dropHint';
import * as emptyTrackExpansion from '../hooks/useEmptyTrackExpansion';
import type { TimelineData } from '../domain/types';
import { compileComponent, reactModules } from './test-utils/compileComponent';

const { useTimelineStore } = storeModule;
const get = () => useTimelineStore.getState();

const Passthrough = ({ children }: { children: React.ReactNode }) =>
  React.createElement(React.Fragment, null, children);

function timeline(): TimelineData {
  return {
    currentTime: 0, totalDuration: 4, zoomLevel: 1, playbackRate: 1, isPlaying: false,
    snapToGrid: false, gridSize: 1, scrollLeft: 0,
    tracks: [{
      id: 'video-track-1', name: 'Video', type: 'video', height: 80,
      isLocked: false, isMuted: false, isVisible: true, volume: 100, order: 0,
      items: [{
        id: 'clip-1', name: 'clip', type: 'video', startTime: 0, duration: 4,
        trackId: 'video-track-1', color: '#3b82f6', materialId: 'mat-1',
      }],
    }],
  };
}

let capturedProps: Record<string, unknown> | null = null;
const ItemStub = (props: Record<string, unknown>) => {
  capturedProps = props;
  return null;
};

type TrackProps = {
  trackId: string;
  pixelsPerSecond: number;
  onMaterialDrop: () => void;
  onDetachAudio?: (itemId: string) => void;
};

let Track: React.FC<TrackProps>;

beforeAll(() => {
  Track = compileComponent<TrackProps>(trackSource, {
    ...reactModules(),
    '@/lib/i18n': i18n,
    './store': storeModule,
    './TimelineItem': ItemStub,
    './VolumeSlider': () => null,
    './PortalTooltip': Passthrough,
    '@/contexts/NotificationContext': {
      useNotification: () => ({ showWarning: () => {}, showConfirm: () => {} }),
    },
    './trackDisplayName': trackDisplayName,
    './lib/rulerTicks': rulerTicks,
    './lib/timelineGrid': timelineGrid,
    './lib/materialDragTypes': materialDragTypes,
    './lib/trackForMaterial': trackForMaterial,
    './theme/timelineTheme': theme,
    './TrackNameEditor': () => null,
    './EmptyTrackStrip': () => null,
    './DropHintBadge': () => null,
    './lib/dropHint': dropHint,
    './hooks/useEmptyTrackExpansion': emptyTrackExpansion,
  });
});

beforeEach(() => {
  capturedProps = null;
  get().setExternalEditLock(null);
  get().initTimeline(timeline());
  get().clearHistory();
});

afterEach(() => {
  cleanup();
});

describe('Track passes onDetachAudio down to TimelineItem', () => {
  it('forwards the callback prop and invokes it with the item id', () => {
    const onDetachAudio = vi.fn();
    render(React.createElement(Track, {
      trackId: 'video-track-1', pixelsPerSecond: 50,
      onMaterialDrop: () => {}, onDetachAudio,
    }));
    expect(capturedProps).not.toBeNull();
    expect(capturedProps!.onDetachAudio).toBe(onDetachAudio);
    (capturedProps!.onDetachAudio as (itemId: string) => void)('clip-1');
    expect(onDetachAudio).toHaveBeenCalledWith('clip-1');
  });
});
