import type { StayDates } from "../api/hotel-reservations";
import type { ApiError } from "../../types/api";
import { apiErrorText } from "../api/errors";

export const utcToday = () => new Date().toISOString().slice(0, 10);

export function validateStayDates({ checkIn, checkOut }: StayDates) {
  if (!isCalendarDate(checkIn) || !isCalendarDate(checkOut)) return "Enter valid check-in and check-out dates.";
  if (checkIn < utcToday()) return "Check-in cannot be before today.";
  if (checkOut <= checkIn) return "Check-out must be after check-in.";
  return "";
}

function isCalendarDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function reservationError(error: unknown, fallback: string): string {
  const apiError = error as Partial<ApiError> | null;
  if (!apiError || apiError.statusCode === 0 || (apiError.statusCode ?? 0) >= 500) return fallback;
  if (apiError.statusCode === 401) return "Your session ended. Reload this page to sign in again.";
  return apiErrorText(error, fallback);
}

export function reservationPath(id: string) {
  return `/hotel-bookings/${encodeURIComponent(id)}`;
}
