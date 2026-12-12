# ITN-26 Itinerary Flight Search Audit

## Requirement

A registered user can search one-way or round-trip flights from a chosen origin airport to any airport in the first itinerary city's canonical airport set. Defaults use the itinerary start date and, for return, its final day. Search reuses FLT-11/FLT-12.

## Finding

- The UI requires an origin airport from the seeded airport list, supports one-way and round-trip, validates dates/passenger counts, and defaults dates from the itinerary.
- The frontend does not submit a destination. The backend resolves the itinerary's first-day city and canonical airports, delegates to the shared flight search service, and applies its route, availability, and pagination behavior.
- Integration coverage checks multiple airports for the canonical city, shared-service parity, one-way/round-trip date defaults, user date overrides, pagination, unsupported routes, authorization, airline/seat availability, and malformed reference data.

## Verification

- `backend/src/itineraries/itinerary-flight-search.integration.spec.ts`: 41/41 passed.
- `frontend/src/features/itineraries/itinerary-flight-search-panel.test.tsx` and `frontend/src/lib/api/itineraries.test.ts`: 11/11 passed.
- Backend and frontend lint passed; backend build and frontend webpack production build passed.
- The invalid-time-zone test deliberately exercises an error log and passes its expected failure assertion.

## Outcome and limits

ITN-26 is implemented and verified with deterministic data. A live airline-provider search and manual Swagger run were not performed in this review; existing manual scenarios are documented in `docs/testing/itn26-swagger.md`.
