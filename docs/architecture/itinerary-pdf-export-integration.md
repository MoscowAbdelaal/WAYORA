# ITN-28 (#111): itinerary PDF export

## Endpoint and frontend handoff

`GET /api/itineraries/{id}/pdf` returns a complete `application/pdf` buffer, not a JSON wrapper. The optional `disposition` query accepts only `attachment` (default download) or `inline` (browser PDF viewer with its Print action). No request body is needed. The filename is generated from the validated itinerary ID: `itinerary-{id}.pdf`; user titles cannot inject response headers.

The endpoint uses the existing access-token cookie and forced-password-change restrictions. All itinerary account roles can export their own itinerary. An authenticated non-owner can export an available Public itinerary through the existing public retrieval policy. Guests receive 401. A Private itinerary belonging to another user receives 404, including Administrator accounts; there is no administrative ownership bypass. Public revocation, hidden/deleted resources and unavailable authors follow the existing Public detail rules.

The frontend can navigate to the endpoint to download, or open `?disposition=inline` in a new tab for printing. If using fetch, send `credentials: 'include'`, check the HTTP status before reading `response.blob()`, use an object URL and revoke it afterward. Cross-origin applications must retain the existing cookie/CORS configuration. No frontend button or browser printer integration is implemented in this backend issue.

Responses set `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`. Swagger documents a binary PDF response. The entire PDF is generated before PDF headers are set, so failures return the existing JSON error format rather than a partial successful download.

## Shared source of truth

`ItineraryPdfService` calls `ItinerariesService.detail(id, actor, true)` and falls back to `publicDetail(id)` only for NotFound. Other retrieval errors propagate. The optional internal detail flag includes the existing exact source-currency `BudgetCalculatorService` result from the same saved itinerary record and the same ITN-27 resolved booking costs used for city groups. Existing list/detail routes keep their default behavior.

The isolated renderer prints title, start date, visibility, canonical country/city names and IDs, last-saved timestamp, available Public author/clone attribution, source-currency itinerary/day/category totals, city visits, saved day order and derived dates, notes, activities/time/description/priced cost/attraction reference, manual budgets and day-associated transport. Empty itineraries and unpriced activities are valid. Currency-less legacy activity costs are explicitly marked unresolved; no currency or rate is invented.

Eligible booking contributions use existing ITN-27 budget resolution. Private booking IDs, account email, passenger/payment details and media associations are not rendered. Public export uses the existing public field allowlist and aggregate budget. Source bookings, amounts, currencies, itinerary records and exchange-rate snapshots are never changed. No export record, duplicate itinerary, persisted PDF, booking mutation or cache is created. A subsequent request reads the current saved state. Retrieval is not a transaction across concurrently changing booking records; it retains the existing detail/budget consistency semantics.

Budgets remain separated by original currency. ITN-18 conversion and flight/hotel pricing are unaffected. Activity image attachments are separate GEN-08 associations and are not embedded or fetched. User strings are rendered as text, never HTML or executable PDF actions; no remote resources are fetched.

## Rendering and deployment

PDFKit is an isolated runtime dependency. Fontkit supplies public font-coverage checks; unknown characters are visibly escaped as `[U+CODEPOINT]` rather than dropped or rendered as missing-glyph boxes. Bundled Noto Sans and Noto Sans Arabic provide supported Latin/Arabic text, with whole-run Arabic shaping. This is not a universal font pack or a guarantee of complex mixed-script bidirectional typography. Export preserves unsupported characters as readable code-point references.

Fonts and their OFL license are copied by the Nest build into `dist/itineraries/pdf/fonts`. Do not deploy JavaScript without the compiled font assets. Rendering needs no extra environment variable, external PDF server or system font installation. PDF.js is a development-only parser used by Jest on the project's Node 24 runtime; it is not used to serve PDFs. Dependency additions are pinned in the existing lockfile.

A4 pages use wrapping, automatic pagination, repeated headers and page numbering. Each page has the generated WAYORA field-atlas artwork: warm paper, a plum route and compass marker, topographic corner details and a ticket-stub edge. The illustration is a bundled local JPEG placed behind the PDFKit text layer; itinerary text remains selectable, searchable and accessible to extraction. The wide central writing area keeps long notes legible. Nest copies the page artwork and fonts into `dist` during build. Limits are 1,000,000 input text characters, 200 pages and 10 MiB output. Exceeding a limit returns 503 without silent truncation. Missing reference data or rendering/fonts/artwork also fails gracefully with 503. Invalid/missing itinerary IDs return 404; invalid/unknown queries 400. Detailed errors retain the existing retrieval policy; no raw font paths are returned.

Automated coverage and manual acceptance steps are in `docs/testing/itn28-testing-report.md` and `docs/testing/itn28-swagger.md`. Manual Swagger approval and submission remain separate steps; no commit, push or PR is implied by implementation.
