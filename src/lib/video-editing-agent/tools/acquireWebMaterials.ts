import { Type } from '@mariozechner/pi-ai';
import type { AgentTool } from '@mariozechner/pi-agent-core';
import type { MaterialItem } from '@/types';
import type { ToolContext } from '../types';
import { sanitizeResearchValue } from '../researchEventSanitizer';
import { RESULT_BYTE_CAP, executeWebTool } from './webToolAdapter';
import { mapWithConcurrency } from './boundedConcurrency';

/**
 * `acquire_web_materials`：`download_web_media` / `fetch_web_image` 的批量形态。
 *
 * 不是新的下载实现，而是对 `executeWebTool` 的有界并发编排：每件走 `'collect'`
 * 模式取回规范化素材，全部结束后合并为**一次** `add_materials`（一个 toolCallId
 * 至多挂一个 operation）。设计基线：
 * docs/plans/agent-research-crew-and-context-memory/spec.md §3.2。
 */

const MAX_ITEMS = 6;
const MAX_PARALLEL = 3;
/** 不设单 run call id 上限（长任务可无限次获取素材）。 */
const CALL_ID_CEILING = Number.POSITIVE_INFINITY;
const BATCH_DEADLINE_MS = 240_000;
const PROGRESS_THROTTLE_MS = 250;
const IMAGE_TIMEOUT_MS = 35_000;
const MEDIA_TIMEOUT_MS = 185_000;
/**
 * 同一批 `kind='page_media'` 最多 3 条（agent-realtime-material-sourcing spec P1-5 / AC-17）。
 *
 * 并发是 3、单条超时 190 s、批总截止 `BATCH_DEADLINE_MS` 240 s：3 条恰好一波完成；
 * 允许 6 条时第 2 波必然撞截止被 `skipped: batch_deadline`，所以卡在 schema 的
 * `maxItems` 层面而不是靠提示词劝阻。本轮不动 `BATCH_DEADLINE_MS`。
 */
const MAX_PAGE_MEDIA_ITEMS = 3;
const RUN_LOST_CODES = new Set(['research_unavailable', 'run_closed']);

type ItemKind = 'image' | 'media' | 'page_media';
type ItemStatus = 'ready' | 'already_in_library' | 'failed' | 'skipped';

interface AcquireItemInput {
  kind: ItemKind; candidate_id?: string; url?: string;
  /** `kind='page_media'` 必填：来自 `browser_read {media|images}` 的会话。 */
  session_id?: string;
  /** `kind='page_media'` 且取视频时使用；与 `image_id` 二选一。 */
  video_id?: string;
  /** `kind='page_media'` 且取图片时使用；与 `video_id` 二选一。 */
  image_id?: string;
  name?: string; source_page_url?: string;
}

interface AcquireItemResult {
  index: number; status: ItemStatus; kind: ItemKind;
  material_id?: string; name?: string; duration?: number;
  license_status?: 'unknown' | 'declared';
  error_code?: string; retryable?: boolean;
}

const text = (maxLength: number) => Type.String({ minLength: 1, maxLength });
const itemSchema = Type.Object({
  kind: Type.Union([Type.Literal('image'), Type.Literal('media'), Type.Literal('page_media')]),
  candidate_id: Type.Optional(Type.String({ format: 'uuid' })),
  url: Type.Optional(text(4096)),
  session_id: Type.Optional(Type.String({ format: 'uuid' })),
  video_id: Type.Optional(Type.String({ pattern: '^m[1-9][0-9]?$' })),
  image_id: Type.Optional(Type.String({ pattern: '^i[1-9][0-9]?$' })),
  name: Type.Optional(text(120)),
  source_page_url: Type.Optional(text(4096)),
}, {
  additionalProperties: false,
  // 三选一（spec P2-4 / AC-17 第 1 支）：图库候选、公开直链、或页面闭集之一。
  // `page_media` 必须给 session_id 且 video_id/image_id 至少一个，且禁止 candidate_id/url。
  oneOf: [
    { required: ['candidate_id'], not: { required: ['url', 'session_id', 'video_id', 'image_id'] } },
    { required: ['url'], not: { required: ['candidate_id', 'session_id', 'video_id', 'image_id'] } },
    { required: ['session_id', 'kind'],
      not: { required: ['candidate_id', 'url'] },
      anyOf: [{ required: ['video_id'] }, { required: ['image_id'] }] },
  ],
});

const schema = Type.Object({
  items: Type.Array(itemSchema, { minItems: 1, maxItems: MAX_ITEMS }),
  label: Type.Optional(text(60)),
}, { additionalProperties: false });

/** 后端 call id 只接受 `[A-Za-z0-9_-]`；模型给的 tool call id 形态不一。 */
export function sanitizeCallId(id: string): string {
  return id.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 40);
}

function finish(details: Record<string, unknown>) {
  let visible = sanitizeResearchValue(details);
  if (new TextEncoder().encode(JSON.stringify(visible)).length > RESULT_BYTE_CAP) {
    const items = (visible.items as AcquireItemResult[] | undefined)
      ?.map(({ name, ...item }) => { void name; return item; });
    visible = { ...visible, items, truncated: true };
  }
  return { content: [{ type: 'text' as const, text: JSON.stringify(visible) }],
    details: visible };
}

function reject(errorCode: string, nextStep: string) {
  return finish({ success: false, error_code: errorCode, next_step: nextStep });
}

function isHttpUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try { return ['http:', 'https:'].includes(new URL(value).protocol); }
  catch { return false; }
}

/** `page_media` 的闭集 id 形状（与后端与 schema 三层同源）。 */
const VIDEO_ID = /^m[1-9][0-9]?$/;
const IMAGE_ID = /^i[1-9][0-9]?$/;

/** 一条 `page_media`：必须有 session_id，且 video_id / image_id 恰好一个。 */
function validPageMedia(item: AcquireItemInput): boolean {
  if (item.candidate_id !== undefined || item.url !== undefined) return false;
  if (typeof item.session_id !== 'string' || item.session_id.length === 0) return false;
  const hasVideo = typeof item.video_id === 'string' && VIDEO_ID.test(item.video_id);
  const hasImage = typeof item.image_id === 'string' && IMAGE_ID.test(item.image_id);
  return hasVideo !== hasImage;
}

/** 结构校验：任一条非法则整批拒绝，不发任何网络请求。 */
function validateItems(items: unknown): items is AcquireItemInput[] {
  if (!Array.isArray(items) || items.length < 1 || items.length > MAX_ITEMS) return false;
  const valid = items.every((item: AcquireItemInput) => {
    if (item?.kind === 'page_media') return validPageMedia(item);
    const hasId = typeof item?.candidate_id === 'string' && item.candidate_id.length > 0;
    const hasUrl = item?.url !== undefined;
    if (hasId === hasUrl) return false;
    if (hasUrl && !isHttpUrl(item.url)) return false;
    if (item.source_page_url !== undefined && !isHttpUrl(item.source_page_url)) return false;
    return item.kind === 'image' || item.kind === 'media';
  });
  if (!valid) return false;
  // 3 条并发一波搞定；第 4 条必然撞 240 s 批总截止（spec P1-5 / AC-17 第 2 半）。
  return items.filter(item => item.kind === 'page_media').length <= MAX_PAGE_MEDIA_ITEMS;
}

function dedupeKey(item: AcquireItemInput): string {
  if (item.kind === 'page_media') {
    return `page:${item.session_id}:${item.video_id ?? item.image_id}`;
  }
  if (item.candidate_id) return `id:${item.candidate_id}`;
  const parsed = new URL(item.url!);
  parsed.hash = '';
  return `url:${parsed.toString()}`;
}

interface Slot { item: AcquireItemInput; callId: string; runnable: boolean }

function planSlots(items: AcquireItemInput[], parentCallId: string): Slot[] {
  const seen = new Set<string>();
  const base = sanitizeCallId(parentCallId);
  return items.map((item, index) => {
    const key = dedupeKey(item);
    const runnable = !seen.has(key);
    seen.add(key);
    return { item, callId: `${base}-${index}`, runnable };
  });
}

function itemBody(item: AcquireItemInput): Record<string, unknown> {
  // `page_media` 只传闭集 id（`video_id` / `image_id`），**不传 URL**：
  // 后端 `BrowserSaveMediaRequest` 是 `extra="forbid"`，多一个键即 422。
  if (item.kind === 'page_media') {
    return { ...(item.video_id ? { video_id: item.video_id } : { image_id: item.image_id }),
      ...(item.name ? { name: item.name } : {}) };
  }
  return { kind: item.kind,
    ...(item.candidate_id ? { candidate_id: item.candidate_id } : { url: item.url }),
    ...(item.name ? { name: item.name } : {}),
    ...(item.source_page_url ? { source_page_url: item.source_page_url } : {}) };
}

function licenseOf(material: MaterialItem): 'unknown' | 'declared' {
  const status = material.metadata?.provenance?.license_status;
  return status === 'declared' ? 'declared' : 'unknown';
}

interface FailureDetails {
  error_code?: string; failureClass?: string;
  error_details?: { retryable?: boolean; failure_class?: string };
}

function failedResult(index: number, kind: ItemKind, details: FailureDetails): AcquireItemResult {
  const code = details.error_code ?? 'network_error';
  if (code === 'cancelled') {
    return { index, kind, status: 'skipped', error_code: 'cancelled' };
  }
  const failureClass = details.failureClass ?? details.error_details?.failure_class;
  return { index, kind, status: 'failed', error_code: code,
    retryable: details.error_details?.retryable === true || failureClass === 'transient' };
}

/** 进度节流：同一批最多每 250 ms 一条，全部完成的终态必发。 */
function createProgressReporter(context: ToolContext, toolCallId: string, total: number) {
  let done = 0;
  let lastEmitAt = 0;
  return (itemIndex: number, status: ItemStatus) => {
    done += 1;
    const now = Date.now();
    if (done < total && now - lastEmitAt < PROGRESS_THROTTLE_MS) return;
    lastEmitAt = now;
    context.emit?.({ type: 'tool_progress', toolCallId, done, total, itemIndex, status });
  };
}

interface BatchState {
  collected: Map<number, MaterialItem>;
  runLost: boolean;
}

/** `page_media` 的页面闭集路由：视频走 save-video，图片走 save-image。 */
function pageMediaCall(item: AcquireItemInput): { path: string; timeout: number } {
  const session = encodeURIComponent(String(item.session_id));
  return item.video_id
    // 单条媒体超时按 kind 取 190 s（与 browser_save_video 的 T5 档同值）。
    ? { path: `/browser/${session}/save-video`, timeout: MEDIA_TIMEOUT_MS }
    : { path: `/browser/${session}/save-image`, timeout: IMAGE_TIMEOUT_MS };
}

async function runSlot(
  context: ToolContext, slot: Slot, index: number, state: BatchState,
): Promise<AcquireItemResult> {
  const { item } = slot;
  // `page_media` 复用同一 `executeWebTool` 通道：session_id 在 path 上，body 只带
  // 闭集 id（后端 `extra="forbid"`，多一个键即 422）。
  const call = item.kind === 'page_media'
    ? pageMediaCall(item)
    : { path: '/download', timeout: item.kind === 'image' ? IMAGE_TIMEOUT_MS : MEDIA_TIMEOUT_MS };
  const response = await executeWebTool(context, slot.callId, {
    path: call.path, body: itemBody(item), importMaterial: 'collect',
    timeout: call.timeout,
    onMaterial: (material, exists) => {
      if (!exists) state.collected.set(index, material);
    },
  });
  const details = response.details as FailureDetails & { success?: boolean;
    already_in_library?: boolean; material?: { id?: string; name?: string; duration?: number } };
  if (details.success !== true) {
    if (RUN_LOST_CODES.has(details.error_code ?? '')) state.runLost = true;
    return failedResult(index, item.kind, details);
  }
  const material = details.material;
  return { index, kind: item.kind, material_id: material?.id,
    name: material?.name?.slice(0, 120), duration: material?.duration,
    status: details.already_in_library ? 'already_in_library' : 'ready',
    license_status: state.collected.has(index)
      ? licenseOf(state.collected.get(index)!) : undefined };
}

function skippedResult(index: number, kind: ItemKind, code: string): AcquireItemResult {
  return { index, kind, status: 'skipped', error_code: code };
}

function skipReason(context: ToolContext, state: BatchState): string {
  if (context.abortSignal?.aborted) return 'cancelled';
  return state.runLost ? 'run_unavailable' : 'batch_deadline';
}

/** 合并入库：一次 add_materials；取消后不发布（与全工具集的"无迟到发布"约定一致）。 */
function publishCollected(context: ToolContext, parentCallId: string, state: BatchState) {
  const unique = new Map<string, MaterialItem>();
  state.collected.forEach(material => unique.set(material.id, material));
  const materials = Array.from(unique.values()).filter(
    material => !context.materials.some(existing => existing.id === material.id));
  if (!materials.length || context.abortSignal?.aborted) return false;
  context.recordOperation(parentCallId, { type: 'add_materials', materials });
  context.materials.push(...materials);
  return true;
}

function nextStepFor(results: AcquireItemResult[]): string | undefined {
  const retryable = results.filter(r => r.status === 'failed' && r.retryable)
    .map(r => r.index);
  const failed = results.filter(r => r.status === 'failed').length;
  if (!failed) return undefined;
  return retryable.length
    ? `${failed} failed; retry index=${retryable.join(',')} or pick other candidates.`
    : `${failed} failed and not retryable; pick other candidates.`;
}

async function acquire(context: ToolContext, parentCallId: string, rawItems: unknown) {
  const nextSearch = 'Fix the arguments: 1-6 items; each is candidate_id XOR url, or page_media with session_id plus video_id XOR image_id (at most 3 page_media per call).';
  if (!validateItems(rawItems)) return reject('invalid_arguments', nextSearch);
  const slots = planSlots(rawItems, parentCallId);
  const runnable = slots.filter(slot => slot.runnable).length;
  if (context.callBudget.used + runnable > CALL_ID_CEILING) {
    return reject('research_budget_exhausted', 'Continue with already imported materials.');
  }
  const startedAt = Date.now();
  const state: BatchState = { collected: new Map(), runLost: false };
  const report = createProgressReporter(context, parentCallId, slots.length);
  const width = Math.min(MAX_PARALLEL, context.crewRuntime?.globalConcurrency ?? MAX_PARALLEL);
  const canStart = (index: number) => !slots[index].runnable || (
    !context.abortSignal?.aborted && !state.runLost &&
    Date.now() - startedAt < BATCH_DEADLINE_MS);
  const settled = await mapWithConcurrency(slots, width, async (slot, index) => {
    if (!slot.runnable) {
      report(index, 'skipped');
      return skippedResult(index, slot.item.kind, 'duplicate');
    }
    const result = await runSlot(context, slot, index, state);
    report(index, result.status);
    return result;
  }, canStart);
  const results = settled.map((slot, index): AcquireItemResult => {
    if (slot && 'value' in slot) return slot.value;
    const kind = slots[index].item.kind;
    if (slot && 'error' in slot) {
      report(index, 'failed');
      return { index, kind, status: 'failed', error_code: 'network_error', retryable: false };
    }
    report(index, 'skipped');
    return skippedResult(index, kind, skipReason(context, state));
  });
  const published = publishCollected(context, parentCallId, state);
  const count = (status: ItemStatus) => results.filter(r => r.status === status).length;
  return finish({ success: true, requested: slots.length,
    ready: count('ready'), already_in_library: count('already_in_library'),
    failed: count('failed'), skipped: count('skipped'), items: results,
    project_id: context.projectId ?? null, published, next_step: nextStepFor(results) });
}

export function createAcquireWebMaterialsTool(context: ToolContext): AgentTool {
  return {
    name: 'acquire_web_materials', label: 'acquire_web_materials',
    description: 'Download up to 6 public images/audio/video at once (candidate_id XOR URL per item, concurrency 3, partial success) and import them into the library in ONE step. kind=page_media saves a browser_read closed-set id instead: {session_id, video_id|image_id}, max 3 such items per call. Failed items report error_code and retryable. Does not add clips; use add_to_track afterwards. Check license_status; tell the user about unknown.',
    parameters: schema,
    execute: async (id, params) => acquire(context, id, (params as { items?: unknown }).items),
  };
}
