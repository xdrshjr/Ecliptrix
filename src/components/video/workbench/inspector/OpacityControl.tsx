'use client';

/**
 * Opacity slider of the properties page (agent-clip-motion-opacity §2.3.4 c).
 *
 * Drag / arrow keys write live through `setClipOpacityPreviewAction` (no
 * history); release commits ONE undo entry reverting to the pre-gesture value
 * (the same three-channel pattern as the track volume slider). If the agent
 * takes the edit lock mid-gesture — or the gesture is cancelled / the component
 * unmounts — the slider restores the pre-gesture value without recording
 * anything. All handlers return early when disabled so synthetic events from a
 * disabled input can never write.
 */

import React, { useEffect, useId, useRef, useState } from 'react';
import { useLocale } from '@/contexts/LocaleContext';
import {
  commitClipOpacityAction,
  setClipOpacityPreviewAction,
  useTimelineStore,
} from '../../timeline/store';

export interface OpacityControlProps {
  itemId: string;
  opacity: number;
  /** Non-null disables the slider; the text explains why. */
  disabledReason: string | null;
}

export function OpacityControl({ itemId, opacity, disabledReason }: OpacityControlProps) {
  const { t } = useLocale();
  const copy = t.workbench.inspector;
  const sliderId = useId();
  const [draft, setDraft] = useState(opacity);
  const gestureStartRef = useRef<number | null>(null);
  const draggingRef = useRef(false);
  const latestRef = useRef({ draft, opacity, itemId });
  latestRef.current = { draft, opacity, itemId };

  // Follow edits made elsewhere (undo, agent write) unless the user is dragging.
  useEffect(() => {
    if (!draggingRef.current) setDraft(opacity);
  }, [opacity, itemId]);

  const commitIfGesture = () => {
    const pre = gestureStartRef.current;
    if (pre === null) return;
    gestureStartRef.current = null;
    draggingRef.current = false;
    commitClipOpacityAction(() => useTimelineStore.getState(), itemId, pre, draft);
  };

  const revertGesture = () => {
    const pre = gestureStartRef.current;
    if (pre === null) return;
    gestureStartRef.current = null;
    draggingRef.current = false;
    commitClipOpacityAction(() => useTimelineStore.getState(), itemId, pre, pre);
  };

  // A window blur / unmount mid-gesture must not strand a preview mutation.
  useEffect(() => {
    const onWindowBlur = () => {
      const pre = gestureStartRef.current;
      if (pre === null) return;
      gestureStartRef.current = null;
      draggingRef.current = false;
      commitClipOpacityAction(() => useTimelineStore.getState(), latestRef.current.itemId, pre, pre);
    };
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('blur', onWindowBlur);
      const pre = gestureStartRef.current;
      if (pre === null) return;
      gestureStartRef.current = null;
      commitClipOpacityAction(() => useTimelineStore.getState(), latestRef.current.itemId, pre, pre);
    };
  }, []);

  const startGesture = () => {
    if (disabledReason !== null) return;
    if (gestureStartRef.current !== null) return;
    // The pre-gesture value is the store's current value, not the draft.
    const found = useTimelineStore.getState()._aggregate.findItem(itemId);
    gestureStartRef.current = found ? found.item.opacity : opacity;
    draggingRef.current = true;
  };

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (disabledReason !== null) return;
    const next = Number(event.target.value);
    if (!Number.isFinite(next)) return;
    startGesture();
    setDraft(next);
    setClipOpacityPreviewAction(() => useTimelineStore.getState(), itemId, next);
  };

  return (
    <div className="ws-inspector-field">
      <label className="ws-inspector-label" htmlFor={sliderId}>
        {copy.opacity}
      </label>
      <div className="ws-inspector-inline">
        <input
          id={sliderId}
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={draft}
          aria-label={copy.opacity}
          title={disabledReason ?? undefined}
          disabled={disabledReason !== null}
          data-testid="clip-opacity-slider"
          onPointerDown={() => {
            if (disabledReason !== null) return;
            startGesture();
          }}
          onKeyDown={() => {
            if (disabledReason !== null) return;
            startGesture();
          }}
          onChange={handleChange}
          onPointerUp={() => {
            if (disabledReason !== null) return;
            commitIfGesture();
          }}
          onKeyUp={() => {
            if (disabledReason !== null) return;
            commitIfGesture();
          }}
          onBlur={() => {
            if (disabledReason !== null) return;
            commitIfGesture();
          }}
          onPointerCancel={() => {
            if (disabledReason !== null) return;
            revertGesture();
          }}
        />
        <span className="ws-tabular">{`${Math.round(draft * 100)}%`}</span>
      </div>
    </div>
  );
}
