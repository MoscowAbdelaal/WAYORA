# ACC-07a Administrator Password Reset Audit

**Official requirement:** An administrator can set a registered user's or moderator's temporary password; the account must change it to a compliant password on its next login.

## Evidence

- `backend/src/modules/admin/admin-password-reset.controller.ts` exposes an administrator-only endpoint; `admin-password-reset.service.ts` rejects unsupported roles, hashes the temporary password, clears lockout state, and sets `mustChangePassword`.
- `backend/src/modules/admin/dto/admin-password-reset.dto.ts` enforces a minimum of eight characters, including a letter and a digit. The endpoint returns no password or hash.
- `backend/src/modules/auth/access-token.guard.ts` and the forced-password-change guard require the user to change a temporary password before accessing other protected operations.
- The admin dashboard previously had no UI for resetting existing accounts. `frontend/src/features/dashboard/admin-actions.tsx` now provides the reset action in the Accounts section, selects an account from server-provided options, confirms the operation without showing the password, and clears the password field after success. `frontend/src/lib/api/dashboard.ts` calls the existing endpoint.
- The dashboard is administrator-only; backend e2e tests reject missing and non-administrator sessions.

## Verification

- Focused dashboard and API tests: 73 tests passed; covers reset submission, confirmation privacy, result privacy, password clearing, and endpoint payload.
- Frontend lint passed; all 79 test files/523 tests passed; production build and TypeScript validation passed.
- Backend lint and build passed; all 116 unit suites/1,371 tests and 35 e2e suites/502 tests passed.

## Finding

The administrator can now perform the reset from the website. Backend authorization and password-change enforcement remain authoritative. No gap found.
