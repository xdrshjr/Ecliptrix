/**
 * stockFallback.ts — S3 兜底闸门（图库/直链降级必须申报理由）。
 *
 * 设计基线：docs/plans/agent-realtime-material-sourcing/spec.md §3.4。
 *
 * 为什么必须有它：提示词说「实时内容先走浏览器」只是建议，模型仍会先调
 * `search_video` 拿到一堆过期商业图就收工，用户拿到「今天新闻」的画面却是
 * 2019 年的库存照，界面还没有任何提示。闸门把这条建议变成**工具边界上的
 * 确定性判定**：实时意图下不带 `fallback_reason` 直接拒绝，并给出 next_step。
 *
 * 四个工具共用本模块（`search_video` / `search_image` / `fetch_web_image` /
 * `download_web_media`），`acquire_web_materials` 是 `download_web_media` 的批量
 * 形态，开工前同样过一遍。一份实现的意义：判定矩阵只有一处，四工具不会各说各话。
 */

import type { ToolContext } from '../types';
import type { SourcingIntent } from '../sourcingIntent';

/** 允许降级到库存/直链的四个理由（模型必须显式给出其中一个）。 */
export type StockFallbackReason =
  | 'browser_unavailable'
  | 'browser_blocked'
  | 'not_found_after_browser'
  | 'user_approved_stock';

/** `fallback_reason` 的 schema 枚举，工具定义与校验共用一份。 */
export const STOCK_FALLBACK_REASONS: readonly StockFallbackReason[] = [
  'browser_unavailable', 'browser_blocked', 'not_found_after_browser', 'user_approved_stock',
];

/** 参数说明（四个工具的 schema 共用同一句话，避免措辞漂移）。 */
export const FALLBACK_REASON_DESCRIPTION =
  'Realtime intent only: why stock replaces the browser.';

/** 拒绝时统一给出的下一步（spec §3.4 的逐字结构）。 */
export const REALTIME_SOURCE_NEXT_STEP =
  'Open the real page first: explore_tools(browser_tools) -> browser_open -> '
  + 'browser_read{media|images} -> browser_save_video/browser_save_image. '
  + 'Add fallback_reason only if browser failed.';

/** 未表态时的意图快照：不拦任何工具（旧调用点与单元测试逐字节不变）。 */
const NEUTRAL_INTENT: SourcingIntent = {
  tier: 'unspecified', need: 'none', reasons: [],
  browserRequired: false, stockAllowed: true,
  decidedAt: new Date(0).toISOString(),
};

/** 本回合的意图；上下文没有注入时按「未表态」处理，等价于旧行为。 */
export function sourcingIntentOf(context: ToolContext): SourcingIntent {
  return context.sourcingIntent ?? NEUTRAL_INTENT;
}

export interface StockFallbackDecision {
  /** `false` 时工具必须原样返回 `rejection`，不得发网络请求。 */
  allowed: boolean;
  /** 素材溯源字段：闸门放行即写 `capture_mode='stock_search'`。 */
  captureMode: 'stock_search';
  stockFallback?: StockFallbackReason;
  /** 用户一句话放行（`user_approved_stock`）时为 true，披露文案据此改口径。 */
  userApproved: boolean;
  /** 拒绝体；`allowed === true` 时为 undefined。 */
  rejection?: {
    success: false;
    error_code: 'realtime_source_required' | 'stock_fallback_unearned';
    next_step: string;
    sourcing: { tier: string; need: string; reasons: string[] };
  };
}

function allow(stockFallback?: StockFallbackReason): StockFallbackDecision {
  return {
    allowed: true, captureMode: 'stock_search',
    ...(stockFallback ? { stockFallback } : {}),
    userApproved: stockFallback === 'user_approved_stock',
  };
}

function deny(
  errorCode: 'realtime_source_required' | 'stock_fallback_unearned',
  intent: SourcingIntent,
): StockFallbackDecision {
  return {
    allowed: false, captureMode: 'stock_search', userApproved: false,
    rejection: {
      success: false, error_code: errorCode, next_step: REALTIME_SOURCE_NEXT_STEP,
      sourcing: { tier: intent.tier, need: intent.need, reasons: intent.reasons },
    },
  };
}

/** 浏览器能力：工作台与沙盒任一可用即视为「浏览器还在」。 */
function browserUsable(context: ToolContext): boolean {
  const snapshot = context.webCapabilities;
  if (!snapshot) return true; // 未注入能力快照 = 不声称浏览器不可用
  const workspace = snapshot.workspace_browser;
  const workspaceOn = !!workspace && workspace.available && workspace.enabled !== false;
  const isolatedOn = snapshot.browser.available && snapshot.browser.enabled !== false;
  return workspaceOn || isolatedOn;
}

/**
 * 判定一个图库/直链工具本轮能否执行（spec §3.4 的六支逻辑，顺序不可调换）。
 *
 * @param context 工具上下文（读 `sourcingIntent` / `browserAttempted` / `webCapabilities`）。
 * @param fallbackReason 模型给出的 `fallback_reason`；非枚举值按「没给」处理。
 */
export function decideStockFallback(
  context: ToolContext,
  fallbackReason?: string | null,
): StockFallbackDecision {
  const intent = sourcingIntentOf(context);
  // 1. 非实时意图 → 正常执行（并按库存检索登记溯源）。
  if (intent.tier !== 'realtime') return allow();
  // 2. 浏览器整段不可用 → 允许兜底，理由由环境给出而不是模型自证。
  if (!browserUsable(context)) return allow('browser_unavailable');
  // 3. 意图已明确允许库存（`evergreen` 不会走到这里，留作语义兜底）。
  if (intent.stockAllowed) return allow();
  const reason = STOCK_FALLBACK_REASONS.includes(fallbackReason as StockFallbackReason)
    ? (fallbackReason as StockFallbackReason) : undefined;
  // 4. 实时意图且没申报理由 → 拒绝，next_step 指向浏览器。
  if (!reason) return deny('realtime_source_required', intent);
  // 5. 除用户显式放行外，必须真的开过浏览器（防止「没试就降级」）。
  if (reason !== 'user_approved_stock' && !context.browserAttempted) {
    return deny('stock_fallback_unearned', intent);
  }
  return allow(reason);
}

/**
 * 把判定结果写进素材溯源（前端**唯一**允许写的两个字段）。
 *
 * `capture_mode / captured_at / source_kind / published_at` 一律由后端写；
 * `stock_fallback / user_approved` 描述的是「模型为何降级」，只有模型侧知道，
 * 所以只能由这里写（spec §3.5 的写入方分工）。
 */
export function stockProvenanceFields(
  decision: StockFallbackDecision,
): Record<string, unknown> {
  return {
    capture_mode: decision.captureMode,
    ...(decision.stockFallback ? { stock_fallback: decision.stockFallback } : {}),
    ...(decision.userApproved ? { user_approved: true } : {}),
  };
}

/** 给一批刚入库的候选补上溯源字段（就地合并，返回同一批对象）。 */
export function stampStockProvenance<T extends { metadata?: Record<string, unknown> }>(
  materials: T[], decision: StockFallbackDecision,
): T[] {
  const fields = stockProvenanceFields(decision);
  for (const material of materials) {
    const metadata = material.metadata ?? {};
    const provenance = (metadata.provenance as Record<string, unknown> | undefined) ?? {};
    material.metadata = { ...metadata, provenance: { ...provenance, ...fields } };
  }
  return materials;
}

/**
 * `browser_open` 首次成功时置位（一次性，不回退）。
 *
 * `extract_web_images` 用 `session_id` 捞候选**不算**试过浏览器，否则模型可以
 * 绕开首选通道（spec §3.4 边界一）。该位一旦置 true 不复位，避免
 * 「失败→重开→再失败」的循环（边界二）。
 */
export function markBrowserAttempted(context: ToolContext): void {
  context.browserAttempted = true;
}
