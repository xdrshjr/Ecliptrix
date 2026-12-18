import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { hashEffectValue, assertEffectSourceMatches } from '../provenance';
import type { EffectAsset, EffectTargetSnapshot } from '@/types/effects';

describe('成品不可变来源', () => {
  it('使用标准 SHA256 且对象键顺序不影响指纹', () => {
    expect(hashEffectValue('abc')).toBe(createHash('sha256')
      .update(JSON.stringify('abc')).digest('hex'));
    expect(hashEffectValue({ a: 1, b: 2 }))
      .toBe(hashEffectValue({ b: 2, a: 1 }));
  });
  it('核对实际源 hash / 入点 / 帧数，不能凭新指纹改源', () => {
    const target = { sourceSha256: 'original', trimStartFrame: 60,
      durationFrames: 102, durationSeconds: 3.37 } as EffectTargetSnapshot;
    const asset = { width: 1920, height: 1080, durationSeconds: 3.4,
      provenance: { durationFrames: 102, fps: 30,
        canvas: { width: 1920, height: 1080 }, baseVideo: {
          sourceSha256: 'original', trimStartFrame: 60, sourceFrameCount: 102,
          displayWidth: 1920, displayHeight: 1080,
        } } } as EffectAsset;
    expect(() => assertEffectSourceMatches(asset, target)).not.toThrow();
    expect(() => assertEffectSourceMatches(asset,
      { ...target, sourceSha256: 'changed' })).toThrow('EFFECT_SOURCE_MISMATCH');
    expect(() => assertEffectSourceMatches({ ...asset,
      provenance: undefined }, target)).toThrow();
  });
  it('偶数像素量化容差放行常见手机分辨率，仍拒绝真正的比例错配', () => {
    const target = { sourceSha256: 'original', trimStartFrame: 0,
      durationFrames: 102, durationSeconds: 3.37 } as EffectTargetSnapshot;
    const assetOf = (aw: number, ah: number, w: number, h: number) => ({
      width: aw, height: ah, durationSeconds: 3.4,
      provenance: { durationFrames: 102, fps: 30,
        canvas: { width: aw, height: ah }, baseVideo: {
          sourceSha256: 'original', trimStartFrame: 0,
          sourceFrameCount: 102, displayWidth: w, displayHeight: h,
        } } }) as EffectAsset;
    // 1179×2556 源：1080p 884×1920 / 720p 588×1280；3024×1964、2868×1320 同类。
    for (const [aw, ah, w, h] of [
      [884, 1920, 1179, 2556], [588, 1280, 1179, 2556],
      [1920, 1246, 3024, 1964], [1280, 830, 3024, 1964],
      [1920, 882, 2868, 1320], [1280, 588, 2868, 1320],
    ] as const) {
      expect(() => assertEffectSourceMatches(assetOf(aw, ah, w, h), target))
        .not.toThrow();
    }
    // 16:9 声明配 9:16 输出仍必须拒绝。
    expect(() => assertEffectSourceMatches(assetOf(884, 1920, 1920, 1080), target))
      .toThrow('EFFECT_SOURCE_MISMATCH');
  });
});
