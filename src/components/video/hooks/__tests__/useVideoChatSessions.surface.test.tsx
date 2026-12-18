import React, { StrictMode, useState } from 'react';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { VideoEditingTaskContent } from '@/types';
import { useVideoChatContentBridge } from '../useVideoChatContentBridge';
import { useVideoChatSessions } from '../useVideoChatSessions';
import { createConversation, surfaceOfConversation } from '../videoChatSessionModel';

function useSessions(surface: 'chat' | 'agent', seed?: {
  conversations?: ReturnType<typeof createConversation>[];
  activeConversationId?: string | null;
}) {
  const [content, setContent] = useState({
    conversations: seed?.conversations ?? [],
    activeConversationId: seed?.activeConversationId ?? null,
  } as unknown as VideoEditingTaskContent);
  const bridge = useVideoChatContentBridge({ projectKey: 'p', content,
    onUpdateContent: setContent });
  const sessions = useVideoChatSessions({ projectKey: 'p', contentBridge: bridge,
    isConversationReady: true, getBusyReason: () => null,
    labels: { defaultTitle: '新会话 {n}' }, surface });
  return { content, bridge, sessions, setContent };
}

function useSwitchable(surface: 'chat' | 'agent', seed?: {
  conversations?: ReturnType<typeof createConversation>[];
  activeConversationId?: string | null;
}) {
  const [current, setCurrent] = useState(surface);
  const [content, setContent] = useState({
    conversations: seed?.conversations ?? [],
    activeConversationId: seed?.activeConversationId ?? null,
  } as unknown as VideoEditingTaskContent);
  const bridge = useVideoChatContentBridge({ projectKey: 'p', content,
    onUpdateContent: setContent });
  const sessions = useVideoChatSessions({ projectKey: 'p', contentBridge: bridge,
    isConversationReady: true, getBusyReason: () => null,
    labels: { defaultTitle: '新会话 {n}' }, surface: current });
  return { content, bridge, sessions, setCurrent, setContent };
}

describe('会话按 surface 分区', () => {
  it('旧会话无 surface 字段归 agent；chat 面为空时自动建一个', () => {
    const legacy = createConversation('old', '历史');
    delete (legacy as { surface?: string }).surface;
    expect(surfaceOfConversation(legacy)).toBe('agent');
    const { result } = renderHook(() => useSessions('chat', {
      conversations: [legacy], activeConversationId: 'old',
    }));
    expect(result.current.sessions.conversations).toHaveLength(1);
    expect(surfaceOfConversation(result.current.sessions.conversations[0])).toBe('chat');
    expect(result.current.sessions.conversations[0].id).not.toBe('old');
    const all = result.current.content.conversations ?? [];
    expect(all.some(item => item.id === 'old')).toBe(true);
  });

  it('切面只看到本面的会话，切回后原会话与 active 仍在', () => {
    const { result } = renderHook(() => useSwitchable('agent'));
    const agentId = result.current.sessions.activeConversationId!;
    act(() => {
      const r = result.current.sessions.switchSurface('chat');
      expect(r.ok).toBe(true);
      result.current.setCurrent('chat');
    });
    expect(result.current.sessions.conversations.every(
      item => surfaceOfConversation(item) === 'chat')).toBe(true);
    expect(result.current.content.activeConversationId)
      .toBe(result.current.sessions.activeConversationId);
    act(() => {
      result.current.sessions.switchSurface('agent');
      result.current.setCurrent('agent');
    });
    expect(result.current.sessions.activeConversationId).toBe(agentId);
    expect(result.current.sessions.conversations.some(item => item.id === agentId))
      .toBe(true);
  });

  it('switchSurface 在一次事务里原子写入 active，无需等 effect', () => {
    const { result } = renderHook(() => useSwitchable('agent'));
    const agentId = result.current.sessions.activeConversationId!;
    let switchedId: string | undefined;
    act(() => {
      const r = result.current.sessions.switchSurface('chat');
      switchedId = r.conversationId;
    });
    expect(switchedId).toBeTruthy();
    expect(switchedId).not.toBe(agentId);
    expect(result.current.content.activeConversationId).toBe(switchedId);
    expect(result.current.bridge.getActiveConversationId()).toBe(switchedId);
  });

  it('同面删到空用同面 fallback 补位，另一面的会话不动', () => {
    const chat = createConversation('c1', '聊天', 'chat');
    const agent = createConversation('a1', '智能体', 'agent');
    const { result } = renderHook(() => useSwitchable('chat', {
      conversations: [agent, chat], activeConversationId: 'c1',
    }));
    act(() => { result.current.sessions.deleteConversation('c1'); });
    const all = result.current.content.conversations ?? [];
    expect(all.some(item => item.id === 'a1')).toBe(true);
    const chatList = result.current.sessions.conversations;
    expect(chatList).toHaveLength(1);
    expect(chatList[0].id).not.toBe('c1');
    expect(surfaceOfConversation(chatList[0])).toBe('chat');
  });

  it('selectConversation 拒绝另一面的会话', () => {
    const chat = createConversation('c1', '聊天', 'chat');
    const agent = createConversation('a1', '智能体', 'agent');
    const { result } = renderHook(() => useSwitchable('chat', {
      conversations: [agent, chat], activeConversationId: 'c1',
    }));
    const r = result.current.sessions.selectConversation('a1');
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('not_found');
  });

  it('StrictMode 下每面只初始化一次', () => {
    const { result } = renderHook(() => useSwitchable('agent'), {
      wrapper: ({ children }) => <StrictMode>{children}</StrictMode>,
    });
    expect(result.current.content.conversations ?? []).toHaveLength(1);
    act(() => {
      result.current.sessions.switchSurface('chat');
      result.current.setCurrent('chat');
    });
    expect(result.current.sessions.conversations).toHaveLength(1);
  });
});
