# GEN-09: Report inappropriate content

## Requirement

Allow registered users to report posts, comments, reviews, or itineraries with a reason, at most once per user and content item.

## Revalidation finding

The application already exposes report actions for blog posts and comments, hotel reviews, and public itineraries. Backend routes require the `Registered User` role. Reasons are trimmed and constrained to 1–1,000 characters. Targets are validated for current visibility, and a compound unique index plus duplicate-key handling prevents one reporter from creating multiple reports for the same content item.

The audit found a target-visibility gap for comments: an existing comment document could be reported directly after its parent post became hidden, unpublished, or deleted. Such comments are no longer exposed by public comment reads.

## Change

Comment reports now verify that the referenced parent post is published, not deleted, and not hidden before creating the report. Invalid, missing, or non-public parent posts return `404`; a report is not persisted.

## Verification

- Backend report service tests: 34/34 passed.
- Backend full suite: 117 suites, 1,396 tests passed.
- Frontend report-focused tests: 4 files, 25 tests passed.
- Frontend full suite: 83 files, 566 tests passed.
- Backend and frontend lint passed.
- Backend build passed; frontend production build passed with `npx next build --webpack` (Turbopack worker port binding is unavailable in this environment).
- Manual browser QA scenarios QA-1434 and QA-1435 remain pending.

## Files changed

- `backend/src/modules/reports/reports.service.ts`
- `backend/src/modules/reports/reports.service.spec.ts`
- `docs/requirements-validation/wayora-requirements-validation.canvas.tsx`
- `docs/testing/gen-09-content-reporting-audit.md`
