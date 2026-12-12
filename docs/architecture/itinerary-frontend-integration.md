# Itinerary planning frontend (Issue #239)

## Routes

| Route | Access | Purpose |
| --- | --- | --- |
| `/itineraries` | Authenticated owner | Paginated list of the caller's itineraries; guests go to login. |
| `/itineraries/new` | Authenticated owner | Create an itinerary from title, canonical countries, and start date. |
| `/itineraries/:id` | Authenticated owner | Edit itinerary fields and visibility; manage days, activities, transport costs, budget entries, conversion, and PDF export. |
| `/itineraries/explore` | Public | Search and paginate public itineraries by keyword, country, city, and duration. |
| `/itineraries/explore/:id` | Public | Read a public itinerary and clone it into a separate private itinerary when authenticated. |

The private pages use the existing cookie session provider and owner-scoped itinerary APIs. Client-side access checks are for navigation only; backend ownership guards remain authoritative. The public routes call the separate public search/detail endpoints and never request private owner detail. A public clone is created by the backend as an independent private copy.

## API integration and source-of-truth behavior

- Private list, create, read, update, delete, day create/edit/delete/reorder, activity create/edit/delete/reorder, transport cost create/delete, budget create/delete, and budget summary all use the existing `/api/itineraries` APIs. Reads refresh after successful mutations so server-computed dates, grouping, costs, and ordering remain authoritative.
- Activity reordering uses the owner-only `PATCH /api/itineraries/:id/activities/reorder` added with this issue. The endpoint accepts stable `dayId`, `activityId`, and one-based `position`, preserves activity data and IDs, and returns `409` for stale concurrent order.
- Budget summaries show item amounts from saved records, per-day totals, and overall totals grouped by source currency. Conversion calls the owner's existing preferred-currency endpoint. The UI shows target currency, returned rate date/rates, rounding, stale-cache context, and unavailable/incomplete states. It never rewrites source amounts.
- Public search and detail use no-store reads. Public detail shows source-currency totals only. Cloning requires authentication and sends no client-provided owner, visibility, or copied content fields.
- PDF export calls the existing authenticated endpoint with cookie credentials. Activity image upload/list/removal reuses the existing shared media endpoints and their JPG/PNG, 5 MiB per file, and five-image limits. Images are removed before activity deletion so the existing media association cleanup can run.
- Create and update only expose itinerary fields accepted by the backend: title (maximum 100 characters), canonical country codes, and start date. Day UI uses `cityId` values and server-derived dates/numbers. Activity UI uses name, description, local time, cost/currency, and optional shared media; it does not fabricate activity location or category fields that the activity DTO does not support.

## Reference data limitations

The backend has no country or city catalog endpoint. Per the approved integration choice for this issue, country and city selectors derive unique canonical values from `GET /api/airports`. This covers all eight cities in the current seed data. A future canonical city without an airport would not be selectable until a dedicated cities endpoint is added. Currency codes are entered as three-letter values because no currency catalog endpoint is exposed; the backend validates each value against seeded currency reference data and the UI presents backend errors without changing saved amounts.

The itinerary editor includes optional day-level links to the caller's Confirmed/Completed flight bookings and hotel reservations; the existing owner-scoped API resolves their costs in the budget. Blog authoring includes an optional selector for the caller's owned itineraries, and published post details show a summary only when that itinerary is Public. These cross-module controls use their existing APIs without copying source records. The existing PDF endpoint is also integrated.

## Verification

From `frontend`:

```sh
npm run lint
npm test
npm run build -- --webpack
```

From `backend`:

```sh
npm run lint
npm run build
node --test test/itinerary-activities.node-test.cjs
```

The activity integration suite uses a fresh temporary MongoMemoryServer database. It covers the new reorder route's successful persistence and stable IDs, validation, authentication/ownership, concurrent updates, and OpenAPI registration. Frontend tests cover creation validation, guest redirection, cookie-backed client behavior, API path/payload contracts, and public/private itinerary UI integrations.
