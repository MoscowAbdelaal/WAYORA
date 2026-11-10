import { Types } from 'mongoose';

export const MAX_ITINERARY_DAYS = 60;

export interface StoredItineraryDay {
  _id: Types.ObjectId;
  cityId: string;
  notes: string;
}

/** Dates and ordinal numbers are derived, never client-written or separately persisted. */
export function deriveItineraryDays(startDate: Date, days: StoredItineraryDay[]) {
  const start = new Date(startDate);
  return days.map((day, index) => {
    const date = new Date(start);
    date.setUTCDate(start.getUTCDate() + index);
    return { ...day, dayNumber: index + 1, date: date.toISOString().slice(0, 10) };
  });
}
