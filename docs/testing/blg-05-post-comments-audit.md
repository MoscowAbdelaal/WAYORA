# BLG-05 Post Comments Audit

## Requirement

Registered users can add a non-empty comment of at most 500 characters to a published post. Comments appear chronologically.

## Finding

- Backend route authentication and service checks restrict creation to registered users and published, available posts.
- Input validation accepts 1–500 trimmed characters and rejects blank or oversized content.
- Public comment retrieval orders comments chronologically. Creating/deleting a comment updates post counts with guarded database operations.
- The post detail UI provides the comment form to authenticated users and a sign-in prompt to guests.

## Verification

- `backend/src/modules/blog/blog.service.spec.ts`: 77/77 passed, including validation boundaries, private/draft rejection and ordering.
- `frontend/src/features/blog/blog-post-detail-view.test.tsx`: 11/11 passed.
- Backend and frontend lint passed; backend build and frontend webpack production build passed.

## Outcome

BLG-05 is implemented and verified.
