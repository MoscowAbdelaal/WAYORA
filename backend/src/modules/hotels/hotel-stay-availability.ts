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

export interface StayDateProblem {
  field: 'checkIn' | 'checkOut';
  message: string;
}

/** Shared stay-date checks for hotel search and room details. Check-out is exclusive. */
export function stayDateProblems(checkIn: string, checkOut: string, today: string): StayDateProblem[] {
  const problems: StayDateProblem[] = [];
  const checkInOk = isCalendarDate(checkIn);
  const checkOutOk = isCalendarDate(checkOut);
  if (!checkInOk) problems.push({ field: 'checkIn', message: 'checkIn must be a real calendar date' });
  if (!checkOutOk) problems.push({ field: 'checkOut', message: 'checkOut must be a real calendar date' });
  if (checkInOk && checkOutOk && checkOut <= checkIn) {
    problems.push({ field: 'checkOut', message: 'checkOut must be after checkIn' });
  }
  if (checkInOk && checkIn < today) problems.push({ field: 'checkIn', message: 'checkIn cannot be before today' });
  return problems;
}

/** Nights in the half-open stay. Call only after `stayDateProblems` is empty. */
export function stayNights(checkIn: string, checkOut: string): number {
  const start = Date.parse(`${checkIn}T00:00:00.000Z`);
  const end = Date.parse(`${checkOut}T00:00:00.000Z`);
  return Math.round((end - start) / 86_400_000);
}

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}
