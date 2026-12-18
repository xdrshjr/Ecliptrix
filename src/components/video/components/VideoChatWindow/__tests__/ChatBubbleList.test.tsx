/**
 * ChatBubbleList 气泡对话视图测试（AC-R2-01 / AC-R2-02）。
 *
 * DOM 断言 + CSS 源码断言（jsdom 读不到 CSS Modules，沿用本期既有约定，评审 RV3-04）。
 */
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { translations } from '@/lib/i18n';
import type { ChatMessage } from '@/types';
import ChatBubbleList from '../ChatBubbleList';

const clipboard = vi.hoisted(() => ({ copyToClipboard: vi.fn() }));
vi.mock('@/lib/clipboard', () => ({ copyToClipboard: clipboard.copyToClipboard }));

vi.mock('@/contexts/LocaleContext', () => ({
  useLocale: () => ({ t: translations['zh-CN'], locale: 'zh-CN' }),
}));
vi.mock('@/components/chat/MarkdownRenderer', () => ({
  default: ({ content }: { content: string }) => <div>{content}</div>,
}));

const copy = translations['zh-CN'].chatMessageBubble;
const at = new Date(0);
const userMessage: ChatMessage = {
  id: 'u1', role: 'user', content: '帮我构思一个视频选题', timestamp: at,
};
const assistantMessage: ChatMessage = {
  id: 'a1', role: 'assistant', content: '**好的**，建议如下', timestamp: at,
};

afterEach(() => { cleanup(); vi.useRealTimers(); clipboard.copyToClipboard.mockReset(); });

describe('ChatBubbleList — 气泡渲染 (AC-R2-01)', () => {
  it('用户消息与助手消息分别以 data-message-role 渲染', () => {
    const { container } = render(
      <ChatBubbleList messages={[userMessage, assistantMessage]} />);
    expect(container.querySelectorAll('[data-message-role="user"]')).toHaveLength(1);
    expect(container.querySelectorAll('[data-message-role="assistant"]')).toHaveLength(1);
    expect(screen.getByText('帮我构思一个视频选题')).toBeTruthy();
    expect(screen.getByText('**好的**，建议如下')).toBeTruthy();
    expect(container.querySelector('.agent-chat-messages')).toBeNull();
  });

  it('流式消息显示光标且不渲染操作按钮；非流式渲染复制与转换脚本按钮', () => {
    render(<ChatBubbleList messages={[
      userMessage,
      { ...assistantMessage, isStreaming: true },
    ]} onConvertToScript={vi.fn()} />);
    const cursor = screen.getByText('|');
    expect(cursor.getAttribute('aria-hidden')).toBe('true');
    expect(screen.queryByRole('button', { name: copy.copyMessageTitle })).toBeNull();
    cleanup();

    render(<ChatBubbleList messages={[userMessage, assistantMessage]}
      onConvertToScript={vi.fn()} />);
    expect(screen.getByRole('button', { name: copy.copyMessageTitle })).toBeTruthy();
    expect(screen.getByRole('button', { name: copy.convertToScriptTitle })).toBeTruthy();
  });

  it('未传 onConvertToScript 时不渲染转换脚本按钮（AC-R2-02）', () => {
    render(<ChatBubbleList messages={[userMessage, assistantMessage]} />);
    expect(screen.queryByRole('button', { name: copy.convertToScriptTitle })).toBeNull();
    expect(screen.getByRole('button', { name: copy.copyMessageTitle })).toBeTruthy();
  });

  it('压缩摘要消息（system + metadata.compaction）不渲染任何气泡 (RV3-06)', () => {
    const compaction: ChatMessage = {
      id: 'c1', role: 'system', content: '摘要', timestamp: at,
      metadata: { type: 'compaction', compaction: { coveredCount: 2 } as never },
    };
    const { container } = render(
      <ChatBubbleList messages={[userMessage, compaction, assistantMessage]} />);
    expect(container.querySelectorAll('[data-message-role]')).toHaveLength(2);
    expect(screen.queryByText('摘要')).toBeNull();
  });
});

describe('ChatBubbleList — 复制与转换脚本回调 (AC-R2-02)', () => {
  it('点击复制调用 copyToClipboard，2s 后恢复标签', async () => {
    vi.useFakeTimers();
    clipboard.copyToClipboard.mockResolvedValue({ success: true });
    render(<ChatBubbleList messages={[assistantMessage]} />);
    const copyBtn = screen.getByRole('button', { name: copy.copyMessageTitle });
    await act(async () => { fireEvent.click(copyBtn); });
    expect(clipboard.copyToClipboard).toHaveBeenCalledWith(assistantMessage.content);
    expect(copyBtn.getAttribute('title')).toBe(copy.copiedTitle);
    act(() => { vi.advanceTimersByTime(2000); });
    expect(copyBtn.getAttribute('title')).toBe(copy.copyMessageTitle);
  });

  it('点击转换脚本调用 onConvertToScript(content)', () => {
    const onConvert = vi.fn();
    render(<ChatBubbleList messages={[assistantMessage]} onConvertToScript={onConvert} />);
    fireEvent.click(screen.getByRole('button', { name: copy.convertToScriptTitle }));
    expect(onConvert).toHaveBeenCalledWith(assistantMessage.content);
  });
});
