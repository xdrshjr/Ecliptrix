import type { MaterialItem, TimelineItem, TimelineState } from '@/types';
import type { WebMaterialProvenance } from '@/types/webResearch';
import { findMaterial } from './index';

/**
 * 时间线上「来自网络」的素材及其来源登记：规则 16（`web_material_license_unknown`）
 * 与 `build_credits` 共用同一份判定，避免两处对「什么算网络素材」各说各话。
 *
 * 设计基线：docs/plans/agent-steering-and-skills/spec.md §3.5。纯函数，无网络。
 */

export interface WebMaterialUsage {
  trackId: string;
  start: number;
  end: number;
}

export interface WebMaterialEntry {
  materialId: string;
  name: string;
  /** 缺省表示素材标了 `source: 'web'` 却没有来源登记。 */
  provenance: WebMaterialProvenance | null;
  usages: WebMaterialUsage[];
}

function provenanceOf(
  item: TimelineItem, material: MaterialItem | undefined,
): { isWeb: boolean; provenance: WebMaterialProvenance | null } {
  const metadata = material?.metadata ?? item.metadata;
  const provenance = metadata?.provenance ?? item.metadata?.provenance ?? null;
  return { isWeb: metadata?.source === 'web' || provenance !== null, provenance };
}

/** `declared` 表示记录了授权声明；其余仅表示证据尚未核验或记录。 */
export function isLicenseDeclared(provenance: WebMaterialProvenance | null): boolean {
  return provenance?.license_status === 'declared';
}

/**
 * 时间线引用的网络素材（按素材去重，保留每次使用的位置）。
 * 只看时间线条目引用的素材，因此「入库但没上轨」的不会被算进去。
 */
export function collectTimelineWebMaterials(
  state: TimelineState, materials: readonly MaterialItem[],
): WebMaterialEntry[] {
  const entries = new Map<string, WebMaterialEntry>();
  for (const track of state.tracks) {
    for (const item of track.items) {
      if (!item.materialId) continue;
      const material = findMaterial(materials as MaterialItem[], item.materialId);
      const { isWeb, provenance } = provenanceOf(item, material);
      if (!isWeb) continue;
      const entry = entries.get(item.materialId) ?? {
        materialId: item.materialId, name: material?.name ?? item.name,
        provenance, usages: [],
      };
      entry.usages.push({ trackId: track.id, start: item.startTime,
        end: item.startTime + item.duration });
      entries.set(item.materialId, entry);
    }
  }
  return Array.from(entries.values());
}

/** `scope='all'`：素材库里所有网络素材，不论是否上轨。 */
export function collectLibraryWebMaterials(
  state: TimelineState, materials: readonly MaterialItem[],
): WebMaterialEntry[] {
  const used = new Map(collectTimelineWebMaterials(state, materials)
    .map(entry => [entry.materialId, entry]));
  const result = Array.from(used.values());
  for (const material of materials) {
    const provenance = material.metadata?.provenance ?? null;
    if (used.has(material.id)) continue;
    if (material.metadata?.source !== 'web' && provenance === null) continue;
    result.push({ materialId: material.id, name: material.name, provenance, usages: [] });
  }
  return result;
}

// --- 实时性分类（spec §3.5 / AC-10 / AC-11） ------------------------------

/** 一条网络素材的实时性归类。 */
export type CaptureClass = 'realtime' | 'stock' | 'unknown';

/**
 * 按溯源字段归纳「这条素材是不是真的实时抓下来的」。
 *
 * **只读**：这四个字段由后端入库时写，前端永不改写（写入方唯一，spec §3.5）。
 *
 * 判定顺序（命中即返回）：
 *  1. `capture_mode === 'browser_session'` → 真实抓取；`source_kind === 'stock'`
 *     时仍算 stock（页面本身就是图库）。
 *  2. `stock_fallback` 存在或 `capture_mode === 'stock_search'` → `stock`。
 *  3. `source_kind === 'browser'` → **unknown** 而不是 stock：它表示「通道正确、
 *     性质未知」，把它当 stock 会让「先开浏览器」这条正确路径被判成静默替代。
 *  4. 其余有溯源但无法判断 → `unknown`。
 */
export function classifyCapture(entry: WebMaterialEntry): CaptureClass {
  const provenance = entry.provenance;
  if (!provenance) return 'unknown';
  if (provenance.capture_mode === 'browser_session') {
    return provenance.source_kind === 'stock' ? 'stock' : 'realtime';
  }
  if (provenance.stock_fallback || provenance.capture_mode === 'stock_search') return 'stock';
  if (provenance.capture_mode === 'direct_url') {
    // 直链是公开地址，不是「真实页面抓取」；但它也不是图库替身。
    return 'unknown';
  }
  if (provenance.source_kind === 'browser') return 'unknown';
  return 'unknown';
}

export interface SourcingSummary {
  total: number;
  realtime: number;
  stock: number;
  unknown: number;
  /** `capture_mode='stock_search'` 却没有 `stock_fallback`：静默替代（AC-11）。 */
  unlabeledStock: WebMaterialEntry[];
  /** `browser_session` 但缺 `captured_at`：抓取时间缺失（warning）。 */
  missingCaptureTime: WebMaterialEntry[];
}

/**
 * 披露文案与质量规则共用的一份判定（避免两处各说各话）。
 */
export function summarizeSourcing(entries: readonly WebMaterialEntry[]): SourcingSummary {
  const summary: SourcingSummary = {
    total: entries.length, realtime: 0, stock: 0, unknown: 0,
    unlabeledStock: [], missingCaptureTime: [],
  };
  for (const entry of entries) {
    const capture = classifyCapture(entry);
    if (capture === 'realtime') summary.realtime += 1;
    else if (capture === 'stock') summary.stock += 1;
    else summary.unknown += 1;
    const provenance = entry.provenance;
    if (!provenance) continue;
    if (provenance.capture_mode === 'stock_search' && !provenance.stock_fallback) {
      summary.unlabeledStock.push(entry);
    }
    if (provenance.capture_mode === 'browser_session' && !provenance.captured_at) {
      summary.missingCaptureTime.push(entry);
    }
  }
  return summary;
}
