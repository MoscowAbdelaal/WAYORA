# BLG-07 Comment Ownership Audit

## Requirement

Users can edit and delete their own comments.

## Finding

- Backend comment mutations include the authenticated user ID in their database selector. Invalid, missing, and other-user comments are not editable or deletable.
- Comment deletion decrements the parent post's count only after deleting an owned comment and restores the comment if the count update fails.
- The post detail UI exposes edit/delete actions only to the comment owner; deletion requires confirmation.

## Verification

- `backend/src/modules/blog/blog.service.spec.ts`: 77/77 passed, including foreign ownership and rollback cases.
- `frontend/src/features/blog/blog-post-detail-view.test.tsx`: 11/11 passed.
- Backend and frontend lint passed; backend build and frontend webpack production build passed.

## Outcome

BLG-07 is implemented and verified.
