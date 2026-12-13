# WAYORA Preliminary API Contracts

## Empty list and search results (GEN-04)

A valid list or search with no matching records returns HTTP `200` and an empty array using the endpoint's established response shape. Paginated responses retain their usual metadata with `total: 0` and `totalPages: 0` (and `hasNextPage`/`hasPreviousPage` set to `false` when that endpoint exposes those fields). Search endpoints also retain their requested `criteria` and applied `filters`. For example, a no-match flight search returns `items: []` with its criteria and filters, and an empty admin account page returns `accounts: []` with zeroed nested pagination metadata. See `api-conventions.md` §3 for complete JSON examples.

Authorization and ownership checks still run for empty results. Invalid queries, unavailable database/reference data, and missing individual resources continue to return their documented errors; they are not treated as empty collections.

This document maps the official endpoints specified in Section 8 of the Project Description to requirement IDs in `Final_ SP1_Reviewed_Requirements.xlsx`.

> [!NOTE]
> Exact field names, limits, and request/response payloads not explicitly defined in the official requirements sheet are marked as **[PROPOSED — TEAM APPROVAL REQUIRED]** to guide alignment before feature development begins.

---

## 1. Authentication & Accounts (Owner: Moscow)

| Method | Endpoint | Requirement | Auth / Role | Description |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | ACC-01, ACC-03 | Guest | Registers a new traveler account with terms consent |
| `POST` | `/api/auth/login` | ACC-04, ACC-05, ACC-10 | Guest | Authenticates a user, sets access/refresh cookies, enforces 5-attempt lockout, and safely returns an optional application route |
| `POST` | `/api/auth/refresh` | ACC-06 | Refresh cookie | Rotates the refresh cookie and issues a new access cookie |
| `POST` | `/api/auth/logout` | ACC-06 | Refresh cookie | Revokes the refresh token and clears authentication cookies |
| `GET` | `/api/auth/me` | ACC-04, ACC-06, ACC-19 | Access cookie | Returns the authenticated profile and extends the 30-minute idle timeout |
| `GET` | `/api/auth/verify-email` | ACC-02 (Bonus) | Guest | Verifies email token |
| `POST` | `/api/auth/forgot-password` | ACC-07 (Bonus) | Guest | Initiates email reset link |
| `POST` | `/api/auth/reset-password` | ACC-07 (Bonus) | Guest | Resets password using token |
| `PATCH` | `/api/auth/change-password` | ACC-08 | Any authenticated | Changes password with current password verification |
| `GET` | `/api/auth/me` | ACC-04, ACC-11 | Any authenticated | Returns authenticated user profile and roles |
| `GET` | `/api/users/me` | ACC-09, ACC-11 | Any authenticated | Returns the authenticated user's profile details |
| `PATCH` | `/api/users/me` | ACC-09 | Any authenticated | Updates name, phone number, and preferred currency |
| `DELETE`| `/api/users/me` | ACC-12 | Registered User | Deactivates the authenticated account after confirmation; blocks upcoming Confirmed bookings |

The ACC-09 profile endpoints use the access-token cookie to identify the user; they do not accept a target user ID. `PATCH /api/users/me` accepts any non-empty subset of `name`, `phoneNumber`, and `preferredCurrency`. Currency codes are normalized to uppercase and validated against the distinct `currency` values in the seeded `countries` reference collection, sourced from the official `Countries.csv` dataset (#39). The API does not publish a static currency enum. An unsupported code returns a field-level `400`; currency updates return `503` if the country reference collection is unavailable or has not been seeded. Name-only and phone-only updates do not depend on country reference data.

**Account deactivation (ACC-12).** `DELETE /api/users/me` is restricted to the authenticated Registered User and requires `{ "confirmDeactivation": true }`. The backend blocks deactivation with `409` while the user has an upcoming Confirmed flight or hotel booking; on success it marks the account Deactivated and revokes sessions. Deactivated users cannot log in. Their public blog feed/search/detail posts and public itineraries are hidden. Retained comments and hotel reviews display `authorName: "Deleted user"`; public hotel-review responses omit reviewer IDs and reservation IDs.

`GET /api/admin/accounts` is restricted to administrators. It accepts optional `search` (case-insensitive name or email), `role`, `status`, `page` (default `1`), and `limit` (default `20`, maximum `100`) query parameters. Search, role, and status filters are combined. The response contains `accounts` with only `name`, `email`, `role`, `status`, and `registrationDate`, plus `pagination` metadata (`page`, `limit`, `total`, `totalPages`, `hasNextPage`, and `hasPreviousPage`).

**In-app notifications (GEN-01).** Authenticated accounts of every role may use `GET /api/notifications` to retrieve their newest-first notification list, `GET /api/notifications/unread-count` to retrieve `{ count }`, and `PATCH /api/notifications/:notificationId/read` to mark one of their own notifications read. The notification inbox is available at `/notifications`; the signed-in header shows an unread badge and updates it after a notification is marked read. The API scopes all reads and updates to the authenticated account. Supported events include booking confirmation/cancellation, refund status, flight schedule changes, and account/provider suspension.

`GET /api/admin/bookings` is restricted to administrators and is read-only. It accepts optional `bookingType` (`flight` or `hotel`), source-defined `status`, inclusive ISO 8601 `dateFrom` and `dateTo` bounds, `page` (default `1`), and `limit` (default `20`, maximum `100`). Date bounds filter bookings whose service dates overlap the range. The response contains booking reference, booking type, user and provider identifiers/names, service dates, amount/currency, source status, and the same `pagination` metadata as the account listing. Flight and hotel modules supply read-only adapters over their existing records; missing adapters fail closed with `503` rather than returning a partial list.

`POST /api/admin/users/:id/reset-password` is restricted to administrators. It accepts `{ "temporaryPassword": "TempPass2026" }`, requires at least 8 characters with at least one letter and one digit, and supports registered users, hotel moderators, and airline moderators. Success returns a message only; the temporary credential is never included in the response. The target account is marked `mustChangePassword: true`. Login responses expose this boolean so clients can route the account holder to `PATCH /api/auth/change-password`; ordinary protected endpoints return `403` until a valid new password is set. Forced-change sessions may call `GET /api/auth/me` to restore the authenticated identity and `PATCH /api/auth/change-password` to set a new password. The change-password endpoint verifies the current password, enforces the same minimum password rules, clears the flag, revokes existing sessions, and requires login again.

`POST /api/admin/moderators` is restricted to administrators. It accepts `name`, `email`, `role` (`Hotel Moderator` or `Airline Moderator`), `providerId`, and `temporaryPassword`. The role determines which provider `providerId` must identify; the request cannot assign both provider types. The server confirms the provider exists, stores its ID in the single role-interpreted `assignedProviderId` field, normalizes the email, rejects duplicate addresses, and hashes the temporary password with the shared salted scrypt hasher. The account is active and marked `mustChangePassword: true`. The success response contains safe account fields only; the temporary password and hash are never returned. Hotel existence is checked against the `_id` in the `hotels` collection. `GET /api/auth/me` includes `assignedProviderId` when the account document stores one. That value is the provider id already saved on the user. The hotel management screen uses it to open the assigned hotel. Hotel and room changes are still authorized by the hotel services against the same stored assignment, so a hotel id in the page address does not grant access.

When SMTP is configured, the account creation flow also sends a moderator invitation email containing the normalized email and temporary password. `SMTP_TEST_INBOX` redirects development mail to the configured test inbox. Email delivery failures are logged without credentials and do not fail the account creation response.

**Email notifications (GEN-01-B).** Every persisted GEN-01 in-app notification type (`booking_confirmation`, `booking_cancellation`, `refund_update`, `flight_schedule_change`, `account_suspension`, and `provider_suspension`) is delivered to the account email when SMTP is configured. The in-app notification is written first and remains available if SMTP is disabled or unavailable. Delivery failures never surface SMTP credentials, tokens, or stack traces to API clients. See `docs/setup/local-development.md` for test-inbox configuration.

**Forgot password (ACC-07).** `POST /api/auth/forgot-password` accepts `{ email }` without authentication and always returns `200` with the same generic message, whether or not the normalized address belongs to an eligible account. For an existing non-deactivated account, the server replaces any prior reset token with a cryptographically random token hash expiring after 30 minutes and sends the raw token only through the configured test-inbox SMTP flow. `POST /api/auth/reset-password` accepts `{ token, newPassword }`; a valid token updates the salted password hash, clears the token, and revokes existing sessions. Invalid, expired, already-used, or superseded tokens return the same `400` response and do not change the password.

`POST /api/auth/login` accepts an optional `returnTo` application route for ACC-10. The backend accepts only an allow-listed, relative browser route (for example `/flight-bookings/hold`, `/posts/new`, or `/reviews/hotel-1`); external URLs, protocol-relative URLs, `/api` routes, control characters, and unknown application routes return a field-level `400`. On successful authentication, the response echoes the normalized `returnTo` value so the frontend can navigate there. Failed authentication never echoes or executes the destination. Protected APIs still enforce their own access-token guards and do not rely on the return route for authorization.

**Email verification (ACC-02).** Registration creates a registered user with `emailVerified: false`, stores only a SHA-256 hash and expiry for the verification token, and sends the raw token only in the verification email. `GET /api/auth/verify-email?token=...` atomically marks the address verified and clears the token fields. Invalid, expired, and already-used tokens return the same `400` response. Legacy accounts without the field are treated as verified for backward compatibility. Flight and hotel booking creation reject an authenticated registered user whose email is not verified with `403`.

The administrator account is created only by the setup seed (`npm run seed`) using the uncommitted `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and optional `ADMIN_NAME` environment values (ACC-18). The public registration endpoint never accepts an administrator role. The seed is idempotent by normalized email, stores a salted `scrypt` password hash, and rejects an email that already belongs to a non-administrator account.

Validation failures across the API return HTTP `400` with a `message` array and an `error` array of `{ field, messages }` records. Multiple invalid fields are included together where available; nested fields use dotted paths. Unexpected server errors return a generic message and do not expose stack traces, secrets, or internal implementation details.

**Pagination (GEN-05).** Paginated list endpoints accept one-based `page` and `limit` query parameters. The default limit is 10 records; each endpoint validates positive integer values and its documented maximum. Responses expose `items` (or the endpoint-specific collection name), `total`, `page`, `limit`, and `totalPages`; administrative pages additionally expose `hasNextPage` and `hasPreviousPage`. Filtering and deterministic sorting are applied before database-level `skip`/`limit`, so navigating pages preserves the active criteria without intentional duplicates.

**Direct content moderation (GEN-10).** Administrators may `GET /api/admin/content/{type}/{id}` to inspect an explicitly projected content record, including hidden content, and may `PATCH /api/admin/content/{type}/{id}/hide` or `DELETE /api/admin/content/{type}/{id}` for `post`, `comment`, `review`, and `itinerary` content. Hidden owners can read their own post through `GET /api/posts/mine/{id}`, comment through `GET /api/comments/{id}`, review through `GET /api/hotels/reviews/mine/{reviewId}`, and itinerary through `GET /api/itineraries/{id}`. These owner reads do not include another user's content. Hide operations persist a moderation marker; public post details/search/lists, nested post comments, attached itinerary summaries, public itineraries, and hotel-review reads exclude marked content. Direct requests for a hidden post or its comments return the same not-found response as unavailable public content. Every successful operation creates an append-only audit record. Invalid, missing, repeated, and unauthorized operations are rejected; no restore endpoint is exposed. Post and itinerary deletion preserves identity through soft moderation state, while comments and reviews are removed after their successful target operation.

---

The account status endpoints accept no request body and return `{ id, status }`. They support registered users and hotel/airline moderators. Only `Active` accounts can be suspended and only `Suspended` accounts can be reactivated; administrators and deactivated accounts cannot be changed through these routes. Suspensions create an in-app account notification and an append-only administrative audit record, and revoke the target's existing sessions. Suspended accounts cannot log in. Suspension does not alter existing bookings, and the user's content remains visible unless hidden under GEN-10. Account deactivation remains a separate lifecycle that can hide public content.

Provider status endpoints accept `type` (`airline` or `hotel`) and a provider ID, with no request body. They set the provider's persisted `status` to `Deactivated` or `Active`, notify assigned moderators and users with active bookings on deactivation, and append an administrative audit record. A legacy provider with no `status` is treated as `Active`. Deactivated providers are excluded from search and cannot receive new bookings; existing Confirmed bookings remain unchanged. See `docs/architecture/provider-status-integration.md` for the integration behavior.

`GET /api/admin/audit-logs` is an administrator-only, read-only endpoint for GEN-07. It accepts optional `action` and `targetType` filters and bounded `page`/`limit` pagination (maximum 100). Records expose only actor ID, action, target type, target ID, and occurrence time; audit records cannot be modified or deleted through the API. Audit writes occur after successful account/provider status changes and fail closed with `503` when persistence is unavailable. The current backend has no administrator resource-deletion module; future covered deletions must add an action and record it after success.

## 2. Platform Administration (Owner: Moscow)

| Method | Endpoint | Requirement | Role | Description |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/admin/moderators` | ACC-13 | Admin | Creates moderator account linked to 1 hotel or airline |
| `GET` | `/api/admin/accounts` | ACC-14 | Admin | Paginated list of accounts with search/filter |
| `PATCH` | `/api/admin/accounts/:id/suspend` | ACC-15, ACC-16 | Admin | Suspends user or moderator account |
| `PATCH` | `/api/admin/accounts/:id/reactivate`| ACC-15, ACC-16 | Admin | Reactivates user or moderator account |
| `PATCH` | `/api/admin/providers/:type/:id/deactivate` | ACC-15 | Admin | Deactivates an airline or hotel provider |
| `PATCH` | `/api/admin/providers/:type/:id/reactivate` | ACC-15 | Admin | Reactivates an airline or hotel provider |
| `GET` | `/api/admin/bookings` | ACC-17 | Admin | Read-only list of all flight & hotel bookings |
| `GET` | `/api/admin/bookings/analytics` | BON-01 | Admin | Booking counts and net revenue per provider |
| `GET` | `/api/admin/reports` | GEN-09, GEN-10 | Admin | Paginated list of open content reports |
| `PATCH` | `/api/admin/reports/:id` | GEN-10 | Admin | Resolves report (dismiss, hide, or delete) |
| `DELETE`| `/api/admin/content/:type/:id` | GEN-10 | Admin | Direct administrative content deletion |
| `GET` | `/api/admin/audit-logs` | GEN-07 | Admin | Read-only audit trail of administrative actions |
| `POST` | `/api/admin/users/:id/reset-password` | ACC-07a | Admin | Resets user/moderator password to temporary password |

### Administrative booking and revenue analytics (BON-01)

`GET /api/admin/bookings/analytics?dateFrom=2026-11-01&dateTo=2026-11-30` requires an administrator access cookie. Both query parameters are required calendar dates in `YYYY-MM-DD` format. The report includes bookings created from midnight UTC on `dateFrom` up to midnight UTC after `dateTo`. Both dates may be the same. Missing, malformed, impossible, or reversed dates return `400`. Missing or invalid authentication returns `401`, and other authenticated roles receive `403`.

- **Booking count** includes every stored flight booking and hotel reservation created in the period, regardless of its current status. A round trip counts once under the outbound flight's airline. Hotel reservations count under the booked hotel.
- **Net revenue** sums verified `Succeeded` payment amounts for those bookings and deducts matching `Refunded` amounts. Pending and failed payments, late captures marked `Refund Required`, and booking price estimates contribute zero.
- The period filters on booking `createdAt`. The report uses payment and refund statuses at request time, so later settlements can update a previous period's revenue.
- Revenue is returned in integer minor units of the configured `PLATFORM_CURRENCY`. An unavailable currency configuration, mismatched currency for a counted payment or refund, missing booking-to-provider association, or total outside the supported safe integer range returns `503`.

The response provides one row per booking type and provider, sorted by type, provider name, and provider ID. A missing provider profile leaves `providerName` as `null`. A period without bookings returns `200` with the requested `period` and an empty `providers` array.

The administrator dashboard displays these results in **Dashboard → Booking overview**. Choose the UTC start and end dates and select **Apply period**. Each row shows provider, booking type, booking count, and net revenue. The dashboard uses this endpoint's existing administrator authorization and does not add a second analytics calculation.

```json
{
  "period": { "dateFrom": "2026-11-01", "dateTo": "2026-11-30" },
  "providers": [
    {
      "bookingType": "hotel",
      "providerId": "64b64c318107fc5aca842a27",
      "providerName": "Example Hotel",
      "bookingCount": 3,
      "revenue": { "value": 12500, "currency": "EGP" }
    }
  ]
}
```

---

## 3. Flight Management & Search (Owner: Sokkary)

All platform transaction amounts use `PLATFORM_CURRENCY`, validated against the seeded `Countries.csv` currencies. Flight cabin price responses include `currency`, and admin booking amounts use `{ value, currency }`. Clients cannot choose a transaction currency. Hotel, booking, payment, and refund modules must use the shared representation when implemented. Itinerary budget currencies and conversions remain separate (ITN-18). See `docs/architecture/platform-currency.md`.

| Method | Endpoint | Requirement | Role | Description |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/airlines` | FLT-01 | Admin | Creates airline profile |
| `GET` | `/api/airlines/:id` | FLT-01 | Public | Retrieves airline profile |
| `PATCH` | `/api/airlines/:id` | FLT-01 | Airline Mod | Updates airline profile (name, code, logo) |
| `GET` | `/api/airports` | FLT-02, FLT-11 | Public | Predefined list of airports with IANA time zones |
| `POST` | `/api/flights` | FLT-03 | Airline Mod | Creates flight in airport local time, stored in UTC |
| `GET` | `/api/flights/search` | FLT-11, FLT-12, FLT-15 | Public | Searches scheduled flights: one-way (FLT-11), round-trip (FLT-12), price filter and sorting (FLT-15) |
| `GET` | `/api/flights/mine` | FLT-03/04/05/06/08, FLT-30 (#236) | Airline Mod | Implemented: the moderator's own airline flights in every status, paginated (10), with cabin inventory and baggage rules |
| `GET` | `/api/flights/mine/:id` | FLT-03/04/05/06/08, FLT-30 (#236) | Airline Mod | Implemented: one own flight in any status (same shape) for the management screens |
| `GET` | `/api/flights/:id` | FLT-17 | Public | Implemented: flight details, cabin availability, free baggage, and cancellation policy |
| `GET` | `/api/flights/:id/seats` | FLT-28 (Bonus) | Public | Implemented: seat map per cabin with only an `available` flag (additional endpoint supporting seat selection) |
| `PATCH` | `/api/flights/:id` | FLT-05 | Airline Mod | Edits flight times, cabin prices, seat counts |
| `POST` | `/api/flights/:id/cancel` | FLT-06 | Airline Mod | Cancels flight, marks bookings cancelled with 100% refund |
| `POST` | `/api/flights/:id/cabins` | FLT-04 | Airline Mod | Adds cabin category (Economy, Premium, Business, First) |
| `PATCH` | `/api/flights/:id/cabins/:cabinId` | FLT-04, FLT-05 | Airline Mod | Updates cabin seats and prices |
| `PUT` | `/api/airlines/:id/baggage-policy` | FLT-04, FLT-08 | Airline Mod | Sets extra bag price and max extra bags per passenger |
| `PUT` | `/api/airlines/:id/cancellation-policy`| FLT-09 | Airline Mod | Configures days-before-departure cancellation refund tiers |
| `GET` | `/api/flights/:id/bookings` | FLT-29 | Airline Mod | Implemented: the flight's Confirmed, Cancelled and Completed bookings (paged, `?status=`) and seats remaining per cabin |
| `GET` | `/api/flights/:id/passengers/export` | FLT-29 | Airline Mod | Implemented: CSV passenger list of Confirmed and Completed bookings |

The FLT-01 airline profile endpoints use multipart form data. Text fields are `name` and `code`, and the logo goes in the GEN-08 `files` field (exactly one JPG/PNG, 5 MB maximum). Responses are `{ id, name, code, logo: { assetId, url } }`.
- **`POST /api/airlines`**: administrators only (`403` for every other role, `401` without a session). `name`, `code`, and a logo are all required.
  - `name` is trimmed and must not be blank.
  - `code` must be a two-character IATA airline code (letters or digits). It is normalized to uppercase, and a code already used by another airline returns `409`.
  - The logo is stored through `MediaUploadService` and associated with the new airline ID.
- **`GET /api/airlines/:id`**: public. Returns `404` for unknown or malformed IDs.
- **`PATCH /api/airlines/:id`**: airline moderators only. Administrators get `403`, as the contract assigns edits to the airline moderator.
  - Ownership is checked against the moderator's persisted `assignedProviderId` (set by ACC-13), never against request data. Editing any other airline, or having no assignment, returns `403`.
  - Send any non-empty subset of `name`, `code`, and a replacement logo. A request with none of them returns `400`.
  - A new logo replaces the old one only after it passes GEN-08 validation. An invalid file leaves the current logo in place.

There is no airline deletion endpoint.

**Cancellation policy (FLT-09)** sets the refund tiers for **user-initiated** booking cancellations. Airline-initiated cancellation (FLT-06) always refunds 100%. See `docs/architecture/cancellation-policy-integration.md`.
- **Routes:**
  - `PUT /api/airlines/:id/cancellation-policy`: restricted to the airline's assigned moderator (API contract: Airline Mod).
  - `GET` on the same route: public. It returns `{ airlineId, configured, version, tiers, updatedAt }`; until a policy is saved, `configured` is `false`, `version` is `0`, and `tiers` is empty.
- **Body:** `{ "tiers": [{ "daysBeforeDeparture": 14, "refundPercentage": 50 }, …] }`.
  - The request **replaces the whole policy**, so `tiers` is required. An empty list is allowed, and every cancellation then refunds 0%. There is no maximum number of tiers.
  - `daysBeforeDeparture` is a whole number ≥ 0, unique within the policy.
  - `refundPercentage` is a number from 0 to 100 inclusive; decimals are allowed.
  - Numbers must be JSON numbers.
  - Tiers are stored sorted by threshold. Every save increments `version`.
- **Errors:**
  - `400`: field-level errors naming the tier, e.g. `tiers.1.refundPercentage`, or `tiers.2.daysBeforeDeparture` for a duplicate threshold. Nothing is saved.
  - `401`: no session.
  - `403`: any other role (including Administrator), another airline, a moderator without an airline, or a deactivated airline.
  - `404`: missing airline.
  - `409`: a concurrent save.
- **Refund selection:** the tier with the highest `daysBeforeDeparture` that doesn't exceed the days remaining applies; if none applies, the refund is **0%**. Days remaining are **calendar days** between the cancellation date and the departure date, both read in the **departure airport's IANA time zone**. At or after departure, the result is 0% with `beforeDeparture: false`, and FLT-26 rejects such cancellations.
- **Policy used for paid bookings:** the snapshot associated with the payment's PAY-02 acceptance. Later policy changes leave the booking's refund terms unchanged.

**`POST /api/flights` (FLT-03)** is restricted to airline moderators. Every other role gets `403`, and a request without a session gets `401`. The JSON body is:

```json
{ "flightNumber": "MS985", "departureAirport": "CAI", "arrivalAirport": "LHR",
  "departureTime": "2030-12-01T14:30", "arrivalTime": "2030-12-01T18:45" }
```

- **Airline:** always the moderator's persisted `assignedProviderId` (set by ACC-13). An `airlineId` in the body is rejected as an unknown field. A moderator with no assigned airline, an assigned airline that no longer exists, or a deactivated airline (ACC-15) gets `403`.
- **Flight number:** the moderator's own two-character airline code followed by 1–4 digits. It is normalized to uppercase.
- **Airports:** seeded `iata_code` values only, validated with `AirportReferenceService`. Unknown or identical airports return a field-level `400`. Flights store only the codes.
- **Times:** `departureTime` and `arrivalTime` are the local times of their own airports, in the format `YYYY-MM-DDTHH:mm` with no offset.
  - Each is converted to UTC with the airport's IANA `time_zone` and stored in UTC.
  - Local times that a daylight-saving change skips or repeats are rejected rather than guessed.
  - The departure must be in the future, and the arrival must be later than the departure when compared in UTC.
- **Duplicates:** a flight number may be used once per airline per departure date. That date is the departure airport's local date, enforced by a unique index on `{ airlineId, flightNumber, departureLocalDate }`. A duplicate returns `409`.
- **Errors:** all field problems are reported together as `{ message, error: [{ field, messages }] }`, and nothing is saved.
- **Status and response:** new flights have status `Scheduled`. The `201` response contains the UTC `departureTime`/`arrivalTime` and the airport-local `departureLocalTime`/`arrivalLocalTime`.

**`POST /api/flights/:id/cabins` (FLT-04)** is restricted to airline moderators, and only for flights of their own airline. The JSON body holds one to four cabins:

```json
{ "cabins": [ { "type": "Economy", "totalSeats": 150, "price": 45050, "freeBaggageAllowance": 1, "maxBaggageWeightKg": 23 } ] }
```

- **`type`:** one of `Economy`, `Premium Economy`, `Business`, `First`. Each category is allowed at most once per flight.
- **`totalSeats`:** a whole number greater than 0.
- **`price`:** a whole number greater than 0, in **minor units** (e.g. cents) of the single platform currency (PAY-04). `45050` means 450.50. The request cannot include a currency per cabin, and no conversion is performed.
- **`freeBaggageAllowance`:** a whole number of bags. `0` is allowed.
- **`maxBaggageWeightKg`:** kilograms, greater than 0.
- Numeric fields must be JSON numbers. Strings and booleans are rejected rather than converted.
- **All or nothing:** the cabins are added in one atomic update. Every cabin in the request is saved, or none is, and concurrent requests cannot add the same category twice.
- **Responses:**
  - `201` returns `{ flightId, cabins: [{ id, type, totalSeats, price, currency, freeBaggageAllowance, maxBaggageWeightKg }] }` with every cabin on the flight. `currency` is the configured platform currency.
  - `400` covers invalid fields, an unknown category, a category repeated within the request, or an `airlineId`/`currency` field.
  - `401` means there is no session.
  - `403` covers any other role, a flight of another airline, a moderator without an airline, or a deactivated airline.
  - `404` means the flight is missing.
  - `409` means the category already exists on the flight, or the flight is not `Scheduled`.

The other two FLT-04 rows are implemented with the requirements that carry their rules:
- `PATCH /api/flights/:id/cabins/:cabinId` is implemented with **FLT-05** (below).
- `PUT /api/airlines/:id/baggage-policy` is implemented with **FLT-08** (below). The free baggage allowance is stored per cabin.

**Extra baggage (FLT-08).** Rules are resolved per cabin in this order: the cabin override, then the airline default, then no extra bags. See `docs/architecture/extra-baggage-integration.md`.
- **Routes:**
  - `PUT /api/airlines/:id/baggage-policy` sets the airline default. It is restricted to the airline's assigned moderator.
  - `GET` on the same route is public. It returns `{ airlineId, configured, extraBagPrice, currency, maxExtraBagsPerPassenger }`, with `configured: false` and nulls until a default is set.
  - `PUT` and `DELETE` on `/api/flights/:id/cabins/:cabinId/baggage-policy` set or remove one cabin's override. They are restricted to the moderator of the flight's airline and require a `Scheduled` flight (`409` otherwise). They return the effective rules.
- **Body:** both `PUT`s replace the whole policy and require both fields:
  - `extraBagPrice`: a whole number > 0, in minor units of the platform currency (PAY-04). The currency is assigned by the server, never accepted from the client, and never converted.
  - `maxExtraBagsPerPassenger`: a whole number ≥ 0, where `0` means no extra bags may be added. No upper limit is defined.
- **Not accepted:** an extra-bag weight. Every extra bag uses its cabin's `maxBaggageWeightKg`.
- **Errors:**
  - `400`: field-level validation errors. Numbers must be JSON numbers, and unknown fields such as `currency` are rejected.
  - `401`: no session.
  - `403`: any other role, another airline, a moderator without an airline, or a deactivated airline.
  - `404`: missing airline, flight, or cabin.
  - `503`: unavailable database or currency, or a stored currency that no longer matches the platform currency.
- **Effective rules:** `{ flightId, cabinId, source: "cabin" | "airline" | "none", extraBagPrice, currency, maxExtraBagsPerPassenger, maxWeightPerBagKg }`. With nothing configured, `maxExtraBagsPerPassenger` is `0` and `extraBagPrice` is `null`. The booking module reads them through `FlightBaggageService.getExtraBaggageRules(flightId, cabinId)`.

**`PATCH /api/flights/:id` (FLT-05)** edits the schedule of a `Scheduled` flight. It is restricted to the moderator of the flight's airline.
- **Body:** optional `departureAirport` / `arrivalAirport` IATA codes plus optional `departureTime` / `arrivalTime` values in the relevant airport's local time and the FLT-03 format (`YYYY-MM-DDTHH:mm`, no offset). Times are converted with the airports' IANA time zones and stored in UTC.
- **Airport changes:** `departureAirport` and/or `arrivalAirport` may be changed only while the flight has no booking in any state, including a booking on its return segment. A route change must include both `departureTime` and `arrivalTime` in the new airports' local time zones. The backend checks booking history and saves the change transactionally; a booking-history conflict returns `409`.
- **Not editable:** `flightNumber`, `airlineId`, and `status` are rejected as unknown fields (`400`).
- **Validation:**
  - Changing either airport requires both local date-time fields; identical departure and arrival airports are rejected.
  - When only one time is sent, it is checked against the stored other time.
  - The departure must be in the future, and the arrival must be later than the departure in UTC.
  - Daylight-saving gaps and repeated times are rejected.
  - A new local departure date must not repeat the airline's flight number on that date (`409`).
- **Responses:**
  - `200` returns `{ flight, notifications: { sent, failed, skippedReason? } }`.
  - `400` covers invalid fields; `401` means no session.
  - `403` covers any other role, another airline's flight, a moderator without an airline, or a deactivated airline.
  - `404` means the flight is missing.
  - `409` covers a flight that is not `Scheduled`, any existing booking on either segment when changing airports, a duplicate flight number, or a concurrent schedule change.
  - `503` means the database, airport reference data, or required booking-history guard is unavailable.
- **Notifications:** only after a successful save that actually changes a time, each Confirmed booking's owner receives one GEN-01 `flight_schedule_change` notification (`eventId` = flight ID, `bookingId`). It shows the old and new times in each airport's local time. Rejected or unchanged edits send nothing.

**`PATCH /api/flights/:id/cabins/:cabinId` (FLT-04, FLT-05)** edits a cabin on a `Scheduled` flight. It is restricted to the moderator of the flight's airline.
- **Body:** `{ "totalSeats"?: 120, "price"?: 47500 }`, using the same rules as FLT-04: whole numbers greater than 0, prices in minor units of the platform currency, and JSON numbers only. `type`, the baggage fields, and `currency` are rejected (`400`).
- **Seat limit:** `totalSeats` can never drop below `bookedSeats + heldSeats`. Expired holds are released first, and the check and the save are one atomic update, so a concurrent hold can't slip in between. A violation returns `409`; the exact limit is allowed.
- **Price changes** apply to new bookings only. Bookings keep the price stored on them (FLT-22/23 must snapshot it).
- Cabin prices persist their configured currency. Reads fail with `503` when the stored currency does not match the current platform configuration; stored prices must be migrated before changing `PLATFORM_CURRENCY`.
- **Responses:** `200` returns `{ flightId, cabin: { …, bookedSeats, heldSeats } }`. `404` means the flight or cabin is missing. The `401`/`403`/`409` cases match the schedule endpoint. Cabin edits never send notifications.

**`POST /api/flights/:id/cancel` (FLT-06)** cancels a `Scheduled` flight. It is restricted to the moderator of the flight's airline and cannot be undone.
- **Body:** `{ "confirmCancellation": true }`. A missing value, `false`, or a non-boolean such as `"true"` returns a field-level `400`, and nothing changes.
- **Effects, in one MongoDB transaction:**
  - the flight becomes `Cancelled` (`cancelledAt`, `cancelledBy`), and its cabin `bookedSeats`/`heldSeats` reset to 0;
  - every Confirmed booking becomes `Cancelled`, with one 100% PAY-03 refund request (`Pending`) per booking, at most one per booking;
  - Pending Payment bookings become `Expired`, which releases their holds;
  - bookings in other states are untouched, and no record is deleted.
- **After the commit:** each affected booking owner receives a GEN-01 `booking_cancellation` notification.
- **Afterwards:** cancelled flights are excluded from search (`bookableFlightFilter(now)`) and rejected by new holds and confirmations (`FlightInventoryService`).
- **Departure:** a flight whose departure time has been reached cannot be cancelled (`409 … this flight is Departed`), even before the departure job records it (FLT-30).
- **Responses:**
  - `200` returns `{ flight, cancelledAt, cancelledBookings, refundsRequested, releasedHolds, notifications: { sent, failed, skippedReason? } }`.
  - `401` means no session.
  - `403` covers any other role, another airline's flight, a moderator without an airline, or a deactivated airline.
  - `404` means the flight is missing.
  - `409` covers a flight that is not `Scheduled` (including one already `Cancelled`) or a cancellation that lost to a competing request.
  - `503` covers an unavailable database, reference data, platform currency, or booking integration. In every `503` case nothing changes.
- See `docs/architecture/flight-cancellation-integration.md`.

**`GET /api/flights/search` (FLT-11)** is public: guests and registered users get the same results, and a session cookie is neither required nor rejected. `tripType=one-way` (the default) is described here; `tripType=round-trip` (FLT-12) and the FLT-15 price filter and sorting are described below.
- **Query:** `departureAirport`, `arrivalAirport` (seeded `iata_code`, case-insensitive, must differ), `departureDate` (`YYYY-MM-DD`, no time), `passengers` (whole number ≥ 1; no maximum is defined by the specification). `passengers` counts **seat-taking** passengers only: adults (12+) and children (2–11). Infants (under 2) occupy no seat (FLT-12(b)), so they are not counted and never reduce availability; the booking step applies their 10% fare and the adult/infant rules (see `docs/architecture/flight-passenger-types.md`), and GEN-05 `page` (default `1`) and `limit` (default `10`, max `50`). Unknown parameters are rejected.
- **Local date:** `departureDate` is the calendar date at the departure airport. The start and end of that local day are converted to UTC with the airport's seeded IANA `time_zone` (23/25-hour days on DST changes), and flights are matched by their UTC `departureTime` in `[start, end)`. Dates before today at the departure airport return a field-level `400`; flights that have already departed (including earlier today) are excluded.
- **Results:** only flights matching `bookableFlightFilter(now)` (`Scheduled` with `departureTime > now`, FLT-30), of airlines whose `status` is not `Deactivated` (legacy airlines without a status count as Active), on the requested route and local date. Per cabin, `availableSeats = totalSeats - bookedSeats - active heldSeats`; expired holds that FLT-22 has not released yet do not count. A flight is returned when at least one cabin can seat every passenger, and only those cabins are listed. Sorted by `departureTime`, then ID.
- **Response `200`:** `{ currency, items, total, page, limit, totalPages, criteria: { departureAirport, arrivalAirport, departureDate, passengers }, filters: { minPrice, maxPrice, sort, order, cabinType } }` (`currency` is the configured platform currency and is present even when no flights match; `criteria`/`filters` echo what was applied; `filters` values are `null` when not applied). Each item is `{ flightId, flightNumber, airline: { id, name, code, logoUrl }, departureAirport, arrivalAirport, departureTime, arrivalTime, departureLocalTime, arrivalLocalTime, cabins: [{ cabinId, type, price, currency, availableSeats, freeBaggageAllowance, maxBaggageWeightKg }] }], total, page, limit, totalPages }`. No match returns the same shape with `items: []`. Prices are minor units of the platform currency (PAY-04). No booking records, passenger data, user IDs or raw seat counters are returned.
- **Next step:** the chosen `flightId` and `cabinId` are the inputs of the FLT-22 seat hold (`FlightInventoryService.reserveSeats(flightId, cabinId, seats)`). Search results are not a reservation guarantee; `reserveSeats()` and `confirmHeldSeats()` revalidate status and inventory atomically.
- **Errors:** `400` field-level errors for missing/malformed/unknown/identical airports, malformed, non-existent or past dates, invalid passenger counts or pagination. `503` when the database, airport reference data or platform currency is unavailable, or a stored cabin currency does not match the configured one.
- See `docs/architecture/flight-search-integration.md`.

**`GET /api/flights/:id` (FLT-17)** is public (guests and registered users get the same response).
- **Visibility:** only flights that public search could list: effectively Scheduled (not Cancelled or Departed, departure time not reached; FLT-30) and operated by an active airline. Every other flight, an unknown ID and a malformed ID return the **same `404 Flight not found`**, so hidden flights are not revealed.
- **Response `200`:** `{ flightId, flightNumber, airline: { id, name, code, logoUrl }, departure, arrival, durationMinutes, cabins, cancellationPolicy }`.
  - `departure`/`arrival` = `{ airport: { iataCode, name, city: { id, name }, country: { code, name } }, time, localTime, timeZone, utcOffset }`. Names come from the seeded Airports/Cities/Countries records. `time` is UTC. `localTime` (`YYYY-MM-DDTHH:mm`) and `utcOffset` (e.g. `+02:00`, including daylight saving time) use the airport's seeded IANA `timeZone`.
  - `durationMinutes` = arrival time − departure time in UTC.
  - `cabins`: every configured cabin in category order, `{ cabinId, type, price, currency, availableSeats, soldOut, freeBaggageAllowance, maxBaggageWeightKg }`. `availableSeats` = total − booked − active (unexpired) held seats (the same calculation as search). Sold-out cabins are listed with `soldOut: true`. Prices are minor units of the platform currency (PAY-04). Only the free allowance is shown; FLT-08 extra-bag rules are not part of FLT-17.
  - `cancellationPolicy`: the airline's current FLT-09 policy `{ airlineId, configured, version, tiers: [{ daysBeforeDeparture, refundPercentage }], updatedAt }`, from `FlightCancellationPolicyService.getPolicyForFlight()`.
- No bookings or passenger data are returned. `503` if the database, reference data or platform currency is unavailable or inconsistent.
- The frontend page is `/flights/[id]` (dynamic SSR).

**`GET /api/flights/:id/seats` (FLT-28, optional bonus)** is public, with the same visibility and the same `404 Flight not found` as flight details.
- **Response `200`:** `{ flightId, cabins: [{ cabinId, type, seatLetters, rows, seats: [{ seatId, row, letter, available }] }] }`. Seat IDs are row + letter (`12A`), numbered from row 1 **within each cabin** (so a seat is `cabinId` + `seatId`). The layout is generated from the cabin's `totalSeats`: First/Business rows `A C D F`, Premium Economy/Economy rows `A`–`F`, last row possibly partial.
- `available: false` while a passenger of a Confirmed booking, or of a Pending Payment booking with an unexpired hold, holds the seat. Seats of expired or cancelled bookings are available again. It never reveals who holds a seat, and it is not a reservation: selection rechecks it atomically.
- Lowering a cabin's `totalSeats` (FLT-05) is rejected with `409` (field `totalSeats`) if it would remove a seat a passenger holds. Cancelling a flight (FLT-06) releases its seats.
**`PATCH /api/flight-bookings/:id/seat` (FLT-28, optional bonus)**, Registered User, own booking only.
- **Body:** `{ "passengerId": "<passenger _id from the booking's passengers>", "seatId": "12A" }`. Malformed values return field-level `400`.
- **Rules:** the booking is Pending Payment with an unexpired hold, or Confirmed; the flight is effectively Scheduled with an active airline; the seat is in the layout of the **booking's cabin** at its current `totalSeats`. Free; one seat per passenger. A different seat releases the passenger's previous one in the same transaction; re-selecting the current seat changes nothing.
- **Responses:** `200` `{ bookingId, passengerId, flightId, cabinId, seatId }`. `401` not signed in. `403` not a registered user, or another user's booking. `404` booking not found, passenger not on the booking (field `passengerId`), seat not in the cabin (field `seatId`). `409` seat no longer available (field `seatId`), booking state not allowed, airline inactive, or the flight is not effectively Scheduled (the message names the status).
- Availability is decided when the request is submitted: a unique `(flightId, cabinId, seatId)` index guarantees two passengers never hold the same seat. Contract and rules: `docs/architecture/flight-seat-selection.md`.

**Airline moderator's own flights (#236).** Added for the flight-management screens, which had no way to list an airline's flights or to show Cancelled and Departed flights (public details hide them). Airline moderators only (`401` without a session; `403` for every other role, for moderators without an existing airline and for a deactivated airline). The airline comes from the moderator's assignment; no airline ID is accepted (`airlineId` in the query is rejected with `400`). Read-only.
- **`GET /api/flights/mine`** with `page` (default `1`) and `limit` (default `10`, max `50`). Sorted by departure time, latest first. **Response `200`:** `{ items, total, page, limit, totalPages }`; an airline without flights returns `items: []`, `total: 0`.
- **`GET /api/flights/mine/:id`** returns one item. Another airline's flight, an unknown ID and a malformed ID all return the same `404 Flight not found`. An airport without a valid IANA zone returns `503` (in the list its `local`/`timeZone` are `null` instead, per GEN-06).
- **Item:** `{ id, flightNumber, airlineId, departureAirport, arrivalAirport, schedule, status, cancelledAt, cabins }`. `status` is the effective FLT-30 status (an overdue Scheduled flight is `Departed`). `cabins` (category order): `{ id, type, totalSeats, bookedSeats, heldSeats, seatsRemaining, price, currency, freeBaggageAllowance, maxBaggageWeightKg, extraBaggage: { source, extraBagPrice, currency, maxExtraBagsPerPassenger } }`. `heldSeats` counts unexpired holds only, so `bookedSeats + heldSeats` is the floor of a FLT-05 seat-count edit. `extraBaggage` is the FLT-08 rule in force: `cabin` (override), `airline` (default) or `none`.
- Registered before the public `GET /api/flights/:id` route so `mine` is never read as an ID.

**Airline booking list and passenger export (FLT-29).** Airline moderators only (`401` without a session; `403` for every other role, including administrators, and for moderators without an existing airline or of a deactivated airline). The airline always comes from the moderator's assignment; another airline's flight returns the same `404 Flight not found` as an unknown or malformed ID on both endpoints, and every query is scoped to the moderator's airline. Flights of any status (including `Cancelled` and `Departed`) can be viewed.
- **`GET /api/flights/:id/bookings`** with optional `status` (`Confirmed`, `Cancelled` or `Completed`), `page` (default `1`) and `limit` (default `10`, max `50`). Pending Payment holds and Expired bookings are never listed.
  - **Response `200`:** `{ flight: { flightId, flightNumber, departureAirport, arrivalAirport, departureTime, departureLocalDate, schedule, status }, cabins: [{ cabinId, type, totalSeats, bookedSeats, heldSeats, seatsRemaining }], items, total, page, limit, totalPages, filters: { status } }`. `schedule` is the GEN-06 object (local departure and arrival times at each airport; see `api-conventions.md` §6). An airport missing from the reference data or without a valid IANA zone returns `503`; the CSV export does not depend on it.
  - **Cabins:** every configured cabin in category order. `seatsRemaining = totalSeats - bookedSeats - heldSeats` (FLT-22, never below 0), where `heldSeats` excludes expired holds not released yet. Cancelled bookings and expired holds never reduce it.
  - **Items** (oldest first): `{ bookingId, bookingReference, status, tripType, segment, cabin: { cabinId, type }, seats, passengers: [{ passengerId, firstName, lastName, seatId }], createdAt, cancelledAt }`. A round trip appears on both flights; `segment` (`Outbound`/`Return`) and `cabin` describe this flight. `seatId` is the FLT-28 selected seat, `null` when none is selected, on return segments and for Cancelled bookings.
  - No email, user, amount, payment or Stripe data is returned.
- **`GET /api/flights/:id/passengers/export`** downloads `passengers-<flightNumber>-<departureLocalDate>.csv` (`Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment`), UTF-8 with a BOM and CRLF line endings.
  - Columns: `Booking reference, Last name, First name, Cabin, Seat, Booking status, Segment`. One row per passenger of the flight's **Confirmed and Completed** bookings (both segments of round trips), sorted by last name then first name. A flight without passengers returns only the header row.
  - Values are escaped per RFC 4180 (commas, double quotes and line breaks). Values starting with `=`, `+`, `-`, `@`, tab or carriage return are prefixed with `'` so spreadsheets do not evaluate them.
- **Booking references** are generated at booking creation (8 characters without `0`, `O`, `1`, `I`; unique index; regenerated on the rare collision). Bookings created before they existed show `null` (or an empty CSV cell).

**Price filter and sorting (FLT-15).** Optional on one-way and round-trip searches; without them, results and order are unchanged.
- **`minPrice` / `maxPrice`:** inclusive fares **per passenger**, as whole numbers ≥ 0 in **minor units of the platform currency** (PAY-04). For example, 450.50 is sent as `45050`. There is no currency parameter and no conversion. Either, both or neither may be sent. `minPrice` may equal `maxPrice`; a greater `minPrice` returns `400` (`minPrice cannot exceed maxPrice`).
- The frontend accepts price amounts in major currency units (for example, `150` EGP), then converts them to the API's minor-unit query values. The API request contract remains unchanged.
- **Cabins:** only cabins that can seat every passenger are considered. Each one is kept only if its fare is inside the range. A flight is returned if at least one cabin remains, and **only those cabins are listed**.
- **`sort`:** `price` orders by the lowest listed cabin fare; `duration` orders by `arrivalTime − departureTime` in UTC; `departureTime` orders by the UTC departure instant (workbook FLT-15: "sort results by price, duration or departure time"). **`order`:** `asc` (default) or `desc` (GEN-05), and it requires `sort`. **Tie-breaker** (always ascending): earlier `departureTime`, then flight ID. Without `sort`, the default order (`departureTime`, then flight ID) is kept.
- Filtering and sorting run in the database before pagination, so every page is a slice of the full filtered and sorted result. They never change the search criteria or the FLT-11/FLT-12 eligibility rules.
- **Round trip:** the same filter and sort apply to the outbound and return segments independently. Pairing is judged on the filtered segments, and the response echoes `filters` next to `criteria`.
- **Errors:** field-level `400` for a negative, fractional or non-numeric price, `minPrice > maxPrice`, a `sort` other than `price`/`duration`/`departureTime`, an `order` other than `asc`/`desc`, `order` without `sort`, or any unknown parameter (e.g. `currency`).

**Cabin-class filter (FLT-12(c)).** Workbook FLT-12(c): "an optional cabin-class filter in search". Optional `cabinType` (`Economy`, `Premium Economy`, `Business` or `First`) on one-way and round-trip searches.
- Only that cabin is listed for each flight. A flight without it, or whose cabin of that class lacks seats for every passenger or is outside the price range, is left out. `sort=price` then uses that cabin's fare.
- On a round trip it applies to both the outbound and return segments, and pairing is judged on the filtered segments.
- It is echoed as `filters.cabinType` (`null` when omitted). Any other value returns a field-level `400`.

**Round trip: `GET /api/flights/search?tripType=round-trip` (FLT-12).** Same endpoint, same public access.
- **Query:** the one-way criteria plus `tripType=round-trip` and `returnDate` (`YYYY-MM-DD`, required), with optional `returnPage`/`returnLimit` (defaults `1`/`10`, max `50`). `page`/`limit` page the outbound segment.
  - `returnDate` is the local date at the **arrival (destination) airport**, where the return segment departs. It may equal `departureDate`, but not be earlier (`400`). It must not be before today at that airport.
  - The same `passengers` count applies to both segments.
  - A round trip without `returnDate`, or `returnDate`/`returnPage`/`returnLimit` on a one-way search, returns a field-level `400`. An unknown `tripType` also returns `400`.
- **Segments:** outbound is `departureAirport -> arrivalAirport` on `departureDate`; return is `arrivalAirport -> departureAirport` on `returnDate`. Each segment is the one-way search above (same validation, time-zone, status, airline and seat rules), run in parallel.
- **Pairing rule (`return-departs-after-outbound-arrives`):** a return option can be combined with an outbound option only if its UTC `departureTime` is later than the outbound `arrivalTime`. Only options with at least one compatible partner are listed (and counted). If either segment has none, **both** are empty.
- **Response `200`:** `{ tripType: 'round-trip', currency, criteria: { departureAirport, arrivalAirport, departureDate, returnDate, passengers }, filters: { minPrice, maxPrice, sort, order, cabinType }, compatibility: { rule, description }, outbound: <one-way page>, return: <one-way page> }`. `currency` is the configured platform currency and is present when both segments are empty; each segment page also includes it. The shape is the same when empty. Each option carries its `flightId` and its cabins' `cabinId`. No booking or passenger data is returned. One-way requests keep the one-way response.
- **Booking:** the selected outbound and return `flightId`/`cabinId` are booked as **one** booking with two segments, one payment and one booking reference. It is cancelled only as a whole, with the refund tier of the outbound segment. See `docs/api/round-trip-booking-contract.md`. Results are not a reservation guarantee: FLT-22 revalidates both segments atomically.

**Flight status lifecycle (FLT-30).** Statuses are `Scheduled`, `Cancelled` and `Departed`. New flights are `Scheduled`; the only transitions are `Scheduled -> Cancelled` (FLT-06) and `Scheduled -> Departed` (from the UTC departure instant). `Cancelled` and `Departed` are final, and no request accepts a `status` (unknown-field `400`).
- A `Scheduled` flight whose departure time has been reached is treated and reported as `Departed` everywhere, even before the departure job (every minute) writes `Departed` and `departedAt`.
- Search excludes every flight that is not effectively `Scheduled`. Schedule, cabin and baggage edits, cancellation, holds and confirmations return `409` naming the effective status, e.g. `Only Scheduled flights can be edited; this flight is Departed`. Flight responses return the effective `status`.
- See `docs/architecture/flight-status-lifecycle.md`.

`GET /api/airports` is public and read-only. It returns `{ "airports": [...] }`, sorted by `iata_code`, with every record seeded from the official `Airports.csv` dataset (#39, #15). Each airport preserves the canonical `iata_code`, `name`, `city_id`, `country_code`, and IANA `time_zone` values exactly as supplied, and adds `city: { city_id, name }` and `country: { code, name }` resolved from the seeded `cities` and `countries` collections. The list is not paginated because the predefined dataset has fewer than the GEN-05 threshold of 10 items. The endpoint returns `503` if the database is not configured, or if the reference data cannot be read, has not been seeded, or is inconsistent. The API has no airport create, update, or delete routes; airport records change only through the setup seed (`npm run seed`). Flight creation (FLT-03) and flight search (FLT-11) validate airport codes with the shared `AirportReferenceService.requireAirports()` validator: codes are trimmed and uppercased, unknown codes return a field-level `400`, and unseeded data returns `503`. See `docs/architecture/airport-reference-integration.md`.

**Canonical picker data.** `GET /api/reference-data` is a public, read-only endpoint used by city, country, attraction, and currency pickers. It returns `{ countries: [{ code, name, currency }], cities: [{ city_id, name, country_code }], attractions: [{ attraction_id, name, city_id }] }`, ordered by display name. It deliberately omits Mongo `_id` values and returns `503` if the database is unavailable or countries/cities are not seeded. The frontend caches this catalog in memory for one hour; it is not stored in browser storage.

**Administrator selection directory.** `GET /api/admin/selection-options` requires an authenticated Administrator cookie. It returns `{ accounts: [{ id, name, email, role, status }], airlines: [{ id, name, code, status }], hotels: [{ id, name, cityId, cityName, countryCode, status }] }`. Account results exclude administrators and include no password hashes, tokens, or other credential fields. Provider records include only fields needed to identify a target in an administrative selector. Guests receive `401`, other roles receive `403`, and unavailable persistence returns `503`.

---

## 4. Flight Booking & Tickets (Owner: Azzazy)

| Method | Endpoint | Requirement | Role | Description |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/flight-bookings/summary` | FLT-21 | Registered User | Validates a booking draft and returns a server-priced review without creating a booking or hold |
| `POST` | `/api/flight-bookings/hold` | FLT-22 | Registered User | Idempotently reserves one-way or round-trip seats atomically; holds for 10 minutes |
| `POST` | `/api/flight-bookings` | FLT-19, FLT-21, FLT-22 | Registered User | Creates one Pending Payment booking with passenger and extra-baggage details and a unique `bookingReference` (8 characters, e.g. `K7QM2XWD`); reserves one seat per passenger per segment for 10 minutes |
| `GET` | `/api/flight-bookings` | FLT-25 | Registered User | User's bookings grouped: Upcoming, Past, Cancelled |
| `GET` | `/api/flight-bookings/:id` | FLT-25, ACC-11 | Owner / Admin | Detailed flight booking inspection |
| `GET` | `/api/flight-bookings/:id/cancellation-quote` | FLT-26, PAY-03 | Owner | Previews the refund for a paid booking before outbound departure |
| `POST` | `/api/flight-bookings/:id/cancel` | FLT-26, PAY-03 | Owner | Cancels the whole paid booking and records any positive refund |
| `GET` | `/api/flight-bookings/:id/e-ticket` | FLT-23 | Owner / Admin | Downloads an on-demand PDF for Confirmed or Completed bookings. The ticket includes a Code 39 barcode for the booking reference and an arrow-marked one-way/round-trip label; 401 unauthenticated, 403 role not allowed, 404 missing or not owned, 409 unpaid/expired/cancelled, 503 incomplete booking or airport data |
| `PATCH` | `/api/flight-bookings/:id/change-flight` | FLT-27 (Bonus) | Owner | Changes one booking segment with fare difference |
| `POST` | `/api/flight-bookings/:id/change-flight/:changeId/verify` | FLT-27 (Bonus) | Owner | Verifies the Stripe PaymentIntent for a flight change |
| `PATCH` | `/api/flight-bookings/:id/seat` | FLT-28 (Bonus) | Owner | Selects or changes one passenger's seat on an outbound or return segment; availability checked atomically at submission |

`POST /api/flight-bookings/summary` and `POST /api/flight-bookings` require each passenger to provide `firstName`, `lastName`, `email`, `dateOfBirth` (`YYYY-MM-DD`), `passportOrIdNumber`, `extraBags` (a non-negative integer), and `extraBagWeightsKg` (one positive kg value for each extra bag). The backend validates each bag against the selected cabin's maximum per-bag weight and the provider's extra-bag count policy. Any baggage fee is included in the server-calculated total. Field-level errors identify paths such as `passengers.0.dateOfBirth`, `passengers.0.extraBags`, or `passengers.0.extraBagWeightsKg.0`. Passenger date of birth and passport/ID are persisted for booking operations but are omitted from booking read responses and e-tickets.

Both booking-creation routes require a stable `Idempotency-Key` header (1–128 printable ASCII characters). A retry with the same authenticated owner, key, and request returns the original booking without reserving inventory again. Reusing a key for different request data returns `409`. Round-trip bodies include `tripType: "round-trip"`, `returnFlightId`, and `returnCabinId`; both segments are validated and held in the booking transaction. Each unpaid booking expires 10 minutes after creation; a background worker marks it `Expired` and releases every segment's held inventory transactionally.

**`GET /api/flight-bookings` (FLT-25)** requires a Registered User session and takes no user identifier or filters from the client. It queries only records whose `userId` equals the authenticated account. The response is `{ upcoming: Booking[], past: Booking[], cancelled: Booking[] }`; all three arrays are present when empty. A booking item contains `id`, `bookingReference`, persisted `status`, `tripType`, `segments`, `passengers`, `seats` (seat count per segment), persisted `totalAmount`, `createdAt`, and `holdExpiresAt`. Each segment contains its direction, flight number, airline, airports, UTC departure/arrival times, and selected cabin ID/type. Passenger details come from the stored passenger snapshot. The response does not expose the account `userId`.
- For FLT-28, a passenger may include `seats: [{ direction: "outbound" | "return", seatId }]` when a seat is assigned for a segment. The owner-facing booking details page lets the traveler choose a seat per passenger and segment. The PATCH body is `{ passengerId, seatId, direction? }`; direction defaults to outbound for compatibility, and return requires a round-trip booking.
- `Cancelled` and `Expired` statuses are placed in `cancelled`; the original status is still returned unchanged.
- Other bookings are `past` when their status is `Completed` or the latest segment arrival is at or before the current UTC instant; otherwise they are `upcoming`. A round trip is past only after its return segment arrives.
- `upcoming` is ordered by next departure ascending; `past` by latest arrival descending; `cancelled` by booking creation time descending.

**`GET /api/flight-bookings/:id` (FLT-25, ACC-11)** returns the same persisted booking and related flight/cabin details. A Registered User can retrieve only their own record; an Administrator may inspect any record. Missing, malformed, and non-owned booking IDs all return `404`, so another account's booking existence is not revealed. The booking reference is an opaque 16-character uppercase hexadecimal value generated from secure random bytes and protected by a unique sparse index. Older records without a reference receive one stable reference on their first read; this backfill does not change booking status or inventory.

**Flight booking changes (FLT-27).** `PATCH /api/flight-bookings/:id/change-flight` requires the owning Registered User and an `Idempotency-Key` header. The body is `{ replacementFlightId, replacementCabinId, direction? }`; `direction` is `outbound` or `return` and defaults to `outbound` for existing clients. The original booking must be `Confirmed`; round-trip owners may change either segment independently, preserving the other segment. The replacement must be a future `Scheduled` flight on the selected segment's same route with the same cabin category and currency. Replacement seats are reserved and confirmed atomically with the selected segment update, and the signed fare difference updates the booking total in the same transaction. An equal fare applies immediately; a lower fare applies immediately and records an idempotent PAY-03 refund against the captured payment source; a higher fare returns a Stripe PaymentIntent `clientSecret` and remains pending until the frontend confirms payment through the embedded Stripe Elements form and the backend verifies the PaymentIntent via `POST /api/flight-bookings/:id/change-flight/:changeId/verify` or a verified webhook applies the change. The card form stays within WAYORA; card details are collected by Stripe Elements and never sent to the backend. Failed or cancelled payments do not alter the booking. Refunds may be split across the original payment and captured fare-change payments, with each part reconciled to its source intent; multiple fare-adjustment and cancellation refund operations can coexist for a booking. A confirmed booking remains eligible for cancellation after fare changes or seat selection, with the accepted cancellation terms evaluated against the currently booked outbound flight's departure date. Repeating the same idempotency key replays the existing change, and a change cannot be applied twice.

---

## 5. Hotel Management & Search (Owner: Abu Arab)

| Method | Endpoint | Requirement | Role | Description |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/hotels` | HTL-01 | Admin | Creates hotel profile |
| `GET` | `/api/hotels/search` | HTL-11, HTL-12 | Public | Searches active hotels with full-stay room availability |
| `GET` | `/api/hotels/:id` | HTL-02 | Public | Hotel profile, amenities, check-in/out times, cancellation policy, reviews, and stay availability |
| `PATCH` | `/api/hotels/:id` | HTL-01 | Hotel Mod | Edits hotel details |
| `POST` | `/api/hotels/:id/rooms` | HTL-03 | Hotel Mod | Adds room unit (name/number, type, beds, occupancy, price) |
| `PATCH` | `/api/hotels/:id/rooms/:roomId` | HTL-05 | Hotel Mod | Edits room occupancy, beds, price |
| `PATCH` | `/api/hotels/:id/rooms/:roomId/deactivate` | HTL-06 | Hotel Mod | Deactivates a room when it has no active reservation |
| `DELETE`| `/api/hotels/:id/rooms/:roomId` | HTL-06 | Hotel Mod | Permanently deletes a room only if it has never been reserved |
| `POST` | `/api/hotels/:id/rooms/:roomId/blocks` | HTL-06 | Hotel Mod | Blocks a half-open date range |
| `GET` | `/api/hotels/:id/rooms/available` | HTL-15 | Public | Lists free rooms for searched dates |
| `POST` | `/api/hotels/:id/rooms/:roomId/availability` | HTL-04 | Hotel Mod | Defines non-overlapping bookable date range |
| `PATCH` | `/api/hotels/:id/rooms/:roomId/availability` | HTL-05, HTL-06 | Hotel Mod | Blocks date range or edits bookable dates |
| `GET` | `/api/hotels/:id/availability` | HTL-08 | Hotel Mod | Room availability calendar (Available, Booked, Blocked) |
| `PUT` | `/api/hotels/:id/policies` | HTL-08, HTL-10 | Hotel Mod | Sets check-in/out times and cancellation refund tiers |
| `GET` | `/api/hotels/:id/reservations` | HTL-22 | Hotel Mod | Views reservations for assigned hotel |

---

**Hotel profile (HTL-01).** `POST /api/hotels` is administrator-only. `PATCH /api/hotels/:id` is limited to the hotel moderator assigned to that hotel. Both use multipart form data. Text fields are `name`, `address`, `cityId`, `countryCode`, `description`, `starClassification`, and `amenities`. Photos go in the GEN-08 `files` field (1 to 5 JPG/PNG images, 5 MB each). Create requires every text field and at least one photo. Edit requires at least one text field or a replacement photo set.

`cityId` must be an exact seeded `Cities.csv` identifier, and `countryCode` must be that city's seeded `Countries.csv` code. Responses resolve display names from those collections: `{ id, name, address, city: { city_id, name }, country: { code, name }, description, photos: [{ assetId, url }], starClassification, amenities }`. `starClassification` is an integer from 1 to 5. Amenities are a non-empty list of unique labels; the repository does not define a closed amenity catalog. Provider `status` stays on the document for ACC-15 and is not accepted in the HTL-01 body. Room management is not part of HTL-01.

`GET /api/hotels/:id` is the public HTL-02 details read. It returns the HTL-01 profile plus `checkInTime`, `checkOutTime`, `cancellationPolicy`, `averageRating`, `reviewCount`, `reviews`, and `roomAvailability`. Check-in and check-out stay null until HTL-09 saves them. Cancellation tiers stay unconfigured until HTL-10 saves them. Reviews are read from the `reviews` collection (`hotelId`, `rating`, `text`). HTL-23 writes one review per completed reservation into that collection. The details average is aggregated from those reviews. Optional `checkIn` and `checkOut` query dates ask for rooms free for the whole stay. Until a room-availability provider is connected, the response status is `unavailable` and no rooms are invented. Create and edit responses stay the HTL-01 profile.

**Standard times (HTL-09).** `PUT /api/hotels/:id/policies` can replace `checkInTime` and `checkOutTime` for the assigned hotel moderator. Both values are required local times `HH:mm` from `00:00` through `23:59` when either time is sent. Check-out may be earlier than check-in. The same fields are returned by `GET /api/hotels/:id` and by `HotelsService.standardTimes()`, which booking summaries and payment policy displays read.

**Cancellation tiers (HTL-10).** The same `PUT` accepts `tiers`. Sending `tiers` replaces the whole cancellation policy and leaves the clock times unchanged when they are omitted. Each tier has a unique whole-number `daysBeforeCheckIn` of at least 0 and a `refundPercentage` from 0 to 100 inclusive. An empty list is a saved policy whose refund is 0%. `GET /api/hotels/:id/policies/refund?daysRemaining=` returns the percentage from `HotelCancellationPolicyService.refundFor()`, which calls `evaluateHotelCancellationRefund()`. The highest threshold that does not exceed `daysRemaining` applies. If none applies, the result is `0` and `appliedTier` is null. This calculation does not execute a Stripe refund.

**Room creation (HTL-03).** `POST /api/hotels/:id/rooms` and `GET /api/hotels/:id/rooms` are restricted to the hotel moderator assigned to the target hotel. The create body is `{ name, type, beds, maxOccupancy, pricePerNight }`; `name` is unique within that hotel, `beds` and `maxOccupancy` are positive integers, and `pricePerNight` is a positive integer in minor units of the configured platform currency. The server assigns the currency and parent hotel; clients cannot choose either. Duplicate names return `409`, invalid fields return the shared field-level `400` format, and deactivated hotels cannot receive new rooms. The list response contains only the room fields needed by hotel management (`id`, `hotelId`, `name`, `type`, `beds`, `maxOccupancy`, `pricePerNight`, `currency`).

**Room availability periods (HTL-04).** `POST /api/hotels/:id/rooms/:roomId/availability` creates a bookable half-open period `[startDate, endDate)` and `GET` on the same route retrieves the periods. Both dates use `YYYY-MM-DD`; the end date must be after the start date. Periods for the same room must not overlap, adjacent periods are allowed, and the check is performed atomically so concurrent requests cannot create a conflict. Only the assigned hotel moderator may manage a room belonging to their hotel.

**Room editing (HTL-05).** `PATCH /api/hotels/:id/rooms/:roomId` accepts any non-empty subset of `beds`, `maxOccupancy`, and `pricePerNight`; positive integer values are required and the server retains the room identity and platform currency. `PATCH /api/hotels/:id/rooms/:roomId/availability` replaces the complete availability-period set after validating each half-open range and rejecting overlaps. It returns `409` when replacement would remove dates used by a Confirmed reservation. Both operations are restricted to the assigned hotel moderator. Reservation creation stores the booking-time price on the reservation; editing the current room price does not rewrite that snapshot.

**Room status (HTL-08).** `GET /api/hotels/:id/availability?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD` is restricted to the assigned hotel moderator. The date range is half-open and must be valid with `endDate` after `startDate`. A room is `Booked` with its reservation reference when a Confirmed reservation or unexpired Pending Payment hold overlaps the requested range. Otherwise, it is `Available` when one stored availability period covers the complete range and no block intersects it; otherwise it is `Blocked`. The room-status booking integration is required; if unavailable the endpoint returns `503` instead of reporting a misleading status. Status reads do not change room or reservation data.

**Room blocking and lifecycle (HTL-06).** `POST /api/hotels/:id/rooms/:roomId/blocks` accepts `{ startDate, endDate }` as a half-open `[startDate, endDate)` range in `YYYY-MM-DD` format. Dates must be valid calendar dates, and the end must be later than the start. Existing blocks cannot overlap. A Confirmed reservation or active Pending Payment hold that overlaps the range returns `409`. `PATCH /api/hotels/:id/rooms/:roomId/deactivate` deactivates a room only when it has no Confirmed reservation or active Pending Payment hold; `DELETE /api/hotels/:id/rooms/:roomId` permanently deletes only a room with no reservation history. Both return `409` when their reservation rules fail. All three operations require the assigned hotel moderator and return `403` for cross-hotel access. Room responses include `status`; room stay availability excludes deactivated rooms and blocked dates.

**Hotel search (HTL-11).** `GET /api/hotels/search` is public. Guests and registered users send a canonical `cityId`, a canonical `countryCode`, or both when that city belongs to the country. `checkIn` and `checkOut` are `YYYY-MM-DD` dates; check-out must be after check-in, and check-in cannot be before the current UTC date. `guests` is a whole number of at least 1. `rooms` defaults to 1. The response lists Active hotels that have enough Active rooms free for every night of the stay, using the same room check as hotel details. The requested number of those rooms must fit the guests when the highest occupancies are chosen. Deactivated rooms, blocked nights, Confirmed reservations, and unexpired Pending Payment holds are excluded. No match returns `200` with an empty `items` array. Results are the public hotel profile plus `availableRoomCount`. They do not include user or reservation records and they do not hold a room.

**Hotel search filters and sorting (HTL-12).** The same search accepts optional `minPrice`, `maxPrice`, `minRating`, `sort`, and `order`. Prices are inclusive nightly amounts in minor units of the platform currency. A hotel's price is the cheapest free room that can take part in the requested guest and room count. `minPrice` and `maxPrice` work alone or together, and `minPrice` may equal `maxPrice` but cannot exceed it. `minRating` is a whole number from 1 to 5. Hotels with no rating are excluded when it is sent. `sort` is `price` or `rating`. `order` is `asc` (default) or `desc` and requires `sort`. Equal values stay ordered by hotel name, then id. Filtering and sorting happen before pagination. The location, dates, guests, and room count stay in `criteria`. Applied filters are echoed in `filters`, with nulls for anything omitted. A blocked, reserved, or otherwise unavailable hotel is still excluded. Invalid prices, ratings, or sort values return a field-level `400`.

**Available rooms (HTL-15).** `GET /api/hotels/:id/rooms/available` is public and lists the rooms a caller can choose for that hotel and stay. It uses `HotelRoomsService.freeRoomsForHotels()`, the same full-stay check as hotel search. Each room includes `type`, `beds`, `maxOccupancy`, `pricePerNight`, and `totalStayPrice`. The total is the current nightly price multiplied by the number of nights; check-out is not a night. Dates are validated before that multiplication. Deactivated rooms and rooms that miss any night are omitted. Optional `roomIds` prices one or more chosen rooms and returns `400` unless every chosen room is free for the whole stay. Optional `guests`, when sent with `roomIds`, requires the chosen rooms' combined maximum occupancy to fit that many guests. The hotel's city and country are resolved once from its HTL-01 references and the seeded `Cities.csv` and `Countries.csv` records. Room objects do not carry location fields. The response does not create a reservation or a payment hold.

**Hotel reservation (HTL-16, HTL-18).** `POST /api/hotel-bookings` requires an authenticated registered user. The user id comes from the session; a body `userId` or `total` is rejected. The body selects one hotel, one check-in, one check-out, and one or more of that hotel's rooms. Each room has an `adults` count and a `children` array of ages from 0 through 17. The reservation needs at least one adult, every selected room needs at least one assigned guest, and a room's guests cannot exceed its maximum occupancy. The server multiplies each room's current nightly price by the number of nights and sums those amounts. The saved status is `Pending Payment`, not `Confirmed`. All selected rooms are held together for 10 minutes in one transaction. A confirmed stay, an unexpired hold, a block, or a gap in availability rejects the whole request and leaves no room claimed. Check-out must be after check-in, and check-in cannot be before the current UTC date. City and country names are copied from the hotel's canonical references at booking time.

There is no client endpoint for expiration. Once a minute, `HotelReservationHoldService` selects up to 100 `Pending Payment` reservations whose `holdExpiresAt` is no longer in the future. Each one moves to `Expired` and drops its room claims in a single transaction. A repeated run, or a run that loses to payment confirmation, leaves the reservation and its rooms unchanged. Search and room details already ignore a hold at the moment `holdExpiresAt` passes, before the job records `Expired`.

Reservation checks are defined by `HOTEL_ROOM_RESERVATION_GUARD`. `HotelsModule` binds `HotelReservationGuard` to that provider. The guard implements `withInventoryLock` and reports a Confirmed overlap or an unexpired Pending Payment hold from `hotel_reservations`. Search and room blocking use that guard and do not read reservation documents themselves.

**Reservation confirmation (HTL-17).** There is no client route that confirms a hotel reservation. PAY-01 calls `HotelReservationConfirmationService.confirmVerifiedPayment` only after it has verified the payment. The argument is `{ reservationId, paymentId, outcome }`. `outcome` is `succeeded`, `failed`, or `unverified`. A failed or unverified outcome does not change the reservation. A succeeded outcome confirms it only while it is `Pending Payment`, `holdExpiresAt` is still in the future, and the owner has a PAY-02 acceptance for that reservation. The same transaction sets `status` to `Confirmed` and sets every selected room's `heldStays.holdExpiresAt` to null. The booking reference created with the hold is kept, and every room stays on that one reservation. The response is the reservation with its selected rooms, dates, server total, reference, and `confirmedAt`. One in-app `booking_confirmation` notification is sent to the owner. A repeated succeeded callback returns the same reference and does not create another reservation or notification. A callback that arrives after the hold has expired does not confirm it.

**Reservation lifecycle (GEN-11).** A reservation is created as `Pending Payment`. That can become `Confirmed` only after a verified successful payment while the 10-minute hold is still open, or `Expired` when the hold ends without that payment. Expiry releases every room on the reservation in the same transaction. If one room cannot be released, the reservation stays `Pending Payment` and the other rooms stay held. `Confirmed` can become `Completed` after the UTC check-out date, or `Cancelled` through the owner cancellation workflow. `Completed`, `Cancelled`, and `Expired` do not change again. A late or duplicate payment cannot make an expired, completed, or cancelled reservation `Confirmed`. Repeating a transition that already finished leaves the reservation and its rooms as they are. See [Hotel reservation lifecycle](../architecture/hotel-reservation-lifecycle.md).

**Flight booking lifecycle (GEN-11).** Flight bookings are created as `Pending Payment`, become `Confirmed` only after a verified successful payment while the hold is active, and become `Expired` when the hold ends. Expiry releases held seats in the same transaction. A confirmed booking becomes `Completed` after the latest segment's UTC arrival time, including the return segment of a round trip. `Confirmed` bookings may become `Cancelled` only through an authorized cancellation workflow; `Completed`, `Cancelled`, and `Expired` are terminal. Late or duplicate payments cannot revive an expired or cancelled booking, and repeated lifecycle jobs are idempotent.

**Reservation cancellation (HTL-21).** `GET /api/hotel-bookings/:id/cancellation-quote` and `POST /api/hotel-bookings/:id/cancel` require the registered owner. The quote returns `{ refundPercentage, refundAmount }` and does not change the reservation. The percentage is the accepted hotel cancellation tier for the whole UTC days remaining before check-in, applied to the reservation total. The owner confirms cancellation with `POST /api/hotel-bookings/:id/cancel`. The body is empty. A room id is rejected, and every room on the reservation is released together. The status becomes `Cancelled`. A positive refund is requested through the refund service. A refund that rounds to zero creates no refund record. Check-in day and any later day return `409`. A reservation that is not `Confirmed` returns `409`. Another user's reservation returns `404`. Repeating the cancellation returns the original result and does not create a second refund. A later edit of the hotel's tiers does not replace the tiers accepted at payment. See [Hotel reservation cancellation](../architecture/hotel-reservation-cancellation.md).

**Reservation retrieval (HTL-20).** `GET /api/hotel-bookings` requires a registered user. The owner is the session user; a query `userId` is rejected. The response is `{ upcoming, past, cancelled }`, and each array is present when empty. An item includes the persisted booking reference, status, hotel id, current hotel name when the hotel still exists, snapshotted city and country, check-in, check-out, nights, rooms with their guest counts and prices, total, hold deadline, confirmation time when set, and creation time. It does not include the account id. `Cancelled` and `Expired` stay in `cancelled` with their stored status. `Completed` reservations, and every other reservation whose check-out date is today or earlier in UTC, are `past`. Check-out is not a night. Remaining reservations are `upcoming`. `upcoming` is ordered by check-in, `past` by check-out descending, and `cancelled` by creation time descending. `GET /api/hotel-bookings/:id` returns the same item. A registered user receives 404 for another user's reservation, a missing id, or a malformed id. An administrator may read any reservation. Other roles receive 403.

**Moderator reservation list (HTL-22).** `GET /api/hotels/:id/reservations` requires a hotel moderator. The hotel id is accepted only when it equals the hotel stored on that moderator's account. A different hotel, or a moderator with no assignment, returns `403`. A missing or malformed hotel id returns `404` when it is not a real id; a moderator whose assigned hotel record no longer exists also receives `404`. Other roles receive `401` or `403`. The response is `{ items }`. An item contains the booking reference, the stored status, check-in, check-out, and each room's name, adult count, and child ages. It does not include the guest account, payment id, or price. No reservations returns `200` with `items: []`. Results are ordered by check-in, then id. A query `userId` is rejected.

**Reservation completion and reviews (HTL-23).** A minute job moves a `Confirmed` reservation to `Completed` when its check-out date is today or earlier in UTC. Check-out is not a night. The same conditional update runs before a review is accepted, and repeating it changes nothing. `Pending Payment`, `Cancelled`, `Expired`, and an already `Completed` reservation are not rewritten. `POST /api/hotel-bookings/:id/review` requires the registered owner. The body is `{ rating, text? }`. `rating` is a whole number from 1 to 5. `text` is optional, trimmed, and at most 1000 characters. A client `userId` is rejected. One review is stored for the reservation even when it contains several rooms; a second submission returns `409`. A reservation that is not `Completed` returns `409`. Another user's reservation, a missing id, and a malformed id return `404`. The owner's `GET /api/hotel-bookings/:id` response includes `reviewStatus` and, if submitted, that owner's review fields so the reservation page can edit or delete it; administrators and other users do not receive that review payload. `PATCH /api/reviews/:id` lets the owner change the rating, the text, or both. `DELETE /api/reviews/:id` lets the owner or an administrator delete it. Another user's review returns `404`. Each successful create, edit, and delete rewrites the hotel's `averageRating` and `reviewCount` from the reviews inside the same transaction. The public hotel details average remains the aggregation of those reviews. Paginated review browsing is HTL-24.

**Public ratings and reviews (HTL-24).** `GET /api/hotels/:id/reviews` is public. Guests and registered users receive the hotel's maintained `averageRating` and `reviewCount`, plus one page of reviews. `page` defaults to 1 and `limit` defaults to 10, with a maximum of 50. Reviews are ordered newest first. Each item is `id`, `authorName`, `rating`, `text`, `createdAt`, and `reply`. For ACC-12, `authorName` is `Deleted user` after the reviewing account is deactivated; the response does not include reviewer IDs, account details, reservation, moderator, or payment data. `reply` is null until a hotel moderator saves one. A hotel with no ratings returns `200` with `averageRating: null`, `reviewCount: 0`, `items: []`, and `totalPages: 0`. The average and count are the values written when a review is created, edited, or deleted. This read does not aggregate the rating history. A missing hotel returns `404`. Invalid pagination or an unknown query field returns `400`.

**Hotel moderator replies (HTL-26).** `POST /api/reviews/:id/reply` requires a hotel moderator. The body is `{ text }`. `text` is required, trimmed, and at most 1000 characters. The review id is the path id. The hotel is read from that review, and the moderator's hotel is the `assignedProviderId` stored on the account. A client `hotelId` is rejected. A saved reply returns `201` with `{ reviewId, text, createdAt }`. The same reply is then present on that review from `GET /api/hotels/:id/reviews` and from the hotel details preview, as `{ text, createdAt }`. The moderator account is not returned. A missing or malformed review returns `404`. A review for another hotel, a moderator with no assignment, and any other role return `403`. A missing session returns `401`. A second reply returns `409`. Blank text, text longer than 1000 characters, and an unknown body field return a field-level `400`.

---

## 6. Hotel Booking & Reviews (Owner: Abu Arab)

| Method | Endpoint | Requirement | Role | Description |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/hotel-bookings` | HTL-16, HTL-18 | Registered User | Holds selected rooms together for 10 minutes |
| `GET` | `/api/hotel-bookings` | HTL-20 | Registered User | User's reservations grouped: Upcoming, Past, Cancelled |
| `GET` | `/api/hotel-bookings/:id` | HTL-20, ACC-11 | Owner / Admin | Reservation full details |
| `GET` | `/api/hotel-bookings/:id/cancellation-quote` | HTL-21, PAY-03 | Owner | Previews the refund for a paid reservation before its check-in date |
| `POST` | `/api/hotel-bookings/:id/cancel` | HTL-21, PAY-03 | Owner | Cancels the whole paid reservation and records any positive refund |
| `POST` | `/api/hotel-bookings/:id/review` | HTL-23 | Owner | Submits rating (1-5) and review for Completed reservation |
| `PATCH` | `/api/reviews/:id` | HTL-23 | Owner | Edits review |
| `DELETE`| `/api/reviews/:id` | HTL-23 | Owner / Admin | Deletes review |
| `GET` | `/api/hotels/:id/reviews` | HTL-24 | Public | Paginated hotel reviews (newest first) |
| `POST` | `/api/reviews/:id/reply` | HTL-26 (Bonus) | Hotel Mod | Moderator reply to review |

---

## 7. Payments & Refunds (Owner: Mesbah)

| Method | Endpoint | Requirement | Role | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/bookings/:type/:id/policies` | PAY-02 | Owner | Fetches the applicable terms and revision for an active payment hold |
| `POST` | `/api/bookings/:type/:id/accept-policies` | PAY-02 | Owner | Records explicit acceptance and returns the timestamped receipt |
| `POST` | `/api/payments` | PAY-01 | Owner | Creates or retrieves a test-mode PaymentIntent for the embedded Wayora checkout page |
| `POST` | `/api/payments/:id/retry` | PAY-01 | Owner | Reuses the PaymentIntent while the hold is active |
| `GET` | `/api/payments/:id` | PAY-01 | Owner / Admin | Inspects payment record and status |
| `POST` | `/api/payments/:id/verify` | PAY-01 | Owner / Admin | Reconciles a pending PaymentIntent (or a legacy hosted Checkout Session) against Stripe and returns the verified payment status |
| `POST` | `/api/payments/webhook` | PAY-01 | Stripe Service | Verifies signature, updates booking to Confirmed |
| `GET` | `/api/refunds/:id` | PAY-03 | Owner / Admin | Inspects Stripe refund status (Pending, Refunded, Failed) |

### Provider policy review (PAY-02)

Use `type=flight` for a flight booking and `type=hotel` for a hotel reservation. Both routes require the registered owner's session cookie. The booking must be `Pending Payment` with a future `holdExpiresAt`.

- `GET /api/bookings/:type/:id/policies` returns `200` with `bookingType`, `bookingId`, and a `revision` for the returned terms. Flight responses include `segments` for the outbound and any return flight. Each segment identifies its airline and flight and includes the airline's cancellation tiers, the selected cabin's free bag allowance and per-bag weight limit, and effective extra bag prices and limits. Cabin overrides take precedence over airline defaults. Hotel responses include `hotelId`, `hotelName`, and `policies` with the hotel's local `checkInTime`, `checkOutTime`, and cancellation tiers. Unconfigured times are `null`. An absent cancellation policy or unmatched tier yields a 0% refund under FLT-09 and HTL-10. Reading this endpoint leaves acceptance unchanged.
- `POST /api/bookings/:type/:id/accept-policies` requires `{ "accepted": true, "revision": "<revision from GET>" }`. The client submits this only after the owner checks the box. A successful request returns `200` with `bookingType`, `bookingId`, `revision`, and a server-generated UTC `acceptedAt` timestamp. Repeating the same acceptance returns the original timestamp. The audit collection stores the owner, booking type and ID, revision, and a copy of the accepted terms. Previous revisions retain their receipts.
- Invalid types, request bodies, or revision formats return `400`. A missing session returns `401`, a disallowed role returns `403`, and an unknown booking or another user's booking returns `404`. An expired or closed hold, unavailable booked provider data, or stale revision returns `409`. If terms change while the hold is open, fetch the new revision and ask the owner to accept it.

**PAY-01 integration.** Call `BookingPolicyService.assertAcceptedForPayment(actor, bookingType, bookingId)` from `PaymentsModule` before creating or retrying an intent, using the authenticated actor and persisted booking reference. The service returns a receipt only when the current terms match a stored acceptance for that owner's active hold. Use its `acceptanceId` to link the payment to the accepted terms for refunds and audit. Missing or stale receipts return `409`. PAY-01 owns the payment endpoints and booking-state concurrency checks at initiation.

**Booking integration.** The flight summary creates its seat hold and opens checkout after the server records acceptance. A reservation created through `POST /api/hotel-bookings` can proceed through `/bookings/hotel/:id/policies`. Policy review uses the authoritative `hotel_reservations` records created by HTL-16/18.

### Test-mode checkout and refunds (PAY-01)

- `POST /api/payments` accepts `{ "bookingType": "flight" | "hotel", "bookingId": "<ObjectId>" }`. The backend uses the held booking's persisted amount and currency. It requires the registered owner, an active `Pending Payment` hold, and current PAY-02 consent. A client amount or card field returns `400`. A different owner gets `404`. Missing consent, a closed hold, or a settled payment returns `409`.
- Successful start and retry return `200` with `id`, `bookingType`, `bookingId`, `status`, `amount`, `currency`, `holdExpiresAt`, `refundStatus`, `checkoutUrl: null`, and the PaymentIntent `clientSecret`. The Wayora checkout page uses Stripe Elements to collect card details in Stripe-hosted secure fields; card details are never sent to the backend. The GET payment endpoint omits checkout credentials and returns the server's payment status for the owner or an administrator. `POST /api/payments/:id/verify` retrieves the PaymentIntent already stored on that payment, validates its metadata, mode, amount and currency, and runs the existing hold and inventory settlement checks when Stripe reports success. It does not accept a client-supplied intent ID or amount. Previously created hosted sessions remain verifiable, and an open hosted session is expired before a pending payment is migrated to embedded checkout.
- `POST /api/payments/webhook` verifies `Stripe-Signature` against the original request bytes. A signed `payment_intent.succeeded` event must match the stored PaymentIntent and booking amount before confirming a flight booking or hotel reservation. Duplicate deliveries leave the payment and inventory unchanged. A failed attempt leaves the booking pending. A successful charge received after the hold can no longer be confirmed creates a full refund request in the processing transaction. Legacy paid `checkout.session.completed` events remain supported.
- An expiry worker cancels outstanding Stripe intents for ended holds. The refund worker executes stored requests after commit with their stable Stripe idempotency keys. It reconciles pending refunds and retries recoverable failures. Stripe's terminal refund failures remain visible as `Failed`.
- `GET /api/refunds/:id` returns status to the owner or an administrator. `GET /api/flight-bookings/:id` and `GET /api/hotel-bookings/:id` include the refund ID, amount, and status when a refund exists. See the test-mode setup and scenario checklist in [Stripe payment integration](../architecture/stripe-payment-integration.md).

### Cancellation refunds (PAY-03)

- Both owner quote routes return `200` with `{ refundPercentage, refundAmount: { value, currency } }`. The booking must be `Confirmed` and have a matching captured payment and PAY-02 policy receipt. The service evaluates the accepted outbound airline policy before departure or the accepted hotel tiers before the UTC check-in date.
- Both owner cancellation routes recompute the quote at cancellation time and return `200` with the quote, `bookingId`, `status: "Cancelled"`, `cancelledAt`, and `refund`. The booking status, inventory release, and any positive refund request commit together. The refund is `null` for an amount that rounds to zero. Repeated cancellation returns the original amount and timestamp with the current refund status.
- An unknown or non-owned booking returns `404`. An ineligible status, missing verified payment or receipt, or passed cancellation cutoff returns `409`. The booking ID comes from the path and the owner comes from the session.
- The worker sends the stored refund after commit. An ambiguous Stripe response keeps it `Pending` while the worker reconciles and retries. Verified outcomes become `Refunded` or `Failed`. The request and outcome each have an idempotent notification. For airline cancellations and late captures, the amount is 100% of the captured booking amount. [Refund workflow and verification](../architecture/stripe-refund-integration.md)

---

## 8. Itinerary Planning & Budgeting (Owner: Maleeka)

| Method | Endpoint | Requirement | Role | Description |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/itineraries` | ITN-01 | Registered User | Creates itinerary (title max 100 chars, countries, start date) |
| `GET` | `/api/itineraries` | ITN-03 | Authenticated owner (all roles) | Paginated own itineraries, most recently updated first; canonical country/city names |
| `GET` | `/api/itineraries/:id` | ITN-03, ITN-09, ITN-14, ACC-11 | Owner | Full details with day budgetEntries and city-group budgetSubtotals separated by source currency; legacy currency-less activity costs explicitly unresolved |
| `PATCH` | `/api/itineraries/:id` | ITN-01, ITN-20 | Owner | Edits title, countries, start date, or visibility (Public/Private) |
| `DELETE`| `/api/itineraries/:id` | ITN-01 | Owner | Deletes itinerary after confirmation |
| `POST` | `/api/itineraries/:id/days` | ITN-05 | Owner | Adds sequential day with city and notes (max 60 days) |
| `PATCH` | `/api/itineraries/:id/days/:dayId` | ITN-05 | Owner | Edits day city or notes |
| `DELETE`| `/api/itineraries/:id/days/:dayId` | ITN-07 | Owner | Deletes day; renumbers remaining days and recalculates dates |
| `PATCH` | `/api/itineraries/:id/days/reorder` | ITN-08, ITN-14 | Owner | Body `{dayId, position}`; atomically preserves stable IDs/content and derives numbers/dates/groups with per-currency budget subtotals |
| `DELETE`| `/api/itineraries/:id/days/:dayId` | ITN-07, ITN-14 | Owner | Requires `{"confirm":true}`; removes the day's budgets/activities and associated transport entries atomically; surviving totals derive on read |
| `POST` | `/api/itineraries/:id/days/:dayId/activities` | ITN-10, ITN-14 | Owner (all roles) | Implemented: custom or canonical-attraction activity; required name; optional description/time/cost/attractionId; priced activities require seeded costCurrency |
| `PATCH` | `/api/activities/:id` | ITN-10 | Owner (all roles) | Implemented: nonempty partial edit; null clears time, cost or attractionId; ownership/day cannot be changed |
| `PATCH` | `/api/itineraries/:id/activities/reorder` | ITN-10 | Owner (all roles) | Moves one activity within its existing day using `{dayId, activityId, position}`; preserves IDs/content and rejects stale concurrent order |
| `DELETE`| `/api/activities/:id` | ITN-10 | Owner (all roles) | Implemented: removes the embedded activity and returns {deleted:true} |
| `POST` | `/api/activities/:id/images` | ITN-12, GEN-08 | Owner (all roles) | Implemented: multipart files field; JPG/PNG, <= 5 MiB each and <= 5 total images; returns shared media IDs and URLs |
| `GET` | `/api/activities/:id/images` | ITN-12 | Owner (all roles) | Implemented: lists persisted ready media references for this activity, ordered by slot; empty images array when none |
| `DELETE`| `/api/activities/:id/images/:imageId` | ITN-12 | Owner (all roles) | Implemented: removes only an image associated with this owned activity; retains bytes referenced by other media metadata |
| `POST` | `/api/itineraries/:id/days/:dayId/budgets` | ITN-14 | Owner (all roles) | Implemented: required category (Food, Accommodation, In-city Transport, Activities), non-negative decimal amount and seeded currency |
| `GET` | `/api/itineraries/:id/days/:dayId/budgets` | ITN-14 | Owner (all roles) | Implemented: {items:[entries]}, including an empty list |
| `PATCH` | `/api/budgets/:id` | ITN-14 | Owner (all roles) | Implemented: nonempty partial edit; owner/day cannot be reassigned; stale concurrent edits 409 |
| `DELETE`| `/api/budgets/:id` | ITN-14 | Owner (all roles) | Implemented: deletes only the selected owned entry; returns {deleted:true} |
| `POST` | `/api/itineraries/:id/transport-costs` | ITN-16 | Owner (all roles) | Implemented: required mode, fromCityId, toCityId, decimal amount, seeded currency and stable dayId belonging to this itinerary |
| `GET` | `/api/itineraries/:id/transport-costs` | ITN-16 | Owner (all roles) | Implemented: {items:[entries]} with original amounts/currencies; empty array when none |
| `PATCH` | `/api/transport-costs/:id` | ITN-16 | Owner (all roles) | Implemented: nonempty partial edit; day reassignment is limited to the same itinerary; stale concurrent edits return 409 |
| `DELETE`| `/api/transport-costs/:id` | ITN-16 | Owner (all roles) | Implemented: removes only this owned entry and returns {deleted:true} |
| `GET` | `/api/itineraries/:id/budget-summary` | ITN-14 | Owner (all roles) | Implemented: exact decimal-string category/day/itinerary totals by source currency, including activities and intercity transport once; unresolved legacy costs explicit. Preferred-currency conversion belongs to ITN-18 |
| `GET` | `/api/itineraries/:id/budget-summary/converted` | ITN-18 | Owner (all roles) | Implemented: unchanged source summary plus conversion into profile preferredCurrency, dated daily cached FXRatesAPI quotes, exact pair ratios, stale/fallback metadata and consistent converted day/category/itinerary totals; no booking-price conversion |
| `GET` | `/api/itineraries/public/search` | ITN-20, ITN-21 | Public | Implemented: page/limit, literal keyword over title/canonical country/city names, inclusive minDuration/maxDuration, canonical country/cityId filters; excludes Private/deleted/unavailable authors |
| `GET` | `/api/itineraries/public/:id` | ITN-21 | Public | Implemented: read-only author ID/name, days, activities, budget entries, transport and exact source-currency budget summary; no profile FX conversion |
| `POST` | `/api/itineraries/:id/clone` | ITN-21 | Authenticated account (all itinerary roles) | Implemented: 201 Private independent snapshot with new day/activity/budget/transport IDs, remapped transport days and source-author attribution; GEN-08 image associations are not copied |
| `POST` | `/api/favourites/hotels/:hotelId` | BON-02 | Registered User | Saves an existing active hotel idempotently |
| `POST` | `/api/favourites/itineraries/:itineraryId` | BON-02 | Registered User | Saves an itinerary only through the existing public itinerary visibility check |
| `GET` | `/api/favourites` | BON-02 | Registered User | Lists the caller’s saved hotel and public itinerary details; unavailable references are omitted |
| `DELETE` | `/api/favourites/hotels/:hotelId` | BON-02 | Registered User | Removes only the caller’s hotel favourite; repeat removal is safe |
| `DELETE` | `/api/favourites/itineraries/:itineraryId` | BON-02 | Registered User | Removes only the caller’s itinerary favourite; repeat removal is safe |
| `GET` | `/api/itineraries/:id/hotels` | ITN-09, ITN-25 | Authenticated owner or available Public reader | Implemented: groupStartDayId=cityGroups[].dayIds[0], guests, optional rooms/page/limit; derives canonical city/country and inclusive check-in/exclusive checkout; delegates unchanged to HTL-11 hotel search |
| `GET` | `/api/itineraries/:id/flights` | ITN-26 | Authenticated owner or available Public reader | Implemented: departureAirport/passengers, optional tripType/date overrides and shared refinements; exact first-day city_id to airport mapping; start/last-day defaults; unchanged FLT-11/12 pages per airport; explicit unsupported destination when none |
| `POST` | `/api/itineraries/:id/bookings` | ITN-27 (Bonus) | Owner | Implemented: {dayId,bookingType,bookingId}; 201 reference to an owned Confirmed/Completed flight/hotel booking; one contribution per itinerary; duplicate/ineligible/concurrent day change 409 |
| `GET` | `/api/itineraries/:id/bookings` | ITN-27 | Owner | Implemented: {items:[references with dayId]}; Private/Public non-owner denied; no passenger/payment data |
| `DELETE` | `/api/itineraries/:id/bookings/:linkId` | ITN-27 | Owner | Implemented: unlinks only, never cancels/refunds booking; live budget removes cost |
| `GET` | `/api/itineraries/:id/pdf` | ITN-28 (Bonus) | Authenticated owner or available Public reader | Implemented: binary application/pdf; optional disposition=attachment (default) or inline for browser printing; current saved days/activities/canonical names and original-currency budgets including eligible linked costs; no-store; 400 invalid query, 401 unauthenticated, 403 forced password change, 404 missing/inaccessible, 503 unavailable source/generation limit |

---

**Favourites (BON-02).** The API stores only relationships in the `favourites` collection, with a unique owner/type/item key. Hotel references must identify an existing non-deactivated hotel. Itinerary saves and reads delegate to the public itinerary detail service, which excludes private, hidden, deleted, and unavailable-author itineraries. Lists are scoped by the authenticated account and omit references that become unavailable later. Removing a favourite never deletes the referenced hotel or itinerary.

## 9. Blog, Community & Reporting (Owner: Ritaj)

| Method | Endpoint | Requirement | Role | Description |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/posts` | BLG-01 | Registered User | Creates a post (Draft by default or Published); optional tags and up to five JPG/PNG images via the shared GEN-08 media service |
| `GET` | `/api/posts?page=1&limit=20&tag=cairo&search=cairo` | BLG-02, BLG-09 | Public | Paginated published posts with optional exact tag filtering and keyword search/ranking |
| `GET` | `/api/posts/search?search=cairo&page=1&limit=20` | BLG-09 | Public | Searches published posts across title, tags, and author name, ranked by interaction score |
| `GET` | `/api/posts/:id` | BLG-02 | Public | Published post details; drafts and deleted posts return 404 |
| `GET` | `/api/posts/mine` | BLG-03 | Registered User | Paginated summaries of the authenticated author's posts, including drafts |
| `GET` | `/api/posts/mine/:id` | BLG-04 | Registered User | Full details for an owned post, including private drafts, for editing; other authors' and deleted posts return 404 |
| `PATCH` | `/api/posts/:id` | BLG-04, BLG-08 | Author | Updates one or more of title, body, and full tags array (max 5 tags) |
| `DELETE`| `/api/posts/:id` | BLG-04 | Author | Soft-deletes an owned post (204); retained for associated-data integrity |
| `POST` | `/api/posts/:id/comments` | BLG-05 | Registered User | Comments on post (max 500 characters) |
| `GET` | `/api/posts/:id/comments` | BLG-05 | Public | Chronological comments on a published post |
| `PATCH` | `/api/comments/:id` | BLG-07 | Commenter | Edits an owned comment (1–500 characters) |
| `DELETE`| `/api/comments/:id` | BLG-07 | Commenter | Deletes an owned comment (204) and decrements the post comment counter |
| `POST` | `/api/posts/:id/like` | BLG-06 | Registered User | Likes a published post once per user; returns current like state and count |
| `DELETE`| `/api/posts/:id/like` | BLG-06 | Registered User | Removes the authenticated user's like; returns current like state and count |
| `POST` | `/api/posts/:id/images` | BLG-10, GEN-08 | Author | Attaches JPG/PNG images (<= 5 MB each, max 5 total per post) via the shared GEN-08 media service |
| `DELETE`| `/api/posts/:id/images/:imageId` | BLG-10 | Author | Removes an attached image from an owned post and cleans up its stored media asset |
| `GET` | `/api/tags/:tag/posts` | BLG-08, BLG-11 | Public | Paginated published posts matching the exact tag (case-insensitive) |
| `GET` | `/api/authors/:id` | BLG-12 | Public | Public author profile showing posts and public itineraries |
| `PATCH` | `/api/posts/:id/itinerary` | BLG-13 | Author | Attaches an owned itinerary reference to an owned blog post |
| `POST` | `/api/reports` | GEN-09 | Registered User | Submits a report for a post, comment, hotel review, or public itinerary with a required reason |
| `POST` | `/api/reports/:type/:id` | GEN-09 | Registered User | Parameterized report submission for supported content with a required reason |

---

### BLG-01 creation contract

`POST /api/posts` accepts JSON or multipart form data. `title` (trimmed, 1–160 characters) and `body` (trimmed, non-empty) are required. `status` is `Draft` or `Published` and defaults to `Draft`. `tags` is optional, contains up to five unique strings of at most 30 characters, and is sent as a JSON array string for multipart requests. Multipart requests may include up to five JPG/PNG files under `files`; the shared GEN-08 service enforces file signatures, MIME agreement, and a 5 MB per-image limit. The response includes the generated post ID, authenticated author's ID, status, tags, image asset IDs/URLs, and timestamps. `GET /api/posts` returns only Published, non-deleted records and uses `page` (default `1`) and `limit` (default `20`, maximum `100`). An optional `tag` filters exact case-insensitive matches.

### BLG-02 published post browsing and details

`GET /api/posts?page=1&limit=20&tag=cairo` is public and returns a paginated `items` array with `total`, `page`, `limit`, and `totalPages`. It includes Published, non-deleted posts only. The optional `tag` value must contain 1–30 characters and matches an exact tag case-insensitively. Invalid pagination or tag input returns `400`; an empty result is a valid page with an empty `items` array.

`GET /api/posts/:id` returns a single Published, non-deleted post with its author ID, creation date, body, tags, images, like/comment counters, and a `comments` array ordered oldest first. Drafts, deleted posts, invalid IDs, and missing IDs return `404`.

### BLG-03 author post listing

`GET /api/posts/mine` requires a registered-user access cookie and never accepts an author ID from the caller. Optional `page` (default `1`) and `limit` (default `20`, maximum `100`) parameters use the shared pagination convention. The response contains `items` with only `id`, `title`, `status`, `createdAt`, `likeCount`, and `commentCount`, plus `total`, `page`, `limit`, and `totalPages`. Draft and Published posts are included; soft-deleted posts are omitted. Empty results return an empty `items` array and `total: 0`.

The summary counters are denormalized fields on the post and default to zero. Comment and like operations update their respective counters.

### BLG-04 owned post retrieval for editing

`GET /api/posts/mine/:id` requires a registered-user access cookie. It returns the full saved content for the authenticated author's non-deleted post, including body, tags, status, image references, and timestamps. Drafts are available only through this owner-scoped route; the public `GET /api/posts/:id` continues to return only published posts. Invalid IDs, deleted posts, and posts owned by someone else return `404` without disclosing whether another author's post exists.

### BLG-04 post edits and deletion

`PATCH /api/posts/:id` requires a registered-user access cookie and updates one or more of `title`, `body`, and `tags`. Titles are trimmed and limited to 1–160 characters; bodies are trimmed and non-empty. A supplied tags array replaces the current tags and must contain at most five unique, non-empty strings of at most 30 characters. Tags are trimmed and stored in lowercase. Empty updates, invalid values, missing posts, and posts owned by another account are rejected.

`DELETE /api/posts/:id` is author-only and returns `204 No Content`. Deletion is soft: `deletedAt` is set while the record remains available for comment/like references. Published-post and author-list queries exclude deleted posts.

### BLG-06 likes

`POST /api/posts/:id/like` and `DELETE /api/posts/:id/like` require an authenticated registered user. Likes are unique per post and user. Repeated likes and repeated unlikes are idempotent and do not change `likeCount` after the first state transition. Both endpoints return `{ liked, likeCount }`; post list, detail, and author-list responses also expose `likeCount`. Invalid IDs and posts that are unpublished or deleted return `404`; guests receive `401` and disallowed roles receive `403`.

### BLG-07 comment edits and deletion

`PATCH /api/comments/:id` and `DELETE /api/comments/:id` require an authenticated registered user and enforce comment ownership (`authorId`). `PATCH /api/comments/:id` accepts `{ content }` (trimmed, 1–500 characters) and returns the updated comment without changing its `createdAt` chronological position or the post's `commentCount`. `DELETE /api/comments/:id` removes the comment, atomically decrements the parent post's `commentCount` (never below zero), and returns `204 No Content`. Blank or oversized content returns `400`; guests receive `401`, disallowed roles receive `403`, and invalid IDs, missing comments, or comments owned by another user return `404`.

### BLG-08 tag search

Tag values are normalized to lowercase and duplicates are rejected after normalization (for example, `Cairo` and ` cairo ` are duplicates). `GET /api/tags/:tag/posts?page=1&limit=20` is public and returns a paginated list of exact, case-insensitive tag matches among Published, non-deleted posts only. A tag must contain 1–30 characters. The route shares the existing post schema; it does not create a separate tag collection.

### BLG-09 blog post search and ranking

`GET /api/posts?search=<keyword>` (or `q` / `keyword`) and `GET /api/posts/search` are public and search Published, non-deleted posts case-insensitively across `title`, `tags`, and author `name`. Each item includes `title`, `authorId` (and resolved `authorName`), `createdAt`, `excerpt` (up to 160 characters), `likeCount`, `commentCount`, and `interactionScore` (`likeCount + commentCount`). Results are ranked by `interactionScore` descending, with newer posts (`createdAt` descending) first when scores are equal. Draft and soft-deleted posts are excluded. When no posts match, the endpoint returns a valid empty page (`items: []`, `total: 0`, `totalPages: 0`).

For ACC-12, published blog feed/search queries and direct public-post reads exclude posts whose author is Deactivated. Existing comments remain visible and use `authorName: "Deleted user"` for deactivated or missing authors; the frontend does not link that label to an author profile.

### BLG-10 blog post image management

`POST /api/posts/:id/images` and `DELETE /api/posts/:id/images/:imageId` require an authenticated registered user and enforce post ownership (`authorId`). `POST /api/posts/:id/images` accepts `multipart/form-data` with one to five JPG/PNG files under `files` (at most 5 MB per image) using the shared GEN-08 `MediaUploadService`, enforces a maximum of five total images per post, and returns the updated post with persisted `{ assetId, url }` references. `DELETE /api/posts/:id/images/:imageId` verifies the image belongs to the owned post, removes the file and media record via `MediaUploadService.removeForEntity`, removes the reference from `images`, and returns the updated post. Invalid formats, missing files, or exceeding five images return `400`; files over 5 MB return `413`; guests receive `401`, disallowed roles receive `403`, and invalid IDs, missing images, or posts not owned by the caller return `404`.

### BLG-12 public blog author profile

`GET /api/authors/:id` is a public endpoint that returns an author's public profile containing `author: { id, name, joinedAt }`, paginated published blog posts (`posts`), and paginated `Public` itineraries (`itineraries`). Private account fields (such as `email`, `phoneNumber`, `passwordHash`, `role`, `status`, and `preferredCurrency`) are strictly excluded. Only `Published`, non-deleted, non-hidden blog posts and `Public`, non-hidden itineraries are returned; draft/deleted/hidden posts, `Private`/hidden itineraries, and private nested itinerary fields (`days`, `bookingLinks`, `budgetEntries`, `transportCosts`) are excluded. Attached itinerary references on published posts are exposed only when the referenced itinerary is `Public` and not hidden. Both `posts` and `itineraries` follow the shared GEN-05 pagination convention (`DEFAULT_PAGE_SIZE = 10`, `MAX_PAGE_SIZE = 100`, `pagination: { page, limit, total, totalPages, hasNextPage, hasPreviousPage }`), supporting shared `page`/`limit` or independent `postsPage`/`postsLimit` and `itinerariesPage`/`itinerariesLimit` query parameters. Authors with no published posts or no public itineraries return empty `items: []` arrays with `total: 0` and `totalPages: 0`. Invalid, missing, or deactivated author IDs return `404 Not Found`; invalid pagination parameters return `400 Bad Request`.

### BLG-13 blog post itinerary attachments

`PATCH /api/posts/:id/itinerary` (and optional `itineraryId` on `POST /api/posts` and `PATCH /api/posts/:id`) requires an authenticated registered user and enforces both blog-post ownership (`authorId`) and itinerary ownership (`ownerId`). The backend validates that `itineraryId` is a valid itinerary reference owned by the caller and persists only `itineraryId` on the blog post without duplicating itinerary content. When retrieving a published post (`GET /api/posts/:id` or published post listings), the attached itinerary reference (`itineraryId` and `itinerary: { id, title, countries, startDate, numberOfDays, visibility }`) is exposed only when the referenced itinerary exists and has `visibility: 'Public'`. Missing, invalid, or `Private` itinerary references are handled safely by returning `itineraryId: null` and `itinerary: null` on public reads. Blank or malformed `itineraryId` values return `400`; guests receive `401`, disallowed roles receive `403`, and missing or unowned posts/itineraries return `404`.

### GEN-09 user content reporting

`POST /api/reports` and `POST /api/reports/:type/:id` allow authenticated registered users to report inappropriate or policy-violating content across the platform. Supported content types include blog posts (`post`), blog comments (`comment`), hotel reviews (`review`), and public itineraries (`itinerary`).

The frontend exposes review reporting beside reviews on `/hotels/:id` and itinerary reporting on `/itineraries/explore/:id`. The shared report form is shown to registered users; guests can follow a sign-in link back to the content, while administrator and moderator accounts do not see the report control. Existing post and comment report controls remain available on their blog detail views.

- **Authentication & Authorization**: Requires an active registered user access cookie (`access_token`). Unauthenticated requests receive `401 Unauthorized`; non-registered user roles receive `403 Forbidden`.
- **Payload & Parameters**:
  - `POST /api/reports` accepts JSON `{ contentType: 'post' | 'comment' | 'review' | 'itinerary', contentId: string, reason: string }` (aliases `type` and `id` are supported).
  - `POST /api/reports/:type/:id` accepts path parameters `type` and `id`, with JSON body `{ reason: string }`.
  - `reason` is required, trimmed, and must contain between 1 and 1000 characters. Blank or missing reasons return `400 Bad Request`.
- **Content Existence & Reportability Validation**:
  - Blog posts must exist, have status `Published`, `deletedAt: null`, and not be hidden (`isHidden != true`). Draft, deleted, or hidden posts return `404 Not Found`.
  - Blog comments must exist and not be hidden (`isHidden != true`). Missing or hidden comments return `404 Not Found`.
  - Hotel reviews must exist and not be hidden (`isHidden != true`). Missing or hidden reviews return `404 Not Found`.
  - Itineraries must exist, have visibility `Public`, and not be hidden (`isHidden != true`). Private, missing, or hidden itineraries return `404 Not Found`.
  - Unsupported content types or malformed content IDs return `400 Bad Request`.
- **Duplicate Prevention**:
  - Each user may report a given content item at most once.
  - Uniqueness is enforced both in application logic and by a compound unique index on `{ reporterId: 1, contentType: 1, contentId: 1 }` in the `content_reports` collection.
  - Duplicate submissions return `409 Conflict` without creating duplicate records.
- **Administrative Moderation Access**:
  - Reports are stored with `status: 'Open'` and timestamps.
  - `GET /api/admin/reports` (Administrator-only) provides paginated access to open and historical reports with standard pagination metadata (`page`, `limit`, `total`, `totalPages`, `hasNextPage`, `hasPreviousPage`) and optional filtering by `status` and `contentType`.

### GEN-10 administrative report resolution

`PATCH /api/admin/reports/:id` is restricted to administrators and accepts `{ action: 'dismiss' | 'hide' | 'delete' }`. Dismissal changes an open report to `Dismissed` without changing the reported content. `hide` delegates to the shared content-moderation service and changes the report to `Hidden`; `delete` delegates to the same service and changes the report to `Deleted`. Each resolution stores `resolvedAt`, `resolvedBy`, and `resolutionAction`; dismissal also creates an append-only audit record, while hide/delete create the corresponding content-moderation audit record. Only `Open` reports can be resolved; repeated resolution attempts return `409 Conflict`, and failed content operations leave the report open.

## 10. Shared Data Contracts & Cross-Module Interfaces

### A. Standard Booking Status Values (GEN-11)
```typescript
export enum BookingStatus {
  PENDING_PAYMENT = 'Pending Payment',
  CONFIRMED = 'Confirmed',
  COMPLETED = 'Completed',
  CANCELLED = 'Cancelled',
  EXPIRED = 'Expired',
}
```

### B. Cabin Categories (FLT-04)
```typescript
export enum CabinType {
  ECONOMY = 'Economy',
  PREMIUM_ECONOMY = 'Premium Economy',
  BUSINESS = 'Business',
  FIRST = 'First',
}
```

### C. Standard User Roles
```typescript
export enum UserRole {
  GUEST = 'Guest',
  REGISTERED_USER = 'Registered User',
  AIRLINE_MODERATOR = 'Airline Moderator',
  HOTEL_MODERATOR = 'Hotel Moderator',
  ADMINISTRATOR = 'Administrator',
}
```

## 11. Shared Media Uploads (GEN-08)

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/media/:entityType/:entityId` | Access cookie | Uploads JPG/PNG images only when the authenticated user is authorized for the target airline, hotel, blog post, or itinerary activity |
| `GET` | `/api/media/files/:storageName` | Public URL | Retrieves a stored image using its generated filename |
| `DELETE` | `/api/media/:assetId` | Access cookie | Removes an image uploaded by the authenticated user |

The upload endpoint accepts multipart form data with a `files` array. Each image must be JPG or PNG based on its file signature, match its declared MIME type, and be no larger than 5 MB. Hotels, blog posts, and itinerary activities accept up to five images each; airlines accept one logo. Files use generated server filenames. Each stored media record associates the URL with the entity type, entity ID, and authenticated uploader. Storage directory and public base URL are configured with `MEDIA_STORAGE_DIR` and `MEDIA_PUBLIC_BASE_URL`.

Upload authorization is entity-specific: administrators or the assigned moderator may upload hotel and airline media; registered users may upload to their own blog posts; and any authenticated itinerary owner may upload to an activity in their itinerary. Requests that fail these ownership checks are rejected before media is stored.
