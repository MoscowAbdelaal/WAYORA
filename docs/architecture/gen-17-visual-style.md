# GEN-17 visual style conventions and revalidation

## Requirement

Maintain consistent color, typography, spacing, alignment, menus, forms, buttons,
tables, and other shared visual elements throughout the application.

## Shared system evidence

- `frontend/src/app/globals.css` defines light and dark semantic tokens for
  background, foreground, surfaces, borders, muted copy, brand, accent, status
  colors, focus, radii, shadows, and motion. Tailwind's `@theme inline` maps the
  semantic values to reusable utility classes and maps legacy palette utilities
  into the Wayora palette.
- Self-hosted Onest and Bricolage Grotesque fonts are applied to body and
  headings in `frontend/src/app/layout.tsx`.
- Shared `Button`, `Card`, `TextField`, `SelectField`, `StatusBadge`, and
  `FeedbackMessage` components establish common control height, labels, focus,
  surface, border, radius, and status feedback conventions.
- The shared responsive header and layout shell provide consistent navigation
  and page alignment. Reduced-motion and visible-focus rules are defined
  globally.
- `docs/qa/bugs-found.csv` records prior visual fixes, including the forbidden
  page divider and cross-form field alignment. Automated tests cover the
  reusable page header and shared controls.

## Verification

Revalidated on 2026-12-12. Focused shared-layout and control regression tests
passed: 7 files, 21 tests. Frontend lint passed. The full frontend suite on the
same source snapshot passed: 83 files, 567 tests. The production build compiled
and generated all 27 static pages with `next build --webpack`. The default
Turbopack builder cannot start its CSS worker in this environment because port
binding is denied.

## Remaining review

`BUG-QA-013` reports that administrator dashboard selects were standardized to
the shared control style, but manual confirmation is still pending. This audit
did not visually compare every route, role, and viewport in a live browser.
Automated compilation and shared-component tests do not prove consistent
spacing or contrast on every integrated page. No specific code gap was found
during this source review.

## Outcome

**Partially verified.** A shared visual system and reusable components are in
place, and automated frontend checks pass. GEN-17 remains open for a fresh
all-route visual review and the recorded administrator form alignment retest.
