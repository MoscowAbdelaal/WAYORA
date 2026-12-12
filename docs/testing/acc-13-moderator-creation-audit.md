# ACC-13 Moderator Account Creation Audit

**Official requirement:** An administrator creates a hotel or airline moderator account with a name, email, role, exactly one provider association, and an administrator-set temporary password. The moderator must change that password on first login.

## Evidence

- `backend/src/modules/admin/admin-moderators.controller.ts` exposes `POST /api/admin/moderators` behind the Administrator role guard and documents the success and validation responses in Swagger. The response example now matches the safe fields actually returned.
- `backend/src/modules/admin/dto/create-moderator.dto.ts` validates name, email, moderator role, MongoDB provider ID, and temporary password requirements.
- `backend/src/modules/admin/admin-moderators.service.ts` checks the selected airline or hotel exists before creating the account. The role determines the provider collection; the single `assignedProviderId` field cannot represent two simultaneous assignments. The service normalizes email, hashes the temporary password with salted scrypt, sets `mustChangePassword: true`, and returns no password or hash.
- `backend/src/modules/auth/access-token.guard.ts` allows forced-change sessions only on the password-change path. The existing password-change flow clears `mustChangePassword` after a successful update.
- `frontend/src/features/dashboard/admin-actions.tsx` provides the administrator form and uses a confirmation/result that excludes the temporary password. The field is cleared after success. Invitation email is attempted only if SMTP is configured; delivery errors are reported by the email service without converting a successful account creation into a failed response.
- The source requirement was checked in the official workbook at `Mandatory`, ACC-13.

## Verification

- Backend moderator service and DTO tests: 2 suites, 18 tests passed.
- Backend moderator endpoint e2e tests: 1 suite, 8 tests passed, covering administrator access, unauthorized roles, and invalid input.
- Frontend administrator dashboard suite: 1 file, 56 tests passed, including moderator creation and temporary-password handling.
- The full backend and frontend lint/build/test gates passed on this `develop` base during ACC-12 revalidation; this ACC-13 audit changes only the Swagger example and tracking documentation.

## Outcome

ACC-13 is implemented and verified. No functional implementation gap was found.
