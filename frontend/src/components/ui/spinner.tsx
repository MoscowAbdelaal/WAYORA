import React from 'react';
import { cn } from '../../lib/utils/cn';

export interface SpinnerProps {
  size?: 'sm' | 'md' | 'lg';
  label?: string;
  className?: string;
  inline?: boolean;
}

const sizes = { sm: 'h-4 w-4', md: 'h-8 w-8', lg: 'h-12 w-12' };

export function Spinner({ size = 'md', label = 'Loading…', className, inline = false }: SpinnerProps) {
  return (
    <div
      role="status"
      aria-label={label || 'Loading'}
      className={cn(
        inline ? 'inline-flex items-center gap-2' : 'flex flex-col items-center justify-center gap-3 p-6',
        className,
      )}
    >
      <svg className={cn('animate-spin text-brand', sizes[size])} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
        <path className="opacity-90" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
      </svg>
      {label && <span className="text-sm font-medium text-muted">{label}</span>}
    </div>
  );
}
