# BLG-10 Blog Image Audit

## Requirement

An author can attach images to a post using the shared GEN-08 media-upload behavior and remove them later.

## Finding

- Blog image uploads use the shared `MediaUploadService` and persist returned asset IDs/URLs on the owned post.
- Backend checks post ownership, requires files, enforces the five-image limit, rejects removal of assets not attached to the selected post, and cleans up newly uploaded assets if persistence fails.
- The post form supports selecting and removing pending images; edit mode exposes removal of existing images through the API.

## Verification

- `backend/src/modules/blog/blog.service.spec.ts`: 77/77 passed, including upload delegation, limits, ownership, cleanup, and removal.
- `frontend/src/features/blog/author-and-crud.test.tsx` and `frontend/src/features/blog/edit-blog-post-view.test.tsx`: 7/7 passed.
- Backend and frontend lint passed; backend build and frontend webpack production build passed.

## Outcome

BLG-10 is implemented and verified. Shared media validation remains defined by GEN-08.
