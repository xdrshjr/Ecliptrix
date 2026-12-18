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
