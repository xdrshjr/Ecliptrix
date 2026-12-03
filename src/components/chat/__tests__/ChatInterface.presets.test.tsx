/**
 * 审计 #22 终态判据（WP-C，AC-C4）。
 *
 * `ChatWindow.presets.test.tsx` 只证明「点击时传给 `onUsePreset` 的值是对的」，
 * 那是**中间态**。需求第 731 行的验收是「直接创建会话并**把该预设的提示词带入
 * 输入框**」——终点是输入框的 `value`，而这条接力链有三段：
 *
 *   `handleUsePreset`（ChatInterface）
 *     → `setPendingPresetPrompt(prompt)`        会话创建
 *     → prop `presetPrompt`                      交接
 *     → `setInputMessage(presetPrompt)`         回填（ChatWindow）
 *
 * 只测组件层会漏掉接力链上任何一处写错，中间环节坏了仍然全绿。
 * 所以本文件挂载 `ChatInterface` 本体，断言**输入框的 value**。
 */

import React, { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { translations } from '@/lib/i18n';
import type { ChatTaskContent } from '@/types';
import ChatInterface from '../ChatInterface';

vi.mock('@/contexts/LocaleContext', () => ({
  useLocale: () => ({ t: translations.en, locale: 'en' }),
}));
vi.mock('@/contexts/NotificationContext', () => ({
  useNotification: () => ({ showConfirm: vi.fn(), showError: vi.fn() }),
}));
// Sending is NOT exercised: nothing may go over the wire until the user
// presses send. `stream` is hoisted so the assertion below can see it.
const stream = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api/http-client', () => ({
  http: { stream },
  ApiError: class ApiError extends Error {},
}));
vi.mock('@/lib/utils/debugLog', () => ({ dlog: vi.fn() }));

const welcome = translations.en.aiChat.welcomePage;

// jsdom does not implement scrollIntoView; ChatWindow calls it from a timer,
// which would otherwise surface as an unhandled error after the test ends.
beforeEach(() => {
  stream.mockReset();
  Element.prototype.scrollIntoView = vi.fn();
});

/**
 * 承载真实状态的最小宿主：`ChatInterface` 是无状态受控组件，内容由父级持有。
 * `hasAutoInitialized: true` + 空 `conversations` 是刻意的——否则挂载即自动
 * 建一个会话，预设卡片（只在空态渲染）根本不会出现。
 */
const Harness: React.FC<{ initial: ChatTaskContent; onContent?: (c: ChatTaskContent) => void }> = ({
  initial,
  onContent,
}) => {
  const [content, setContent] = useState<ChatTaskContent>(initial);
  return (
    <ChatInterface
      taskId="task-preset-test"
      content={content}
      onUpdateContent={(next) => {
        onContent?.(next);
        setContent(next);
      }}
    />
  );
};

const emptyContent = (): ChatTaskContent => ({
  conversations: [],
  activeConversationId: null,
  uiState: { hasAutoInitialized: true, isLoading: false, isChatTypeModalOpen: false },
});

const cardFor = (title: string) => {
  const button = screen.getByText(title).closest('button');
  if (!button) throw new Error(`no preset card button for ${title}`);
  return button as HTMLButtonElement;
};

const composer = () => screen.getByRole('textbox') as HTMLTextAreaElement;

describe('#22 终态 · 点预设卡片后输入框里是提示词（AC-C4）', () => {
  it('创意助手：直接建会话，且输入框 value 等于 creativeAssistantPrompt', async () => {
    const onContent = vi.fn();
    render(<Harness initial={emptyContent()} onContent={onContent} />);

    fireEvent.click(cardFor(welcome.creativeAssistantTitle));

    // 中点一：会话已创建（需求第 731 行「直接创建会话」那一半）。
    await waitFor(() => expect(onContent).toHaveBeenCalled());
    const calls = onContent.mock.calls;
    const created = calls[calls.length - 1][0] as ChatTaskContent;
    expect(created.conversations).toHaveLength(1);
    expect(created.activeConversationId).toBe(created.conversations[0].id);

    // 终点：输入框里出现的就是提示词本身。
    await waitFor(() =>
      expect(composer().value).toBe(welcome.creativeAssistantPrompt),
    );
    // 而且不是那句介绍文案——这是原始 bug 的直接判据。
    expect(composer().value).not.toBe(welcome.creativeAssistantDesc);
  });

  it('知识助手：输入框 value 等于 knowledgeAssistantPrompt', async () => {
    const onContent = vi.fn();
    render(<Harness initial={emptyContent()} onContent={onContent} />);

    fireEvent.click(cardFor(welcome.knowledgeAssistantTitle));

    await waitFor(() =>
      expect(composer().value).toBe(welcome.knowledgeAssistantPrompt),
    );
    expect(composer().value).not.toBe(welcome.knowledgeAssistantDesc);
  });

  it('不自动发送：回填后没有任何请求发出（额度不能在用户改字之前被花掉）', async () => {
    render(<Harness initial={emptyContent()} />);

    fireEvent.click(cardFor(welcome.creativeAssistantTitle));

    await waitFor(() =>
      expect(composer().value).toBe(welcome.creativeAssistantPrompt),
    );
    // ChatWindow 收到 presetPrompt 只 setInputMessage，绝不调用 onSendMessage
    // → ChatInterface 的发送链路（http.stream）一次都不该被触发。
    expect(stream).not.toHaveBeenCalled();
  });

  it('提示词只回填一次：清空输入框后不会被重新塞回去', async () => {
    render(<Harness initial={emptyContent()} />);

    fireEvent.click(cardFor(welcome.creativeAssistantTitle));
    await waitFor(() =>
      expect(composer().value).toBe(welcome.creativeAssistantPrompt),
    );

    fireEvent.change(composer(), { target: { value: '我自己的问题' } });
    // 让父级有机会再渲染一轮：pendingPresetPrompt 已被 onPresetConsumed 清掉，
    // 因此不会再次 setInputMessage 覆盖用户输入。
    await waitFor(() => expect(composer().value).toBe('我自己的问题'));
    expect(composer().value).toBe('我自己的问题');
  });
});
