# Flight Booking Summary (FLT-21)

`POST /api/flight-bookings/summary` accepts the passenger and baggage draft used by FLT-19 and returns a server-calculated preview. It reads the selected flight, airline, cabin, baggage policy, and configured platform currency. It does not write a booking, reserve seats, start the 10-minute hold, or initiate payment.

Booking creation and summary preview call the same `calculateBookingPrice()` helper. The API returns flight and cabin details for every segment, passenger and extra-bag selections, per-segment fare and baggage charges, and one final total. Round trips remain one logical draft and one summary with outbound and return segments; the server sums both cabin fares and per-segment baggage charges.

The frontend draft is stored in `sessionStorage`, never in the URL. FLT-19 can populate it with `saveFlightBookingDraft()` before navigating to `/flight-bookings/summary`. Returning to the prior step leaves this draft intact. The summary route blocks payment handoff until its server preview succeeds and handles missing draft, loading, and API error states.

“Review provider policies” creates the FLT-22 seat hold and loads PAY-02 terms for the booking ID. The policy screen shows the held total and requires the booking owner to check the acceptance box. After the acceptance endpoint returns a receipt, “Proceed to payment” opens `/bookings/flight/:id/payment` and dispatches `wayora:flight-payment-requested` with `{ bookingId, draft, summary }`. Stripe checkout uses the persisted booking ID and the server-side acceptance and hold checks.

## Traveler frontend routes

- `/flight-bookings/new` receives the selected one-way or round-trip flight and passenger count from flight search. It validates required passenger names, email, and non-negative whole-number baggage quantity, then saves the draft in session storage. The backend summary remains authoritative for field constraints, baggage policy, availability, and fees.
- `/flight-bookings/summary` obtains the server-calculated summary and creates the idempotent hold before policy acceptance and Stripe checkout. The API response supplies the hold deadline and total.
- `/flight-bookings` reads the authenticated owner's Upcoming, Past, and Cancelled groups. `/flight-bookings/:id` reads backend details, including both segments and the booking reference.
- Confirmed booking details offer a downloadable, branded e-ticket PDF. The owner or an administrator can download tickets for Confirmed and Completed bookings; pending, expired, and cancelled bookings are rejected. The document includes the stable booking reference, saved fare/currency, passengers, baggage selections, cabin, route, airline, and each airport's local time. It labels the itinerary as one-way or round-trip with directional arrows and includes a Code 39 barcode encoding the booking reference plus its readable text. It is generated from persisted booking and canonical airport data on demand and is not stored as a separate file. The print template is a decorative image background; all booking details are overlaid as actual PDF text/vector graphics.
- Confirmed booking details can fetch a cancellation quote and submit whole-booking cancellation. The UI displays the actual refund status returned by the API; Pending is never presented as money returned. The backend enforces ownership, cancellation eligibility, accepted policy, and idempotency.
- `/bookings/flight/:id/payment` starts or resumes Stripe checkout. Redirect parameters only trigger a backend status check; they never confirm a booking in the browser.

`GET /api/flight-bookings/:id/e-ticket` returns an `application/pdf` attachment. Access uses the same owner/admin privacy rule as booking details. Missing booking data or canonical airport time zones returns an error instead of producing an incomplete ticket.
