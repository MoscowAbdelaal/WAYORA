# ACC-02 email verification

## Requirement

Registration sends a verification link using the configured frontend origin.
The link is single-use, expires, and email verification is enforced before
booking. The verification page must be usable while signed out or signed in.

## Implementation evidence

- `backend/src/modules/auth/auth.service.ts` creates a random verification token,
  persists only its SHA-256 digest with a 24-hour expiry, and constructs the
  link from `FRONTEND_URL` (local default `http://localhost:3000`).
- `backend/src/modules/auth/auth.controller.ts` exposes the public
  `GET /api/auth/verify-email` endpoint. The service only verifies an address
  once and rejects invalid, expired, or previously consumed tokens with the same
  safe message.
- `frontend/src/app/verify-email/page.tsx` maps the link query into a public
  verification view. The page is `noindex` and sets `no-referrer` metadata.
- `frontend/src/features/auth/verify-email-view.tsx` calls the existing API,
  removes the token from the visible browser URL, shows missing/success/
  unusable/temporary-failure states, offers retry for temporary failures, and
  refreshes an existing session after success. It does not display the token or
  the backend error body.
- `backend/src/common/filters/http-exception.filter.ts` redacts credential-like
  query values from error response paths so a rejected verification token is
  not echoed in the API error response.

## Automated evidence already collected

Before the request to leave testing to the user, the focused frontend tests
passed (4 files / 36 tests), the frontend full suite passed (85 files / 575
tests), frontend lint passed, and the Webpack production build generated the
`/verify-email` route. Backend focused unit tests passed (4 suites / 25 tests),
the auth HTTP e2e suite passed (12 tests), the full backend unit suite passed
(118 suites / 1,403 tests), and backend lint/build passed. The complete backend
e2e run was interrupted before a result was available; it is not counted as a
pass. No tests have been run after the user asked to take testing over.

## Remaining user verification

Moscow reported that the ACC-02 email-verification UI test passed on
2026-12-13 (recorded as QA-1436). The report did not include step-by-step
observations, so the seeded-browser booking gate and signed-in session refresh
are not separately confirmed here. The generated link uses the configured
`FRONTEND_URL`. The verification token expires after 24 hours; testing expiry
by waiting is not practical, so use the automated expiry/service checks or a
controlled test fixture.

## Outcome

The missing frontend link flow and error-path token echo have been addressed in
source. The owner-reported email-verification UI pass is recorded; ACC-02 stays
**partially verified** until the booking-gate and signed-in session-refresh
checks are confirmed.
