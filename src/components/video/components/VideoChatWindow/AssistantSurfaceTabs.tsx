'use client';

/**
 * AssistantSurfaceTabs — 右侧 AI 助手的两段式形态切换：「AI 对话 | Agent 智能体」。
 *
 * 用切换按钮组（role="group" + aria-pressed）而不是 tablist：浮窗内已有
 * ConversationTabs 这一真实 tablist + tabpanel，再嵌套一个无 tabpanel 的
 * tablist 只会让读屏与测试按 role 抓混（评审 RV2-06）。
 * 单个渲染点：VideoChatWindow 根节点最顶部（评审 RV2-05）。
 */

import React from 'react';
import { useLocale } from '@/contexts/LocaleContext';
import type { AssistantSurface } from '../../hooks/videoChatSessionModel';
import styles from './AssistantSurfaceTabs.module.css';

export interface AssistantSurfaceTabsProps {
  value: AssistantSurface;
  onChange: (next: AssistantSurface) => void;
  disabled?: boolean;
}

const OPTIONS: readonly AssistantSurface[] = ['chat', 'agent'];

export default function AssistantSurfaceTabs({
  value, onChange, disabled = false,
}: AssistantSurfaceTabsProps) {
  const { t } = useLocale();
  const copy = t.assistant.surface;
  return <div className={styles.root} role="group" aria-label={copy.label}>
    <div className={styles.segment}>
      {OPTIONS.map(option => <button key={option} type="button"
        className={styles.option}
        aria-pressed={value === option}
        disabled={disabled}
        onClick={() => { if (value !== option) onChange(option); }}>
        {copy[option]}
      </button>)}
    </div>
  </div>;
}
