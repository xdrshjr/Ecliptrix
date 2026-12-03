'use client';

import React, { useEffect, useState } from 'react';
import { useLocale } from '@/contexts/LocaleContext';
import type { Translations } from '@/lib/i18n';
import { resolveI18nKey } from '@/lib/resolveI18nKey';
import type { LocalizedText } from '@/contexts/NotificationContext';

export interface ToastProps {
  id: string;
  message: LocalizedText;
  type?: 'success' | 'error' | 'info' | 'warning';
  duration?: number;
  onClose: (id: string) => void;
  /** Single inline action, e.g. the undo on a soft-delete toast (audit #13). */
  actionLabel?: LocalizedText;
  onAction?: () => void;
  confirmAction?: {
    onConfirm: () => void;
    confirmLabel?: LocalizedText;
    cancelLabel?: LocalizedText;
  };
}

/**
 * Resolve a notification's text against the CURRENT locale, during render.
 *
 * This is what makes an on-screen toast follow a language switch without a
 * page reload (audit #6): the key is stored, the string is recomputed every
 * render from the live `t`.
 */
function useLocalizedText(t: Translations) {
  return (value: LocalizedText | undefined, fallback = ''): string => {
    if (value === undefined) return fallback;
    if (typeof value === 'string') return value;
    return resolveI18nKey(t, value.i18nKey, value.params);
  };
}

const Toast: React.FC<ToastProps> = ({
  id,
  message,
  type = 'info',
  duration = 4000,
  onClose,
  actionLabel,
  onAction,
  confirmAction
}) => {
  const { t } = useLocale();
  const resolve = useLocalizedText(t);
  const [isVisible, setIsVisible] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);

  useEffect(() => {
    // 延迟显示动画，确保组件已挂载
    const showTimer = setTimeout(() => {
      setIsVisible(true);
    }, 10);

    // 只有「确认」类 toast 常驻：它在等用户回答一个问题。带单一操作的 toast
    // 仍按 duration 自动关闭 —— 审计 #13 / spec §3.2 B-2 把撤销窗口定义为
    // toast 的存活期，永不关闭等于把窗口变成永久，与 30 天保留期说两套话。
    if (!confirmAction) {
      const closeTimer = setTimeout(() => {
        handleClose();
      }, duration);

      return () => {
        clearTimeout(showTimer);
        clearTimeout(closeTimer);
      };
    }

    return () => {
      clearTimeout(showTimer);
    };
  }, [duration, confirmAction]);

  const handleClose = () => {
    setIsLeaving(true);
    setTimeout(() => {
      onClose(id);
    }, 300); // 等待退出动画完成
  };

  const getToastStyles = () => {
    const baseStyles = "relative flex items-center gap-3 px-4 py-3 rounded-md shadow-lg border transition-all duration-300 ease-out";

    switch (type) {
      case 'success':
        return `${baseStyles} bg-card border-green-500/30 text-foreground`;
      case 'error':
        return `${baseStyles} bg-card border-destructive/30 text-foreground`;
      case 'warning':
        return `${baseStyles} bg-card border-yellow-500/30 text-foreground`;
      default:
        return `${baseStyles} bg-card border-primary/30 text-foreground`;
    }
  };

  const getIconStyles = () => {
    switch (type) {
      case 'success':
        return 'text-green-500';
      case 'error':
        return 'text-destructive';
      case 'warning':
        return 'text-yellow-500';
      default:
        return 'text-primary';
    }
  };

  const renderIcon = () => {
    const iconClass = `w-5 h-5 ${getIconStyles()}`;
    
    switch (type) {
      case 'success':
        return (
          <svg className={iconClass} fill="currentColor" viewBox="0 0 20 20">
            <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
          </svg>
        );
      case 'error':
        return (
          <svg className={iconClass} fill="currentColor" viewBox="0 0 20 20">
            <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
          </svg>
        );
      case 'warning':
        return (
          <svg className={iconClass} fill="currentColor" viewBox="0 0 20 20">
            <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
          </svg>
        );
      default:
        return (
          <svg className={iconClass} fill="currentColor" viewBox="0 0 20 20">
            <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clipRule="evenodd" />
          </svg>
        );
    }
  };

  return (
    <div
      className={`
        ${getToastStyles()}
        ${isVisible && !isLeaving ? 'translate-x-0 opacity-100' : 'translate-x-full opacity-0'}
        ${isLeaving ? 'translate-x-full opacity-0' : ''}
        transform
      `}
      role="alert"
      aria-live="polite"
    >
      {renderIcon()}
      
      <div className="flex-1">
        <div className="text-sm font-medium leading-relaxed">
          {resolve(message)}
        </div>
        {onAction && (
          <div className="flex items-center gap-2 mt-2">
            <button
              type="button"
              onClick={() => {
                onAction();
                handleClose();
              }}
              className="px-3 py-1 text-xs font-medium rounded-md bg-primary text-primary-foreground hover:bg-primary/90 transition-colors duration-200"
            >
              {resolve(actionLabel, t.common.confirm)}
            </button>
          </div>
        )}
        {confirmAction && (
          <div className="flex items-center gap-2 mt-2">
            <button
              onClick={() => {
                confirmAction.onConfirm();
                handleClose();
              }}
              className="px-3 py-1 text-xs font-medium rounded-md bg-destructive text-destructive-foreground hover:bg-destructive/90 transition-colors duration-200"
            >
              {resolve(confirmAction.confirmLabel, t.common.confirm)}
            </button>
            <button
              onClick={handleClose}
              className="px-3 py-1 text-xs font-medium rounded-md bg-accent text-accent-foreground hover:bg-accent/80 transition-colors duration-200"
            >
              {resolve(confirmAction.cancelLabel, t.common.cancel)}
            </button>
          </div>
        )}
      </div>

      {!confirmAction && !onAction && (
        <button
          onClick={handleClose}
          className="ml-2 p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors duration-200"
          aria-label={t.common.close}
        >
          <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
            <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
          </svg>
        </button>
      )}
    </div>
  );
};

export default Toast;