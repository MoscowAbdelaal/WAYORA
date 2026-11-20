# Flight Search (FLT-11, FLT-12, FLT-15) and Hand-off to FLT-22 and ITN-26

`GET /api/flights/search` is the public one-way flight search. The API contract is in `docs/api/api-contracts.md` §3. This page explains how the search is built and what the other owners can rely on.

## Pieces (Flights module, owned by Sokkary)

| Item | Purpose |
| --- | --- |
| `FlightSearchController` (`flight-search.controller.ts`) | `GET /api/flights/search`, no `@Authorize`, so it is public. It is registered **before** `FlightsController` so that a future `GET /api/flights/:id` (FLT-17) cannot capture `search`. |
| `SearchFlightsQueryDto` | Query validation: `@IsAirportCode()` format check, `YYYY-MM-DD`, whole-number `passengers ≥ 1`, GEN-05 `page`/`limit`. |
| `FlightSearchService.search(query, now?)` (exported) | Seeded-airport check via `AirportReferenceService.requireAirports()`, identical-airport and local-date checks, then one aggregation. |
| `localDateToUtcRange()` / `localToday()` (`airport-time.ts`) | Converts an airport-local calendar day to UTC bounds `[start, end)` and gives today's date at an airport. |
| Index `{ departureAirport, arrivalAirport, status, departureTime }` on `flights` | Equality on route and status, then the UTC time range. |

## Query

1. **Validation**, all field-level `400`. DTO errors (format, type) are returned first; then the service reports route and date errors together.
   - Airports must be seeded `iata_code` values and must differ.
   - The date must exist (`2031-02-30` is rejected) and must not be before today **at the departure airport** (for example, at 20:00 UTC on 1 December it is already 2 December in Tokyo).
2. **One aggregation** for every candidate flight. There is no query per flight.
   - `$match`: `bookableFlightFilter(now)` (from `flight-status.ts`, FLT-30: Scheduled and `departureTime > now`, with no separate status rule), the route, and `departureTime` in `[localStart, localEnd)`.
   - `$lookup` on `airlines`: drops airlines with `status: 'Deactivated'`. Airlines without a status count as Active, as in ACC-15.
   - `$lookup` on `flight_bookings` (uses its `{ flightId, status }` index): sums the seats of **Pending Payment bookings with `holdExpiresAt <= now`** for each cabin.
   - Per cabin: `availableSeats = totalSeats - bookedSeats - max(0, heldSeats - expiredUnreleasedSeats)`. Only cabins with `availableSeats >= passengers` are kept, and flights with none are dropped.
   - `$facet`: sorts by `departureTime`, then `_id`, applies `$skip`/`$limit`, and counts the total.
3. **Response mapping** is explicit. It contains no booking records, user IDs, passenger data or raw counters. Local times come from `utcToLocalTime()`. Cabin currencies are checked against PAY-04 with the shared `assertStoredCabinCurrency()` (`503` on mismatch).

## Hand-off for other owners

### FLT-22 / FLT-23 (hassanazzazy, booking owner)
- **Authoritative counters.** Search uses the same `cabins.totalSeats`, `bookedSeats` and `heldSeats` as `FlightInventoryService.reserveSeats()`, and does not keep a parallel count.
- **Expired holds.** Until FLT-22 releases expired holds (the `FLIGHT_SEAT_HOLD_RELEASER` contract, and moving their bookings from Pending Payment to Expired), search discounts them on read through the `flight_bookings` lookup above. Once expiry processing runs, those bookings are no longer Pending Payment and the correction becomes zero. To keep search and holds consistent, please:
  - decrement `heldSeats` **and** move the booking out of Pending Payment in the same transaction;
  - keep `holdExpiresAt` set on every Pending Payment booking;
  - release expired holds (or apply the same discount) before `reserveSeats()`. Otherwise a seat that search shows as free can still be rejected until the release runs.
- **Next-step input.** A search result supplies `flightId` and `cabinId`, which are exactly the arguments `reserveSeats(flightId, cabinId, seats)` needs. Search never creates holds, and the hold must revalidate everything (it already does, atomically).

### FLT-12 (round trip): implemented
- `tripType=round-trip` with `returnDate`. `FlightSearchService.searchRoundTrip()` runs the same segment search (`runSegment`, the FLT-11 aggregation) for the outbound and the reverse route **in parallel**. The return date is resolved in the destination airport's time zone, and errors carry the right field (`returnDate`).
- **Pairing** (`isRoundTripCompatible`, `round-trip.ts`): the return departs (UTC) after the outbound arrives. The first pair of aggregations also returns each segment's earliest/latest arrival and departure (`withBounds`). Only when an option has no partner is that segment re-run with `arrivalBefore` (latest return departure) or `departureAfter` (earliest outbound arrival). This is correct because those two bounds always belong to a compatible pair when one exists. Usually only two aggregations run in total. If either segment ends up empty, both are returned empty.
- The booking contract is in `docs/api/round-trip-booking-contract.md`, and the types are in `flight-booking-integration.ts`.

### FLT-15 (price filter and sorting): implemented
- Optional `minPrice`/`maxPrice` (inclusive, per passenger, whole minor units), `sort` (`price` | `duration` | `departureTime`) and `order` (`asc` | `desc`, requires `sort`). Cross-field errors come from `refinementErrors()` in the service.
- The price range is an extra condition on the cabin `$filter`, next to the seat check, so only in-range cabins with enough seats are listed. `$addFields.sortValue` is the lowest listed fare (`$min: '$cabins.price'`) or `arrivalTime - departureTime` (UTC milliseconds). The `$facet` sorts by `{ sortValue, departureTime: 1, _id: 1 }` before `$skip`/`$limit`.
- Optional FLT-12(c) `cabinType`: an equality condition on `$$cabin.type` in the same cabin `$filter` (both segments of a round trip), echoed in `filters.cabinType`.
- Every segment search passes the same `refinements` through `runSegment`, so round trips filter and sort each segment independently. The pairing bounds are computed on the filtered sets.
- The one-way response (`OneWaySearchResponseDto`) echoes `criteria` and `filters`; the round-trip response echoes `filters` next to `criteria`. Segment pages keep the plain GEN-05 shape.

### FLT-17 (flight details): implemented
- `FlightDetailsService.getPublicFlight()` (`GET /api/flights/:id`, `FlightDetailsController`, registered **after** `FlightSearchController` so `/search` is never read as an ID) matches `_id` together with `bookableFlightFilter(now)`, then runs the same `publicFlightStages(now)` as search (`flight-availability.pipeline.ts`): active airline, expired-hold correction and per-cabin `availableSeats`. Search adds its seat and price cabin filter on top; details lists every cabin with `soldOut`.
- Airport names come from `AirportReferenceService.describeAirports()`, which shares the name resolution with `GET /api/airports`.

### ITN-26 (itinerary flight search)
- `FlightSearchService` is exported from `FlightsModule`. Call `search(query)` instead of querying flights directly.

## Open questions (not defined by the specification)
- **Maximum passengers per search:** none is enforced. Availability limits the results naturally.
- **Past dates:** rejected with `400` (team decision). The specification only says "validate the departure date".
- **Seat sufficiency:** at least one cabin must seat the whole party, and only those cabins are listed (team decision). A booking uses one cabin.
- **Passenger types (FLT-12(b)):** `passengers` counts seat-taking passengers (adults and children); infants occupy no seat and are not counted (team decision, no API change). The type, fare and ratio rules are in `passenger-type.ts`; see `flight-passenger-types.md`.
