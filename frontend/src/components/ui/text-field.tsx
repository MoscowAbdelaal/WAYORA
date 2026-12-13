import type { InputHTMLAttributes } from 'react';

export function TextField({
  label,
  hint,
  error,
  id,
  className = '',
  labelClassName = '',
  ...props
}: InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  hint?: string;
  error?: string;
  labelClassName?: string;
}) {
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;
  return (
    <div className="flex w-full min-w-0 flex-1 flex-col gap-1.5">
      <label htmlFor={id} className={`text-sm font-semibold text-foreground ${labelClassName}`}>{label}</label>
      <input id={id} aria-invalid={error ? true : undefined} aria-describedby={describedBy} className={`h-11 w-full min-w-0 rounded-control border border-line bg-surface px-3.5 py-2.5 text-sm text-foreground shadow-sm outline-none transition duration-150 placeholder:text-muted/80 focus:border-brand focus:ring-2 focus:ring-brand/25 disabled:cursor-not-allowed disabled:bg-surface-muted ${className}`} {...props} />
      {hint && <p id={`${id}-hint`} className="text-sm text-muted">{hint}</p>}
      {error && <p id={`${id}-error`} role="alert" className="text-sm font-medium text-danger">{error}</p>}
    </div>
  );
}
