# ITN-10 Itinerary Activities Audit

## Requirement

Users can add, edit, and delete activities on an itinerary day, with a name, description, optional local time, and optional cost.

## Implementation reviewed

- The activity service supports create, update, and delete within an owned itinerary day. Writes are atomic and preserve concurrent activities; invalid day/activity ownership is rejected.
- The DTO validates the required trimmed name, description length, optional `HH:mm` local time, optional nonnegative two-decimal cost, and seeded currency when a cost is supplied.
- The editor exposes forms and actions for activity CRUD. Added UI test coverage for creating an activity with a description and optional time.

## Verification

- `test/itinerary-activities.node-test.cjs`: 41/41 passed, covering CRUD, fields/validation, owner/auth enforcement, and write consistency.
- `frontend/src/features/itineraries/itinerary-editor-view.test.tsx`: 18/18 passed.
- Backend and frontend lint passed; backend build and frontend webpack production build passed.

## Outcome

ITN-10 is implemented and verified. No known gap remains.
