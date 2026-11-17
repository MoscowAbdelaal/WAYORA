# Flight Seat Holds (FLT-22)

Booking creation is the seat-hold operation. `FlightBookingService` validates the request and current prices, then creates one `Pending Payment` booking in the same MongoDB transaction as each `FlightInventoryService.reserveSeats()` update. The update itself conditionally checks both the flight's bookable status and cabin capacity. A round trip stores both segments on the same booking and holds both cabins in that transaction.

Clients must send `Idempotency-Key`. The booking stores the key with the authenticated owner and a digest of the request. A retry with an identical body returns the existing booking. Reusing the key with different data returns `409`; the unique partial index prevents concurrent requests with the same owner/key from creating two bookings.

`FlightSeatHoldService` scans due bookings every minute. For each booking, a transaction conditionally transitions `Pending Payment` to `Expired` only when `holdExpiresAt <= now`, then decrements the held inventory for every segment. A concurrent expiry, payment transition, or airline cancellation either wins the state transition or rolls back all related counter changes. Public search discounts holds whose deadline passed even before the worker processes them.

The service implements `FLIGHT_SEAT_HOLD_RELEASER` for cabin edits and `FLIGHT_BOOKING_NOTIFICATION_SOURCE` for schedule-change notifications. Airline cancellation remains owned by FLT-06: it expires pending bookings with `closeReason: flight_cancelled`; for round trips it releases the other segment while the cancellation transaction resets the cancelled flight's counters.

Payment confirmation remains a separate FLT-23 workflow. It must require `Pending Payment` and call `confirmHeldSeats()` in the same transaction as its booking transition. Late payment events for expired or cancelled bookings must not consume inventory and belong in the refund workflow.
