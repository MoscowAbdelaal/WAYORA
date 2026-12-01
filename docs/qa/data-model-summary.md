# WAYORA backend data model used by the seed

This summary describes the Mongoose models and enums reviewed for the QA fixture. It omits unrelated DTO response formatting where it does not define persisted state. The seed only writes values the current models accept.

## Collections and relationships

| Collection/model | Main persisted fields | Relationships and embedded data |
|---|---|---|
| Country | `code`, `name`, optional `currency` | Canonical parent for City; values come from `Countries.csv`. |
| City | canonical `city_id`, `name`, `country_code` | References Country by code. |
| Airport | `iata_code`, name, `time_zone` and reference metadata | Flight departure/arrival fields reference airport IATA codes. |
| Attraction | canonical `attraction_id`, name, city/country references | Itinerary activities refer to attraction IDs. |
| User | name, unique email, phone, preferred currency, salted password hash, role/status, verification and consent flags, provider assignment, timestamps | Provider assignment references an Airline or Hotel depending on role. Login secrets are excluded from API profile output. |
| AuthSession | user, hashed refresh/session material, expiry/revocation metadata | References User; demo fixtures create no active sessions. |
| Airline | name, unique airline code, logo/media, provider status, policies | Flights reference Airline. Cancellation and baggage policies are embedded. |
| Flight | flight number, airline, airport codes, UTC/local schedule, status | Airline reference; cabin inventory/prices are embedded, including capacity, booked and held seat counts. |
| FlightSeatAssignment | flight, cabin, seat ID, booking and passenger IDs, assignment timestamp | Separate optional collection with uniqueness constraints for seat-per-flight and passenger-per-booking. Seed leaves it empty because assignments are optional and booking passenger snapshots do not require seat selection. |
| FlightBooking | user, flight, cabin, booking reference, status, passenger snapshots, totals, holds and lifecycle timestamps | References User, Flight and Cabin ID embedded in Flight. Passengers are embedded snapshots. |
| Hotel | name, address, canonical city/country, description/photos, amenities, ratings, status, policies | City and Country references by canonical IDs; photo/media metadata embedded. |
| HotelRoom | hotel, room type/occupancy, price/currency, availability and blocked periods, held stays, status | References Hotel; periods and active holds embedded. |
| HotelReservation | user, hotel, city/country snapshots, dates/nights, rooms and totals, status, hold/payment/lifecycle timestamps | References User and Hotel; selected room/pricing details are embedded snapshots. |
| HotelReview | hotel, user, completed reservation, rating/text/reply/visibility | References Hotel, User and HotelReservation. |
| Payment | booking type/ID, user, policy acceptance, amount/currency, Stripe-style ID, status and timestamps | References booking/user/policy acceptance. Seed payment IDs are synthetic fixtures and do not contact Stripe. |
| PolicyAcceptance | booking and user, immutable accepted policy snapshot and timestamp | References User and flight/hotel booking; policy text and terms are embedded snapshots. |
| Refund | booking type/ID, user, amount/currency, reason/status, idempotency and retry metadata | References payment/booking/user. Pending retry dates are set far in the future and no payment worker runs in the seed module. |
| FlightBookingChange | booking change request/status details | References a flight booking; optional and left empty unless a real supported lifecycle fixture is needed. |
| BlogPost | author, title/body, tags/status, image references, counters and timestamps | References User; post images and optional itinerary attribution are snapshots/references. |
| BlogComment | post, author, text/status/timestamps | References BlogPost and User. |
| BlogLike | post and user | References BlogPost and User; unique pairing prevents duplicate likes. |
| Itinerary | owner, title, countries, dates, visibility/moderation state, day count/city IDs and timestamps | Days are embedded with activity, budget entries and booking links; transport costs are embedded. Day activities may reference canonical attractions. |
| Favourite | owner, type, target ID, saved timestamp | References a Hotel or Itinerary via polymorphic type and target ID. |
| Notification | recipient, type/category, title/message, optional event/booking IDs, read timestamp | Recipient and related IDs are references represented as strings. |
| ContentReport | reporter, content type/ID, reason, status/resolution fields | References a user and moderatable content target by identifier. |
| AdminAuditLog | administrator actor, action, target type/ID, timestamp and safe metadata | Durable actor/resource identifiers; no secret values. No historical actions are fabricated by the seed. |
| MediaAsset | owner, entity type/ID, storage name, MIME/size/URL/slot/status | Entity owner references are identifiers. Seed media resolves to a local static SVG. |

## Core enum values

- `UserRole`: Registered User, Administrator, Hotel Moderator, Airline Moderator.
- `AccountStatus`: Active, Suspended, Deactivated.
- `ProviderStatus`: Active, Deactivated. `ProviderType` identifies Hotel or Airline.
- `FlightStatus`: Scheduled, Departed, Cancelled.
- `FlightBookingStatus`: Pending Payment, Confirmed, Completed, Expired, Cancelled.
- `HotelReservationStatus`: Pending Payment, Confirmed, Completed, Expired, Cancelled.
- `CabinType`: Economy, Premium Economy, Business, First.
- `PaymentStatus`: Pending, Failed, Succeeded, Cancelled, Refund Required.
- `RefundStatus`: Pending, Refunded, Failed. Refund reasons and booking type are constrained enums in `refund-status.ts`.
- `BlogPostStatus`, `ReportStatus`, `MediaAssetStatus`, `NotificationCategory`, `NotificationType`, `FavouriteType`, booking-change and itinerary transport/type fields are also schema constrained; the seeder imports their declared enums/constants rather than inventing values.

## Validations and limits affecting fixture data

## Required versus optional core fields

The table above lists the main persisted fields. In the schemas, fields marked required are enforced at model creation; defaulted/nullable values are optional at creation or are filled by schema defaults.

- **Reference data:** Country requires `code` and `name` (`currency` defaults to null); City requires `city_id`, `name`, and `country_code`; Airport requires `iata_code`, `name`, `city_id`, `country_code`, and IANA `time_zone`; Attraction requires `attraction_id`, `name`, and `city_id`.
- **User:** requires `name`, unique `email`, `passwordHash`, and `termsAndPrivacyConsent`. Phone, reset/verification secrets, lock state, and provider assignment are nullable/optional; role/status, verification, currency, failed-login count, and forced-password-change have defaults.
- **AuthSession:** requires user, unique secret hash, expiry, and session metadata; revocation timestamp defaults to null.
- **Airline:** requires name, unique airline code, and a logo containing `assetId` and `url`; status defaults Active; cancellation and baggage policies default null.
- **Flight:** requires flight number, airline, departure/arrival IATA codes, departure/arrival timestamps, local date, and status; departed/cancelled actor/timestamps default null, and cabins default to an empty array.
- **FlightBooking:** requires user/flight/cabin references, trip type, seat count, passenger snapshots, amount/currency and lifecycle status; return references, booking reference/idempotency metadata and lifecycle timestamps can be null/defaulted according to state.
- **Hotel:** requires name, address, canonical city/country, description, photos, star class and amenities; check-in/out times and cancellation policy default null; status defaults Active, rating defaults null and review count defaults zero.
- **HotelRoom:** requires hotel, name/type, beds, occupancy, nightly price and currency; availability/blocked periods and held stays default empty; status defaults Active.
- **HotelReservation:** requires user/hotel references, location snapshots, check-in/out, night count, room snapshots, amount/currency, status and hold expiry; cancellation/payment/completion fields default null.
- **HotelReview:** requires hotel/user/reservation, integer rating from 1 to 5; text defaults empty, reply/moderation metadata default null/false.
- **Payment:** requires booking type/reference, user, policy acceptance, hold expiry, amount/currency and payment status; Stripe payment ID defaults null.
- **PolicyAcceptance:** requires booking type/reference, user, policy revision, acceptance time and immutable snapshot.
- **Refund:** requires booking/user, amount, positive percentage, reason, idempotency key and status; Stripe/refusal/retry metadata is nullable/defaulted.
- **BlogPost:** requires title/body/status/author; tags/images default empty, counters default zero, itinerary/deletion/moderation fields are optional or nullable. BlogComment requires post/author/content; BlogLike requires post/user.
- **Itinerary:** requires title, countries, start date and owner; visibility defaults Private, days/transport/city IDs default empty, count defaults zero, moderation/attribution fields are optional. Embedded days require a city ID; day notes and activities/budgets/booking links default empty.
- **Favourite:** requires owner, target type and target ID. **Notification:** requires recipient/type/category/title/message; event, booking and read fields are optional. **ContentReport:** requires reporter/content type/content ID/reason; resolution data is nullable/defaulted.
- **MediaAsset:** requires entity type/ID, owner, unique storage name, MIME type, size, URL and slot; status defaults Pending. **AdminAuditLog:** actor, action, target type/ID and timestamp are required; optional metadata excludes secrets.

## Authorization and indexes

- `@Authorize(Role...)` composes the access-token and role guards. `@Authorize()` permits any authenticated role; controller methods with no auth decorator are public unless a controller-level guard is present. Owner/provider assignment checks are enforced separately by services and are not inferred from role names alone.
- The frontend route guard uses the four persisted roles and its route-access rules. It is a usability layer; backend guards and service ownership checks remain authoritative.
- Important unique constraints include User email, Airline code, canonical reference identifiers, auth-session secret hash, hotel/blog relation identities where declared, refund idempotency identity, and media storage name. Flight seat assignments have unique flight/cabin/seat and booking/passenger pairs. Booking, report, favourite, and interaction indexes are described in their schemas; the seed calls model initialization before inserts so schema indexes apply.

- User emails and provider/reference identifiers have unique indexes. IDs generated by the fixture are deterministic; passwords use the application's salted `scrypt` hasher.
- Flight cabin capacity is tracked with `totalSeats`, `bookedSeats`, and `heldSeats`; seed verification rejects `bookedSeats + heldSeats > totalSeats`.
- Flight and hotel booking money values must match the referenced fare/room line items and supported currency.
- Hotel review ratings are 1–5 and are attached only to completed reservations.
- Itinerary day count is capped at 60; day city IDs and attraction references must be valid.
- Hotel availability/blocked dates, booking holds and lifecycle timestamps are subject to model/service invariants; verification checks fixture date ordering, live pending holds, completion timestamps and room references.

## Real roles and unsupported data

Only the four persisted user roles listed above are used. The canonical place data currently includes eight cities and airports but no coordinate columns in the inspected reference schemas. Support messages also have no persisted model in the registered backend modules. The seed does not fabricate coordinates, map data, or support-message records.
