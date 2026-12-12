# ACC-19 authentication cookie and storage audit

## Requirement

Authentication tokens and user credentials must not be stored in JavaScript-accessible browser storage. Access and refresh tokens use `httpOnly`, `Secure`, `SameSite` cookies, and the frontend obtains its current user from `/auth/me`.

## Findings

- Backend login/refresh set access and refresh tokens only through `Set-Cookie`; controller responses exclude token values. Logout and password changes clear the cookies and revoke sessions.
- Cookie options set `httpOnly: true`, `sameSite: 'strict'`, and `path: '/api'`. `Secure` is enabled when `NODE_ENV=production`; it is omitted only for local plain-HTTP development so browser cookie sessions work there. Production deployment must use HTTPS and `NODE_ENV=production`.
- Frontend `AuthProvider` restores identity through `GET /api/auth/me`; the shared API client uses `credentials: 'include'`. Auth helpers and session state do not write tokens or passwords to `localStorage` or `sessionStorage`.
- The browser storage references found outside auth state are theme preference and booking workflow drafts; neither is used for authentication tokens or account passwords.

## Verification

- Backend cookie/session regression tests cover production and development cookie flags, `/auth/me`, token-free responses, refresh, and logout.
- Frontend auth regression tests cover `/auth/me` session restoration and absence of browser-storage writes; the shared API client test verifies credentialed requests.
- Focused results: backend auth/session/controller tests passed (2 suites / 28 tests), auth e2e passed (1 suite / 10 tests), and frontend auth/client tests passed (2 files / 6 tests).
- Backend lint/build passed; the full backend suites passed on the same source base (116 unit suites / 1,382 tests; 35 e2e suites / 505 tests). Frontend lint passed; the full suite passed (81 files / 538 tests) and the production build passed. One initial full frontend run had a transient unrelated dashboard test failure; the rerun passed all 538 tests.
- A live HTTPS production deployment was not exercised.

## Outcome

Implemented and verified for the supported deployment configuration. Plain-HTTP local development intentionally omits the `Secure` flag; production must use HTTPS with production mode enabled.
