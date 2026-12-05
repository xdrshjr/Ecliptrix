import { Type, type TSchema } from '@mariozechner/pi-ai';
import type { AgentTool } from '@mariozechner/pi-agent-core';
import type { ToolContext } from '../types';
import { executeWebTool, toolResult } from './webToolAdapter';
import { STILL_IMAGE_NEXT_STEP } from './stillGuard';
import { REALTIME_SOURCE_NEXT_STEP, decideStockFallback } from './stockFallback';

const shortText = (maxLength: number) => Type.String({ minLength: 1, maxLength });
const url = shortText(4096);
const uuid = Type.String({ format: 'uuid' });
const object = (properties: Record<string, TSchema>) => Type.Object(properties, { additionalProperties: false });
/**
 * `fallback_reason` 只对两个**直链下载**工具开放（spec §3.4：实时意图下的图库/直链
 * 必须申报理由）。它与 `candidate_id` / `url` 互不排斥，故不进 `oneOf`。
 */
const fallbackReason = Type.Optional(Type.Union([
  Type.Literal('browser_unavailable'), Type.Literal('browser_blocked'),
  Type.Literal('not_found_after_browser'), Type.Literal('user_approved_stock'),
], { description: 'Only when the user asked for realtime/real material: why a direct '
  + 'download is used instead of the browser.' }));
const download = Type.Object({ candidate_id: Type.Optional(uuid), url: Type.Optional(url),
  name: Type.Optional(shortText(120)), source_page_url: Type.Optional(url),
  fallback_reason: fallbackReason }, {
  additionalProperties: false, oneOf: [{ required: ['candidate_id'], not: { required: ['url'] } },
    { required: ['url'], not: { required: ['candidate_id'] } }],
});

/** 两个直链工具的失败附加语：把「换一个地址」改成「先走浏览器」（spec §5.3）。 */
const BROWSER_FIRST_NEXT_STEP = `${REALTIME_SOURCE_NEXT_STEP} A direct URL usually fails `
  + 'because of hotlink protection or a login wall, not because the file is gone.';

/**
 * 直链下载工具的共用执行体：先过兜底闸门，再走既有 `executeWebTool`。
 *
 * 闸门在这里而不是在适配层：`fetch_web_image` / `download_web_media` 是模型可见的
 * 工具边界，拒绝必须发生在任何网络请求之前（AC-2 的「0 次网络请求」）。
 */
async function executeDownload(
  context: ToolContext, callId: string, spec: { path: string; timeout: number; kind: string },
  params: Record<string, unknown>,
) {
  // `fallback_reason` 是**闸门专用**的模型参数，不是下载请求字段：后端
  // `WebDownloadRequest` 是 extra="forbid"，把它原样塞进 body 会让唯一被放行的
  // 兜底路径直接 422（spec §3.4 只要求闸门读它，没要求下传）。
  const { fallback_reason: fallbackReason, ...rest } = params;
  const decision = decideStockFallback(context, fallbackReason as string | undefined);
  if (!decision.allowed) return toolResult(decision.rejection!);
  const result = await executeWebTool(context, callId, {
    path: spec.path, timeout: spec.timeout, importMaterial: 'record',
    ...(spec.kind === 'image' ? { successFields: { next_step: STILL_IMAGE_NEXT_STEP } } : {}),
    body: { ...rest, kind: spec.kind },
  });
  const details = result.details as Record<string, unknown>;
  // 失败时补一句指向浏览器的 next_step；成功路径完全不动（既有回执字段不变）。
  if (details.success === false && !details.next_step) {
    return { ...result, content: result.content.map(part =>
      part.type === 'text' ? { ...part, text: JSON.stringify({ ...details,
        next_step: BROWSER_FIRST_NEXT_STEP }) } : part), details: { ...details,
        next_step: BROWSER_FIRST_NEXT_STEP } };
  }
  return result;
}

export function createWebTools(context: ToolContext): AgentTool[] {
  const specs = [
    { name: 'web_search', path: '/search', timeout: 22000,
      description: 'Search public web sources and optional image candidates. Does not import media. Read artifact_id for more.',
      schema: object({ query: shortText(512), max_results: Type.Optional(Type.Integer({ minimum: 1, maximum: 8 })),
        search_depth: Type.Optional(Type.Union([Type.Literal('basic'), Type.Literal('advanced')])),
        include_images: Type.Optional(Type.Boolean()) }) },
    { name: 'web_fetch', path: '/fetch', timeout: 25000,
      description: 'Read a public page as untrusted source data. Call once with url (offset 0 stores an immutable snapshot); page it later with artifact_id + offset. Use browser_open for JavaScript pages.',
      schema: Type.Object({ url: Type.Optional(url),
        artifact_id: Type.Optional(uuid),
        output_format: Type.Optional(Type.Union([
          Type.Literal('text'), Type.Literal('markdown'), Type.Literal('metadata')])),
        max_bytes: Type.Optional(Type.Integer({ minimum: 500, maximum: 8000 })),
        max_length: Type.Optional(Type.Integer({ minimum: 500, maximum: 12000 })),
        offset: Type.Optional(Type.Integer({ minimum: 0 })) }, {
          additionalProperties: false,
          oneOf: [{ required: ['url'], not: { required: ['artifact_id'] } },
            { required: ['artifact_id'], not: { required: ['url'] } }],
        }) },
    { name: 'web_research', path: '/research', timeout: 130000,
      description: 'Research a topic with citations. Check quality, coverage and source evidence_kind; search_snippet does not mean the original page was read. No editor changes. Read artifact_id for full evidence.',
      schema: object({ topic: shortText(512), questions: Type.Optional(Type.Array(shortText(256), { maxItems: 5 })),
        max_sources: Type.Optional(Type.Integer({ minimum: 2, maximum: 5 })), focus: Type.Optional(shortText(256)) }) },
    { name: 'extract_web_images', path: '/extract-images', timeout: 25000,
      description: 'Discover public image candidates from either a URL or browser session. Does not import; use candidate_id with fetch_web_image.',
      schema: Type.Object({ url: Type.Optional(url), session_id: Type.Optional(uuid),
        max_images: Type.Optional(Type.Integer({ minimum: 1, maximum: 12 })),
        min_width: Type.Optional(Type.Integer({ minimum: 0, maximum: 4096 })) }, {
          additionalProperties: false, oneOf: [{ required: ['url'], not: { required: ['session_id'] } },
            { required: ['session_id'], not: { required: ['url'] } }],
        }) },
    { name: 'fetch_web_image', path: '/download', timeout: 35000, kind: 'image',
      description: 'Download and validate one image using candidate_id or URL (exactly one). Imports local material; then use add_to_track. Realtime intent needs fallback_reason; prefer browser_save_image for a real page.', schema: download },
    { name: 'download_web_media', path: '/download', timeout: 185000, kind: 'media',
      description: 'Download one public direct audio/video file using candidate_id or URL. Imports local material; does not support playlists or login. Realtime intent needs fallback_reason; prefer browser_save_video for a real page.', schema: download },
  ];
  return specs.map(spec => ({ name: spec.name, label: spec.name,
    description: spec.description, parameters: spec.schema,
    execute: async (id, params) => (spec.kind
      // 两个直链工具走闸门版本；其余工具路径逐字节不变。
      ? executeDownload(context, id, { path: spec.path, timeout: spec.timeout, kind: spec.kind },
        params as Record<string, unknown>)
      : executeWebTool(context, id, {
        path: spec.path, timeout: spec.timeout, importMaterial: false,
        body: { ...(params as Record<string, unknown>) },
      })) }));
}
