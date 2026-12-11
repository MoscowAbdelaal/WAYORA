# ITN-16 transport cost entries

TransportCostsService manages embedded Itinerary.transportCosts entries. Each has a stable _id, mode, fromCityId, toCityId, amount, currency and dayId. The containing itinerary supplies ownership and association; clients cannot inject ownerId or itineraryId. Canonical city/day identifiers remain independent from the original monetary values.

## API and data rules

| Endpoint | Result |
| --- | --- |
| POST /api/itineraries/:id/transport-costs | 201 with created entry |
| GET /api/itineraries/:id/transport-costs | 200 with {items:[entries]}, including a valid empty list |
| PATCH /api/transport-costs/:id | 200 with updated entry |
| DELETE /api/transport-costs/:id | 200 with {deleted:true} |

All create fields are required. PATCH accepts a nonempty subset, rejects null values and cannot change the containing itinerary. The DTO fields are:

- mode: trimmed nonempty string, maximum 50 characters. No fixed transport-mode catalog was defined by issue #64, so no arbitrary enum is imposed.
- fromCityId and toCityId: exact canonical Cities.csv city_id strings. Each referenced City must exist and its country_code must resolve to a seeded Country. City display names are neither accepted as identifiers nor stored in a duplicate catalog. Equal origin/destination IDs are not separately prohibited by the supplied requirements.
- amount: finite JSON number, non-negative, maximum 999999999.99, at most two decimal places, following existing ITN-10 amount rules. Strings, booleans, negative/excess-precision/out-of-range values are rejected. Zero is valid. Persist as Decimal128 and return numeric JSON amounts; do not sum using binary floating-point arithmetic.
- currency: three-letter code normalized to trimmed uppercase, validated against currencies in seeded Countries.csv records. Do not force it to the origin or destination country's currency, or PLATFORM_CURRENCY. No conversion occurs.
- dayId: a valid stable MongoDB day _id contained in this itinerary. Day number and calendar date are not identifiers. Reassignment can target another day in the same itinerary only.

Personal itinerary list/detail and day-operation responses expose transportCosts with numeric amounts. Feature GET also lists authoritative entries; legacy/empty itineraries return empty arrays. Only canonical identifiers are returned for transport city references; display names can be resolved through the shared reference data. Public itinerary summaries retain the existing allowlist and do not expose transport costs.

The owner-facing itinerary editor supports editing each existing transport entry. It submits the changed mode, canonical city IDs, amount, currency and day ID through `PATCH /api/transport-costs/:id`, then reloads the itinerary so the displayed entry and totals reflect the saved values.

## Authorization, concurrency and lifecycle

AccessTokenGuard and existing authorization decorators authenticate the access cookie. Every transport lookup/update filters ownerId by the server-authenticated actor. Administrator has no bypass; Public visibility does not grant write access or owner-only transport listing.

Writes use a single itinerary pipeline update, not a read/replace of the whole document. Creation checks target-day existence again in the write filter. Updates validate the merged entry and compare the original entry fields in the write predicate; intervening edits/deletion yield 409 rather than overwriting newer changes. Unrelated concurrent appends remain intact. Client values enter aggregation expressions through $literal.

Reordering preserves stable day/entry IDs, original amount and currency. Shared day writes filter transportCosts to surviving day IDs in the same atomic update; deleting a day removes its associated transport entries while preserving unaffected entries. Deleting the itinerary naturally removes its embedded costs. No separate collection or dangling external day references are introduced.

Missing/invalid cookies return 401 and forced-password sessions 403. Missing/malformed/non-owned itinerary/entry IDs return 404. Invalid fields, city/country/currency references or day IDs not belonging to this itinerary return 400. A valid day disappearing after validation or a stale entry update returns 409. Missing persistence/reference models or unseeded currency data fail closed with 503.

## Budget boundary

ITN-14 integration (2026-11-17): original Decimal128 amounts/currencies now feed the reusable budget calculator once per transport record. They appear in a separate intercityTransport bucket, never the manual In-city Transport category, and are included in assigned-day, itinerary and city-group totals. Totals stay separated by source currency and derive on read; ITN-18 still owns conversion. Deleting a day removes its transport records in the existing atomic pipeline. Group budgetSubtotals are calculated per currency; the deprecated scalar remains null.

## Verification

From backend:

```powershell
npm run build
$env:MONGOMS_SYSTEM_BINARY = (Resolve-Path './node_modules/.cache/mongodb-memory-server/mongod-x64-win32-8.2.6.exe').Path
node --test test/transport-costs.node-test.cjs test/itinerary-activity-images.node-test.cjs test/itinerary-activities.node-test.cjs test/itinerary-city-grouping.node-test.cjs test/itinerary-reordering.node-test.cjs
npm run lint
```

The cached binary path is local to this Windows workspace; use a compatible binary/download elsewhere. Suites use newly created temporary local MongoDB databases, never Atlas/development data. Media regressions use their own generated temporary storage. HTTP tests execute compiled controllers, DTOs, guards, services and real persistence; session identities are stubbed, so actual login issuance is not tested.

The ITN-16 standalone suite is explicitly executed by GitHub Actions after the backend build and before the existing Jest check; it is not discovered by Jest. The other standalone regression suites in the command above still require explicit invocation. The attempted existing day Jest suite failed at TypeScript parsing before any tests ran; dependencies and Jest configuration remain unchanged. The workflow preserves that check rather than suppressing its failures.
