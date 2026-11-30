import { formatClock, formatLocalDate, utcOffsetOf } from '../../../lib/utils/flight-format';
import type { FlightTimePoint } from '../../../types/flights';

/** A managed flight time: the airport-local value from the API (GEN-06), or UTC with a note when the zone is missing. */
export function ManagedTime({ airport, point }: { airport: string; point: FlightTimePoint }) {
  if (!point.local) {
    return (
      <span>
        <time dateTime={point.utc}>{point.utc.slice(0, 16).replace('T', ' ')} UTC</time>
        <span className="block text-xs text-amber-700 dark:text-amber-300">Local time unavailable: {airport} has no valid time zone in the reference data.</span>
      </span>
    );
  }
  return (
    <span>
      <time dateTime={point.utc}>{formatLocalDate(point.local)}, {formatClock(point.local)}</time>
      <span className="block text-xs text-zinc-500 dark:text-zinc-400">Local time at {airport} ({point.timeZone}, UTC{utcOffsetOf(point.local)})</span>
    </span>
  );
}
