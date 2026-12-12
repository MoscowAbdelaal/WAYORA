# HTL-04 room availability audit

**Official requirement:** A hotel moderator can define non-overlapping date
ranges during which a room is bookable.

## Implementation evidence

- `POST /api/hotels/:id/rooms/:roomId/availability` creates a half-open date
  period; adjacent periods are allowed. `GET` returns the sorted periods.
- The service validates real `YYYY-MM-DD` dates and requires the end to follow
  the start. MongoDB's conditional update prevents overlapping writes from
  succeeding concurrently. Replacing a period set also validates internal
  overlaps and rejects periods conflicting with room blocks.
- Hotel moderator role and assigned-hotel checks are enforced before mutation.
  A foreign room ID is returned as 404 when requested under a different hotel.
  This audit added that ownership-path regression after it revealed the route
  previously reported the foreign room as a 409 overlap.

## Verification

- `hotel-rooms.service.spec.ts`: 18 tests passed, including valid, invalid,
  overlapping, adjacent, sorted, replacement, blocked-period, and ownership
  cases.
- `hotels.e2e-spec.ts`: 40 tests passed, including HTTP create/read, 400 invalid
  dates, 409 overlap, 401 guest, 403 wrong role/assignment, and 404 foreign room.
- Full backend verification: lint and build passed; 116 unit suites/1,383 tests
  and 35 E2E suites/509 tests passed.
- Frontend source was unchanged in this branch; its lint, 81 files/538 tests,
  and Webpack production build passed in the preceding frontend verification.

## Outcome

**Implemented and verified.** The required availability periods are protected
by backend validation, atomic overlap checks, and moderator ownership checks.
