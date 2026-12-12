# FLT-11 Flight Search Audit

**Official requirement:** Guests and registered users search by origin, destination, departure date at the origin, and passenger count. Results include Scheduled flights of active airlines with enough available cabin seats; users can select a flight and cabin or see no matches.

## Evidence

- `backend/src/modules/flights/flight-search.service.ts` resolves airport codes against seeded reference data, rejects identical/invalid routes and past local dates, and converts the departure airport's local day into a UTC range.
- `backend/src/modules/flights/flight-availability.pipeline.ts` filters to effectively Scheduled flights and active airlines, then computes availability from total seats less booked and active held seats. It omits cabins that cannot fit the requested passengers.
- The public controller allows guest access. The search response has a stable empty result shape when no flights match.
- `frontend/src/features/flights/flight-search-form.tsx`, `flight-search-results.tsx`, and `book-selection-button.tsx` provide the search, result cards and flight/cabin booking handoff.

## Verification

- `flight-search.service.spec.ts`: 1 suite, 20 tests passed, including local-day boundaries, inactive airlines, availability, and zero results.
- `flights.e2e-spec.ts`: 1 suite, 30 tests passed.
- `flight-search-form.test.tsx`, `search-refinements.test.tsx`, `app/flights/search/page.test.tsx`, and `book-selection-button.test.tsx`: 4 files, 45 tests passed.
- Full verification previously passed on this implementation source: backend lint/build, 116 unit suites / 1,380 tests, 35 e2e suites / 503 tests; frontend lint/build and 81 test files / 535 tests.

## Outcome

FLT-11 is implemented and verified on local `develop`. No implementation gap found.
