'use client';

import React from 'react';
import Toast from './Toast';
import type { LocalizedText } from '@/contexts/NotificationContext';

export interface ToastItem {
  id: string;
  message: LocalizedText;
  type?: 'success' | 'error' | 'info' | 'warning';
  duration?: number;
  /** Single inline action (e.g. undo). Mutually exclusive with confirmAction. */
  actionLabel?: LocalizedText;
  onAction?: () => void;
  confirmAction?: {
    onConfirm: () => void;
    confirmLabel?: LocalizedText;
    cancelLabel?: LocalizedText;
  };
}

interface ToastContainerProps {
  toasts: ToastItem[];
  onRemoveToast: (id: string) => void;
}

const ToastContainer: React.FC<ToastContainerProps> = ({ toasts, onRemoveToast }) => {
  if (toasts.length === 0) {
    return null;
  }

  return (
    <div className="fixed top-4 right-4 z-[10002] flex flex-col gap-2 max-w-sm">
      {toasts.map((toast) => (
        <Toast
          key={toast.id}
          id={toast.id}
          message={toast.message}
          type={toast.type}
          duration={toast.duration}
          onClose={onRemoveToast}
          actionLabel={toast.actionLabel}
          onAction={toast.onAction}
          confirmAction={toast.confirmAction}
        />
      ))}
    </div>
  );
};

export default ToastContainer;