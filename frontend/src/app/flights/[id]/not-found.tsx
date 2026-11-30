import Link from 'next/link';
import { EmptyState } from '../../../components/ui/empty-state';

/** Unknown, malformed and non-public flights all land here; the API does not distinguish them. */
export default function FlightNotFound() {
  return (
    <div className="mx-auto flex w-full max-w-lg flex-1 flex-col items-center justify-center gap-4 px-4 py-16">
      <EmptyState
        title="Flight not found"
        description="This flight does not exist or is no longer available for booking. It may have departed or been cancelled."
      />
      <Link href="/flights/search" className="text-sm font-medium text-blue-600 hover:underline dark:text-blue-400">
        Search flights
      </Link>
    </div>
  );
}
