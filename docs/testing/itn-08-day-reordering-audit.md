# ITN-08 Day Reordering Audit

## Requirement

Users can move an itinerary day to a new position; day numbers, dates, and city groupings recalculate.

## Implementation reviewed

- The API accepts a day ID and one-based position, validates the range, and checks itinerary ownership.
- Reordering atomically maps the requested ID order back to the current stored day documents, preserving IDs and concurrent content edits. A stale day sequence returns conflict rather than overwriting another update.
- Serialized day numbers, dates, city groups, and itinerary-derived values come from the updated order. The editor provides accessible Move up/Move down controls.

## Verification

- `test/itinerary-reordering.node-test.cjs`: 26/26 passed, covering moves in each direction, persistence, stable content, derived dates and groupings, invalid positions/IDs, owner/auth checks, maximum-length trips, and concurrent changes.
- `frontend/src/features/itineraries/itinerary-editor-view.test.tsx`: 17/17 passed, including moving a day through the UI and refreshing the itinerary.
- Backend and frontend lint passed; backend build and frontend webpack production build passed.

## Outcome

ITN-08 is implemented and verified. No code gap was found.
