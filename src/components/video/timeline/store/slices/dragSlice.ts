/**
 * dragSlice — Drag and resize interaction state.
 *
 * Integrates the XState drag machine and material drop machine to
 * manage drag/resize lifecycle and material-onto-track drag-over state.
 *
 * The drag actor is created lazily on the first interaction and
 * subscribes to state changes to keep the Zustand-side derived fields
 * (isDragging, isResizing, dragPreview) in sync.
 */

import type { StateCreator } from 'zustand';
import type { ActorRefFrom } from 'xstate';
import {
  dragMachine,
  createDragActor,
  isDragging as isDraggingQuery,
  isResizing as isResizingQuery,
  isInteracting as isInteractingQuery,
  getDragPreview as getDragPreviewQuery,
  isCommitted as isCommittedQuery,
} from '../../domain';
import type {
  DragContext,
  DragSnapshot,
  PointerDownEvent,
  PointerMoveEvent,
  PointerUpEvent,
} from '../../domain';
import { DragCalculationService } from '../../domain';
import type { TimelineStore } from '../useTimelineStore';
import { moveItemAction } from '../actions/moveItem';
import { reorderItemAction } from '../actions/reorderItem';
import { resizeItemAction } from '../actions/resizeItem';
import { magneticInsertIndex } from '../../domain/services/MagneticInsertion';
import { fitMove, lanePeersOf } from '../../domain/services/FreeLaneRules';
import { swapItemsAction } from '../actions/swapItems';
import { isEditLocked } from '../editLock';

// ---------------------------------------------------------------------------
// Drag preview shape (plain object for React)
// ---------------------------------------------------------------------------

export interface DragPreviewData {
  itemId: string;
  startTime: number;
  duration: number;
  /** Track under the pointer (move drags only); null outside any lane. */
  targetTrackId?: string | null;
}

// ---------------------------------------------------------------------------
// Material drag-over shape
// ---------------------------------------------------------------------------

export interface MaterialDragOverData {
  trackId: string;
  materialType: string;
  isCompatible: boolean;
}

// ---------------------------------------------------------------------------
// Slice state + actions interface
// ---------------------------------------------------------------------------

export interface DragSlice {
  _dragActor: ActorRefFrom<typeof dragMachine> | null;

  // Derived convenience state
  isDragging: boolean;
  isResizing: boolean;
  /** True when the drag machine is in any non-idle state (including detecting). */
  isInteracting: boolean;
  dragPreview: DragPreviewData | null;

  /**
   * When a drag-move preview's center falls inside the middle 60% of another
   * item on the same video/audio track, that item's id is held here so the
   * UI can highlight it and the commit path can trigger a swap instead of a
   * plain move. Null when no swap target is under the pointer or the drag
   * is a resize/subtitle/locked-track interaction.
   */
  swapTargetItemId: string | null;

  // Material drag-over state (HTML5 DnD from material panel)
  materialDragOver: MaterialDragOverData | null;

  // Item drag/resize actions
  startDrag: (event: PointerDownEvent) => void;
  updateDrag: (event: PointerMoveEvent) => void;
  endDrag: (event: PointerUpEvent) => void;
  cancelDrag: () => void;

  // Material drag-over actions
  setMaterialDragOver: (trackId: string, materialType: string, isCompatible: boolean) => void;
  clearMaterialDragOver: () => void;

  // Cleanup
  disposeDragActor: () => void;
}

// ---------------------------------------------------------------------------
// Commit decisions (pure)
// ---------------------------------------------------------------------------

const CHANGE_EPSILON_SECONDS = 1e-6;

type CommitContext = Pick<DragContext, 'trackId' | 'originalStartTime' | 'originalDuration'>;

type SetStore = (partial: Partial<TimelineStore>) => void;

/** The pointer finished over a different lane than the clip started on. */
function isCrossTrackMove(preview: DragPreviewData, context: CommitContext): boolean {
  return !!preview.targetTrackId && preview.targetTrackId !== context.trackId;
}

/** A move commit changes something: another lane, a swap, or a new start time. */
function hasMoveChanged(
  preview: DragPreviewData,
  context: CommitContext,
  swapTargetId: string | null,
): boolean {
  if (isCrossTrackMove(preview, context)) return true;
  if (swapTargetId !== null && swapTargetId !== preview.itemId) return true;
  return Math.abs(preview.startTime - context.originalStartTime) > CHANGE_EPSILON_SECONDS;
}

/** A trim commit changes the clip's start or length. */
function hasResizeChanged(preview: DragPreviewData, context: CommitContext): boolean {
  return (
    Math.abs(preview.startTime - context.originalStartTime) > CHANGE_EPSILON_SECONDS ||
    Math.abs(preview.duration - context.originalDuration) > CHANGE_EPSILON_SECONDS
  );
}

// ---------------------------------------------------------------------------
// Drag preview (view state, never the aggregate) + commit decisions
// ---------------------------------------------------------------------------

/**
 * Swap target for the current preview, or null. Pure: reads the flat `tracks`
 * the store already holds, so it can be computed inside the actor
 * subscription and folded into the same single `set` as the rest of the
 * derived drag state (one store notification per pointer move).
 *
 * Only a same-track move can swap: a trim never means "swap", and a
 * cross-track move is heading for another lane rather than exchanging places
 * with a neighbour on this one.
 */
function resolveSwapTarget(
  state: TimelineStore,
  snapshot: DragSnapshot,
): string | null {
  const preview = getDragPreviewQuery(snapshot);
  if (!preview || !isDraggingQuery(snapshot)) return null;
  const context = snapshot.context;
  if (context.interactionType !== 'move') return null;
  const crossTrack = !!preview.targetTrackId && preview.targetTrackId !== context.trackId;
  if (crossTrack) return null;
  return DragCalculationService.findSwapTarget(
    state.tracks,
    preview.itemId,
    { startTime: preview.startTime, duration: preview.duration },
  );
}

const isMagneticLane = (type: string): boolean => type === 'video' || type === 'audio';

/**
 * A release on the clip's own lane. Magnetic lanes take the slot the preview
 * start points at (TL3-01); free lanes go through moveItemAction, which fits
 * a caption into a gap (TL3-04).
 */
function commitSameTrackMove(get: () => TimelineStore, preview: DragPreviewData): void {
  const found = get()._aggregate.findItem(preview.itemId);
  if (!found) return;
  if (isMagneticLane(found.track.type)) {
    const peers = lanePeersOf(found.track);
    reorderItemAction(get, preview.itemId, magneticInsertIndex(peers, preview.itemId, preview.startTime));
    return;
  }
  moveItemAction(get, preview.itemId, preview.startTime);
}

/** The target lane exists, both lanes are unlocked and the target accepts the clip. */
function canTransferTo(get: () => TimelineStore, itemId: string, targetTrackId: string): boolean {
  const aggregate = get()._aggregate;
  const found = aggregate.findItem(itemId);
  const target = aggregate.findTrack(targetTrackId);
  if (!found || !target || found.track.isLocked || target.isLocked) return false;
  return target.canAcceptMaterial(found.item.originalMaterialType ?? found.item.type);
}

function commitCrossTrackMove(get: () => TimelineStore, preview: DragPreviewData): void {
  const targetTrackId = preview.targetTrackId as string;
  // A lane that cannot take the clip (locked / incompatible) leaves it on its
  // own lane, committed like any same-lane release: nothing is recorded when
  // it keeps its slot, and it is not selected as if it had moved (TL3-02).
  if (!canTransferTo(get, preview.itemId, targetTrackId)) {
    commitSameTrackMove(get, preview);
    return;
  }
  const aggregate = get()._aggregate;
  const target = aggregate.findTrack(targetTrackId)!;
  let startTime = preview.startTime;
  if (target.type === 'subtitle') {
    const duration = aggregate.findItem(preview.itemId)!.item.duration.value;
    const fitted = fitMove(lanePeersOf(target), preview.itemId, startTime, duration);
    if (fitted === null) return;
    startTime = fitted;
  }

  const state = get();
  state.recordAction('MOVE_ITEM', { itemId: preview.itemId, newStartTime: startTime, targetTrackId });
  state.moveItem(preview.itemId, startTime, false, targetTrackId);
  const landed = get()._aggregate.findItem(preview.itemId)?.track.id === targetTrackId;
  if (landed && isMagneticLane(target.type)) {
    // Same history entry: the drop point picks the slot on the new lane too.
    const index = magneticInsertIndex(lanePeersOf(target), preview.itemId, preview.startTime);
    get()._aggregate.reorderMagneticItem(preview.itemId, index);
  }
  state.autoOrganize();
  if (landed) {
    // Fix C: autoOrganize repacks the target flush-from-0, so a short clip
    // dropped next to a long one lands past the viewport and reads as "lost".
    // Select it and scroll it into view so the transfer is observable.
    state.selectItem(preview.itemId);
    state.requestScrollItemIntoView(preview.itemId);
  }
  get().captureNextState();
}

function commitMove(
  get: () => TimelineStore,
  set: SetStore,
  context: DragContext,
  preview: DragPreviewData,
): void {
  const state = get();
  const swapTargetId = state.swapTargetItemId;

  // Why this stays: updateDrag no longer writes the aggregate (fix A1), so
  // the item still sits at its pre-drag startTime and this call is an
  // idempotent re-assert of that baseline. It is kept rather than deleted
  // because it also owns two non-preview semantics: a release at the origin
  // is not an edit, and a commit refused by the edit lock leaves no dirty
  // data behind.
  state.moveItem(preview.itemId, context.originalStartTime, false);

  // Releasing at the origin is not an edit, and the agent may have taken the
  // timeline mid-gesture.
  if (isEditLocked(get()) || !hasMoveChanged(preview, context, swapTargetId)) return;

  if (isCrossTrackMove(preview, context)) {
    // Cross-track transfers skip the swap branch: findSwapTarget only scans
    // the source track, so a swap target held here is stale.
    commitCrossTrackMove(get, preview);
  } else if (swapTargetId !== null && swapTargetId !== preview.itemId) {
    // Dispatch as a swap; swapItemsAction records history + auto-organizes.
    swapItemsAction(get, preview.itemId, swapTargetId);
    set({ swapTargetItemId: null });
  } else {
    commitSameTrackMove(get, preview);
  }
}

function commitResize(
  get: () => TimelineStore,
  context: DragContext,
  preview: DragPreviewData,
): void {
  if (!hasResizeChanged(preview, context)) return;
  const edge = context.interactionType === 'resize-start' ? 'start' : 'end';
  const position = edge === 'start' ? preview.startTime : preview.startTime + preview.duration;
  // resizeItemAction owns the lock check, history, trim, camera-motion window
  // shift and auto-organize; the drag path used to bypass all of it (TL2-02).
  resizeItemAction(get, preview.itemId, edge, position);
}

/**
 * Apply a committed interaction. Nothing is recorded when nothing changed,
 * and a clip that vanished mid-drag (undo, delete or an external replace
 * landed under the gesture) is left alone (TL2-18).
 */
function commitInteraction(get: () => TimelineStore, set: SetStore, snapshot: DragSnapshot): void {
  const preview = getDragPreviewQuery(snapshot);
  if (!preview || get()._aggregate.findItem(preview.itemId) === null) return;
  const { context } = snapshot;
  if (context.interactionType === 'move') {
    commitMove(get, set, context, preview);
  } else if (context.interactionType === 'resize-start' || context.interactionType === 'resize-end') {
    commitResize(get, context, preview);
  }
}

// ---------------------------------------------------------------------------
// Internal: ensure the drag actor exists and is started
// ---------------------------------------------------------------------------

function ensureDragActor(
  get: () => TimelineStore,
  set: SetStore,
): ActorRefFrom<typeof dragMachine> {
  const existing = get()._dragActor;
  if (existing) return existing;

  const actor = createDragActor();

  // Subscribe to state changes to sync derived fields.
  //
  // One pointer move must produce at most ONE store notification (analysis
  // acceptance gate), so the swap highlight is resolved here and shipped in
  // the same `set` instead of being a second `set` from updateDrag. The
  // aggregate is never touched: `set` only writes view state.
  actor.subscribe((snapshot) => {
    const nextSwapTarget = resolveSwapTarget(get(), snapshot);
    set({
      isDragging: isDraggingQuery(snapshot),
      isResizing: isResizingQuery(snapshot),
      isInteracting: isInteractingQuery(snapshot),
      dragPreview: getDragPreviewQuery(snapshot),
      swapTargetItemId: isCommittedQuery(snapshot)
        ? get().swapTargetItemId
        : nextSwapTarget,
    });

    // Reaching `committed` must ALWAYS end with COMMIT_COMPLETE. It used to be
    // sent only when a preview existed, so a flick released right after the
    // threshold parked the machine in `committed` and killed every later drag
    // of the session (TL2-16).
    if (isCommittedQuery(snapshot)) {
      commitInteraction(get, set, snapshot);
      if (get().swapTargetItemId !== null) {
        set({ swapTargetItemId: null });
      }
      actor.send({ type: 'COMMIT_COMPLETE' });
    }
  });

  actor.start();
  set({ _dragActor: actor } as Partial<TimelineStore>);
  return actor;
}

// ---------------------------------------------------------------------------
// Slice factory
// ---------------------------------------------------------------------------

export const createDragSlice: StateCreator<
  TimelineStore,
  [],
  [],
  DragSlice
> = (set, get) => ({
  _dragActor: null,
  isDragging: false,
  isResizing: false,
  isInteracting: false,
  dragPreview: null,
  swapTargetItemId: null,
  materialDragOver: null,

  startDrag: (event: PointerDownEvent) => {
    // Refuse at the source: a drag begun under the agent's lock would still
    // publish a preview the commit must refuse, so it is refused at the
    // source as well. The preview is view state: refusing here keeps the
    // store quiet instead of letting a locked timeline animate.
    if (isEditLocked(get())) return;
    const actor = ensureDragActor(get, set);
    actor.send(event);
  },

  updateDrag: (event: PointerMoveEvent) => {
    const actor = get()._dragActor;
    if (!actor) return;

    // The machine owns the preview and the actor subscription publishes it
    // together with the swap highlight in a single `set`; the aggregate is
    // deliberately NOT written here (analysis fix A1). A preview is view
    // state, not data. Writing it back every frame rebuilt `tracks` and every
    // item object, so the whole timeline re-rendered, the segment-link
    // derivation re-ran and autosave de-duplication was defeated, which is why
    // dragging slowed down with many clips. `dragPreview` still tells the UI
    // where to draw the clip; the commit path writes the position once, on
    // release.
    actor.send(event);
  },

  endDrag: (event: PointerUpEvent) => {
    const actor = get()._dragActor;
    if (!actor) return;
    actor.send(event);
    // Committed branch (in ensureDragActor) will clear swapTargetItemId
    // after dispatching swap-or-move, so no clean-up here.
  },

  cancelDrag: () => {
    const actor = get()._dragActor;
    if (!actor) return;
    // Nothing to roll back: the preview never reached the aggregate (fix A2),
    // so ESC only clears the machine and the swap highlight. The old
    // moveItem(originalStartTime, true) call existed solely to undo the
    // per-frame preview writes that updateDrag no longer makes.
    actor.send({ type: 'ESCAPE' });

    if (get().swapTargetItemId !== null) {
      set({ swapTargetItemId: null } as Partial<TimelineStore>);
    }
  },

  setMaterialDragOver: (trackId: string, materialType: string, isCompatible: boolean) => {
    set({
      materialDragOver: { trackId, materialType, isCompatible },
    });
  },

  clearMaterialDragOver: () => {
    set({ materialDragOver: null });
  },

  disposeDragActor: () => {
    const actor = get()._dragActor;
    if (actor) {
      actor.stop();
      set({
        _dragActor: null,
        isDragging: false,
        isResizing: false,
        isInteracting: false,
        dragPreview: null,
        swapTargetItemId: null,
      } as Partial<TimelineStore>);
    }
  },
});
