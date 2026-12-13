# FLT-03 Flight Creation Audit

**Official requirement:** Airline moderators create flights with seeded airports and airport-local date-times stored as UTC. Creation rejects identical airports, non-positive UTC duration, past departure, and duplicate flight numbers for an airline on a departure-local date.

## Evidence

- `backend/src/modules/flights/flights.controller.ts` restricts flight creation to an airline moderator; `FlightsService.resolveOwnAirline()` uses the persisted provider assignment and rejects inactive airlines.
- `backend/src/modules/flights/flights.service.ts` resolves both airports through FLT-02 reference data, converts each local time using its airport's IANA zone, compares chronology as UTC instants, checks departure against the injected clock, and persists UTC instants plus the departure airport's local date.
- `backend/src/modules/flights/airport-time.ts` validates local date-time shape/calendar validity and rejects nonexistent or ambiguous daylight-saving wall times rather than guessing.
- The flight schema's unique index prevents duplicate `{ airlineId, flightNumber, departureLocalDate }` records; duplicate key races map to HTTP 409.
- `docs/architecture/flight-creation-integration.md` documents stored fields and duplicate/date semantics.

## Verification

- `flights.service.spec.ts` and `flight-local-times.spec.ts`: 2 suites, 30 tests passed.
- `flights.e2e-spec.ts`: 1 suite, 30 tests passed.
- Current full-repository gates passed on this source: backend lint/build, 116 unit suites / 1,380 tests, 35 e2e suites / 503 tests; frontend lint/build and 81 test files / 535 tests.

## Outcome

FLT-03 is implemented and verified. No implementation gap found in the current local `develop` code.
