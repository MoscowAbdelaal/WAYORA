import Link from 'next/link';

/**
 * Page links for one result list, exactly as the backend paginates it (GEN-05: 10 per page, page/totalPages from
 * the response). Links keep the whole search in the address, so Back and refresh return to the same page.
 */
export function SearchPagination({
  label,
  page,
  totalPages,
  total,
  hrefFor,
}: {
  label: string;
  page: number;
  totalPages: number;
  total: number;
  hrefFor: (page: number) => string;
}) {
  if (totalPages <= 1) return null;
  const linkClass = 'inline-flex min-h-10 items-center rounded-lg border border-zinc-300 bg-surface px-3 text-sm font-medium text-zinc-700 hover:bg-zinc-50 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200';
  return (
    <nav aria-label={label} className="flex flex-col items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-surface px-4 py-3 sm:flex-row dark:border-zinc-800 dark:bg-zinc-900">
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Page <span className="font-semibold text-zinc-900 dark:text-zinc-100">{page}</span> of{' '}
        <span className="font-semibold text-zinc-900 dark:text-zinc-100">{totalPages}</span> ({total} {total === 1 ? 'flight' : 'flights'})
      </p>
      <div className="flex gap-2">
        {page > 1 ? <Link href={hrefFor(page - 1)} aria-label="Previous page" className={linkClass}>Previous</Link> : <span aria-disabled="true" className={`${linkClass} opacity-50`}>Previous</span>}
        {page < totalPages ? <Link href={hrefFor(page + 1)} aria-label="Next page" className={linkClass}>Next</Link> : <span aria-disabled="true" className={`${linkClass} opacity-50`}>Next</span>}
      </div>
    </nav>
  );
}
