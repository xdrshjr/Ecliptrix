import { Type, type Static } from '@mariozechner/pi-ai';
import type { AgentTool } from '@mariozechner/pi-agent-core';
import type { ToolContext } from '../types';
import type { MaterialItem } from '@/types';
import { toolFetch, parseToolResponse } from './apiHelper';
import { FALLBACK_REASON_DESCRIPTION, STOCK_FALLBACK_REASONS, decideStockFallback,
  stampStockProvenance } from './stockFallback';
import { STILL_IMAGE_NEXT_STEP } from './stillGuard';
import { CANDIDATE_NEXT_STEP } from './stillClip';

const parameters = Type.Object({
  query: Type.String({ description: 'Search keywords (English or Chinese — Chinese auto-translated)' }),
  count: Type.Optional(Type.Number({ description: 'Number of results to return (1-15, default 5)' })),
  orientation: Type.Optional(
    Type.Union([
      Type.Literal('landscape'),
      Type.Literal('portrait'),
      Type.Literal('squarish'),
    ], { description: 'Image orientation filter' })
  ),
  color: Type.Optional(Type.String({ description: 'Dominant color filter (e.g. "blue", "red", "green", "black_and_white")' })),
  // 实时意图下必须先走浏览器；确需图库兜底时用它申报理由（spec §3.4）。
  fallback_reason: Type.Optional(Type.Union(
    STOCK_FALLBACK_REASONS.map(reason => Type.Literal(reason)),
    { description: FALLBACK_REASON_DESCRIPTION })),
});
type Params = Static<typeof parameters>;

function containsChinese(text: string): boolean {
  return /[\u4e00-\u9fff\u3400-\u4dbf]/.test(text);
}

async function translateQuery(context: ToolContext, query: string): Promise<string> {
  try {
    const res = await toolFetch(context, '/api/translate-search-query', {
      method: 'POST',
      timeout: 10_000,
      body: JSON.stringify({ query, taskId: `search-image-${Date.now()}` }),
    });
    if (!res.ok) return query;
    const data = await parseToolResponse<{ translatedQuery?: string }>(res);
    return ('translatedQuery' in data && data.translatedQuery) ? data.translatedQuery : query;
  } catch {
    return query;
  }
}

/** Backend-normalized image search result (from /api/image-search → backend ImageInfo) */
interface ImageSearchResult {
  id: string;
  width: number;
  height: number;
  description?: string;
  alt_description?: string;
  regular_url?: string;
  full_url?: string;
  raw_url?: string;
  small_url?: string;
  thumb_url?: string;
  user_name?: string;
}

function mapImageToMaterial(image: ImageSearchResult, query: string): MaterialItem {
  const url = image.regular_url || image.full_url || image.raw_url || '';
  const thumbnailUrl = image.small_url || image.thumb_url || url;

  return {
    id: `unsplash-${image.id}`,
    name: image.alt_description || image.description || `${query} - Unsplash ${image.id}`,
    type: 'image',
    format: 'jpg',
    size: 0,
    width: image.width,
    height: image.height,
    thumbnailUrl,
    url,
    createdAt: new Date(),
    tags: [query, 'unsplash', '在线素材'],
    description: image.user_name ? `来自Unsplash的图片素材，作者：${image.user_name}` : undefined,
    metadata: {
      candidate: true,
      materialized: false,
      source: 'unsplash',
      sourceId: image.id,
    },
  };
}

/**
 * A candidate is materialised only once its bytes are on this machine: an
 * Unsplash hit has `size: 0` and a remote URL, so it is a candidate
 * (root cause C-6, spec v2 §4.6).
 */
export function createSearchImageTool(context: ToolContext): AgentTool<typeof parameters> {
  return {
    name: 'search_image',
    label: 'Search Image',
    description:
      'Search the Unsplash image library. Returns matching images and automatically adds them to the material library. ' +
      'Results are metadata-only candidates (size 0, no local bytes) until download_url writes them: check `materialized` before use. ' +
      'Use add_to_track to place them on the timeline.',
    parameters,

    execute: async (toolCallId, params: Params) => {
      // S3 兜底闸门：实时意图 + 无理由 → 直接拒绝，不发网络请求。
      const sourcing = decideStockFallback(context, params.fallback_reason);
      if (!sourcing.allowed) {
        const rejection = sourcing.rejection!;
        return { content: [{ type: 'text', text: JSON.stringify(rejection) }], details: rejection };
      }
      const count = Math.min(Math.max(params.count ?? 5, 1), 15);

      let searchQuery = params.query.trim();
      if (containsChinese(searchQuery)) {
        searchQuery = await translateQuery(context, searchQuery);
      }

      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const body: Record<string, any> = {
          query: searchQuery,
          max_images: count,
        };
        if (params.orientation) {
          body.orientation = params.orientation;
        }
        if (params.color) {
          body.color = params.color;
        }

        const res = await toolFetch(context, '/api/image-search', {
          method: 'POST',
          timeout: 15_000,
          body: JSON.stringify(body),
        });

        if (!res.ok) {
          let detail = '';
          try { detail = await res.text(); } catch { /* ignore read errors */ }
          const result = { success: false, message: `Image search failed (HTTP ${res.status})${detail ? `: ${detail.slice(0, 200)}` : ''}` };
          return { content: [{ type: 'text', text: JSON.stringify(result) }], details: result };
        }

        const data = await parseToolResponse<{
          success: boolean;
          message?: string;
          images?: ImageSearchResult[];
        }>(res);

        if (!data.success) {
          const result = { success: false, message: ('message' in data && data.message) || 'Image search returned an error' };
          return { content: [{ type: 'text', text: JSON.stringify(result) }], details: result };
        }

        const images: ImageSearchResult[] = ('images' in data && data.images) ? data.images : [];

        if (images.length === 0) {
          const result = {
            success: true,
            materials: [],
            total_found: 0,
            materialized: false,
            message: `No images found for '${searchQuery}'`,
            searchQuery,
          };
          return { content: [{ type: 'text', text: JSON.stringify(result) }], details: result };
        }

        const materials = stampStockProvenance(
          images.map(img => mapImageToMaterial(img, searchQuery)), sourcing);
        context.recordOperation(toolCallId, { type: 'add_materials', materials });
        for (const m of materials) {
          if (!context.materials.some(existing => existing.id === m.id)) {
            context.materials.push(m);
          }
        }

        const result = {
          success: true,
          materials: materials.map(m => ({ id: m.id, name: m.name, type: m.type,
            width: m.width, height: m.height, url: m.url,
            availability: 'candidate', materialized: false })),
          total_found: materials.length,
          // False means at least one hit still has no bytes on disk.
          materialized: false,
          message: `Found ${materials.length} image(s) for '${searchQuery}'`,
          searchQuery,
          next_step: CANDIDATE_NEXT_STEP,
          still_next_step: STILL_IMAGE_NEXT_STEP,
        };
        return { content: [{ type: 'text', text: JSON.stringify(result) }], details: result };

      } catch (err) {
        const isTimeout = err instanceof DOMException && err.name === 'TimeoutError';
        const message = isTimeout
          ? 'Image search timed out after 15s'
          : `Image search failed: ${err instanceof Error ? err.message : String(err)}`;
        const result = { success: false, message };
        return { content: [{ type: 'text', text: JSON.stringify(result) }], details: result };
      }
    },
  };
}
