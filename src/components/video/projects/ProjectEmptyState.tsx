'use client';

/**
 * ProjectEmptyState — the single, unambiguous empty state for the project list
 * (audit #7, #8, #19).
 *
 * Two audits pull in opposite directions and both are satisfied here:
 *   - #7: exactly ONE primary button. The toolbar's "New project" is
 *     demoted to a secondary style while this state is on screen, so the page
 *     never shows two same-weight primaries.
 *   - #19: the product's selling point is AI generation, so a second
 *     SECONDARY path ("start from an example") is offered — visually weaker
 *     (`variant="outline"`), never a second primary.
 *
 * The zero-result variant (#8) swaps the buttons for a "clear filters" exit:
 * the user is not out of projects, they are out of *matches*, and only an exit
 * from that state is useful.
 */

import React from 'react';
import { useLocale } from '@/contexts/LocaleContext';

export interface ProjectEmptyStateProps {
  /** True when the emptiness is caused by a search/category filter. */
  isFiltered: boolean;
  onCreateProject: () => void;
  onStartFromSample: () => void;
  onClearFilters: () => void;
}

const ProjectEmptyState: React.FC<ProjectEmptyStateProps> = ({
  isFiltered,
  onCreateProject,
  onStartFromSample,
  onClearFilters,
}) => {
  const { t } = useLocale();

  return (
    <div className="h-full flex items-center justify-center">
      <div className="text-center max-w-sm">
        <div className="w-16 h-16 mx-auto mb-4 rounded-md bg-primary/10 flex items-center justify-center">
          <svg className="w-8 h-8 text-primary" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
          </svg>
        </div>
        <h3 className="text-base font-semibold text-foreground mb-2">
          {isFiltered ? t.videoProjects.noResults : t.videoProjects.emptyTitle}
        </h3>

        {isFiltered ? (
          <>
            <button
              type="button"
              onClick={onClearFilters}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium border border-border text-foreground rounded-md hover:bg-accent"
            >
              {t.videoProjects.clearFilters}
            </button>
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground mb-4">
              {t.videoProjects.emptyHint}
            </p>
            {/* The ONE primary action on this screen (audit #7). */}
            <button
              type="button"
              onClick={onCreateProject}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-primary text-primary-foreground rounded-md hover:opacity-90"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
              </svg>
              {t.videoProjects.newProject}
            </button>
            {/* Secondary path: the AI/sample story is visible before the user
                commits to an empty project (audit #19). Deliberately outline. */}
            <div className="mt-3">
              <button
                type="button"
                onClick={onStartFromSample}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium border border-border text-foreground rounded-md hover:bg-accent"
              >
                {t.videoProjects.startFromSample}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default ProjectEmptyState;
