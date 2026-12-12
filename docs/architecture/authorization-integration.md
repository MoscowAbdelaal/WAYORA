# Authorization and Resource Ownership

This guide records the authorization behavior currently implemented for ACC-11. Authentication identity and role are read from the HTTP-only access-token session; request bodies and path parameters never select the acting user or provider assignment.

## Bookings

- Registered-user flight and hotel booking lists query by the authenticated user ID. A registered user can read their own booking details; another user's or a missing booking returns the same 404.
- Administrators can read booking details and use the ACC-17 admin booking list. They do not gain access to a user's private itinerary.
- Airline moderators can read the manifest for flights belonging to their assigned airline through `GET /api/flights/:id/bookings` and `GET /api/flights/:id/passengers.csv`. The server loads the assignment from the account; another airline's flight appears as 404, while an unassigned, non-airline-moderator, or deactivated-airline request is forbidden.
- Hotel moderators can list reservations only for their assigned hotel through `GET /api/hotels/:id/reservations`. The server loads the assignment and queries reservations for that hotel; assignment mismatch or missing assignment is rejected.
- Booking and moderator routes use `@Authorize(...)`, which applies the access-token and role guards. Read paths remain read-only where the requirement grants view access.

## Private itineraries

- Authenticated roles may create an itinerary, but its owner is set from the session identity.
- Lists are queried by `ownerId = authenticated user ID`. Reads, edits, deletion, and nested day, activity, transport, booking-link, and budget operations are restricted to the persisted owner.
- A missing or non-owned itinerary returns 404. Administrators have no private-itinerary ownership bypass.
- Public itinerary discovery is a separate visibility-controlled read flow and does not expose private itineraries.

## Policy and implementation references

- Shared role and resource policy: `backend/src/modules/authorization/resource-access.policy.ts`.
- Flight booking reads: `backend/src/modules/flight-bookings/flight-booking-read.service.ts`.
- Hotel booking reads and hotel moderator scope: `backend/src/modules/hotel-bookings/hotel-reservation-read.service.ts` and `hotel-moderator-reservation.service.ts`.
- Airline moderator manifests: `backend/src/modules/flights/flight-manifest.service.ts`.
- Itinerary ownership: `backend/src/itineraries/itineraries.service.ts` and `itineraries-read.service.ts`.
- Controllers apply role guards; services scope queries to authenticated owners/assignments. See `docs/testing/acc-11-resource-ownership-audit.md` for test evidence.
