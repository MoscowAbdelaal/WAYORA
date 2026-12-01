# ITN-10 activity management

Activities are embedded in the existing Itinerary.days array, with stable activity ObjectIds. This keeps ownership, day association and writes in one document; deleting a day/itinerary removes its activities without orphan records. Reordering retains the day and its activities. No image or booking API is implemented here.

## API contract

- POST /api/itineraries/:id/days/:dayId/activities: owner only, 201 with the created activity.
- PATCH /api/activities/:id: owner only, 200 with the edited activity. A nonempty subset of allowed fields is required.
- DELETE /api/activities/:id: owner only, 200 with {"deleted":true}.

Create/edit fields:

| Field | Rules |
| --- | --- |
| name | Required on create; trimmed nonempty string, maximum 100 characters. Cannot be cleared. |
| description | Optional string, maximum 2000 characters; defaults to empty string. Empty string clears it; null is invalid. |
| time | Optional local day time in strict 24-hour HH:mm format. Null clears it. No timezone conversion or external scheduling. |
| cost | Optional JSON number from 0 through 999999999.99, at most two decimal places. Null clears it. Strings, booleans, negative/excess-precision/nonfinite/out-of-range amounts rejected. Decimal amounts were explicitly selected by the user. |
| costCurrency | Seeded Countries.csv code, normalized to uppercase, required whenever cost is present (including zero). Clearing cost clears this field. See the ITN-14 legacy rule below. |
| attractionId | Optional exact seeded Attractions.csv attraction_id. Null unlinks it. Custom activities need no attraction. |

Responses contain _id, name, description and supplied optional fields. Personal itinerary list/detail and day-mutation responses expose each day's activities; legacy days without activities return an empty activity array. Public summary projection remains unchanged. No new activity read endpoint is necessary: owners read activities through itinerary detail.

`PATCH /api/itineraries/:id/activities/reorder` is owner-only and accepts `{ "dayId": "…", "activityId": "…", "position": 1 }`. Position is one-based and cannot exceed the current number of activities in that day. It returns the stable activity list in the new order. A same-position move succeeds without changing the document.

Unknown fields, including ownership, day/itinerary IDs and client currency, are rejected. Missing/invalid authentication returns 401; forced-password-change sessions return 403; missing/non-owned itinerary/day/activity IDs return 404, including malformed IDs. Invalid fields or attraction-city mismatch return 400. An intervening day city/deletion/activity removal yields 409; reload and retry. Database/reference unavailability yields 503 when required.

Reordering compares the complete stable activity ID sequence observed during the read in its atomic update predicate. A concurrent append, removal, or reorder returns 409 instead of overwriting the newer order. Reordering preserves day IDs, activity IDs, fields, costs, and all other days.

## Canonical reference and ownership rules

The access cookie supplies the authenticated user. Each lookup and atomic update filters by that user's ownerId. Administrator has no ownership bypass, and public visibility does not grant write access. For creation, the target day must belong to the specified owned itinerary. Activity edit/delete locates the activity within an owned itinerary; the client cannot move it to a different day.

Attraction links are looked up in the existing attractions collection by attraction_id, then compared against the day's canonical cityId using the attraction city_id. Store only the stable attractionId, not duplicate attraction display/city data. Activity name/description are user-entered itinerary content, not a competing reference catalog. Custom activities work without the attraction model; linked activities fail closed if reference data is unavailable. The existing reference seeder supplies Attractions.csv (#39).

Changing a day's city while any activity remains linked to an attraction returns 400. Unlink those activities or delete them first. A conditional city update also rejects an attraction linked after the initial read (409). Activity writes match the day ID and city used during validation, so a concurrent city edit cannot produce an invalid link. Pipeline expressions mutate the latest stored activity array using literal client values; unrelated concurrent activity appends/content and day IDs/order are preserved. Same-field edits follow last successful write semantics; no optimistic activity version API is introduced.

## Budget integration boundary

Persist costs as MongoDB Decimal128; API JSON responses expose numeric amounts. No floating-point sums are performed. ITN-14 should consume the authoritative embedded costs by stable day/activity ID and use decimal arithmetic. Missing/null cost is unknown/unspecified, not an assertion of zero. The explicit zero value is retained.

ITN-14 integration (2026-11-17): costCurrency is now required for new/edited priced activities (including zero). It is validated against seeded Countries.csv currencies independently of city or platform currency. Amount/currency remain optional for unpriced activities; clearing cost also clears costCurrency. Legacy amounts without currency remain unchanged in storage and are explicitly reported as unresolved/incomplete in summaries until the owner supplies their original currency. Priced legacy edits require that currency. Activity costs enter Activities exactly once, alongside independent manual Activities expenses. No mirrored budget entries are persisted. City groups expose budgetSubtotals per source currency; the deprecated single budgetSubtotal remains null. ITN-18 still owns FX conversion.

## Verification

From backend:

```powershell
npm run build
$env:MONGOMS_SYSTEM_BINARY = (Resolve-Path './node_modules/.cache/mongodb-memory-server/mongod-x64-win32-8.2.6.exe').Path
node --test test/itinerary-activities.node-test.cjs test/itinerary-city-grouping.node-test.cjs test/itinerary-reordering.node-test.cjs
npm run lint
```

Use another compatible binary or MongoMemoryServer download outside this Windows workspace. Tests use fresh temporary local databases, never existing development/Atlas data. HTTP fixtures run compiled controllers/DTOs/guards/services and real MongoDB; only session identity is stubbed. They do not test actual login issuance. Existing installed Jest 25/ts-jest 25 differ from manifest 30/29; an attempted existing day suite fails before executing tests at TypeScript parsing. Dependencies/configuration were left unchanged. Standalone suites must be invoked explicitly and are not automatically discovered by current Jest CI commands.
