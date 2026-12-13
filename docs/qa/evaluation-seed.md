# SP1 evaluation seed

The local rehearsal uses evaluation date **2026-12-14**. Use `wayora_evaluation_local` for the official Seed List and `wayora_evaluation_showcase` for extra demo data. They are separate databases on the same local replica set.

The standard demo seeder assigns a local image to every one of its 250 sample hotels across Cairo, Dubai, London, New York, Paris, Tokyo, Riyadh, and Frankfurt. It reuses the Cairo evaluation gallery and includes destination photos under `frontend/public/seed/demo-hotels/` for the other cities. The official evaluation hotels keep their separate three-photo galleries.

## Run locally

Run from `backend/`. Configure these values in the shell or the ignored local environment file:

```dotenv
EVALUATION_MONGODB_URI=mongodb://127.0.0.1:27017/?replicaSet=rs0
EVALUATION_PASSCODE=<shared evaluation passcode>
PLATFORM_CURRENCY=EGP
```

The seed CLI requires a date in ISO format and an explicit loopback database name starting with `wayora_evaluation`. Only use `--showcase` when the database name ends in `_showcase`.

```sh
npm run seed:evaluation -- seed --date=2026-12-14 --database=wayora_evaluation_local
npm run seed:evaluation -- verify --date=2026-12-14 --database=wayora_evaluation_local
npm run seed:evaluation -- seed --date=2026-12-14 --database=wayora_evaluation_showcase --showcase
```

Start a dedicated API for the chosen profile, for example:

```sh
MONGODB_URI='mongodb://127.0.0.1:27017/wayora_evaluation_local?replicaSet=rs0&directConnection=true' PORT=4102 npm run start:dev
```

Point the frontend's API URL at `http://127.0.0.1:4102/api` when launching or building it. The seed includes Luxor and LXR, with the city key `luxor` and time zone `Africa/Cairo`. Supply `--reference-dir` to use a complete set of official CSVs if the evaluator provides a different canonical export.

## Stripe, FX, and the slot

With the configured Stripe test secret key, webhook secret and local API, run the payment scenarios. They use the app's booking, policy, payment, and cancellation endpoints and Stripe's test payment method. The script reads back the app and Stripe state and can safely resume using the same booking request IDs. Wait for the normal unpaid hold expiry, then use `--require-expired` to require the two expired outcomes.

```sh
node dist/database/seeds/evaluation/test-payments --date=2026-12-14 --database=wayora_evaluation_local
node dist/database/seeds/evaluation/test-payments --date=2026-12-14 --database=wayora_evaluation_local --require-expired
node dist/database/seeds/evaluation/test-payments --date=2026-12-14 --database=wayora_evaluation_local --verify-fx
```

Start Stripe CLI with `stripe listen --forward-to http://127.0.0.1:4102/api/payments/webhook`. Set the signing secret from that listener in the evaluation backend's environment and restart the backend. Verify key mode before the slot. For isolated webhook verification, use `test-payments --webhook-smoke --showcase --api=http://127.0.0.1:4105` with the date and showcase database flags. That mode waits for a signed Stripe event to confirm the booking without calling the reconciliation endpoint.

For FX failure, run the FX integration test or rehearse with a disposable clone that has an older ready snapshot and no refresh attempt for the current UTC day. Temporarily use an unreachable FX URL and verify the returned rate date and fallback reason. Do not clear the current evaluation cache.

Prepare the short-lived fixtures right before they are needed:

```sh
npm run seed:evaluation -- prepare-lock --date=2026-12-14 --database=wayora_evaluation_local
npm run seed:evaluation -- prepare-inactive --date=2026-12-14 --database=wayora_evaluation_local --session-id=<U2 MongoDB session ID>
node dist/database/seeds/evaluation/test-payments --date=2026-12-14 --database=wayora_evaluation_local --hold-f5
```

Log in as `sp1.u2@example.test` in a separate browser session for the inactive-session scenario. Backdate only that session's document ID. Prepare a separate normal login for U2. Reserve `sp1.live.moderator@example.test` and `sp1.live.traveller@example.test` for live creation, using a local SMTP catcher for verification if desired.

For media input files, run `node backend/scripts/prepare-evaluation-media.cjs /tmp/wayora-evaluation-media` from the project root. The pack includes a valid JPG and PNG, a PDF, an oversized JPG, six valid photos, and an airline logo. For AL3/H3 live creation, suggested unused values are Cedar Sky Air (code QV) and Palm Steps Guesthouse (41 Palm Lane, Luxor). Use the prepared logo and one valid photo.

Evaluation accounts use `sp1.<seed ID in lowercase>@example.test` and the shared evaluation passcode. Keep the evaluator roster private. The showcase also includes additional travellers, moderator logins, public journals and itinerary destinations, favourites, premium-priced stays, and two airlines per route every day across all nine seeded airports, from December 14 through January 10 inclusive. Photos are separate three-image albums.

## Reset

```sh
npm run seed:evaluation -- reset --date=2026-12-14 --database=wayora_evaluation_local --confirm
```

Reset restores the scripted fixture documents and removes their sessions when no live bookings depend on seeded inventory. It deliberately stops once API-created bookings exist. Stripe refunds cannot be undone by restoring MongoDB records. For a clean paid rehearsal on the same date, seed a new named local database and rerun the payment scenarios. Keep the previous database for evidence.

The historical completed-stay fixtures have no synthetic payment identifiers. The separate Stripe run supplies the official upcoming confirmations, cancellation history and refunds, and unpaid intent expiry evidence.

## Add fixtures to an existing Atlas application database

Use this only for the explicitly named Atlas database the app already uses. Put the database name in the SRV URI path and use an Atlas database user with read/write access to that database. Supply `EVALUATION_MONGODB_URI` and a fresh shared `EVALUATION_PASSCODE` in the backend terminal. Keep the app's `.env` and running services as configured.

```sh
npm run seed:evaluation -- seed --atlas --confirm --showcase --date=2026-12-14 --database="$WAYORA_ATLAS_DB"
npm run seed:evaluation -- verify --atlas --showcase --date=2026-12-14 --database="$WAYORA_ATLAS_DB"
```

Atlas mode adds reference records by canonical ID and preserves existing reference values. Fixture inserts run in one transaction and stable IDs make reruns safe. If a unique constraint collides with existing data, the fixture transaction fails. The command does not offer remote reset or copy local Stripe records. Hotel photos are served by the frontend build, which must include the files under `frontend/public/seed/evaluation/`.
