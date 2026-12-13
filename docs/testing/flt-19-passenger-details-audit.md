# FLT-19 Passenger Details and Extra Baggage Audit

**Official requirement:** During booking, a registered user enters each passenger's full name, date of birth, and passport/ID number, and may add extra baggage (bag count and weight) per passenger up to the airline's maximum. Any baggage fee is included in the booking total.

## Evidence

- `frontend/src/features/bookings/passenger-details.tsx` collects first and last name, email, date of birth, passport/ID, extra-bag count, and a positive weight in kg for every selected extra bag. The existing authenticated booking flow calls the server preview before it saves the draft and proceeds.
- `backend/src/modules/flight-bookings/dto/create-flight-booking.dto.ts` requires a real `YYYY-MM-DD` date, non-empty passport/ID, non-negative integer bag count, and positive numeric weight for each bag. The shared DTO is used by both the summary and booking creation endpoints.
- `backend/src/modules/flight-bookings/booking-pricing.ts` checks the weight count against bag count, rejects invalid or overweight bags against each selected segment's cabin `maxBaggageWeightKg`, and enforces the airline's maximum extra-bag count. The same server pricing helper adds baggage fees to both one-way and round-trip totals.
- `backend/src/modules/flight-bookings/schemas/flight-booking.schema.ts` persists identity and baggage data for new bookings. Date of birth and passport/ID fields are optional at the schema layer so existing records created before this requirement remain readable; request DTO validation requires both for new bookings.
- `backend/src/modules/flight-bookings/flight-booking-summary.service.ts` omits date of birth and passport/ID from the preview. `flight-booking-read.service.ts` and `FlightBookingPassengerReadDto` include bag weights but not the identity fields. The e-ticket renderer does not include them.
- `docs/api/api-contracts.md` and `docs/architecture/flight-booking-summary.md` document request fields, validation, pricing, and the identity-field response exclusion.

## Verification

- Focused backend booking/summary unit tests passed: 19 tests.
- Focused frontend booking tests passed: 4 files, 11 tests.
- Focused e2e request-validation and response-privacy tests passed in `backend/test/flight-booking-retrieval.e2e-spec.ts` (5 tests).
- Backend lint and build passed. Full unit suite passed: 116 suites, 1,381 tests.
- Full backend e2e suite passed: 35 suites, 504 tests.
- Frontend lint, TypeScript `tsc --noEmit`, full test suite (81 files, 535 tests), and production build passed. The build used `next build --webpack`; default Turbopack failed in the restricted environment while trying to bind a local port.

## Outcome: Implemented and verified

New booking requests are validated at the API boundary and the server checks the applicable baggage limits and fees. Legacy records remain compatible. Passenger identity data is not returned in read APIs or rendered on tickets.
