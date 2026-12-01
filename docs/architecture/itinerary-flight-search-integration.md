# ITN-26 flight search from an itinerary

Scope: [issue #79](https://github.com/MoscowAbdelaal/WAYORA/issues/79), FLT-02 airport references, FLT-11/12 flight searches, FLT-15 refinements and ITN-05 itinerary days.

## API and access

GET /api/itineraries/:id/flights requires an authenticated account. Owned Private itineraries are accessible; an owner miss may fall back to the existing Public reader rules. Private non-owners, missing itineraries and unavailable Public authors return 404. No Administrator bypass is introduced. Guests/invalid cookies receive 401; forced-password sessions retain 403. Persistence/reference failures are propagated rather than bypassed through Public fallback. Responses use Cache-Control:no-store.

Required queries are departureAirport (canonical three-letter IATA code, case-insensitive) and passengers (integer >=1). tripType defaults to one-way; round-trip is supported. departureDate and returnDate are optional calendar-date overrides. Shared page/limit, returnPage/returnLimit, minPrice/maxPrice, sort and order parameters retain the existing flight search validation and meaning. The client cannot choose arrivalAirport or cityId on this route.

The DTO inherits the shared search fields; departureDate alone is made optional and arrivalAirport is removed. Existing integer OpenAPI schemas remain intact. The endpoint accepts no body and does not mutate the itinerary, profile, prices, booking records or seat inventory.

## Destination resolution and defaults

1. Resolve the itinerary using existing owner/Public rules.
2. Validate the chosen origin with AirportReferenceService.requireAirport, including when the destination has no airport.
3. Require at least one itinerary day; an empty itinerary returns 400 with instructions to add a city/day.
4. Use the first stored day's resolved canonical city.city_id to query airports by exact city_id, sorted by iata_code. Display names are not matching keys. Mismatched destination country references fail explicitly with 503.
5. Default departureDate to the itinerary start calendar date (UTC date convention already used for itinerary days). For a round trip, default returnDate to the final derived itinerary day's date, **not** the next day and not the end of the first city group. A one-day itinerary defaults to the same outbound/return calendar date; existing flight pairing still requires the return departure instant to follow outbound arrival.
6. Exclude identical origin/destination pairs from delegated searches, without hiding the full canonical destination set.

No matching airports returns 200 with status:unsupported-destination, reason:no-airports-for-city, destinationAirports:[] and results:[]. If the only matching airport is the origin, the reason is no-distinct-destination-airport. No nearby/fuzzy/name-based airport is guessed. Unsupported-destination responses describe an unsearchable route; they do not run flight inventory or cross-field search validation. DTO field validation, origin validation and the shared one-way return-parameter check still run. One-way returnDate, returnPage and returnLimit are rejected even when no destination can be searched. For searchable destinations, every existing shared flight validation is delegated unchanged.

## Search reuse and response shape

FlightSearchService.find accepts one airport pair, so the adapter calls it once per eligible destination and preserves each result unchanged:

```json
{
  "itineraryId": "<id>",
  "destinationCity": {"city_id":"cairo","name":"Cairo","country_code":"EG"},
  "departureAirport":"LHR",
  "tripType":"round-trip",
  "departureDate":"2030-12-05",
  "returnDate":"2030-12-07",
  "destinationAirports":["CAI","SPX"],
  "status":"searched",
  "reason":null,
  "results":[{"arrivalAirport":"CAI","search":"<unchanged FLT-12 response>"}]
}
```

Each destination entry has its own original pagination, counts, applied filters and (for round trips) outbound/return lists with compatibility metadata. Pagination/sorting are **per destination**, not a fabricated merged global ranking. Returns depart from the same destination airport as their associated outbound arrival, following FLT-12; cross-airport/open-jaw returns are not added. The example search string above is a placeholder for the documented real OneWaySearchResponseDto or RoundTripSearchResponseDto object.

Existing airport-local date interpretation, time-zone checks, past-date restrictions, flight status, airline availability, seat/hold capacity, price units, sort rules and round-trip chronological compatibility remain owned by the shared service. No duplicate query/availability algorithm is added to the itinerary adapter. A shared validation or reference error fails the request rather than silently omitting an airport result. Flights with no availability yield normal empty search pages; this differs from unsupported destinations with no eligible airport.

## Module wiring and verification

AppModule reuses the same configured FlightsModule instance for root and itinerary imports, retaining its booking cancellation, hold-release and notification providers. ConfigModule still initializes environment settings before model-registration factories run. This avoids duplicate flight controllers, inventory services and departure jobs under Nest's reference-based dynamic module identity. No existing flight service or booking integration logic is changed.

See [testing report](../testing/itn26-testing-report.md) and [manual Swagger scenarios](../testing/itn26-swagger.md). Tests use fresh local MongoDB databases and mocked session/current-time boundaries, not development/Atlas data. Manual acceptance and any commit/push/PR require separate user action/authorization.
