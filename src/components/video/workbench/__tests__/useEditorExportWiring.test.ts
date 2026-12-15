/**
 * useEditorExportWiring — the top-bar export is the single useVideoExport
 * instance and exports at the ratio the preview shows (spec §3.2, R2, RV-14).
 *
 * The export gate (`hasExportableItem`) now reuses `planVideoExport`, so the
 * button is disabled exactly when the export would answer `nothing-visible`
 * (audio-only, all-hidden tracks, subtitle-only). `missing-materials` stays
 * clickable on purpose: the click shows the actionable "materials deleted"
 * refusal (ME-02).
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { MaterialItem, TimelineItem, TimelineState, Track } from '@/types';
import { getTranslations } from '@/lib/i18n';
import { planVideoExport } from '../../hooks/videoExportItems';
import { collectRenderSpans, hasVisualSpan, indexMaterialsById } from '../../timeline/infrastructure/renderableTimeline';

const exportHook = vi.hoisted(() => ({
  calls: [] as Array<Record<string, unknown>>,
  handleExport: vi.fn(async () => undefined),
  state: { isExporting: false, exportProgress: 0 },
}));

vi.mock('../../hooks/useVideoExport', () => ({
  useVideoExport: (props: Record<string, unknown>) => {
    exportHook.calls.push(props);
    return {
      isExporting: exportHook.state.isExporting,
      exportProgress: exportHook.state.exportProgress,
      exportStartTime: null,
      exportStage: undefined,
      canCancelExport: false,
      handleExport: exportHook.handleExport,
      cancelExport: vi.fn(),
    };
  },
}));
vi.mock('../../components/VideoPlayerPanel/VideoExportProgressModal', () => ({
  default: () => null,
}));
vi.mock('../ExportPreflightSheet', () => ({
  default: () => null,
}));
vi.mock('@/contexts/LocaleContext', () => ({
  useLocale: () => ({ locale: 'zh-CN', t: getTranslations('zh-CN') }),
}));

import { hasExportableItem, useEditorExportWiring } from '../useEditorExportWiring';

const NOTHING_VISIBLE = '时间轴上没有可导出的画面，请先添加视频或图片';
const EMPTY = '时间轴为空，先添加素材';

function material(id: string, type: MaterialItem['type']): MaterialItem {
  return {
    id,
    name: id,
    type,
    format: type === 'image' ? 'png' : 'mp4',
    size: 1,
    url: `/api/storage/files/${type}/${id}`,
    createdAt: new Date(0),
  } as unknown as MaterialItem;
}

const VIDEO_MATERIAL = material('v1', 'video');
const IMAGE_MATERIAL = material('pic', 'image');
const AUDIO_MATERIAL = material('a1', 'audio');
const MATERIALS: MaterialItem[] = [VIDEO_MATERIAL, IMAGE_MATERIAL, AUDIO_MATERIAL];

function item(id: string, patch: Partial<TimelineItem> = {}): TimelineItem {
  return {
    id, name: id, type: 'video', startTime: 0, duration: 2,
    trackId: 'v1', color: '#000', ...patch,
  } as TimelineItem;
}

function track(
  id: string,
  type: Track['type'],
  items: TimelineItem[],
  patch: Partial<Track> = {},
): Track {
  return {
    id, name: id, type, height: 60, isLocked: false, isMuted: false, isVisible: true,
    volume: 100, items, order: 0, ...patch,
  } as Track;
}

function stateOf(tracks: Track[]): TimelineState {
  return {
    currentTime: 0, totalDuration: 10, zoomLevel: 1, selectedItems: [],
    playbackRate: 1, isPlaying: false, snapToGrid: false, gridSize: 1, scrollLeft: 0,
    tracks,
  } as unknown as TimelineState;
}

/** A genuinely exportable timeline: one visible video clip with its material. */
function timeline(itemCount: number): TimelineState {
  return stateOf([track('v1', 'video',
    Array.from({ length: itemCount }, (_, index) =>
      item(`i${index}`, { materialId: 'v1', startTime: index * 2, duration: 2 })))]);
}

function wiring(
  aspectRatioId: string,
  timelineState: TimelineState | null = timeline(1),
  materials: MaterialItem[] = MATERIALS,
) {
  return renderHook(() => useEditorExportWiring({
    taskId: 'task-1', projectId: 'p1', timelineState, materials, aspectRatioId,
  }));
}

const audioOnlyTrack = track('a1', 'audio', [
  item('a0', { type: 'audio', materialId: 'a1', startTime: 0, duration: 2 }),
]);
const hiddenVideoTrack = track('v1', 'video', [
  item('v0', { materialId: 'v1', startTime: 0, duration: 2 }),
], { isVisible: false });
const mutedAudioTrack = track('a1', 'audio', [
  item('a0', { type: 'audio', materialId: 'a1', startTime: 0, duration: 2 }),
], { isMuted: true });
const subtitleOnlyTrack = track('s1', 'subtitle', [
  item('s0', { type: 'subtitle', text: '字幕', startTime: 0, duration: 2 }),
]);
const imageTrack = track('i1', 'video', [
  item('img0', { materialId: 'pic', originalMaterialType: 'image', startTime: 0, duration: 2 }),
]);
const missingMaterialTrack = track('v1', 'video', [
  item('deleted', { materialId: 'gone', startTime: 0, duration: 2 }),
]);

beforeEach(() => {
  exportHook.calls.length = 0;
  exportHook.handleExport.mockClear();
  exportHook.state = { isExporting: false, exportProgress: 0 };
});

describe('useEditorExportWiring', () => {
  it('export_uses_selected_aspect_ratio', () => {
    wiring('9:16');
    expect(exportHook.calls[exportHook.calls.length - 1]).toMatchObject({
      aspectRatio: '9:16', taskId: 'task-1', projectId: 'p1',
    });
  });

  it('passes_the_empty_timeline_fallback_before_a_timeline_loads', () => {
    wiring('16:9', null);
    expect(exportHook.calls[exportHook.calls.length - 1]?.timelineState).toMatchObject({ tracks: [], totalDuration: 0 });
  });

  it('handle_export_runs_the_single_export_hook', async () => {
    const { result } = wiring('16:9');
    await act(async () => { await result.current.handleExport(); });
    expect(exportHook.handleExport).toHaveBeenCalledTimes(1);
  });

  it('export_disabled_with_reason_when_timeline_empty', () => {
    const { result } = wiring('16:9', timeline(0));
    expect(result.current.exportState.canExport).toBe(false);
    expect(result.current.exportState.disabledReason).toBe(EMPTY);
  });

  it('no_disabled_reason_while_exporting', () => {
    exportHook.state = { isExporting: true, exportProgress: 42 };
    const { result } = wiring('16:9', timeline(0));
    expect(result.current.exportState).toMatchObject({
      isExporting: true, progress: 42, disabledReason: undefined,
    });
  });

  it('exportable_timeline_has_no_disabled_reason', () => {
    const { result } = wiring('16:9');
    expect(result.current.exportState).toMatchObject({ canExport: true, disabledReason: undefined });
  });

  it('audio_only_timeline_disables_export_with_nothing_visible_reason', () => {
    const { result } = wiring('16:9', stateOf([audioOnlyTrack]));
    expect(result.current.exportState.canExport).toBe(false);
    expect(result.current.exportState.disabledReason).toBe(NOTHING_VISIBLE);
  });

  it('hidden_video_track_plus_audio_disables_export', () => {
    const { result } = wiring('16:9', stateOf([hiddenVideoTrack, audioOnlyTrack]));
    expect(result.current.exportState.canExport).toBe(false);
    expect(result.current.exportState.disabledReason).toBe(NOTHING_VISIBLE);
  });

  it('muted_audio_only_timeline_disables_export', () => {
    const { result } = wiring('16:9', stateOf([mutedAudioTrack]));
    expect(result.current.exportState.canExport).toBe(false);
    expect(result.current.exportState.disabledReason).toBe(NOTHING_VISIBLE);
  });

  it('subtitle_only_timeline_disables_export', () => {
    const { result } = wiring('16:9', stateOf([subtitleOnlyTrack]));
    expect(result.current.exportState.canExport).toBe(false);
    expect(result.current.exportState.disabledReason).toBe(NOTHING_VISIBLE);
  });

  it('image_track_plus_audio_stays_exportable', () => {
    const { result } = wiring('16:9', stateOf([imageTrack, audioOnlyTrack]));
    expect(result.current.exportState).toMatchObject({ canExport: true, disabledReason: undefined });
  });

  it('missing_material_timeline_stays_clickable_for_the_actionable_refusal', () => {
    const { result } = wiring('16:9', stateOf([missingMaterialTrack]));
    expect(result.current.exportState).toMatchObject({ canExport: true, disabledReason: undefined });
  });

  it('gate_matches_plan_and_hasVisualSpan_across_timelines', () => {
    const cases: Array<{ name: string; tracks: Track[]; expectedGate: boolean }> = [
      { name: 'empty', tracks: [], expectedGate: false },
      { name: 'video', tracks: timeline(1).tracks, expectedGate: true },
      { name: 'image+audio', tracks: [imageTrack, audioOnlyTrack], expectedGate: true },
      { name: 'audio-only', tracks: [audioOnlyTrack], expectedGate: false },
      { name: 'audio+hidden-video', tracks: [hiddenVideoTrack, audioOnlyTrack], expectedGate: false },
      { name: 'muted-audio', tracks: [mutedAudioTrack], expectedGate: false },
      { name: 'subtitle-only', tracks: [subtitleOnlyTrack], expectedGate: false },
      // Intentional exception (ME-02): missing materials keep the button clickable
      // so the click shows the actionable "materials deleted" refusal.
      { name: 'missing-material', tracks: [missingMaterialTrack], expectedGate: true },
    ];
    for (const { name, tracks, expectedGate } of cases) {
      const timelineState = stateOf(tracks);
      const materialsById = indexMaterialsById(MATERIALS);
      const plan = planVideoExport(tracks, materialsById);
      expect(hasExportableItem(timelineState, MATERIALS), name).toBe(expectedGate);
      expect(hasExportableItem(timelineState, MATERIALS), name).toBe(plan.status !== 'nothing-visible');
      if (name !== 'missing-material') {
        expect(hasVisualSpan(collectRenderSpans(tracks, materialsById)), name).toBe(expectedGate);
      } else {
        expect(hasVisualSpan(collectRenderSpans(tracks, materialsById)), name).toBe(false);
      }
    }
  });
});
