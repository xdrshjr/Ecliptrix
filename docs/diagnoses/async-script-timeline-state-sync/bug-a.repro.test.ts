/**
 * 回归用例（评审节点翻转为修复后期望行为）：Bug A
 * 脚本生成 / 视频理解异步完成时不得用开始前捕获的过期快照覆盖 content（project_data）：
 * 生成期间新增的 materials / uiState / 时间轴 / 文档改动必须保留，scriptSegments 为最新结果。
 *
 * 运行：
 *   node node_modules/vitest/vitest.mjs run --config docs/diagnoses/async-script-timeline-state-sync/repro.config.ts --reporter=verbose --no-color
 */
import { describe, it, expect, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { MaterialItem, ScriptSegment, VideoEditingTaskContent } from '@/types';
import * as httpModule from '@/lib/api/http-client';
import { useScriptGeneration } from '@/components/video/hooks/useScriptGeneration';
import { useVideoChatContentBridge } from '@/components/video/hooks/useVideoChatContentBridge';

const seg = (id: string): ScriptSegment => ({
  id,
  title: `段落 ${id}`,
  sentences: [{ id: `${id}-s1`, text: '第一句' }],
  duration: 5,
});

function makeContent(extra: Partial<VideoEditingTaskContent> = {}): VideoEditingTaskContent {
  return {
    markdownContent: '原始文案',
    lastModified: new Date(0),
    scriptSegments: [seg('old')],
    materials: [],
    uiState: { timelineCurrentTime: 0 },
    ...extra,
  };
}

const newMaterial = { id: 'm-new', name: '新素材', type: 'video', format: 'mp4', size: 1, url: '/n.mp4' } as MaterialItem;

describe('Bug A：脚本生成异步完成取最新 content 为基底（修复后）', () => {
  it('A1 handleGenerateScriptWithConfig 期间新增的 materials/uiState 被保留', async () => {
    let resolvePost!: (v: unknown) => void;
    vi.spyOn(httpModule.http, 'post').mockImplementation(() =>
      new Promise((resolve) => { resolvePost = resolve; }) as never);

    let latest = makeContent();
    const published: VideoEditingTaskContent[] = [];
    const publish = (next: VideoEditingTaskContent) => {
      published.push(next);
      latest = next;
    };
    const { result, rerender } = renderHook(({ content }) =>
      useScriptGeneration('task-1', content.markdownContent, publish, content),
      { initialProps: { content: latest } });

    // 发起脚本生成（耗时数十秒），闭包持有此时的 currentContent
    const inFlight = result.current.handleGenerateScriptWithConfig({
      language: 'chinese', consistency: 'moderate', segmentCount: 3,
    });

    // 等待期间：用户在素材库新增素材、改 uiState、拖时间轴
    const userEdited: VideoEditingTaskContent = {
      ...latest,
      materials: [newMaterial],
      uiState: {
        timelineCurrentTime: 12,
        currentTimelineState: { tracks: [{ id: 'v1', items: [] }] } as never,
      },
    };
    latest = userEdited;
    act(() => { rerender({ content: userEdited }); });

    // 脚本生成返回
    await act(async () => {
      resolvePost({ success: true, segments: [seg('gen-1')] });
      await inFlight;
    });

    const finalContent = published[published.length - 1];
    console.log('[REPRO A1] final materials =', JSON.stringify(finalContent.materials));
    console.log('[REPRO A1] final uiState =', JSON.stringify(finalContent.uiState));
    console.log('[REPRO A1] final scriptSegments =', finalContent.scriptSegments?.map(s => s.id));
    expect(finalContent.scriptSegments?.map(s => s.id)).toEqual(['gen-1']);
    // 修复后：新增素材与 uiState 改动保留
    expect(finalContent.materials).toEqual([newMaterial]);
    expect(finalContent.uiState?.timelineCurrentTime).toBe(12);
    expect((finalContent.uiState as { currentTimelineState?: unknown }).currentTimelineState)
      .toEqual({ tracks: [{ id: 'v1', items: [] }] });
  });

  it('A2 捕获的 handleScriptGenerated（视频理解回调）在 content 变化后也保留新素材', () => {
    let latest = makeContent();
    const published: VideoEditingTaskContent[] = [];
    const publish = (next: VideoEditingTaskContent) => { published.push(next); latest = next; };
    const { result, rerender } = renderHook(({ content }) =>
      useScriptGeneration('task-2', content.markdownContent, publish, content),
      { initialProps: { content: latest } });

    // 视频理解 hook 在发起时捕获了回调（useConvertToScript / useVideoUnderstandingScript 的真实形态）
    const capturedCallback = result.current.handleScriptGenerated;

    const userEdited: VideoEditingTaskContent = { ...latest, materials: [newMaterial] };
    rerender({ content: userEdited });
    capturedCallback([seg('understanding-1')]);

    const finalContent = published[published.length - 1];
    console.log('[REPRO A2] final materials =', JSON.stringify(finalContent.materials));
    expect(finalContent.scriptSegments?.map(s => s.id)).toEqual(['understanding-1']);
    expect(finalContent.materials).toEqual([newMaterial]); // 修复后：新增素材保留
  });

  it('A3 捕获的 handleUpdateSegments 在 content 变化后也保留 materials/uiState', () => {
    let latest = makeContent();
    const published: VideoEditingTaskContent[] = [];
    const publish = (next: VideoEditingTaskContent) => { published.push(next); latest = next; };
    const { result, rerender } = renderHook(({ content }) =>
      useScriptGeneration('task-3', content.markdownContent, publish, content),
      { initialProps: { content: latest } });

    const captured = result.current.handleUpdateSegments; // 异步富化链路捕获的版本
    const userEdited: VideoEditingTaskContent = {
      ...latest, materials: [newMaterial], uiState: { timelineCurrentTime: 9 },
    };
    rerender({ content: userEdited });
    captured([seg('edited-1')]);

    const finalContent = published[published.length - 1];
    console.log('[REPRO A3] final materials =', JSON.stringify(finalContent.materials));
    console.log('[REPRO A3] final uiState =', JSON.stringify(finalContent.uiState));
    expect(finalContent.materials).toEqual([newMaterial]);
    expect(finalContent.uiState?.timelineCurrentTime).toBe(9);
  });

  it('A4 经真实 useVideoChatContentBridge：会话、素材与 uiState 都保留', () => {
    let latest = makeContent({
      conversations: [{ id: 'c1', title: 't', messages: [], createdAt: new Date(0), updatedAt: new Date(0) } as never],
      activeConversationId: 'c1',
    });
    const published: VideoEditingTaskContent[] = [];
    const publish = (next: VideoEditingTaskContent) => { published.push(next); latest = next; };
    const { result, rerender } = renderHook(({ content }) => {
      const bridge = useVideoChatContentBridge({ projectKey: 'p', content, onUpdateContent: publish });
      const script = useScriptGeneration('task-4', content.markdownContent, bridge.publishProjectContent, content);
      return { bridge, script };
    }, { initialProps: { content: latest } });

    const capturedScript = result.current.script;
    const userEdited: VideoEditingTaskContent = { ...latest, materials: [newMaterial], uiState: { timelineCurrentTime: 7 } };
    rerender({ content: userEdited });
    // 视频理解/异步回调在发起时捕获了 script 对象（闭包）
    capturedScript.handleScriptGenerated([seg('bridge-1')]);

    const finalContent = published[published.length - 1];
    console.log('[REPRO A4] final materials =', JSON.stringify(finalContent.materials));
    console.log('[REPRO A4] final uiState =', JSON.stringify(finalContent.uiState));
    expect(finalContent.conversations?.map(c => c.id)).toEqual(['c1']); // 会话被桥接保留
    expect(finalContent.materials).toEqual([newMaterial]); // 修复后：素材保留
    expect(finalContent.uiState?.timelineCurrentTime).toBe(7); // 修复后：uiState 保留
  });
});
