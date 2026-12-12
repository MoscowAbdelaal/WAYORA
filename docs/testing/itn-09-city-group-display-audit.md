# ITN-09 City Group Display Audit

## Requirement

Each day must have a city. Consecutive days in the same city are displayed as a group with a day count and budget subtotal.

## Finding and implementation

- The backend already requires each day to reference a canonical city and derives consecutive city visits, keeping nonconsecutive return visits separate. Group output includes day count/range, dates, and exact budget subtotals grouped by currency.
- The frontend previously consumed the group data for related searches but did not show city groups or their subtotals. Added a shared City visits section to owner and public itinerary details. It displays group dates and day range/count, all currency subtotals, and a clear note when activity costs leave the subtotal incomplete. Empty itineraries omit the section.
- Extended the frontend response type for backend group subtotal/status fields.

## Verification

- `test/itinerary-city-grouping.node-test.cjs`: 15/15 passed, including consecutive grouping, return visits, required city references, recalculation after edits/deletes/reordering, and API subtotals.
- `src/itineraries/budget-calculator.service.spec.ts`: 6/6 passed.
- Frontend city-group, itinerary-editor, and public-detail tests: 20/20 passed.
- Backend/frontend lint passed; backend build and frontend webpack production build passed.

## Outcome

ITN-09 is implemented and verified. No known gap remains.
