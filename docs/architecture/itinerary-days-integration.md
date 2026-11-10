# Itinerary days (ITN-05, NEW-05)

Dependencies: ITN-01 (#41), canonical city reference seeding (#39). NEW-05 is a requirement ID, not an issue number.

## API

- `POST /api/itineraries/:id/days`: body `{ "cityId": "cairo", "notes": "Museum visit" }`. cityId is required; notes is an optional string defaulting to empty. Returns 201 with the enriched itinerary, including all days.
- `PATCH /api/itineraries/:id/days/:dayId`: body contains cityId, notes, or both. Empty updates are rejected. Empty-string notes clear the notes. Returns 200 with the enriched itinerary.

Both routes run the existing access-cookie authentication and role guards. All authenticated roles can manage only their own itinerary. The owner is resolved from the session and included in every lookup and write. Missing/non-owned itineraries and missing/malformed day IDs return 404. Invalid bodies, unknown city IDs, orphaned city-country references and a full 60-day itinerary return 400. A concurrent write losing the final available slot returns 409; reload before retrying. Missing database/reference models return 503. No role has an ownership bypass.

cityId must exactly match the canonical Cities.csv city_id. The selected city's country_code must resolve to a canonical seeded Country.code. Identifiers are stored unchanged; display names are read from reference data. Cities are not restricted to itinerary.countries because the supplied day requirements do not impose that restriction. There is no new competing reference list.

## Persistence and reuse

Days are embedded in the existing Itinerary schema as `{ _id, cityId, notes }`. A reusable deriveItineraryDays helper adds dayNumber (one-based array position) and date (UTC date-only ISO string) based on startDate. Dates and day numbers cannot be set by clients and are not separately persisted. Changing an itinerary's startDate through ITN-01 immediately reconciles subsequent list/detail/day responses; no separate date migration or stale-date update is needed. Future activity and budget code should reuse the stable day _id and the derivation helper, and must perform the same ownership check.

An atomic pipeline appends/updates embedded days and recalculates numberOfDays and distinct cityIds in the same document. Appends include a server-side size < 60 condition, so simultaneous appends at 59 days can add only one day. Notes and city values enter the pipeline via $literal to prevent interpreting text as aggregation expressions. The schema repeats the 60-day bound for regular document saves. Missing legacy days normalize to an empty array; no changes are made to activity, budget, deletion, reordering, visibility or public-search APIs.

## Verification

Unit tests cover city/country validation, ownership across all roles, payload checks, leap-year/year-boundary dates, and the 60-day boundary/query predicate. HTTP tests exercise real guards, DTO validation with production implicit-conversion settings, controller and service. Isolated MongoDB integration tests verify actual aggregation persistence, concurrent appends at 59 days, canonical city changes, and derived-date reconciliation after a start-date edit. No Atlas data is used.

Manual acceptance scenarios: docs/testing/itinerary-days-swagger.md.
