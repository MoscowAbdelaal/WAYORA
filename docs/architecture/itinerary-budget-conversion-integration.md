# ITN-18 itinerary budget currency conversion

Sources reviewed: develop's ITN-14 budget architecture, activity/transport/group integrations, profile/API contracts, reference seeding guidance, PAY-04 platform-currency rules, ADR-001 and issue [#75](https://github.com/MoscowAbdelaal/WAYORA/issues/75). Provider behavior follows the [official FXRatesAPI latest endpoint documentation](https://fxratesapi.com/docs/endpoints/latest-exchange-rates). The user instructed that NEW-04 workbook verification is not a blocker; no workbook verification is claimed. No PDF/workbook content was fabricated.

## Reused data and API

GET /api/itineraries/:id/budget-summary/converted is owner-only and accepts no target-currency override. It first calls the existing BudgetEntriesService summary/ownership logic, then reads the authenticated user's current User.preferredCurrency. Source, target and profile currencies are validated against the distinct canonical currency values in the seeded countries collection (Countries.csv). No separate catalog, city-currency guess or PLATFORM_CURRENCY default is introduced.

The response preserves the complete ITN-14 source summary (byCurrency, days, status and unresolvedCosts) and adds conversion with targetCurrency, category totals, intercityTransport, total, converted days, appliedRates and cache metadata. All amounts are exact two-decimal strings. Legacy activity costs without currency remain unresolved and status incomplete; converted amounts then cover known-currency sources only. Source records, user preferences and booking prices are never rewritten.

Cache metadata includes rateDate (provider quote date), providerDate (original provider date string), snapshotId (UTC refresh-attempt date), fetchedAt, provider, baseCurrency, cached, stale, fallbackReason and rounding. Each appliedRate includes sourceCurrency, targetCurrency, sourceBaseRate, targetBaseRate, exact numerator/denominator and rateDate. This makes conversion arithmetic reproducible from the returned amounts and quotes.

## Daily database caching and fallback

ExchangeRatesService uses itinerary_exchange_rates, keyed by UTC YYYY-MM-DD through MongoDB's unique _id. A fetching reservation is persisted before the provider request. One winner performs a single fetch of all supported currencies relative to the configured supported base. In-process promise sharing and the database uniqueness constraint prevent duplicate fetches across concurrent users and independent instances.

Ready and failed attempts are retained. There is no retry on the same UTC day after a failed/malformed/rate-limited request, preserving the strict at-most-once-daily rule. A changed preference reuses the same snapshot. The next UTC day permits one new attempt. Crashed fetching reservations also prevent duplicate attempts; callers can use an older complete cache, otherwise they receive a retry/unavailable response after a bounded wait. There is no cache-reset/admin endpoint in this feature.

Select the newest ready snapshot by provider rateDate and fetchedAt that covers every required currency. If today's request fails, is malformed or omits a needed pair, use the newest complete cached snapshot instead. Never combine incompatible snapshots to invent a pair. Expose stale/fallback metadata; never relabel an old provider date as today. No stale-age cutoff is imposed because the requirement requests the most recently cached rates during an outage. History has no TTL so quoted rates remain reproducible.

FXRatesAPI data must indicate success, the requested base and a valid nonfuture date. Positive finite numeric/decimal-string quotes are accepted only for seeded currency codes; malformed/nonpositive quotes reject the snapshot. Base-to-itself is the mathematical identity 1, not a fabricated foreign quote. Missing foreign quotes are never replaced with 1. API calls use a 10-second abort timeout and refuse redirects. Raw provider errors, keys and URLs containing keys are not logged or returned. API keys are not stored in cache records.

## Arithmetic and reconciliation

For source S and target T in a common-base snapshot, the applied ratio is rate[T] / rate[S]. Decimal/scientific-notation quote strings are parsed as exact BigInt fractions. Multiply each day/source-currency/category bucket and the separate intercityTransport bucket by that ratio and round half-up to two places. Sum those rounded buckets into day and itinerary category/transport totals. This guarantees converted totals reconcile with returned converted day/category values. Converting a whole itinerary aggregate once can differ by a cent; the response explicitly declares the bucket rounding policy.

No binary floating-point sums or external decimal dependency is used. Identity-only and empty budgets need no external rates: rateDate/snapshotId are null, and identity appliedRates are explicit. These cases do not invent a provider quote date. Foreign conversions require complete cached pair data even for a recorded zero-value foreign bucket.

## Configuration and errors

Existing FXRATES_API_KEY is read from ignored local secrets. Optional FXRATES_API_URL defaults to https://api.fxratesapi.com/latest; HTTPS without URL credentials is required. FXRATES_BASE_CURRENCY defaults to USD and must be supported by seeded Countries.csv. These settings belong only to itinerary conversion. They do not change PAY-04 flight/hotel/payment/refund currency.

Unsupported/missing source/profile currency yields 400; missing/invalid cookie 401; forced-password sessions retain 403; missing/non-owned itinerary or absent user profile 404; unavailable persistence/reference data, no complete cached rates, or an unfinished refresh without fallback yields 503. Ownership is checked before profile/cache access or API requests. A valid live provider configuration must be set before the first foreign conversion: correcting a failed API key does not allow another attempt on that same day under the strict daily limit.

The added response is documented through ConvertedBudgetSummaryDto. There are no changes to the ITN-14 source endpoint, profile update API, flight/hotel booking services or platform currency service.

## Verification and submission workflow

Unit and HTTP/MongoDB cache tests run through the existing Jest CI command. Provider responses, time and session identities are injected/mocked in tests; all databases are fresh local test databases. No live provider requests or existing development data changes are claimed by automated verification. See itn18-testing-report.md and itn18-swagger.md.

After unit tests, the user manually verifies Swagger scenarios. Commit/push/PR/merge remain pending explicit authorization. A future PR must use develop's .github/pull_request_template.md, target develop and request MoscowAbdelaal as reviewer; no reviewer request or PR has been sent by this work.
