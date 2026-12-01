# WAYORA Seed Data and QA

This directory contains generated sample data and the manual/API QA checklist. All sample people are fictional. The database seed is guarded and never falls back to `MONGODB_URI`.

## Safe local setup

1. Start a local MongoDB instance or create a dedicated Atlas database named `wayora_seed` or `wayora_dev`. Do not use the shared `wayora` database, a teammate's database, or production.
2. Copy `backend/.env.example` to the untracked `backend/.env` if needed. Set `MONGODB_URI_SEED` to the dedicated target and `SEED_DB_NAME` to exactly the database name in that URI. Keep `MONGODB_URI` as the normal application configuration; the seed command refuses if the two URIs are identical.
3. Set `SEED_DEV_PASSWORD` in that untracked file to the dev-only password below. Keep `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and all other secrets private. The pre-existing setup seeder continues to create its configured initial administrator idempotently.
4. Set `PLATFORM_CURRENCY` to a currency present in the canonical `Countries.csv` dataset. Keep Stripe keys in test mode only.

**Shared password for the generated QA accounts:** `Wayora-Seed-Only-2026!`. This is a public, disposable local fixture password, not a production credential. Do not reuse it for personal or shared accounts. `admin@wayora.com` (or the locally configured `ADMIN_EMAIL`) is the separate initial setup account and uses the private `ADMIN_PASSWORD` value from the untracked local environment.

The seed guard refuses `NODE_ENV=production`, live Stripe secret or publishable keys, missing/ambiguous seed URIs, database names without `seed`, `dev`, `development`, or `test`, and a `SEED_DB_NAME` mismatch. Reset requires an additional explicit `--confirm` flag. Never run either seed command until you have verified the target yourself.

## Commands

Run these from `backend/`:

```sh
npm run seed
npm run seed:verify
npm run seed:reset -- --confirm
```

`seed` creates canonical reference rows, the configured initial administrator, and deterministic demo records. It is idempotent: existing deterministic demo IDs are left intact. `seed:reset` drops only the validated, clearly named seed database, then recreates its data. `seed:verify` writes `seed-verify-report.csv` and returns a failing exit code if an integrity check fails. Verification needs the same explicitly configured seed URI.

The fixture password above is the seeded demo-user password. The separate initial admin password continues to come from `ADMIN_PASSWORD`; it is never written to this file or the CSVs. Passwords in MongoDB are salted `scrypt` hashes produced by the application's password hasher.

## What is included and schema limits

- Every current `UserRole` has an account. The deterministic data contains 110 generated QA accounts: one demo administrator, two moderators, 100 numbered registered users, and seven named edge users. The existing initial admin configured by `ADMIN_EMAIL` is also created by the original admin seeder.
- Demo providers include eight airlines and 150 fictional hotels in the eight canonical cities already present in reference data. 298 hotel rooms and 60 flights exercise active/deactivated listings, room availability, sold-out cabins, and booking statuses.
- 300 flight bookings and 298 hotel reservations are created (598 total), with payment and policy snapshots, refund examples, and completed hotel-review fixtures.
- Additional records cover itineraries, blog posts/comments/likes, favourites, notifications, content reports, and local placeholder media. `traveler.zero@example.com` and `traveler.unverified@example.com` are intentionally excluded from activity assignments; `traveler.heavy@example.com` receives repeated activity.
- All generated emails end in `@example.com`; generated phone values use the reserved 202-555-01xx range. Text fixtures include Arabic, German/Polish characters, emoji, long names/descriptions, and blank optional review text.
- The current City/Attraction reference schemas do not store coordinates. No coordinate, map pin, currency-per-destination conversion, support-message, or package fields are invented. Hotel addresses and descriptions are fictional sample copy even though city/country identifiers use canonical geography.
- Some optional collections, such as seat assignments and audit logs, may remain empty; no false historical user/admin action is created. Support messages have no backend schema in the inspected modules.
- Media uses a local SVG served from `/seed/wayora-placeholder.svg`; it does not hotlink third-party image URLs.

## QA files

- `test-cases.csv`: generated from every frontend `page.tsx`, the route access rules, known seed fixtures, and every Nest controller endpoint. The generation script is `scripts/qa/generate-csv.mjs`; run `node scripts/qa/generate-csv.mjs` from the repository root after route/controller changes. Every checklist row starts at `Not Run`.
- `seeded-accounts.csv`: every generated QA login and its role, edge case, test usage, and password reference. The separate initial admin is controlled by local `ADMIN_EMAIL`/`ADMIN_PASSWORD`.
- `api-endpoints.csv`: method, `/api` path, whether a guard is applied, allowed role annotations, and controller file. Role authorization for ownership-specific resources still depends on the service checks.
- `automated-results.csv`: each generated API scenario is `SKIPPED` unless it was executed against a deliberately configured isolated QA database. Never interpret a skipped request as a pass.
- `bugs-found.csv`: findings and schema limitations discovered during this work. Findings are not silently treated as fixed.
- `seed-verify-report.csv`: generated by `npm run seed:verify`. Until a safe local database is configured and the verification command is run, the checked-in report must say `NOT RUN`.

Open the CSV files in Excel or Google Sheets. Filter by `Area`, `Role`, `Priority`, or `Status`; update status, actual result, tester, date and bug ID only after performing the test. Use test cards from Stripe's official test-mode documentation only and never enter a real card.

## Automated verification

The added tests can run without a real database target:

```sh
cd backend
npm test -- --runInBand src/database/seeds/seed-safety.spec.ts src/database/seeds/demo-data.seeder.spec.ts
npm run lint
npm run build
npm test -- --runInBand
cd ../frontend
npm test
npm run lint
npm run build
```

The seeder integration test uses `mongodb-memory-server`, never `MONGODB_URI_SEED`. The endpoint runtime matrix has not been executed merely by generating its rows. To run API checks later, configure a fresh isolated seed DB, seed it, start the backend locally, then work through the generated `API coverage`, `API authorization`, `API validation`, and `API resource handling` cases. The current command does not automatically send requests to a configured server, to avoid accidental calls against a shared/live environment.

## Manual run notes

- Verify all four roles from the account CSV, then try each route and API operation against allowed and denied roles.
- Booking/payment flows need a Stripe test-mode backend configuration and test cards. The seed uses synthetic payment-intent-style values only and does not call Stripe.
- Do not manually deactivate the preseeded edge account and expect its original state to remain; use a disposable account for destructive checks and run reset only against the dedicated seed database.
- The backend's account deactivation currently has a missing booking-checker registration in `AppModule`; see `bugs-found.csv`. This work records that finding and does not modify application logic.
