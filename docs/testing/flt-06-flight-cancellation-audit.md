# FLT-06 Flight Cancellation Audit

**Official requirement:** An airline moderator may confirm cancellation of their Scheduled flight. The flight becomes Cancelled and is hidden from search; Confirmed bookings are cancelled with full refunds; pending holds are released; passengers receive in-app notifications.

## Evidence

- `backend/src/modules/flights/flight-cancellation.service.ts` checks the assigned airline and effective Scheduled state. A conditional flight update and booking-side changes execute in one MongoDB transaction; conflicts and missing integration fail without a partial cancellation.
- `backend/src/modules/flight-bookings/flight-booking-cancellation.service.ts` moves Confirmed bookings to Cancelled and creates 100% PAY-03 refund requests. Pending Payment bookings move to Expired; held seats, including the other segment of a round trip, are released.
- Cabin counters and seat assignments for the cancelled flight are cleared in the transaction. Notification records are created for the affected booking owners after commit.
- `backend/src/modules/flights/flight-status.ts` and shared bookable-flight filtering exclude Cancelled flights from search and booking. Status conditions make the operation idempotent under concurrent requests.
- `backend/src/app.module.ts` registers the production cancellation handler.

## Verification

- `flight-cancellation.service.spec.ts`: 1 suite, 18 tests passed.
- `flight-cancellation.e2e-spec.ts`: 1 suite, 11 tests passed, including role/ownership checks, full refunds, notification, booking/hold state and concurrent requests.
- Full verification previously passed on this implementation source: backend lint/build, 116 unit suites / 1,380 tests, 35 e2e suites / 503 tests; frontend lint/build and 81 test files / 535 tests.

## Outcome

FLT-06 is implemented and verified on local `develop`. No implementation gap found.
