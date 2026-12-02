import { Container } from '../../../components/layout/container';
import { Card } from '../../../components/ui/card';
import { Skeleton } from '../../../components/ui/skeleton';

/** Skeleton while the server renders the search. Placeholders only — never shown as data. */
export default function FlightSearchLoading() {
  return (
    <Container className="space-y-6 py-8" role="status" aria-live="polite" aria-label="Loading flight search">
      <span className="sr-only">Loading flights…</span>
      <div><Skeleton className="h-9 w-64" /><Skeleton className="mt-3 h-4 w-96 max-w-full" /></div>
      <Card className="space-y-5">
        <div className="flex gap-3"><Skeleton className="h-5 w-24" /><Skeleton className="h-5 w-28" /></div>
        <div className="grid gap-4 md:grid-cols-[1fr_auto_1fr]"><Skeleton className="h-16" /><Skeleton className="mx-auto h-11 w-11 rounded-full" /><Skeleton className="h-16" /></div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map((item) => <Skeleton key={item} className="h-16" />)}</div>
        <div className="flex justify-end"><Skeleton className="h-11 w-36 rounded-full" /></div>
      </Card>
      <div className="space-y-4" aria-hidden="true">{[0, 1, 2].map((row) => <Card key={row} className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between"><div className="grid flex-1 grid-cols-3 items-center gap-4"><div className="space-y-2"><Skeleton className="h-5 w-24" /><Skeleton className="h-4 w-32" /></div><Skeleton className="h-1 w-full" /><div className="space-y-2"><Skeleton className="h-5 w-24" /><Skeleton className="h-4 w-32" /></div></div><div className="flex items-center justify-between gap-6 sm:flex-col sm:items-end"><Skeleton className="h-6 w-24" /><Skeleton className="h-11 w-28 rounded-full" /></div></Card>)}</div>
    </Container>
  );
}
