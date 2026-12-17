'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import VideoEditingInterface from '@/components/video/VideoEditingInterface';
import { resetVideoEditingStore } from '@/stores/videoEditingStore';
import { useNotification } from '@/contexts/NotificationContext';
import { useLocale } from '@/contexts/LocaleContext';
import { getVideoProject, updateVideoProject } from '@/lib/api/videoProjects';
import { ApiError } from '@/lib/api/http-client';
import { formatAbsoluteDateTime, parseApiTimestamp } from '@/lib/apiTime';
import type { SupportedLocale, Translations } from '@/lib/i18n';
import ConfirmationDialog from '@/components/ui/ConfirmationDialog';
import { useTimelineStore } from '@/components/video/timeline/store';
import type { Conversation, MaterialItem, VideoEditingTaskContent } from '@/types';
import { useProjectAutosave } from './hooks/useProjectAutosave';
import type { EditorProjectChrome } from '../workbench/EditorTopBar';
import {
  hydrateTimelineFromProjectData,
  restoreTimelineBackup,
  withCurrentRecoveryBackup,
  withCoverSchemaVersion,
  withoutTimelineRecoveryBackup,
  withTimelineRecoveryBackup,
  type HydrationResult,
} from './hydrateTimeline';
import { repairDerivedMaterialIdentity, repairInheritedSegmentMembership } from '../lib/derivedMaterial';
import { recoverSentenceVideoGeneration } from './recoverSentenceVideoGeneration';
import { collectStaleCacheRefs, repairTimelineItemMediaRefs } from '../lib/cacheRevalidation';

/** Convert a value that was persisted as JSON back into a `Date`. Returns
 *  `undefined` for unparseable input so callers can fall back. */
function toDate(v: unknown): Date | undefined {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? undefined : v;
  if (typeof v === 'string' || typeof v === 'number') {
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? undefined : d;
  }
  return undefined;
}

/** Re-hydrate `Date` fields inside persisted conversations. JSON-serialised
 *  ISO strings would otherwise crash UI code that calls `.toLocaleTimeString()`
 *  directly on the field. */
function rehydrateConversations(raw: unknown): Conversation[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const now = new Date();
  return raw.map((c) => {
    const conv = (c ?? {}) as Partial<Conversation> & Record<string, unknown>;
    const messages = Array.isArray(conv.messages)
      ? conv.messages.map((m) => {
          const msg = (m ?? {}) as unknown as Record<string, unknown>;
          return {
            ...msg,
            timestamp: toDate(msg.timestamp) ?? now,
          };
        })
      : [];
    return {
      ...(conv as object),
      messages,
      createdAt: toDate(conv.createdAt) ?? now,
      updatedAt: toDate(conv.updatedAt) ?? now,
    } as Conversation;
  });
}

/** Derived materials saved before ME-01 still point at their original's file;
 *  rebuild their storage identity so preview, export and delete use their own.
 *  Clips and silence-removed copies saved before N-13 also drop the script
 *  segment membership they inherited from their original. */
function repairProjectMaterials(data: Record<string, unknown>): Record<string, unknown> {
  if (!Array.isArray(data.materials)) return data;
  const identity = repairDerivedMaterialIdentity(data.materials as MaterialItem[]);
  const membership = repairInheritedSegmentMembership(identity.materials);
  if (identity.repairedIds.length + membership.repairedIds.length === 0) return data;
  console.info('[project] repaired derived materials', {
    identityCount: identity.repairedIds.length,
    segmentMembershipCount: membership.repairedIds.length,
  });
  return { ...data, materials: membership.materials };
}

/** The backup's save time for the restore prompt; the raw value if unparseable. */
function formatBackupDate(savedAt: string, locale: SupportedLocale, t: Translations): string {
  return formatAbsoluteDateTime(savedAt, locale, t, savedAt);
}

type BackupDialogKind = 'restore' | 'discard';

interface VideoEditorContainerProps {
  /** The persisted project ID to load and bind to. */
  projectId: string;
  /** Local task ID (Container's `Task.id`) — passed straight through to the
   *  underlying VideoEditingInterface for its task-scoped operations. */
  taskId: string;
  /** Called when the user clicks "Back to projects" — should clear the
   *  parent task's `selectedProjectId`. */
  onCloseProject: () => void;
  /** Called when the project does not exist (HTTP 404). The id in local state
   *  is stale — deleted elsewhere or from a migrated database — so the parent
   *  must forget it and fall back to the list instead of stranding the user on
   *  a dead end (audit #1). */
  onProjectUnavailable?: () => void;
}

/** Hydrates a saved project into the editor and wires up autosave.
 *
 *  Lifecycle on `projectId` change:
 *    1. Reset the Zustand store so prior project state cannot leak (R-F).
 *    2. Fetch the project record from the backend (touches last_opened_at).
 *    3. Hydrate local `content` from `project_data` (repairing what cannot be
 *       read, and backing up a timeline that still cannot — RV-01).
 *    4. Mount `VideoEditingInterface` with `key={projectId}` so it remounts.
 *    5. Autosave fires on every content change (R-C debounce contract).
 */
const VideoEditorContainer: React.FC<VideoEditorContainerProps> = ({
  projectId,
  taskId,
  onCloseProject,
  onProjectUnavailable,
}) => {
  const { t, locale } = useLocale();
  const { showError, showWarning, showSuccess } = useNotification();
  const [content, setContent] = useState<VideoEditingTaskContent | null>(null);
  // Kind survives closing so the dialog's exit animation keeps its text.
  const [backupDialog, setBackupDialog] = useState<{ isOpen: boolean; kind: BackupDialogKind }>(
    { isOpen: false, kind: 'restore' },
  );
  const [loading, setLoading] = useState(true);
  // Stored as an i18n KEY rather than a rendered string: the inline branch
  // re-reads `t.videoProjects[...]` on every render, so a language switch
  // updates what is already on screen (audit #6).
  const [loadFailure, setLoadFailure] = useState<{ i18nKey: 'loadError' } | null>(null);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [projectMeta, setProjectMeta] = useState<{ name: string; updatedAt: string } | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  const lastShownErrorRef = useRef<string | null>(null);
  // Read by the load effect, which must not refetch the project on a locale change.
  const translationsRef = useRef(t);
  translationsRef.current = t;
  // Same treatment for the 404 callback (review R-04): Container passes an
  // inline arrow, so its identity changes every render. Putting it in the
  // fetch effect's dependency array would re-run the fetch on every parent
  // render — an infinite refetch loop precisely when the project is missing.
  const onUnavailableRef = useRef(onProjectUnavailable);
  onUnavailableRef.current = onProjectUnavailable;

  // Reset Zustand state BEFORE hydration on every project switch (R-F).
  useEffect(() => {
    resetVideoEditingStore();
  }, [projectId]);

  const announceHydration = useCallback((hydration: HydrationResult) => {
    const messages = translationsRef.current.videoProjects;
    if (hydration.status === 'repaired') {
      const count = hydration.report.clampedItemIds.length + hydration.report.droppedItemIds.length;
      showWarning(messages.timelineRepaired.replace('{count}', String(count)));
    } else if (hydration.status === 'failed') {
      showError(messages.timelineUnreadable);
    }
  }, [showError, showWarning]);

  // Fetch the project on mount / projectId change.
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadFailure(null);
    setContent(null);
    setProjectMeta(null);
    (async () => {
      try {
        const record = await getVideoProject(projectId);
        if (cancelled) return;
        setProjectMeta({ name: record.name, updatedAt: record.updated_at });
        const persisted = (record.project_data ?? {}) as Record<string, unknown>;
        // Hydrate the timeline store BEFORE setContent. setContent triggers
        // VideoEditingInterface mount → TimelinePanel mount; the panel checks
        // `tracks.length === 0` to decide whether to seed defaults. By
        // importing persisted tracks here, the default-init branch only
        // fires for fresh projects.
        const hydration = hydrateTimelineFromProjectData(persisted);
        const data = recoverSentenceVideoGeneration(
          repairProjectMaterials(withTimelineRecoveryBackup(persisted, hydration)));
        // Re-hydrate the lastModified date if it was persisted as ISO string.
        // Spread first so explicit overrides (Date object, default markdown)
        // win over the persisted string form.
        const lm = data.lastModified;
        // The field is untyped legacy JSON, so narrow it here rather than cast:
        // both shapes (ISO string, Date) then go through ONE parser, and an
        // offset-less persisted value is read as UTC, never local (`#2`).
        const lmInput =
          typeof lm === 'string' || typeof lm === 'number' || lm instanceof Date ? lm : null;
        const conversations = rehydrateConversations(data.conversations);
        const hydrated: VideoEditingTaskContent = {
          ...(data as Partial<VideoEditingTaskContent>),
          markdownContent: (data.markdownContent as string) ?? '',
          lastModified: new Date(
            parseApiTimestamp(lmInput) ?? parseApiTimestamp(record.updated_at) ?? 0,
          ),
          ...(conversations !== undefined ? { conversations } : {}),
        } as VideoEditingTaskContent;
        // 打开项目时同步清理时间线快照中的死缓存引用（spec §3.4 RV-04）：
        // 在 setContent 之前完成，避免首帧就把死 cacheUrl 交给 filmstrip/波形。
        const clearedCacheRefs = collectStaleCacheRefs(
          Array.isArray(data.materials) ? (data.materials as MaterialItem[]) : [],
        );
        if (clearedCacheRefs.size > 0) {
          const timelineStore = useTimelineStore.getState();
          const storedTimeline = timelineStore.exportToData();
          const repairedTimeline = repairTimelineItemMediaRefs(storedTimeline, clearedCacheRefs);
          if (repairedTimeline !== storedTimeline) {
            timelineStore.importFromData(repairedTimeline);
          }
          const uiState = hydrated.uiState;
          if (uiState?.currentTimelineState) {
            const repairedState = repairTimelineItemMediaRefs(
              uiState.currentTimelineState, clearedCacheRefs);
            if (repairedState !== uiState.currentTimelineState) {
              hydrated.uiState = { ...uiState, currentTimelineState: repairedState };
            }
          }
        }
        setContent(hydrated);
        setLoading(false);
        announceHydration(hydration);
      } catch (err) {
        if (cancelled) return;
        const status = err instanceof ApiError ? err.status : 0;
        if (status === 404) {
          // A missing project is NOT an error state: the id in local state is
          // stale (deleted elsewhere / migrated DB). Forget it and fall back to
          // the list instead of stranding the user on a dead end (audit #1).
          setLoading(false);
          onUnavailableRef.current?.();
          return;
        }
        console.error('[VideoEditorContainer] Failed to load project', err);
        setLoadFailure({ i18nKey: 'loadError' });
        setLoading(false);
        showError({ i18nKey: 'videoProjects.loadError' });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [projectId, showError, announceHydration]);

  const handleUpdateContent = useCallback(
    (next: VideoEditingTaskContent) => {
      // The backup field is the container's: a discard must survive an update
      // the editor built from an earlier render.
      setContent((current) => withCoverSchemaVersion(current,
        withCurrentRecoveryBackup(current, next)));
    },
    [],
  );

  // Autosave (R-C). Suppress saves while still loading.
  const autosave = useProjectAutosave(
    loading || loadFailure ? null : projectId, content, {
    onSaveStart: () => setSaveStatus('saving'),
    onSaveSuccess: () => {
      setSaveStatus('saved');
      setLastSavedAt(Date.now());
      // Refresh the displayed last-updated timestamp to match what the
      // backend now records. Using the local clock is acceptable since
      // updateVideoProject() set updated_at server-side at this same moment.
      setProjectMeta((prev) =>
        prev ? { ...prev, updatedAt: new Date().toISOString() } : prev,
      );
    },
    onSaveError: (err) => {
      setSaveStatus('error');
      const status = (err as { status?: number } | undefined)?.status;
      // 4xx → user-visible toast (rate-limited to avoid spam)
      if (typeof status === 'number' && status >= 400 && status < 500) {
        const key = String(status);
        if (lastShownErrorRef.current !== key) {
          lastShownErrorRef.current = key;
          showError(t.videoProjects.saveError);
        }
      }
    },
  });

  // N-07: the only way back to a timeline the hydration backed up.
  const recoveryBackup = content?.timelineRecoveryBackup;
  const closeBackupDialog = useCallback(() => {
    setBackupDialog((current) => ({ ...current, isOpen: false }));
  }, []);

  const handleRestoreBackup = useCallback(() => {
    closeBackupDialog();
    if (!recoveryBackup) return;
    // Restored as one undoable step; TimelinePanel's subscription carries the
    // new timeline into content and autosave. The backup stays until discarded.
    const outcome = restoreTimelineBackup(() => useTimelineStore.getState(), recoveryBackup);
    if (outcome.kind === 'edit-locked') {
      showWarning(t.timeline.messages.editLockedByAgent);
    } else if (outcome.kind === 'unreadable') {
      showError(t.videoProjects.backupUnreadable);
    } else {
      const messages = t.videoProjects;
      showSuccess(outcome.skippedCount > 0
        ? messages.backupRestored.replace('{count}', String(outcome.skippedCount))
        : messages.backupRestoredAll);
    }
  }, [closeBackupDialog, recoveryBackup, showError, showSuccess, showWarning, t]);

  const handleDiscardBackup = useCallback(() => {
    closeBackupDialog();
    setContent((current) => (current ? withoutTimelineRecoveryBackup(current) : current));
  }, [closeBackupDialog]);

  // In-place rename from the editor top bar: the same API the project list
  // uses. Autosave only sends `project_data`, so the two never overwrite
  // each other (RV-10).
  const openProjectIdRef = useRef(projectId);
  openProjectIdRef.current = projectId;
  const handleRenameProject = useCallback(async (name: string) => {
    await updateVideoProject(projectId, { name });
    // A rename that lands after switching projects must not relabel the new one.
    if (openProjectIdRef.current !== projectId) return;
    setProjectMeta((prev) => (prev ? { name, updatedAt: new Date().toISOString() } : prev));
  }, [projectId]);

  const handleRenameFailed = useCallback((err: unknown) => {
    console.error('[VideoEditorContainer] Failed to rename project', { projectId, err });
    showError(t.workbench.topBar.renameFailed);
  }, [projectId, showError, t]);

  const projectChrome: EditorProjectChrome = {
    projectName: projectMeta?.name ?? '',
    updatedAt: projectMeta?.updatedAt ?? null,
    saveStatus,
    lastSavedAt,
    hasRecoveryBackup: !!recoveryBackup,
    onBack: onCloseProject,
    onRenameProject: handleRenameProject,
    onRenameFailed: handleRenameFailed,
    onRetrySave: autosave.retryNow,
    onRequestRestoreBackup: () => setBackupDialog({ isOpen: true, kind: 'restore' }),
    onRequestDiscardBackup: () => setBackupDialog({ isOpen: true, kind: 'discard' }),
  };

  // Render
  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center bg-background">
        <div className="text-sm text-muted-foreground animate-pulse">…</div>
      </div>
    );
  }

  if (loadFailure || !content) {
    // Resolved from the LIVE dictionary on every render; a missing content with
    // no recorded failure (the transient 404 hand-off) still needs a message.
    const failureKey = loadFailure?.i18nKey ?? 'loadError';
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-3 bg-background">
        <p className="text-sm text-muted-foreground">{t.videoProjects[failureKey]}</p>
        <button
          type="button"
          onClick={onCloseProject}
          className="px-4 py-2 text-sm bg-primary text-primary-foreground rounded-md hover:opacity-90"
        >
          {t.videoProjects.backToProjects}
        </button>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
      <VideoEditingInterface
        key={projectId}
        projectId={projectId}
        taskId={taskId}
        content={content}
        onUpdateContent={handleUpdateContent}
        projectChrome={projectChrome}
      />

      <ConfirmationDialog
        isOpen={backupDialog.isOpen && !!recoveryBackup}
        title={backupDialog.kind === 'discard'
          ? t.videoProjects.discardBackup
          : t.videoProjects.restoreBackupConfirmTitle}
        message={backupDialog.kind === 'discard'
          ? t.videoProjects.discardBackupConfirmBody
          : t.videoProjects.restoreBackupConfirmBody
            .replace('{date}', formatBackupDate(recoveryBackup?.savedAt ?? '', locale, t))}
        confirmText={backupDialog.kind === 'discard' ? t.videoProjects.discardBackup : t.videoProjects.restoreBackup}
        cancelText={t.common.cancel}
        type={backupDialog.kind === 'discard' ? 'danger' : 'warning'}
        onConfirm={backupDialog.kind === 'discard' ? handleDiscardBackup : handleRestoreBackup}
        onCancel={closeBackupDialog}
      />
    </div>
  );
};

export default VideoEditorContainer;
