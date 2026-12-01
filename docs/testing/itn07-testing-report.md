# ITN-07 testing report

Date: 2026-11-13. Branch: feature/ITN-07-itinerary-day-deletion, created from origin/develop 6108882926e41a4c77a575f19b5af7187f4a1f9f. Local develop remains at eeabe6e5e75d05ac99795c950012306f615748d7.

## Acceptance-criterion traceability

Source: [official ITN-07 issue #60](https://github.com/MoscowAbdelaal/WAYORA/issues/60), re-read on 2026-11-13. ITN-07 is **partially implemented: five of six acceptance criteria are satisfied by the implementation and focused tests; budget recalculation is not satisfied.** Deferring it does not remove it from the requirement.

| Official acceptance criterion | Implementation | Automated evidence | Assessment |
| --- | --- | --- | --- |
| The owner can delete a selected day. | ItinerariesController.deleteDay delegates to ItinerariesService.deleteDay; owner and stable day ID are included in the atomic filter. | itinerary-day-deletion.integration.spec.ts: `deletes day at index %i and preserves survivor identities, notes, order and dates` (first/middle/last); `deletes the only day and allows a new day to start at number 1`. itineraries.e2e-spec.ts: `%s may delete own days but cannot delete another owner's days` (every role). | SATISFIED |
| The remaining days are numbered sequentially without gaps. | Existing deriveItineraryDays uses array position + 1; deletion preserves survivor order and writeDays refreshes numberOfDays. | First/middle/last MongoDB cases assert [1,2]; single-day deletion checks empty state and next day 1; concurrent deletion test asserts survivor ordinals. | SATISFIED |
| Dates remain consistent with the itinerary start date. | deriveItineraryDays derives UTC dates from the current startDate, reused by resolveReferences in mutation/list/detail responses. | First/middle/last cases assert Feb 28/29; `renumbers dates across a year boundary and respects later start-date changes` checks Dec 31/Jan 1 and later March dates through reads. | SATISFIED |
| Budget totals are recalculated after deletion. | No implementation: deleteDay/writeDays updates days, numberOfDays and cityIds only. There is no budget schema, total or calculator to call. | No budget test exists or is claimed. Structural/count tests do not prove budget correctness. | PENDING — ITN-14 #65 |
| Unauthorized requests are rejected. | Existing AccessTokenGuard/RoleGuard, ownedRecord and shared assertPrivateItineraryAccess; write filter includes ownerId. | MongoDB `rejects non-owner %s without modifying the itinerary` covers all roles and exact persisted no-change checks. HTTP unauthenticated deletion returns 401; cross-owner deletion returns 404 and does not call the write. | SATISFIED |
| The backend supports the confirmation workflow without relying solely on frontend checks. | DeleteItineraryDayDto requires boolean true; deleteDay repeats the strict check at the service boundary. | `ITN-07 explicit confirmation validation` rejects absent/false/string/numeric/null values and accepts true; service missing-confirmation test verifies no mutation; HTTP parameterized confirmation cases reject invalid payloads. | SATISFIED for explicit API confirmation; no claim that a boolean proves a human viewed a dialog |

Source files: [controller](../../backend/src/itineraries/itineraries.controller.ts), [service](../../backend/src/itineraries/itineraries.service.ts), [confirmation DTO](../../backend/src/itineraries/dto/delete-itinerary-day.dto.ts), [date/ordinal helper](../../backend/src/itineraries/itinerary-days.ts), [MongoDB/confirmation tests](../../backend/src/itineraries/itinerary-day-deletion.integration.spec.ts), [HTTP tests](../../backend/test/itineraries.e2e-spec.ts).

## Budget integration investigation and remaining work

Checked local production source and schema/module registrations; inspected the complete, non-truncated remote develop tree at 6108882; re-read ITN-14 #65; reviewed visible remote branch names and PR titles for ITN-14, ITN-10, ITN-16 and budget work. No matching implementation was found in those inspected sources. This does not assert that no teammate has unpushed work elsewhere.

- ITN-14 [#65](https://github.com/MoscowAbdelaal/WAYORA/issues/65) is open and explicitly requires category/day/itinerary totals and recalculation when itinerary days change. It depends on ITN-05 #59, activity costs under ITN-10 #63, and transport entries under ITN-16 #64.
- The existing ItineraryDay schema has only _id, cityId and notes. No budget entries, activity costs, transport costs, totals, persistence collections, or recalculation service exist in the inspected implementation. Planned endpoints in docs/api/api-contracts.md are specifications, not implemented budget functionality.
- Countries.csv currency reference data is available, but is not a budget calculator. PlatformCurrencyService validates PAY-04's single flight/hotel/payment currency and is explicitly separate from multi-currency itinerary budgets; substituting it would violate ITN-14's currency contract.
- Still required: remove/invalidate the deleted day's budget entries and related activity/transport day references, recompute affected category/day/itinerary totals using ITN-14's canonical amount/currency rules, and invalidate/recompute any stored aggregates. Handle cross-currency totals via the agreed ITN-14/ITN-18 contract rather than adding unlike currencies.
- Still required: make cleanup and recalculation consistent with the day deletion (atomic embedded update or a transaction/defined consistency mechanism for separate collections), preserving all surviving references and unrelated itinerary data.
- Still required: real automated tests with nonzero budget entries, multiple categories, activity and transport costs, currencies, first/middle/last/only-day deletion, unaffected survivor totals, concurrent changes and rollback/error handling. No zero-value stand-in or invented calculator has been added.

There are currently no implemented external day-linked records to leave orphaned. Survivor IDs remain stable. Future budget/activity/transport modules must integrate deletion cleanup before that reference-integrity claim can extend to them.

## Definition of Done assessment

| Definition of Done item | Status |
| --- | --- |
| Day deletion and recalculation are implemented. | PARTIAL: deletion, ordinal/date/count/city refresh implemented; budget recalculation pending ITN-14. |
| Automated tests cover deletion, renumbering, date recalculation, and budget consistency. | PARTIAL: first three covered and passing; budget consistency has no implementation or test and remains pending. |
| API documentation is updated. | SATISFIED in current workspace: Swagger operation/body/response/status documentation, API contract, integration guide and manual Swagger checklist explicitly disclose the budget limitation. |

**Do not mark ITN-07 complete or close issue #60 on the strength of the passing structural tests alone.** Full backend lint/build blockers documented below are additional verification gaps, independent of ITN-14.

## Previously executed focused results

| Test case | Expected | Actual | Status |
| --- | --- | --- | --- |
| Delete first/middle/last day | Remove selected stable ID only; retain survivor order/notes | Verified against isolated MongoDB | PASS |
| Sequential numbering | No gaps after deletion | [1,2] returned | PASS |
| Derived dates | StartDate plus array position, including leap/year boundaries | Feb 28/29 and Dec 31/Jan 1 verified | PASS |
| Start-date change after deletion | List/detail reflect new dates | Both reads verified | PASS |
| Delete only day | Empty days/city summaries, count zero | Verified; next add starts at day 1 | PASS |
| Missing/false/string/numeric/null confirmation | Reject without deletion | Service/DTO/HTTP checks pass | PASS |
| Owner/non-owner roles | Owner allowed; all non-owner roles rejected | HTTP 200/404 and MongoDB document unchanged on denial | PASS |
| Missing authentication | 401 | Verified via HTTP | PASS |
| Invalid/wrong-itinerary/repeated day ID | 404 without extra deletion | Verified | PASS |
| Concurrent deletion of same ID | Exactly one success; no second day removed | One success, one 404/409; two survivors | PASS |
| City/count consistency | Refresh both atomically | Persisted count and deduplicated city IDs verified | PASS |
| Budget totals and external budget references | Recalculate/clean through ITN-14 | No budget implementation exists; explicitly deferred | PENDING ITN-14 |

Relevant unit/integration suites: 67 tests passed in 6 suites. Itinerary HTTP suite: 54 tests passed. Total: 121 passing focused tests. Unit fixtures and HTTP mocks are complemented by a fresh local MongoMemoryServer instance; no existing development/Atlas records are accessed. Budget tests were not fabricated.

Full backend lint is blocked by the preserved unrelated flight-editing.e2e-spec.ts auto-merge: duplicated PlatformCurrencyService import/provider from overlapping local and newly committed upstream changes. No changes were made to that file during implementation. The original pre-migration bytes remain in a verified external backup and retained migration stash. Other pre-existing flight test warnings also appear in lint. See the final task response for build/scoped-lint results.

Scoped lint for src/itineraries and test/itineraries.e2e-spec.ts passed. Full build is blocked by the missing local @nestjs/schedule dependency already declared/locked at version 12.0.2 by latest develop. Installing that exact package without changing manifests stalled and was stopped; neither package.json nor package-lock.json changed. These environment/unrelated-test blockers are not passing checks.

No commit, push or PR was performed. The ITN-14 acceptance criterion remains incomplete and the feature must not be described as fully satisfying budget consistency.
