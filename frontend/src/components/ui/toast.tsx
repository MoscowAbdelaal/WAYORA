'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

type Toast = { id: number; message: string; tone: 'success' | 'error' | 'info'; remaining: number };
type ToastContextValue = { notify: (message: string, tone?: Toast['tone']) => void };
const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [paused, setPaused] = useState(false);
  const timers = useRef(new Map<number, { timer: number; startedAt: number; remaining: number }>());
  const notify = useCallback((message: string, tone: Toast['tone'] = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((items) => [...items.slice(-2), { id, message, tone, remaining: 4500 }]);
  }, []);
  const dismiss = useCallback((id: number) => { const entry = timers.current.get(id); if (entry?.timer) window.clearTimeout(entry.timer); timers.current.delete(id); setToasts((items) => items.filter((toast) => toast.id !== id)); }, []);
  useEffect(() => {
    if (paused || document.hidden) {
      timers.current.forEach((entry) => {
        if (!entry.timer) return;
        window.clearTimeout(entry.timer);
        entry.remaining = Math.max(0, entry.remaining - (Date.now() - entry.startedAt));
        entry.timer = 0;
      });
      return;
    }
    toasts.forEach((toast) => {
      const existing = timers.current.get(toast.id);
      if (existing?.timer) return;
      const entry = existing ?? { timer: 0, startedAt: Date.now(), remaining: toast.remaining };
      entry.startedAt = Date.now();
      entry.timer = window.setTimeout(() => dismiss(toast.id), entry.remaining);
      timers.current.set(toast.id, entry);
    });
  }, [dismiss, paused, toasts]);
  useEffect(() => () => { timers.current.forEach((entry) => { if (entry.timer) window.clearTimeout(entry.timer); }); timers.current.clear(); }, []);
  useEffect(() => {
    const visibility = () => setPaused(document.hidden);
    document.addEventListener('visibilitychange', visibility);
    return () => document.removeEventListener('visibilitychange', visibility);
  }, []);
  const value = useMemo(() => ({ notify }), [notify]);
  return <ToastContext.Provider value={value}>{children}<div aria-label="Notifications" className="fixed bottom-4 right-4 z-[100] grid w-[min(92vw,24rem)] gap-2" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>{toasts.map((toast) => <div key={toast.id} role={toast.tone === 'error' ? 'alert' : 'status'} aria-live={toast.tone === 'error' ? 'assertive' : 'polite'} className={`flex items-start justify-between gap-3 rounded-card border border-line bg-surface p-4 text-sm text-foreground shadow-menu ${toast.tone === 'success' ? 'border-l-4 border-l-success' : toast.tone === 'error' ? 'border-l-4 border-l-danger' : 'border-l-4 border-l-brand'}`}><p>{toast.message}</p><button type="button" aria-label="Dismiss notification" className="min-h-8 min-w-8 rounded-full text-muted hover:bg-surface-muted" onClick={() => dismiss(toast.id)}>×</button></div>)}</div></ToastContext.Provider>;
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used inside ToastProvider');
  return context;
}
