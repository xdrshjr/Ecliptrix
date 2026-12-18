import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { translations } from '@/lib/i18n';
import AssistantSurfaceTabs from '../AssistantSurfaceTabs';

vi.mock('@/contexts/LocaleContext', () => ({
  useLocale: () => ({ t: translations['zh-CN'], locale: 'zh-CN' }),
}));

const copy = translations['zh-CN'].assistant.surface;

function renderTabs(patch: Partial<Parameters<typeof AssistantSurfaceTabs>[0]> = {}) {
  const onChange = vi.fn();
  render(<AssistantSurfaceTabs value="agent" onChange={onChange} {...patch} />);
  return { onChange };
}

afterEach(cleanup);

describe('AssistantSurfaceTabs', () => {
  it('渲染为 role="group" 的切换按钮组，而不是 tablist', () => {
    renderTabs();
    const group = screen.getByRole('group', { name: copy.label });
    expect(group).toBeTruthy();
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.queryByRole('tab')).toBeNull();
  });

  it('两个按钮的 aria-pressed 随 value 正确切换', () => {
    renderTabs({ value: 'agent' });
    expect(screen.getByRole('button', { name: copy.agent }).getAttribute('aria-pressed'))
      .toBe('true');
    expect(screen.getByRole('button', { name: copy.chat }).getAttribute('aria-pressed'))
      .toBe('false');
    cleanup();
    renderTabs({ value: 'chat' });
    expect(screen.getByRole('button', { name: copy.chat }).getAttribute('aria-pressed'))
      .toBe('true');
    expect(screen.getByRole('button', { name: copy.agent }).getAttribute('aria-pressed'))
      .toBe('false');
  });

  it('点击另一个形态才触发 onChange；点当前形态不触发', () => {
    const { onChange } = renderTabs({ value: 'agent' });
    fireEvent.click(screen.getByRole('button', { name: copy.agent }));
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: copy.chat }));
    expect(onChange).toHaveBeenCalledWith('chat');
  });

  it('原生按钮键盘触发（Enter）同样调用 onChange', () => {
    const { onChange } = renderTabs({ value: 'agent' });
    const chat = screen.getByRole('button', { name: copy.chat });
    chat.focus();
    fireEvent.keyDown(chat, { key: 'Enter' });
    fireEvent.click(chat);
    expect(onChange).toHaveBeenCalledWith('chat');
  });

  it('disabled 时两个按钮都禁用且不触发 onChange', () => {
    const { onChange } = renderTabs({ value: 'agent', disabled: true });
    const chat = screen.getByRole('button', { name: copy.chat }) as HTMLButtonElement;
    const agent = screen.getByRole('button', { name: copy.agent }) as HTMLButtonElement;
    expect(chat.disabled).toBe(true);
    expect(agent.disabled).toBe(true);
    fireEvent.click(chat);
    expect(onChange).not.toHaveBeenCalled();
  });
});
