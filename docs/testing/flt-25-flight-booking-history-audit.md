# FLT-25 flight booking history audit

## Official requirement

Registered users can view their flight bookings grouped as Upcoming, Past, and Cancelled, with reference, flight, date, passengers, cabin, and status, and open full details.

## Findings and evidence

- `GET /api/flight-bookings` requires the Registered User role and queries only records owned by the authenticated user.
- The read service groups bookings by status and final segment arrival time, sorts each group, and returns the fields needed for the history view. Expired and cancelled records appear in Cancelled.
- `GET /api/flight-bookings/:id` allows the owner and administrator; a non-owner receives the same 404 as a missing booking.
- The list cards previously showed route, reference, date, total, and status, but omitted passengers and cabin. Cards now include passenger names, cabin, flight number and airline, and link to the full details view.

## Verification

- Backend read-service unit tests: 1 suite / 7 tests passed.
- Backend booking-retrieval e2e tests: 1 suite / 6 tests passed.
- Frontend full test suite: 81 files / 537 tests passed.
- Frontend lint passed.
- Frontend production build passed with `npm run build -- --webpack`; the default Turbopack build could not bind its worker port in this environment.

## Status

Implemented and verified.
