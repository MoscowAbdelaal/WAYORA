# HTL-03 room creation audit

**Official requirement:** A hotel moderator can add an individually bookable
room with a unique hotel-local name, type, bed count, maximum occupancy, and
nightly price.

## Evidence reviewed

- `backend/src/modules/hotels/hotels.controller.ts` exposes
  `POST /api/hotels/:id/rooms`, restricted to the hotel moderator role.
- `backend/src/modules/hotels/hotel-rooms.service.ts` checks assignment and
  active hotel status, writes the configured platform currency, and enforces
  hotel-local room-name uniqueness.
- `backend/src/modules/hotels/dto/create-hotel-room.dto.ts` validates the
  required fields and positive integer bounds for beds, occupancy, and price.
- `frontend/src/features/hotels/hotel-manager.tsx` exposes the assigned
  moderator's add-room form.

## Verification

- `hotel-rooms.service.spec.ts`: 18 tests passed, including creation,
  hotel-local uniqueness, authorization, and deactivated provider behavior.
- `hotels.e2e-spec.ts`: 38 tests passed. Added HTTP coverage verifies a valid
  assigned-moderator request persists the room and returns its configured
  currency, and rejects unauthenticated/wrong-role/cross-hotel/invalid/duplicate
  requests with the appropriate status codes.
- Full backend unit suite: 116 suites, 1,383 tests passed.
- Full backend E2E suite: 35 suites, 507 tests passed.
- Backend lint and Nest build passed.
- Frontend lint, tests (81 files/538 tests), and Webpack production build had
  passed on the same frontend source during the preceding GEN-15/GEN-17 review;
  no frontend files changed in this requirement branch.

## Outcome

**Implemented and verified.** API and moderator service behavior are covered;
room creation validation and persistence are exercised through HTTP.
