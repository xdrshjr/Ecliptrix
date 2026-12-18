import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { translations } from '@/lib/i18n';
import AssistantWelcome from '../AssistantWelcome';

vi.mock('@/contexts/LocaleContext', () => ({
  useLocale: () => ({ t: translations['zh-CN'], locale: 'zh-CN' }),
}));

const copy = translations['zh-CN'].assistant;
const onSendMessage = vi.fn();

function renderWelcome(surface: 'chat' | 'agent') {
  const onPickPrompt = vi.fn();
  render(<AssistantWelcome surface={surface} onPickPrompt={onPickPrompt} />);
  return { onPickPrompt };
}

afterEach(cleanup);

describe('AssistantWelcome', () => {
  it('Agent 面标题、副标题与 3 枚建议胶囊来自 agentWelcome', () => {
    renderWelcome('agent');
    expect(screen.getByRole('heading', { level: 2 }).textContent)
      .toBe(copy.agentWelcome.title);
    expect(screen.getByText(copy.agentWelcome.subtitle)).toBeTruthy();
    for (const prompt of [copy.agentWelcome.prompt1, copy.agentWelcome.prompt2,
      copy.agentWelcome.prompt3]) {
      expect(screen.getByRole('button', { name: prompt })).toBeTruthy();
    }
  });

  it('AI 对话面使用不同标题、副标题与提示词', () => {
    renderWelcome('chat');
    expect(screen.getByRole('heading', { level: 2 }).textContent)
      .toBe(copy.chatWelcome.title);
    expect(copy.chatWelcome.title).not.toBe(copy.agentWelcome.title);
    expect(copy.chatWelcome.subtitle).not.toBe(copy.agentWelcome.subtitle);
    expect(screen.getByRole('button', { name: copy.chatWelcome.prompt1 })).toBeTruthy();
    expect(screen.queryByRole('button', { name: copy.agentWelcome.prompt1 })).toBeNull();
  });

  it('点击胶囊只调用 onPickPrompt 回填对应文案，绝不自动发送', () => {
    const { onPickPrompt } = renderWelcome('agent');
    fireEvent.click(screen.getByRole('button', { name: copy.agentWelcome.prompt2 }));
    expect(onPickPrompt).toHaveBeenCalledWith(copy.agentWelcome.prompt2);
    expect(onSendMessage).not.toHaveBeenCalled();
  });
});
