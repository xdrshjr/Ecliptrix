/**
 * cacheRevalidation — pure helpers for the project-open cache revalidation
 * pass (docs/plans/cached-materials-stale-ready-recovery/spec.md §3.4).
 *
 * A persisted `MaterialItem` may still carry `cacheStatus='ready'` plus a
 * `cacheUrl` under `/api/storage/files/cached_materials/` after the backing
 * file disappeared from disk. Opening such a project would otherwise spray
 * 404s for dead cache files. These helpers decide which items are candidates,
 * build the `POST /api/material/revalidate` payload, map each backend entry
 * onto a `MaterialItem` patch, and clean the persisted timeline snapshots.
 */

import type { MaterialItem } from '@/types';
import type { TimelineData, TimelineItemData } from '../timeline/domain/types';
import { materialCompositeKey } from './materialKey';

/** Same-origin prefix every cached-material file URL shares. */
export const CACHED_MATERIALS_PREFIX = '/api/storage/files/cached_materials/';

/** Strip a protocol/host prefix so path comparisons match relative URLs. */
export function stripOrigin(url: string | null | undefined): string {
  if (!url) return '';
  if (!/^https?:\/\//i.test(url)) return url;
  try {
    return new URL(url).pathname;
  } catch {
    return url;
  }
}

/** True when the reference points into the cached_materials store. */
export function isCachedMaterialsRef(url: string | null | undefined): boolean {
  return stripOrigin(url).startsWith(CACHED_MATERIALS_PREFIX);
}

/** True when the reference equals the cleared cache URL (origin-insensitive). */
export function isSameRef(
  url: string | null | undefined,
  cleared: string | null | undefined,
): boolean {
  if (!url || !cleared) return false;
  return stripOrigin(url) === stripOrigin(cleared);
}

/** A persisted ready cache reference that must be revalidated on open. */
export function isStaleCacheCandidate(material: MaterialItem): boolean {
  return material.cacheStatus === 'ready'
    && !!material.cacheUrl
    && isCachedMaterialsRef(material.cacheUrl);
}

export interface RevalidateRequestItem {
  source: string;
  source_id: string;
  url: string;
  cache_url: string;
}

export interface MaterialRevalidateEntry {
  index: number;
  source: string;
  source_id: string;
  status: string;
  local_url?: string | null;
  remote_url?: string | null;
  error_message?: string | null;
}

export interface MaterialRevalidateResponse {
  success: boolean;
  items: MaterialRevalidateEntry[];
}

function toRequestItem(material: MaterialItem): RevalidateRequestItem {
  const key = materialCompositeKey(material);
  return {
    source: key.source,
    source_id: key.source_id,
    url: material.url || material.serverUrl || '',
    cache_url: material.cacheUrl || '',
  };
}

/** Dedupe key shared by the candidate builder and the hook's grouping. */
export function candidateDedupeKey(material: MaterialItem): string {
  const key = materialCompositeKey(material);
  return `${key.source}::${key.source_id}`;
}

/**
 * Build the de-duplicated request items for a material list. Candidates are
 * `cacheStatus==='ready'` items with a cached_materials cacheUrl; the same
 * composite key appears once.
 */
export function buildRevalidateItems(
  materials: readonly MaterialItem[],
): RevalidateRequestItem[] {
  const seen = new Set<string>();
  const items: RevalidateRequestItem[] = [];
  for (const material of materials) {
    if (!isStaleCacheCandidate(material)) continue;
    const dedupe = candidateDedupeKey(material);
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    items.push(toRequestItem(material));
  }
  return items;
}

function httpRemote(value: unknown): string | undefined {
  return typeof value === 'string' && /^https?:\/\//i.test(value) ? value : undefined;
}

/** Remote fallback carried on the material itself (metadata URLs). */
export function materialRemoteFallback(material: MaterialItem): string | undefined {
  const meta = material.metadata as Record<string, unknown> | undefined;
  const provenance = meta?.provenance as Record<string, unknown> | undefined;
  return httpRemote(meta?.originalUrl) || httpRemote(provenance?.final_url);
}

function isBlankOrDeadRef(
  value: string | null | undefined,
  clearedCacheUrl: string | undefined,
): boolean {
  if (!value || !value.trim()) return true;
  if (isSameRef(value, clearedCacheUrl)) return true;
  return isCachedMaterialsRef(value);
}

/**
 * Map one backend revalidate entry onto a MaterialItem patch, or null when the
 * item is healthy / must not be touched. See spec §3.4 rule table.
 */
export function revalidatePatch(
  material: MaterialItem,
  entry: MaterialRevalidateEntry,
): Partial<MaterialItem> | null {
  // 健康（ready）或下载中（pending/downloading）：不产生任何补丁（spec §3.4 / RV-05）。
  if (entry.status === 'ready' || entry.status === 'pending' || entry.status === 'downloading') {
    return null;
  }

  const clearedCacheUrl = material.cacheUrl;
  const remoteUrl = httpRemote(entry.remote_url)
    || (entry.status === 'missing' ? materialRemoteFallback(material) : undefined);

  const patch: Partial<MaterialItem> = {
    cacheStatus: 'failed',
    cacheUrl: undefined,
    storageKey: undefined,
    cacheError: entry.error_message || 'cached_file_missing',
  };

  // Any non-ready patch must drop a dead metadata.localResolvedUrl: both
  // selectPlaybackUrl and resolveSequencePlaybackUrl prefer it over cacheUrl.
  const metadata = material.metadata as Record<string, unknown> | undefined;
  const localResolved = typeof metadata?.localResolvedUrl === 'string'
    ? metadata.localResolvedUrl : undefined;
  if (metadata && localResolved && (
    isCachedMaterialsRef(localResolved) || isSameRef(localResolved, clearedCacheUrl)
  )) {
    const nextMetadata = { ...metadata };
    delete nextMetadata.localResolvedUrl;
    patch.metadata = nextMetadata as MaterialItem['metadata'];
  }

  if (remoteUrl) {
    if (isBlankOrDeadRef(material.url, clearedCacheUrl)) {
      patch.url = remoteUrl;
    }
    if (isBlankOrDeadRef(material.serverUrl, clearedCacheUrl)) {
      patch.serverUrl = remoteUrl;
    }
  } else {
    // 无远程源可回填时，按字段分别清掉指向死缓存的引用；不连带清掉仍然
    // 有效的外部 serverUrl / url（spec §3.4 规则表最后一行）。
    const urlDead = !!material.url && (
      isSameRef(material.url, clearedCacheUrl) || isCachedMaterialsRef(material.url)
    );
    const serverDead = !!material.serverUrl && (
      isSameRef(material.serverUrl, clearedCacheUrl)
      || isCachedMaterialsRef(material.serverUrl)
    );
    if (urlDead) patch.url = '';
    if (serverDead) patch.serverUrl = '';
  }

  return patch;
}

export interface ClearedCacheRef {
  cacheUrls: Set<string>;
  remoteUrl?: string;
}

/**
 * Collect the dead-cache references of every persisted `ready` material so the
 * container can clean timeline item snapshots before the first render.
 */
export function collectStaleCacheRefs(
  materials: readonly MaterialItem[],
): Map<string, ClearedCacheRef> {
  const cleared = new Map<string, ClearedCacheRef>();
  for (const material of materials) {
    if (!isStaleCacheCandidate(material) || !material.cacheUrl) continue;
    const cacheUrls = new Set<string>([stripOrigin(material.cacheUrl)]);
    const remoteUrl = materialRemoteFallback(material);
    cleared.set(material.id, { cacheUrls, remoteUrl });
  }
  return cleared;
}

function deadRefForItem(
  value: string | null | undefined,
  cleared: ClearedCacheRef,
): boolean {
  if (!value) return false;
  const path = stripOrigin(value);
  if (cleared.cacheUrls.has(path)) return true;
  return path.startsWith(CACHED_MATERIALS_PREFIX);
}

/**
 * Strip dead cached_materials references from persisted timeline item
 * snapshots (spec RV-04). Returns the SAME timeline reference when nothing
 * changed so callers can skip the store write.
 */
export function repairTimelineItemMediaRefs(
  timeline: TimelineData,
  cleared: Map<string, ClearedCacheRef>,
): TimelineData {
  if (!timeline || !Array.isArray(timeline.tracks) || cleared.size === 0) {
    return timeline;
  }
  let changed = false;
  const tracks = timeline.tracks.map((track) => {
    if (!track || !Array.isArray(track.items)) return track;
    let trackChanged = false;
    const items = track.items.map((item) => {
      const fixed = repairSingleItem(item, cleared);
      if (fixed !== item) {
        trackChanged = true;
        changed = true;
      }
      return fixed;
    });
    return trackChanged ? { ...track, items } : track;
  });
  return changed ? { ...timeline, tracks } : timeline;
}

function repairSingleItem(
  item: TimelineItemData,
  cleared: Map<string, ClearedCacheRef>,
): TimelineItemData {
  if (!item || (item.type !== 'video' && item.type !== 'audio')) return item;
  const materialId = item.materialId;
  if (!materialId) return item;
  const entry = cleared.get(materialId);
  if (!entry) return item;

  const cacheDead = deadRefForItem(item.cacheUrl, entry);
  const urlDead = deadRefForItem(item.url, entry);
  const serverDead = deadRefForItem(item.serverUrl, entry);
  const metadata = item.metadata as Record<string, unknown> | undefined;
  const localDead = typeof metadata?.localResolvedUrl === 'string'
    && deadRefForItem(metadata.localResolvedUrl, entry);
  if (!cacheDead && !urlDead && !serverDead && !localDead) return item;

  const next: TimelineItemData = { ...item };
  if (cacheDead || urlDead || serverDead) {
    if (cacheDead) delete next.cacheUrl;
    if (urlDead) delete next.url;
    if (serverDead) delete next.serverUrl;
    if (entry.remoteUrl) {
      next.url = entry.remoteUrl;
      next.serverUrl = entry.remoteUrl;
    }
  }
  if (localDead && metadata) {
    const nextMetadata = { ...metadata };
    delete nextMetadata.localResolvedUrl;
    next.metadata = nextMetadata as TimelineItemData['metadata'];
  }
  return next;
}
