# ITN-21 testing report

Date: 2026-11-20. Branch: feature/ITN-21-public-itinerary-search-viewing-cloning. Requirement: [issue #77](https://github.com/MoscowAbdelaal/WAYORA/issues/77).

## Executed checks

| Check | Actual result | Status |
| --- | --- | --- |
| Full Jest suite, including ITN-21 HTTP/persistence tests | 73 suites, 950 tests passed, 0 failed | PASS |
| Existing itinerary and visibility HTTP regressions | 2 suites, 71 tests passed, 0 failed | PASS |
| Backend build | nest build completed successfully | PASS |
| Backend lint | oxlint completed successfully | PASS |

The initial focused ITN-21 run passed 29 cases; four additional cases (stale legacy summaries, authenticated browsing/malformed IDs, empty clones and server-assigned ownership) were then included in the passing full run, for 33 ITN-21 cases. Existing VM Modules/Mongoose warnings and deliberate failure-path logs in other suites do not represent test failures.

## Acceptance criteria mapping

All test names below refer to backend/src/itineraries/public-itinerary-discovery.integration.spec.ts. Authentication issuance is stubbed; the tests execute actual HTTP guards, production-equivalent ValidationPipe, Mongoose schemas, service logic and a fresh isolated MongoDB server. No Atlas/development records or real media files are used.

| Acceptance criterion | Implementation | Automated test/evidence | Expected / actual result | Status |
| --- | --- | --- | --- | --- |
| Guests search and view Public itineraries | Existing public controller, expanded service search/detail | lets guests discover and view Public days, activities, author and exact source-currency budgets | Anonymous GET succeeds with author and content | PASS |
| Keyword/duration/country/city filters | SearchPublicItinerariesQueryDto and canonical-record lookups, literal regex escaping, combined filters | matches literal keyword (3 cases); escapes regex characters and combines all filters; rejects invalid filters (12 cases); derives duration and city filters from stored days | Title/country/city names match; inclusive duration and canonical identifiers work; invalid filters return 400 | PASS |
| Private itineraries excluded | Shared source visibility/author pipeline | rejects Private, removed, soft-deleted and deactivated-author sources; immediately removes a newly private itinerary | No discovery, 404 detail/clone for unavailable source | PASS |
| Public detail includes author/days/activities/budget | Detailed projection, canonical display resolution and reused ITN-14 calculator | lets guests discover and view Public days, activities, author and exact source-currency budgets | Linked and custom activities, source budgets and author ID/name returned; private account fields absent | PASS |
| Guests cannot clone | Existing Authorize guards on POST :id/clone | denies guests, invalid sessions and forced-password sessions permission to clone | 401 guests/invalid sessions, 403 forced-password; no clone inserted | PASS |
| Registered users clone Public itineraries | Authenticated route and embedded-document insert | creates a Private independent graph; clones an empty itinerary; assigns ownership server-side | 201 to registered user; owner assigned from actual session, no injected visibility/attribution accepted | PASS |
| Supported content copied and Private | Explicit clone allowlist/new IDs/day remapping | creates a Private independent graph with new IDs, remapped transport and durable author attribution, excluding media | Day/activity/budget/transport content copied with original currency/amount; new IDs and Private visibility; image metadata unchanged | PASS |
| Editing/deleting clone preserves original | Independent embedded data and unchanged ownership policies | creates a Private independent graph; deleting the clone preserves the complete original | Clone notes edit and deletion leave original intact | PASS |
| Original changes do not modify clone | Copy once, no content back-reference | creates a Private independent graph | Source activity edits/removal leave clone's prior content intact | PASS |
| Clone credits original author | Stored attribution snapshot | creates a Private independent graph; clones an empty itinerary | sourceItineraryId/authorId/authorName persisted and retained after original deletion | PASS |

Additional cases cover all-role cross-owner mutation denial, malformed IDs, deterministic pagination, valid empty lists, incomplete canonical attraction/transport associations and OpenAPI integer parameter schemas. Canonical reference failures insert no partial clone.

## Reproduction

From backend (use npm.cmd on Windows if PowerShell blocks npm.ps1):

```powershell
npm.cmd test -- --runInBand --watch=false
npm.cmd test -- --runInBand --watch=false --runTestsByPath src/itineraries/public-itinerary-discovery.integration.spec.ts
npm.cmd run test:e2e -- --runInBand --watch=false --runTestsByPath test/itinerary-visibility.e2e-spec.ts test/itineraries.e2e-spec.ts
npm.cmd run build
npm.cmd run lint
```

MongoMemoryServer needs an available MongoDB binary; the local run used the existing cached binary through process-local MONGOMS_SYSTEM_BINARY. It never connects to the application MONGODB_URI. Do not point these tests at an existing database.

## Manual acceptance and boundaries

All [Swagger scenarios](itn21-swagger.md) remain **PENDING**. Automated session stubs do not establish real login-cookie behavior; use /api/auth/me to verify the account in manual testing.

Transport entries are copied because they are embedded itinerary-owned data; day references are remapped. Separate GEN-08 media rows/files are deliberately not copied/reassigned. Source-currency budgets remain exact; no viewer-profile FX conversion or flight/hotel booking operations are introduced. No migration, dependency change, user-data deletion, stage, commit, push, PR or merge was performed.

See [integration guidance](../architecture/public-itinerary-discovery-integration.md) for source-read snapshot semantics, attribution lifetime and media scope. Manual testing and separate user authorization are required before submission.
