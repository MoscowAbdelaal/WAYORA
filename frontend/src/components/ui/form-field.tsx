import React from 'react';
import { cn } from '../../lib/utils/cn';

export interface FieldMessages {
  label?: string;
  hint?: string;
  error?: string;
}

export function fieldClasses(hasError: boolean, className?: string) {
  return cn(
    'block w-full rounded-lg border bg-surface px-3 text-sm text-foreground shadow-sm transition-colors',
    'placeholder:text-subtle focus:border-brand focus:outline-none focus:ring-2 focus:ring-ring/30',
    'disabled:cursor-not-allowed disabled:bg-surface-muted disabled:opacity-70',
    hasError ? 'border-danger' : 'border-line-strong',
    className,
  );
}

export function describedBy(id: string, hint?: string, error?: string) {
  const ids = [error ? `${id}-error` : null, hint && !error ? `${id}-hint` : null].filter(Boolean);
  return ids.length ? ids.join(' ') : undefined;
}

export interface FormFieldProps extends FieldMessages {
  id: string;
  required?: boolean;
  className?: string;
  children: React.ReactNode;
}

export function FormField({ id, label, hint, error, required, className, children }: FormFieldProps) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      {label && (
        <label htmlFor={id} className="text-sm font-medium text-foreground">
          {label}{required && <span className="ml-1 text-danger" aria-hidden="true">*</span>}
        </label>
      )}
      {children}
      {error ? (
        <p id={`${id}-error`} className="text-xs leading-5 text-danger">{error}</p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs leading-5 text-subtle">{hint}</p>
      ) : null}
    </div>
  );
}
