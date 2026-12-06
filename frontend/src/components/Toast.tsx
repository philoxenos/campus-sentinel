import React from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, X } from 'lucide-react';

export interface ToastMessage {
  id: string;
  type: 'error' | 'success' | 'warning';
  title?: string;
  message: string;
  durationMs?: number;
}

interface ToastProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export const ToastContainer: React.FC<ToastProps> = ({ toasts, onDismiss }) => {
  return (
    <div className="fixed bottom-4 inset-x-3 sm:inset-x-auto sm:right-6 sm:bottom-6 z-50 flex flex-col gap-3 sm:max-w-lg pointer-events-none">
      {toasts.map((toast) => {
        const isError = toast.type === 'error';
        const isWarning = toast.type === 'warning';
        const duration = toast.durationMs ?? (isError || isWarning ? 5500 : 3800);

        const cardStyle = isError
          ? 'bg-[var(--up-maroon-soft)] border-[var(--up-maroon-border)] text-[var(--ink)]'
          : isWarning
            ? 'bg-[var(--up-gold-soft)] border-[var(--up-gold)] text-[var(--ink)]'
            : 'bg-[var(--up-green-soft)] border-[var(--up-green-border)] text-[var(--ink)]';

        const barStyle = isError
          ? 'bg-[var(--up-maroon)]'
          : isWarning
            ? 'bg-[var(--up-gold-lip)]'
            : 'bg-[var(--up-green)]';

        return (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto relative overflow-hidden p-4 sm:p-5 rounded-2xl border-2 border-b-4 shadow-xl flex items-start gap-3.5 animate-duo-pop ${cardStyle}`}
          >
            {isError ? (
              <AlertCircle className="w-6 h-6 text-[var(--up-maroon)] shrink-0 mt-0.5" />
            ) : isWarning ? (
              <AlertTriangle className="w-6 h-6 text-[var(--up-gold-ink)] shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-6 h-6 text-[var(--up-green)] shrink-0 mt-0.5" />
            )}

            <div className="flex-1 pr-1 space-y-0.5">
              {toast.title && (
                <div className="font-extrabold text-sm uppercase tracking-wider text-[var(--ink)]">
                  {toast.title}
                </div>
              )}
              <div className="text-[17px] font-semibold leading-snug text-[var(--ink)]">
                {toast.message}
              </div>
            </div>

            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="min-h-[48px] min-w-[48px] -mr-2 -my-1.5 rounded-xl flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-black/5 transition-colors cursor-pointer shrink-0"
              aria-label="Dismiss notification"
            >
              <X className="w-5 h-5" />
            </button>

            <span
              className={`absolute bottom-0 left-0 right-0 h-1 origin-left ${barStyle}`}
              style={{ animation: `toastProgress ${duration}ms linear forwards` }}
            />
          </div>
        );
      })}
    </div>
  );
};
