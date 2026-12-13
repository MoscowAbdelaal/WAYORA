# ITN-28 (#111) PDF export testing report

Date: 2026-11-20. Branch: `feature/ITN-28-itinerary-pdf-export`.

Design enhancement update: 2026-12-13. A generated, text-free WAYORA field-atlas page illustration is now repeated behind the selectable PDF content. It adds the warm-paper/plum route identity without changing itinerary retrieval, export access rules, or the API response contract. Verification for this update: 27/27 focused itinerary-PDF tests passed, all 1,407 backend tests across 119 suites passed, and backend lint/build passed. Owner visual/browser review remains in QA-1441.

## Scope and isolation

The new endpoint uses real existing itinerary retrieval, owner/Public access rules, canonical reference resolution, exact budget arithmetic and the new PDF renderer. HTTP tests use a fresh MongoMemoryServer database with synthetic users/countries/cities/itineraries. Its teardown removes only that temporary test database. No development database, .env configuration, existing booking or user record is used or changed.

The booking resolver is stubbed at its existing ITN-27 resolved-cost boundary in the new HTTP suite; the real BudgetCalculatorService includes that cost in the PDF's day/itinerary totals. Existing ITN-27 tests independently cover real booking ownership, status, amounts and currencies. This report does not claim a new real payment/booking workflow was manually executed.

## Acceptance coverage

Paths below are under `backend/src/itineraries/`. All listed cases are automated; manual acceptance is separate.

| Acceptance criterion | Implementation and automated test | Expected result | Actual result | Status |
| --- | --- | --- | --- | --- |
| Request a PDF for an accessible itinerary | itinerary-pdf.integration.spec.ts: exports the owner's current saved days, activities and exact shared budgets without changing stored data; permits authenticated Public viewing with author and budgets but no private account or booking fields | 200 binary PDF for owner/available Public reader | Parseable PDF, safe filename and no-store/nosniff headers; Public author/aggregate totals without private identifiers | PASS |
| Document contains available itinerary information | itinerary-pdf.renderer.spec.ts: produces a parseable PDF containing days, activities, original budgets and transport without mutating source data; labels unresolved currency-less activity costs without guessing a currency | Saved content and exact source-currency totals, explicit incomplete-budget warning | Expected fixture content and amounts found; input unchanged; no private booking ID or PDF JavaScript action | PASS |
| Correct day order | renderer.spec.ts: includes all 60 days in order with unpriced optional activity fields omitted safely; integration.spec.ts: uses newly saved title, notes, start date and day order on the next export | Every day in saved order with current derived dates | 60 sequential day headings found; reversed saved order and changed start-date dates reflected on next request | PASS |
| Current saved source data | integration.spec.ts: uses newly saved title, notes, start date and day order on the next export; exports the owner's current saved days, activities and exact shared budgets without changing stored data | Fresh source values; no mutations or stale export cache | Newly saved title/date/order exported; database document before/after export equal; one resolved-cost lookup | PASS |
| Private access restrictions | integration.spec.ts: rejects a different authenticated other/admin from exporting Private content; rejects missing/invalid authentication; keeps forced-password-change restrictions; Public availability/revocation cases | 404 other owner/Admin; 401 no/invalid session; 403 forced password change; revoked/hidden/deleted/unavailable-author Public denied | All expected denials, with no budget/source resolution for Private non-owners | PASS |
| Invalid/unavailable references handled appropriately | integration.spec.ts: rejects invalid/missing itinerary; validates the export query; returns a JSON 503 instead of a partial PDF when source references are unavailable; renderer missing-budget/oversized-text cases | 404 malformed/missing ID, 400 invalid/unknown query, 503 unavailable/oversized source | Expected statuses, JSON errors and no PDF download header on reference failure | PASS |
| Automated export/access tests | Both new Jest suites plus existing backend suite | Generation/parsing, persistence, authentication and authorization regression coverage | See verification below | PASS |

## Additional rendering and contract checks

- The binary response and optional disposition are checked in generated OpenAPI.
- The generated field-atlas JPEG is rendered as a background on every page. PDF.js confirms each page contains a JPEG paint operation while itinerary text remains extractable from the PDF text layer.
- Attachment and inline responses preserve the same PDF media type. Manual browser Print remains pending.
- Long notes and an unbroken 400-character word wrap and paginate without losing the final marker. Headers/footers number every parsed page.
- Supported Arabic text retains the original phrase; whole-run shaping corrects PDFKit's per-word RTL layout behavior. Unsupported symbols are explicitly represented as `[U+CODEPOINT]`.
- Empty itineraries and omitted optional activity pricing fields render without invented totals, undefined values or NaN.
- HTML/PDF-looking user strings remain literal text; generated PDFs have no JavaScript actions.
- A two-page representative PDF and the first/middle/last pages of a four-page long-note PDF were rendered with PDF.js/native canvas and visually reviewed for wrapping, Arabic text, margins, section transitions, headers and page numbers. Intermediate QA files were removed afterward.
- Fonts are included in the compiled assets. No remote media, exchange-rate fetch, persisted export file or pricing mutation is involved.

## Verification

The final full Jest run passed **1,194 tests across 95 suites**. The two ITN-28 suites contain **27 tests** (9 renderer cases and 18 HTTP/database/OpenAPI cases). Backend build and lint passed; lint returned **0 errors and 0 warnings**. `git diff --check` passed. No files were staged.

The initial full-suite attempt hit only the new 60-day PDF parser test's default five-second timeout; that large test now has a specific 20-second timeout, with no shared Jest timeout/configuration change. The final full run completed successfully in 145.59 seconds. Existing runtime warning/error logs from deliberate failure-path tests are not failed assertions.

```powershell
cd backend
npm test -- --runInBand --watch=false itinerary-pdf --no-cache
npm test -- --runInBand --watch=false
npm run build
npm run lint
```

MongoMemoryServer can use an existing local mongod executable through the test-process-only `MONGOMS_SYSTEM_BINARY` setting. It creates a fresh local database and does not use the application's development connection string. CI already discovers both `.spec.ts` files through its existing npm test step. Package manifest and lockfile root match; no existing dependency version was upgraded.

## Manual and submission status

All user-run Swagger scenarios in `docs/testing/itn28-swagger.md` are **PENDING**. Automated tests and visual QA are not manual Swagger acceptance. The frontend action is documented as a binary download/inline browser-viewer handoff; no frontend UI is included. Submission through commit/push/PR remains pending explicit authorization.
