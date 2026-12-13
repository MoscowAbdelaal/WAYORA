# HTL-05 room editing audit

**Official requirement:** Hotel moderators can edit room beds, occupancy, price,
and availability. Current price edits do not rewrite existing reservation
amounts; availability cannot be removed for dates with Confirmed reservations.

## Implementation evidence

- `PATCH /api/hotels/:id/rooms/:roomId` validates non-empty room edits and
  retains the booking-time snapshot stored in each reservation.
- `PATCH /api/hotels/:id/rooms/:roomId/availability` validates and atomically
  replaces half-open periods. Under the room inventory lock, it calculates the
  date ranges removed from the prior availability and queries the reservation
  guard for any overlapping Confirmed stay. A conflict returns `409` without
  modifying the stored periods.
- The shared hotel reservation guard queries Confirmed stays by room and
  half-open check-in/check-out overlap. The same inventory lock serializes the
  availability edit with reservation hold/confirmation operations.
- Swagger and `docs/api/api-contracts.md` document the conflict response.

## Verification

- `hotel-rooms.service.spec.ts`: 19 tests passed, including edit validation,
  availability replacement, overlap, and confirmed-range preservation.
- `hotels.e2e-spec.ts`: 41 tests passed. The new scenario creates a confirmed
  reservation, changes the room price/beds/occupancy, proves the stored booking
  price remains unchanged, attempts to remove its available dates, and proves
  the `409` response leaves the availability period intact.
- Full backend verification: lint/build passed; 116 unit suites/1,384 tests and
  35 E2E suites/510 tests passed. The final focused hotel E2E rerun passed all
  41 tests after the booking snapshot assertion was added.
- Frontend source was unchanged; lint, 81 files/538 tests, and Webpack build
  passed in the preceding frontend verification.

## Outcome

**Implemented and verified.** Room edits preserve existing booking snapshots,
and confirmed stays prevent removal of their bookable dates.
