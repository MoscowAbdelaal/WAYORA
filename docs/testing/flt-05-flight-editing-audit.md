# FLT-05 Flight Editing Audit

**Official requirement:** Airline moderators can edit times, cabin prices, and cabin seat counts on their own Scheduled flights. Airport changes are prohibited once a flight has any booking. Seat counts cannot be reduced below seats booked or held. Price changes must not change existing bookings. Confirmed booking owners receive an in-app notification when a time changes.

## Verified behavior

- `backend/src/modules/flights/flight-editing.service.ts` enforces the moderator's assigned airline and Scheduled state; validates airport-local times against seeded airport zones, future departure, and UTC chronology; and persists time changes conditionally to prevent stale concurrent edits.
- `backend/src/modules/flights/flight-cabins.service.ts` edits price and seat count on the flight's embedded cabin. Seat reductions are checked atomically against booked and held inventory; expired holds are released first through `FlightSeatHoldService`.
- Booking totals are snapshotted at creation, so cabin price edits do not modify existing bookings.
- Successful schedule changes notify owners of Confirmed bookings through the shared notification service. The production `AppModule` registers `FlightSeatHoldService` as the notification source.
- The frontend flight management editor exposes the schedule and cabin edit flows.
- The API now accepts seeded airport changes only before any booking exists (including historical and return-segment bookings). The booking-history check and conditional route update run in one transaction; a race with booking creation conflicts on the flight document.

## Verification

- `flight-editing.service.spec.ts` and `flight-booking.service.spec.ts`: 43 tests passed together.
- `flight-editing.e2e-spec.ts`: 29 tests passed, including route changes before and after bookings.
- Full backend: 119 unit suites / 1,407 tests and 35 e2e suites / 519 tests passed; lint and build passed.
- Full frontend: 91 test files / 611 tests passed; lint and TypeScript checks passed. The webpack production build passed.
- The default local Turbopack build could not bind its worker port in this environment. Standard GitHub Actions build checks remain the merge gate.

## Outcome: Implemented and CI verified; owner UI verification pending

The workbook's restriction is enforced at the specified boundary: a moderator may change airports before the first booking and cannot change them after any booking exists. Route changes require both times in the new airports' local zones. GitHub Actions run 48989010874 passed all required frontend and backend jobs on PR #325; it was merged as `c155efa`. Manual UI steps are in `docs/testing/flt-05-flight-editing-ui.md` and are for the project owner to run.
