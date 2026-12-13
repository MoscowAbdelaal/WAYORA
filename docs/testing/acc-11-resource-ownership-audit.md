# ACC-11 Booking and Private Itinerary Authorization Audit

**Official requirement:** Restrict booking and private-itinerary access to their owner, with administrator booking visibility and provider-scoped hotel/airline moderator reads. Unauthorized requests return 403 or 404 as appropriate.

## Evidence

- `backend/src/modules/flight-bookings/flight-booking-read.service.ts` filters booking lists by the session user ID and uses an owner-scoped query for details. Administrators can read individual bookings; non-owner and missing IDs both return 404.
- `backend/src/modules/hotel-bookings/hotel-reservation-read.service.ts` filters traveler lists/details by owner, with an administrator-only detail read. `hotel-moderator-reservation.service.ts` loads the moderator's persisted provider assignment and queries only that hotel's reservations.
- `backend/src/modules/flights/flight-manifest.service.ts` resolves the airline from the moderator account, scopes the flight query to that airline, and reads bookings only for that flight. Cross-airline and nonexistent flights return the same 404.
- `backend/src/itineraries/itineraries.service.ts` derives owner IDs from the session for creation; lists are owner-filtered and all detail, mutation, and nested resources use owner-scoped reads/writes. `ResourceAccessPolicy.assertPrivateItineraryAccess` provides no administrator override.
- Booking and itinerary controllers use `@Authorize(...)`; public itinerary discovery remains separated by public visibility checks.
- `docs/architecture/authorization-integration.md` has been updated from obsolete future-state guidance to describe the current implementation and routes.

## Verification

- Focused backend authorization, booking-read, hotel-moderator, and itinerary unit suites: 6 suites, 38 tests passed.
- Focused backend e2e suites for administrator bookings, traveler flight-booking retrieval, airline flight manifests, hotel endpoints/moderator reservations, and itinerary visibility: 5 suites, 84 tests passed.
- MongoMemoryServer-based tests require local port binding; the sandbox initially denied that setup. The focused suites passed when rerun with local test-server permission.

## Outcome

ACC-11 is implemented and verified. No backend code change was required in this revalidation; the gap was stale architecture documentation and missing consolidated evidence in the requirement tracker.
