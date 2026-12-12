# ITN-16 Transport Costs Audit

## Requirement

An itinerary owner can add, edit, and delete a transport cost with a mode, origin and destination city, amount, currency, and itinerary day.

## Finding and implementation

- The backend provides owner-scoped create, read, update, and delete operations. It validates canonical city IDs, that the selected day belongs to the itinerary, supported currencies, and non-negative amounts with at most two decimal places. Transport costs are included in the itinerary budget calculations.
- The owner editor already supported editing transport costs and had backend coverage for all CRUD operations, but lacked direct UI regression coverage for adding and deleting them.
- Added frontend tests for creating an intercity cost with canonical cities, day, amount and currency, and removing a cost after confirmation.

## Verification

- `backend/test/transport-costs.node-test.cjs`: 44/44 passed.
- `frontend/src/features/itineraries/itinerary-editor-view.test.tsx`: 25/25 passed.
- Backend and frontend lint passed; backend build and frontend webpack production build passed.

## Outcome

ITN-16 is implemented and verified. The user-facing editor supports transport-cost add, edit, and delete, while the backend enforces ownership and data integrity.
