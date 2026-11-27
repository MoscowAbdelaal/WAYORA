import { Spinner } from '../../../components/ui/spinner';

export default function HotelSearchLoading() {
  return (
    <div className="flex flex-1 items-center justify-center px-4 py-16">
      <Spinner size="lg" label="Searching hotels…" />
    </div>
  );
}
