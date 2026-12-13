import type {
  FlightBookingDraft,
  FlightPaymentHandoff,
} from "../types/booking-summary";

export const FLIGHT_BOOKING_DRAFT_KEY = "wayora.flight.bookingDraft.v1";
export const FLIGHT_PAYMENT_HANDOFF_KEY = "wayora.flight.paymentHandoff.v1";
export const FLIGHT_PAYMENT_HANDOFF_EVENT = "wayora:flight-payment-requested";

export function saveFlightBookingDraft(
  draft: FlightBookingDraft,
  storage: Storage = sessionStorage,
): void {
  storage.setItem(FLIGHT_BOOKING_DRAFT_KEY, JSON.stringify(draft));
}

export function loadFlightBookingDraft(
  storage: Storage = sessionStorage,
): FlightBookingDraft | null {
  const raw = storage.getItem(FLIGHT_BOOKING_DRAFT_KEY);
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return isFlightBookingDraft(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function savePaymentHandoff(
  handoff: FlightPaymentHandoff,
  storage: Storage = sessionStorage,
): void {
  storage.setItem(FLIGHT_PAYMENT_HANDOFF_KEY, JSON.stringify(handoff));
}

export function isFlightBookingDraft(
  value: unknown,
): value is FlightBookingDraft {
  if (!value || typeof value !== "object") return false;
  const draft = value as Partial<FlightBookingDraft>;
  if (draft.tripType !== "one-way" && draft.tripType !== "round-trip")
    return false;
  if (
    typeof draft.flightId !== "string" ||
    !draft.flightId ||
    typeof draft.cabinId !== "string" ||
    !draft.cabinId
  )
    return false;
  if (!Array.isArray(draft.passengers) || draft.passengers.length === 0)
    return false;
  if (
    draft.tripType === "round-trip" &&
    (!draft.returnFlightId || !draft.returnCabinId)
  )
    return false;
  return draft.passengers.every(
    (passenger) =>
      Boolean(passenger) &&
      typeof passenger.firstName === "string" &&
      passenger.firstName.trim().length > 0 &&
      typeof passenger.lastName === "string" &&
      passenger.lastName.trim().length > 0 &&
      typeof passenger.email === "string" &&
      passenger.email.trim().length > 0 &&
      typeof passenger.dateOfBirth === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(passenger.dateOfBirth) &&
      typeof passenger.passportOrIdNumber === "string" &&
      passenger.passportOrIdNumber.trim().length > 0 &&
      Number.isInteger(passenger.extraBags) &&
      passenger.extraBags >= 0 &&
      Array.isArray(passenger.extraBagWeightsKg) &&
      passenger.extraBagWeightsKg.length === passenger.extraBags &&
      passenger.extraBagWeightsKg.every((weight) => Number.isFinite(weight) && weight > 0),
  );
}
