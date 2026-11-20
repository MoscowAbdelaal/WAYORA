import React from 'react';
import { cn } from '../../lib/utils/cn';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  title?: string;
  subtitle?: string;
  headerAction?: React.ReactNode;
}

export function Card({ title, subtitle, headerAction, children, className, ...props }: CardProps) {
  const hasHeader = Boolean(title || subtitle || headerAction);
  return (
    <section className={cn('rounded-xl border border-line bg-surface p-4 shadow-sm sm:p-6', className)} {...props}>
      {hasHeader && (
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            {title && <h2 className="text-lg font-semibold text-foreground">{title}</h2>}
            {subtitle && <p className="mt-1 text-sm leading-5 text-muted">{subtitle}</p>}
          </div>
          {headerAction}
        </div>
      )}
      {children}
    </section>
  );
}
