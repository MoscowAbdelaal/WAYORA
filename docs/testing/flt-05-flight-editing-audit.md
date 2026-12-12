# FLT-05 Flight Editing Audit

**Official requirement:** Airline moderators can edit times, cabin prices, and cabin seat counts on their own Scheduled flights. Airport changes are prohibited once a flight has any booking. Seat counts cannot be reduced below seats booked or held. Price changes must not change existing bookings. Confirmed booking owners receive an in-app notification when a time changes.

## Verified behavior

- `backend/src/modules/flights/flight-editing.service.ts` enforces the moderator's assigned airline and Scheduled state; validates airport-local times against seeded airport zones, future departure, and UTC chronology; and persists time changes conditionally to prevent stale concurrent edits.
- `backend/src/modules/flights/flight-cabins.service.ts` edits price and seat count on the flight's embedded cabin. Seat reductions are checked atomically against booked and held inventory; expired holds are released first through `FlightSeatHoldService`.
- Booking totals are snapshotted at creation, so cabin price edits do not modify existing bookings.
- Successful schedule changes notify owners of Confirmed bookings through the shared notification service. The production `AppModule` registers `FlightSeatHoldService` as the notification source.
- The frontend flight management editor exposes the schedule and cabin edit flows.
- The API currently rejects `departureAirport` and `arrivalAirport` as unknown fields, making airports immutable through this endpoint.

## Verification

- `flight-editing.service.spec.ts`: 1 suite, 28 tests passed.
- `flight-editing.e2e-spec.ts`: 1 suite, 28 tests passed.
- `flight-local-times.spec.ts` covers edit-time timezone consistency (included in the earlier full suite).
- `flight-editor.test.tsx`: 1 file, 16 tests passed.
- Full verification previously passed on this implementation source: backend lint/build, 116 unit suites / 1,380 tests, 35 e2e suites / 503 tests; frontend lint/build and 81 test files / 535 tests.

## Outcome: Conditional

The explicit edit, inventory, snapshot, and notification behaviors are implemented and verified. The airport clause is ambiguous: it specifies when airports may not change but does not explicitly say whether they may change before any booking. Current API documentation and implementation choose the stricter behavior (airports never change). The workbook does not resolve whether this is intended or should be expanded to allow pre-booking changes, so no API change was made.
