export type FlightBookingTripType = "one-way" | "round-trip";

export interface FlightBookingDraftPassenger {
  firstName: string;
  lastName: string;
  email: string;
  dateOfBirth: string;
  passportOrIdNumber: string;
  extraBags: number;
  extraBagWeightsKg: number[];
}

/** Shared passenger/segment draft shape for FLT-19, FLT-21, and the FLT-22 payment handoff. */
export interface FlightBookingDraft {
  tripType: FlightBookingTripType;
  flightId: string;
  cabinId: string;
  returnFlightId?: string;
  returnCabinId?: string;
  passengers: FlightBookingDraftPassenger[];
}

export interface BookingMoney {
  value: number;
  currency: string;
}

export interface FlightBookingSummary {
  tripType: FlightBookingTripType;
  passengers: Array<Pick<FlightBookingDraftPassenger, "firstName" | "lastName" | "email" | "extraBags" | "extraBagWeightsKg"> & { baggageFee: BookingMoney }>;
  segments: Array<{
    direction: "outbound" | "return";
    flight: {
      id: string;
      flightNumber: string;
      airline: { name: string; code: string };
      departureAirport: string;
      arrivalAirport: string;
      departureTime: string;
      arrivalTime: string;
    };
    cabin: { id: string; type: string; pricePerPassenger: BookingMoney };
    fare: BookingMoney;
    extraBaggage: {
      value: number;
      currency: string;
      maxWeightPerBagKg: number;
      passengers: Array<{
        passengerIndex: number;
        firstName: string;
        lastName: string;
        bags: number;
        weightsKg: number[];
      }>;
    };
  }>;
  priceBreakdown: {
    fare: BookingMoney;
    extraBaggage: BookingMoney;
    total: BookingMoney;
  };
}

export interface FlightPaymentHandoff {
  bookingId: string;
  draft: FlightBookingDraft;
  summary: FlightBookingSummary;
}
