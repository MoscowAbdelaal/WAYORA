# ITN-25 Itinerary Hotel Search Audit

## Requirement

A traveler can select an itinerary city group, enter guests and rooms, and view available hotels for dates derived from that group. Check-in is the group's first day and check-out is the day after its last day; the search reuses hotel availability rules.

## Finding

- The UI selects a group by its first day, accepts guest/room counts, displays the derived dates, and submits the selector and counts. It displays available results and links to hotel details carrying the derived stay dates and traveler counts.
- The backend derives city and dates from the itinerary group; client-supplied city/dates are not accepted. It enforces ownership for private itineraries and reuses hotel room/provider status, date coverage, blocked-night, and reservation-conflict rules.
- Invalid counts, middle-day or foreign-group selectors, missing/invalid references, unavailable inventory, authentication and authorization are covered by integration tests.

## Verification

- `backend/src/itineraries/itinerary-hotel-search.integration.spec.ts`: 30/30 passed.
- `frontend/src/features/itineraries/itinerary-editor-view.test.tsx` and `frontend/src/lib/api/itineraries.test.ts`: 33/33 passed.
- Backend and frontend lint passed; backend build and frontend webpack production build passed.

## Outcome and limits

ITN-25 is implemented and verified against deterministic test inventory. No live provider inventory or manual Swagger scenario was exercised in this review; existing manual guidance remains in `docs/testing/itn25-swagger.md`.
