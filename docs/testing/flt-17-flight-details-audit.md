# FLT-17 Flight Details Audit

**Official requirement:** Public flight details show airline, flight number, airports, local departure and arrival times, duration, cabin category/price/seats/baggage allowance, and cancellation policy.

## Evidence

- `backend/src/modules/flights/flight-details.service.ts` composes seeded airport and airline data, airport-local times and zones, UTC duration, public cabin availability, and cancellation policy.
- Shared availability stages hide flights that are not effectively Scheduled or are operated by a deactivated airline. Hidden, missing, and malformed flight IDs all produce the same 404.
- `frontend/src/features/flights/flight-details-view.tsx` renders the requested fields and gives travelers a cabin-selection action when the page retains search context. Sold-out cabins remain visible without a booking action.
- `backend/src/modules/flights/flight-details.controller.ts` documents the public endpoint and response in Swagger.

## Verification

- `flight-details.service.spec.ts`: 1 suite, 16 tests passed.
- `flight-details.e2e-spec.ts`: 1 suite, 5 tests passed, including guest access and hidden-flight 404 behavior.
- `app/flights/[id]/page.test.tsx`: 1 file, 13 tests passed.
- Full verification previously passed on this implementation source: backend lint/build, 116 unit suites / 1,380 tests, 35 e2e suites / 503 tests; frontend lint/build and 81 test files / 535 tests.

## Outcome

FLT-17 is implemented and verified on local `develop`. No implementation gap found.
