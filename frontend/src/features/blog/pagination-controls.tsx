'use client';

import { Button } from '../../components/ui/button';

export interface PaginationControlsProps {
  page: number;
  totalPages: number;
  total: number;
  itemLabel?: string;
  onPageChange: (nextPage: number) => void;
  isLoading?: boolean;
}

export function PaginationControls({
  page,
  totalPages,
  total,
  itemLabel = 'items',
  onPageChange,
  isLoading = false,
}: PaginationControlsProps) {
  if (totalPages <= 1) return null;

  const hasPrevious = page > 1;
  const hasNext = page < totalPages;

  return (
    <nav
      aria-label={`Pagination for ${itemLabel}`}
      className="mt-6 flex flex-col items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-surface px-4 py-3 sm:flex-row dark:border-zinc-800 dark:bg-zinc-900"
    >
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Page <span className="font-semibold text-zinc-900 dark:text-zinc-100">{page}</span> of{' '}
        <span className="font-semibold text-zinc-900 dark:text-zinc-100">{totalPages}</span>{' '}
        <span className="text-zinc-500">({total} {itemLabel})</span>
      </p>
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={!hasPrevious || isLoading}
          onClick={() => onPageChange(page - 1)}
        >
          Previous
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={!hasNext || isLoading}
          onClick={() => onPageChange(page + 1)}
        >
          Next
        </Button>
      </div>
    </nav>
  );
}
