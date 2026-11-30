import React from 'react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';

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
    <div className="fixed bottom-4 inset-x-3 sm:inset-x-auto sm:right-5 sm:bottom-5 z-50 flex flex-col gap-2.5 sm:max-w-md pointer-events-none">
      {toasts.map((toast) => {
        const isWarnOrErr = toast.type === 'error' || toast.type === 'warning';
        const duration = toast.durationMs ?? (isWarnOrErr ? 5500 : 3800);
        return (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto relative overflow-hidden p-4 rounded-xl shadow-xl border flex items-start gap-3 animate-fade-slide backdrop-blur-md ${
              isWarnOrErr
                ? 'bg-rose-50/95 border-rose-200 text-rose-950'
                : 'bg-emerald-50/95 border-emerald-200 text-emerald-950'
            }`}
          >
            {isWarnOrErr ? (
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            )}

            <div className="flex-1 text-sm pr-1">
              {toast.title && <div className="font-bold text-xs uppercase tracking-wider mb-0.5">{toast.title}</div>}
              <div className="text-xs font-medium leading-relaxed">{toast.message}</div>
            </div>

            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="text-slate-400 hover:text-slate-700 p-1 rounded-md cursor-pointer"
              aria-label="Dismiss notification"
            >
              <X className="w-4 h-4" />
            </button>

            <span
              className={`absolute bottom-0 left-0 right-0 h-0.5 origin-left ${
                isWarnOrErr ? 'bg-rose-400' : 'bg-emerald-500'
              }`}
              style={{ animation: `toastProgress ${duration}ms linear forwards` }}
            />
          </div>
        );
      })}
    </div>
  );
};
