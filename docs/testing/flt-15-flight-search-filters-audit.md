# FLT-15 Flight Search Filters Audit

**Official requirement:** Guests and registered users can filter flight results by inclusive minimum and maximum price while preserving search criteria, receive an error when minimum exceeds maximum, and sort by price, duration, or departure time.

## Evidence

- `backend/src/modules/flights/dto/search-flights-query.dto.ts` validates nonnegative integer fare bounds and supported sort fields/directions. `flight-search.service.ts` reports cross-field `minPrice > maxPrice` and requires sort when an order is provided.
- Filtering applies to eligible cabin fares before result grouping/sorting/pagination. Price sort uses the lowest listed eligible cabin price; duration uses UTC arrival minus departure; departure sort uses the UTC instant. Stable tie-breakers are departure time then flight ID.
- `frontend/src/features/flights/search-refinements.tsx` preserves search criteria, provides the supported sort choices, and converts platform-currency user input into API minor units.

## Verification

- `flight-search-filters.spec.ts`: 1 suite, 29 tests passed, including inclusive boundaries, invalid ranges, sort behavior, and pagination.
- `flight-search.e2e-spec.ts`: 1 suite, 42 tests passed, including validation and round-trip filters.
- `search-refinements.test.tsx` and `app/flights/search/page.test.tsx`: 2 files, 34 tests passed.
- Full verification previously passed on this implementation source: backend lint/build, 116 unit suites / 1,380 tests, 35 e2e suites / 503 tests; frontend lint/build and 81 test files / 535 tests.

## Outcome

FLT-15 is implemented and verified on local `develop`. No implementation gap found.
