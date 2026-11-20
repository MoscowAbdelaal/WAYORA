
import React from 'react';

export type EntityStatus =
  | 'Pending Payment'
  | 'Confirmed'
  | 'Completed'
  | 'Cancelled'
  | 'Expired'
  | 'Scheduled'
  | 'Departed'
  | 'Active'
  | 'Suspended'
  | 'Deactivated'
  | 'Published'
  | 'Draft'
  | 'Public'
  | 'Private'
  | 'Failed'
  | 'Processing';

export interface StatusBadgeProps {
  status: EntityStatus | string;
  className?: string;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, className = '' }) => {
  const getStyle = (s: string) => {
    switch (s) {
      case 'Confirmed':
      case 'Completed':
      case 'Active':
      case 'Published':
      case 'Public':
        return 'bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-950 dark:text-emerald-400';

      case 'Pending Payment':
      case 'Scheduled':
      case 'Draft':
      case 'Processing':
        return 'bg-amber-50 text-amber-700 ring-amber-600/20 dark:bg-amber-950 dark:text-amber-400';

      case 'Cancelled':
      case 'Suspended':
      case 'Deactivated':
      case 'Failed':
        return 'bg-red-50 text-red-700 ring-red-600/10 dark:bg-red-950 dark:text-red-400';

      case 'Private':
      case 'Expired':
      case 'Departed':
      default:
        return 'bg-zinc-100 text-zinc-600 ring-zinc-500/10 dark:bg-zinc-800 dark:text-zinc-400';
    }
  };

  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-1 text-xs font-medium ring-1 ring-inset ${getStyle(
        status,
      )} ${className}`}
    >
      {status}
    </span>
  );
};