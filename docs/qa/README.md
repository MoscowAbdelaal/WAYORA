# WAYORA Seed Data and QA

This directory contains generated sample data and the manual/API QA checklist. All sample people are fictional. The database seed is guarded and never falls back to `MONGODB_URI`.

## Teammate quick start: baby steps

Follow these steps in order. They keep fixture data in a separate database and let the local website see that data without pointing seed commands at your normal application database.

### Step 1: Get the branch and install dependencies

If the PR has not merged yet, check out its branch. Otherwise, pull the merged changes from `develop`:

```sh
git fetch origin
git checkout chore/seed-and-qa
git pull
```

Or, after the PR merges:

```sh
git checkout develop
git pull
```

Install the backend and frontend dependencies if this is a new checkout:

```sh
cd backend
npm ci
cd ../frontend
npm ci
cd ..
```

### Step 2: Run automated checks first

These checks do not connect to your configured MongoDB database. The seed integration specs use a temporary in-memory MongoDB:

```sh
cd backend
npm test -- --runInBand
npm run lint
npm run build
cd ../frontend
npm test
npm run lint
npm run build
cd ..
```

If the frontend build fails with a Turbopack local-port permission error in your environment, try `npx next build --webpack` from `frontend/`. Record the actual result; do not mark a failed command as passed.

### Step 3: Start a separate seed database

Use either a local MongoDB instance or a dedicated Atlas database created only for QA. Its database name must include `seed`, `dev`, `development`, or `test`, for example `wayora_seed`. **Do not use** the shared `wayora` application database, a teammate's database, or production.

If this is your first local setup, copy the example file without overwriting an existing `.env`:

```sh
cp backend/.env.example backend/.env
```

Open `backend/.env` in your editor and set these values locally:

```dotenv
MONGODB_URI_SEED=mongodb://127.0.0.1:27017/wayora_seed?replicaSet=rs0
SEED_DB_NAME=wayora_seed
SEED_DEV_PASSWORD=Wayora-Seed-Only-2026!
```

**A local MongoDB server must run as a single-node replica set.** WAYORA booking flows use transactions and retryable writes, which a standalone `mongod` does not support. In the local `mongod.conf` (Homebrew installs commonly use `/opt/homebrew/etc/mongod.conf`), add:

```yaml
replication:
  replSetName: rs0
```

Restart MongoDB, then initialize the replica set once:

```sh
mongosh "mongodb://127.0.0.1:27017/admin?directConnection=true" --eval 'rs.initiate()'
mongosh --quiet --eval 'rs.status().myState'
```

The second command should print `1`, meaning this is the primary. Keep `?replicaSet=rs0` on the local `MONGODB_URI_SEED` and application `MONGODB_URI` values. Atlas connection strings already identify their replica set and should be used as supplied. Do not work around this requirement by setting `retryWrites=false`; that does not enable transactions on a standalone server.

Use your own dedicated Atlas URI instead if needed, with `/wayora_seed` as the database path. Keep `MONGODB_URI` pointed at a different database while running seed commands. Confirm that `PLATFORM_CURRENCY` is present in the canonical country data. Keep Stripe credentials in test mode. Never paste or commit `.env` values.

The password above is a public, disposable password used only by generated QA accounts. Do not reuse it for personal or shared accounts. The separate configured initial admin uses the private `ADMIN_PASSWORD` already in your local environment; do not add it to the CSV or share it.

### Step 4: Create and verify the fixtures

From `backend/`, run:

```sh
npm run seed
npm run seed:verify
```

The seed command creates canonical reference records, the configured initial admin, and deterministic fictional demo records. It can be rerun safely for the same fixture IDs. The dataset uses a fixed QA anchor of **2026-12-01** and its scheduled flight and room availability window ends **2027-12-31**. The verification command checks links, statuses, counts, and fixture invariants; it writes `docs/qa/seed-verify-report.csv`. Continue only if the command exits successfully and the report says `PASS`.

Seed safety checks refuse production mode, a missing seed URI, a URI/database name mismatch, a seed DB name without a safe marker, the same database as the configured application DB, and live Stripe keys. If a guard refuses, stop and correct the local configuration; do not remove the guard or try a different shared database.

### Step 5: Point the local app at the seeded database

The seed process and the running app use separate environment-variable roles. While seeding/verifying, `MONGODB_URI_SEED` selects the fixture database and `MONGODB_URI` must name a different database. **After seed verification passes**, stop any running backend, then temporarily set the local `MONGODB_URI` value to the same dedicated URI as `MONGODB_URI_SEED`. This makes the local API read the fixtures. Do not run `seed`, `seed:verify`, or `seed:reset` while these two values target the same database; the guard will refuse. Stop the app and restore a distinct `MONGODB_URI` before the next seed command.

Start the backend in terminal 1:

```sh
cd backend
npm run start:dev
```

Start the frontend in terminal 2:

```sh
cd frontend
npm run dev
```

Open the site at `http://localhost:3000`. Swagger is at `http://localhost:4000/api/docs`. The API endpoint CSV uses `/api/...` paths. Use the browser/UI for page workflows; use Swagger or your approved API client for endpoint cases. Sign in through the app first for cookie-authenticated API checks. Never copy session cookies into CSVs or screenshots.

### Step 6: Choose accounts and test cases

Open `seeded-accounts.csv` and find the role and edge condition needed for the test. Generated QA users use the shared disposable password above. For the separate setup administrator, use your private `ADMIN_EMAIL` and `ADMIN_PASSWORD`; never write that password in project files.

Open `test-cases.csv` in a spreadsheet. For each test:

1. Filter `Assigned Member` to your name. The roster has eight members; the generator distributes the current case count as evenly as possible. Check the row count in the spreadsheet because the number grows as routes and requirements are added.
2. Within your assignment, filter `Priority` to start with `P0`, then continue with `P1` and lower priorities.
3. Filter `Area` or `Role` to focus on one feature and one account at a time.
4. Read `Preconditions`, then perform the listed `Steps` in the UI or Swagger/API client.
5. Compare what happened with `Expected Result`.
6. Set `Status` to `Pass`, `Fail`, or `Blocked`; fill `Actual Result`, `Tester`, and `Date Tested`.
7. If it fails, add a concise reproduction to `Actual Result`, create or reference a `BUG-QA-###` in `bugs-found.csv`, and put that ID in `Bug ID`. Do not silently change the expected behavior to make a failure pass.

Use `api-endpoints.csv` to look up method, route, guard annotation, roles, and controller. Confirm the endpoint's request and response contract in Swagger/DTOs; the CSV is an inventory, not a replacement for the API contract. For guest tests, use a fresh private browser session or sign out. For role-denial tests, sign in as the listed wrong role and confirm the backend rejects the request, even if the UI hides the action.

`automated-results.csv` tracks automation only. `SKIPPED` means no request was executed; it is not a pass. The generated API matrix is not an executable test runner. Record manual UI/API results in `test-cases.csv`, not as automated results.

### Step 7: Payment and destructive scenarios

Payment tests require a local backend configured with Stripe test-mode keys and Stripe's test-mode workflow. Use only Stripe test cards from the [official Stripe testing guide](https://docs.stripe.com/testing); never use a real card or live key. If Stripe test configuration is unavailable, mark those cases `Blocked` and explain why. Seeded payment-intent-style IDs are synthetic; the seeder does not create Stripe charges.

Use edge accounts for non-destructive checks. For deletion, deactivation, cancellation, refunds, or other destructive actions, prefer a disposable record/account and verify side effects. Do not assume a browser confirmation dialog protects an API. The reset command deletes the entire selected seed database.

### Step 8: Reset only when you intentionally want a clean fixture

Reset is optional. It deletes the dedicated seed database and recreates it. First stop the app and restore `MONGODB_URI` to a database name different from the seed DB. Confirm the `MONGODB_URI_SEED` and `SEED_DB_NAME` values are the intended QA database, then run from `backend/`:

```sh
npm run seed:reset -- --confirm
npm run seed:verify
```

Never run reset against the shared app DB, a teammate's DB, or production. If there is any doubt about the target, do not run it.

## Safe local setup

The commands below are a quick reference for the step-by-step setup above. Start a local MongoDB instance or create a dedicated Atlas database named `wayora_seed` or `wayora_dev`; do not use shared or production data. Keep `backend/.env` untracked and private. The seed command never falls back to `MONGODB_URI`.

**Shared password for the generated QA accounts:** `Wayora-Seed-Only-2026!`. This is a public, disposable local fixture password, not a production credential. Do not reuse it for personal or shared accounts. The separate initial setup administrator uses the private `ADMIN_EMAIL` and `ADMIN_PASSWORD` values from the untracked local environment; neither value is provided as a committed default.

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
- Demo providers include eight airlines and 250 fictional hotels in the eight canonical cities already present in reference data. 500 hotel rooms and 3,228 flight instances cover the fixed 2026-12-01 through 2027-12-31 window, with daily service on four airport pairs in both directions. The original fixtures and v2 schedule include active/deactivated provider cases, blocked room periods, sold-out cabins, and multiple booking statuses.
- 1,505 flight bookings and 496 hotel reservations are created (2,001 total), with payment and policy snapshots, refund examples, and completed hotel-review fixtures. Reservations omit rooms belonging to deactivated hotels; rooms remain seeded for all hotels.
- Additional records cover itineraries, blog posts/comments/likes, favourites, notifications, content reports, and local placeholder media. `traveler.zero@example.com` and `traveler.unverified@example.com` are intentionally excluded from activity assignments; `traveler.heavy@example.com` receives repeated activity.
- All generated emails end in `@example.com`; generated phone values use the reserved 202-555-01xx range. Text fixtures include Arabic, German/Polish characters, emoji, long names/descriptions, and blank optional review text.
- The current City/Attraction reference schemas do not store coordinates. The hotel-room schema has one static `pricePerNight` and no minimum-stay field, so date-based room pricing and minimum-stay rules are not represented. Hotel status has no timed closure field; one hotel's all-room renovation window is represented with room-level blocked periods. No coordinate, map pin, currency-per-destination conversion, support-message, or package fields are invented. Hotel addresses and descriptions are fictional sample copy even though city/country identifiers use canonical geography.
- Some optional collections, such as seat assignments and audit logs, may remain empty; no false historical user/admin action is created. Support messages have no backend schema in the inspected modules.
- Media uses a local SVG served from `/seed/wayora-placeholder.svg`; it does not hotlink third-party image URLs.

## QA files

- `test-cases.csv`: generated from every frontend `page.tsx`, the route access rules, known seed fixtures, Nest controller endpoints, and focused interaction scenarios. New rows start at `Not Run`. Regenerating the file preserves each existing test's manual status, actual result, tester, date, bug ID, notes, and assigned member; it does not erase prior QA work.
- `seeded-accounts.csv`: every generated QA login and its role, edge case, test usage, and password reference. The separate initial admin is controlled by local `ADMIN_EMAIL`/`ADMIN_PASSWORD`.
- `api-endpoints.csv`: method, `/api` path, whether a guard is applied, allowed role annotations, and controller file. Role authorization for ownership-specific resources still depends on the service checks.
- `automated-results.csv`: each generated API scenario is `SKIPPED` unless it was executed against a deliberately configured isolated QA database. Never interpret a skipped request as a pass. Regeneration preserves previously recorded results.
- `bugs-found.csv`: findings and schema limitations discovered during this work. Findings are not silently treated as fixed; manually added rows are preserved when the generator runs.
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
