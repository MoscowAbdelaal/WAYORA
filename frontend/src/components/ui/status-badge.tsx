import React from 'react';
import { cn } from '../../lib/utils/cn';
import { toneClasses, type Tone } from './tones';

export type EntityStatus =
  | 'Pending Payment' | 'Confirmed' | 'Completed' | 'Cancelled' | 'Expired'
  | 'Scheduled' | 'Departed' | 'Active' | 'Suspended' | 'Failed' | 'Processing';

export interface StatusBadgeProps {
  status: EntityStatus | string;
  className?: string;
}

function statusTone(status: string): Tone {
  switch (status.toLowerCase()) {
    case 'confirmed':
    case 'completed':
    case 'active':
      return 'success';
    case 'pending payment':
    case 'scheduled':
    case 'processing':
      return 'warning';
    case 'cancelled':
    case 'suspended':
    case 'failed':
      return 'danger';
    default:
      return 'neutral';
  }
}

export function StatusBadge({ status, className }: StatusBadgeProps) {
  return (
    <span className={cn('inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold', toneClasses[statusTone(status)], className)}>
      {status}
    </span>
  );
}
