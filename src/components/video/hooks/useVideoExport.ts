import { useCallback, useMemo, useSyncExternalStore } from 'react';
import type { CanvasFit, MaterialItem, TimelineState } from '@/types';
import type { ExportAdvisory } from './exportAdvisories';
import { useNotification } from '@/contexts/NotificationContext';
import { useLocale } from '@/contexts/LocaleContext';
import type {
  CompositionDegradation,
  CompositionStage,
  VideoCompositionRequest,
  VideoCompositionResponse,
} from '@/lib/api/videoComposition';
import { videoCoverV2 } from '@/lib/api/videoCoverV2';
import type { SupportedLocale, Translations } from '@/lib/i18n';
import { VideoEditingLogger } from '../utils/logger';
import { indexMaterialsById } from '../timeline/infrastructure/renderableTimeline';
import {
  formatDegradationMessage,
  formatNameList,
  mergeDegradations,
} from './exportDegradations';
import {
  CompositionRequestRejectedError,
  describeExportFailure,
  isExportTimeout,
} from './exportFailureMessage';
import { rememberLastCompositionId } from '@/lib/api/agentVision';
import {
  beginExportSession,
  endExportSession,
  exportSessionKey,
  getExportOutcome,
  getExportSession,
  recordExportOutcome,
  subscribeExportSessions,
  updateExportSession,
  type ExportOutcomeRecord,
  type ExportSession,
  type ExportSessionPatch,
} from './exportSessionStore';
import {
  BLACK_TAIL_NOTICE_SECONDS,
  buildExportCompositionItems,
  planVideoExport,
  type VideoExportPlan,
  validateCoverExport,
  type CoverExportCheck,
} from './videoExportItems';

type CompositionApi = (typeof import('@/lib/api/videoComposition'))['videoCompositionAPI'];
type Notify = (message: string, durationMs?: number) => void;

/** Progress once the composition is done and the file downloads; no cancel from here on. */
const DOWNLOAD_PROGRESS = 95;
/** How long the finished tick stays on screen after the download. */
const SUCCESS_TICK_MS = 2000;

interface UseVideoExportReturn {
  isExporting: boolean;
  exportProgress: number;
  exportStartTime: number | null;
  /** Backend stage of the running composition, when the backend reports one. */
  exportStage?: CompositionStage;
  /** Whether cancelling can still stop the export (it cannot once the file downloads). */
  canCancelExport: boolean;
  /** Last failed / cancelled export of this project, shown in the task centre. */
  lastExportOutcome?: ExportOutcomeRecord;
  /** `skipAdvisories`: the user already saw the pre-export notes ("仍然导出"). */
  handleExport: (options?: ExportRequestOptions) => Promise<void>;
  cancelExport: () => Promise<void>;
}

export interface ExportRequestOptions {
  skipAdvisories?: boolean;
  confirmedHiddenCoverDigest?: string;
  reviewedCoverDigest?: string;
}

/** Non-blocking pre-export notes (R2 §3.11), consulted after the plan is ready. */
export interface ExportPreflight {
  collect(blackTailSeconds: number): ExportAdvisory[];
  /** Shows the notes; the export does not start until the user confirms. */
  onAdvisories(advisories: ExportAdvisory[]): void;
  onCoverCheck?(check: CoverExportCheck, snapshotDigest?: string): void;
}

interface UseVideoExportProps {
  timelineState: TimelineState;
  materials?: MaterialItem[];
  taskId?: string;
  /** Scopes the export session to one project of the task (RV3-07). */
  projectId?: string;
  aspectRatio?: string; // Add aspect ratio support (e.g., "16:9", "9:16", "4:3", "1:1", "21:9")
  /** Picture fit of video layers (R2 §3.9); 'contain' sends nothing (I-1). */
  fitMode?: CanvasFit;
  preflight?: ExportPreflight;
}

interface PollOutcome {
  warnings: string[];
  degradations: CompositionDegradation[];
}

type ExportOutcome = 'downloaded' | 'download-failed' | 'cancelled' | 'failed';

interface ExportReporter {
  logger: VideoEditingLogger;
  showError: Notify;
  showInfo: Notify;
  t: Translations;
  locale?: SupportedLocale;
  /** Records the terminal result the task centre's recent list shows. */
  recordOutcome: (outcome: ExportOutcomeRecord) => void;
}

/** One export run: everything it needs, bound to the session it began. */
interface ExportRun {
  buildRequest: () => VideoCompositionRequest;
  controller: AbortController;
  /** Writes into this run's own session only. */
  update: (patch: ExportSessionPatch) => void;
  report: ExportReporter;
  reportNotices: (outcome: PollOutcome, succeeded: boolean) => void;
  /**
   * Owning project, so a finished export can be handed to the agent
   * (`rememberLastCompositionId`). The agent has no export tool of its own:
   * this is the only place a composition id becomes known (spec §4.4 P1-1).
   */
  projectId?: string;
}

const exportFileName = () =>
  `video_export_${new Date().toISOString().replace(/[:.]/g, '-')}.mp4`;

async function loadCompositionApi(): Promise<CompositionApi> {
  return (await import('@/lib/api/videoComposition')).videoCompositionAPI;
}

function isCancellable(session: ExportSession | undefined): session is ExportSession {
  return session?.status === 'running'
    && session.progress < DOWNLOAD_PROGRESS
    && !session.controller.signal.aborted;
}

/** Why a timeline cannot be exported, in the user's language. */
function refusalMessage(
  plan: Exclude<VideoExportPlan, { status: 'ready' }>,
  t: Translations,
  locale?: SupportedLocale,
): string {
  if (plan.status === 'nothing-visible') return t.videoExport.nothingVisibleToExport;
  return t.videoExport.missingMaterials
    .replace('{count}', String(plan.clips.length))
    .replace('{names}', formatNameList(plan.clips.map((clip) => clip.name), t, locale));
}

function buildCompositionRequest(
  tracks: TimelineState['tracks'],
  materialsById: ReadonlyMap<string, MaterialItem>,
  renderEnd: number,
  taskId: string,
  aspectRatio?: string,
  fitMode?: CanvasFit,
): VideoCompositionRequest {
  const items = buildExportCompositionItems(tracks, materialsById);
  return {
    task_id: `export_${taskId}_${Date.now()}`,
    aspect_ratio: aspectRatio,
    // Omitted for 'contain': the backend default, and the request of an old
    // project stays byte-identical.
    ...(fitMode && fitMode !== 'contain' ? { fit_mode: fitMode } : {}),
    video_items: items.videoItems,
    audio_items: items.audioItems,
    subtitle_items: items.subtitleItems,
    image_items: items.imageItems,
    // The render end, not the sum of clip lengths: overlapping tracks and gaps
    // keep their real timing, and the preview ends at the same second (S5).
    total_duration: renderEnd,
    // Without an aspect ratio the backend needs an explicit resolution.
    ...(aspectRatio ? {} : { output_resolution: { width: 1920, height: 1080 } }),
    output_fps: 30,
    output_format: 'mp4',
  };
}

/**
 * Poll until the composition finishes, collecting into `notices` the warnings
 * that only the status channel carries: camera-motion degrade warnings and the
 * content that did not make it into the video (S7). Both repeat on every poll,
 * so they are de-duplicated here. The caller owns `notices` and reports it in
 * a `finally`, so a rejected poll (failed / stalled / cancelled) keeps them.
 */
async function pollUntilComposed(
  api: CompositionApi,
  compositionId: string,
  run: ExportRun,
  notices: PollOutcome,
): Promise<void> {
  await api.pollCompositionStatus(compositionId, (status) => {
    run.update({
      progress: Math.max(30, Math.min(DOWNLOAD_PROGRESS, 30 + status.progress * 65)),
      stage: status.stage,
    });
    (status.warnings ?? []).forEach((warning) => {
      if (warning && !notices.warnings.includes(warning)) notices.warnings.push(warning);
    });
    notices.degradations = mergeDegradations(notices.degradations, status.degradations);
  }, { signal: run.controller.signal });
}

/** One download attempt (EXO-14): a failure is reported, never shown as a finished export. */
async function downloadComposedVideo(
  api: CompositionApi,
  compositionId: string,
  taskId: string,
  { logger, showError, t }: ExportReporter,
): Promise<boolean> {
  try {
    await api.triggerDownload(compositionId, taskId, exportFileName());
    return true;
  } catch (error) {
    logger.error('成片下载失败', { compositionId, error: String(error) });
    showError(t.videoExport.exportCompletedButDownloadFailed, 10000);
    return false;
  }
}

/** Asks the backend to stop; a failed request is logged and the client stops regardless. */
async function requestBackendCancel(
  api: CompositionApi,
  compositionId: string,
  logger: VideoEditingLogger,
): Promise<void> {
  try {
    await api.cancelComposition(compositionId);
  } catch (error) {
    logger.error('取消导出请求失败', { compositionId, error: String(error) });
  }
}

function reportCancelled(report: ExportReporter): ExportOutcome {
  report.logger.info('导出已取消');
  report.showInfo(report.t.videoExport.exportCancelled);
  report.recordOutcome({
    status: 'cancelled',
    error: report.t.videoExport.exportCancelled,
    finishedAt: Date.now(),
  });
  return 'cancelled';
}

function reportExportFailure(error: unknown, run: ExportRun): ExportOutcome {
  if (run.controller.signal.aborted) return reportCancelled(run.report);
  const { logger, showError, t, locale } = run.report;
  logger.error('导出失败', error instanceof Error ? error : { error: String(error) });
  // Backend text stays in the log above; the user reads a localized sentence
  // (the one exception is a rejected compose request; see
  // `CompositionRequestRejectedError`).
  const message = describeExportFailure(error, t, locale);
  if (message === null) return reportCancelled(run.report);
  run.report.recordOutcome({ status: 'failed', error: message, finishedAt: Date.now() });
  showError(message, isExportTimeout(error) ? 10000 : 15000);
  return 'failed';
}

/** 4xx from the compose call (rejected request), not 5xx / network / timeout. */
function isRejectedComposeCall(error: unknown): boolean {
  if (!(error instanceof Error) || error.name !== 'ApiError') return false;
  const status = (error as Error & { status?: unknown }).status;
  return status === 400 || status === 422;
}

/**
 * Starts a composition. Both ways the backend refuses the request — a 4xx
 * `ApiError` and a 200 `{ success: false, message }` — carry a reason the
 * user can act on, so both are wrapped in `CompositionRequestRejectedError`.
 * Everything else (local validation, 5xx, network, timeout) is rethrown
 * untouched and still shows the generic localized message.
 */
async function startComposition(
  api: CompositionApi,
  request: VideoCompositionRequest,
): Promise<VideoCompositionResponse & { composition_id: string }> {
  let response: VideoCompositionResponse;
  try {
    response = await api.composeVideo(request);
  } catch (error) {
    if (isRejectedComposeCall(error)) {
      throw new CompositionRequestRejectedError((error as Error).message);
    }
    throw error;
  }
  const compositionId = response.composition_id;
  if (!response.success || !compositionId) {
    throw new CompositionRequestRejectedError(response.message || '');
  }
  return { ...response, composition_id: compositionId };
}

async function runComposition(run: ExportRun): Promise<ExportOutcome> {
  try {
    const api = await loadCompositionApi();
    if (run.controller.signal.aborted) return reportCancelled(run.report);
    const request = run.buildRequest();
    run.update({ progress: 20 });
    const response = await startComposition(api, request);
    const compositionId = response.composition_id;
    run.update({ progress: 30, compositionId });
    if (run.controller.signal.aborted) {
      // Cancelled while the request was starting: stop what it started.
      await requestBackendCancel(api, compositionId, run.report.logger);
      return reportCancelled(run.report);
    }
    // Not tied to this component's lifetime on purpose: leaving the editor
    // mid-export must still deliver the file, the backend keeps rendering.
    if (response.status !== 'completed') {
      const notices: PollOutcome = { warnings: [], degradations: [] };
      let succeeded = false;
      try {
        await pollUntilComposed(api, compositionId, run, notices);
        succeeded = true;
      } finally {
        run.reportNotices(notices, succeeded);
      }
      run.update({ progress: DOWNLOAD_PROGRESS });
    }
    // The agent cannot learn a composition id any other way, so hand it over
    // here — but only once the composition really reached `completed`.
    // Recording it when the request merely started would let a failed or
    // cancelled export overwrite the last good id, and `inspect_export` would
    // then probe a composition that never existed (spec §4.4 rule 1).
    rememberLastCompositionId(run.projectId, compositionId);
    const downloaded = await downloadComposedVideo(api, compositionId, request.task_id, run.report);
    return downloaded ? 'downloaded' : 'download-failed';
  } catch (error) {
    return reportExportFailure(error, run);
  }
}

/**
 * 可复用的视频导出hook
 * 提供视频导出功能，包括状态管理和进度跟踪。导出状态存放在按
 * `taskId:projectId` 隔离的会话存储中，编辑器卸载后导出继续、重新挂载后恢复（EXO-14）。
 */
export const useVideoExport = ({
  timelineState,
  materials,
  taskId = 'video_export',
  projectId,
  aspectRatio,
  fitMode,
  preflight,
}: UseVideoExportProps): UseVideoExportReturn => {
  const { showError, showWarning, showInfo } = useNotification();
  const { t, locale } = useLocale();
  const sessionKey = exportSessionKey(taskId, projectId);
  const session = useSyncExternalStore(
    subscribeExportSessions,
    () => getExportSession(sessionKey),
    () => undefined,
  );
  const lastExportOutcome = useSyncExternalStore(
    subscribeExportSessions,
    () => getExportOutcome(sessionKey),
    () => undefined,
  );
  // Memoized on taskId — stable across renders, safe in useCallback deps.
  const logger = useMemo(
    () => new VideoEditingLogger({ component: 'useVideoExport', taskId }),
    [taskId]
  );

  const reportCompositionNotices = useCallback((outcome: PollOutcome, succeeded: boolean) => {
    if (outcome.warnings.length > 0) {
      // A succeeded export warns as a notice; a failed/cancelled one uses a
      // neutral title so "Export finished, but..." is never shown as a lie.
      logger.warn('合成过程产生降级告警', { warnings: outcome.warnings });
      const title = succeeded
        ? t.videoExport.compositionWarningsTitle
        : t.videoExport.compositionWarningsTitleFailed;
      showWarning([title, ...outcome.warnings].join('\n'), 12000);
    }
    const degradationMessage = formatDegradationMessage(
      outcome.degradations,
      t,
      locale,
      succeeded ? undefined : t.videoExport.degradedTitleFailed,
    );
    if (degradationMessage) {
      // Reasons are backend text: logged for diagnosis, never shown (RV-08).
      logger.warn('导出内容有缺失', { degradations: outcome.degradations });
      showWarning(degradationMessage, 15000);
    }
  }, [logger, showWarning, t, locale]);

  const handleExport = useCallback(async (options: ExportRequestOptions = {}) => {
    const controller = new AbortController();
    // Synchronous guard: a second click, or a remounted editor, never starts
    // a second composition while this one runs.
    if (!beginExportSession(sessionKey, controller)) return;
    const reporter: ExportReporter = {
      logger, showError, showInfo, t, locale,
      recordOutcome: (outcome) => recordExportOutcome(sessionKey, outcome),
    };
    const recordFailure = (message: string) =>
      reporter.recordOutcome({ status: 'failed', error: message, finishedAt: Date.now() });

    // Freeze before the first await: the whole run uses one immutable project snapshot.
    const snapshot = structuredClone({ tracks: timelineState.tracks, materials: materials ?? [], aspectRatio });
    const materialsById = indexMaterialsById(snapshot.materials);
    const coverCheck = validateCoverExport({ tracks: snapshot.tracks, materialsById, projectId, aspectRatio });
    const plan = planVideoExport(snapshot.tracks, materialsById);
    if (coverCheck.status === 'error') {
      const message = t.coverStudio.errors[coverCheck.code] || t.coverStudio.exportInvalid;
      showError(message);
      recordFailure(message);
      preflight?.onCoverCheck?.(coverCheck);
      endExportSession(sessionKey, controller);
      return;
    }
    if (coverCheck.status === 'hidden' && options.confirmedHiddenCoverDigest !== coverCheck.digest) {
      preflight?.onCoverCheck?.(coverCheck, JSON.stringify(snapshot));
      if (preflight && plan.status === 'ready') preflight.onAdvisories(preflight.collect(plan.blackTailSeconds));
      if (!preflight?.onCoverCheck) {
        showError(t.coverStudio.exportHidden);
        recordFailure(t.coverStudio.exportHidden);
      }
      endExportSession(sessionKey, controller);
      return;
    }
    if (coverCheck.status === 'ready') {
      try {
        const reference = coverCheck.requiredCover;
        const revision = await videoCoverV2.getRevision(reference.project_id, reference.revision_id);
        // A cancelled preflight cannot reopen its sheet or start a new job.
        if (controller.signal.aborted) {
          reportCancelled(reporter);
          return;
        }
        const material = materialsById.get(coverCheck.item.materialId!);
        if (revision.sha256 !== reference.sha256 || revision.url !== material?.url
          || revision.projectId !== projectId || revision.assetId !== coverCheck.item.metadata?.cover?.assetId
          || revision.document.aspectRatio !== (aspectRatio ?? '16:9')) {
          throw new Error('Cover revision does not match the export snapshot');
        }
        coverCheck.mode = revision.document.mode;
      } catch (error) {
        if (controller.signal.aborted) {
          reportCancelled(reporter);
          return;
        }
        logger.error('Cover export validation failed', { error: String(error) });
        showError(t.coverStudio.exportInvalid);
        recordFailure(t.coverStudio.exportInvalid);
        preflight?.onCoverCheck?.({ status: 'error', code: 'COVER_ASSET_MISSING',
          itemId: coverCheck.item.id });
        endExportSession(sessionKey, controller);
        return;
      }
    }
    logger.info('导出前检查', { status: plan.status, trackCount: timelineState.tracks.length });
    if (plan.status !== 'ready') {
      const message = refusalMessage(plan, t, locale);
      showError(message, 8000);
      recordFailure(message);
      endExportSession(sessionKey, controller);
      return;
    }
    if ((coverCheck.status === 'ready' || coverCheck.status === 'none')
      && preflight?.onCoverCheck && options.reviewedCoverDigest !== JSON.stringify(snapshot)) {
      preflight.onCoverCheck(coverCheck, JSON.stringify(snapshot));
      preflight.onAdvisories(preflight.collect(plan.blackTailSeconds));
      endExportSession(sessionKey, controller);
      return;
    }
    // Notes that never block (R2 §3.11): ask once, export on "仍然导出".
    if (preflight && !options.skipAdvisories) {
      const advisories = preflight.collect(plan.blackTailSeconds);
      if (advisories.length > 0) {
        endExportSession(sessionKey, controller);
        preflight.onAdvisories(advisories);
        return;
      }
    }
    // A picture shorter than the audio exports a black tail, exactly as the
    // preview plays it; tell the user instead of refusing (D-12). With the
    // pre-export sheet the note was already shown there.
    if (!preflight && plan.blackTailSeconds > BLACK_TAIL_NOTICE_SECONDS) {
      showWarning(
        t.videoExport.blackTailNotice.replace('{seconds}', plan.blackTailSeconds.toFixed(1)),
        8000,
      );
    }

    const request = buildCompositionRequest(
      snapshot.tracks, materialsById, plan.renderEnd, taskId, snapshot.aspectRatio, fitMode,
    );
    if (coverCheck.status === 'ready') request.required_cover = coverCheck.requiredCover;
    const outcome = await runComposition({
      buildRequest: () => request,
      controller,
      update: (patch) => updateExportSession(sessionKey, patch, controller),
      report: reporter,
      reportNotices: reportCompositionNotices,
      projectId,
    });
    if (outcome !== 'downloaded') {
      if (outcome === 'download-failed') {
        recordFailure(t.videoExport.exportCompletedButDownloadFailed);
      }
      endExportSession(sessionKey, controller);
      return;
    }
    updateExportSession(sessionKey, { status: 'finished', progress: 100 }, controller);
    setTimeout(() => endExportSession(sessionKey, controller), SUCCESS_TICK_MS);
  }, [timelineState, materials, taskId, projectId, aspectRatio, fitMode, preflight, sessionKey, showError,
    showWarning, showInfo, t, locale, logger, reportCompositionNotices]);

  const cancelExport = useCallback(async () => {
    const current = getExportSession(sessionKey);
    if (!isCancellable(current)) return;
    logger.info('用户取消导出', { compositionId: current.compositionId });
    current.controller.abort();
    // Close the modal now; the run's own error path shows the cancelled notice.
    endExportSession(sessionKey, current.controller);
    // Without an id the composition has not started yet; the run cancels it
    // as soon as the start request returns.
    if (current.compositionId) {
      await requestBackendCancel(await loadCompositionApi(), current.compositionId, logger);
    }
  }, [sessionKey, logger]);

  return {
    isExporting: session !== undefined,
    exportProgress: session?.progress ?? 0,
    exportStartTime: session?.startTime ?? null,
    exportStage: session?.stage,
    canCancelExport: isCancellable(session),
    lastExportOutcome,
    handleExport,
    cancelExport,
  };
};
