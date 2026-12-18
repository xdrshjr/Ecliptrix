'use client';

/**
 * AssistantWelcome — 双形态空态（对齐参考图：品牌标 + 大标题 + 副标题 + 3 枚建议胶囊）。
 *
 * 点击胶囊只把提示词回填到输入框（onPickPrompt 由 VideoChatWindow 固定接
 * `composer.setText` + focus），绝不自动发送（评审 RV2-13）。
 * 文案只从白名单键取，避免动态拼键被 dead-key 扫描误报。
 */

import React from 'react';
import Image from 'next/image';
import { useLocale } from '@/contexts/LocaleContext';
import type { AssistantSurface } from '../../hooks/videoChatSessionModel';
import styles from './AssistantWelcome.module.css';

export interface AssistantWelcomeProps {
  surface: AssistantSurface;
  /** 只回填，不发送。 */
  onPickPrompt: (text: string) => void;
}

export default function AssistantWelcome({
  surface, onPickPrompt,
}: AssistantWelcomeProps) {
  const { t } = useLocale();
  const copy = surface === 'chat' ? t.assistant.chatWelcome : t.assistant.agentWelcome;
  const prompts = [copy.prompt1, copy.prompt2, copy.prompt3];
  return <div className={styles.root}>
    <Image className={styles.mark} src="/brand/ecliptrix-mark.png"
      width={24} height={24} alt="" aria-hidden="true" />
    <h2 className={styles.title}>{copy.title}</h2>
    <p className={styles.subtitle}>{copy.subtitle}</p>
    <div className={styles.prompts}>
      {prompts.map(prompt => <button key={prompt} type="button"
        className={styles.prompt} onClick={() => onPickPrompt(prompt)}>
        {prompt}
      </button>)}
    </div>
  </div>;
}
