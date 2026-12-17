/**
 * @vitest-environment node
 *
 * 纯函数测试（不依赖 DOM）；末尾两条源码断言用例需要 node:fs，
 * 与 VideoEditorContainer.recoveryBackup.test.ts 同形态。
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { MaterialItem } from '@/types';
import type { TimelineData, TimelineItemData } from '../../timeline/domain/types';
import {
  buildRevalidateItems,
  collectStaleCacheRefs,
  isStaleCacheCandidate,
  repairTimelineItemMediaRefs,
  revalidatePatch,
  type MaterialRevalidateEntry,
} from '../cacheRevalidation';

const CACHE = '/api/storage/files/cached_materials';

function makeMaterial(over: Partial<MaterialItem> = {}): MaterialItem {
  return {
    id: 'm1',
    name: 'clip.mp4',
    type: 'video',
    format: 'mp4',
    size: 1024,
    url: 'https://videos.pexels.com/v.mp4',
    createdAt: new Date('2026-12-01T00:00:00.000Z'),
    metadata: { source: 'pexels', sourceId: '37563828' },
    ...over,
  } as MaterialItem;
}

function entry(over: Partial<MaterialRevalidateEntry> = {}): MaterialRevalidateEntry {
  return {
    index: 0,
    source: 'pexels',
    source_id: '37563828',
    status: 'failed',
    local_url: null,
    remote_url: 'https://videos.pexels.com/v.mp4',
    error_message: 'cached_file_missing',
    ...over,
  };
}

function item(over: Partial<TimelineItemData> = {}): TimelineItemData {
  return {
    id: 'item-1',
    name: 'clip',
    type: 'video',
    startTime: 0,
    duration: 5,
    trackId: 'video-1',
    color: '#4A90D9',
    materialId: 'm1',
    ...over,
  };
}

function timeline(items: TimelineItemData[]): TimelineData {
  return {
    currentTime: 0, totalDuration: 5, zoomLevel: 1, playbackRate: 1,
    isPlaying: false, snapToGrid: true, gridSize: 0.5, scrollLeft: 0,
    tracks: [{
      id: 'video-1', name: 'Video 1', type: 'video', height: 80,
      isLocked: false, isMuted: false, isVisible: true, volume: 100, order: 0, items,
    }],
  };
}

describe('isStaleCacheCandidate', () => {
  it('ready + cached_materials cacheUrl → true', () => {
    expect(isStaleCacheCandidate(makeMaterial({
      cacheStatus: 'ready', cacheUrl: `${CACHE}/pexels/37563828.mp4`,
    }))).toBe(true);
  });

  it('本地上传路径 / 非 ready → false', () => {
    expect(isStaleCacheCandidate(makeMaterial({
      cacheStatus: 'ready', cacheUrl: '/api/storage/files/video/local.mp4',
    }))).toBe(false);
    expect(isStaleCacheCandidate(makeMaterial({
      cacheStatus: 'failed', cacheUrl: `${CACHE}/pexels/37563828.mp4`,
    }))).toBe(false);
    expect(isStaleCacheCandidate(makeMaterial({ cacheStatus: 'ready' }))).toBe(false);
  });
});

describe('buildRevalidateItems', () => {
  it('按 composite key 去重并带出 source/source_id/url/cache_url', () => {
    const first = makeMaterial({
      id: 'a', cacheStatus: 'ready', cacheUrl: `${CACHE}/pexels/37563828.mp4`,
    });
    const duplicate = makeMaterial({
      id: 'b', cacheStatus: 'ready', cacheUrl: `${CACHE}/pexels/37563828.mp4`,
    });
    const healthy = makeMaterial({
      id: 'c', cacheStatus: 'ready', cacheUrl: '/api/storage/files/video/local.mp4',
    });
    const items = buildRevalidateItems([first, duplicate, healthy]);
    expect(items).toHaveLength(1);
    expect(items[0]).toEqual({
      source: 'pexels',
      source_id: '37563828',
      url: 'https://videos.pexels.com/v.mp4',
      cache_url: `${CACHE}/pexels/37563828.mp4`,
    });
  });
});

describe('revalidatePatch', () => {
  it('ready 且有 local_url → null（健康，不写任何字段）', () => {
    const material = makeMaterial({
      cacheStatus: 'ready', cacheUrl: `${CACHE}/pexels/37563828.mp4`,
    });
    expect(revalidatePatch(material, entry({
      status: 'ready', local_url: `${CACHE}/pexels/37563828.mp4`, error_message: null,
    }))).toBeNull();
  });

  it('pending / downloading 不产生任何补丁（RV-05）', () => {
    const material = makeMaterial({
      cacheStatus: 'ready', cacheUrl: `${CACHE}/pexels/37563828.mp4`,
    });
    expect(revalidatePatch(material, entry({ status: 'pending' }))).toBeNull();
    expect(revalidatePatch(material, entry({ status: 'downloading' }))).toBeNull();
  });

  it('failed 清 cacheUrl/storageKey 并回填 remote_url 到 url/serverUrl', () => {
    const material = makeMaterial({
      cacheStatus: 'ready',
      cacheUrl: `${CACHE}/pexels/37563828.mp4`,
      storageKey: 'cached_materials/pexels/37563828.mp4',
      url: `${CACHE}/pexels/37563828.mp4`,
      serverUrl: `${CACHE}/pexels/37563828.mp4`,
      metadata: {
        source: 'pexels',
        sourceId: '37563828',
        localResolvedUrl: `${CACHE}/pexels/37563828.mp4`,
      },
    });
    const patch = revalidatePatch(material, entry())!;
    expect(patch).toMatchObject({
      cacheStatus: 'failed',
      cacheError: 'cached_file_missing',
    });
    expect('cacheUrl' in patch && patch.cacheUrl === undefined).toBe(true);
    expect('storageKey' in patch && patch.storageKey === undefined).toBe(true);
    expect(patch.url).toBe('https://videos.pexels.com/v.mp4');
    expect(patch.serverUrl).toBe('https://videos.pexels.com/v.mp4');
    // RV-03：即使回填了远程源，也仍删除死的 metadata.localResolvedUrl。
    expect((patch.metadata as Record<string, unknown>).localResolvedUrl).toBeUndefined();
    expect((patch.metadata as Record<string, unknown>).source).toBe('pexels');
  });

  it('无 remote_url 且 url 为死缓存路径时清 url/serverUrl 并删 localResolvedUrl', () => {
    const material = makeMaterial({
      cacheStatus: 'ready',
      cacheUrl: `${CACHE}/workspace/abc.mp4`,
      url: `${CACHE}/workspace/abc.mp4`,
      serverUrl: `${CACHE}/workspace/abc.mp4`,
      metadata: {
        source: 'workspace',
        sourceId: 'workspace-abc',
        localResolvedUrl: `${CACHE}/workspace/abc.mp4`,
      },
    });
    const patch = revalidatePatch(material, entry({
      status: 'failed', remote_url: null, error_message: 'cached_file_missing',
    }))!;
    expect(patch.url).toBe('');
    expect(patch.serverUrl).toBe('');
    expect(Object.prototype.hasOwnProperty.call(patch.metadata, 'localResolvedUrl')).toBe(false);
  });

  it('missing 状态按 failed 处理，可用 metadata.originalUrl 兜底 remote', () => {
    const material = makeMaterial({
      cacheStatus: 'ready',
      cacheUrl: `${CACHE}/web/abc.png`,
      url: `${CACHE}/web/abc.png`,
      metadata: {
        source: 'web',
        sourceId: 'provenance-uuid',
        originalUrl: 'https://example.com/origin.png',
      },
    });
    const patch = revalidatePatch(material, entry({
      status: 'missing', remote_url: null, error_message: null,
    }))!;
    expect(patch.cacheStatus).toBe('failed');
    expect(patch.cacheError).toBe('cached_file_missing');
    expect(patch.url).toBe('https://example.com/origin.png');
    expect(patch.serverUrl).toBe('https://example.com/origin.png');
  });

  it('missing 时 provenance.final_url 亦作兜底 remote', () => {
    const material = makeMaterial({
      cacheStatus: 'ready',
      cacheUrl: `${CACHE}/web/abc.png`,
      url: `${CACHE}/web/abc.png`,
      metadata: {
        source: 'web',
        sourceId: 'provenance-uuid',
        provenance: {
          final_url: 'https://example.com/final.png',
        } as never,
      },
    });
    const patch = revalidatePatch(material, entry({
      status: 'missing', remote_url: null, error_message: null,
    }))!;
    expect(patch.url).toBe('https://example.com/final.png');
  });

  it('非 http(s) 的 remote_url 不被采用', () => {
    const material = makeMaterial({
      cacheStatus: 'ready',
      cacheUrl: `${CACHE}/workspace/abc.mp4`,
      url: `${CACHE}/workspace/abc.mp4`,
      metadata: { source: 'workspace', sourceId: 'workspace-abc' },
    });
    const patch = revalidatePatch(material, entry({
      remote_url: '/api/storage/files/cached_materials/workspace/abc.mp4',
    }))!;
    expect(patch.url).toBe('');
  });

  it('无 remote_url 时只清死缓存字段，不连带清掉仍然有效的 serverUrl', () => {
    const material = makeMaterial({
      cacheStatus: 'ready',
      cacheUrl: `${CACHE}/pexels/37563828.mp4`,
      url: `${CACHE}/pexels/37563828.mp4`,
      serverUrl: 'https://cdn.example.com/original.mp4',
      metadata: { source: 'pexels', sourceId: '37563828' },
    });
    const patch = revalidatePatch(material, entry({
      status: 'failed', remote_url: null, error_message: 'cached_file_missing',
    }))!;
    expect(patch.url).toBe('');
    expect(Object.prototype.hasOwnProperty.call(patch, 'serverUrl')).toBe(false);
  });
});

describe('collectStaleCacheRefs + repairTimelineItemMediaRefs (RV-04)', () => {
  it('清掉 item 快照里的死缓存路径，有 remoteUrl 时回填 url/serverUrl', () => {
    const material = makeMaterial({
      id: 'm1',
      cacheStatus: 'ready',
      cacheUrl: `${CACHE}/pexels/37563828.mp4`,
      metadata: { source: 'pexels', sourceId: '37563828' },
    });
    const cleared = collectStaleCacheRefs([material]);
    const input = timeline([item({
      cacheUrl: `${CACHE}/pexels/37563828.mp4`,
      url: `${CACHE}/pexels/37563828.mp4`,
      serverUrl: `${CACHE}/pexels/37563828.mp4`,
      metadata: { localResolvedUrl: `${CACHE}/pexels/37563828.mp4` },
    })]);
    const fixed = repairTimelineItemMediaRefs(input, cleared);
    const fixedItem = fixed.tracks[0].items[0];
    expect(fixedItem.cacheUrl).toBeUndefined();
    expect(fixedItem.metadata?.localResolvedUrl).toBeUndefined();
    // metadata.originalUrl 不在该 material 上，remoteUrl 取不到 → 清为空
    expect(fixedItem.url).toBeUndefined();
  });

  it('material 带 metadata.originalUrl 时回填 item.url/serverUrl', () => {
    const material = makeMaterial({
      id: 'm1',
      cacheStatus: 'ready',
      cacheUrl: `${CACHE}/web/abc.png`,
      metadata: {
        source: 'web',
        sourceId: 'web-abc',
        originalUrl: 'https://example.com/origin.png',
      },
    });
    const cleared = collectStaleCacheRefs([material]);
    const input = timeline([item({
      type: 'video',
      materialId: 'm1',
      cacheUrl: `${CACHE}/web/abc.png`,
      url: `${CACHE}/web/abc.png`,
    })]);
    const fixed = repairTimelineItemMediaRefs(input, cleared);
    const fixedItem = fixed.tracks[0].items[0];
    expect(fixedItem.cacheUrl).toBeUndefined();
    expect(fixedItem.url).toBe('https://example.com/origin.png');
    expect(fixedItem.serverUrl).toBe('https://example.com/origin.png');
  });

  it('无变化的 item 返回同一 timeline 引用', () => {
    const material = makeMaterial({
      id: 'm1', cacheStatus: 'ready', cacheUrl: `${CACHE}/pexels/37563828.mp4`,
    });
    const cleared = collectStaleCacheRefs([material]);
    const input = timeline([item({ materialId: 'other-material', url: 'https://x.com/a.mp4' })]);
    expect(repairTimelineItemMediaRefs(input, cleared)).toBe(input);
  });

  it('audio item 同样被修复', () => {
    const material = makeMaterial({
      id: 'a1', type: 'audio', format: 'mp3', name: 'sound.mp3',
      cacheStatus: 'ready', cacheUrl: `${CACHE}/freesound/77.mp3`,
      metadata: { source: 'freesound', sourceId: '77' },
    });
    const cleared = collectStaleCacheRefs([material]);
    const input = timeline([{
      ...item({ type: 'audio', materialId: 'a1' }),
      cacheUrl: `${CACHE}/freesound/77.mp3`,
    }]);
    const fixed = repairTimelineItemMediaRefs(input, cleared);
    expect(fixed.tracks[0].items[0].cacheUrl).toBeUndefined();
  });

  it('VideoEditorContainer 在 setContent(hydrated) 前调用 collectStaleCacheRefs + repairTimelineItemMediaRefs', () => {
    const source = readFileSync(
      resolve(__dirname, '..', '..', 'projects', 'VideoEditorContainer.tsx'),
      'utf-8',
    );
    const collect = source.indexOf('collectStaleCacheRefs(');
    const repair = source.indexOf('repairTimelineItemMediaRefs(');
    const setContent = source.indexOf('setContent(hydrated)');
    expect(collect).toBeGreaterThan(-1);
    expect(repair).toBeGreaterThan(collect);
    expect(repair).toBeLessThan(setContent);
  });

  it('useMaterialManagement 接线了 useMaterialCacheRevalidation', () => {
    const source = readFileSync(
      resolve(__dirname, '..', '..', 'hooks', 'useMaterialManagement.ts'),
      'utf-8',
    );
    expect(source).toContain('useMaterialCacheRevalidation(materials, patchMaterialCache)');
  });
});
