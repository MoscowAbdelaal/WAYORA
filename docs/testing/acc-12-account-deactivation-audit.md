# ACC-12 Account Deactivation Audit

**Official requirement:** A registered user may deactivate their own account after confirmation. Upcoming Confirmed bookings block deactivation. Deactivated users cannot log in; their posts and public itineraries are hidden, while their comments and reviews display as “Deleted user.”

## Evidence

- `backend/src/modules/users/account-deactivation.service.ts` requires explicit confirmation and the Registered User role, rejects non-active state transitions, checks upcoming Confirmed flight and hotel bookings, marks the account Deactivated, and revokes sessions.
- `backend/src/modules/auth/auth-session.service.ts` rejects login for deactivated accounts.
- `frontend/src/app/account/page.tsx` requires a confirmation dialog, clears auth state after a successful request, and preserves the signed-in state while showing backend errors if deactivation fails.
- `backend/src/itineraries/itineraries.service.ts` excludes deactivated authors from public itinerary discovery. `backend/src/modules/blog/blog.service.ts` now excludes their posts from feed, search, and direct public reads; retained comments are labelled `Deleted user`.
- `backend/src/modules/hotels/hotels.service.ts` resolves public review authors in a batch and labels deactivated authors `Deleted user`. Public hotel review DTOs do not expose reviewer or reservation IDs. The hotel detail page renders the public label.
- `docs/api/api-contracts.md` documents the deactivation response behavior and public author-label contract.

## Verification

- Focused backend suites: 3 suites, 99 tests passed.
- Focused frontend suites: 3 files, 19 tests passed.
- Full backend unit suite: 116 suites, 1,375 tests passed.
- Full backend e2e suite: 35 suites, 502 tests passed.
- Frontend lint passed; full frontend suite passed (81 files, 535 tests); webpack production build passed.
- Backend lint and Nest build passed.

## Outcome

ACC-12 is implemented and verified. Existing booking records remain unchanged; deactivation is blocked when upcoming Confirmed bookings exist. The retained public comment/review content does not reveal a deactivated person's display name.
