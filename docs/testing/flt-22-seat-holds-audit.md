# FLT-22 Atomic Seat Holds Audit

**Official requirement:** When payment begins, atomically reserve requested seats only if sufficient seats remain, create a `Pending Payment` booking with a 10-minute hold, then expire the booking and release seats if payment does not succeed. Concurrent requests must never overbook.

## Evidence

- `FlightBookingService.create()` validates current flight, airline, cabin, price, and passenger data, releases any already-expired holds for the selected flight segments, then creates the booking and reserves the inventory in one MongoDB transaction.
- `FlightInventoryService.reserveSeats()` uses an atomic conditional update that checks `totalSeats - bookedSeats - heldSeats >= requestedSeats`. Competing updates serialize on the flight document, preventing overbooking. A round trip reserves both segments in the same transaction; failure of either update rolls back both counters and the booking insert.
- New bookings are persisted with status `Pending Payment`, an idempotency key/digest, and `holdExpiresAt` exactly ten minutes after booking creation. Retries with the same key and payload replay the same booking; reuse with changed data is rejected.
- `FlightSeatHoldService.expireDueHolds()` runs every minute, and `expireBooking()` uses a transaction to conditionally move a due `Pending Payment` booking to `Expired` and release held seats from every segment. New booking attempts also release due holds for their selected flight segments before checking inventory.
- The booking controller requires `AccessTokenGuard` and `RoleGuard` with the Registered User role.
- Expired holds stop consuming searchable availability even before the scheduled worker has updated their persisted status.

## Verification

- `FlightBookingService` integration/unit suite and controller authorization suite: 2 suites, 19 tests passed.
- The suite verifies a 10-minute expiry timestamp, Pending Payment state, idempotent replay, conditional single-seat concurrency (one of two competing requests succeeds), transaction rollback when the return leg is unavailable, round-trip dual-segment expiry/release, expiry before a new booking, and registered-user authorization metadata.
- Full backend lint/build, 116 unit suites / 1,381 tests and 35 e2e suites / 504 tests passed on this implementation source. Full frontend lint/build, 81 test files / 535 tests, and TypeScript check also passed. Since that full run, only focused test coverage and documentation have changed; the FLT-22 focused suites above were rerun on the current branch.

## Outcome: Implemented and verified

No requirement gap was found. Concurrency evidence is a focused one-seat race between two simultaneous requests, not a high-volume load or soak test.
