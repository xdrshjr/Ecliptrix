import { z } from 'zod';
import { EffectError } from '@/types/effects';
import { fromWireEffectDraft } from '@/lib/api/effects';
import type { ToolContext } from '../types';
import { effectId, effectUuid, effectText, effectRequest, effectProjectPath,
  makeEffectTool, strictObject, assertEffectDraftSettled,
  EffectRecoveryError, EffectRecoveryUnavailableError } from './effectsCatalogTools';
import { getEffectsTargets } from './effectsDraftTools';

export const draftIdSchema = effectUuid;
export const expectedVersionSchema = z.number().int().positive();
export const draftSummarySchema = z.object({
  draft_id: effectUuid,
  name: effectText(100),
  version: z.number().int().positive(),
  created_at: z.string().min(1).max(64),
  updated_at: z.string().min(1).max(64),
  last_succeeded_job_id: effectUuid.nullable().optional(),
}).strip();

const LIST_EFFECT_DRAFTS_MAX_BYTES = 12 * 1024;
const GET_EFFECT_DRAFT_MAX_BYTES = 24 * 1024;
const bytes = (value: unknown) =>
  new TextEncoder().encode(JSON.stringify(value)).length;

function assertNoUnsettledRenderForDraft(context: ToolContext, draftId: string,
  toolCallId: string): void {
  const pending = context.effectsPendingRenders
    ? Array.from(context.effectsPendingRenders.values())
      .find(item => item.recovery.draftId === draftId)
    : undefined;
  if (pending) throw new EffectRecoveryError(toolCallId, pending.recovery);
  if (context.effectsRenderRecoveryIncomplete?.has(draftId)) {
    throw new EffectRecoveryUnavailableError(context, toolCallId, draftId, 'render');
  }
}

export function createEffectsDraftQueryTools(context: ToolContext) {
  return [
    makeEffectTool({ context, name: 'list_effect_drafts',
      description: "List this project's saved effect drafts, newest first: draft_id, "
        + 'name, version, last_succeeded_job_id. Pass draft_id as draftId; page with '
        + 'cursor from next_cursor.',
      schema: strictObject({ cursor: effectId.optional(),
        limit: z.number().int().min(1).max(12).optional() }),
      run: async (_, params) => {
        const query = new URLSearchParams({ page_size: String(params.limit ?? 12) });
        if (params.cursor) query.set('cursor', params.cursor);
        const page = await effectRequest(context,
          `${effectProjectPath(context, '/drafts')}?${query}`);
        const items = z.array(draftSummarySchema).max(params.limit ?? 12)
          .parse(page.items);
        const result = { success: true, items, next_cursor: page.next_cursor };
        if (bytes(result) > LIST_EFFECT_DRAFTS_MAX_BYTES) {
          throw new EffectError('EFFECT_RESULT_TOO_LARGE');
        }
        return result;
      } }),
    makeEffectTool({ context, name: 'get_effect_draft',
      description: 'Read one saved draft: version, full document, renderability, '
        + 'readOnly. When readOnly is true it is deleted: do not update or delete. '
        + 'Else use this version to update or delete.',
      schema: strictObject({ draftId: draftIdSchema }),
      run: async (id, params) => {
        assertEffectDraftSettled(context, params.draftId, id);
        const wire = await effectRequest(context, effectProjectPath(context,
          `/drafts/${encodeURIComponent(params.draftId)}`));
        const draft = fromWireEffectDraft(wire);
        if (draft.projectId !== context.projectId || draft.id !== params.draftId) {
          throw new EffectError('EFFECT_NOT_FOUND');
        }
        const result = { success: true, schemaVersion: 1,
          projectId: context.projectId, draftId: draft.id, name: draft.name,
          version: draft.version, renderability: draft.renderability,
          readOnly: draft.readOnly, deletedAt: draft.deletedAt ?? null,
          createdAt: draft.createdAt, updatedAt: draft.updatedAt,
          document: draft.document };
        if (bytes(result) > GET_EFFECT_DRAFT_MAX_BYTES) {
          throw new EffectError('EFFECT_RESULT_TOO_LARGE');
        }
        return result;
      } }),
    makeEffectTool({ context, name: 'delete_effect_draft',
      description: 'Soft-delete a draft with expectedVersion from get_effect_draft. '
        + 'Blocked while write/render unresolved; 409: re-read version; '
        + '404/readOnly: gone, list_effect_drafts, no recreate.',
      schema: strictObject({ draftId: draftIdSchema,
        expectedVersion: expectedVersionSchema }),
      run: async (id, params) => {
        assertEffectDraftSettled(context, params.draftId, id);
        assertNoUnsettledRenderForDraft(context, params.draftId, id);
        const wire = await effectRequest(context, effectProjectPath(context,
          `/drafts/${encodeURIComponent(params.draftId)}`),
        { method: 'DELETE', body: { expected_version: params.expectedVersion } });
        const draft = fromWireEffectDraft(wire);
        if (draft.projectId !== context.projectId || draft.id !== params.draftId
          || draft.version !== params.expectedVersion || !draft.readOnly) {
          throw new EffectError('EFFECT_VERSION_CONFLICT');
        }
        getEffectsTargets(context).drafts.delete(params.draftId);
        context.effectsRecoveryIncomplete?.delete(params.draftId);
        context.effectsRenderRecoveryIncomplete?.delete(params.draftId);
        return { success: true, schemaVersion: 1, projectId: context.projectId,
          toolCallId: id, draftId: draft.id,
          deletedVersion: params.expectedVersion, deletedAt: draft.deletedAt ?? null };
      } }),
  ];
}
