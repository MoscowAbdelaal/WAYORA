/** Skeleton while the server renders the search. Placeholders only — never shown as data. */
export default function FlightSearchLoading() {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8" role="status" aria-live="polite">
      <span className="sr-only">Loading flights…</span>
      <div className="h-9 w-64 animate-pulse rounded-lg bg-zinc-200 dark:bg-zinc-800" aria-hidden="true" />
      <div className="h-52 animate-pulse rounded-xl bg-zinc-200 dark:bg-zinc-800" aria-hidden="true" />
      {[0, 1, 2].map((row) => (
        <div key={row} className="h-40 animate-pulse rounded-xl bg-zinc-100 dark:bg-zinc-900" aria-hidden="true" />
      ))}
    </div>
  );
}
