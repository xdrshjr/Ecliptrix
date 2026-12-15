/**
 * Export failure wording (EX3-08, T21).
 *
 * A failed composition names the clips that failed, in the user's language;
 * the backend's English `error_summary` and suggestions stay in the log.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { ApiError, TimeoutError } from '@/lib/api/http-client';
import { getTranslations } from '@/lib/i18n';

const api = vi.hoisted(() => ({
  composeVideo: vi.fn(),
  pollCompositionStatus: vi.fn(),
  triggerDownload: vi.fn(),
  cancelComposition: vi.fn(),
}));
vi.mock('@/lib/api/videoComposition', () => ({ videoCompositionAPI: api }));

const notify = vi.hoisted(() => ({
  showError: vi.fn(), showWarning: vi.fn(), showInfo: vi.fn(), showSuccess: vi.fn(),
}));
vi.mock('@/contexts/NotificationContext', () => ({ useNotification: () => notify }));

vi.mock('@/contexts/LocaleContext', async () => {
  const { exportTranslations } = await import('./useVideoExport.fixtures');
  return { useLocale: () => ({ locale: 'en', t: exportTranslations }) };
});

import { useVideoExport } from '../useVideoExport';
import { describeExportFailure } from '../exportFailureMessage';
import {
  deferred, exportTranslations, pollUntilAborted, singleClipTimeline, videoMaterial,
} from './useVideoExport.fixtures';

type RealCompositionModule = typeof import('@/lib/api/videoComposition');

async function compositionFailure(details: Record<string, unknown>): Promise<Error> {
  const { CompositionFailedError } = await vi.importActual<RealCompositionModule>(
    '@/lib/api/videoComposition',
  );
  return new CompositionFailedError(
    'Composition failed: 1 out of 3 videos could not be resolved to a local file',
    details,
  );
}

let taskSequence = 0;

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  taskSequence += 1;
  api.composeVideo.mockResolvedValue({ success: true, composition_id: 'comp-1', status: 'processing' });
  api.triggerDownload.mockResolvedValue(undefined);
});

async function exportRejectedWith(error: unknown) {
  api.pollCompositionStatus.mockRejectedValueOnce(error);
  const { result } = renderHook(() => useVideoExport({
    timelineState: singleClipTimeline('mv'),
    materials: [videoMaterial('mv')],
    taskId: `task-${taskSequence}`,
    aspectRatio: '16:9',
  }));
  await act(async () => {
    await result.current.handleExport();
  });
}

describe('useVideoExport failure messages', () => {
  it('names clips whose material is not local', async () => {
    await exportRejectedWith(await compositionFailure({
      composition_stage: 'media_resolution',
      failed_videos: [{ video_name: 'intro.mp4', stage: 'media_resolution' }],
    }));

    expect(notify.showError.mock.calls).toEqual([['1 not local: intro.mp4', 15000]]);
  });

  it('never shows the backend English summary', async () => {
    await exportRejectedWith(await compositionFailure({
      composition_stage: 'video_normalization',
      error_summary: '2 out of 3 videos failed to normalize after 3 retry attempts',
      recovery_suggestions: ['Check if the downloaded video files are corrupted'],
      failed_videos: [{ video_name: 'a.mp4' }, { video_name: 'b.mp4' }],
    }));

    expect(notify.showError.mock.calls).toEqual([['2 unprocessable: a.mp4, b.mp4', 15000]]);
  });

  it('keeps the timeout notice apart from a failure that mentions a timeout', async () => {
    const stalled = Object.assign(new Error('Composition polling timeout'), {
      name: 'TimeoutError',
      code: 'COMPOSITION_STALLED',
    });

    await exportRejectedWith(stalled);

    expect(notify.showError.mock.calls).toEqual([['timeout', 10000]]);
  });

  it('a status request timeout is not reported as ten minutes without progress', async () => {
    // http-client names its 30 s request timeout `TimeoutError` as well.
    await exportRejectedWith(new TimeoutError('Request timed out after 30000ms'));

    expect(notify.showError.mock.calls).toEqual([['failed', 15000]]);
  });
});


describe('useVideoExport failure-path notices', () => {
  it('keeps collected warnings and degradations when the poll ends in a composition failure', async () => {
    api.pollCompositionStatus.mockImplementationOnce(async (_id: string, onProgress: (s: unknown) => void) => {
      onProgress({
        progress: 0.5,
        status: 'processing',
        warnings: ['clip A: 3D motion rendered as 2D'],
        degradations: [{
          kind: 'image_overlay', item_ids: ['img-2'], item_names: ['cover.png'],
          reason: 'remote image is not available locally',
        }],
      });
      throw await compositionFailure({ composition_stage: 'finalization' });
    });

    await exportRejectedWith(await compositionFailure({ composition_stage: 'finalization' }));

    expect(notify.showWarning.mock.calls).toEqual([
      ['warnings (failed)\nclip A: 3D motion rendered as 2D', 12000],
      ['Some content is missing (failed):\nImages not rendered: cover.png', 15000],
    ]);
  });

  it('keeps collected warnings when the poll stalls and times out', async () => {
    const stalled = Object.assign(new Error('Composition polling timeout'), {
      name: 'TimeoutError',
      code: 'COMPOSITION_STALLED',
    });
    api.pollCompositionStatus.mockImplementationOnce(async (_id: string, onProgress: (s: unknown) => void) => {
      onProgress({ progress: 0.5, status: 'processing', warnings: ['clip A: 3D motion rendered as 2D'] });
      throw stalled;
    });

    await exportRejectedWith(stalled);

    expect(notify.showWarning.mock.calls).toEqual([
      ['warnings (failed)\nclip A: 3D motion rendered as 2D', 12000],
    ]);
    expect(notify.showError.mock.calls).toEqual([['timeout', 10000]]);
  });

  it('keeps collected warnings when the status channel gives up', async () => {
    api.pollCompositionStatus.mockImplementationOnce(async (_id: string, onProgress: (s: unknown) => void) => {
      onProgress({ progress: 0.5, status: 'processing', warnings: ['clip A: 3D motion rendered as 2D'] });
      throw new Error('status request failed three times');
    });

    await exportRejectedWith(new Error('status request failed three times'));

    expect(notify.showWarning.mock.calls).toEqual([
      ['warnings (failed)\nclip A: 3D motion rendered as 2D', 12000],
    ]);
    expect(notify.showError.mock.calls).toEqual([['failed', 15000]]);
  });

  it('keeps collected warnings when the user cancels', async () => {
    const started = deferred<void>();
    api.pollCompositionStatus.mockImplementationOnce(
      (_id: string, onProgress: (s: unknown) => void, options?: { signal?: AbortSignal }) => {
        onProgress({ progress: 0.4, status: 'processing', warnings: ['clip A: 3D motion rendered as 2D'] });
        started.resolve();
        return pollUntilAborted(options?.signal) as Promise<void>;
      },
    );
    const { result } = renderHook(() => useVideoExport({
      timelineState: singleClipTimeline('mv'),
      materials: [videoMaterial('mv')],
      taskId: `task-cancel-${taskSequence}`,
      aspectRatio: '16:9',
    }));
    let run: Promise<void> = Promise.resolve();
    await act(async () => {
      run = result.current.handleExport();
      await started.promise;
    });
    await act(async () => {
      await result.current.cancelExport();
      await run;
    });

    expect(notify.showWarning.mock.calls).toEqual([
      ['warnings (failed)\nclip A: 3D motion rendered as 2D', 12000],
    ]);
    expect(notify.showInfo.mock.calls).toEqual([['cancelled']]);
  });

  it('shows the backend reason when the compose request is rejected with success=false', async () => {
    api.composeVideo.mockResolvedValueOnce({
      success: false,
      message: "Composition request rejected: item url 'ftp://x' uses disallowed scheme 'ftp:'",
      status: 'failed',
    });

    await exportRejectedWith(new Error('unused'));

    expect(notify.showError.mock.calls).toEqual([[
      "Composition request rejected: item url 'ftp://x' uses disallowed scheme 'ftp:'", 15000,
    ]]);
  });

  it('shows the backend reason for a 4xx ApiError from the compose call', async () => {
    api.composeVideo.mockRejectedValueOnce(new ApiError(422, 'COVER_EXPORT_FAILED', '封面尚未通过导出校验'));

    await exportRejectedWith(new Error('unused'));

    expect(notify.showError.mock.calls).toEqual([['封面尚未通过导出校验', 15000]]);
  });

  it('still hides a 5xx ApiError behind the generic message', async () => {
    api.composeVideo.mockRejectedValueOnce(new ApiError(500, 'HTTP_500', 'Internal Server Error'));

    await exportRejectedWith(new Error('unused'));

    expect(notify.showError.mock.calls).toEqual([['failed', 15000]]);
  });
});

describe('describeExportFailure', () => {
  it('a cancelled composition is not an error', async () => {
    const cancelled = await compositionFailure({ composition_stage: 'cancelled' });

    expect(describeExportFailure(cancelled, exportTranslations, 'en')).toBeNull();
  });

  it('a stage without named clips reads as a rendering failure', async () => {
    const failure = await compositionFailure({ composition_stage: 'finalization' });

    expect(describeExportFailure(failure, exportTranslations, 'en')).toBe('render failed');
  });

  it('a plain error never leaks its English message', () => {
    const message = describeExportFailure(
      new Error('Invalid composition request: total_duration must be a positive number'),
      exportTranslations,
      'en',
    );

    expect(message).toBe('failed');
  });

  it('lists names with the Chinese separator in zh-CN', async () => {
    const zh = getTranslations('zh-CN');
    const failure = await compositionFailure({
      composition_stage: 'media_resolution',
      failed_videos: [{ video_name: '片头.mp4' }, { video_name: '结尾.mp4' }],
    });

    expect(describeExportFailure(failure, zh, 'zh-CN')).toBe(
      zh.videoExport.failedStageMediaResolution
        .replace('{count}', '2')
        .replace('{names}', '片头.mp4、结尾.mp4'),
    );
  });
});
