# HTL-16 Multi-Room Reservation Audit

## Requirement

The workbook requires a registered user to reserve one or more rooms at one hotel for the same dates, assign adults and children aged 0–17 to each room, require at least one adult in the reservation, enforce each room's occupancy limit, and calculate the total from booking-time nightly prices.

## Implementation reviewed

- `POST /api/hotel-bookings` is restricted to Registered Users. The account identity comes from the authenticated session; client-supplied user IDs or totals are rejected.
- The request has one hotel and one date range with a non-empty, duplicate-free room list. Each room is checked against that hotel, availability, blocked dates, existing reservations/holds, and its maximum occupancy.
- Each room assignment accepts a non-negative adult count and child ages from 0 through 17. Every room must have at least one guest, and the reservation as a whole must have at least one adult.
- The server snapshots each room's current nightly price, multiplies by nights, and sums the room totals. The entire selection is held as one Pending Payment reservation using a transaction; a conflict in any selected room leaves no partial hold.
- The frontend offers multi-room selection and sends all selected assignments as one reservation request.

## Verification

- `hotel-reservation.service.spec.ts`: 6 transaction-backed tests passed, covering a successful multi-room hold, booking-time price snapshots and summed total, occupancy and child-age validation, duplicate/conflicting room handling, idempotent retry, and atomic rollback.
- `hotels.e2e-spec.ts`: 44 tests passed, including reservation endpoint authorization, rejection of client identity/total fields, and adult validation.
- `hotel-reservations.test.tsx`: 14 frontend tests passed, including selecting multiple rooms and submitting the complete assignment in a single request.

## Outcome

HTL-16 is implemented and verified. Reservation service tests use a MongoDB replica set because the operation relies on transactions.
