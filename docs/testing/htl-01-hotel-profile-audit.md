# HTL-01 hotel profile audit

**Official requirement:** Administrators create hotel profiles. Hotel moderators
edit the profile for their assigned hotel, including name, address, canonical
city/country, description, photos, star classification, and amenities.

## Evidence reviewed

- `backend/src/modules/hotels/hotels.controller.ts` exposes administrator-only
  profile creation and moderator-only profile editing.
- `backend/src/modules/hotels/hotels.service.ts` validates canonical location
  references, validates and stores uploaded photos through the shared media
  service, and maps persisted profile fields into responses.
- `backend/test/hotels.e2e-spec.ts` verifies successful administrator creation
  and persisted profile reads, required/invalid fields, canonical city/country
  matching, photo validation, and authentication/role restrictions. Its update
  cases verify an assigned moderator's profile edit and replacement photo,
  rejection of cross-hotel and wrong-role edits, and invalid ownership/location
  cases.
- `frontend/src/features/hotels/hotel-manager.tsx` provides the profile edit
  form with city/country pickers, star classification, amenities, photo upload,
  and field-level feedback.

## Verification

- Backend hotel HTTP integration: `npm run test:e2e -- --runInBand
  --runTestsByPath test/hotels.e2e-spec.ts` — 1 suite, 36 tests passed.
- Frontend manager: `npm test -- src/features/hotels/hotel-manager.test.tsx` —
  1 file, 4 tests passed.

## Outcome

**Implemented and verified.** Profile creation, editing, validation, persisted
fields, and authorization are covered by the current backend and frontend
tests. No implementation gap was identified for HTL-01.
