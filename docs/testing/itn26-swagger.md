# ITN-26 manual Swagger scenarios

All scenarios are **PENDING manual execution**. Swagger: http://localhost:4000/api/docs when PORT=4000. Use disposable itineraries and existing seeded airports; do not change production reference records or team inventory.

## Setup

1. Login via POST /api/auth/login and verify the actual owner with GET /api/auth/me. Swagger uses cookies; repeat /api/auth/me after switching accounts.
2. GET /api/airports to identify actual iata_code and city_id records. Choose an origin outside the destination city, for example LHR if seeded. Do not match destinations by airport/city display names.
3. Create a disposable itinerary:

```json
{"title":"ITN-26 Swagger test","countries":["EG"],"startDate":"2030-12-05"}
```

4. Add three days via POST /api/itineraries/{id}/days, each with:

```json
{"cityId":"cairo","notes":"Flight search test"}
```

Use dates/city IDs valid in your environment. Future dates without available inventory should produce empty flight pages, not errors. Save the itinerary ID as SOURCE_ID. Use a registered/authorized hotel/flight test environment for nonempty results; do not create or modify flights without the appropriate provider permissions.

## Search scenarios

| Scenario | Exact request/query | Expected result | Manual status |
| --- | --- | --- | --- |
| One-way defaults | GET /api/itineraries/SOURCE_ID/flights?departureAirport=LHR&passengers=2 | 200; tripType one-way, departureDate 2030-12-05, returnDate null; destinationAirports exactly equal seeded airports with city_id=cairo; each eligible airport has its own result | PENDING |
| Round-trip defaults | Add tripType=round-trip | 200; returnDate 2030-12-07 (last day, not 2030-12-08); per-airport outbound/return pages follow shared compatibility rules | PENDING |
| Shared-service equivalence | GET /api/flights/search?departureAirport=LHR&arrivalAirport=<one returned code>&departureDate=2030-12-05&passengers=2; for round trips add tripType=round-trip&returnDate=2030-12-07 | With unchanged inventory, direct response equals that airport's results[].search | PENDING |
| Date override | departureAirport=LHR, passengers=2, tripType=round-trip, departureDate=2030-12-08, returnDate=2030-12-10 | 200; override dates preserved in wrapper and route criteria | PENDING |
| Pagination/refinements | Add page=1, limit=1, minPrice=0, maxPrice=100000, sort=price, order=asc | 200; existing filters/sort/page applied separately per destination; fares stay in platform minor units, without FX conversion | PENDING |
| One-day itinerary | Create a separate one-day Public/Private test itinerary and round-trip search | Return defaults to the same day; compatible round trips only, or empty paired pages | PENDING |
| No airport in city | Use an actual seeded city whose city_id has no airport record | 200, status unsupported-destination, reason no-airports-for-city, destinationAirports:[], results:[]; no guessed nearby airport | PENDING |
| Origin in destination set | Use an airport in the first city as departureAirport | Identical pair is not searched; other airports still searched. If it is the sole airport, unsupported-destination/no-distinct-destination-airport | PENDING |
| Unknown origin | departureAirport=ZZZ, passengers=2 (if ZZZ is not seeded) | 400, including for a city without airports | PENDING |
| Invalid criteria | passengers=0/-1/1.5, malformed date, past date, return date before outbound, returnDate on one-way, page=0 or limit=51, each separately | 400 on searchable destinations; shared validation rules retained | PENDING |
| No days/missing itinerary | Empty owned itinerary, then nonexistent valid ObjectId | 400 for no days; 404 for missing itinerary | PENDING |
| Guest/invalid session | Logout or use a separate private browser; execute valid search | 401 | PENDING |
| Different Private owner | Login B; confirm /api/auth/me differs from A; query A's Private SOURCE_ID | 404; Administrator has no ownership bypass | PENDING |
| Public access and revocation | As A publish source, search as authenticated B; then A makes source Private and B repeats | 200 while Public/author available, then 404 | PENDING |
| Read-only originals | Compare itinerary, source budgets and existing flight cabin prices/seats before/after | No mutation, booking or seat hold created | PENDING |

For unknown-field checks, an HTTP client can send arrivalAirport or cityId overrides to the itinerary endpoint; expect 400. They are intentionally absent from Swagger's query form. Never alter production reference data to simulate bad relationships or time zones: those cases are tested in isolated automation.

Record observed dates, destination IATA codes and actual statuses before approving any commit or PR.
