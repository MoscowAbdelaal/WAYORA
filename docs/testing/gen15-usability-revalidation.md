# GEN-15 usability revalidation

## Requirement

The interface should be intuitive, easy to learn, clearly label actions and
fields, and keep common workflows efficient.

## Repository review

The existing [usability review](../usability-review.md) documents earlier
implemented improvements to onboarding copy and workflow guidance, flight
detail recovery links, shared button behavior, status labels, and cross-module
interaction patterns. The current frontend also has shared form controls,
responsive navigation, inline field feedback, loading states, and accessible
search and booking flows.

Automated frontend verification on local `develop` was rerun on 2026-12-12:

- Focused regression checks: 8 files, 62 tests passed for navigation, shared
  header behavior, flight/hotel detail recovery links, booking draft retention,
  and the related search/summary pages.
- `npm run lint` passed.
- `npm test`: 83 files, 567 tests passed on the final full-suite run. The first
  run had one intermittent dashboard test failure (`Reported test content`
  option not found); that test passed in isolation and the complete rerun passed.
- `npx next build --webpack`: production compilation and route generation passed
  on this same source snapshot. The default Turbopack build is blocked in this
  environment when its CSS worker tries to bind a port; this is recorded in the
  ACC-19 build audit.

The default `npm run build` (Turbopack) failed before compilation because its
CSS worker could not bind a port (`Operation not permitted`). The same source
built successfully with Next.js's Webpack builder.

## Remaining verification

The repository's QA tracker still has manual retests pending for usability-
related behavior:

- `BUG-QA-013`: alignment of text fields, selects, searchable pickers, and
  actions across the affected forms and administrator dashboard.
- `BUG-QA-081`: inline passenger baggage validation in the actual booking flow.
- `BUG-QA-084`: full-card hotel result navigation.
- `BUG-QA-085`: hotel guest-count and child-age selectors and room occupancy
  constraints.

Automated regressions exist for these fixes, but this review did not perform
the required seeded-browser walkthroughs. They cannot be marked as manually
passed based on source review or automated tests alone. No new code defect was
confirmed during this audit.

## Outcome

**Partially verified; manual usability walkthrough pending.** Existing evidence
supports the implemented improvements, and automated checks pass. GEN-15 is not
marked fully verified until the listed manual retests are completed and the
primary workflows receive a fresh end-to-end usability review.
