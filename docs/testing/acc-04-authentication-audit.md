# ACC-04 Authentication Audit

**Official requirement:** Registered users, administrators, and moderators can log in with email/password and land on their role's home page. Failed credentials receive one generic message; suspended accounts receive a suspended-account message.

## Evidence

- `backend/src/modules/auth/auth-session.service.ts` normalizes email, verifies the password hash, uses the same 401 message for unknown email and wrong password, rejects suspended accounts with 403 `Account suspended`, and does not create a session on failure.
- `backend/src/modules/auth/auth-session.service.spec.ts` covers generic invalid credentials, lockout behavior, and denial of suspended/deactivated accounts.
- `frontend/src/app/login/page.tsx` uses a generic invalid-credentials response and handles login failure without redirecting. It now distinguishes backend `Account suspended` from other 403 responses.
- Safe `returnTo` and frontend `next` destinations are honored; forced-password accounts are redirected to `/account/change-password`.
- `frontend/src/app/login/page.test.tsx` covers safe return paths, unsafe next rejection, role cases, forced password changes, invalid credentials, and suspended-account messaging.

## Verification

- Focused login tests: 9 passed.
- Focused backend authentication session tests: 23 passed.
- Full frontend lint passed; 79 test files/519 tests passed; production build and TypeScript validation passed.
- Full backend lint, build, 116 unit suites/1,371 tests, and 35 e2e suites/502 tests passed on the same local `develop` source during the adjacent requirement verification. No backend files changed for this ACC-04 branch.

## Outcome and open decision

The generic credential failure and suspended-account denial behavior are verified, including the user-visible suspended message. The remaining role-home behavior is **conditional**: the workbook requires a role-specific landing page, while prior explicit frontend instructions set `/` as the default after login when there is no safe `next` or `returnTo`. Existing login-page tests assert `/` for both registered users and staff; the shared authenticated-route boundary instead defines `/account` for registered users and `/dashboard` for staff. A decision is required before changing this redirect behavior.
