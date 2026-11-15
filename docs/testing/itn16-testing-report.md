# ITN-16 testing report

Date: 2026-11-14. Branch: feature/ITN-16-transport-cost-management. Official issue [#64](https://github.com/MoscowAbdelaal/WAYORA/issues/64) inspected during implementation. No staging, commit or push performed.

Historical implementation verification (2026-11-14): **42 new transport tests + 104 itinerary/media regression tests = 146 passed, 0 failed**. Backend build and lint passed. This evidence is preserved separately from the latest verification below. [Reproduction and isolation](../architecture/transport-costs-integration.md).

Final-review fixes verified on 2026-11-15: **43/43 ITN-16 standalone tests passed**, including the new legacy itinerary regression. Backend build passed; lint passed with no errors or warnings. The broader historical 104-test regression set was not rerun for this focused fix.

The legacy regression removes the stored days field from a fresh test fixture using the raw collection, then verifies POST returns HTTP 400 with the documented day-association message and leaves the entire stored document unchanged. The service now uses (record.days ?? []) during validation.

CI workflow YAML was parsed and checked: triggers, frontend job and all existing backend checks are preserved. Backend order is lint, build, ITN-16 standalone tests, then Jest. This lets standalone verification execute before the known Jest failure while keeping Jest as a required failing check. The Linux workflow uses MongoMemoryServer's platform-compatible binary download rather than the workspace-specific Windows binary path. Actual GitHub Actions execution remains unverified until pushed.

| Acceptance criterion / test | Expected | Actual automated result | Status |
| --- | --- | --- | --- |
| Owner creates, edits, deletes | 201/200/200; changes persisted under same itinerary | CRUD/list/detail and repeated deletion checks match | PASS |
| Required fields validated | Missing/invalid/null fields rejected | DTO unit and HTTP missing-field cases return validation errors, no writes | PASS |
| Negative amounts rejected | 400; zero valid | Negative cases rejected; zero accepted; strings/booleans/nonfinite/precision/range also rejected | PASS |
| City/day references valid | Exact seeded IDs, valid countries, day in specified itinerary | Unknown/name/orphan-country cities and nonexistent/foreign days rejected on create/edit | PASS |
| Legacy itinerary without stored days | Validation response instead of TypeError/500 | New HTTP regression returns 400; original document unchanged | PASS |
| Correct itinerary association | No cross-itinerary reassignment or ownership injection | Foreign day reassignment 400; unknown ownerId/itineraryId rejected; other itinerary unchanged | PASS |
| Unauthorized users denied | Distinct user cannot list/create/edit/delete owner's entries | All four roles receive 404 on Private and Public itineraries; stored documents unchanged | PASS |
| Original money preserved | Exact decimal and independent seeded currency retained | Decimal128 125.5 stored; normalized GBP retained for Egyptian cities; no forced conversion | PASS |
| Authentication restrictions | Missing/invalid cookie 401; forced-password session 403 | All mutation cases match, without writes | PASS |
| Lifecycle consistency | Reorder retains IDs; deleting a day removes affected costs only | Reorder and atomic day-deletion checks match; survivor entry unchanged | PASS |
| Concurrent updates | No dangling deleted-day reference, lost append or stale overwrite | Deleted target day 409; concurrent append retained; intervening edit 409 | PASS |
| Reference availability | Fail closed if models unavailable | 503 without storing an entry | PASS |
| API documentation | Decimal/day/city/currency fields and CRUD routes documented | Generated OpenAPI assertions pass | PASS |

The new suite contains a DTO unit test, fail-closed reference service coverage, parameterized invalid payload cases and real HTTP/persistence/OpenAPI tests. Session identity is stubbed, not actual login. Cleanup applies only to fresh test databases; no existing user/development data was deleted.

## Completed manual Swagger results

These results were reported by the user; they were not independently rerun during the final-review fixes.

| Manual case | Expected result | Actual result (user-reported) | Status |
| --- | --- | --- | --- |
| POST transport cost | 201 Created | 201 Created | PASS |
| GET transport costs | 200 OK | 200 OK | PASS |
| PATCH transport cost | 200 OK | 200 OK | PASS |
| DELETE transport cost | 200 OK | 200 OK | PASS |
| GET after deletion | 200 OK, empty items array | 200 OK, empty items array | PASS |

Other manual checks remain **PENDING**: invalid payload/reference cases, cross-user authorization, currency independence, day reassignment/reorder/deletion, repeat deletion, and the legacy-record scenario. Automated coverage is not a claim that those manual scenarios were executed. See [the checklist](itn16-swagger.md).

## Separate pre-existing Jest configuration issue

The existing Jest runner fails before executing tests because TypeScript is not transformed (`value: unknown` parsing error). Review confirmed locally installed Jest 25.1.0 / ts-jest 25.5.1 differ from manifest ranges 30 / 29; effective configuration uses Babel-Jest rather than the repository's TypeScript transform. Configuration and dependency files match the develop baseline and were not changed by ITN-16 or these fixes. This issue is separate from the successful 43-test standalone result; Jest was not rerun during this focused fix. CI still runs npm test and is not made to ignore failures.

ITN-16 CRUD and original-money storage are implemented; ITN-14 totals and ITN-18 conversion remain separate dependencies. No budget aggregation or conversion acceptance is claimed complete. The final-review fixes remain unstaged; no commit or push was performed.
