# BLG-03 My Posts List Audit

## Requirement

An authenticated user can list their own posts, including Draft posts, with title, status, date, like count, and comment count.

## Finding

- The backend `GET /api/blog/mine` route is registered-user protected and scopes results to the authenticated author's ID. It returns pagination and the required summary fields for drafts and published posts.
- The My Posts page labels drafts as private and only offers a public-post link for Published entries.

## Verification

- `backend/src/modules/blog/blog.service.spec.ts`: 77/77 passed, including owner scoping, Draft status, and like/comment counts.
- `frontend/src/features/blog/author-and-crud.test.tsx`: 6/6 passed.
- Backend and frontend lint passed; backend build and frontend webpack production build passed.

## Outcome

BLG-03 is implemented and verified.
