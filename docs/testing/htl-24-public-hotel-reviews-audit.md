# HTL-24 Public Hotel Reviews Audit

## Requirement

Guests and registered users must be able to view a hotel's average rating, number of ratings, and reviews ordered newest first with pagination.

## Implementation reviewed and updated

- The public `GET /api/hotels/:id/reviews` endpoint returns the maintained average and review count plus a page of public reviews, newest first, with validated `page` and `limit` values. Empty hotels return a null average, zero count, and empty items.
- The hotel details page now loads the paginated endpoint through the shared API client and exposes Previous/Next controls, total/page counts, loading feedback, a no-reviews state, and a retry action for service failures. It keeps the initial hotel detail review preview visible while page one loads.

## Verification

- Backend `hotels.e2e-spec.ts`: 44 tests passed, including guest and registered-user access, empty reviews, newest-first sorting, pagination, and invalid query rejection.
- Frontend full test suite: 82 files and 542 tests passed, including the new API and review-page pagination tests.
- Backend and frontend lint passed.
- Backend build and frontend webpack production build passed.

## Outcome

HTL-24 is implemented and verified.
