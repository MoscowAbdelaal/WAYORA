import React from 'react';
import { cn } from '../../lib/utils/cn';
import { toneClasses, type Tone } from './tones';

export interface AlertProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
  tone?: Tone;
  title?: string;
}

export function Alert({ tone = 'info', title, className, children, ...props }: AlertProps) {
  const urgent = tone === 'danger' || tone === 'warning';
  return (
    <div
      role={urgent ? 'alert' : 'status'}
      aria-live={urgent ? 'assertive' : 'polite'}
      className={cn('rounded-xl border border-current/20 p-4 text-sm leading-6', toneClasses[tone], className)}
      {...props}
    >
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className={cn(title && 'mt-1')}>{children}</div>}
    </div>
  );
}
