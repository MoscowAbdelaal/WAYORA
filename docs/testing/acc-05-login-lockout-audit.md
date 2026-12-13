# ACC-05 Login Lockout Audit

**Official requirement:** Lock the account for 15 minutes after five consecutive failed login attempts, show a lockout message, and reset the counter after a successful login.

## Evidence

- `backend/src/modules/auth/auth-session.service.ts` atomically increments failed attempts, stores a 15-minute `lockUntil` at the fifth failure, checks active lockouts before password verification, and clears both `failedLoginAttempts` and `lockUntil` after successful authentication.
- The endpoint returns HTTP 429 with a lockout message and lock-expiry timestamp.
- `frontend/src/app/login/page.tsx` maps HTTP 429 to a clear temporary lockout message.
- `backend/src/modules/auth/auth-session.service.spec.ts` covers the fifth failed attempt, the 15-minute duration, denying requests while locked, and resetting failed attempts on successful login.

## Verification

- Focused backend authentication session suite: 23 tests passed.
- Full backend unit/e2e suites, lint and build passed on the same local `develop` source during adjacent requirement verification; no source changes were needed for ACC-05.
- Full frontend lint passed; all 79 test files/520 tests passed; production build and TypeScript validation passed.

## Finding

The five-attempt threshold, lockout duration, user message, and successful-login reset are implemented and covered. No gap found.
