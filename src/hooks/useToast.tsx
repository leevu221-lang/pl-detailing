import React, { createContext, useCallback, useContext, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { cn } from '@/utils/cn';

type ToastVariant = 'success' | 'error' | 'info' | 'warning';

interface ToastItem {
  id: string;
  variant: ToastVariant;
  title: string;
  description?: string;
}

interface ToastContextValue {
  showToast: (variant: ToastVariant, title: string, description?: string) => void;
  success: (title: string, description?: string) => void;
  error: (title: string, description?: string) => void;
  info: (title: string, description?: string) => void;
  warning: (title: string, description?: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (variant: ToastVariant, title: string, description?: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, variant, title, description }]);
      window.setTimeout(() => {
        removeToast(id);
      }, variant === 'error' ? 5000 : 3500);
    },
    [removeToast]
  );

  const value: ToastContextValue = {
    showToast,
    success: (title, desc) => showToast('success', title, desc),
    error: (title, desc) => showToast('error', title, desc),
    info: (title, desc) => showToast('info', title, desc),
    warning: (title, desc) => showToast('warning', title, desc),
  };

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        className="no-print pointer-events-none fixed top-3 right-3 left-3 z-[100] flex flex-col items-end gap-2 sm:left-auto sm:w-96 safe-top"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={cn(
              'pointer-events-auto flex w-full items-start gap-3 rounded-2xl border bg-white p-3.5 shadow-xl shadow-slate-900/10 transition-all',
              toast.variant === 'success' && 'border-emerald-200',
              toast.variant === 'error' && 'border-rose-200',
              toast.variant === 'warning' && 'border-amber-200',
              toast.variant === 'info' && 'border-blue-200'
            )}
          >
            <div
              className={cn(
                'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl',
                toast.variant === 'success' && 'bg-emerald-50 text-emerald-600',
                toast.variant === 'error' && 'bg-rose-50 text-rose-600',
                toast.variant === 'warning' && 'bg-amber-50 text-amber-600',
                toast.variant === 'info' && 'bg-blue-50 text-[#0878F9]'
              )}
            >
              {toast.variant === 'success' && <CheckCircle2 className="h-5 w-5" />}
              {toast.variant === 'error' && <AlertCircle className="h-5 w-5" />}
              {toast.variant === 'warning' && <AlertCircle className="h-5 w-5" />}
              {toast.variant === 'info' && <Info className="h-5 w-5" />}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[#17243A]">{toast.title}</p>
              {toast.description && (
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600">{toast.description}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => removeToast(toast.id)}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              aria-label="Đóng thông báo"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast phải được sử dụng bên trong ToastProvider.');
  return ctx;
}
