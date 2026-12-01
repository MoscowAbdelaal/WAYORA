export type PolicyBookingType = "flight" | "hotel";

interface PolicyReview {
  bookingId: string;
  revision: string;
}

interface CancellationPolicy {
  configured: boolean;
  version: number;
}

export type BookingPolicyReview = PolicyReview &
  (
    | {
        bookingType: "flight";
        segments: Array<{
          direction: "outbound" | "return";
          flightNumber: string;
          airlineName: string;
          cancellationPolicy: CancellationPolicy & {
            tiers: Array<{
              daysBeforeDeparture: number;
              refundPercentage: number;
            }>;
          };
          baggagePolicy: {
            freeBaggageAllowance: number;
            maxWeightPerBagKg: number;
            maxExtraBagsPerPassenger: number;
            extraBagPrice: number | null;
            currency: string | null;
          };
        }>;
      }
    | {
        bookingType: "hotel";
        hotelId: string;
        hotelName: string;
        policies: {
          checkInTime: string | null;
          checkOutTime: string | null;
          cancellationPolicy: CancellationPolicy & {
            tiers: Array<{
              daysBeforeCheckIn: number;
              refundPercentage: number;
            }>;
          };
        };
      }
  );

export interface PolicyAcceptanceReceipt extends PolicyReview {
  bookingType: PolicyBookingType;
  acceptedAt: string;
}
