import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MaterialItem } from '@/types';
import { useMaterialCacheRevalidation } from '../useMaterialCacheRevalidation';

const mocks = vi.hoisted(() => ({ post: vi.fn() }));

vi.mock('@/lib/api/http-client', () => ({
  http: { post: mocks.post },
}));

const CACHE = '/api/storage/files/cached_materials';

function makeMaterial(id: string, over: Partial<MaterialItem> = {}): MaterialItem {
  return {
    id,
    name: `${id}.mp4`,
    type: 'video',
    format: 'mp4',
    size: 1024,
    url: `https://videos.pexels.com/${id}.mp4`,
    createdAt: new Date('2026-12-01T00:00:00.000Z'),
    cacheStatus: 'ready',
    cacheUrl: `${CACHE}/pexels/${id}.mp4`,
    metadata: { source: 'pexels', sourceId: id },
    ...over,
  } as MaterialItem;
}

describe('useMaterialCacheRevalidation', () => {
  beforeEach(() => {
    mocks.post.mockReset();
  });

  it('无候选时不发请求', () => {
    const patch = vi.fn();
    renderHook(() => useMaterialCacheRevalidation(
      [makeMaterial('m1', { cacheUrl: '/api/storage/files/video/local.mp4' })], patch));
    expect(mocks.post).not.toHaveBeenCalled();
  });

  it('2 条候选只发 1 次 POST，且只对失效条目 patch', async () => {
    mocks.post.mockResolvedValue({
      success: true,
      items: [
        { index: 0, source: 'pexels', source_id: 'm1', status: 'ready',
          local_url: `${CACHE}/pexels/m1.mp4`, remote_url: null, error_message: null },
        { index: 1, source: 'pexels', source_id: 'm2', status: 'failed',
          local_url: null, remote_url: 'https://videos.pexels.com/m2.mp4',
          error_message: 'cached_file_missing' },
      ],
    });
    const patch = vi.fn();
    renderHook(() => useMaterialCacheRevalidation([makeMaterial('m1'), makeMaterial('m2')], patch));
    await waitFor(() => expect(mocks.post).toHaveBeenCalledTimes(1));
    expect(mocks.post.mock.calls[0][0]).toBe('/api/material/revalidate');
    await waitFor(() => expect(patch).toHaveBeenCalledTimes(1));
    expect(patch).toHaveBeenCalledWith('m2', expect.objectContaining({
      cacheStatus: 'failed',
      cacheError: 'cached_file_missing',
      serverUrl: 'https://videos.pexels.com/m2.mp4',
    }));
  });

  it('重复渲染不二次请求', async () => {
    mocks.post.mockResolvedValue({
      success: true,
      items: [{ index: 0, source: 'pexels', source_id: 'm1', status: 'ready',
        local_url: `${CACHE}/pexels/m1.mp4`, remote_url: null, error_message: null }],
    });
    const patch = vi.fn();
    const { rerender } = renderHook(
      ({ materials }) => useMaterialCacheRevalidation(materials, patch),
      { initialProps: { materials: [makeMaterial('m1')] } },
    );
    await waitFor(() => expect(mocks.post).toHaveBeenCalledTimes(1));
    rerender({ materials: [makeMaterial('m1', { cacheStatus: 'failed' })] });
    rerender({ materials: [makeMaterial('m1')] });
    expect(mocks.post).toHaveBeenCalledTimes(1);
  });

  it('请求 reject 不抛未捕获异常、不 patch', async () => {
    mocks.post.mockRejectedValue(new Error('boom'));
    const patch = vi.fn();
    renderHook(() => useMaterialCacheRevalidation([makeMaterial('m1')], patch));
    await waitFor(() => expect(mocks.post).toHaveBeenCalled());
    await act(async () => { await Promise.resolve(); });
    expect(patch).not.toHaveBeenCalled();
  });

  it('候选 >200 条时按每批 ≤200 顺序分批，按 entry.index 回填', async () => {
    const materials = Array.from({ length: 205 }, (_, i) => makeMaterial(`m${i}`));
    mocks.post
      .mockResolvedValueOnce({
        success: true,
        items: Array.from({ length: 200 }, (_, i) => ({
          index: i, source: 'pexels', source_id: `m${i}`, status: 'failed',
          local_url: null, remote_url: `https://videos.pexels.com/m${i}.mp4`,
          error_message: 'cached_file_missing',
        })),
      })
      .mockResolvedValueOnce({
        success: true,
        items: [0, 1, 2, 3, 4].map((offset) => ({
          index: offset, source: 'pexels', source_id: `m${200 + offset}`,
          status: 'failed', local_url: null,
          remote_url: `https://videos.pexels.com/m${200 + offset}.mp4`,
          error_message: 'cached_file_missing',
        })),
      });
    const patched: string[] = [];
    const patch = vi.fn((id: string) => { patched.push(id); });
    renderHook(() => useMaterialCacheRevalidation(materials, patch));
    await waitFor(() => expect(mocks.post).toHaveBeenCalledTimes(2));
    expect(mocks.post.mock.calls[0][1].items).toHaveLength(200);
    expect(mocks.post.mock.calls[1][1].items).toHaveLength(5);
    await waitFor(() => expect(patched).toContain('m200'));
    // 第二批的 index 已按批次起点偏移回填到 m200..m204
    expect(patched).toContain('m204');
  });
});
