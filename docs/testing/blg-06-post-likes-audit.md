# BLG-06 Post Likes Audit

## Requirement

Registered users can like a post once, remove their like, and see the current count.

## Finding

- The backend uses a unique user/post like record. Repeated requests and concurrent duplicate-key outcomes do not increment the post count again.
- Unlike removes the user's record and decrements the count only when a record was actually removed.
- The post detail UI displays the count, updates optimistically, and restores the prior state with a user-facing error if the request fails. Guests receive a sign-in prompt.

## Verification

- `backend/src/modules/blog/blog.service.spec.ts`: 77/77 passed, including repeat, concurrency, unlike, and count behavior.
- `frontend/src/features/blog/blog-post-detail-view.test.tsx`: 11/11 passed.
- Backend and frontend lint passed; backend build and frontend webpack production build passed.

## Outcome

BLG-06 is implemented and verified.
