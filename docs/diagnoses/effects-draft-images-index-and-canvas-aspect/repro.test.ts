/**
 * 诊断复现用例（不修代码）：
 *  Bug A：slideshow 模板通过 images 数组绑定图片且不传 index 时，
 *         create_effect_draft / update_effect_draft 必然报 EFFECT_INVALID_ARGUMENT。
 *  Bug B：常见手机/相机分辨率源经 applyCanvas 的 floor-even 取整后，
 *         assertEffectSourceMatches 在 replace 阶段必然报 EFFECT_SOURCE_MISMATCH。
 *
 * 运行：
 *   node node_modules/vitest/vitest.mjs run --config docs/diagnoses/effects-draft-images-index-and-canvas-aspect/repro.config.ts --reporter=verbose --no-color
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createToolRegistry } from '@/lib/video-editing-agent/tools';
import { createDefaultAgentTimelineState } from '@/lib/video-editing-agent/defaultTimeline';
import type { ToolContext } from '@/lib/video-editing-agent/types';
import type { EffectAsset, EffectTargetSnapshot } from '@/types/effects';
import { assertEffectSourceMatches } from '@/lib/effects/provenance';

afterEach(() => { vi.unstubAllGlobals(); });

function context(): ToolContext {
  return { projectId: 'p', apiBaseUrl: 'http://agent.test',
    timelineState: createDefaultAgentTimelineState(), materials: [],
    operations: new Map(), recordOperation: vi.fn(), updateTimeline: vi.fn(),
  } as unknown as ToolContext;
}
const response = (data: unknown) => Response.json({ success: true, data });
const tool = (ctx: ToolContext, name: string) => createToolRegistry(ctx)
  .getAllTools().find(item => item.name === name)!;

describe('Bug A：images 数组缺省 index 必然校验失败', () => {
  it('slides-crossfade 按 schema 只传 {slot, materialId}，期望成功但当前失败', async () => {
    const ctx = context();
    ctx.materials = [
      { id: 'img1', type: 'image', name: '图1',
        url: '/api/storage/files/img1.png' },
      { id: 'img2', type: 'image', name: '图2',
        url: '/api/storage/files/img2.png' },
    ] as ToolContext['materials'];
    let assetCounter = 0;
    const fetch = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url.endsWith('/inputs')) {
        assetCounter += 1;
        return response({ asset: {
          asset_id: `00000000-0000-4000-8000-00000000000${assetCounter}`,
          project_id: 'p', kind: 'input-image', width: 1080, height: 1920,
        } });
      }
      const body = JSON.parse(init!.body as string);
      return response({ draft_id: body.draft_id ?? 'd', project_id: 'p',
        name: body.name, document: body.document, version: 1,
        document_hash: 'h', read_only: false,
        renderability: { ready: true, errors: [] } });
    });
    vi.stubGlobal('fetch', fetch);

    const result = await tool(ctx, 'create_effect_draft').execute('create', {
      templateId: 'slides-crossfade',
      content: { title: '相册' },
      images: [
        { slot: 'images', materialId: 'img1' },
        { slot: 'images', materialId: 'img2' },
      ],
    });
    console.log('Bug A result:', JSON.stringify(result.details));
    expect(result.details).toMatchObject({ success: true });
  });
});

function canvasFloorEven(w: number, h: number): [number, number] {
  const scale = Math.min(1, 1920 / Math.max(w, h));
  return [Math.floor(w * scale / 2) * 2, Math.floor(h * scale / 2) * 2];
}
/** job_service._create_snapshot: int(x * factor / 2) * 2（Python int 为截断）。 */
function profileFloorEven(w: number, h: number, limit: number): [number, number] {
  const factor = Math.min(1, limit / Math.max(w, h));
  return [Math.trunc(w * factor / 2) * 2, Math.trunc(h * factor / 2) * 2];
}
function outputAsset(aw: number, ah: number, sw: number, sh: number,
  sha: string, frames: number): EffectAsset {
  return { id: 'out', width: aw, height: ah, durationSeconds: frames / 30,
    provenance: { jobId: 'j', draftId: 'd', draftVersion: 1,
      documentHash: 'h', inputHash: 'ih', durationFrames: frames, fps: 30,
      canvas: { width: aw, height: ah }, baseVideo: {
        assetId: 'in', sourceSha256: sha, trimStartFrame: 0,
        sourceFrameCount: frames, displayWidth: sw, displayHeight: sh,
      } },
  } as EffectAsset;
}
function target(sha: string, frames: number): EffectTargetSnapshot {
  return { projectId: 'p', trackId: 't', clipId: 'c', targetFingerprint: 'f',
    durationSeconds: frames / 30, sourceSha256: sha, trimStartFrame: 0,
    durationFrames: frames };
}

const SIZES: [number, number][] = [
  [1179, 2556], [2556, 1179], [3024, 1964], [2868, 1320],
  [1920, 1080], [1080, 1920], [3840, 2160], [1440, 1080],
];

describe('Bug B：偶数取整画布导致 EFFECT_SOURCE_MISMATCH', () => {
  it('典型源分辨率在 1080p / 720p profile 下断言应通过但失败', () => {
    const sha = 'a'.repeat(64);
    const rows: string[] = [];
    for (const [sw, sh] of SIZES) {
      for (const [profile, limit] of [['mp4-1080p', 1920], ['mp4-720p', 1280]] as const) {
        const [cw, ch] = canvasFloorEven(sw, sh);
        const [aw, ah] = profileFloorEven(cw, ch, limit);
        const asset = outputAsset(aw, ah, sw, sh, sha, 150);
        const t = target(sha, 150);
        const dev = Math.abs(aw / ah * sh - sw);
        const tol = Math.max(1, sw / aw);
        let pass = true;
        try { assertEffectSourceMatches(asset, t); } catch { pass = false; }
        rows.push(`${sw}x${sh} canvas=${cw}x${ch} ${profile}=${aw}x${ah} `
          + `dev=${dev.toFixed(4)} tol=${tol.toFixed(4)} => ${pass ? 'OK' : 'MISMATCH'}`);
        expect(pass, rows[rows.length - 1]).toBe(true);
      }
    }
    console.log('Bug B rows:\n' + rows.join('\n'));
  });

  it('仍必须拒绝真正不同比例的源（防止容差修复过度放宽）', () => {
    const sha = 'a'.repeat(64);
    // 1179x2556 源生成的 884x1920 是合法配对（偶数像素量化偏差 2.175 < 新上界 7.78），
    // 修复 B1 后必须放行；真正不同比例的错配仍抛 EFFECT_SOURCE_MISMATCH。
    const asset = outputAsset(884, 1920, 1179, 2556, sha, 150);
    expect(() => assertEffectSourceMatches(asset, target(sha, 150)))
      .not.toThrow();
    // 输出仍是 884x1920，但目标源声明为 1920x1080（16:9 配 9:16）。
    const mismatched = outputAsset(884, 1920, 1920, 1080, sha, 150);
    expect(() => assertEffectSourceMatches(mismatched, target(sha, 150)))
      .toThrow('EFFECT_SOURCE_MISMATCH');
  });
});
