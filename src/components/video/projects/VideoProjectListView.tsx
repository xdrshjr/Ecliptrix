'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocale } from '@/contexts/LocaleContext';
import { useNotification } from '@/contexts/NotificationContext';
import { clearProjectPending } from '@/lib/effects/pendingWrites';
import ConfirmationDialog from '@/components/ui/ConfirmationDialog';
import {
  createVideoProject,
  createVideoProjectCategory,
  deleteVideoProject,
  deleteVideoProjectCategory,
  listVideoProjectCategories,
  listVideoProjects,
  restoreVideoProject,
  updateVideoProject,
  updateVideoProjectCategory,
} from '@/lib/api/videoProjects';
import { getMockScriptSegments } from '@/components/video/data/mockScriptSegments';
import type {
  MaterialItem,
  ScriptSegment,
  VideoProjectCategory,
  VideoProjectListItem,
} from '@/types';
import ProjectSidebar, { type SidebarSelection } from './ProjectSidebar';
import ProjectCard from './ProjectCard';
import ProjectEmptyState from './ProjectEmptyState';
import ProjectFormDialog, { type ProjectFormValues } from './ProjectFormDialog';
import CategoryFormDialog, { type CategoryFormValues } from './CategoryFormDialog';
import { uniquifyName } from './projectName';

type SortKey = 'recent' | 'created' | 'name';

/** Three states, not a bare boolean: "failed" needs its own exit (audit #1). */
type ListState = 'loading' | 'ready' | 'error';

interface VideoProjectListViewProps {
  /** Called when the user opens a project — typically wires through to
   *  a parent that sets `Task.selectedProjectId`. */
  onOpenProject: (projectId: string) => void;
  /** Inbound timeline payload from the Workflow tab. When non-empty, the
   *  view auto-creates an "Untitled" project containing the payload, calls
   *  `onConsumeIncoming()`, and opens the new project. */
  incomingTimeline?: unknown;
  incomingMaterials?: MaterialItem[];
  onConsumeIncoming?: () => void;
}

const VideoProjectListView: React.FC<VideoProjectListViewProps> = ({
  onOpenProject,
  incomingTimeline,
  incomingMaterials,
  onConsumeIncoming,
}) => {
  // `locale` is needed to build the sample script in the user's language
  // (empty state → "start from an example", audit #19).
  const { t, locale } = useLocale();
  const { showSuccess, showError } = useNotification();

  // ── server data ─────────────────────────────────────────────────────────
  const [categories, setCategories] = useState<VideoProjectCategory[]>([]);
  const [projects, setProjects] = useState<VideoProjectListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [listState, setListState] = useState<ListState>('loading');
  // Only a MANUAL retry raises a toast: the inline branch already says it
  // failed, so raising both is the same fact told twice (audit #1).
  const retryRef = useRef(false);

  // ── filter state ───────────────────────────────────────────────────────
  const [selection, setSelection] = useState<SidebarSelection>({ kind: 'recent' });
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SortKey>('recent');

  // ── dialog state ───────────────────────────────────────────────────────
  const [projectDialog, setProjectDialog] = useState<
    | { mode: 'create' | 'edit'; initial?: Partial<ProjectFormValues>; targetId?: string }
    | null
  >(null);
  const [categoryDialog, setCategoryDialog] = useState<
    | { mode: 'create' | 'edit'; initial?: Partial<VideoProjectCategory>; targetId?: string }
    | null
  >(null);
  const [confirmation, setConfirmation] = useState<{
    title: string;
    message: string;
    onConfirm: () => void;
  } | null>(null);

  /** True while viewing the trash — cards restore instead of opening (R-06). */
  const showDeleted = selection.kind === 'trash';

  // Fetch categories
  const fetchCategories = useCallback(async () => {
    try {
      const cats = await listVideoProjectCategories();
      setCategories(cats);
    } catch (err) {
      console.error('[VideoProjectListView] Failed to load categories', err);
    }
  }, []);

  // Fetch projects (driven by selection / search / sort)
  const fetchProjects = useCallback(async () => {
    setListState('loading');
    try {
      const params: {
        category_id?: string;
        search?: string;
        sort: SortKey;
        includeDeleted?: boolean;
      } = { sort };
      if (selection.kind === 'category') params.category_id = selection.id;
      else if (selection.kind === 'uncategorized')
        params.category_id = '__uncategorized__';
      if (showDeleted) params.includeDeleted = true;
      if (search.trim()) params.search = search.trim();

      const res = await listVideoProjects(params);
      // `include_deleted=true` is defined as "everything, deleted or not"
      // (§5.1), because the backend keeps ONE filter list for both modes.
      // The Trash view is a filter of its own, so the selection happens
      // here — otherwise live projects appear in Trash, where clicking a
      // card is a deliberate no-op (review R-06).
      const rows = showDeleted
        ? res.items.filter((item) => Boolean(item.deleted_at))
        : res.items;
      setProjects(rows);
      setTotal(showDeleted ? rows.length : res.total);
      setListState('ready');
      // A successful load ends the retry episode. Leaving the flag set
      // would make the NEXT automatic failure raise a toast the user
      // never asked for (§3.2 B-1 item 7).
      retryRef.current = false;
    } catch (err) {
      console.error('[VideoProjectListView] Failed to load projects', err);
      // Keep the previous rows: one blip must not wipe a list the user is
      // looking at. Only the state flips to error.
      setListState('error');
      if (retryRef.current) {
        retryRef.current = false;
        showError({ i18nKey: 'videoProjects.loadError' });
      }
    }
  }, [selection, search, sort, showDeleted, showError]);

  const retryFetch = useCallback(() => {
    retryRef.current = true;
    void fetchProjects();
  }, [fetchProjects]);

  // Initial load + refetch on filter change
  useEffect(() => {
    void fetchCategories();
  }, [fetchCategories]);
  useEffect(() => {
    // Debounce search input lightly (300ms) to avoid hammering the BFF.
    const handle = setTimeout(() => {
      void fetchProjects();
    }, search.trim() ? 300 : 0);
    return () => clearTimeout(handle);
  }, [fetchProjects, search]);

  // ── inbound handoff (R-A) ──────────────────────────────────────────────
  // When Workflow → Video sends pendingTimelineData, auto-create a project.
  // Use a ref to ensure we only fire once even if React re-renders.
  const handoffConsumedRef = useRef(false);
  useEffect(() => {
    if (handoffConsumedRef.current) return;
    if (!incomingTimeline && (!incomingMaterials || incomingMaterials.length === 0)) {
      return;
    }
    handoffConsumedRef.current = true;
    (async () => {
      try {
        const stamp = new Date();
        const niceDate = `${stamp.getFullYear()}-${String(stamp.getMonth() + 1).padStart(2, '0')}-${String(stamp.getDate()).padStart(2, '0')} ${String(stamp.getHours()).padStart(2, '0')}:${String(stamp.getMinutes()).padStart(2, '0')}`;
        const payload: Record<string, unknown> = {
          markdownContent: '',
          lastModified: stamp.toISOString(),
        };
        if (incomingTimeline) payload.pendingTimelineData = incomingTimeline;
        if (incomingMaterials && incomingMaterials.length > 0)
          payload.pendingMaterials = incomingMaterials;

        const created = await createVideoProject({
          name: `${t.videoProjects.untitled} — ${niceDate}`,
          project_data: payload,
        });
        // Consume the inbound payload so parent doesn't auto-create again
        onConsumeIncoming?.();
        onOpenProject(created.id);
      } catch (err) {
        handoffConsumedRef.current = false; // allow retry
        console.error('[VideoProjectListView] Auto-create from handoff failed', err);
        showError({ i18nKey: 'videoProjects.saveError' });
      }
    })();
  }, [
    incomingTimeline,
    incomingMaterials,
    onConsumeIncoming,
    onOpenProject,
    showError,
    t.videoProjects,
  ]);

  // ── handlers ────────────────────────────────────────────────────────────

  const handleCreateProject = async (values: ProjectFormValues) => {
    try {
      const created = await createVideoProject({
        name: values.name,
        description: values.description,
        category_id: values.category_id || undefined,
      });
      setProjectDialog(null);
      showSuccess({ i18nKey: 'videoProjects.saved' });
      onOpenProject(created.id);
    } catch (err) {
      console.error('[VideoProjectListView] Create project failed', err);
      showError({ i18nKey: 'videoProjects.saveError' });
    }
  };

  /**
   * Names of EVERY project, not just the ones the current filter returns.
   * Backend maximum page size is 200; a collision probe does not need to
   * page beyond it, and a failed probe must never block the create (the
   * backend has no unique constraint on project names, so a duplicate is
   * cosmetic while a dead end is not).
   */
  const fetchAllProjectNames = useCallback(async (): Promise<string[]> => {
    try {
      const res = await listVideoProjects({ sort: 'name', limit: 200 });
      return res.items.map((item) => item.name);
    } catch {
      return projects.map((item) => item.name);
    }
  }, [projects]);

  /**
   * Secondary empty-state path (audit #19): create a project that already has
   * usable content, so the AI/sample story is reachable before the user has to
   * understand the empty editor. The segments are the SAME source the editor's
   * "load sample" link uses, and each carries `origin: 'sample'` so the panel
   * can label them (audit #5).
   *
   * AC-D3: the name is probed against the UNFILTERED list, never against
   * `projects` — that state only holds the current search/category/sort
   * window, so a same-named project hidden by the active query would be
   * missed and the new one would collide on the next unfiltered view.
   */
  const handleStartFromSample = async () => {
    try {
      const sampleSegments: ScriptSegment[] = getMockScriptSegments(locale)
        .map((segment) => ({ ...segment, origin: 'sample' as const }));
      const created = await createVideoProject({
        name: uniquifyName(await fetchAllProjectNames(), t.videoProjects.sampleProjectName),
        project_data: {
          markdownContent: '',
          scriptSegments: sampleSegments,
          lastModified: new Date().toISOString(),
        },
      });
      void fetchProjects();
      onOpenProject(created.id);
    } catch (err) {
      console.error('[VideoProjectListView] Create sample project failed', err);
      showError({ i18nKey: 'videoProjects.saveError' });
    }
  };

  const handleRenameProject = async (
    projectId: string,
    values: ProjectFormValues,
  ) => {
    try {
      await updateVideoProject(projectId, {
        name: values.name,
        description: values.description,
        category_id: values.category_id ?? null,
      });
      setProjectDialog(null);
      showSuccess({ i18nKey: 'videoProjects.saved' });
      void fetchProjects();
    } catch (err) {
      console.error('[VideoProjectListView] Rename project failed', err);
      showError({ i18nKey: 'videoProjects.saveError' });
    }
  };

  const handleDeleteProject = (project: VideoProjectListItem) => {
    const TRUNCATE_AT = 60;
    const rawName = project.name?.trim() || t.videoProjects.untitled;
    const safeName = rawName.length > TRUNCATE_AT ? rawName.slice(0, TRUNCATE_AT) + '…' : rawName;
    // split/join replaces ALL occurrences of {name} (defensive against
    // translators duplicating the placeholder in the template).
    const interpolate = (template: string) => template.split('{name}').join(safeName);
    setConfirmation({
      title: interpolate(t.videoProjects.deleteConfirmTitle),
      // Soft delete makes "此操作不可撤销" a lie, so the body now states the
      // real window (audit #13). The destructive colour is unchanged.
      message: `${interpolate(t.videoProjects.deleteConfirmSoft)}`,
      onConfirm: async () => {
        try {
          await deleteVideoProject(project.id);
          try { await clearProjectPending(project.id); }
          catch (error) {
            console.error('[effects] Deleted project recovery cleanup failed', error);
            showError({ i18nKey: 'effects.errors.EFFECT_LOCAL_STATE_UNAVAILABLE' });
          }
          setConfirmation(null);
          void fetchProjects();
          // The undo window IS the toast's lifetime — no custom timer.
          showSuccess({ i18nKey: 'videoProjects.deletedWithUndo' }, 10000, {
            actionLabel: { i18nKey: 'videoProjects.restore' },
            onAction: () => { void handleRestoreProject(project.id); },
          });
        } catch (err) {
          console.error('[VideoProjectListView] Delete project failed', err);
          showError({ i18nKey: 'videoProjects.saveError' });
        }
      },
    });
  };

  const handleRestoreProject = async (projectId: string) => {
    try {
      await restoreVideoProject(projectId);
      showSuccess({ i18nKey: 'videoProjects.restore' });
      void fetchProjects();
    } catch (err) {
      console.error('[VideoProjectListView] Restore project failed', err);
      showError({ i18nKey: 'videoProjects.saveError' });
    }
  };

  const handleCreateCategory = async (values: CategoryFormValues) => {
    try {
      await createVideoProjectCategory({ name: values.name });
      setCategoryDialog(null);
      void fetchCategories();
    } catch (err) {
      console.error('[VideoProjectListView] Create category failed', err);
      showError({ i18nKey: 'videoProjects.saveError' });
    }
  };

  const handleRenameCategory = async (
    categoryId: string,
    values: CategoryFormValues,
  ) => {
    try {
      await updateVideoProjectCategory(categoryId, { name: values.name });
      setCategoryDialog(null);
      void fetchCategories();
    } catch (err) {
      console.error('[VideoProjectListView] Rename category failed', err);
      showError({ i18nKey: 'videoProjects.saveError' });
    }
  };

  const handleDeleteCategory = (category: VideoProjectCategory) => {
    setConfirmation({
      title: t.videoProjects.delete,
      message: t.videoProjects.deleteCategoryConfirm,
      onConfirm: async () => {
        try {
          await deleteVideoProjectCategory(category.id);
          setConfirmation(null);
          // If we were filtering by this category, fall back to "All"
          setSelection((s) =>
            s.kind === 'category' && s.id === category.id ? { kind: 'all' } : s,
          );
          void fetchCategories();
          void fetchProjects();
        } catch (err) {
          console.error('[VideoProjectListView] Delete category failed', err);
          showError({ i18nKey: 'videoProjects.saveError' });
        }
      },
    });
  };

  // ── render ──────────────────────────────────────────────────────────────

  const headingLabel = useMemo(() => {
    if (selection.kind === 'all') return t.videoProjects.all;
    if (selection.kind === 'recent') return t.videoProjects.recent;
    if (selection.kind === 'uncategorized') return t.videoProjects.uncategorized;
    if (selection.kind === 'trash') return t.videoProjects.trashFilter;
    const cat = categories.find((c) => c.id === selection.id);
    return cat?.name ?? t.videoProjects.cardsHeading;
  }, [selection, categories, t.videoProjects]);

  // audit #7: the toolbar's primary button is demoted only when the EMPTY
  // STATE is what the user sees. A zero-result search keeps it primary — the
  // user needs "new project" most at exactly that moment.
  const isEmptyResult = listState === 'ready' && projects.length === 0;
  const demoteToolbarCreate = isEmptyResult && !search.trim() && selection.kind !== 'trash';

  return (
    <div className="flex-1 flex h-full min-h-0 bg-background">
      {/* Sidebar (~30%) */}
      <div className="w-[30%] min-w-[240px] max-w-[360px] flex-shrink-0">
        <ProjectSidebar
          categories={categories}
          selection={selection}
          onSelect={setSelection}
          onCreateCategory={() => setCategoryDialog({ mode: 'create' })}
          onEditCategory={(c) =>
            setCategoryDialog({ mode: 'edit', initial: c, targetId: c.id })
          }
          onDeleteCategory={handleDeleteCategory}
          totalCount={total}
        />
      </div>

      {/* Right side (~70%) */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Toolbar — audit #10: wraps on narrow viewports instead of
            overflowing off-screen (the old fixed `w-64` search pushed the
            buttons past innerWidth at 390px). */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-3 px-3 sm:px-6 py-3 sm:py-4 border-b border-border">
          <h1 className="text-lg font-semibold text-foreground">{headingLabel}</h1>
          <div className="hidden sm:block flex-1" />
          <div className="relative min-w-0 flex-1 sm:flex-none order-3 sm:order-none w-full sm:w-auto">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.videoProjects.searchPlaceholder}
              /* audit #15: a stable accessible name, independent of the
                 placeholder (which disappears once typing starts). */
              aria-label={t.videoProjects.search}
              className="w-full sm:w-64 pl-9 pr-9 py-1.5 text-sm bg-muted/40 border border-border rounded-md focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
            <svg
              className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M11 19a8 8 0 100-16 8 8 0 000 16z" />
            </svg>
            {/* audit #8: the in-field ✕ clears ONLY the search term, so a
                category filter the user picked survives. "Clear filters" in the
                empty state is the coarser exit — two granularities, on purpose. */}
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label={t.videoProjects.clearSearch}
                title={t.videoProjects.clearSearch}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 w-6 h-6 inline-flex items-center justify-center rounded text-muted-foreground hover:text-foreground hover:bg-accent"
              >
                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            )}
          </div>
          {/* audit #9: a visible prefix separates "sort by recently opened"
              from the "Recently opened" filter tab; the aria-label removes the
              same ambiguity for screen readers. */}
          <span className="hidden sm:inline text-xs text-muted-foreground" aria-hidden="true">
            {t.videoProjects.sortLabel}
          </span>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as SortKey)}
            aria-label={t.videoProjects.sortLabel}
            className="w-full sm:w-auto px-3 py-1.5 text-sm bg-muted/40 border border-border rounded-md focus:outline-none focus:ring-2 focus:ring-primary/40"
          >
            <option value="recent">{t.videoProjects.sortRecent}</option>
            <option value="created">{t.videoProjects.sortCreated}</option>
            <option value="name">{t.videoProjects.sortName}</option>
          </select>
          <button
            type="button"
            onClick={() => setProjectDialog({ mode: 'create' })}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-md transition-opacity ${
              demoteToolbarCreate
                ? 'bg-muted text-foreground hover:bg-accent'
                : 'bg-primary text-primary-foreground hover:opacity-90'
            }`}
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
            </svg>
            {t.videoProjects.newProject}
          </button>
        </div>

        {/* Cards */}
        <div className="flex-1 overflow-y-auto px-3 sm:px-6 py-5">
          {listState === 'loading' && projects.length === 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="bg-card border border-border rounded-md overflow-hidden animate-pulse"
                >
                  <div className="aspect-video bg-muted" />
                  <div className="px-3 py-2.5 space-y-2">
                    <div className="h-3 w-3/4 bg-muted rounded" />
                    <div className="h-2 w-1/2 bg-muted/70 rounded" />
                  </div>
                </div>
              ))}
            </div>
          ) : listState === 'error' && projects.length === 0 ? (
            /* audit #1 expectation 3: the LIST failing is the only case that
               shows an error — and it comes with a retry, not just "back". */
            <div className="h-full flex items-center justify-center">
              <div className="text-center max-w-sm">
                <p className="text-sm font-medium text-foreground mb-1">
                  {t.videoProjects.loadError}
                </p>
                <p className="text-xs text-muted-foreground mb-4">
                  {t.videoProjects.loadErrorHint}
                </p>
                <button
                  type="button"
                  onClick={retryFetch}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-primary text-primary-foreground rounded-md hover:opacity-90"
                >
                  {t.common.retry}
                </button>
              </div>
            </div>
          ) : projects.length === 0 ? (
            <ProjectEmptyState
              isFiltered={
        !!search.trim()
        || selection.kind === 'category'
        || selection.kind === 'uncategorized'
        // An empty Trash is "nothing matches this filter", not "no projects
        // yet" — offering «新建项目» there would answer the wrong question.
        || selection.kind === 'trash'
      }
              onCreateProject={() => setProjectDialog({ mode: 'create' })}
              onStartFromSample={handleStartFromSample}
              onClearFilters={() => {
                setSearch('');
                setSelection({ kind: 'all' });
              }}
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {projects.map((p) => (
                <ProjectCard
                  key={p.id}
                  project={p}
                  /* Kept in the grid so the last row does not reflow on open. */
                  onOpen={() => {
                    if (showDeleted) return; // R-06: trash cards restore only
                    onOpenProject(p.id);
                  }}
                  onRename={() =>
                    setProjectDialog({
                      mode: 'edit',
                      targetId: p.id,
                      initial: {
                        name: p.name,
                        description: p.description ?? '',
                        category_id: p.category_id ?? null,
                      },
                    })
                  }
                  onDelete={() => handleDeleteProject(p)}
                  onRestore={showDeleted ? () => { void handleRestoreProject(p.id); } : undefined}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Dialogs */}
      <ProjectFormDialog
        isOpen={projectDialog !== null}
        mode={projectDialog?.mode ?? 'create'}
        initial={projectDialog?.initial ?? null}
        categories={categories}
        onSubmit={async (values) => {
          if (projectDialog?.mode === 'edit' && projectDialog.targetId) {
            await handleRenameProject(projectDialog.targetId, values);
          } else {
            await handleCreateProject(values);
          }
        }}
        onCancel={() => setProjectDialog(null)}
      />
      <CategoryFormDialog
        isOpen={categoryDialog !== null}
        mode={categoryDialog?.mode ?? 'create'}
        initial={categoryDialog?.initial ?? null}
        onSubmit={async (values) => {
          if (categoryDialog?.mode === 'edit' && categoryDialog.targetId) {
            await handleRenameCategory(categoryDialog.targetId, values);
          } else {
            await handleCreateCategory(values);
          }
        }}
        onCancel={() => setCategoryDialog(null)}
      />
      <ConfirmationDialog
        isOpen={confirmation !== null}
        title={confirmation?.title ?? ''}
        message={confirmation?.message ?? ''}
        confirmText={t.videoProjects.delete}
        cancelText={t.videoProjects.cancel}
        type="danger"
        onConfirm={() => confirmation?.onConfirm()}
        onCancel={() => setConfirmation(null)}
      />
    </div>
  );
};

export default VideoProjectListView;
