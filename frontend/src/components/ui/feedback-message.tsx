import type { ReactNode } from 'react';

export type FeedbackTone = 'success' | 'error' | 'info';

const toneStyles: Record<FeedbackTone, string> = {
  success: 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100',
  error: 'border-red-200 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-100',
  info: 'border-blue-200 bg-blue-50 text-blue-900 dark:border-blue-800 dark:bg-blue-950 dark:text-blue-100',
};

export function FeedbackMessage({
  tone,
  title,
  children,
  action,
}: {
  tone: FeedbackTone;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section
      role={tone === 'error' ? 'alert' : 'status'}
      aria-live="polite"
      className={`space-y-3 rounded-card border p-4 ${toneStyles[tone]}`}
    >
      <h2 className="font-semibold">{title}</h2>
      {children && <div className="text-sm">{children}</div>}
      {action && <div className="flex flex-wrap gap-3">{action}</div>}
    </section>
  );
}
