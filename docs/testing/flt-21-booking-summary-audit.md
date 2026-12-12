# FLT-21 Flight Booking Summary Audit

**Official requirement:** “The system shall show a booking summary (flight, passengers, baggage, total) before payment.” The registered user is the actor; FLT-19 is the dependency.

## Evidence

- `/flight-bookings/summary` reloads the saved draft, requests `POST /api/flight-bookings/summary`, and renders the summary only after the server response succeeds. A missing draft or server failure leaves the payment path unavailable. Retrying requests a new preview.
- `BookingSummaryView` displays each selected outbound/return flight, passenger details, selected baggage and weights, segment baggage charges, flight fares, baggage subtotal, and final total. It labels currencies and offers a route back to passenger details.
- “Review provider policies” starts the seat hold only after a successful preview. The route then requires policy acceptance before handing off to payment. The summary itself does not call payment.
- The backend summary handler requires the Registered User role. The summary service reads the selected flight and cabin data and returns server-calculated prices; its unit tests cover one-way and round-trip totals and invalid baggage policy cases.
- `docs/api/api-contracts.md` and `docs/architecture/flight-booking-summary.md` document the preview endpoint and workflow.

## Verification

- Backend `FlightBookingSummaryService` unit tests: 1 suite, 5 tests passed.
- Backend flight-booking retrieval/summary route e2e tests: 1 suite, 6 tests passed, including guest `401`, non-traveler `403`, and ensuring the preview request does not create a booking.
- Frontend booking-summary view and route tests: 2 files, 4 tests passed, covering outbound/return display, passenger/baggage details, total, no-payment-before-preview, retry, and the policy/hold gate.
- The immediately preceding full verification on this implementation source passed backend lint/build, all 116 unit suites / 1,381 tests and 35 e2e suites / 504 tests; frontend lint/build, all 81 test files / 535 tests and TypeScript check. The current changes are focused tests and requirement evidence only.

## Outcome: Implemented and verified

The user sees the required server-priced flight, passenger, baggage, and total information before the hold, provider-policy acceptance, and payment workflow can proceed.
