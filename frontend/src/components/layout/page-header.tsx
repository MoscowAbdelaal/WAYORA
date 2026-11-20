import React from 'react';
import { cn } from '../../lib/utils/cn';

export interface PageHeaderProps {
  title: string;
  description?: string;
  eyebrow?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}

export function PageHeader({ title, description, eyebrow, actions, className }: PageHeaderProps) {
  return (
    <header className={cn('mb-8 flex flex-col gap-4 sm:mb-10', className)}>
      <div className="max-w-3xl">
        {eyebrow && <div className="mb-3 text-sm font-semibold text-brand">{eyebrow}</div>}
        <h1 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">{title}</h1>
        {description && (
          <p className="mt-3 text-sm leading-6 text-muted sm:text-base">{description}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
    </header>
  );
}

export interface SectionHeaderProps {
  title: string;
  description?: string;
  meta?: React.ReactNode;
  className?: string;
}

export function SectionHeader({ title, description, meta, className }: SectionHeaderProps) {
  return (
    <div className={cn('mb-5 flex flex-wrap items-start justify-between gap-3', className)}>
      <div>
        <h2 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">{title}</h2>
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      </div>
      {meta && <div className="text-sm text-subtle">{meta}</div>}
    </div>
  );
}
