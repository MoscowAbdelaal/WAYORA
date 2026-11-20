/** Half-open calendar range stored on a room, `YYYY-MM-DD`. */
export interface StayPeriod {
  startDate: string;
  endDate: string;
}

/**
 * True when every night of the half-open stay `[checkIn, checkOut)` is inside the union of bookable periods.
 * Adjacent periods count. A period that covers only the first night of a longer stay does not.
 */
export function stayCoveredByPeriods(periods: readonly StayPeriod[], checkIn: string, checkOut: string): boolean {
  if (checkIn >= checkOut) return false;
  const sorted = [...periods].sort(
    (left, right) => left.startDate.localeCompare(right.startDate) || left.endDate.localeCompare(right.endDate),
  );
  let cursor = checkIn;
  for (const period of sorted) {
    if (period.endDate <= cursor) continue;
    if (period.startDate > cursor) return false;
    cursor = period.endDate;
    if (cursor >= checkOut) return true;
  }
  return false;
}

export interface OccupancyRoom {
  id: string;
  maxOccupancy?: number;
}

/**
 * The requested room count, choosing the highest occupancies.
 * Returns those rooms when their combined maximum occupancy can hold the guests.
 */
export function selectRoomsForRequest<T extends OccupancyRoom>(
  rooms: readonly T[],
  roomCount: number,
  guestCount: number,
): T[] | null {
  if (!Number.isInteger(roomCount) || roomCount < 1 || !Number.isInteger(guestCount) || guestCount < 1) return null;
  const ranked = [...rooms].sort((left, right) => {
    const byOccupancy = (right.maxOccupancy ?? 0) - (left.maxOccupancy ?? 0);
    return byOccupancy === 0 ? left.id.localeCompare(right.id) : byOccupancy;
  });
  if (ranked.length < roomCount) return null;
  const selected = ranked.slice(0, roomCount);
  const occupancy = selected.reduce((sum, room) => sum + (room.maxOccupancy ?? 0), 0);
  return occupancy >= guestCount ? selected : null;
}

/** UTC calendar date. Hotel records do not store a time zone. */
export function utcCalendarDate(now: Date): string {
  return now.toISOString().slice(0, 10);
}
