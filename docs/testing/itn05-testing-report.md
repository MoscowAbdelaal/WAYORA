# ITN-05 testing report

Date: 2026-11-10 (Africa/Cairo). Source: [GitHub issue #59](https://github.com/MoscowAbdelaal/WAYORA/issues/59), read through the GitHub API before testing.

## Acceptance criteria and coverage audit

Issue #59 requires owner day creation/editing, rejection of invalid city/day data, sequential numbers and start-date-derived dates, a backend maximum of 60 days, rejection of unauthorized modifications, and reuse of the existing itinerary model. Its reference contract additionally requires canonical Cities.csv city_id values and valid Countries.csv country_code relationships. NEW-05 is a requirement ID; #41 is the ITN-01 dependency.

Existing Jest/ts-jest tests already covered owner operations, DTO validation through real HTTP guards/controllers/services, city-country validation, date derivation, owner isolation with mocks, and a real MongoDB concurrent-final-slot test starting from 59 pre-seeded days. Gaps were end-to-end service addition of all 60 days, durable no-change checks on rejected edits, all-role ownership checks against MongoDB, and complete 60-day date reconciliation through list/detail reads.

Added 9 real MongoDB test cases and 4 HTTP test cases. Production source files were hashed before and after this task and remained unchanged. Existing workspace changes from earlier implementation work were preserved.

| Issue #59 acceptance criterion | Verification | Result |
| --- | --- | --- |
| Owner can add days and edit city/notes | Existing HTTP owner tests; MongoDB persistence and city/notes edits, including editing at capacity | PASS |
| Invalid city identifiers/day data are rejected | HTTP DTO cases; unknown/display-name IDs and invalid country relationship on add/edit | PASS |
| Day numbers/dates stay consistent with startDate | All 60 sequential additions; leap/year boundaries; all 60 dates checked after start-date change through list/detail | PASS |
| Backend enforces a maximum of 60 days | Actual service additions 1–60, rejection of day 61, concurrent final-slot append, HTTP 400 check | PASS |
| Unauthorized modifications are rejected | All four non-owner roles denied add/edit; stored document unchanged; unauthenticated HTTP requests rejected | PASS |
| Existing itinerary data model is reused | Code inspection confirms embedded days on the existing Itinerary schema; MongoDB tests use that schema/model | PASS |

## API documentation requirement

Satisfied in the current workspace: ItinerariesController documents POST /api/itineraries/:id/days and PATCH /api/itineraries/:id/days/:dayId with Swagger operation, response and validation/authentication error decorators. CreateItineraryDayDto/UpdateItineraryDayDto describe canonical cityId and notes; ItineraryReadResponseDto describes day identifiers, city, notes, derived date and dayNumber. docs/architecture/itinerary-days-integration.md documents ownership, reference relationships, limits, status codes (including concurrent 409), persistence and date reconciliation. docs/testing/itinerary-days-swagger.md provides the manual acceptance workflow.

These implementation/API-documentation files predate this testing-only follow-up and remain uncommitted in the working tree. This report confirms workspace readiness, not that all implementation/documentation is already in GitHub. They must accompany the full ITN-05 submission or be committed separately before a tests-only follow-up can be reviewed against them.

## Submission scope

This testing follow-up changed backend/src/itineraries/itinerary-days.integration.spec.ts, backend/test/itineraries.e2e-spec.ts, this report, and the testing entry in AI.Prompts/Maleeka.txt. The pre-existing backend/src/itineraries/itinerary-days.spec.ts unit-test file is also untracked and belongs in the ITN-05 test package. Therefore the full Git status is not test/report-only: it contains earlier uncommitted production/API-documentation changes and the prompt log. No additional production changes were made by this testing follow-up or submission review. Do not stage the entire working tree indiscriminately; tests depend on the earlier implementation, which is not yet committed.

## Automated results

| Test case | Expected result | Actual result | Status |
| --- | --- | --- | --- |
| Owner adds days 1 through 60 using the service | Every append succeeds; correct count, ordinal and date | All 60 operations succeeded; each count, ordinal and date matched | PASS |
| Attempt to add day 61 | 400; no persisted changes | 400; full stored document including timestamps unchanged | PASS |
| HTTP request to add day 61 | HTTP 400; persistence write not attempted | HTTP 400 with 60-day message; update mock not called | PASS |
| Edit a day at the 60-day limit | City/notes edit succeeds; count remains 60 | Day 60 updated; stored count remained 60 | PASS |
| Two simultaneous additions when 59 days exist | Exactly one succeeds; final count 60 | One fulfilled and one rejected; 60 unique day IDs and count 60 | PASS |
| Another Registered User adds/edits private days | 404; no persisted changes | Both operations 404; stored document unchanged | PASS |
| Another Administrator adds/edits private days | 404; no ownership bypass | Both operations 404; stored document unchanged | PASS |
| Another Hotel Moderator adds/edits private days | 404; no persisted changes | Both operations 404; stored document unchanged | PASS |
| Another Airline Moderator adds/edits private days | 404; no persisted changes | Both operations 404; stored document unchanged | PASS |
| Unknown canonical city on addition/edit | 400; no partial notes/city write | Both operations 400; stored document unchanged | PASS |
| Display name Cairo instead of canonical cairo | 400 on addition/edit | Service and HTTP tests returned 400 | PASS |
| City points to a missing country | 400 on addition/edit; no write | Both operations 400; stored document unchanged | PASS |
| Canonical city ID and display name | Store stable ID; resolve name from reference data | cairo/dubai persisted; Cairo/Dubai and country_code returned | PASS |
| Missing city on HTTP creation | 400 before persistence access | HTTP 400; find/write mocks not called | PASS |
| Invalid city/notes types or forbidden date/dayNumber fields | 400; no write | Existing parameterized HTTP cases passed with production implicit conversion enabled | PASS |
| Empty day update or malformed/missing day ID | 400 for empty update; 404 for unknown/malformed ID | Expected exceptions verified | PASS |
| Sequential days across leap-year/year boundaries | Consecutive date-only values and ordinals | Feb 28/29 and Mar 1; Dec 31 and Jan 1/2 matched | PASS |
| Update start date on a 60-day itinerary | All 60 dates reflect new start; day IDs/cities/notes unchanged | All 60 numbers/dates matched independent expected UTC dates; metadata preserved | PASS |
| List/detail agree after start-date change | Same derived day data and count | List days equal detail days; count 60 | PASS |
| Unauthenticated day creation/edit | HTTP 401 | Both returned 401 | PASS |
| Existing ITN-01/ITN-03 and ownership policy regression tests | Existing contracts continue passing | Selected regression suites passed | PASS |

Results: **49 unit/integration tests passed across 5 suites; 43 HTTP tests passed across 1 suite; 92 total, 0 failures.** Backend lint and build passed. The full repository test suite was not run; these are focused feature and regression suites.

## Test isolation and limitations

MongoMemoryServer launched a fresh temporary local MongoDB instance. Fixtures use a dedicated wayora-itinerary-days-test database on its generated local URI; tests do not load MONGODB_URI or connect to Atlas. Existing cleanup only clears fixtures created inside that temporary instance. No development/user itinerary or reference records were read, modified, or deleted.

Persistence/concurrency tests run the real service, schema and MongoDB update pipeline. HTTP tests use the real guards, DTO validation, controller and service with mocked authentication/persistence. They do not reproduce a live Atlas login session; the user's manual Swagger results below cover that separate path.

## Reproduction

From backend, use the existing test binary if it is available locally:

```powershell
$env:MONGOMS_SYSTEM_BINARY = (Resolve-Path './node_modules/.cache/mongodb-memory-server/mongod-x64-win32-8.2.6.exe').Path
npm test -- --runInBand --runTestsByPath src/itineraries/itinerary-days.integration.spec.ts src/itineraries/itinerary-days.spec.ts src/itineraries/itineraries-read.service.spec.ts src/itineraries/itineraries.service.spec.ts src/modules/authorization/resource-access.policy.spec.ts
npm run test:e2e -- --runInBand --runTestsByPath test/itineraries.e2e-spec.ts
npm run lint
npm run build
```

The binary path is specific to this Windows workspace; on another machine use an available compatible MongoDB binary or allow MongoMemoryServer's normal download. The environment variable applies only to the current PowerShell session.

## User-reported manual Swagger evidence

The user reported PASS for create itinerary (201), get/list (200), add day (201), edit day/city (200), invalid city/missing city/invalid notes (400), title/start-date edits (200), and unauthenticated requests (401). These 12 manual results were supplied by the user, not independently rerun during this task. Automated tests above complement them.

No production-code fix was necessary. No commit, push, PR operation or merge was performed.
