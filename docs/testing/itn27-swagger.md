# ITN-27 manual Swagger acceptance

All scenarios are **PENDING** manual verification. Swagger is http://localhost:4000/api/docs when PORT=4000. Use disposable itinerary records and your own test bookings. No reference seeding, direct status edits or database deletion is needed.

## Setup

1. POST /api/auth/login with registered account A, then GET /api/auth/me to confirm its ID/role. Switching Swagger's Authorize UI does not switch the browser cookie identity.
2. GET /api/flight-bookings and GET /api/hotel-bookings. Select an owned Confirmed or Completed booking of each type. Copy each record's _id (not flightId/hotelId), totalAmount.value and totalAmount.currency. If none exist, complete the existing test-mode booking/payment confirmation workflow; do not forge confirmation by editing MongoDB. PLATFORM_CURRENCY must agree with authoritative stored booking currencies; do not change it merely to bypass a mismatch.
3. POST /api/itineraries:

```json
{"title":"ITN-27 test","countries":["US","FR"],"startDate":"2030-12-01"}
```

4. Add two days through POST /api/itineraries/{id}/days with {"cityId":"new_york","notes":"Flight allocation"} and {"cityId":"paris","notes":"Hotel allocation"}, using your actual seeded IDs. Save the itinerary/day IDs. Optional manual budget/activity/transport entries may be added to establish a baseline; save GET /api/itineraries/{id}/budget-summary before linking.

## Link and budget checks

POST /api/itineraries/{id}/bookings, as A:

```json
{"dayId":"<first-day-id>","bookingType":"flight","bookingId":"<owned-flight-booking-id>"}
```

Expect 201 with link _id, dayId, bookingType and bookingId. Save the link ID.

```json
{"dayId":"<second-day-id>","bookingType":"hotel","bookingId":"<owned-hotel-booking-id>"}
```

Expect 201. The complete booked total is allocated to the selected day once. GET /api/itineraries/{id}/bookings returns both references. GET /api/itineraries/{id}/budget-summary must add flight totalAmount.value / 100 to intercityTransport and hotel totalAmount.value / 100 to Accommodation in the original currency. For example 12550 USD contributes exactly "125.50", not "12550.00". Multi-leg/multi-night totals are not charged repeatedly.

| Scenario | Exact action | Expected result | Manual status |
| --- | --- | --- | --- |
| Repeat reads | GET budget-summary twice | Same exact category/day/itinerary totals; no accumulation or extra manual entries | PENDING |
| Group subtotals | GET /api/itineraries/{id} | Selected city group includes the booking's full allocated cost | PENDING |
| Budget conversion | GET /api/itineraries/{id}/budget-summary/converted | Existing preferred-currency display includes linked costs; original booking amounts/currency remain unchanged | PENDING |
| Duplicate same/different day | Repeat POST for the same type/bookingId, then change dayId | 409; one contribution only | PENDING |
| Ineligible booking | POST using an owned Pending Payment, Expired or Cancelled record, if available | 409; no link inserted | PENDING |
| Wrong booking owner | As A, POST with a known test booking owned by B | 404; no information disclosed | PENDING |
| Wrong itinerary owner | Login B; confirm /api/auth/me differs; POST/GET/DELETE using A's itinerary | 404 even when the itinerary is Public | PENDING |
| Guest/invalid session | Logout or use a separate private browser; POST | 401 | PENDING |
| Invalid body | bookingType="other", dayId="bad" or bookingId="bad", separately | 400 | PENDING |
| Injected totals | Add amount:123 or ownerId to a valid POST body | 400; no client-assigned owner/cost | PENDING |
| Wrong day | Use another itinerary's valid day ID | 404 | PENDING |
| Missing reference | Use a nonexistent valid ObjectId for itinerary/booking, or a flight booking ID with bookingType="hotel" | 404 | PENDING |
| Reorder/start-date edit | Move the linked day and change itinerary startDate using existing APIs | Link remains with the same day ID; dates/group placement refresh; total unchanged | PENDING |
| Unlink | DELETE /api/itineraries/{id}/bookings/{linkId} | 200 {deleted:true}; next budget excludes that cost; booking status/amount unchanged | PENDING |
| Delete allocated day | DELETE /api/itineraries/{id}/days/{dayId} with {"confirm":true}, using only the disposable test day | 200; its embedded references disappear and totals refresh; booking is not cancelled | PENDING |
| Public privacy | Publish A's test itinerary, then GET /api/itineraries/public/{id} anonymously | Aggregate costs are included, but no bookingLinks, booking IDs, passenger or payment records | PENDING |
| Clone privacy | As B, POST /api/itineraries/{id}/clone for A's Public source | Private clone has no booking links; original paid-booking costs are not copied; original bookings unchanged | PENDING |

For lifecycle recalculation, only use actual disposable test-mode bookings through existing cancellation/payment APIs if you intend those actions. Do not cancel real bookings or edit database statuses to force a test; isolated automated tests cover cancellation, completed states, corruption and races. Cancelled/Pending/Expired records stop contributing on read; refunds/net cash accounting are outside ITN-27.

Record actual statuses/totals and report them before authorizing any commit or PR.
