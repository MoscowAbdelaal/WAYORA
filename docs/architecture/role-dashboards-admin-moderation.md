# M2-UI-07: role dashboards, administration and moderation

Branch: `feature/M2-UI-07-role-dashboards-admin-moderation`.

## Route and session contract

The dynamic Next App Router entry is `/dashboard/[[...section]]`. The server renders the shell without private data; the client obtains the current httpOnly-cookie identity from `GET /api/auth/me` through the shared apiClient. Staff records are loaded only after that response permits the section. No local-storage role, query parameter, provider claim or JWT decoding grants access. Requests send credentials and use no-store caching. Unknown nested sections fail closed.

| Route | Permitted role | Data / operations |
| --- | --- | --- |
| `/dashboard` | Administrator, Airline Moderator, Hotel Moderator | Role-specific navigation and available module entry points; no invented statistics |
| `/dashboard/accounts` | Administrator | Account list, supported filters/pagination, verified-ID suspend/reactivate controls |
| `/dashboard/providers` | Administrator | Verified airline/hotel ID deactivation/reactivation; provider impact is distinct from account status |
| `/dashboard/moderators` | Administrator | Moderator creation with role, canonical provider ID and temporary password |
| `/dashboard/bookings` | Administrator | Read-only overview backed by the registered ACC-17 flight-booking and hotel-reservation adapters; booking-detail navigation still needs stable source IDs |
| `/dashboard/reports` | Administrator | Open queue by default, supported filters, authoritative report detail and dismiss/hide/delete resolution |
| `/dashboard/moderation` | Administrator | Confirmed direct hide/delete for post/comment/review/itinerary |
| `/dashboard/audit` | Administrator | Read-only audit list, supported action/target filters and allowlisted details |
| `/dashboard/flight-bookings` | Airline Moderator | Flight-ID booking/passenger list, cabin availability, supported status/pagination; link to existing flight details |
| `/dashboard/hotel-reservations` | Hotel Moderator | Assigned hotel reservation/room/guest view; link to existing hotel details |

The shared header shows the dashboard link only after a staff identity is verified. Registered users, guests and forced-password-change accounts do not see staff controls. Direct dashboard requests still verify the server identity; the backend enforces every actual read/write and provider assignment. Header/dashboard identities refresh when the browser window regains focus. Before any confirmed mutation, the dashboard reads /auth/me again and requires the same account ID and role. A changed session blocks the write and clears the privileged view. This extra check does not replace server guards; a session can change at any time and the backend remains authoritative.

401/403 clear the privileged view. The exact 403 guard message `Change your temporary password before accessing this resource` displays password-change instructions and requires re-login; it never grants an identity or triggers staff reads. Other 403 responses retain the ordinary access-denied state; 404 does not leak resource existence; 409 asks the user to refresh after a concurrent change; 503/network failures provide expected error/retry states. Requests are abortable and stale list responses are not reused across filters/pages/users. Counts come only from returned pagination or assigned-hotel items. The hotel list is unpaginated because its API accepts no pagination/filter parameters.

## APIs reused unchanged

- ACC-13: POST `/admin/moderators`, body `{name,email,role,providerId,temporaryPassword}`. Temporary password stays in form memory only and is omitted from confirmations/results. Creation does not guarantee invitation email delivery; SMTP availability remains a backend concern. Mandatory password change is preserved.
- ACC-14/15/16: GET `/admin/accounts`, PATCH `/admin/accounts/:id/suspend|reactivate`. Filters: search/role/status/page/limit.
- Provider controls: PATCH `/admin/providers/:type/:id/deactivate|reactivate`. No account-status mutation is used to represent provider status.
- ACC-17: GET `/admin/bookings`, filters bookingType/status/dateFrom/dateTo/page/limit. Amounts use the existing shared currency minor-unit formatter; prices/payments are never changed.
- GEN-09/10: GET `/admin/reports`, GET `/admin/reports/:id`, PATCH `/admin/reports/:id` with `{action}`. Report resolution uses its coordinated route, not an unrelated direct content mutation.
- GEN-10: PATCH `/admin/content/:type/:id/hide`, DELETE `/admin/content/:type/:id`.
- GEN-07: GET `/admin/audit-logs`, action/targetType/page/limit. Only id/actorId/action/targetType/targetId/occurredAt are rendered, never raw JSON or unknown sensitive metadata.
- FLT-29 (#87): GET `/flights/:id/bookings`. The authenticated moderator's airline assignment is checked by the existing backend. The UI sends no claimed user/airline ID and never falls back to an admin/public booking endpoint after denial.
- HTL-22 (#82): GET `/hotels/:id/reservations`. The backend checks the stored hotel assignment before returning rooms/guest counts. No traveler reservation creation/payment UI is duplicated.

All admin mutations, including reactivation, moderator creation and report dismissal, require an accessible confirmation dialog. Delete confirmations state irreversibility. Cancel/Escape make no write, dialog focus is contained/restored, duplicate submissions are blocked, pending controls are disabled, and actual server outcomes/errors are shown. Labels/native field constraints and backend validation messages are retained. Shared Button/Card/FeedbackMessage/Spinner and existing layout/style tokens are reused.

## Confirmed integration gaps and coordination

Approved frontend repairs register the existing Tailwind v4 Turbopack loader, reuse TextField with accessible backend field errors, give repeated provider queries distinct request identities and use a portal confirmation with inert background/focus containment. Booking time filters now accept explicitly offset inclusive ISO8601 instants without inferring a calendar timezone. Automatic date-only selection still requires product/backend agreement. See `m2-ui-07-backend-coordination.md` for the full separate coordination report.

These are current backend/parallel-screen limitations, not invented endpoints or claims of completed team work:

| Gap | Evidence in this checkout | Current handling / required follow-up |
| --- | --- | --- |
| Admin booking detail navigation omits source IDs | `AdminBookingRecord` returns the booking reference but not the source booking ID; existing detail endpoints require IDs | The ACC-17 overview itself is wired to both production adapters. Keep the overview read-only; coordinate stable source IDs and links separately without treating a booking reference as an ID. |
| Account rows have no identifier | AdminAccountsService.listAccounts maps only name/email/role/status/registrationDate | No per-row action can safely derive an ID. A separate control accepts an independently verified ID and explicitly states the limitation. Backend owners should expose a stable ID and authorized details before directory-driven account actions can be complete. |
| No admin account deletion/detail route | AdminAccountsController exposes listing plus two status PATCH routes | No fake delete/detail endpoint or self-deactivation substitute. Requested deletion remains unsupported. |
| No existing-moderator reassignment API | AdminModeratorsController exposes POST only | Initial creation/role/provider assignment supported. Reassignment remains unavailable. |
| No provider directory/status/detail discovery for admin workflows | Provider controller only exposes status PATCH routes; public provider detail routes are separate | Controls require a verified canonical provider ID; no fabricated current status or provider ID inferred from name. A supported admin directory is needed for full browse/select UX. |
| Current session/profile omit assignedProviderId | AuthenticatedUser and public profile serialization omit it | Moderator supplies an administrator-provided hotel/flight ID; actual assignment is independently checked by backend. Automatic assigned-provider selection/summary remains pending a supported session/provider endpoint. |
| No assigned-flight listing endpoint | FlightsController has writes; manifest requires a specific flight ID | Flight-ID manifest entry and existing flight-detail link only. Coordinate with #236 for airline flight-management discovery/screens. |
| Admin overview omits source booking IDs | AdminBookingRecord contains a reference but no source ID; GET /api/flight-bookings/:id and GET /api/hotel-bookings/:id already allow administrators | Expand returned fields only until adapters supply stable source IDs. Coordinate links with the existing detail contracts/screens; never substitute a reference for an ID or duplicate transaction UI. |
| #236/#237 management pages absent from frontend | Existing frontend routes contain public flight/hotel details but no staff CRUD pages | Reuse public detail routes after authorized provider reads. Do not invent CRUD URLs or duplicate flight/hotel/room forms. Connect management links after owners provide actual routes. |
| #243 traveler reservation screens | Separate coordination owner | Moderator reservation reads included here; no duplicated transaction flow. |
| Visual/manual acceptance | Subsequent user-reported Admin/Airline Moderator functional and mobile checks PASS; see testing report | Specific mobile overview/navigation/cards/Accounts-scroll checks passed; other viewports, full keyboard and remaining mutations unverified. Hotel acceptance blocked by missing suitable data; FLT-29 assigned-flight retrieval FAIL. |

No backend production code, API contracts or .env files were modified by this feature. Pre-existing dependency changes are preserved separately and should be excluded pending approval; user-performed manual moderator creation/password change is documented in the testing report. This audit did not modify database records. The original 26-file frontend implementation was committed as 3cc38a11ba20e3f8393c72c2c54d32ea365b11b6 and pushed to the feature branch. The targeted post-audit corrections remain unstaged, uncommitted and unpushed for approval. Do not mark the entire issue Done/merged until the documented integration/manual/submission dependencies are resolved or explicitly accepted by the team.
