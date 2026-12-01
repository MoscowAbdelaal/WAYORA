# ITN-10 testing report

Date: 2026-11-14. Branch: feature/ITN-10-activity-management. Issue: [#63](https://github.com/MoscowAbdelaal/WAYORA/issues/63), inspected during implementation. No commit/push performed.

Final standalone execution: **37 ITN-10 tests + 15 ITN-09 tests + 26 ITN-08 tests = 78 passed, 0 failed**. Backend build passed. Lint passed with five existing duplicate-key warnings in unrelated flight tests. The existing Jest day suite failed before executing tests because the local runner could not parse TypeScript (`value: unknown`). No dependencies/configuration changed. Reproduction/isolation: [integration guidance](../architecture/itinerary-activities-integration.md).

| Acceptance criterion / test | Expected result | Actual automated result | Status |
| --- | --- | --- | --- |
| Owner creates, edits and deletes activities | 201/200/200; stable activity ID; persisted changes | Custom CRUD, description/time/cost update, detail read and deletion checks match | PASS |
| Required fields validated | Missing/null/blank/non-string/overlength name rejected | HTTP 400 with unchanged persistence | PASS |
| Optional time/cost omitted | Valid custom activity without either | 201; omitted amount stays absent; default description empty | PASS |
| Invalid costs rejected | Non-negative decimal, max two places and 999999999.99; strict numeric input | Unit NaN/Infinity and HTTP negative/string/boolean/fractional-precision/range cases rejected; zero accepted | PASS |
| No nonexistent/unrelated day association | Unknown/wrong-itinerary day and itinerary IDs rejected | HTTP 404; stored data unchanged | PASS |
| Unauthorized modification rejected | Non-owner cannot create/edit/delete private or public itinerary activities | All four roles: 404, data unchanged; absent/invalid cookie 401; forced-password session 403 | PASS |
| Canonical attraction integration | Known canonical ID matching day city accepted; unknown/name/wrong-city IDs rejected | Link stored without copied display/city values; invalid links 400 on create/edit | PASS |
| City changes preserve attraction relationship | Linked day city edit rejected; unlink first | 400 before unlink, 200 after; concurrent link/city edits rejected with 409 | PASS |
| Stable IDs and lifecycle | Reorder preserves activities; day deletion removes activities | IDs/costs preserved through reorder; deleted-day activity edit returns 404 | PASS |
| Exact stored amount and budget accessibility | Persist decimal amount in day activity; expose numeric API amount | Decimal128 persisted, 12.5 round-trip matched through activity and itinerary detail | PASS |
| Atomicity | Preserve concurrent unrelated activity append; fail on intervening city change | Existing and newly appended activity IDs retained; stale city creation 409 | PASS |
| API documentation | Routes and cost/reference schemas generated | OpenAPI assertions pass | PASS |

One initial test detected omitted description becoming null during pipeline creation; the implementation now filters undefined DTO fields before constructing updates. The final complete rerun passed all 78 tests.

The ITN-10 suite contains one DTO unit case and 36 HTTP/OpenAPI cases, including parameterized invalid inputs and role checks. No existing data was deleted: fixture cleanup is limited to newly created temporary MongoDB databases. Actual login/cookie issuance and manual Swagger results are not claimed by these stubbed-session tests.

Activity CRUD, validation, canonical reference integration, ownership/day associations and documentation are implemented. Manual review remains pending; follow [Swagger scenarios](itn10-swagger.md). Budget currencies/conversions/totals remain ITN-14/ITN-18 dependencies, and existing ITN-09 budget placeholders remain pending. No budget recalculation acceptance is marked complete by this activity work.
