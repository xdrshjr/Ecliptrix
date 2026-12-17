import 'server-only';
import { backendConfig } from '@/lib/config/backend';
import { VISION_MAX_IMAGES_CEILING } from '@/types/agentVision';
import type { VisionLimitSnapshot } from '@/types/agentVision';

/**
 * 视觉能力探测（服务端）。
 *
 * 设计基线：docs/plans/vision-image-limit-sync/spec.md §2.2。
 * 形状与 `agentHostSnapshot()`（`lib/server/agentHostSnapshot.ts`）同构：
 * **一次**探测、有硬上限（1.5 s）、失败即降级，绝不阻塞本回合。
 *
 * `view_image` 的单次图片上限来自用户设置 `agent_vision.max_images_per_call`，
 * 后端已在 `GET /api/agent-vision/capabilities` 的 `data.limits.max_images_per_call`
 * 公布当前生效值。前端工具层曾经写死 6，导致模型合法构造出 5–6 张图的调用、
 * 在参数校验阶段被 400 拒绝（4 ms，没等模型）。
 *
 * 上限常量不在此文件声明：`VISION_MAX_IMAGES_CEILING` 与
 * `VISION_DEFAULT_MAX_IMAGES` 唯一定义在 `@/types/agentVision`；本模块只
 * import 夹取用的天花板，回落默认值由 `visionTools.ts` 使用（单一来源）。
 */

/** 1.5 s：探测只是「工具 schema 写多少」的输入，慢后端不该拖住回合。 */
const CAPABILITIES_TIMEOUT_MS = 1500;

type RawFields = Record<string, unknown>;

function isRecord(value: unknown): value is RawFields {
  return typeof value === 'object' && value !== null;
}

function asRecord(value: unknown): RawFields {
  return isRecord(value) ? value : {};
}

/** 夹到 `[1, 6]`（后端 `AGENT_VISION_INT_RANGES["max_images_per_call"]`）。 */
function clampMaxImages(value: number): number {
  const truncated = Math.trunc(value);
  return Math.min(Math.max(truncated, 1), VISION_MAX_IMAGES_CEILING);
}

/**
 * `GET /api/agent-vision/capabilities` 的 `data` 归一化。
 *
 * @param raw 响应信封的 `data` 节点（`{ limits: { max_images_per_call } }`），
 *   **不是**整个 JSON 信封——传错会让 `raw?.limits` 恒为 `undefined`，
 *   永远回落 4，默认设置下缺陷原样复现（spec §2.2 入参契约）。
 * @returns camelCase 快照；非有限数字、缺 `limits`、形状坏掉时 `null`
 */
export function normalizeVisionLimits(
  raw: unknown,
): VisionLimitSnapshot | null {
  if (!isRecord(raw) || !isRecord(raw.limits)) return null;
  const value = raw.limits.max_images_per_call;
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return { maxImagesPerCall: clampMaxImages(value) };
}

/**
 * 探测视觉工具的运行时限额，1.5 s 上限。
 *
 * 缺省 `Origin` 与缺省 `sec-fetch-site` 是允许的：后端
 * `validate_vision_origin(request, write=False)` 只在 `origin` 存在且不在白名单、
 * 或 `sec-fetch-site == 'cross-site'` 时拒绝（与 `researchSnapshot()` 一致）。
 *
 * @returns 归一化快照；传输失败、非 2xx、JSON 解析失败或形状坏掉时 `null`
 *   （工具层按「能力未知」降级到 `VISION_DEFAULT_MAX_IMAGES`）
 */
export async function agentVisionLimits(): Promise<VisionLimitSnapshot | null> {
  try {
    const response = await fetch(
      backendConfig.joinPath('/api/agent-vision/capabilities'),
      {
        signal: AbortSignal.timeout(CAPABILITIES_TIMEOUT_MS),
        cache: 'no-store',
      },
    );
    if (!response.ok) return null;
    const result: unknown = await response.json();
    // 信封是 `{ success, message, data }`：只把 `data` 传给归一化函数。
    return normalizeVisionLimits(asRecord(result).data);
  } catch {
    // 静态编辑必须在视觉能力不可用时照常工作（spec §2.2）。
    return null;
  }
}
