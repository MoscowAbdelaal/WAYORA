# ACC-06 Logout and Idle Expiry Audit

**Official requirement:** A logged-in user can log out; logout clears authentication cookies and revokes the refresh token on the server. A session expires and requires a new login after 30 minutes without an authenticated request.

## Evidence

- `backend/src/modules/auth/auth.controller.ts` reads the refresh cookie, calls the session logout service, then clears access and refresh cookies using their configured cookie options.
- `backend/src/modules/auth/auth-session.service.ts` hashes the supplied refresh token to revoke its matching live session. Access-token authentication and refresh both require `lastActivityAt` to be newer than the 30-minute idle cutoff; successful authenticated requests update the activity time.
- `backend/src/modules/auth/schemas/auth-session.schema.ts` persists session activity, expiry, and revocation state.
- `frontend/src/components/auth/auth-provider.tsx` clears client auth state after logout; `frontend/src/components/layout/site-header.tsx` navigates home on confirmed logout and reports an unconfirmed logout if the request fails.

## Verification

- Backend auth session/controller unit tests: 27 passed, including refresh-token hash revocation, cookie clearing, and idle cutoff checks.
- Backend auth e2e suite: 10 tests passed, including HTTP logout, 200 response, and clearing both cookies.
- Frontend site-header tests: 3 passed, including logout followed by navigation.
- Full backend and frontend lint/test/build gates passed on the same local `develop` source during adjacent requirement verification; this audit branch changed only test coverage and documentation.

## Finding

Logout revocation, cookie clearing, client-state clearing, and 30-minute idle expiry are implemented and covered. No gap found.
