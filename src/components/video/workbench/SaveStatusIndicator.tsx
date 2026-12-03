'use client';

/**
 * SaveStatusIndicator — project persistence state only (spec §3.2). AI
 * generation results never show here: "project saved" and "AI finished" are
 * different facts. Fixed width so the label swap never shifts the top bar.
 */

import React from 'react';
import { AlertTriangle, CheckCircle2, Loader2 } from './icons';
import { useLocale } from '@/contexts/LocaleContext';
import { formatAbsoluteDateTime } from '@/lib/apiTime';

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export interface SaveStatusIndicatorProps {
  status: SaveStatus;
  lastSavedAt: number | null;
  onRetry(): void;
}

const ICON = { size: 14, strokeWidth: 1.75, 'aria-hidden': true } as const;

const SaveStatusIndicator: React.FC<SaveStatusIndicatorProps> = ({ status, lastSavedAt, onRetry }) => {
  const { t, locale } = useLocale();
  const copy = t.workbench.topBar;

  if (status === 'error') {
    // The polite status region below unmounts on error; role="alert" keeps
    // the failure announced to screen readers.
    return (
      <span role="alert">
        <button type="button" className="ws-save-status ws-btn--ghost" data-status="error"
          style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: 0 }}
          title={copy.saveErrorRetry} aria-label={copy.saveErrorRetry} onClick={onRetry}>
          <AlertTriangle {...ICON} />
          <span>{copy.saveError}</span>
        </button>
      </span>
    );
  }

  // audit #18: `idle` used to render 「未修改」, which reads as "not written yet"
  // and contradicts 「已保存」. "The disk matches memory" is one fact, so both
  // states share the copy and the icon; only the tooltip differs (idle has no
  // save timestamp yet). `copy.idle` stays in the dictionary on purpose — see
  // spec §3.1 A-4.
  const savedTitle = status === 'saved' && lastSavedAt
    ? copy.savedAt.replace('{time}', formatAbsoluteDateTime(lastSavedAt, locale, t, ''))
    : undefined;
  return (
    <span className="ws-save-status" data-status={status} role="status" aria-live="polite"
      title={savedTitle}>
      {status === 'saving' && <Loader2 {...ICON} className="animate-spin" />}
      {(status === 'saved' || status === 'idle') && <CheckCircle2 {...ICON} />}
      <span>
        {status === 'saving' && copy.saving}
        {(status === 'saved' || status === 'idle') && copy.saved}
      </span>
    </span>
  );
};

export default SaveStatusIndicator;
