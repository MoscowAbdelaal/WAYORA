# ITN-25 hotel search from itinerary city groups

Scope: [issue #78](https://github.com/MoscowAbdelaal/WAYORA/issues/78), reusing HTL-11 (#50), ITN-09 (#62), canonical country/city reference data and existing itinerary access rules.

## Request and response

GET /api/itineraries/:id/hotels requires an access cookie. Query fields:

| Field | Rules |
| --- | --- |
| groupStartDayId | Required MongoDB ObjectId string; select cityGroups[].dayIds[0] from the current itinerary detail |
| guests | Required integer, at least 1; inherited from SearchHotelsQueryDto |
| rooms | Optional integer, at least 1; shared hotel search defaults to 1 |
| page | Optional integer, at least 1; defaults to 1 |
| limit | Optional integer 1–50; defaults to 10 |

No request body is needed. The strict global validation pipe rejects location/date overrides such as cityId, countryCode, checkIn or checkOut. Swagger documents all count/pagination fields as integers.

The response is the existing HotelSearchResponseDto unchanged: items, total, page, limit, totalPages and criteria, including canonical city/country display data and the derived checkIn/checkOut/guests/rooms. No results is a valid 200 with items:[]. Results are search availability, not a reservation or inventory hold. Cache-Control:no-store is retained.

## Group selection and dates

Groups remain derived; no competing persisted group model or identifier is introduced. A selector is the first day ID of a current consecutive same-city group. Middle days, days of another itinerary and obsolete selectors after group merging/deletion return 404. Reload detail after itinerary edits/reordering: if the selected first day remains a group start, it selects the current group and dates. A later return to the same city is a separate group.

checkIn is group.startDate. checkOut is the UTC calendar day after group.endDate, making the stay exclusive at checkout. One-day groups produce one-night stays. UTC date arithmetic handles leap days, month ends and year ends without local DST offsets. For example, a group spanning 2026-12-31 and 2027-01-01 searches [2026-12-31, 2027-01-02).

## Access and reference data

The adapter first reuses ItinerariesService.detail for owner-only access. An ordinary 404 may fall back to existing publicDetail rules, allowing authenticated readers of an available Public itinerary. Private non-owners receive 404, including Administrator accounts; no role bypass is added. Missing/Private/deactivated-author Public sources remain unavailable to non-owners. Reference/database failures are propagated rather than bypassed through fallback. All existing authenticated itinerary roles may use this read-only route. Guests/invalid sessions receive 401 and forced-password sessions retain 403.

Canonical IDs come from the selected group's resolved city record, not client-provided city names: city.city_id and city.country_code are passed to HotelSearchService. Existing hotel location validation checks both seeded records and their relationship. Missing/inconsistent itinerary references return explicit errors (503 for missing itinerary reference data; 400 for a canonical relationship rejected by hotel search). There is no new city catalog, fuzzy city matching or duplicated display data.

## Search reuse

ItineraryHotelSearchService performs only access, group selection and date derivation. HotelSearchService.search remains the sole search algorithm. Its existing HotelRoomsService and reservation guard enforce Active hotels/rooms, full-stay coverage, blocked nights, confirmed reservations, unexpired Pending Payment holds, capacity, room count and pagination. Past check-ins are rejected with 400 by the existing UTC-date rule; dates are not silently shifted to today.

ItinerariesModule imports the existing HotelsModule and registers the adapter service/controller. AppModule passes the same dynamic HotelsModule instance to both root and itinerary imports, avoiding duplicate booking guards/controllers under Nest reference-based module identity. Existing ConfigModule settings are initialized before constructing that shared module, preserving environment-driven model registration. No hotel service, availability algorithm, database schema, booking/pricing logic or dependency version is changed. The read-only adapter does not update itineraries, room prices or reservations.

## Verification and workflow

See [testing report](../testing/itn25-testing-report.md) for acceptance mapping and commands, and [Swagger scenarios](../testing/itn25-swagger.md) for manual acceptance. Automated tests use new local MongoMemoryServer databases and stub only session issuance/current time; hotel search, room availability and reservation overlap logic run against real isolated records. No live Atlas/development data is used.

Manual tests remain pending. Leave changes unstaged/uncommitted/unpushed until the user authorizes submission after Swagger testing.
