# BLG-12 Public Author Page Audit

## Requirement

Guests and registered users can view a public author page showing the author's name, join date, published posts, and public itineraries.

## Finding

- Backend profile lookup returns only public author fields: ID, display name, and account creation date.
- Post and itinerary lists are independently paginated and filtered to Published and Public content, respectively; hidden and deleted records are omitted.
- The frontend displays the author's name/join date and links to their published posts and public itinerary pages.
- Added backend regression coverage for the profile response fields and public post/itinerary filters.

## Verification

- `backend/src/modules/blog/blog.service.spec.ts`: 78/78 passed.
- `frontend/src/features/blog/author-and-crud.test.tsx`: 6/6 passed.
- Backend and frontend lint passed; backend build and frontend webpack production build passed.

## Outcome

BLG-12 is implemented and verified.
