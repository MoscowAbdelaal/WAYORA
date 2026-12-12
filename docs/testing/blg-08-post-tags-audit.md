# BLG-08 Post Tags Audit

## Requirement

Authors can add up to five tags of at most 30 characters per post, edit them later, search posts by tag, and navigate through clickable tags.

## Finding

- Backend create/update validation trims and normalizes tags, enforces a maximum of five unique non-empty tags, and caps each tag at 30 characters.
- Public tag lookup is exact and case-insensitive and returns only published, non-deleted posts.
- Post forms support tag entry, and post cards/detail provide links to the matching tag page.

## Verification

- `backend/src/modules/blog/blog.service.spec.ts`: 77/77 passed, including over-limit, duplicate, blank, and oversized tags plus tag filtering.
- `frontend/src/features/blog/author-and-crud.test.tsx`, `tag-posts-view.test.tsx`, and `blog-feed-view.test.tsx`: 18/18 passed.
- Backend and frontend lint passed; backend build and frontend webpack production build passed.

## Outcome

BLG-08 is implemented and verified.
