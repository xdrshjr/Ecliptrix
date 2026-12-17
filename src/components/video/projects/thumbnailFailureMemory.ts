/**
 * thumbnailFailureMemory — 项目缩略图自动请求的确定性失败记忆
 * （docs/plans/cached-materials-stale-ready-recovery/spec.md §3.5）。
 *
 * 键为 `${projectId}::${updatedAt}`，值为失败时间戳（epoch ms）。TTL 10 分钟。
 * 主存储 localStorage（键 ecliptrix:project-thumbnail-failures，JSON 对象，
 * 最多 64 条，超限淘汰最早写入）；读写失败时退化为仅内存 Map。
 */

export const THUMBNAIL_FAILURE_STORAGE_KEY = 'ecliptrix:project-thumbnail-failures';
export const THUMBNAIL_FAILURE_TTL_MS = 10 * 60 * 1000;
export const THUMBNAIL_FAILURE_MAX_ENTRIES = 64;

const memoryFailures = new Map<string, number>();

function failureKey(projectId: string, updatedAt: string): string {
  return `${projectId}::${updatedAt}`;
}

function readStorage(): Record<string, number> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(THUMBNAIL_FAILURE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const result: Record<string, number> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === 'number' && Number.isFinite(value)) result[key] = value;
    }
    return result;
  } catch {
    return {};
  }
}

function writeStorage(entries: Record<string, number>): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(THUMBNAIL_FAILURE_STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // 隐私模式 / 配额满：退化为仅内存 Map（memoryFailures 已写入）。
  }
}

function prune(entries: Record<string, number>, now: number): Record<string, number> {
  const kept: [string, number][] = [];
  for (const [key, ts] of Object.entries(entries)) {
    if (now - ts <= THUMBNAIL_FAILURE_TTL_MS) kept.push([key, ts]);
  }
  kept.sort((a, b) => a[1] - b[1]);
  const trimmed = kept.slice(Math.max(0, kept.length - THUMBNAIL_FAILURE_MAX_ENTRIES));
  const result: Record<string, number> = {};
  for (const [key, ts] of trimmed) result[key] = ts;
  return result;
}

/** 该 (projectId, updatedAt) 的自动缩略图是否处于失败抑制窗口内。 */
export function isThumbnailSuppressed(
  projectId: string,
  updatedAt: string,
  now: number = Date.now(),
): boolean {
  const key = failureKey(projectId, updatedAt);
  const entries = prune({ ...readStorage(), ...Object.fromEntries(memoryFailures) }, now);
  const ts = entries[key];
  return typeof ts === 'number' && now - ts <= THUMBNAIL_FAILURE_TTL_MS;
}

/** 记录一次自动缩略图失败；同一键重复失败刷新时间戳。 */
export function markThumbnailFailed(
  projectId: string,
  updatedAt: string,
  now: number = Date.now(),
): void {
  const key = failureKey(projectId, updatedAt);
  memoryFailures.set(key, now);
  const entries = prune({ ...readStorage(), ...Object.fromEntries(memoryFailures) }, now);
  entries[key] = now;
  writeStorage(entries);
  // 同步内存 Map 到淘汰后的集合，避免内存无限增长。
  memoryFailures.clear();
  for (const [entryKey, ts] of Object.entries(entries)) memoryFailures.set(entryKey, ts);
}

/** 清空全部失败记忆（测试、登出/清数据用）。 */
export function clearThumbnailFailureMemory(): void {
  memoryFailures.clear();
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(THUMBNAIL_FAILURE_STORAGE_KEY);
  } catch {
    // 忽略：内存 Map 已清空。
  }
}
