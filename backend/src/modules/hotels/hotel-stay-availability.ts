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
  const ranked = [...rooms].sort(byOccupancy);
  if (ranked.length < roomCount) return null;
  const selected = ranked.slice(0, roomCount);
  const occupancy = selected.reduce((sum, room) => sum + (room.maxOccupancy ?? 0), 0);
  return occupancy >= guestCount ? selected : null;
}

/**
 * Lowest nightly price among free rooms that can take part in a stay for this guest and room count.
 * A room counts when the other highest-occupancy rooms plus this room can hold the guests.
 * Returns null when the hotel cannot satisfy the request.
 */
export function qualifyingNightlyPrice<T extends OccupancyRoom & { price?: number }>(
  rooms: readonly T[],
  roomCount: number,
  guestCount: number,
): number | null {
  if (!selectRoomsForRequest(rooms, roomCount, guestCount)) return null;
  const prices = rooms
    .filter((room) => roomCanJoinRequest(rooms, room, roomCount, guestCount))
    .map((room) => room.price)
    .filter((price): price is number => typeof price === 'number');
  return prices.length === 0 ? null : Math.min(...prices);
}

function roomCanJoinRequest<T extends OccupancyRoom>(
  rooms: readonly T[],
  room: T,
  roomCount: number,
  guestCount: number,
): boolean {
  if ((room.maxOccupancy ?? 0) < 1) return false;
  if (roomCount === 1) return (room.maxOccupancy ?? 0) >= guestCount;
  const companions = rooms
    .filter((candidate) => candidate.id !== room.id)
    .sort(byOccupancy)
    .slice(0, roomCount - 1);
  if (companions.length < roomCount - 1) return false;
  const occupancy = companions.reduce((sum, candidate) => sum + (candidate.maxOccupancy ?? 0), room.maxOccupancy ?? 0);
  return occupancy >= guestCount;
}

function byOccupancy<T extends OccupancyRoom>(left: T, right: T): number {
  const difference = (right.maxOccupancy ?? 0) - (left.maxOccupancy ?? 0);
  return difference === 0 ? left.id.localeCompare(right.id) : difference;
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
