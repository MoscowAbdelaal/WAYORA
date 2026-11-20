# ITN-25 manual Swagger scenarios

All scenarios are **PENDING manual execution**. Swagger: http://localhost:4000/api/docs when the backend runs with PORT=4000. Start from backend with npm.cmd run start (or npm run start). Use disposable itineraries and existing authorized hotel inventory; do not delete or reseed team data.

## Setup and first successful search

1. POST /api/auth/login using your account, then GET /api/auth/me. Confirm the itinerary owner ID. Swagger uses browser cookies, not a separately selected user in its Authorize dialog.
2. Create an itinerary with a future start date and seeded countries, for example:

```json
{"title":"ITN-25 Swagger test","countries":["EG","FR"],"startDate":"2027-12-30"}
```

3. POST /api/itineraries/{id}/days four times with these bodies in order, using actual seeded city_id values:

```json
{"cityId":"cairo","notes":"First Cairo day"}
```
```json
{"cityId":"cairo","notes":"Second Cairo day"}
```
```json
{"cityId":"paris","notes":"Paris day"}
```
```json
{"cityId":"cairo","notes":"Return to Cairo"}
```

4. GET /api/itineraries/{id}. Copy cityGroups[0].dayIds[0] as GROUP_A, cityGroups[1].dayIds[0] as GROUP_B and cityGroups[2].dayIds[0] as GROUP_C. These are current derived group selectors, not persisted group IDs.
5. GET /api/itineraries/{id}/hotels with no body and query groupStartDayId=GROUP_A, guests=2, rooms=1, page=1, limit=10. Expect 200, criteria.city.city_id=cairo, checkIn=2027-12-30 and exclusive checkOut=2028-01-01. items:[] is valid if no hotel has matching availability.
6. Compare GET /api/hotels/search using cityId=cairo, countryCode=EG, checkIn=2027-12-30, checkOut=2028-01-01, guests=2, rooms=1, page=1, limit=10. With unchanged inventory, the response should match the itinerary route. For nonempty results, use dates matching existing authorized test inventory; do not create availability blindly.

## Acceptance scenarios

| Test | Exact query/action | Expected | Manual status |
| --- | --- | --- | --- |
| One-day group | groupStartDayId=GROUP_B, guests=2, rooms=1 | 200; Paris, checkIn=2028-01-01, checkOut=2028-01-02 | PENDING |
| Non-consecutive same-city visit | groupStartDayId=GROUP_C, guests=2, rooms=1 | 200; Cairo, checkIn=2028-01-02, checkOut=2028-01-03; not merged with GROUP_A | PENDING |
| Rooms default | GROUP_A, guests=2; leave rooms empty/omitted | 200; criteria.rooms=1 | PENDING |
| Counts and pagination | GROUP_A, guests=4, rooms=2, page=1, limit=1 | 200 with requested counts/limit; only fitting hotels or empty items | PENDING |
| Invalid guests | GROUP_A; guests=0, -1, 1.5 and bad, separately | 400 for each | PENDING |
| Invalid rooms | GROUP_A, guests=2; rooms=0, -1, 1.5 and bad, separately | 400 for each | PENDING |
| Missing required fields | Omit guests, then omit groupStartDayId | 400 for each | PENDING |
| Malformed selector | groupStartDayId=bad, guests=2 | 400 | PENDING |
| Middle-day selector | Use cityGroups[0].dayIds[1], guests=2 | 404; only the first day identifies a group | PENDING |
| Foreign or stale selector | Another itinerary's day ID, or a former group start after a merge/deletion | 404 | PENDING |
| Empty itinerary | A disposable owned itinerary with no days and any valid ObjectId selector | 404 | PENDING |
| Date/location overrides | Add checkIn, checkOut, cityId or countryCode as an extra query field using an HTTP client | 400; fields are intentionally absent from Swagger | PENDING |
| Past itinerary group | Use a disposable itinerary whose selected group starts before today UTC | 400 from existing hotel-search date validation; no shifted dates | PENDING |
| Guest | Logout or use a separate private browser; valid route/query | 401 | PENDING |
| Different account, Private source | Login B; verify B using /api/auth/me; use A's Private itinerary/group | 404 | PENDING |
| Different account, Public source | As A publish disposable source; as B confirm identity and search the group | 200, read-only search | PENDING |
| Privacy revoked | As A make source Private; repeat as B | 404 | PENDING |
| No matching inventory | Valid group with no fitting available hotels | 200, items:[], total:0 | PENDING |

Availability exclusions (blocked room nights, inactive hotel/room, incomplete coverage, confirmed reservations and unexpired holds) should match the direct hotel search with identical criteria. These rules are also covered automatically with isolated fixture data; do not claim manual verification until exercised. Search must not create a reservation or change original itinerary content, prices or budgets.

Record actual HTTP statuses and criteria/results before authorizing a commit or PR.
