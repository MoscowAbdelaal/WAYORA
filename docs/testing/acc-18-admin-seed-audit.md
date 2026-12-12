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

Revalidation on current `develop` (2026-12-12):

- `admin.seeder.spec.ts` and `auth.service.spec.ts`: 2 suites / 18 tests passed.
- Backend lint and build passed.
- Full backend unit suite on the same source snapshot: 118 suites / 1,401 tests passed.
- Full frontend suite on the same source snapshot: 83 files / 567 tests passed; frontend lint and Webpack production build passed. No frontend source changed for ACC-18.

The focused tests cover salted password hashing, idempotent seeding, refusal to reassign a non-admin account, missing/blank seed credentials, safe registration response, and the registered-user role default.

Historical commands used for focused verification:

- `cd backend && npm test -- --runInBand src/database/seeds/admin.seeder.spec.ts src/modules/auth/auth.service.spec.ts`
- `cd backend && npm run lint`
- `cd backend && npm run build`

## Outcome

Implemented and verified. Initial administrator setup requires private environment credentials; public registration creates registered users only.
