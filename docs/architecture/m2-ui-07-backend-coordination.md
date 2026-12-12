# M2-UI-07 (#241): backend and team coordination report

Date: 2026-11-27. This report requests coordination; it does not implement or approve backend changes. No endpoint below is invented. Existing frontend failures remain visible.

## Status update (2026-12-12)

The ACC-17 production-adapter gap described below has been resolved in the current checkout. `AppModule` imports the flight and hotel source modules into `AdminModule` and binds both exported read adapters to their repository tokens. The adapters and admin endpoint have isolated integration/e2e coverage; the app composition-root test now asserts both production tokens resolve to their source adapters. See `docs/architecture/admin-booking-read-adapters.md` and `docs/testing/acc-17-admin-bookings-audit.md`. The old 2026-11-27 finding below is retained as historical evidence. The separate dashboard detail-navigation gap remains: the normalized row does not expose source booking IDs.

## Blocking: production admin booking repositories

`backend/src/app.module.ts:64` calls `AdminModule.forRoot()` with no options. `AdminBookingsService` optionally injects `FLIGHT_BOOKING_READ_REPOSITORY` and `HOTEL_RESERVATION_READ_REPOSITORY` from `modules/admin/booking-read-repository.ts`. Neither token has a production provider registration in this checkout. Calling the service without adapters produces 503: flight booking data is unavailable until its module registers the ACC-17 read adapter. Selecting hotel requires the missing hotel adapter too. This blocks the real overview, not just detail navigation.

Requested coordination with booking/backend owners:

1. Supply the existing AdminBookingReadRepository contract for each source, reusing authoritative flight booking/hotel reservation models. Register/export/import providers into AdminModule through its supported module options; do not copy records or weaken admin guards.
2. Implement count/list with identical status/service-date-overlap filters and stable date/reference sorting. Preserve authoritative minor-unit amount/currency and the existing platform-currency validation.
3. Add production-module wiring tests that resolve both tokens and exercise real adapter-backed admin list reads with isolated fixtures. Current service tests inject repositories; current admin-booking HTTP tests mock the service and cannot verify app wiring.
4. Retest mixed/individual sources, pagination, empty lists, permissions and currency errors. Do not report the live overview PASS until these bindings exist and live acceptance succeeds.

## Blocking: FLT-29 legacy flight cabins compatibility

Confirmed on 2026-11-27 during M2-UI-07 manual acceptance. The user successfully created an Airline Moderator assigned to EgyptAir (`6aec7765d7ecbcdd06909d8c`), authenticated, completed mandatory password change and loaded the role-specific dashboard. Administrator-only controls were hidden and restricted dashboard access was denied. The user also reported successful Administrator dashboard/account listing, provider management interface, report/audit empty states and destructive confirmation dialog checks. These results do not certify untested operations, hotel moderator flows or responsive/keyboard acceptance.

**Reproduced failure:** direct Swagger GET `/api/flights/6aec7995d7ecbcdd06909d99/bookings?page=1&limit=10` returns HTTP 500. Read-only database inspection confirmed the flight belongs to the assigned airline, has no stored `cabins` field and has zero matching bookings.

**Exact cause:** `FlightManifestService.findOwnFlight` uses `$map` with `input: '$cabins'` (`backend/src/modules/flights/flight-manifest.service.ts:238`). The actual aggregation succeeds but returns `cabins: null`. `listBookings` calls `flight.cabins.map(...)` at line 111, reproducing `TypeError: Cannot read properties of null (reading 'map')`; the spread at line 124 also assumes an array. Although `flight.schema.ts:61` defines `default: []`, aggregation output does not hydrate that default for an existing record missing the field.

**Passenger export:** GET `/api/flights/:id/passengers/export` shares `findOwnFlight` and performs the same mapping at line 167. It is affected by code inspection, **not manually verified**; no successful or failed manual export result is claimed.

**Classification:** backend legacy-data compatibility defect, not a frontend integration or missing repository-registration issue. `FlightsModule` registers the manifest controller/service and required flight, booking and seat-assignment models. The read-only aggregation completed successfully, so the observed error is not an unsupported database operator. Existing assigned-airline ownership checks remain required. This issue is separate from the ACC-17 admin adapters above. Original running-console logs were unavailable; the exception filter logs unexpected exceptions and returns a generic 500.

Requested coordination with the FLT-29 / #87 backend owner (requires approval before implementation):

1. Normalize missing/null cabin input with `$ifNull: ['$cabins', []]` and consistently handle empty cabin arrays in booking listing and passenger export, including mapping and spreading. Do not fabricate cabin inventory or silently rewrite existing records.
2. Return a valid empty booking list and header-only CSV for a flight with no cabins/bookings; explicitly handle malformed non-array cabin data rather than allowing an incidental TypeError.
3. Add isolated regression tests for absent, null and empty cabins on both endpoints, retaining authorization, pagination, availability and passenger-data safeguards. Do not reset or reseed development data.
4. After repair, repeat assigned-flight list and passenger export in Swagger. Booking retrieval currently remains **FAIL**; export remains **not manually verified**.

No backend implementation or database record was changed during investigation or this documentation update.

## Inclusive date contract

The existing DTO accepts strict ISO8601 strings; `AdminBookingsService.toFilters` uses `new Date` for inclusive instant bounds. It does not define a UI calendar timezone or expand a date-only upper bound. A bare 2026-12-01 becomes 2026-12-01T00:00:00.000Z.

The repaired frontend therefore accepts explicitly offset date/time instants (Z or an offset such as +02:00), passes them unchanged, and labels the upper instant inclusive. It does not infer the browser timezone, append an arbitrary UTC end-of-day, or change backend filters. For a chosen local final day, a user may supply its exact ending instant, e.g. 2026-12-01T23:59:59.999+02:00. Regression tests cover preservation of this bound and reject ambiguous date-only values.

Backend/product owners must agree the timezone and inclusive/exclusive rules before reintroducing automatic date-only calendar selection. Daylight-saving handling, service-local versus viewer-local dates and source adapter overlap behavior require that decision. The explicit-instant frontend is implemented/tested; calendar-day convenience and real adapter date filtering remain pending coordination.

## Other contracts requiring team agreement

| Gap | Actual current evidence | Requested capability / owner coordination | Status |
| --- | --- | --- | --- |
| Account identifiers | AdminAccountsService.listAccounts maps name/email/role/status/registrationDate, omitting stable ID | Account API owner: return a stable authorized identifier so actions can target the selected named account; preserve safe field projection | PENDING |
| Account details/deletion | AdminAccountsController has listing and status PATCH operations only | Define permitted admin detail/deletion behavior, retention and irreversible-action policy. Do not substitute /users/me self-deactivation | PENDING; unsupported frontend actions not fabricated |
| Provider discovery | AdminProviderStatusController has status mutations; no admin provider directory contract | Provide authorized browse/selection of canonical airline/hotel ID, name/type/current status, including deactivated providers for reactivation. Existing forms require independently verified IDs | PENDING |
| Moderator reassignment | AdminModeratorsController exposes POST creation only | Decide role/provider reassignment permissions, provider validation, session invalidation and audit behavior; initial creation assignment already works where supported | PENDING |
| Assigned-provider discovery | AuthenticatedUser/public profile omit assignedProviderId; services resolve it privately for authorization | Agree a staff-specific trusted discovery capability for the current assignment and eligible resources. Never accept a client claim as ownership | PENDING; backend ownership checks retained |
| Assigned airline flight discovery | Manifest GET /flights/:id/bookings requires a flight ID; there is no assigned-flight list in the inspected controller | Coordinate #236 flight-management selection/navigation; current manual-ID entry is a documented interim integration | PENDING |
| Admin booking details/navigation | Existing GET /api/flight-bookings/:id and GET /api/hotel-bookings/:id both permit Administrator access; AdminBookingRecord omits the source booking ID | Have the overview adapters return a stable source booking ID with bookingType, then coordinate frontend links to the existing authorized detail contracts/screens. A booking reference is not a booking ID; do not invent another backend detail API or duplicate traveler transactions | BLOCKED on source IDs/adapters and frontend route coordination |
| #236 flight management | Staff CRUD screens absent from this frontend checkout | Obtain actual route contracts from #236 and connect role-limited navigation. Existing public /flights/[id] is reused only after an authorized manifest read | PENDING; no duplicate CRUD |
| #237 hotel/room management | Staff hotel/room editing routes absent here | Obtain actual route contracts from #237; preserve assigned-hotel scoping and reuse their screens. Existing /hotels/[id] detail link remains | PENDING; no duplicate CRUD |
| #243 reservation coordination | Assigned-hotel read-only reservation API exists; traveler reservation transactions have a separate owner | Agree moderator/traveler entry points and session expectations with #243; keep creation/payment/confirmation/cancellation flows there | PENDING coordination; no duplicate transaction UI |

Account/provider mutations continue to require explicit confirmation, fresh backend-session identity and backend authorization. A valid-looking ObjectId is not treated as evidence of resource ownership or identity. Manual-ID controls explicitly require a verified ID until discovery contracts exist.

## Submission gate

Frontend repairs can be reviewed independently, but #241 must not be marked fully integrated/Done while the booking overview is unwired, required discovery/parallel routes are unresolved, or required live acceptance remains blocked/unverified. Backend work needs separate authorization; none was performed during the frontend repair phase.

## Post-audit coordination clarification

The mandatory password-change recovery message is corrected in the frontend only; the backend guard still rejects protected reads/writes. Existing booking-detail routes are available, so the overview identifier/adapter gap, not an absent detail endpoint, blocks safe navigation. No backend fixes are included. Account listing and suspension/provider management are #9 (ACC-14) and #11 (ACC-15/ACC-16); #241 currently mislabels #14-#16, which are flight-related issues. Historical prompt text is preserved. Initial moderator assignment is supported; existing-moderator reassignment remains a capability discussion rather than a separate unconditional #241 acceptance criterion.
