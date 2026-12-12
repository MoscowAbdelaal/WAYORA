# ITN-21 Public Itinerary Discovery Audit

## Requirement

Guests and registered users can search public itineraries by keyword (title, country, or city), duration, country, and city; view a public itinerary with author, days, activities, and budget; and registered users can make an independent private clone.

## Finding and implementation

- Public search combines validated filters, escapes keyword text as a literal search, derives duration/city criteria from itinerary days, and returns deterministic pagination.
- Public detail exposes author, day/activity content, and original amounts grouped by currency. It is read-only and excludes private booking/account data.
- Cloning is authenticated. The server creates a private independent itinerary graph with new IDs, copies days, activities, budgets and intercity transport, and derives attribution from the original author rather than client fields.
- Added a frontend regression test confirming a signed-in user can invoke clone and is routed to the newly created private itinerary.

## Verification

- `backend/src/itineraries/public-itinerary-discovery.integration.spec.ts`: 34/34 passed.
- `frontend/src/features/itineraries/public-itinerary-detail-view.test.tsx`: 2/2 passed.
- Backend and frontend lint passed; backend build and frontend webpack production build passed.

## Outcome

ITN-21 is implemented and verified. Public source itineraries remain read-only; clones are private and independent.
