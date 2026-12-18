import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { translations } from '@/lib/i18n';
import type { Conversation } from '@/types';
import VideoChatWindow, { type VideoChatWindowProps } from '../VideoChatWindow';

const notify = vi.hoisted(() => ({
  showSuccess: vi.fn(), showWarning: vi.fn(), showError: vi.fn(), showConfirm: vi.fn(),
}));
const api = vi.hoisted(() => ({
  capabilities: vi.fn(), updateCategory: vi.fn(), uploadDocument: vi.fn(),
}));

vi.mock('@/contexts/LocaleContext', () => ({
  useLocale: () => ({ t: translations['zh-CN'], locale: 'zh-CN' }),
}));
vi.mock('@/contexts/NotificationContext', () => ({ useNotification: () => notify }));
vi.mock('@/lib/api/agentToolkit', () => ({
  AgentToolkitApiError: class extends Error {},
  fetchAgentToolkitCapabilities: api.capabilities,
  uploadDocument: api.uploadDocument,
}));
vi.mock('@/lib/api/agentSkills', () => ({ listSkills: vi.fn(async () => []) }));
vi.mock('@/lib/api/systemSettings', () => ({
  updateCategorySettings: api.updateCategory,
}));
vi.mock('@/components/chat/MarkdownRenderer', () => ({
  default: ({ content }: { content: string }) => <div>{content}</div>,
}));

const copy = translations['zh-CN'].assistant.tools;
const at = new Date(0);
const emptyConversation: Conversation = {
  id: 'c', title: 't', createdAt: at, updatedAt: at, messages: [],
};

function caps(crew?: { enabled: boolean; max_parallel: number; member_timeout_s: number }) {
  return {
    workspace: { available: true, enabled: true, root_label: 'w', used_bytes: 0,
      quota_bytes: 1, used_by_kind: {} },
    documents: { available: false, enabled: false, formats: [] },
    analysis: { available: false, enabled: false },
    memory: { available: false, enabled: false, entries: {} },
    ...(crew ? { crew } : {}),
    limits: { max_file_mb: 10, document_max_pages: 1, document_max_chars: 1,
      analysis_timeout_seconds: 1 },
  };
}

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
  api.capabilities.mockReset();
  api.updateCategory.mockReset();
  window.localStorage.clear();
});
afterEach(cleanup);

describe('VideoChatWindow — 团队芯片 (AC-13)', () => {
  it('caps 尚未回来时芯片禁用并显示 teamHint', async () => {
    api.capabilities.mockReturnValue(new Promise(() => {}));
    renderWindow({ onSurfaceChange: vi.fn() });
    const chip = screen.getByRole('button', { name: copy.team }) as HTMLButtonElement;
    expect(chip.disabled).toBe(true);
    expect(chip.getAttribute('title')).toBe(copy.teamHint);
    await waitFor(() => expect(api.capabilities).toHaveBeenCalled());
  });

  it('caps 已回来但旧后端无 crew 字段：不渲染团队芯片', async () => {
    api.capabilities.mockResolvedValue(caps());
    renderWindow({ onSurfaceChange: vi.fn() });
    await waitFor(() => expect(api.capabilities).toHaveBeenCalled());
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: copy.team })).toBeNull());
  });

  it('点击团队芯片写入 agent_toolkit 的 crew_enabled 布尔值并翻转选中态', async () => {
    api.capabilities.mockResolvedValue(caps({ enabled: true, max_parallel: 2,
      member_timeout_s: 60 }));
    api.updateCategory.mockResolvedValue({ success: true });
    renderWindow({ onSurfaceChange: vi.fn() });
    const chip = await screen.findByRole('button', { name: copy.team });
    expect(chip.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(chip);
    await waitFor(() => expect(api.updateCategory).toHaveBeenCalledWith(
      'agent_toolkit', { crew_enabled: false }));
    await waitFor(() => expect(chip.getAttribute('aria-pressed')).toBe('false'));
  });

  it('保存失败时回滚并 showError(teamSaveFailed)', async () => {
    api.capabilities.mockResolvedValue(caps({ enabled: false, max_parallel: 2,
      member_timeout_s: 60 }));
    api.updateCategory.mockRejectedValue(new Error('boom'));
    renderWindow({ onSurfaceChange: vi.fn() });
    const chip = await screen.findByRole('button', { name: copy.team });
    fireEvent.click(chip);
    await waitFor(() => expect(chip.getAttribute('aria-pressed')).toBe('false'));
    await waitFor(() => expect(notify.showError)
      .toHaveBeenCalledWith(copy.teamSaveFailed));
  });

  it('AI 对话面（chat）不渲染团队芯片与工具行', async () => {
    api.capabilities.mockResolvedValue(caps({ enabled: true, max_parallel: 2,
      member_timeout_s: 60 }));
    renderWindow({ surface: 'chat', agentMode: false, onSurfaceChange: vi.fn() });
    await waitFor(() => expect(api.capabilities).toHaveBeenCalled());
    expect(document.querySelector('[data-agent-composer-tools]')).toBeNull();
    expect(screen.queryByRole('button', { name: copy.team })).toBeNull();
  });
});

describe('VideoChatWindow — 「更多」菜单', () => {
  it('菜单不 Portal 到 body，且在卡片内部；点击新会话触发回调并关闭', async () => {
    api.capabilities.mockResolvedValue(caps());
    const onNewConversation = vi.fn();
    renderWindow({ onSurfaceChange: vi.fn(), onNewConversation });
    const button = await screen.findByRole('button', { name: new RegExp(copy.more) });
    fireEvent.click(button);
    const menu = screen.getByRole('menu');
    const card = document.querySelector('[data-agent-composer]');
    expect(document.body.contains(menu)).toBe(true);
    expect(menu.parentElement).not.toBe(document.body);
    expect(card?.contains(menu)).toBe(true);
    fireEvent.click(screen.getByRole('menuitem', { name: copy.newChat }));
    expect(onNewConversation).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('Escape 只关闭菜单并把焦点还给「更多」按钮', async () => {
    api.capabilities.mockResolvedValue(caps());
    renderWindow({ onSurfaceChange: vi.fn(), onNewConversation: vi.fn() });
    const button = await screen.findByRole('button', { name: new RegExp(copy.more) });
    fireEvent.click(button);
    expect(screen.getByRole('menu')).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(button);
  });
});
