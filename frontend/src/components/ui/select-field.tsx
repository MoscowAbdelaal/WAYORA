import type { SelectHTMLAttributes } from 'react';

export function SelectField({ id, label, error, hint, className = '', children, ...props }: SelectHTMLAttributes<HTMLSelectElement> & { label: string; error?: string; hint?: string }) {
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;
  return <div className="grid gap-1.5"><label htmlFor={id} className="text-sm font-semibold text-foreground">{label}</label><select id={id} aria-invalid={error ? true : undefined} aria-describedby={describedBy} className={`min-h-11 rounded-control border border-line bg-surface px-3 text-foreground shadow-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25 ${className}`} {...props}>{children}</select>{hint && <p id={`${id}-hint`} className="text-sm text-muted">{hint}</p>}{error && <p id={`${id}-error`} role="alert" className="text-sm text-danger">{error}</p>}</div>;
}
