# ACC-04 Authentication Audit

**Official requirement:** Registered users, administrators, and moderators can log in with email/password and land on their role's home page. Failed credentials receive one generic message; suspended accounts receive a suspended-account message.

## Evidence

- `backend/src/modules/auth/auth-session.service.ts` normalizes email, verifies the password hash, uses the same 401 message for unknown email and wrong password, rejects suspended accounts with 403 `Account suspended`, and does not create a session on failure.
- `backend/src/modules/auth/auth-session.service.spec.ts` covers generic invalid credentials, lockout behavior, and denial of suspended/deactivated accounts.
- `frontend/src/app/login/page.tsx` uses a generic invalid-credentials response and handles login failure without redirecting. It now distinguishes backend `Account suspended` from other 403 responses.
- Safe booking `returnTo` and allowlisted frontend `next` destinations are honored. Without a valid destination, registered users land on `/account` and administrators/moderators land on `/dashboard`, using the shared `getDefaultAuthenticatedPath` policy. Forced-password accounts always land on `/account/change-password`.
- `frontend/src/components/auth/route-access-boundary.tsx` uses the same role-home policy for already-authenticated guests visiting login or registration, avoiding inconsistent destinations between login and route guards.
- `frontend/src/app/login/page.test.tsx` covers safe return paths, unsafe next rejection, each role's default home, forced password changes, invalid credentials, and suspended-account messaging. `frontend/src/components/auth/route-access-boundary.test.tsx` covers role homes from guest-only routes and destination preservation.

## Verification

- Focused login and route-boundary tests: 22 passed.
- Focused backend authentication session tests: 23 passed.
- Full frontend lint passed; 79 test files/519 tests passed; production build and TypeScript validation passed.
- Full backend lint, build, 116 unit suites/1,371 tests, and 35 e2e suites/502 tests passed on the same local `develop` source during the adjacent requirement verification. No backend files changed for this ACC-04 branch.

## Outcome

The generic credential failure and suspended-account denial behavior are verified, including the user-visible suspended message. Role-specific landing now follows the existing shared route policy: registered users go to `/account`; administrators and moderators go to `/dashboard`. A safe booking `returnTo` or allowlisted frontend `next` takes precedence, and forced-password changes take precedence over both. This aligns login with the existing authenticated-route boundary and the ACC-04 role-home requirement.
