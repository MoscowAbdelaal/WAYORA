# HTL-06 Room Blocking and Lifecycle Audit

## Requirement

The workbook requires assigned hotel moderators to block room date ranges, deactivate or delete rooms, reject operations that conflict with Confirmed or Pending Payment stays, exclude deactivated rooms from search, and permit deletion only when a room has never been reserved.

## Implementation reviewed

- `POST /api/hotels/:id/rooms/:roomId/blocks` validates calendar dates and a positive half-open range, rejects overlapping blocks, and checks the reservation guard while holding the room inventory lock.
- The guard treats Confirmed stays and Pending Payment stays with an unexpired payment hold as inventory claims. Expired holds no longer reserve inventory.
- `PATCH /api/hotels/:id/rooms/:roomId/deactivate` rejects rooms with an active reservation claim and marks an unused room Deactivated. Search filters deactivated rooms.
- `DELETE /api/hotels/:id/rooms/:roomId` rejects any reservation history, including cancelled history, and removes only a room with no reservation history.
- All mutation routes require the Hotel Moderator role; service authorization also limits a moderator to their assigned hotel. Missing reservation-guard wiring fails closed with 503.

## Verification

- `backend/test/hotels.e2e-spec.ts`: 43 tests passed, including new HTTP coverage for missing authentication, wrong role, invalid dates, duplicate blocks, Confirmed and active Pending Payment overlap, deactivation conflict, deactivated-room search exclusion, reservation-history deletion rejection, and successful deletion of an unused room.
- `backend/src/modules/hotels/hotel-rooms.service.spec.ts` and `backend/src/modules/hotel-bookings/hotel-reservation.service.spec.ts`: 25 tests passed.
- Full backend unit suite: 116 suites and 1,384 tests passed.
- Full backend E2E suite: 35 suites and 512 tests passed.
- Backend lint passed.
- Backend production build passed.

## Outcome and interpretation

HTL-06 is implemented and verified. “Pending Payment reservation” follows the platform's hold lifecycle: a Pending Payment record blocks inventory only while its hold expiry is in the future. Once the hold expires, it is no longer an active inventory claim.
