import { Container } from '../../../components/layout/container';
import { Card } from '../../../components/ui/card';
import { Skeleton } from '../../../components/ui/skeleton';

export default function HotelSearchLoading() {
  return (
    <Container className="space-y-6 py-8" role="status" aria-live="polite" aria-label="Loading hotel search">
      <span className="sr-only">Searching hotels…</span>
      <div><Skeleton className="h-9 w-56" /><Skeleton className="mt-3 h-4 w-[34rem] max-w-full" /></div>
      <Card className="space-y-5" aria-hidden="true">
        <div className="grid gap-4 sm:grid-cols-2">{[0, 1, 2, 3].map((item) => <div key={item} className="space-y-2"><Skeleton className="h-4 w-24" /><Skeleton className="h-12 w-full" /></div>)}</div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{[0, 1, 2].map((item) => <div key={item} className="space-y-2"><Skeleton className="h-4 w-28" /><Skeleton className="h-12 w-full" /></div>)}</div>
        <div className="flex justify-end"><Skeleton className="h-11 w-36 rounded-full" /></div>
      </Card>
      <div className="flex items-center justify-between gap-4"><Skeleton className="h-5 w-72 max-w-full" /><Skeleton className="h-5 w-24" /></div>
      <div className="space-y-4" aria-hidden="true">{[0, 1, 2].map((item) => <Card key={item} className="flex flex-col gap-4 sm:flex-row"><Skeleton className="aspect-[4/3] w-full shrink-0 sm:w-44" /><div className="flex flex-1 flex-col gap-3 py-1"><Skeleton className="h-6 w-2/3" /><Skeleton className="h-4 w-1/3" /><Skeleton className="h-4 w-1/2" /><Skeleton className="mt-auto h-4 w-28" /></div></Card>)}</div>
    </Container>
  );
}
