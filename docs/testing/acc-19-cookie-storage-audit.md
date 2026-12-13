# ACC-19 authentication cookie and storage audit

## Requirement

Authentication tokens and user credentials must not be stored in JavaScript-accessible browser storage. Access and refresh tokens use `httpOnly`, `Secure`, `SameSite` cookies, and the frontend obtains its current user from `/auth/me`.

## Findings

- Backend login/refresh set access and refresh tokens only through `Set-Cookie`; controller responses exclude token values. Logout and password changes clear the cookies and revoke sessions.
- Cookie options set `httpOnly: true`, `sameSite: 'strict'`, and `path: '/api'`. `Secure` is enabled when `NODE_ENV=production`; it is omitted only for local plain-HTTP development so browser cookie sessions work there. Production deployment must use HTTPS and `NODE_ENV=production`.
- Frontend `AuthProvider` restores identity through `GET /api/auth/me`; the shared API client uses `credentials: 'include'`. Auth helpers and session state do not write tokens or passwords to `localStorage` or `sessionStorage`.
- The browser storage references found outside auth state are theme preference and booking workflow drafts; neither is used for authentication tokens or account passwords.

## Verification

- Revalidated on 2026-12-12. Backend auth session/controller tests passed (2 suites / 28 tests); auth HTTP e2e passed (1 suite / 10 tests), including cookie flags, token-free login response, `/auth/me`, refresh rotation, and logout cookie clearing.
- Frontend auth/client/route-boundary tests passed (3 files / 16 tests), including no local/session storage writes for auth helpers and credentialed API requests. Frontend lint passed.
- Backend lint and build passed. Frontend production build passed with `next build --webpack`. The default Turbopack build was attempted twice and failed while spawning its CSS worker (`Operation not permitted`); it did not report a source compilation error. This is an environment limitation specific to that worker launch.
- Earlier full-suite results on the same implementation snapshot: backend 118 unit suites / 1,401 tests and 35 e2e suites / 513 tests; frontend 83 files / 567 tests. The prior full frontend lint/build passed using the project build setup available at that time.
- The audit confirms configuration and test behavior, not an actual production HTTPS deployment. Production must run with `NODE_ENV=production` behind HTTPS for browsers to accept the `Secure` cookies.

## Outcome

Implemented and verified for the supported deployment configuration. Plain-HTTP local development intentionally omits the `Secure` flag; production must use HTTPS with production mode enabled. No source changes were needed during this revalidation.
