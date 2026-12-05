import { Type, type Static } from '@mariozechner/pi-ai';
import type { AgentTool } from '@mariozechner/pi-agent-core';
import type { ToolContext } from '../types';
import type { MaterialItem } from '@/types';
import { toolFetch, parseToolResponse } from './apiHelper';
import { VIDEO_CANDIDATE_NEXT_STEP } from './materializeVideo';
import { storageKeyForMaterial } from './storageKey';
import { FALLBACK_REASON_DESCRIPTION, STOCK_FALLBACK_REASONS, decideStockFallback,
  stampStockProvenance } from './stockFallback';

const parameters = Type.Object({
  query: Type.String({ description: 'Search keywords (English or Chinese — Chinese auto-translated)' }),
  count: Type.Optional(Type.Number({ description: 'Number of results to return (1-15, default 5)' })),
  orientation: Type.Optional(
    Type.Union([
      Type.Literal('landscape'),
      Type.Literal('portrait'),
      Type.Literal('square'),
    ], { description: 'Video orientation filter' })
  ),
  min_duration: Type.Optional(Type.Number({ description: 'Minimum duration in seconds' })),
  max_duration: Type.Optional(Type.Number({ description: 'Maximum duration in seconds' })),
  // 实时意图下必须先走浏览器；确需图库兜底时用它申报理由（spec §3.4）。
  fallback_reason: Type.Optional(Type.Union(
    STOCK_FALLBACK_REASONS.map(reason => Type.Literal(reason)),
    { description: FALLBACK_REASON_DESCRIPTION })),
});
type Params = Static<typeof parameters>;

/**
 * Detect whether a string contains Chinese characters.
 */
function containsChinese(text: string): boolean {
  return /[\u4e00-\u9fff\u3400-\u4dbf]/.test(text);
}

/**
 * Translate a Chinese query to English via the translate-search-query API.
 * Falls back to the original query on failure.
 */
async function translateQuery(context: ToolContext, query: string): Promise<string> {
  try {
    const res = await toolFetch(context, '/api/translate-search-query', {
      method: 'POST',
      timeout: 10_000,
      body: JSON.stringify({ query, taskId: `search-video-${Date.now()}` }),
    });
    if (!res.ok) return query;
    const data = await parseToolResponse<{ translatedQuery?: string }>(res);
    return ('translatedQuery' in data && data.translatedQuery) ? data.translatedQuery : query;
  } catch {
    return query;
  }
}

/** Backend-normalized video search result (from /api/video-search → backend VideoInfo) */
interface VideoSearchResult {
  id: number;
  title: string;
  author: string;
  width: number;
  height: number;
  duration?: number;
  thumbnail?: string;
  video_url?: string;
  candidate_ref?: string;
  download_mode?: 'manual' | 'router';
  config_revision?: string;
}

function mapVideoToMaterial(video: VideoSearchResult, query: string): MaterialItem | null {
  if (!video.video_url) return null;

  return {
    id: `pexels-${video.id}`,
    name: video.title || `${query} - Pexels ${video.id}`,
    type: 'video',
    format: 'mp4',
    size: 0,
    duration: video.duration ?? 0,
    width: video.width,
    height: video.height,
    thumbnailUrl: video.thumbnail || '',
    url: video.video_url,
    createdAt: new Date(),
    tags: [query, 'pexels', '在线素材'],
    description: video.author ? `来自PEXELS的视频素材，作者：${video.author}` : undefined,
    metadata: {
      candidate: true,
      materialized: false,
      source: 'pexels',
      sourceId: String(video.id),
      candidateRef: video.candidate_ref,
      downloadMode: video.download_mode,
      configRevision: video.config_revision,
    },
  };
}

/**
 * A candidate is materialised only once its bytes are on this machine: a
 * Pexels hit has `size: 0` and a remote URL, so it is a candidate
 * (root cause C-6, spec v2 §4.6).
 */
export function createSearchVideoTool(context: ToolContext): AgentTool<typeof parameters> {
  return {
    name: 'search_video',
    label: 'Search Video',
    description:
      'Search the Pexels video library. Returns matching videos and automatically adds them to the material library. ' +
      'Results are metadata-only candidates (size 0, no local bytes) until materialize_video downloads them through the configured video library: check `materialized` before use. ' +
      'Use add_to_track to place them on the timeline.',
    parameters,

    execute: async (toolCallId, params: Params) => {
      // S3 兜底闸门：实时意图 + 无理由 → 直接拒绝，不发网络请求。
      const sourcing = decideStockFallback(context, params.fallback_reason);
      if (!sourcing.allowed) {
        const rejection = sourcing.rejection!;
        return { content: [{ type: 'text', text: JSON.stringify(rejection) }], details: rejection };
      }
      const projectId = context.projectId;
      const count = Math.min(Math.max(params.count ?? 5, 1), 15);

      // Auto-translate Chinese keywords
      let searchQuery = params.query.trim();
      if (containsChinese(searchQuery)) {
        searchQuery = await translateQuery(context, searchQuery);
      }

      try {
        // Build request body matching the existing /api/video-search POST contract
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const body: Record<string, any> = {
          query: searchQuery,
          max_videos: count,
        };
        if (params.orientation && params.orientation !== 'square') {
          body.orientation = params.orientation;
        } else if (params.orientation === 'square') {
          // Pexels API doesn't support 'square' directly; omit to get mixed
          body.orientation = 'mixed';
        }

        const res = await toolFetch(context, '/api/video-search', {
          method: 'POST',
          timeout: 15_000,
          body: JSON.stringify(body),
        });

        if (!res.ok) {
          let detail = '';
          try { detail = await res.text(); } catch { /* ignore read errors */ }
          const result = { success: false, message: `Video search failed (HTTP ${res.status})${detail ? `: ${detail.slice(0, 200)}` : ''}` };
          return { content: [{ type: 'text', text: JSON.stringify(result) }], details: result };
        }

        const data = await parseToolResponse<{
          success: boolean;
          message?: string;
          videos?: VideoSearchResult[];
        }>(res);

        if (!data.success) {
          const result = { success: false, message: ('message' in data && data.message) || 'Video search returned an error' };
          return { content: [{ type: 'text', text: JSON.stringify(result) }], details: result };
        }

        const videos: VideoSearchResult[] = ('videos' in data && data.videos) ? data.videos : [];

        // Apply duration filters client-side
        let filtered = videos;
        if (params.min_duration != null) {
          filtered = filtered.filter(v => (v.duration ?? 0) >= (params.min_duration ?? 0));
        }
        if (params.max_duration != null) {
          filtered = filtered.filter(v => (v.duration ?? 0) <= (params.max_duration ?? Infinity));
        }

        if (filtered.length === 0) {
          const result = {
            success: true,
            materials: [],
            total_found: 0,
            materialized: false,
            message: `No videos found for '${searchQuery}'`,
            searchQuery,
          };
          return { content: [{ type: 'text', text: JSON.stringify(result) }], details: result };
        }

        context.abortSignal?.throwIfAborted();
        if (context.projectId !== projectId) {
          const result = { success: false, error_code: 'video_project_changed',
            message: 'The project changed while searching for videos.' };
          return { content: [{ type: 'text', text: JSON.stringify(result) }], details: result };
        }
        const candidates = stampStockProvenance(
          filtered.map(v => mapVideoToMaterial(v, searchQuery))
            .filter((m): m is MaterialItem => m !== null), sourcing);
        // Only new candidates are added, so undo cannot remove an older item.
        const materials = candidates.map(candidate => {
          const existing = context.materials.find(m => m.id === candidate.id);
          if (!existing) return candidate;
          if (existing.metadata?.materialized === true && storageKeyForMaterial(existing)) return existing;
          existing.metadata = { ...existing.metadata, ...candidate.metadata };
          return existing;
        });
        const added = materials.filter(m => !context.materials.some(existing => existing.id === m.id));
        if (added.length) context.recordOperation(toolCallId, { type: 'add_materials', materials: added });
        for (const m of materials) {
          if (!context.materials.some(existing => existing.id === m.id)) {
            context.materials.push(m);
          }
        }

        const result = {
          success: true,
          materials: materials.map(m => ({ id: m.id, name: m.name, type: m.type,
            duration: m.duration, width: m.width, height: m.height, url: m.url,
            availability: m.metadata?.materialized === true ? 'ready' : 'candidate',
            materialized: m.metadata?.materialized === true,
            candidate_ref: m.metadata?.candidateRef })),
          total_found: materials.length,
          // False means at least one hit still has no bytes on disk.
          materialized: materials.every(m => m.metadata?.materialized === true),
          message: `Found ${materials.length} video(s) for '${searchQuery}'`,
          searchQuery,
          next_step: VIDEO_CANDIDATE_NEXT_STEP,
        };
        return { content: [{ type: 'text', text: JSON.stringify(result) }], details: result };

      } catch (err) {
        const isTimeout = err instanceof DOMException && err.name === 'TimeoutError';
        const message = isTimeout
          ? 'Video search timed out after 15s'
          : `Video search failed: ${err instanceof Error ? err.message : String(err)}`;
        const result = { success: false, message };
        return { content: [{ type: 'text', text: JSON.stringify(result) }], details: result };
      }
    },
  };
}
