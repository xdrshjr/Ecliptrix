'use client';

import React, { createContext, useContext, useState, useCallback, ReactNode } from 'react';
import ToastContainer, { type ToastItem } from '@/components/ui/ToastContainer';

/**
 * A notification's text: either a literal string, or an i18n key resolved at
 * RENDER time so a toast already on screen follows a language switch (audit
 * #6). The `string` branch is kept so untouched call sites keep compiling.
 */
export type LocalizedText =
  | string
  | { i18nKey: string; params?: Record<string, string | number> };

/**
 * Identity used for de-duplication. Strings compare by value; localized
 * objects compare by (i18nKey + serialised params), which is stable across
 * renders even though every call site builds a fresh object literal. Without
 * this, swapping the type to an object would silently break de-duplication and
 * a repeated failure would stack identical toasts (review R-09).
 */
function notificationKey(message: LocalizedText): string {
  if (typeof message === 'string') return `s:${message}`;
  const params = message.params
    ? JSON.stringify(Object.entries(message.params).sort())
    : '';
  return `k:${message.i18nKey}|${params}`;
}

interface ToastActionOptions {
  /** Optional inline action, e.g. the undo on a soft-delete toast. */
  actionLabel?: LocalizedText;
  onAction?: () => void;
}

interface NotificationContextType {
  showNotification: (message: LocalizedText, type?: 'success' | 'error' | 'info' | 'warning', duration?: number, action?: ToastActionOptions) => void;
  showSuccess: (message: LocalizedText, duration?: number, action?: ToastActionOptions) => void;
  showError: (message: LocalizedText, duration?: number) => void;
  showInfo: (message: LocalizedText, duration?: number) => void;
  showWarning: (message: LocalizedText, duration?: number) => void;
  showConfirm: (message: LocalizedText, onConfirm: () => void, options?: { confirmLabel?: LocalizedText; cancelLabel?: LocalizedText }) => void;
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

interface NotificationProviderProps {
  children: ReactNode;
}

export const NotificationProvider: React.FC<NotificationProviderProps> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const generateId = useCallback(() => {
    return `toast-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  }, []);

  const removeToast = useCallback((id: string) => {
    setToasts(prev => prev.filter(toast => toast.id !== id));
  }, []);

  const showNotification = useCallback((
    message: LocalizedText,
    type: 'success' | 'error' | 'info' | 'warning' = 'info',
    duration: number = 4000,
    action?: ToastActionOptions,
  ) => {
    // 检查是否已经存在相同的消息（用稳定键比较，对象 message 不能按引用比）
    setToasts(prev => {
      const key = notificationKey(message);
      const existingToast = prev.find(
        toast => notificationKey(toast.message) === key && toast.type === type,
      );
      if (existingToast) {
        return prev; // 不添加重复的toast
      }

      const id = generateId();
      const newToast: ToastItem = {
        id,
        message,
        type,
        duration,
        ...(action?.onAction
          ? { actionLabel: action.actionLabel ?? message, onAction: action.onAction }
          : {}),
      };

      return [...prev, newToast];
    });
  }, [generateId]);

  const showSuccess = useCallback((message: LocalizedText, duration?: number, action?: ToastActionOptions) => {
    showNotification(message, 'success', duration, action);
  }, [showNotification]);

  const showError = useCallback((message: LocalizedText, duration?: number) => {
    showNotification(message, 'error', duration);
  }, [showNotification]);

  const showInfo = useCallback((message: LocalizedText, duration?: number) => {
    showNotification(message, 'info', duration);
  }, [showNotification]);

  const showWarning = useCallback((message: LocalizedText, duration?: number) => {
    showNotification(message, 'warning', duration);
  }, [showNotification]);

  const showConfirm = useCallback((
    message: LocalizedText,
    onConfirm: () => void,
    options?: { confirmLabel?: LocalizedText; cancelLabel?: LocalizedText }
  ) => {
    const id = generateId();
    const newToast: ToastItem = {
      id,
      message,
      type: 'warning',
      confirmAction: {
        onConfirm,
        confirmLabel: options?.confirmLabel,
        cancelLabel: options?.cancelLabel,
      },
    };
    setToasts(prev => [...prev, newToast]);
  }, [generateId]);

  const contextValue: NotificationContextType = {
    showNotification,
    showSuccess,
    showError,
    showInfo,
    showWarning,
    showConfirm
  };

  return (
    <NotificationContext.Provider value={contextValue}>
      {children}
      <ToastContainer toasts={toasts} onRemoveToast={removeToast} />
    </NotificationContext.Provider>
  );
};

export const useNotification = (): NotificationContextType => {
  const context = useContext(NotificationContext);
  if (context === undefined) {
    throw new Error('useNotification must be used within a NotificationProvider');
  }
  return context;
};