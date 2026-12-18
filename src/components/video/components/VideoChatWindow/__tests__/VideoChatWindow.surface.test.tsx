import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { translations } from '@/lib/i18n';
import type { Conversation } from '@/types';
import VideoChatWindow, { type VideoChatWindowProps } from '../VideoChatWindow';

const notify = vi.hoisted(() => ({
  showSuccess: vi.fn(), showWarning: vi.fn(), showError: vi.fn(), showConfirm: vi.fn(),
}));

vi.mock('@/contexts/LocaleContext', () => ({
  useLocale: () => ({ t: translations['zh-CN'], locale: 'zh-CN' }),
}));
vi.mock('@/contexts/NotificationContext', () => ({ useNotification: () => notify }));
vi.mock('@/lib/api/agentToolkit', () => ({
  AgentToolkitApiError: class extends Error {},
  fetchAgentToolkitCapabilities: vi.fn(async () => null),
  uploadDocument: vi.fn(),
}));
vi.mock('@/lib/api/agentSkills', () => ({ listSkills: vi.fn(async () => []) }));
vi.mock('@/components/chat/MarkdownRenderer', () => ({
  default: ({ content }: { content: string }) => <div>{content}</div>,
}));

const at = new Date(0);
const emptyConversation: Conversation = {
  id: 'c', title: 't', createdAt: at, updatedAt: at, messages: [],
};

function renderWindow(patch: Partial<VideoChatWindowProps> = {}) {
  const props: VideoChatWindowProps = {
    conversation: emptyConversation,
    onSendMessage: vi.fn().mockResolvedValue(undefined),
    onClearMessages: vi.fn(),
    isLoading: false, agentMode: true, onAgentModeChange: vi.fn(),
    agentIsExecuting: false, ...patch,
  };
  return { props, ...render(<VideoChatWindow {...props} />) };
}

beforeEach(() => {
  Object.values(notify).forEach(fn => fn.mockReset());
  window.localStorage.clear();
});
afterEach(cleanup);

describe('VideoChatWindow — 双形态空态与切换器', () => {
  it('传入 onSurfaceChange 时在根顶部渲染形态切换器，aria-pressed 跟随 surface', () => {
    renderWindow({ surface: 'agent', onSurfaceChange: vi.fn() });
    const group = screen.getByRole('group',
      { name: translations['zh-CN'].assistant.surface.label });
    expect(group).toBeTruthy();
    expect(screen.getByRole('button', {
      name: translations['zh-CN'].assistant.surface.agent,
    }).getAttribute('aria-pressed')).toBe('true');
  });

  it('缺省不渲染切换器（现有测试不受影响）', () => {
    renderWindow();
    expect(screen.queryByRole('group',
      { name: translations['zh-CN'].assistant.surface.label })).toBeNull();
  });

  it('空会话渲染欢迎页；点击建议胶囊只回填输入框，不发送', () => {
    const { props } = renderWindow({ surface: 'agent' });
    expect(screen.getByRole('heading', { level: 2 }).textContent)
      .toBe(translations['zh-CN'].assistant.agentWelcome.title);
    const prompt = translations['zh-CN'].assistant.agentWelcome.prompt1;
    fireEvent.click(screen.getByRole('button', { name: prompt }));
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe(prompt);
    expect(props.onSendMessage).not.toHaveBeenCalled();
  });

  it('AI 对话面空态用 chatWelcome 文案', () => {
    renderWindow({ surface: 'chat', agentMode: false, onSurfaceChange: vi.fn() });
    expect(screen.getByRole('heading', { level: 2 }).textContent)
      .toBe(translations['zh-CN'].assistant.chatWelcome.title);
  });

  it('conversation 为 undefined 时保留空白占位，不渲染欢迎页也不崩溃', () => {
    renderWindow({ conversation: undefined });
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
  });
});

describe('VideoChatWindow — AI 对话面气泡视图与附件禁用 (AC-R2-03)', () => {
  const copy = translations['zh-CN'];
  const at = new Date(0);
  const withMessages: Conversation = {
    id: 'c', title: 't', createdAt: at, updatedAt: at,
    messages: [
      { id: 'u1', role: 'user', content: '你好', timestamp: at },
      { id: 'a1', role: 'assistant', content: '你好呀', timestamp: at },
    ],
  };

  it('chat 面有消息 → 渲染气泡 data-chat-bubbles，不渲染时间轴节点', () => {
    const { container } = renderWindow({
      conversation: withMessages, surface: 'chat', agentMode: false,
      onSurfaceChange: vi.fn(),
    });
    expect(container.querySelector('[data-chat-bubbles]')).not.toBeNull();
    expect(container.querySelector('.agent-chat-messages')).toBeNull();
    expect(container.textContent).not.toContain(copy.agentTimeline.userAuthor);
  });

  it('未传 onConvertMessageToScript 时 chat 面无转换脚本按钮；传了才有', () => {
    renderWindow({ conversation: withMessages, surface: 'chat', agentMode: false });
    expect(screen.queryByRole('button', {
      name: copy.chatMessageBubble.convertToScriptTitle,
    })).toBeNull();
    cleanup();
    renderWindow({ conversation: withMessages, surface: 'chat', agentMode: false,
      onConvertMessageToScript: vi.fn() });
    expect(screen.getByRole('button', {
      name: copy.chatMessageBubble.convertToScriptTitle,
    })).toBeTruthy();
  });

  it('agent 面有消息 → 仍渲染 TimelineChatPanel（不渲染 data-chat-bubbles）', () => {
    const { container } = renderWindow({
      conversation: withMessages, surface: 'agent', agentMode: true,
    });
    expect(container.querySelector('[data-chat-bubbles]')).toBeNull();
    expect(container.querySelector('.agent-chat-messages')).not.toBeNull();
  });

  it('chat 面附件按钮 disabled，且 title 为 attachDisabled', () => {
    renderWindow({ surface: 'chat', agentMode: false });
    const attach = screen.getByRole('button', {
      name: copy.agentToolkit.attachDocument,
    });
    expect(attach).toBeDisabled();
    expect(attach.getAttribute('title')).toBe(copy.agentToolkit.attachDisabled);
  });

  it('chat 面无 [data-agent-composer-tools]，有 Enter 提示；agent 面反之', () => {
    renderWindow({ surface: 'chat', agentMode: false });
    expect(document.querySelector('[data-agent-composer-tools]')).toBeNull();
    expect(screen.getByText(copy.aiChat.enterToSendHint)).toBeTruthy();
    cleanup();
    renderWindow({ surface: 'agent', agentMode: true });
    expect(document.querySelector('[data-agent-composer-tools]')).not.toBeNull();
    expect(screen.queryByText(copy.aiChat.enterToSendHint)).toBeNull();
  });
});
