# Flight Booking Summary (FLT-21)

`POST /api/flight-bookings/summary` accepts the passenger and baggage draft used by FLT-19 and returns a server-calculated preview. It reads the selected flight, airline, cabin, baggage policy, and configured platform currency. It does not write a booking, reserve seats, start the 10-minute hold, or initiate payment.

Booking creation and summary preview call the same `calculateBookingPrice()` helper. The API returns flight and cabin details for every segment, passenger and extra-bag selections, per-segment fare and baggage charges, and one final total. Round trips remain one logical draft and one summary with outbound and return segments; the server sums both cabin fares and per-segment baggage charges.

The frontend draft is stored in `sessionStorage`, never in the URL. FLT-19 can populate it with `saveFlightBookingDraft()` before navigating to `/flight-bookings/summary`. Returning to the prior step leaves this draft intact. The summary route blocks payment handoff until its server preview succeeds and handles missing draft, loading, and API error states.

“Review provider policies” creates the FLT-22 seat hold and loads PAY-02 terms for the booking ID. The policy screen shows the held total and requires the booking owner to check the acceptance box. After the acceptance endpoint returns a receipt, “Proceed to payment” opens `/bookings/flight/:id/payment` and dispatches `wayora:flight-payment-requested` with `{ bookingId, draft, summary }`. Stripe checkout uses the persisted booking ID and the server-side acceptance and hold checks.
