import { describe, expect, it } from "vitest";
import {
  isFlightBookingDraft,
  loadFlightBookingDraft,
  saveFlightBookingDraft,
  savePaymentHandoff,
  FLIGHT_BOOKING_DRAFT_KEY,
  FLIGHT_PAYMENT_HANDOFF_KEY,
} from "./booking-draft";
import type {
  FlightBookingDraft,
  FlightBookingSummary,
} from "../types/booking-summary";

const draft: FlightBookingDraft = {
  tripType: "round-trip",
  flightId: "flight-1",
  cabinId: "cabin-1",
  returnFlightId: "flight-2",
  returnCabinId: "cabin-2",
  passengers: [
    {
      firstName: "Sara",
      lastName: "Ali",
      email: "sara@example.com",
      dateOfBirth: "1990-04-10",
      passportOrIdNumber: "A12345678",
      extraBags: 1,
      extraBagWeightsKg: [12.5],
    },
  ],
};

describe("flight booking draft storage (FLT-21)", () => {
  it("preserves a valid draft for back navigation and payment handoff", () => {
    sessionStorage.clear();
    saveFlightBookingDraft(draft);
    expect(loadFlightBookingDraft()).toEqual(draft);
    expect(sessionStorage.getItem(FLIGHT_BOOKING_DRAFT_KEY)).not.toBeNull();

    const summary = {
      tripType: "round-trip",
      passengers: [],
      segments: [],
      priceBreakdown: {
        fare: { value: 0, currency: "EGP" },
        extraBaggage: { value: 0, currency: "EGP" },
        total: { value: 0, currency: "EGP" },
      },
    } as unknown as FlightBookingSummary;
    savePaymentHandoff({ bookingId: "booking-1", draft, summary });
    expect(
      JSON.parse(sessionStorage.getItem(FLIGHT_PAYMENT_HANDOFF_KEY)!).draft,
    ).toEqual(draft);
  });

  it("rejects incomplete passenger data and incomplete round trips", () => {
    expect(
      isFlightBookingDraft({
        ...draft,
        passengers: [{ ...draft.passengers[0], email: " " }],
      }),
    ).toBe(false);
    expect(isFlightBookingDraft({ ...draft, returnCabinId: undefined })).toBe(
      false,
    );
  });

  it("returns null for malformed stored draft data", () => {
    sessionStorage.setItem(FLIGHT_BOOKING_DRAFT_KEY, "{");
    expect(loadFlightBookingDraft()).toBeNull();
  });
});
