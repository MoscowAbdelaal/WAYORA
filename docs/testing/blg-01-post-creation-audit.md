# BLG-01 Post Creation Audit

## Requirement

Registered users can create posts with a required title/body, optional tags and images, save as Draft or Published, and have Published posts appear in author pages and public search.

## Finding

- The backend derives the author from the authenticated user, defaults status to Draft, accepts validated title/body/tags/status and optional uploaded images, and removes uploaded assets if post persistence fails.
- Published feed, author, tag and search paths filter out drafts and hidden/deleted posts. The author view exposes the authenticated user's drafts in My Posts separately from public posts.
- The frontend form requires title and body, exposes Draft/Published choices and tags, and presents server field-validation errors. Existing media handling uses the shared media service.

## Verification

- `backend/src/modules/blog/blog.service.spec.ts`: 77/77 passed.
- `frontend/src/features/blog/author-and-crud.test.tsx` and `frontend/src/features/blog/blog-feed-view.test.tsx`: 17/17 passed.
- Backend and frontend lint passed; backend build and frontend webpack production build passed.

## Outcome

BLG-01 is implemented and verified. Public feeds/search do not expose Draft posts.
