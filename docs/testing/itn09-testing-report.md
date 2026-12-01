# ITN-09 testing report

Date: 2026-11-13. Branch: feature/ITN-09-city-grouping. No commit/push performed.

**15 ITN-09 tests + 26 ITN-08 regression tests = 41 passed, 0 failed**. Backend build passed. Lint passed with five existing duplicate-key warnings in unrelated flight tests. The existing Jest day suite failed before executing tests: its local runner could not parse TypeScript (`value: unknown`). Dependencies were not changed. Reproduction and isolation details: [integration guidance](../architecture/itinerary-city-grouping-integration.md).

| Acceptance criterion / test | Expected | Actual | Result |
| --- | --- | --- | --- |
| Every valid day has a city | Missing/null/blank/unknown/display-name IDs rejected without writes | HTTP 400; persisted data unchanged; invalid grouping input rejected | PASS |
| Consecutive visits form one group | a,a becomes a(2) | Unit and HTTP assertions match | PASS |
| Non-consecutive returns stay separate | a,a,b,a becomes a(2),b(1),a(1) | Exact expected groups; identical names do not merge different IDs | PASS |
| Counts are correct | Correct membership, counts, numbers and dates | Empty/single/60-day unit tests and HTTP assertions pass | PASS |
| Group budget subtotals reflect day budgets | Authoritative amounts/currencies aggregated | No budget implementation; null/pending-itn14 explicitly returned | PENDING ITN-14 |
| Changes produce consistent groups | Append extends, city edit splits, deletion merges, reorder rebuilds | All four HTTP mutation checks pass; notes-only update preserves groups | PASS |
| Start-date consistency | Leap/year-boundary dates reflect current startDate | Unit and HTTP date checks match | PASS |
| Private access | Other users cannot read groups or modify days | All four roles: detail/mutations 404, own list empty, data unchanged; absent auth 401 | PASS |
| No duplicate persistence | Derive groups on demand | Stored document has no cityGroups property | PASS |
| API documentation | Nullable subtotal and pending status explicit | Generated OpenAPI assertions pass | PASS |

Mapping: existing DTO/schema/reference checks enforce city selection; ItineraryCityGroupingService invokes the shared canonical-ID grouping algorithm; ItinerariesService.resolveReferences resolves names and supplies groups to owner reads and day mutations. Existing ownership controls remain unchanged. The new suite contains three unit cases and twelve HTTP/OpenAPI cases; the 26 existing reorder cases also pass.

## Completed manual Swagger testing

The following results were reported by the user after completing manual Swagger testing. They supplement the automated evidence above; they were not independently rerun during this report update. Scenarios are described in [the Swagger checklist](itn09-swagger.md).

| # | Test case | Expected result | Actual result (user-reported) | Status |
| --- | --- | --- | --- | --- |
| 1 | Consecutive days in the same city | One group for consecutive matching city IDs | Consecutive days grouped together | PASS |
| 2 | Non-consecutive visits to the same city | Separate groups for separate visits | Non-consecutive visits remained separate | PASS |
| 3 | Group day count | Each count matches its member days | All group day counts were correct | PASS |
| 4 | Edit a day's city | Groups reflect the changed city assignment | Groups recalculated correctly | PASS |
| 5 | Add a day | Groups reflect the appended day | Groups recalculated correctly | PASS |
| 6 | Delete a day | Groups reflect the remaining days | Groups recalculated correctly | PASS |
| 7 | Reorder days | Groups reflect the new day order | Groups recalculated correctly | PASS |
| 8 | Missing city ID | HTTP 400 | HTTP 400 returned | PASS |
| 9 | Invalid canonical city ID | HTTP 400 | HTTP 400 returned | PASS |
| 10 | Different user accesses a private itinerary | HTTP 404 | HTTP 404 returned | PASS |
| 11 | Different user modifies an itinerary day | HTTP 404; original data unchanged | HTTP 404 returned; original data remained unchanged | PASS |
| 12 | Itinerary with zero days | cityGroups: [] | Empty cityGroups array returned | PASS |
| 13 | Retrieve itinerary again | Consistent groups and preserved day IDs | Groups remained consistent and day IDs were preserved | PASS |

## Verification and remaining dependency

Recorded verification remains: 41 automated tests passed using the standalone runner, backend build passed, and lint passed with existing warnings. The existing Jest runner failed before executing tests. This documentation-only update did not rerun those checks.

Actual budget subtotal calculations remain **PENDING ITN-14**, not PASS. The API currently returns:

```json
{
  "budgetSubtotal": null,
  "budgetStatus": "pending-itn14"
}
```

Definition of Done is **partial**: grouping, access tests, manual grouping checks and API documentation are implemented or verified; actual subtotal calculation and its consistency tests await ITN-14. Not all acceptance criteria are complete. No budget results are fabricated.
