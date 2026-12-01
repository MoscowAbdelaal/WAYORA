import { Types } from 'mongoose';
import type { ItineraryActivity } from './schemas/itinerary-activity.schema';
import type { BudgetEntry } from './schemas/budget-entry.schema';
import type { ItineraryBookingLink } from './schemas/itinerary-booking-link.schema';

export const MAX_ITINERARY_DAYS = 60;

export interface StoredItineraryDay {
  _id: Types.ObjectId;
  cityId: string;
  notes: string;
  activities?: ItineraryActivity[];
  budgetEntries?: BudgetEntry[];
  bookingLinks?: ItineraryBookingLink[];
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

/** Consecutive visits form a group; a later return to the same city is a separate visit. */
export function groupConsecutiveItineraryDays(startDate: Date, days: StoredItineraryDay[]) {
  const groups: { cityId: string; dayIds: Types.ObjectId[]; startDayNumber: number; endDayNumber: number;
    numberOfDays: number; startDate: string; endDate: string }[] = [];
  for (const day of deriveItineraryDays(startDate, days)) {
    const previous = groups[groups.length - 1];
    if (previous?.cityId === day.cityId) {
      previous.dayIds.push(day._id);
      previous.endDayNumber = day.dayNumber;
      previous.endDate = day.date;
      previous.numberOfDays++;
    } else {
      groups.push({ cityId: day.cityId, dayIds: [day._id], startDayNumber: day.dayNumber,
        endDayNumber: day.dayNumber, numberOfDays: 1, startDate: day.date, endDate: day.date });
    }
  }
  return groups;
}
