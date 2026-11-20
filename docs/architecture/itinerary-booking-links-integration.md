# ITN-27 booking links and itinerary budgets

Scope: [issue #110](https://github.com/MoscowAbdelaal/WAYORA/issues/110), FLT-23 flight confirmation, HTL-19 hotel confirmation, ITN-05 days, ITN-14 budgets and ITN-18 budget display conversion.

## Approved budget policy

The user approved this policy: count each owned Confirmed/Completed booking once per itinerary, allocate its full booked total to the selected day, map hotels to Accommodation and flights to intercityTransport. Pending Payment, Expired and Cancelled bookings do not contribute. Refund accounting remains separate; this feature does not calculate actual cash expenditure net of refunds.

The full flight total covers the booking (including round-trip legs/baggage already included in its total), not each leg separately. A multi-night hotel booking is charged in full to one selected day, not distributed across nights. The same booking may be linked to a different owned itinerary as an independent plan, but not twice within one itinerary. No date/city matching beyond valid day membership is imposed: the owner chooses the allocation day.

## API

| Method / route | Request | Result |
| --- | --- | --- |
| POST /api/itineraries/:id/bookings | {dayId, bookingType:"flight" or "hotel", bookingId} | 201 {_id,dayId,bookingType,bookingId} |
| GET /api/itineraries/:id/bookings | No body/query | 200 {items:[links with dayId]}, including a valid empty array |
| DELETE /api/itineraries/:id/bookings/:linkId | No body | 200 {deleted:true}; removes association only |

All routes require access-cookie authentication and itinerary ownership. All existing itinerary roles follow the same owner-only policy; Administrator has no bypass. Booking ownership is independently checked through userId, including when the itinerary is Public. A Public reader can never link their booking into someone else's itinerary. Bookings are referenced by booking/reservation ID, not flightId, hotelId or a human-readable booking reference.

Malformed/missing DTO fields or injected amount/owner fields return 400. Missing or non-owned itinerary/day/booking/link returns 404; body identifiers must be ObjectIds. Ineligible status, duplicate link or a concurrent day/itinerary change returns 409. Guests/invalid cookies receive 401; forced-password sessions retain 403. Inconsistent authoritative currency/amount or unavailable source persistence returns 503.

## Representation and consistency

Each embedded day stores bookingLinks with only {_id,bookingType,bookingId}. No total, passenger, payment, room, ticket or booking copy is persisted. Existing booking models remain authoritative and unchanged. There is no separate mirror booking collection or migration.

A conditional single-document update checks ownership, day existence and absence of that bookingType/bookingId across all days before appending. Concurrent duplicate requests yield one success and one conflict. A day deleted between validation and write prevents insertion. Booking eligibility is checked before writing and again when costs are read; a concurrent cancellation may leave a reference but contributes no cost at subsequent reads. Cross-collection booking lifecycle transitions are not locked by this read-only association feature.

Removing a link, day or itinerary does not cancel/refund its booking. Embedded links disappear atomically with a day. Stable day IDs preserve links through reorder and start-date changes. To move an allocation, unlink and relink it to another existing day. Unknown/lost-ownership booking references fail closed on budget read (503); the itinerary owner can remove the stale link without needing to modify the booking. Listing references does not claim a booking remains eligible.

## Budget integration

ItineraryBookingsService resolves current eligible source totals and verifies their stored currency against the existing PlatformCurrencyService. Stored PAY-04 integer minor units are converted to exact decimal strings using BigInt division by 100, without floating-point division; invalid/unsafe totals fail explicitly. The existing budget calculator accepts these transient costs as a fourth input: hotel costs use Accommodation; flight costs use intercityTransport. No manual budget or transport entry is created to mirror the booking.

Manual budgets, custom activities and transport entries remain independent sources. The feature cannot infer that a manually entered estimate represents the same real expense; remove/adjust such an estimate yourself if the linked booking replaces it. It never silently edits user budgets to compensate.

The same resolved costs feed owner source-currency summaries, day totals, city-group subtotals and Public detail aggregate totals. ITN-18 converts the resulting budget display using existing source-currency buckets; original PAY-04 booking/cabin/room/payment prices and currencies are never converted or rewritten. Repeated reads do not accumulate costs. Completed stays/flights continue to contribute; an ineligible lifecycle state removes only that source from the next derived totals. A subsequent valid authoritative amount change is reflected on the next read.

## Public privacy and cloning

Public details may publish aggregate itinerary budgets, but omit bookingLinks, booking IDs, booking references, passengers and payment information. The Public pipeline carries ownerId only internally for source ownership validation and removes it before serializing Public responses. Public list summaries do not include booking data.

ITN-21 clones copy manual budget entries, activities and transport as before, but **never copy booking links or manufacture expenses for someone else's paid bookings**. The clone starts with empty bookingLinks and its totals exclude the original author's linked bookings. The clone owner may link their own eligible bookings later. Source-author itinerary attribution is unrelated to booking authorization.

## Verification and workflow

Tests use fresh local MongoMemoryServer databases and stub session issuance/current FX quotes. Booking fixtures use the existing schemas; payment/ticket/notification workflows are not simulated or claimed retested. Existing development/Atlas data and media files are untouched. See [testing report](../testing/itn27-testing-report.md) and [manual Swagger scenarios](../testing/itn27-swagger.md).

Manual acceptance and submission remain separate user-authorized steps. No staging, commit, push, PR or merge is authorized by implementing this feature alone.
