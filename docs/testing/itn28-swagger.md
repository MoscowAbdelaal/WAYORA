# ITN-28 PDF export: manual Swagger acceptance

All scenarios below are **PENDING** user execution. Automated PDF parsing and isolated HTTP/database tests are separate evidence. No existing development records were changed during implementation.

## Setup

Use the usual backend/database setup. From `backend`, run `npm run start:dev`. When the existing PORT configuration is 4000, Swagger is `http://localhost:4000/api/docs`. Do not change database settings or seed over existing data for these tests.

1. `POST /api/auth/login` with account A's existing credentials. `GET /api/auth/me` must confirm A's actual ID. Swagger's Authorize dialog does not replace the cookie identity.
2. `GET /api/itineraries?page=1&limit=10`, then `GET /api/itineraries/{id}` to select an owned test itinerary. Prefer at least three days with different cities/notes, an activity and budget entries. Compare its saved order and canonical names. A zero-day itinerary is also a required case.
3. Save `GET /api/itineraries/{id}/budget-summary` for comparing original-currency totals, including owned eligible linked bookings when present. Use existing test records; creating bookings or editing existing production data is unnecessary.

## Export and print

Under **Itinerary PDF export**, execute:

```http
GET /api/itineraries/{id}/pdf
```

No request body or additional query is required. Expect **200**, `Content-Type: application/pdf`, `Content-Disposition: attachment; filename="itinerary-{id}.pdf"`, `Cache-Control: no-store`, and `X-Content-Type-Options: nosniff`. Use Swagger's download link to open the PDF. A JSON response body is not expected on success.

For a browser print preview, open the following URL in the same authenticated browser:

```text
http://localhost:4000/api/itineraries/{id}/pdf?disposition=inline
```

Expect **200** with inline disposition; use the PDF viewer's Print action. The server does not operate an OS printer. Browser preferences may download PDFs even with inline disposition.

## Frontend UI smoke test

1. Sign in as the owner of a test itinerary and open **My itineraries** (`/itineraries`).
2. Open the itinerary editor at `/itineraries/{id}` and select **Download PDF** in the Export card.
3. Confirm the browser downloads a PDF named from the itinerary title. Open it and compare its saved title, ordered days, activities, and budget with the editor. The pages use the WAYORA field-atlas design: warm paper, a plum route/compass motif, quiet topographic corners, and a ticket-stub edge.
4. On a multi-page itinerary, inspect the first, a middle, and the last page. Check that the artwork repeats, page numbers are correct, and long notes/budgets remain clearly readable in the open center.
5. Select and copy a title or activity name from the PDF to confirm itinerary details remain real selectable text, not part of the background image. Try browser Print from the inline preview if desired.
6. Change a trip field without saving. Confirm **Download PDF** is disabled until the change is saved or reset; the export represents saved itinerary data only.
7. If the request fails, confirm the editor displays an error and remains usable for retry.

This UI smoke test exercises the frontend download handoff. The API authorization, binary response, parsing, and rendering behavior remain covered separately by the automated tests and Swagger scenarios below.

| Scenario | Action | Expected result | Manual result |
| --- | --- | --- | --- |
| Saved contents | Download an owned itinerary | 200; title, countries, ordered days/dates, notes, activities and recorded budgets match current detail/summary | PENDING |
| Source currencies | Compare itinerary and day totals with budget-summary | Exact per-currency totals and categories, including eligible booking contributions; no inferred FX conversion or duplicate charges | PENDING |
| No sensitive booking content | Inspect a PDF with linked bookings | Aggregate costs available; no booking identifiers, passengers, payment details or account email | PENDING |
| Latest changes | On a disposable owned itinerary, save a note/title/start date or reorder through the existing APIs; export again | New saved values/order and derived dates appear; source data remains intact | PENDING |
| Print | Open inline URL | Browser PDF preview/Print supported, same content as download | PENDING |
| Zero days | Export an owned zero-day itinerary | 200; explicit no-days message and empty-budget message if no priced sources exist | PENDING |
| Long content | Export an itinerary with long notes | All content wraps across pages with readable headers/footers and page numbering | PENDING |
| Private other owner | Login B in a separate browser profile; confirm /auth/me differs; request A's Private ID | 404, including an Administrator who is not the owner | PENDING |
| Available Public | As B export a known Public itinerary from public search | 200; Public author and allowed itinerary/budget content, no private booking details | PENDING |
| Privacy revocation | On a disposable A-owned Public itinerary, switch to Private; request again as B | 404 immediately on new request | PENDING |
| No authentication | Use logged-out/private browser without an access cookie | 401 | PENDING |
| Invalid ID | Request `/api/itineraries/bad-id/pdf` and a well-formed nonexistent ID | 404 | PENDING |
| Invalid query | `?disposition=invalid` or `?unexpected=1` | 400; no PDF is returned | PENDING |

Do not break real seeded references, remove fonts or create enormous development records to simulate failures. Those cases are covered by isolated automated tests. Downloaded PDFs are user-held snapshots; making an itinerary Private cannot retract a file already downloaded.
