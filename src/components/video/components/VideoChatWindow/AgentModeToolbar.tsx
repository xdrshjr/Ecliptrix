'use client';

import React from 'react';
import { useLocale } from '@/contexts/LocaleContext';
import styles from './AgentComposer.module.css';

export interface AgentModeOptions {
  /** 是否处于 Agent 面（由 assistantSurface === 'agent' 派生）。 */
  agentMode: boolean;
  /** 旧开关回调；形态切换已由 AssistantSurfaceTabs 承担（保留字段供既有调用方编译）。 */
  onAgentModeChange: (enabled: boolean) => void;
  yolo: boolean;
  yoloReady: boolean;
  onYoloChange?: (enabled: boolean) => void;
  disabled: boolean;
  onCreativeBrainstormingClick?: () => void;
  onPolishClick?: () => void;
}

/**
 * Agent 工具条：仅保留「创意构思 / 智能润色」两个工具按钮。
 * 旧 Agent 开关已由 AssistantSurfaceTabs 取代，YoloToggle 移入
 * ComposerToolRow（评审 RV2-05 / §2.4-4）；`data-agent-mode-toolbar` 保留。
 */
export default function AgentModeToolbar({ mode }: { mode: AgentModeOptions }) {
  const { t } = useLocale();
  return <div className={styles.toolbar} data-agent-mode-toolbar="">
    <div className={styles.tools}>
      {mode.onCreativeBrainstormingClick && <button type="button"
        className={styles.button} disabled={mode.disabled}
        title={t.videoChatWindow.creativeBrainstormingTooltip}
        aria-label={t.videoChatWindow.creativeBrainstormingTooltip}
        onClick={mode.onCreativeBrainstormingClick}>
        <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"
          strokeWidth="1.6" aria-hidden="true">
          <path d="M9 18h6m-5 3h4M8 14a6 6 0 1 1 8 0c-1 1-1 2-1 3H9c0-1 0-2-1-3ZM12 1v2M3 5l2 2m14 0 2-2M1 12h2m18 0h2" />
        </svg>
      </button>}
      {mode.onPolishClick && <button type="button"
        className={styles.button} disabled={mode.disabled}
        title={t.videoChatWindow.polishContentTooltip}
        aria-label={t.videoChatWindow.polishContentTooltip}
        onClick={mode.onPolishClick}>
        <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"
          strokeWidth="1.6" aria-hidden="true">
          <path d="m14 4 6 6M3 21l4-1L21 6a2 2 0 0 0-3-3L4 17l-1 4ZM12 21h9" />
        </svg>
      </button>}
    </div>
  </div>;
}
