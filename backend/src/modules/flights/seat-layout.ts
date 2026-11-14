import { CabinType } from './cabin-type';

/**
 * Seat layouts for seat selection (FLT-28, optional). A cabin's layout is generated from its category and its
 * current totalSeats (FLT-04/05): seats are filled row by row with the category's seat letters, rows are numbered
 * from 1 within each cabin, and the last row may be partial. A seat is therefore identified by its cabin plus a
 * seat ID such as `12A`; changing one cabin's seat count never renumbers another cabin's seats.
 */
export const SEAT_LETTERS: Readonly<Record<CabinType, readonly string[]>> = {
  [CabinType.First]: ['A', 'C', 'D', 'F'],
  [CabinType.Business]: ['A', 'C', 'D', 'F'],
  [CabinType.PremiumEconomy]: ['A', 'B', 'C', 'D', 'E', 'F'],
  [CabinType.Economy]: ['A', 'B', 'C', 'D', 'E', 'F'],
};

/** Row number (no leading zeros) followed by one letter, e.g. `1A`, `12F`. */
export const SEAT_ID_PATTERN = /^[1-9]\d{0,2}[A-Z]$/;

export interface SeatPosition {
  seatId: string;
  row: number;
  letter: string;
}

/** Every seat of a cabin with `totalSeats` seats, in row then letter order. */
export function cabinSeatLayout(type: CabinType, totalSeats: number): SeatPosition[] {
  const letters = SEAT_LETTERS[type];
  return Array.from({ length: Math.max(0, totalSeats) }, (_, index) => {
    const row = Math.floor(index / letters.length) + 1;
    const letter = letters[index % letters.length];
    return { seatId: `${row}${letter}`, row, letter };
  });
}

/**
 * Zero-based position of `seatId` in a cabin of this category (row-major), or null when the ID is malformed or uses
 * a letter the category does not have. The seat exists while the cabin has more than this many seats.
 */
export function seatOrdinal(type: CabinType, seatId: string): number | null {
  if (!SEAT_ID_PATTERN.test(seatId)) return null;
  const letters = SEAT_LETTERS[type];
  const position = letters.indexOf(seatId.slice(-1));
  if (position < 0) return null;
  return (Number(seatId.slice(0, -1)) - 1) * letters.length + position;
}

/** True when `seatId` is a seat of a cabin of this category with `totalSeats` seats. */
export function isSeatInLayout(type: CabinType, totalSeats: number, seatId: string): boolean {
  const ordinal = seatOrdinal(type, seatId);
  return ordinal !== null && ordinal < totalSeats;
}

/** Seats that exist with `fromSeats` but no longer with `toSeats` (empty when the count does not decrease). */
export function seatsRemovedByResize(type: CabinType, fromSeats: number, toSeats: number): string[] {
  if (toSeats >= fromSeats) return [];
  return cabinSeatLayout(type, fromSeats).slice(toSeats).map((seat) => seat.seatId);
}
