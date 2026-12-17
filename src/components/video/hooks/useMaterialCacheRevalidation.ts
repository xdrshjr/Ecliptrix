/**
 * useMaterialCacheRevalidation — 项目打开时对持久化的 ready 缓存引用做一次批量复核。
 *
 * 见 docs/plans/cached-materials-stale-ready-recovery/spec.md §3.4：
 * 候选（cacheStatus='ready' 且 cacheUrl 指向 cached_materials）按去重后的
 * `(source, source_id)` 顺序分批（每批 ≤200），逐批 POST /api/material/revalidate，
 * 按后端返回的全局 index 与请求项一一对应回填补丁。请求失败静默、不重试。
 */

import { useEffect, useRef } from 'react';
import { http } from '@/lib/api/http-client';
import type { MaterialItem } from '@/types';
import {
  buildRevalidateItems,
  candidateDedupeKey,
  isStaleCacheCandidate,
  revalidatePatch,
  type MaterialRevalidateResponse,
  type RevalidateRequestItem,
} from '../lib/cacheRevalidation';

export const REVALIDATE_BATCH_SIZE = 200;

/** 收集死缓存引用（供容器层清理时间线快照；见 lib/cacheRevalidation）。 */
export { collectStaleCacheRefs } from '../lib/cacheRevalidation';

interface IndexedRequest {
  index: number;
  item: RevalidateRequestItem;
  materials: MaterialItem[];
}

export function useMaterialCacheRevalidation(
  materials: MaterialItem[],
  patch: (id: string, patch: Partial<MaterialItem>) => void,
): void {
  // 记录本组件生命周期内已复核过的 material.id，避免 patch 引发重渲染后再次请求。
  const checkedRef = useRef<Set<string>>(new Set());
  const patchRef = useRef(patch);
  patchRef.current = patch;
  // 仅组件卸载时取消在途请求。`materials` 身份变化（例如 prefetch 写回 patch）
  // 会重跑 effect，若在这里 abort 会把尚未返回的复核请求取消掉，且已标记为已复核
  // 的候选不会再发第二次 → 复核结果永远丢失。
  const controllerRef = useRef<AbortController | null>(null);
  useEffect(() => () => {
    controllerRef.current?.abort();
  }, []);

  useEffect(() => {
    const pending: MaterialItem[] = [];
    for (const material of materials) {
      if (checkedRef.current.has(material.id)) continue;
      if (!isStaleCacheCandidate(material)) continue;
      pending.push(material);
    }
    if (pending.length === 0) return;

    const requestItems: RevalidateRequestItem[] = buildRevalidateItems(pending);
    const byDedupe = new Map<string, MaterialItem[]>();
    for (const material of pending) {
      checkedRef.current.add(material.id);
      const key = candidateDedupeKey(material);
      const bucket = byDedupe.get(key);
      if (bucket) bucket.push(material);
      else byDedupe.set(key, [material]);
    }
    if (requestItems.length === 0) return;

    // The backend echoes the GLOBAL index of the request list, so the slice
    // keeps its original offset when we send a batch.
    const indexed: IndexedRequest[] = requestItems.map((item, index) => ({
      index,
      item,
      materials: byDedupe.get(`${item.source}::${item.source_id}`) ?? [],
    }));
    if (!controllerRef.current) controllerRef.current = new AbortController();
    const controller = controllerRef.current;

    const run = async () => {
      for (
        let start = 0;
        start < indexed.length;
        start += REVALIDATE_BATCH_SIZE
      ) {
        const batch = indexed.slice(start, start + REVALIDATE_BATCH_SIZE);
        try {
          const response = await http.post<MaterialRevalidateResponse>(
            '/api/material/revalidate',
            { items: batch.map((entry) => entry.item) },
            { signal: controller.signal },
          );
          if (controller.signal.aborted) return;
          for (const entry of response?.items ?? []) {
            // entry.index is the request-local index of the batch we sent.
            const globalIndex = start + entry.index;
            const request = batch.find(
              (candidate) => candidate.index === globalIndex,
            );
            if (!request) continue;
            for (const material of request.materials) {
              const materialPatch = revalidatePatch(material, entry);
              if (materialPatch) patchRef.current(material.id, materialPatch);
            }
          }
        } catch (error) {
          if (controller.signal.aborted) return;
          if (error instanceof Error && error.name === 'AbortError') return;
          console.warn('[materials] revalidate failed; keeping cached state', error);
          return;
        }
      }
    };
    void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [materials]);
}
