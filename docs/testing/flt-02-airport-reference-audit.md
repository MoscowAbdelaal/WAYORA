# FLT-02 Airport Reference Data Audit

**Official requirement:** Setup provides a predefined read-only airport list containing IATA code, name, city, country, and IANA time zone. Flight creation and search accept only airports in that list.

## Evidence

- `backend/src/database/seeds/data/Airports.csv` is the source dataset, validated and upserted by `backend/src/database/seeds/reference-data.seeder.ts` with canonical city/country references and region-based IANA time zones.
- `backend/src/modules/flights/airports.controller.ts` exposes a public `GET /api/airports` only. `AirportReferenceService` resolves names from seeded city/country records and exposes no write operations.
- `backend/src/modules/flights/flights.service.ts` and `flight-search.service.ts` call `AirportReferenceService.requireAirports()` to reject unknown airport codes; malformed and unknown values return field-associated `400` errors, while unseeded/unavailable reference data returns `503`.
- `docs/architecture/airport-reference-integration.md` describes the read-only data and setup contract.

## Verification

- Airport reference service and seeder tests: 2 suites, 32 tests passed.
- Airport-list, flight-creation, and flight-search e2e tests: 3 suites, 81 tests passed. E2e includes absence of airport write routes and rejection of unknown codes.
- Current full-repository gates also passed on this source: backend lint/build, 116 unit suites / 1,380 tests, 35 e2e suites / 503 tests; frontend lint/build and 81 test files / 535 tests.

## Outcome

FLT-02 is implemented and verified. No implementation gap found in the current local `develop` code.
