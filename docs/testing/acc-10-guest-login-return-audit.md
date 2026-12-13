# ACC-10 Guest Login Return Audit

**Official requirement:** Guests attempting to book, review, or post are sent to login and can return to the original route/action context after authentication.

## Evidence

- `frontend/src/components/auth/protected-route.tsx` sends guests to `/login`, preserving the current path and query. Existing booking-resume routes use the backend-validated `returnTo` parameter; other routes use `next`.
- `frontend/src/components/auth/route-access-boundary.tsx` enforces login for protected routes and preserves the route/query. It retains the existing booking-specific `returnTo` handoff.
- Flight selection and hotel reservation preserve their parameters through login. Blog post/comment/report links return to the relevant post, comments anchor, or public content page. After login, the user retries the action; login itself does not execute the protected operation.
- `frontend/src/lib/config/route-access.ts` allowlists concrete frontend paths and rejects external, protocol-relative, API, encoded-separator, control-character, and unknown routes before navigation.
- `backend/src/modules/auth/return-to.util.ts` validates booking `returnTo` against application route prefixes and rejects open redirects. `AuthSessionService` only returns the route after successful credential validation. Booking, review, and post endpoints retain their own backend guards.
- `docs/architecture/guest-login-return-flow.md` now describes the current frontend and backend integration; its former statement that the frontend routes were absent was stale.

## Verification

- Frontend route policy, route boundary, flight selection, hotel booking, blog feed/detail, itinerary create, and report CTA tests: 8 files, 83 tests passed.
- Backend auth session tests: 23 passed, including successful return route validation, external URL rejection before authentication/session creation, and no action/session after failed credentials.
- Backend auth e2e: 10 passed.
- Full frontend lint, 81 files/531 tests, and webpack production build passed on the same develop source. Full backend lint/build, 116 unit suites/1,371 tests, and 35 e2e suites/502 tests passed during ACC-09 verification immediately before this docs-only requirement branch.

## Outcome and boundary

ACC-10 is implemented and verified. Return behavior restores the route and its relevant booking or content context; the user retries the protected action after sign-in. The login request never executes a pending booking/review/post action. No open redirect path was found in the frontend or backend handoff.
