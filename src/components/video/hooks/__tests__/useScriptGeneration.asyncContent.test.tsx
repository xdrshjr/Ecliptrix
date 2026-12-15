/**
 * Bug A 回归（docs/diagnoses/async-script-timeline-state-sync）：
 * 脚本生成 / 视频理解异步完成时不得用开始前捕获的过期快照整份覆盖 content；
 * 生成期间用户新增的素材、时间轴编辑、uiState 与文档改动必须保留。
 */
import { describe, it, expect, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { MaterialItem, ScriptSegment, VideoEditingTaskContent } from '@/types';
import * as httpModule from '@/lib/api/http-client';
import { useScriptGeneration } from '../useScriptGeneration';
import { useVideoChatContentBridge } from '../useVideoChatContentBridge';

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

describe('useScriptGeneration 异步回写取最新 content 为基底', () => {
  it('A1 handleGenerateScriptWithConfig 期间新增的 materials/uiState/markdown 不被旧快照覆盖', async () => {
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

    const inFlight = result.current.handleGenerateScriptWithConfig({
      language: 'chinese', consistency: 'moderate', segmentCount: 3,
    });

    // 等待期间：用户新增素材、改 uiState、改文档
    const userEdited: VideoEditingTaskContent = {
      ...latest,
      markdownContent: '用户改过的文案',
      materials: [newMaterial],
      uiState: {
        timelineCurrentTime: 12,
        currentTimelineState: { tracks: [{ id: 'v1', items: [] }] } as never,
      },
    };
    latest = userEdited;
    act(() => { rerender({ content: userEdited }); });

    await act(async () => {
      resolvePost({ success: true, segments: [seg('gen-1')] });
      await inFlight;
    });

    const finalContent = published[published.length - 1];
    expect(finalContent.scriptSegments?.map(s => s.id)).toEqual(['gen-1']);
    expect(finalContent.materials).toEqual([newMaterial]);
    expect(finalContent.uiState?.timelineCurrentTime).toBe(12);
    expect((finalContent.uiState as { currentTimelineState?: unknown }).currentTimelineState)
      .toEqual({ tracks: [{ id: 'v1', items: [] }] });
    expect(finalContent.markdownContent).toBe('用户改过的文案');
  });

  it('A2 被捕获的 handleScriptGenerated（视频理解回调）在 content 变化后也保留新素材', () => {
    let latest = makeContent();
    const published: VideoEditingTaskContent[] = [];
    const publish = (next: VideoEditingTaskContent) => { published.push(next); latest = next; };
    const { result, rerender } = renderHook(({ content }) =>
      useScriptGeneration('task-2', content.markdownContent, publish, content),
      { initialProps: { content: latest } });

    const capturedCallback = result.current.handleScriptGenerated;
    const userEdited: VideoEditingTaskContent = { ...latest, materials: [newMaterial] };
    rerender({ content: userEdited });
    capturedCallback([seg('understanding-1')]);

    const finalContent = published[published.length - 1];
    expect(finalContent.scriptSegments?.map(s => s.id)).toEqual(['understanding-1']);
    expect(finalContent.materials).toEqual([newMaterial]);
  });

  it('A3 被捕获的 handleUpdateSegments 在 content 变化后也保留 materials/uiState', () => {
    let latest = makeContent();
    const published: VideoEditingTaskContent[] = [];
    const publish = (next: VideoEditingTaskContent) => { published.push(next); latest = next; };
    const { result, rerender } = renderHook(({ content }) =>
      useScriptGeneration('task-3', content.markdownContent, publish, content),
      { initialProps: { content: latest } });

    const captured = result.current.handleUpdateSegments;
    const userEdited: VideoEditingTaskContent = {
      ...latest, materials: [newMaterial], uiState: { timelineCurrentTime: 9 },
    };
    rerender({ content: userEdited });
    captured([seg('edited-1')]);

    const finalContent = published[published.length - 1];
    expect(finalContent.scriptSegments?.map(s => s.id)).toEqual(['edited-1']);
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
    capturedScript.handleScriptGenerated([seg('bridge-1')]);

    const finalContent = published[published.length - 1];
    expect(finalContent.conversations?.map(c => c.id)).toEqual(['c1']);
    expect(finalContent.materials).toEqual([newMaterial]);
    expect(finalContent.uiState?.timelineCurrentTime).toBe(7);
  });
});
