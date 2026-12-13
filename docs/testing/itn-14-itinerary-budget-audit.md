# ITN-14 Itinerary Budget Audit

## Requirement

Users can add, edit, and remove non-negative day budget entries for Food, Accommodation, In-city Transport, and Activities in a selected currency. The itinerary must show totals by category and by day, including activity costs and intercity transport.

## Finding and implementation

- Backend services provide owner-scoped CRUD, validate the four categories, non-negative two-decimal values and currencies from seeded reference data, and store exact decimal amounts.
- The budget calculator derives source-currency totals from manual entries, activity costs, intercity transport, and linked bookings. It returns category and per-day breakdowns without mixing currencies.
- The UI already supported budget-entry add/edit/remove and showed overall and daily currency totals. It omitted the category breakdown, so the summary now displays each currency total, category amounts, and intercity transport both at itinerary level and within expanded daily totals.
- Added editor tests for adding/removing entries and displaying category/day totals.

## Verification

- `src/itineraries/itinerary-budget.integration.spec.ts`, `src/itineraries/budget-calculator.service.spec.ts`, and `src/itineraries/itinerary-bookings.integration.spec.ts`: 65/65 passed.
- `frontend/src/features/itineraries/itinerary-editor-view.test.tsx`: 23/23 passed.
- Backend and frontend lint passed; backend build and frontend webpack production build passed.

## Outcome

ITN-14 is implemented and verified. The missing category breakdown is now visible in the owner itinerary editor.
