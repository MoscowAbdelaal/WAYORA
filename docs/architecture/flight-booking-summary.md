# Flight Booking Summary (FLT-21)

`POST /api/flight-bookings/summary` accepts the passenger and baggage draft used by FLT-19 and returns a server-calculated preview. It reads the selected flight, airline, cabin, baggage policy, and configured platform currency. It does not write a booking, reserve seats, start the 10-minute hold, or initiate payment.

Booking creation and summary preview call the same `calculateBookingPrice()` helper. The API returns flight and cabin details for every segment, passenger and extra-bag selections, per-segment fare and baggage charges, and one final total. Round trips remain one logical draft and one summary with outbound and return segments; the server sums both cabin fares and per-segment baggage charges.

The frontend draft is stored in `sessionStorage`, never in the URL. FLT-19 can populate it with `saveFlightBookingDraft()` before navigating to `/flight-bookings/summary`. Returning to the prior step leaves this draft intact. The summary route blocks payment handoff until its server preview succeeds and handles missing draft, loading, and API error states.

There is no payment UI/API in this branch. The “Proceed to payment” action stores the validated draft and summary, then dispatches `wayora:flight-payment-requested` with both values. The payment/hold integration can consume this event and remains responsible for creating the FLT-22 hold and starting payment.
