# HTL-12 Hotel Search Filters Audit

## Requirement

The workbook requires inclusive minimum and maximum nightly-price filters based on the cheapest qualifying room, minimum average rating from 1 to 5 with unrated hotels excluded, and sorting by price or rating.

## Implementation reviewed

- Price is calculated from the cheapest set of available rooms that can cover the requested guest count and room count; non-qualifying, blocked, deactivated, or reserved rooms do not affect the displayed search price.
- `minPrice` and `maxPrice` are inclusive whole-number amounts in the platform currency's minor units. The backend rejects negative, fractional, reversed, or otherwise invalid bounds.
- `minRating` accepts whole numbers from 1 to 5 and excludes unrated hotels when applied.
- Results sort by price or maintained average rating in ascending or descending order, with deterministic name and ID tie-breaks.
- Swagger documents accepted filter values and the price definition.

## Verification

- `hotel-search.service.spec.ts`: 9 tests passed, covering inclusive bounds, cheapest qualifying rooms, rating filtering, unrated hotels, both sort fields and directions, and invalid filters.
- `hotels.e2e-spec.ts`: 44 tests passed, including HTTP filter combinations, inclusive price bounds, descending price sort, rating filter/sort, and validation failures.

## Outcome

HTL-12 is implemented and verified. No code gap was found during this review.
