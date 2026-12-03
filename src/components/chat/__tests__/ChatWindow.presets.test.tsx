/**
 * 审计 #22（WP-C，AC-C1 / AC-C2 / AC-C3 / AC-C5）。
 *
 * 缺陷：点「创意助手」卡片时，传给输入框的是**卡片描述**
 * （`creativeAssistantDesc` =「协助写作、头脑风暴和创意项目」），
 * 用户得先整句删掉才能打字——冷启动门槛反而更高。
 *
 * 需求第 731 行要的是把该预设的**提示词**带入输入框。本文件钉住两件事：
 *   1. `onUsePreset` 收到的是 prompt 的值，且**不等于** desc 的值；
 *   2. 卡片正文**仍然**渲染 desc（防止修 bug 时顺手把描述也改了）。
 *
 * 第 2 条不是凑数：prompt 与 desc 是两个语义（祈使句 vs 介绍句），
 * 若两者被写成同一段文案，`not.toBe` 会红——这正是 spec R-2 要防的返工。
 */

import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { translations } from '@/lib/i18n';
import ChatWindow from '../ChatWindow';

vi.mock('@/contexts/LocaleContext', () => ({
  useLocale: () => ({ t: translations.en, locale: 'en' }),
}));
vi.mock('@/contexts/NotificationContext', () => ({
  useNotification: () => ({ showConfirm: vi.fn(), showError: vi.fn() }),
}));

const welcome = translations.en.aiChat.welcomePage;

/** 空态（无会话）才会渲染这两张预设卡片。 */
const renderEmpty = (onUsePreset: (prompt: string) => void) =>
  render(
    <ChatWindow
      conversation={undefined}
      onStartConversation={vi.fn()}
      onUsePreset={onUsePreset}
      onSendMessage={vi.fn()}
      onClearMessages={vi.fn()}
      isLoading={false}
    />,
  );

/** 卡片标题所在的按钮——预设卡片本身。 */
const cardFor = (title: string) => {
  const button = screen.getByText(title).closest('button');
  if (!button) throw new Error(`no preset card button for ${title}`);
  return button as HTMLButtonElement;
};

describe('#22 · 预设卡片传的是提示词，不是描述', () => {
  it('AC-C1：创意助手卡片把 creativeAssistantPrompt 交给 onUsePreset', () => {
    const onUsePreset = vi.fn();
    renderEmpty(onUsePreset);

    fireEvent.click(cardFor(welcome.creativeAssistantTitle));

    expect(onUsePreset).toHaveBeenCalledTimes(1);
    expect(onUsePreset).toHaveBeenCalledWith(welcome.creativeAssistantPrompt);
  });

  it('AC-C2：收到的值不等于 creativeAssistantDesc（这是原始 bug 的判据）', () => {
    const onUsePreset = vi.fn();
    renderEmpty(onUsePreset);

    fireEvent.click(cardFor(welcome.creativeAssistantTitle));

    expect(onUsePreset.mock.calls[0][0]).not.toBe(welcome.creativeAssistantDesc);
  });

  it('AC-C3：卡片正文仍然渲染 desc（描述没有被顺手改掉）', () => {
    renderEmpty(vi.fn());

    const card = cardFor(welcome.creativeAssistantTitle);
    expect(card.textContent).toContain(welcome.creativeAssistantDesc);
    // 正文里**不该**出现 prompt：它是点下去之后才进输入框的东西。
    expect(card.textContent).not.toContain(welcome.creativeAssistantPrompt);
  });

  it('AC-C5：知识助手卡片同样传 prompt，同样不等于 desc', () => {
    const onUsePreset = vi.fn();
    renderEmpty(onUsePreset);

    fireEvent.click(cardFor(welcome.knowledgeAssistantTitle));

    expect(onUsePreset).toHaveBeenCalledWith(welcome.knowledgeAssistantPrompt);
    expect(onUsePreset.mock.calls[0][0]).not.toBe(welcome.knowledgeAssistantDesc);
  });

  it('两类文案确实不同语义：prompt 与 desc 在两种语言里都不相同', () => {
    for (const locale of ['en', 'zh-CN'] as const) {
      const page = translations[locale].aiChat.welcomePage;
      expect(page.creativeAssistantPrompt).not.toBe(page.creativeAssistantDesc);
      expect(page.knowledgeAssistantPrompt).not.toBe(page.knowledgeAssistantDesc);
      expect(page.creativeAssistantPrompt.trim()).not.toBe('');
      expect(page.knowledgeAssistantPrompt.trim()).not.toBe('');
    }
  });
});
