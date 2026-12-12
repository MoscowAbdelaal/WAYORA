# GEN-14 information architecture and navigation

## Requirement

Provide logically grouped content, balanced navigation and page structure, and
intuitive ways to move backward or cancel without losing unrelated user data.

## Implementation evidence

- `frontend/src/lib/config/navigation.ts` defines the available navigation by
  role and groups public discovery, traveler, and staff destinations. It includes
  only routes that exist, and nested routes resolve to their parent navigation
  item.
- `frontend/src/components/layout/site-header.tsx` implements the shared
  responsive navigation. Its mobile menu is keyboard-operable, announces its
  expanded state, closes on Escape, outside click, and route change, and returns
  focus to the trigger when dismissed.
- `frontend/src/app/flights/[id]/page.tsx` and
  `frontend/src/app/hotels/[id]/page.tsx` preserve search criteria in query
  parameters and construct a return link to the prior results context.
- `frontend/src/lib/booking-draft.ts` preserves the flight booking draft across
  summary, passenger, and payment navigation in session storage. Hotel
  reservation retry state is also preserved for idempotent retries.
- Existing edit/cancel flows keep or restore their local draft when cancelled;
  navigation does not clear unrelated booking state.

## Verification

Revalidated on 2026-12-12. Focused frontend tests passed: 8 files and 62 tests
covering navigation, responsive header behavior, flight and hotel detail return
links, booking draft storage, booking summary, and search pages. The current
source snapshot's full frontend baseline passed lint and all 83 test files (567
tests). Its production build passed with `next build --webpack`; the default
Turbopack build could not launch its CSS worker in this environment (`Operation
not permitted`), as recorded in
`docs/testing/acc-19-cookie-storage-audit.md`.

## Assessment and limits

The requirement is implemented and covered by source-level and automated
behavior checks. This revalidation did not perform a moderated usability study
or a manual visual walkthrough of every route at every viewport size; those
remain open before treating the subjective usability aspects as fully verified.
No specific unmet information-architecture behavior was identified in the
repository review.
