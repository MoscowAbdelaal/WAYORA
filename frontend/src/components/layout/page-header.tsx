import type { ReactNode } from 'react';

export function PageHeader({
  title,
  description,
  actions,
  centered = false,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  centered?: boolean;
}) {
  return (
    <header className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="font-display text-3xl font-bold tracking-tight text-foreground sm:text-4xl">{title}</h1>
        {description && <p className="mt-3 max-w-3xl text-muted">{description}</p>}
        <div
          aria-hidden="true"
          className={`mt-5 h-px w-24 border-t border-dashed border-brand/60 ${centered ? 'mx-auto' : ''}`}
        />
      </div>
      {actions && <div className="flex flex-wrap gap-3">{actions}</div>}
    </header>
  );
}
