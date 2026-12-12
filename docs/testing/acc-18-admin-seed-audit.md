# ACC-18 administrator seeding audit

## Requirement

The official workbook requires administrator accounts to be created during setup through database seeding, with no administrator self-registration flow.

## Findings and implementation

- `backend/src/database/seeds/admin.seeder.ts` creates the configured initial administrator, normalizes its email, stores a salted `scrypt` password hash, and leaves an existing administrator unchanged on repeated runs. It stops if the configured email belongs to a non-administrator.
- `backend/src/database/seeds/seed.ts` invokes the setup seeder using `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and optional `ADMIN_NAME` from private environment configuration. The seeder does not log the password.
- Public `AuthService.register()` does not accept or copy a role from the request; the user schema defaults registrations to `RegisteredUser`. Tests now explicitly assert that role.
- `backend/.env.example` leaves the initial administrator email and password empty. A developer must provide private values in the untracked `backend/.env`; there are no usable committed admin credential defaults.
- Setup and QA documentation describe private configuration without publishing a fixed admin email.

## Verification

Focused tests:

- `cd backend && npm test -- --runInBand src/database/seeds/admin.seeder.spec.ts src/modules/auth/auth.service.spec.ts`
- `cd backend && npm run lint`
- `cd backend && npm run build`

These cover salted password hashing, idempotent seeding, refusal to reassign a non-admin account, missing/blank seed credentials, safe registration response, and the registered-user role default.

Repository-wide verification on this source:

- Backend lint and build passed.
- Backend unit tests passed: 116 suites / 1,381 tests.
- Backend e2e tests passed: 35 suites / 505 tests.
- Frontend lint passed; tests passed: 81 files / 537 tests; Webpack production build passed. No frontend source was changed for ACC-18.

## Outcome

Implemented and verified. Initial administrator setup requires private environment credentials; public registration creates registered users only.
