# ITN-21 public itinerary discovery and cloning

Scope: [issue #77](https://github.com/MoscowAbdelaal/WAYORA/issues/77), reusing ITN-20 visibility, ITN-05 days, ITN-10 activities, ITN-14 budgets and ITN-16 transport. No frontend or booking integration is introduced.

## API

| Method / route | Access | Behavior |
| --- | --- | --- |
| GET /api/itineraries/public/search | Guests and authenticated users | Paginated current Public summaries, newest updatedAt first with _id tie-break |
| GET /api/itineraries/public/:id | Guests and authenticated users | Full Public days/activities/budget entries, transport, author, consecutive city groups and exact source-currency budget summary |
| POST /api/itineraries/:id/clone | Authenticated account, all existing itinerary roles | No body required; 201 owned Private clone with attribution and independent embedded records |

Search parameters: page defaults to 1; limit defaults to 10, maximum 50. keyword is at most 100 characters, trimmed and matched literally and case-insensitively against titles and canonical country/city display names. Regex metacharacters are escaped. country is a canonical two-letter uppercase country code; cityId is a canonical city_id. Unknown identifiers return 400. minDuration and maxDuration are inclusive integer bounds from 0 through 60; minDuration greater than maxDuration returns 400. Filters combine with AND; keyword combines title/country/city matches with OR. Empty/no-match results return items:[], total:0. Actual embedded days determine duration and city membership, including records with stale derived summaries.

Country/city names are resolved from shared seeded collections; no itinerary-local catalog or duplicated names. Canonical city-country relationships are validated for filters and clone references. Linked attractions retain their attraction_id and must belong to the day's canonical city; custom activities remain valid.

Search, detail and clone source selection use the same Public/author-availability pipeline. Private, missing, physically deleted, legacy soft-deleted and deactivated/missing-author records are unavailable. Public responses expose only author ID/name, never account email, credentials or ownerId. Public GET responses retain Cache-Control:no-store. Existing mutations remain owner-only; viewing or cloning grants no edit rights to the source. Guests/invalid sessions cannot clone (401); forced-password sessions retain 403. Unavailable source detail/clone returns 404 without disclosing private content.

## Clone content and independence

The clone is a snapshot of the source observed as Public at the source lookup, not a live link. Each request creates a new itinerary; clone requests are not idempotent. Concurrent subsequent edits or visibility changes do not mutate an existing clone. All itinerary-owned clone content is inserted as one MongoDB document, so no partial cross-collection copy is created.

New ObjectIds are assigned to the itinerary, each day, activity, budget entry and transport entry. Transport dayId values are remapped to new day IDs. Dates derive from the copied startDate, with day numbering and city summaries preserved/recomputed. Original Decimal128 amounts and currencies are copied without FX conversion or recalculation into another currency. Optional activity time/cost, custom activities and legacy unresolved cost currencies remain supported. Source ownership, visibility and timestamps are not accepted from clients; the clone belongs to the authenticated account and is always Private initially.

Attribution stores sourceItineraryId, authorId and authorName captured from the source author at clone time. This is historical credit, not an editable source-data link, and survives removal of the source or author. Existing update DTOs do not allow clients to change attribution or ownership. A source's earlier attribution is not copied as if it were the current author; the immediate source author is credited.

Transport costs are embedded and copied with new IDs/remapped days, preserving amount/currency and canonical city references. Activity images are separate GEN-08 media_assets rows keyed by activity ID with uploader ownership and unique physical storageName. They are **not copied or reassigned**: a clone starts with no image associations. Public activity image management remains under the existing owner-only GEN-08/ITN-12 routes. No media file is written, shared or deleted during cloning. This avoids introducing an unsupported physical-file copying/sharing mechanism; media-copy support is outside this issue's required days/activities/budget content.

Public detail returns budget with ITN-14 exact decimal-string source-currency totals. It does not read the viewer's preferred currency or call FXRatesAPI, and does not expose private profile information. The existing ITN-18 owner-only converted-budget endpoint is unchanged.

## Verification

See [testing report](../testing/itn21-testing-report.md) and [manual Swagger scenarios](../testing/itn21-swagger.md). Automated tests use mocked session identity and a fresh local MongoMemoryServer database; real login issuance and manual Swagger acceptance are separate. Existing development/Atlas data and media files are not used by the tests. No commit, push, PR or merge is authorized until the user requests it after manual testing.
