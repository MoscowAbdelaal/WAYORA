# ACC-08 Password Change Audit

**Official requirement:** Any authenticated user can change their password by entering the current password and a new password that meets the password rules.

## Evidence

- `backend/src/modules/auth/auth.controller.ts` protects `PATCH /api/auth/change-password` with access-token authentication, including forced-change sessions.
- `backend/src/modules/auth/dto/change-password.dto.ts` requires the current password and validates the new password as at least eight characters with a letter and digit.
- `backend/src/modules/auth/auth-session.service.ts` verifies the current password, stores a new salted hash, clears the forced-change flag, and revokes active sessions after success.
- `frontend/src/app/account/change-password/page.tsx` validates the new password and confirmation, submits only current/new passwords, signs out, and redirects to login after success. An incorrect current password is returned as 401 by the backend; the page now tells the user that their current password is incorrect instead of incorrectly saying the session expired.
- `backend/test/auth.e2e-spec.ts` covers authentication, forced-change access, DTO rejection, and cookie clearing. `auth-session.service.spec.ts` covers current-password verification, hashing, and session revocation.

## Verification

- Frontend page tests: 3 passed, covering local validation, incorrect current-password feedback, and successful change/sign-out/redirect.
- Focused backend authentication session suite: 23 tests passed.
- Full frontend lint passed; all 80 test files/526 tests passed; the production build and TypeScript validation passed.
- Full backend lint/build/unit/e2e gates passed on the same local `develop` source in the adjacent requirement branch; this branch changes only frontend behavior/tests and documentation.

## Finding

All roles use the authenticated password-change endpoint; successful changes end active sessions. No remaining ACC-08 gap found.
