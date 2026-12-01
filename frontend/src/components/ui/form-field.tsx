import type { ReactNode } from 'react';

export function FormField({ id, label, error, hint, children, required }: { id: string; label: string; error?: string; hint?: string; required?: boolean; children: ReactNode }) {
  const descriptionId = `${id}-description`;
  return <div className="grid gap-1.5"><label htmlFor={id} className="text-sm font-semibold text-foreground">{label}{required && <span aria-hidden="true" className="ml-1 text-danger">*</span>}</label>{children}{hint && <p id={descriptionId} className="text-sm text-muted">{hint}</p>}{error && <p id={`${id}-error`} role="alert" className="text-sm font-medium text-danger">{error}</p>}</div>;
}
