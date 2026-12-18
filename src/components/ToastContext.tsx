import React, { createContext, useCallback, useContext, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

export type ToastType = 'success' | 'error' | 'info' | 'warning';

interface ToastItem {
  id: string;
  type: ToastType;
  title?: string;
  message: string;
}

interface ToastContextValue {
  pushToast: (toast: Omit<ToastItem, 'id'>) => void;
  success: (message: string, title?: string) => void;
  error: (message: string, title?: string) => void;
  info: (message: string, title?: string) => void;
  warning: (message: string, title?: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (toast: Omit<ToastItem, 'id'>) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
      window.setTimeout(() => dismiss(id), 4500);
    },
    [dismiss]
  );

  const success = useCallback((message: string, title?: string) => pushToast({ type: 'success', message, title }), [pushToast]);
  const error = useCallback((message: string, title?: string) => pushToast({ type: 'error', message, title }), [pushToast]);
  const info = useCallback((message: string, title?: string) => pushToast({ type: 'info', message, title }), [pushToast]);
  const warning = useCallback((message: string, title?: string) => pushToast({ type: 'warning', message, title }), [pushToast]);

  return (
    <ToastContext.Provider value={{ pushToast, success, error, info, warning }}>
      {children}
      <div
        aria-live="polite"
        className="no-print fixed bottom-5 right-5 z-[100] flex max-w-sm flex-col gap-2.5 pointer-events-none"
      >
        {toasts.map((t) => {
          const palette =
            t.type === 'success'
              ? 'border-emerald-400/70 bg-white/95 dark:bg-[#10291c]/95 text-[#14532d] dark:text-emerald-100'
              : t.type === 'error'
              ? 'border-red-400/70 bg-white/95 dark:bg-[#2b1214]/95 text-red-700 dark:text-red-200'
              : t.type === 'warning'
              ? 'border-amber-400/70 bg-white/95 dark:bg-[#29200e]/95 text-amber-800 dark:text-amber-200'
              : 'border-[var(--bd)] bg-white/95 dark:bg-[#102419]/95 text-[var(--tx)]';
          const Icon = t.type === 'success' ? CheckCircle2 : t.type === 'error' || t.type === 'warning' ? AlertCircle : Info;
          return (
            <div
              key={t.id}
              className={`pointer-events-auto animate-fade-up flex items-start gap-3 rounded-xl border px-4 py-3 shadow-lg backdrop-blur-md ${palette}`}
            >
              <Icon className="h-4.5 w-4.5 shrink-0 mt-0.5" />
              <div className="flex-1 text-xs leading-relaxed">
                {t.title && <div className="font-bold mb-0.5">{t.title}</div>}
                <div>{t.message}</div>
              </div>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                aria-label="Close notification"
                className="opacity-60 hover:opacity-100 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return {
      pushToast: () => {},
      success: () => {},
      error: () => {},
      info: () => {},
      warning: () => {},
    };
  }
  return ctx;
}
