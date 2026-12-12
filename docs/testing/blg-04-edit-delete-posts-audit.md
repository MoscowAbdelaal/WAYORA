# BLG-04 Post Edit and Delete Audit

## Requirement

An author can edit and delete their own posts.

## Finding

- Backend lookup and mutation paths scope posts to the authenticated author and return unavailable for malformed, missing, deleted, or other-author post IDs.
- Owned posts can be edited. Deletion is soft so associated data remains available for lifecycle handling.
- The My Posts UI exposes edit/delete for owned posts and requires confirmation before deletion.

## Verification

- `backend/src/modules/blog/blog.service.spec.ts`: 77/77 passed, including invalid/foreign ownership cases and soft deletion.
- `frontend/src/features/blog/author-and-crud.test.tsx` and `frontend/src/features/blog/edit-blog-post-view.test.tsx`: 7/7 passed.
- Backend and frontend lint passed; backend build and frontend webpack production build passed.

## Outcome

BLG-04 is implemented and verified.
