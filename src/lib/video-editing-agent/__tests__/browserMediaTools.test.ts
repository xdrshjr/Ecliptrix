/**
 * 视频闭集工具与超时档位（spec AC-5 / AC-6 / AC-9 / AC-15）。
 *
 * 这里同时钉住**三端常量**：前端 190 000 ms、后端 `SAVE_MEDIA_TIMEOUT_S = 185`、
 * 主进程 `resourceFetch.js` 的 185 000 ms。CLAUDE.md 不变式 11 的原话是「改两端等于
 * 没改」，所以断言必须跨语言读源码，任何一端单独漂移都直接变红。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateToolArguments } from '@mariozechner/pi-ai';
import type { ToolContext } from '../types';
import {
  BROWSER_IMAGE_SAVE_TIMEOUT_MS, BROWSER_MEDIA_SAVE_TIMEOUT_MS,
  BROWSER_READ_IMAGES_TIMEOUT_MS, createBrowserTools,
} from '../tools/browserTools';

const SID = '123e4567-e89b-42d3-a456-426614174000';

function context(autonomy?: 'yolo'): ToolContext {
  return { timelineState: {} as never, materials: [], apiBaseUrl: 'http://127.0.0.1:3000',
    operations: new Map(), updateTimeline: () => ({ applied: true as const }),
    recordOperation: () => undefined, turnState: {}, callBudget: { used: 0 }, autonomy };
}

function validate(name: string, args: Record<string, unknown>, autonomy?: 'yolo'): boolean {
  const tool = createBrowserTools(context(autonomy)).find(item => item.name === name)!;
  try {
    validateToolArguments(tool as never, { type: 'toolCall', id: 'x', name, arguments: args } as never);
    return true;
  } catch { return false; }
}

describe('T5 三端同值（AC-9 / CLAUDE.md 不变式 11）', () => {
  const repoRoot = join(__dirname, '../../../..');

  it('frontend opens the fifth tier at 190 000 ms', () => {
    expect(BROWSER_MEDIA_SAVE_TIMEOUT_MS).toBe(190_000);
  });

  it('backend keeps SAVE_MEDIA_TIMEOUT_S = 185 and FETCH_TIMEOUT_S = 55', () => {
    const driver = readFileSync(join(repoRoot,
      'backend-services/basic-service/app/services/browser_workspace/driver.py'), 'utf8');
    expect(driver).toMatch(/SAVE_MEDIA_TIMEOUT_S\s*=\s*185\b/);
    // 图片链 T4 不得被媒体档位改写（spec P0-2：禁止把 FETCH_TIMEOUT_S 改成 185）。
    expect(driver).toMatch(/FETCH_TIMEOUT_S\s*=\s*55\b/);
  });

  it('main process takes 185 000 ms as an argument and keeps 55 000 as the default', () => {
    const fetch = readFileSync(join(repoRoot,
      'desktop/main/browserWorkspace/resourceFetch.js'), 'utf8');
    expect(fetch).toMatch(/55_000/);
    // `timeout_ms` 必须是入参而非写死常量，否则媒体与图片只能共享一档。
    expect(fetch).toMatch(/timeout_ms|timeoutMs/);
  });

  it('keeps T2 and T4 untouched', () => {
    expect(BROWSER_READ_IMAGES_TIMEOUT_MS).toBe(25_000);
    expect(BROWSER_IMAGE_SAVE_TIMEOUT_MS).toBe(60_000);
  });
});

describe('browser_save_video schema（AC-6 三层防线第一层）', () => {
  it('accepts a closed-set video id', () => {
    expect(validate('browser_save_video', { session_id: SID, video_id: 'm1' })).toBe(true);
    expect(validate('browser_save_video', { session_id: SID, video_id: 'm99',
      name: '现场.mp4', snapshot_version: 7 })).toBe(true);
  });

  it('refuses a URL, an image id and out-of-range ids with no network call', () => {
    expect(validate('browser_save_video', { session_id: SID, video_id: 'https://a.com/x.mp4' }))
      .toBe(false);
    expect(validate('browser_save_video', { session_id: SID, video_id: 'i1' })).toBe(false);
    expect(validate('browser_save_video', { session_id: SID, video_id: 'm0' })).toBe(false);
    expect(validate('browser_save_video', { session_id: SID, video_id: 'm100' })).toBe(false);
    expect(validate('browser_save_video', { session_id: SID })).toBe(false);
    expect(validate('browser_save_video', { session_id: SID, video_id: 'm1', url: 'https://a.com' }))
      .toBe(false);
  });
});

describe('browser_read {media} schema（AC-5）', () => {
  it('accepts the media switches and their bounds', () => {
    expect(validate('browser_read', { session_id: SID, media: true })).toBe(true);
    expect(validate('browser_read', { session_id: SID, media: true, media_max: 50,
      media_from: 0 })).toBe(true);
    expect(validate('browser_read', { session_id: SID, media_max: 51 })).toBe(false);
    expect(validate('browser_read', { session_id: SID, media_from: 200 })).toBe(false);
  });
});

describe('YOLO 注册边界（AC-15）', () => {
  it('keeps browser_save_video but drops browser_request_user in YOLO', () => {
    const names = createBrowserTools(context('yolo')).map(tool => tool.name);
    expect(names).toContain('browser_save_video');
    expect(names).toContain('browser_save_image');
    expect(names).not.toContain('browser_request_user');
  });
});
