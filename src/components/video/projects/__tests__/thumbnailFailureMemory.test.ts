import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  THUMBNAIL_FAILURE_STORAGE_KEY,
  THUMBNAIL_FAILURE_TTL_MS,
  clearThumbnailFailureMemory,
  isThumbnailSuppressed,
  markThumbnailFailed,
} from '../thumbnailFailureMemory';

describe('thumbnailFailureMemory', () => {
  beforeEach(() => clearThumbnailFailureMemory());
  afterEach(() => clearThumbnailFailureMemory());

  it('记录失败后 TTL 内抑制、过期后失效', () => {
    const now = 1_000_000;
    markThumbnailFailed('p1', 'v1', now);
    expect(isThumbnailSuppressed('p1', 'v1', now + 1000)).toBe(true);
    expect(isThumbnailSuppressed('p1', 'v1', now + THUMBNAIL_FAILURE_TTL_MS)).toBe(true);
    expect(isThumbnailSuppressed('p1', 'v1', now + THUMBNAIL_FAILURE_TTL_MS + 1)).toBe(false);
  });

  it('updatedAt 变化即不同键（项目保存后允许重试）', () => {
    markThumbnailFailed('p1', 'v1', 1000);
    expect(isThumbnailSuppressed('p1', 'v1', 2000)).toBe(true);
    expect(isThumbnailSuppressed('p1', 'v2', 2000)).toBe(false);
  });

  it('超过 64 条淘汰最旧写入', () => {
    for (let i = 0; i < 70; i += 1) {
      markThumbnailFailed(`p${i}`, 'v', 1000 + i);
    }
    expect(isThumbnailSuppressed('p0', 'v', 2000)).toBe(false);
    expect(isThumbnailSuppressed('p69', 'v', 2000)).toBe(true);
    const parsed = JSON.parse(localStorage.getItem(THUMBNAIL_FAILURE_STORAGE_KEY) || '{}');
    expect(Object.keys(parsed).length).toBeLessThanOrEqual(64);
  });

  it('损坏 JSON 视为空', () => {
    localStorage.setItem(THUMBNAIL_FAILURE_STORAGE_KEY, '{not-json');
    expect(isThumbnailSuppressed('p1', 'v1', 1000)).toBe(false);
    markThumbnailFailed('p1', 'v1', 1000);
    expect(isThumbnailSuppressed('p1', 'v1', 2000)).toBe(true);
  });

  it('localStorage 抛错时退化为仅内存 Map', () => {
    const original = window.localStorage;
    const broken: Storage = {
      getItem() { throw new Error('denied'); },
      setItem() { throw new Error('quota'); },
      removeItem() { throw new Error('denied'); },
      clear() { throw new Error('denied'); },
      key() { return null; },
      length: 0,
    };
    Object.defineProperty(window, 'localStorage', { configurable: true, value: broken });
    try {
      markThumbnailFailed('p1', 'v1', 1000);
      expect(isThumbnailSuppressed('p1', 'v1', 2000)).toBe(true);
      expect(isThumbnailSuppressed('p1', 'v1', 1000 + THUMBNAIL_FAILURE_TTL_MS + 1)).toBe(false);
    } finally {
      Object.defineProperty(window, 'localStorage', { configurable: true, value: original });
    }
  });

  it('clearThumbnailFailureMemory 清空内存与存储', () => {
    markThumbnailFailed('p1', 'v1', 1000);
    clearThumbnailFailureMemory();
    expect(isThumbnailSuppressed('p1', 'v1', 2000)).toBe(false);
    expect(localStorage.getItem(THUMBNAIL_FAILURE_STORAGE_KEY)).toBeNull();
  });
});
