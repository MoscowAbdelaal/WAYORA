# ITN-07 Itinerary Day Deletion Audit

## Requirement

Users can delete a day after confirmation. Remaining days are renumbered, their dates update, and budget totals recalculate.

## Implementation reviewed

- The editor asks for explicit confirmation. The API DTO and service require `confirm: true`; the service also verifies ownership and that the selected day belongs to the itinerary.
- An atomic update removes the embedded day and its activities/budget entries while preserving the surviving days' IDs, notes, and order. Derived day numbers, dates, city groups, and budget totals are recalculated from the surviving data. Transport costs referencing removed days are filtered out.
- Repeated or concurrent deletion cannot remove a second day accidentally.

## Verification

- `src/itineraries/itinerary-day-deletion.integration.spec.ts`: 19/19 passed, including confirmation, owner checks, identity/order/date preservation, concurrent deletion, and new coverage that deleting a day removes its budget from itinerary and per-day totals.
- `frontend/src/features/itineraries/itinerary-editor-view.test.tsx`: 16/16 passed, including canceling the prompt and confirming before the delete API call.
- Backend and frontend lint passed; backend build and frontend webpack production build passed.

## Outcome

ITN-07 is implemented and verified. No code gap was found.
