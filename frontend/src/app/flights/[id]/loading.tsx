import { Spinner } from '../../../components/ui/spinner';

export default function FlightDetailsLoading() {
  return (
    <div className="flex flex-1 items-center justify-center px-4 py-16">
      <Spinner size="lg" label="Loading flight details…" />
    </div>
  );
}
