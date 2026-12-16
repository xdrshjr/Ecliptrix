import { describe, it, expect } from 'vitest';
import { describeVideoError } from '@/lib/api/videoErrorCopy';
import { getTranslations, translations } from '@/lib/i18n';

describe('describeVideoError', () => {
  const zh = getTranslations('zh-CN').integrations.videoGeneration;
  const en = translations.en.integrations.videoGeneration;

  it('maps known video codes in both locales', () => {
    for (const code of [
      'video_task_not_found',
      'video_task_expired',
      'video_status_unavailable',
      'video_generation_failed',
      'video_download_failed',
      'generation_submission_unknown',
      'video_wait_timeout',
      'router_invalid_request',
      'router_key_invalid',
      'provider_authentication',
      'router_not_found',
      'router_models_unavailable',
      'video_artifact_retry_cooldown',
      'invalid_model_configuration',
      'integration_load_failed',
      'provider_unavailable',
    ]) {
      const zhText = describeVideoError(code, zh);
      const enText = describeVideoError(code, en);
      expect(zhText).toBeTruthy();
      expect(enText).toBeTruthy();
      expect(zhText).not.toBe(code);
      expect(enText).not.toBe(code);
      expect(zhText).toBe(zh.errorCodes[code]);
    }
  });

  it('zh-CN copy for video_task_not_found is localized, not the raw code', () => {
    const text = describeVideoError('video_task_not_found', zh);
    expect(text).toContain('视频任务');
    expect(text).not.toContain('video_task_not_found');
  });

  it('falls back to generationFailed for unknown machine codes', () => {
    expect(describeVideoError('brand_new_code', zh)).toBe(zh.generationFailed);
    expect(describeVideoError('brand_new_code', en)).toBe(en.generationFailed);
  });

  it('keeps unknown codes when fallbackUnknownCode is false (task center)', () => {
    expect(
      describeVideoError('brand_new_code', zh, { fallbackUnknownCode: false }),
    ).toBe('brand_new_code');
    expect(
      describeVideoError('boom', zh, { fallbackUnknownCode: false }),
    ).toBe('boom');
  });

  it('still maps known codes even when fallbackUnknownCode is false', () => {
    expect(
      describeVideoError('video_task_not_found', zh, { fallbackUnknownCode: false }),
    ).toBe(zh.errorCodes.video_task_not_found);
  });

  it('returns human text unchanged (idempotent for already-localized strings)', () => {
    const localized = zh.errorCodes.video_task_not_found;
    expect(describeVideoError(localized, zh)).toBe(localized);
    expect(describeVideoError('下载失败', zh)).toBe('下载失败');
    expect(describeVideoError('Something went wrong', en)).toBe('Something went wrong');
  });

  it('returns generationFailed for empty values', () => {
    expect(describeVideoError('', zh)).toBe(zh.generationFailed);
    expect(describeVideoError(null, zh)).toBe(zh.generationFailed);
    expect(describeVideoError(undefined, en)).toBe(en.generationFailed);
    expect(describeVideoError('   ', zh)).toBe(zh.generationFailed);
  });

  it('en and zh-CN errorCodes key sets are identical', () => {
    expect(Object.keys(en.errorCodes).sort()).toEqual(Object.keys(zh.errorCodes).sort());
  });
});
