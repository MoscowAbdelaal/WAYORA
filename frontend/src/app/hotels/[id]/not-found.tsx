import Link from 'next/link';
import { EmptyState } from '../../../components/ui/empty-state';

/** Unknown and malformed hotel ids both land here. */
export default function HotelNotFound() {
  return (
    <div className="mx-auto flex w-full max-w-lg flex-1 flex-col items-center justify-center gap-4 px-4 py-16">
      <EmptyState
        title="Hotel not found"
        description="This hotel does not exist or the link is not a valid hotel id."
      />
      <Link href="/" className="text-sm font-medium text-blue-600 hover:underline dark:text-blue-400">
        Back to home
      </Link>
    </div>
  );
}
