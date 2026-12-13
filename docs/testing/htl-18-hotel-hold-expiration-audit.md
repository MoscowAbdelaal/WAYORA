# HTL-18 Hotel Reservation Hold Audit

## Requirement

The workbook requires all selected rooms to be held atomically as one Pending Payment reservation for ten minutes. Conflicts with confirmed stays, active holds, or blocked ranges must reject the entire request. Expired holds must release all rooms, and dates must be valid with check-out after check-in and check-in no earlier than today.

## Implementation reviewed

- `HotelReservationService` validates calendar dates and guest assignments before writing. It locks selected room IDs in stable order and writes all claims and the reservation in one MongoDB transaction. A room conflict aborts the transaction, so no partial room claim or reservation remains.
- Each room claim and the reservation share a `holdExpiresAt` set to the current time plus `HOTEL_HOLD_MS` (10 minutes). Confirmed claims and unexpired Pending Payment claims block overlaps; blocked periods are rejected.
- `HotelReservationHoldService` runs every minute. It conditionally transitions only due Pending Payment reservations to Expired and removes every room claim in one transaction. If any claim cannot be released, the transaction rolls back. Repeated expiration attempts are idempotent, and confirmed reservations are not expired.
- Search and availability stop counting a Pending Payment hold at the exact deadline even before the minute-based job persists Expired status.

## Verification

- `hotel-reservation-hold.service.spec.ts` and `hotel-reservation.service.spec.ts`: 11 tests passed using a temporary MongoDB replica set. Coverage includes the ten-minute deadline, atomic multi-room expiry and release, idempotent/repeated expiration, concurrent expiry and booking, transaction rollback when release is incomplete, blocked/confirmed/active-hold conflicts, no partial claims, and past-date rejection.
- The failure-only sandbox attempt could not bind MongoMemoryServer (`listen EPERM`); rerunning with local network access passed both suites.

## Outcome

HTL-18 is implemented and verified. The expiration scheduler persists the Expired status within one minute after the hold deadline; availability stops treating the room as held at the exact deadline.
