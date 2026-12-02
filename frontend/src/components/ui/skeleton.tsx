import type { HTMLAttributes } from 'react';

export function Skeleton({ className = '', ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div aria-hidden="true" className={`motion-safe:animate-pulse rounded-lg bg-surface-muted ${className}`} {...props} />;
}
