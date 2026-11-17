# ITN-14 testing report

Date: 2026-11-17. Branch: feature/ITN-14-itinerary-day-budget-management. Official issue [#65](https://github.com/MoscowAbdelaal/WAYORA/issues/65) inspected. No staging, commit or push performed.

Executed results: **64 Jest suites passed, 781 tests passed, 0 failed**, including **33 new ITN-14 cases** (6 calculator unit cases and 27 HTTP/persistence/OpenAPI cases). All **147 standalone transport/activity/media/grouping/reorder regressions passed**. Backend build passed. Lint passed with no errors or warnings. Jest emitted existing VM Modules/Mongoose deprecation warnings and expected logs from failure-path tests; no test failures resulted. Reproduction/isolation: [integration guidance](../architecture/itinerary-budget-integration.md).

| Acceptance criterion / check | Expected | Actual automated result | Status |
| --- | --- | --- | --- |
| Owner manages budgets for valid days | Create/list/edit/delete owned entries | 201/200/200/200; persisted Decimal128 and read responses match | PASS |
| Invalid categories/currencies/day references/negative amounts rejected | Strict validation; no writes | Invalid/missing/null/string/boolean/precision/range fields rejected; unknown/foreign/legacy days rejected safely | PASS |
| Category totals include entries | Four exact categories, selected currency preserved | Manual category breakdown and 0.10 + 0.20 = 0.30 verified | PASS |
| Activity costs under Activities | Count cost exactly once in explicit source currency | Manual Activities 4 + activity 5 = 9, without mirrored entries; updates/deletion refresh totals | PASS |
| Intercity transport included | Separate bucket included once in day/itinerary/group total | Transport 6 counted once; edits/deletion update summary | PASS |
| Totals remain consistent after changes/deletion | No stale totals; stable day IDs | Budget CRUD, activity/transport edits/deletes, day reorder/start-date/city changes and day deletion checks pass | PASS |
| Unauthorized users cannot modify private budgets | No ownership bypass | All four non-owner roles denied reads/writes with 404 for Private and Public itineraries; data unchanged; absent/invalid auth 401 and forced-password 403 | PASS |
| Seeded original currencies preserved | Independent of city/platform currency; no FX | EGP/GBP buckets remain separate; normalized source codes stored | PASS |
| Legacy activity amounts without currency | No guessed currency or silent zero | Incomplete status and explicit unresolved costs; owner-supplied currency repairs totals | PASS |
| Group subtotals | Correct consecutive member-day contributions | Separate/repeated city groups and assigned transport subtotals verified; city change merges groups correctly | PASS |
| Concurrency | Reject stale edits/deleted days; preserve current cost/currency pair | Budget edit/day deletion and activity pair races return 409, concurrent values preserved | PASS |
| Documentation | Budget routes/category/summary schemas generated | OpenAPI assertions pass; API contracts and active integration docs updated | PASS |

Tests use the real controllers, DTO validation, authentication/ownership guards, services and local temporary MongoDB. Only session identity is stubbed. No existing development/Atlas database was used. New fixtures without days verify legacy handling. Calculations are derived from current sources without persisted duplicate totals or mirrored activity/transport entries.

The user approved explicit activity costCurrency, including a visible unresolved state for legacy currency-less amounts. No default currency or existing-data migration was invented. Source-currency budgeting is implemented; ITN-18 preferred-currency conversion remains pending and is not marked PASS.

## Manual Swagger acceptance

**PASS — completed and reported by the user on 2026-11-17.** These results record the user's manual execution; they were not independently executed by the review agent.

The user confirmed expected behavior for budget CRUD, validation, activity and intercity transport integration, automatic recalculation, multiple currencies, legacy activity handling, and unauthorized-access rejection. See [itn14-swagger.md](itn14-swagger.md) for the reusable scenarios.

Final reported summary:

| Source currency | Category / bucket | Amount |
| --- | --- | --- |
| EGP | Activities | 150.00 |
| EGP | Intercity Transport | 250.00 |
| EGP | Total | 400.00 |
| USD | Accommodation | 50.00 |
| USD | Total | 50.00 |

No unresolved costs remained. EGP and USD totals stayed separate; no FX conversion was claimed.

## Final verification and readiness

After the Swagger documentation fixes, generated OpenAPI checks confirmed the budget-list `{items: BudgetEntry[]}` response schema and activity create/edit 503 responses. Backend build, lint and diff checks passed.

The MongoDB test-environment failure was resolved without repository changes: the default resolver found no executable in its standard caches and its download failed with EACCES. An already extracted MongoDB 8.2.6 executable was selected through process-only MONGOMS_SYSTEM_BINARY with MONGOMS_RUNTIME_DOWNLOAD=false. The subsequent runs passed **27/27 ITN-14 integration tests**, **781/781 Jest tests across 64 suites**, and **147/147 standalone regressions**, with no failed tests. A compatible local binary must remain available or downloads must be allowed for future test runs.

Intentional ITN-10 compatibility changes are documented in [budget integration](../architecture/itinerary-budget-integration.md#activity-currencies-and-legacy-data) and [activity integration](../architecture/itinerary-activities-integration.md): priced activity creation requires costCurrency, legacy priced activities require their original currency even for unrelated edits, and clearing cost clears currency. Existing clients must support these rules. City-group budgetStatus now reports complete/incomplete; the deprecated scalar remains null.

Final Git review confirmed the feature branch is based on current remote develop at 24240c30deb5281c227845e2ed75bf35358b6692. No unrelated changes, missing implementation files, merge conflicts or obvious secrets were identified in the reviewed change set. All 11 new files remain untracked and must be included when a commit is authorized. No staging, commit, push or pull request was performed. No remaining ITN-14 implementation or manual-acceptance blocker was identified; ITN-18 conversion remains separate.
