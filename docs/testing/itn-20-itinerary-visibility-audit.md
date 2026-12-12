# ITN-20 Itinerary Visibility Audit

## Requirement

An owner can set an itinerary to Public or Private. Public itineraries are searchable and read-only to other users. A Private itinerary is removed from public access immediately.

## Finding and implementation

- The owner editor provides Public/Private controls and submits visibility changes through the existing authenticated itinerary update endpoint.
- Public search, detail, and clone operations require Public visibility. Other users cannot edit or delete another owner's itinerary.
- Added integration coverage that changes visibility through the owner API: publish a Private itinerary, verify search and detail access, then make it Private and verify removal from search, detail, and cloning.
- Added a frontend regression test for the owner publishing control.

## Verification

- `backend/src/itineraries/public-itinerary-discovery.integration.spec.ts`: 34/34 passed.
- `frontend/src/features/itineraries/itinerary-editor-view.test.tsx`: 26/26 passed.
- Backend and frontend lint passed; backend build and frontend webpack production build passed.

## Outcome

ITN-20 is implemented and verified. Privacy revocation is enforced by the server immediately after the owner changes the itinerary to Private.
