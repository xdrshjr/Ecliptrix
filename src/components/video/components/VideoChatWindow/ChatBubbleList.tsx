'use client';

/**
 * ChatBubbleList — AI 对话面（surface === 'chat'）的气泡对话视图。
 *
 * 右对齐用户气泡 + 左对齐助手卡片（Markdown 渲染、悬停复制 / 转换视频脚本、
 * 流式光标、底部时间）。Agent 面仍由 `TimelineChatPanel` 渲染时间轴节点，
 * 本组件不触碰 Agent 面。
 *
 * 参考图 1；设计依据：docs/plans/assistant-dual-surface-and-taskbar-cleanup/spec.md
 * §2.1（D-R2-01，评审 RV3-04 / RV3-06 / RV3-10）。
 */

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ChatMessage } from '@/types';
import MarkdownRenderer from '@/components/chat/MarkdownRenderer';
import { useLocale } from '@/contexts/LocaleContext';
import { copyToClipboard } from '@/lib/clipboard';
import { isCompactionMessage } from '@/components/video/hooks/conversationCompaction';
import { formatTimestamp } from './timeline/utils';
import styles from './ChatBubbleList.module.css';

export interface ChatBubbleListProps {
  /** 当前会话的消息（已按会话排序，外层保证非空）。 */
  messages: ChatMessage[];
  /** 与 VideoChatWindow 的 isVisible 一致：false 时暂停自动滚动恢复。 */
  isVisible?: boolean;
  /** 助手消息卡片右上角「转换视频脚本」；缺省不渲染该按钮。 */
  onConvertToScript?: (content: string) => void;
  /** 与 TimelineChatPanel 同形，复用 viewCache.getScroll/setScroll。 */
  scrollCache?: {
    get(): { top: number; follow: boolean };
    set(snapshot: { top: number; follow: boolean }): void;
  };
}

function CopyIcon() {
  return <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"
    fill="none" stroke="currentColor" strokeWidth="1.7"
    strokeLinecap="round" strokeLinejoin="round">
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15V5a2 2 0 0 1 2-2h10" />
  </svg>;
}

function ConvertIcon() {
  return <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"
    fill="none" stroke="currentColor" strokeWidth="1.7"
    strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 12h14m-6-6 6 6-6 6" />
  </svg>;
}

/**
 * 阅读位置与自动跟随，语义逐条对照 `TimelineChatPanel.useVisibleScroll`。
 * 不引用其内部 hooks（未导出）。
 */
function useBubbleScroll(
  isVisible: boolean,
  scrollCache?: ChatBubbleListProps['scrollCache'],
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const visibleRef = useRef(isVisible);
  const snapshotRef = useRef(scrollCache?.get() ?? { top: 0, follow: true });
  const cacheRef = useRef(scrollCache);
  cacheRef.current = scrollCache;
  visibleRef.current = isVisible;

  const scrollToBottom = useCallback(() => {
    const container = containerRef.current;
    if (!visibleRef.current || !container || !snapshotRef.current.follow) return;
    container.scrollTop = Math.max(0,
      container.scrollHeight - container.clientHeight);
    snapshotRef.current.top = container.scrollTop;
    cacheRef.current?.set({ ...snapshotRef.current });
  }, []);

  const handleScroll = useCallback(() => {
    const container = containerRef.current;
    if (!visibleRef.current || !container) return;
    // 程序滚动触发的 scroll 事件不得改写用户当前选择的跟随策略。
    if (container.scrollTop === snapshotRef.current.top) return;
    snapshotRef.current = {
      top: container.scrollTop,
      follow: container.scrollHeight - container.scrollTop -
        container.clientHeight < 100,
    };
    cacheRef.current?.set({ ...snapshotRef.current });
  }, []);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!isVisible || !container) return;
    const maxTop = Math.max(0, container.scrollHeight - container.clientHeight);
    container.scrollTop = snapshotRef.current.follow
      ? maxTop : Math.min(snapshotRef.current.top, maxTop);
    snapshotRef.current.top = container.scrollTop;
  }, [isVisible]);

  useLayoutEffect(() => () => {
    cacheRef.current?.set({ ...snapshotRef.current });
  }, []);

  return { containerRef, scrollToBottom, handleScroll };
}

export default function ChatBubbleList({
  messages, isVisible = true, onConvertToScript, scrollCache,
}: ChatBubbleListProps) {
  const { t } = useLocale();
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { containerRef, scrollToBottom, handleScroll } =
    useBubbleScroll(isVisible, scrollCache);

  useEffect(() => () => {
    if (copyTimer.current) clearTimeout(copyTimer.current);
  }, []);

  const handleCopy = useCallback(async (message: ChatMessage) => {
    const result = await copyToClipboard(message.content);
    if (!result.success) return;
    setCopiedId(message.id);
    if (copyTimer.current) clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => {
      setCopiedId(id => (id === message.id ? null : id));
    }, 2000);
  }, []);

  // 消息变化后滚动；有流式消息时以 150ms 节拍跟随。
  useEffect(() => {
    if (!isVisible) return;
    const timer = setTimeout(() => scrollToBottom(), 100);
    return () => clearTimeout(timer);
  }, [messages, scrollToBottom, isVisible]);

  const hasStreaming = useMemo(
    () => messages.some(m => m.isStreaming),
    [messages],
  );

  useEffect(() => {
    if (!isVisible || !hasStreaming) return;
    const id = setInterval(scrollToBottom, 150);
    return () => clearInterval(id);
  }, [hasStreaming, scrollToBottom, isVisible]);

  return <div ref={containerRef} className={styles.list}
    data-chat-bubbles="" onScroll={handleScroll}>
    {messages.map((m) => {
      // 压缩摘要（system + compaction）不渲染为气泡：chat 面当前不会触发压缩，
      // 且压缩消息在时间轴分支自带撤销入口（评审 RV3-06）。
      if (isCompactionMessage(m)) return null;
      if (m.role === 'user') {
        return <div key={m.id} data-message-role="user" className={styles.rowUser}>
          <div className={styles.stackUser}>
            <div className={styles.bubbleUser}>{m.content}</div>
            <span className={styles.time}>{formatTimestamp(m.timestamp)}</span>
          </div>
        </div>;
      }
      return <div key={m.id} data-message-role="assistant" className={styles.rowAssistant}>
        <div className={styles.stackAssistant}>
          <div className={styles.bubbleAssistant}>
            <MarkdownRenderer content={m.content} isUser={false}
              isStreaming={!!m.isStreaming} />
            {m.isStreaming && <span className={styles.cursor} aria-hidden="true">|</span>}
            {!m.isStreaming && (
              <div className={styles.actions}>
                <button type="button" className={styles.action}
                  aria-label={t.chatMessageBubble.copyMessageTitle}
                  title={copiedId === m.id
                    ? t.chatMessageBubble.copiedTitle
                    : t.chatMessageBubble.copyMessageTitle}
                  onClick={() => { void handleCopy(m); }}>
                  <CopyIcon />
                </button>
                {onConvertToScript && (
                  <button type="button" className={styles.action}
                    aria-label={t.chatMessageBubble.convertToScriptTitle}
                    title={t.chatMessageBubble.convertToScriptTitle}
                    onClick={() => onConvertToScript(m.content)}>
                    <ConvertIcon />
                  </button>
                )}
              </div>
            )}
          </div>
          <span className={styles.time}>{formatTimestamp(m.timestamp)}</span>
        </div>
      </div>;
    })}
  </div>;
}
