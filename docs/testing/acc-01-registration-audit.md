# ACC-01 Registration Audit

**Official requirement:** A guest can register with name, unique email, password, and mandatory terms/privacy consent. Passwords require at least eight characters, at least one letter, and at least one digit. Invalid email, duplicate email, invalid password, or missing consent must be rejected with an inline error.

## Evidence

- `backend/src/modules/auth/dto/register.dto.ts` validates nonblank names, email syntax, password length/content, and consent exactly equal to `true`.
- `backend/src/modules/auth/auth.service.ts` trims the name, normalizes email to lowercase, performs an early duplicate lookup, hashes passwords with the project scrypt helper, handles unique-index races as a duplicate-email conflict, and returns safe account fields only.
- `backend/src/modules/auth/auth.controller.ts` exposes public `POST /api/auth/register`, returns `201`, and documents validation, duplicate-email, and database-unavailable responses.
- `backend/src/main.ts` applies the shared strict validation pipe; `backend/src/common/validation/validation-error.util.ts` returns field-associated errors.
- `frontend/src/app/register/page.tsx` performs immediate inline checks, submits the consent flag, maps backend field errors, handles duplicate email, and directs successful registration to sign-in.
- The registration route has no authentication guard; guests can reach it.

## Verification

- Frontend registration page tests: valid submission/navigation, invalid email/password/missing consent, backend field-error mapping, and duplicate-email feedback.
- Backend `auth.service.spec.ts`: normalization and hashed password response safety, duplicate lookup and unique-index race, missing database, and DTO invalid-name/email/password/consent cases.
- Full backend unit suite passed: 116 suites, 1,371 tests; backend e2e suite passed: 35 suites, 502 tests. Backend lint and build passed.
- Full frontend lint passed; all 79 test files/518 tests passed; the Webpack production build and TypeScript validation passed.

## Finding

No implementation gap found in the official ACC-01 behavior. Registration does not expose password hashes, and validation is enforced by the backend independently of the frontend.
