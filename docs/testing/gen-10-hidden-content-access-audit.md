# GEN-10: Hidden content access and moderation

## Requirement

Administrators can inspect open reports and hide or delete posts, comments, hotel reviews, and itineraries. Hidden content is accessible only to its author and administrators.

## Revalidation finding

Public reads already excluded hidden content. Authors could read their own hidden posts and itineraries, but there was no owner-only read for a hidden comment or review. Administrators could resolve a report but the dashboard only displayed report metadata, leaving no supported way to inspect the reported target before choosing an action.

## Change

- Added administrator-only `GET /api/admin/content/{type}/{id}` with explicit field projections for each supported content type.
- The report detail panel loads and displays that target before resolution; missing/deleted targets are reported as unavailable without hiding report metadata.
- Added owner-only reads for comments (`GET /api/comments/{id}`) and hotel reviews (`GET /api/hotels/reviews/mine/{reviewId}`). They include hidden records but match both the resource ID and authenticated owner ID.
- Existing owner-only post and itinerary reads continue to include hidden records. Public reads remain filtered.
- Updated the API contract and endpoint inventory.

## Verification

- Backend full suite: 118 suites, 1,401 tests passed.
- Focused backend suites: blog, admin moderation, and hotel services passed (106 tests total; hotel suite required local MongoMemoryServer port access). Controller metadata confirms admin-only access to content reads and moderation actions.
- Backend lint and build passed.
- Frontend full suite: 83 files, 567 tests passed.
- Frontend lint and production build passed using the Webpack builder.
- Manual browser verification of hidden-content owner/admin access is pending.

## Remaining semantics note

The existing direct itinerary “delete” operation sets the moderation hidden marker instead of removing the itinerary record, unlike comment/review deletion and post soft deletion. The requirement does not specify whether itinerary deletion must be hard or soft. This behavior is preserved and should be clarified before changing the lifecycle; the audit event and response still record the requested delete action.

## Files changed

- `backend/src/modules/admin/admin-content-moderation.controller.ts`
- `backend/src/modules/admin/admin-content-moderation.service.ts`
- `backend/src/modules/admin/admin-content-moderation.service.spec.ts`
- `backend/src/modules/blog/blog.controller.ts`
- `backend/src/modules/blog/blog.service.ts`
- `backend/src/modules/blog/blog.service.spec.ts`
- `backend/src/modules/hotels/hotels.controller.ts`
- `backend/src/modules/hotels/hotels.service.ts`
- `backend/src/modules/hotels/hotels.service.spec.ts`
- `frontend/src/features/dashboard/admin-records.tsx`
- `frontend/src/features/dashboard/dashboard.test.tsx`
- `frontend/src/lib/api/dashboard.ts`
- `frontend/src/lib/api/dashboard.test.ts`
- `docs/api/api-contracts.md`
- `docs/qa/api-endpoints.csv`
- `docs/requirements-validation/wayora-requirements-validation.canvas.tsx`
