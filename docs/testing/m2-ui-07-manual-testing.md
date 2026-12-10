# M2-UI-07 manual acceptance checklist

Available manual acceptance is **PARTIALLY COMPLETE** as reported by the user on 2026-11-27. PASS applies only to the explicitly completed scope; blocked and unverified operations remain open. Use authorized disposable test accounts/resources; automated component fixtures are separate evidence. Confirm every browser identity with GET /api/auth/me; Swagger's Authorize dialog does not replace the browser's authentication cookie.

## Start and authenticate

Use the existing backend/database configuration; do not reset, reseed or delete existing data. From `backend`, run `npm run start:dev`. From `frontend`, run `npm run dev`. The normal UI is `http://localhost:3000/dashboard`; API Swagger is on the configured backend port, normally `http://localhost:4000/api/docs`. Frontend requests use the existing `NEXT_PUBLIC_API_URL` setting/shared default and credentials. No authentication pages exist in this checkout: log in through the existing Swagger POST /api/auth/login using your own credentials, then confirm /api/auth/me. Keep localhost/127.0.0.1 hostnames consistent for cookies.

Use different browser profiles for Admin, Airline Moderator, Hotel Moderator and Registered User. A guest profile must have no access cookie. Temporary-password moderators must complete the existing password-change API before staff access. Do not share passwords/cookies in test reports.

## Scenarios

| Scenario | Steps | Expected result | Status |
| --- | --- | --- | --- |
| Admin navigation | Open /dashboard as Admin | Only admin navigation; no invented totals | PASS - Administrator dashboard; full action matrix not implied |
| Moderator navigation | Open as each moderator role | Only corresponding provider booking/reservation navigation | PARTIAL - Airline Moderator PASS; Hotel Moderator BLOCKED (no suitable development hotel data) |
| Registered user/guest | Inspect header; directly open accounts/reports/audit routes | No staff header link/privileged controls; denied/session message; no admin API requests | PARTIAL - restricted dashboard access denied PASS; separate guest/registered-user permutations unverified |
| Forced password change | Use authorized temporary-password test account; refresh /account/change-password and try another protected route | /auth/me restores the session; the password-change form remains available; other protected operations stay blocked until the password changes | PENDING - retest after ACC forced-password session restoration fix |
| Accounts | Open /dashboard/accounts; filter by search/role/status and page | Actual returned directory fields; max 10 on each requested page; empty results valid | PARTIAL - listing PASS; full filter/page matrix unverified |
| Account cancellation | Enter independently verified disposable account ID; Review then Cancel/Escape | No PATCH request or status change | PENDING |
| Suspend/reactivate | Review/confirm each action on that test account | Correct status PATCH; server outcome shown; account suspension not presented as provider deactivation | PENDING |
| Provider status | Review/confirm deactivate/reactivate for a verified disposable provider ID | Correct type/ID/action; impact shown; no account-status endpoint used | PARTIAL - provider management interface PASS; deactivate/reactivate mutations unverified |
| Moderator creation | Valid moderator name/email, role, verified matching provider and temporary password | Confirmation without password; POST only after confirmation; ID/assignment returned; password cleared after success; email delivery not assumed | PASS - Airline Moderator creation/assignment; Hotel Moderator and email delivery unverified |
| Input validation | Malformed ID, invalid email, weak temporary password, missing required values | Native/inline-form validation and clear backend errors; no guessed values | PENDING |
| Session switch | Review an action as A; change browser session to B before confirming | Fresh /auth/me check blocks write and clears staff view | PENDING |
| Tab return | Switch/logout in another tab, then return to dashboard | Session revalidated on focus; unauthorized controls cleared | PENDING |
| Booking overview | First resolve the missing booking-read adapters; then filter type/status and explicit ISO8601 bounds with Z/offset; expand a record | Real reference/provider/traveler/dates/status and currency-correct amount; no transaction controls or guessed detail IDs | BLOCKED on repository registration; manual execution PENDING |
| Inclusive final instant | After adapter integration, use dateTo=2026-12-01T23:59:59.999+02:00 and known service fixtures; try date-only input separately | Exact offset-bearing bound sent unchanged; final-day services inside the interval included according to existing overlap rules; date-only input rejected accessibly | BLOCKED for live booking filtering; manual execution PENDING |
| Report detail | Open queue (default Open); View report | Fetches authoritative GET detail with reason/content/status | PARTIAL - report queue empty state PASS; populated detail unverified |
| Report resolution | Review/confirm dismiss/hide/delete on disposable reported content | Coordinated PATCH report with action; delete warns irreversible; result remains visible; queue refreshed | PENDING |
| Direct moderation | Review/Cancel first, then Confirm hide/delete on disposable content | Exact supported content endpoint, one write after confirmation, audited backend outcome | PENDING |
| Concurrent resolution | Two authorized test sessions resolve the same disposable report | Second conflict handled as 409 with refresh guidance; no forced bypass | PENDING |
| Audit | Filter by action/targetType; expand details | Actual append-only allowlisted fields, no secrets/raw snapshots; no edit/delete buttons | PARTIAL - audit empty state PASS; populated filters/details unverified |
| Airline ownership | Enter an authorized assigned-airline flight ID; then a different airline's ID | Own flight list/cabins/passengers work; foreign flight denied with no admin/public fallback | FAIL - assigned flight booking GET returns 500 (FLT-29 missing cabins); foreign-flight manual denial unverified |
| Hotel ownership | Enter assigned hotel ID; then another hotel's ID | Own reservations/room guests work; foreign hotel denied; no invented pagination or transactions | BLOCKED - no suitable development hotel test data; no live ownership PASS |
| Existing detail links | Follow authorized flight/hotel detail link | Existing module screen reused, no duplicate CRUD | PENDING |
| Loading/errors | Delay API; simulate offline; use expired session/denied role | Loading/empty/retry states; 401/403 clear privileged content; no stale records from another query | PENDING |
| Responsive desktop/mobile | Test 1440px, 768px and 390px widths, portrait/landscape | Readable wrapping nav, stacked forms, table scroll limited to its container, no page overflow | PARTIAL - listed mobile checks below PASS; remaining widths/orientations unverified |
| Keyboard/dialog | Tab through nav/forms, Review action, Shift-Tab/Tab, Escape | Visible focus, dialog contains focus, Escape cancels, focus restored; disabled submitting controls | PARTIAL - confirmation dialog PASS; full keyboard/pending-focus checks unverified |
| Repeated provider query | Load a permitted flight/hotel ID, delay the next API response and submit identical parameters again | Loading state returns, previous rows disappear, duplicate submit is blocked, fresh rows appear after completion | PENDING |
| Backend field feedback | Use an invalid provider reference or existing moderator email in authorized disposable testing | General failure remains and the matching input/select exposes its message through aria-invalid and aria-describedby | PENDING |
| Pending modal containment | Delay a confirmed disposable operation; try Tab, Shift-Tab, background focus and Escape while pending | Background is inert, focus stays in modal, Escape does not cancel an already submitted request, exactly one mutation; focus restored after close | PENDING |

## Optional isolated visual preview

`frontend/scripts/dashboard-preview.mjs` serves synthetic read-only fixtures on loopback port 4107 and rejects every mutation with 405. It never accesses MongoDB or real user data. For visual layout inspection only:

```powershell
# Terminal 1, from frontend
node scripts/dashboard-preview.mjs

# Terminal 2, from frontend; environment change affects this preview process only
$env:NEXT_PUBLIC_API_URL = 'http://localhost:4107/api'
npm run dev -- --port 3107 --hostname 127.0.0.1
```

Open `http://localhost:3107/dashboard/accounts`, reports or audit. Fixture rendering is not proof of real authentication or real mutations. Stop both preview processes afterward. Use a new terminal with the normal API configuration before live-API acceptance or production build. Do not change backend .env or point ordinary user sessions at the fixture server.

Full account/provider discovery, account deletion, reassignment, admin booking detail routing and links to #236/#237 management pages remain limited as documented in `docs/architecture/role-dashboards-admin-moderation.md`; do not mark those gaps PASS.

The original repair verification used automated tests and generated CSS. Subsequent user-performed live acceptance is recorded above and below; it does not certify unexecuted checks. Detailed backend coordination is in `docs/architecture/m2-ui-07-backend-coordination.md`.

## Completed responsive checks - user-reported, 2026-11-27

| Scenario | Actual result | Status |
| --- | --- | --- |
| Airline Moderator mobile overview | Overview displayed correctly | PASS |
| Administrator overview at 390 × 844 | Layout displayed correctly | PASS |
| Mobile navigation | Links wrapped correctly | PASS |
| Dashboard cards | Cards stacked correctly | PASS |
| Accounts table | Horizontal scrolling worked and all columns were accessible | PASS |

Administrator-only controls hidden in the Airline Moderator dashboard: PASS. Passenger export is affected by the shared FLT-29 missing-cabins path by code inspection, but NOT MANUALLY VERIFIED. Preserve that distinction from the reproduced booking retrieval FAIL. No hotel test data was created to bypass the hotel acceptance blocker. Desktop/tablet, landscape, populated report/audit workflows, destructive mutation outcomes, session switching and full keyboard/pending-dialog checks remain unverified unless separately recorded.

## Targeted correction verification scope

The exact AccessTokenGuard 403 response is now recognized without weakening authentication or ownership. Automated regressions cover every dashboard section, ordinary 403 denial, retry transitions and denial before a confirmed write. The corrected UI message, real-browser keyboard behavior and remaining live operations are NOT TESTED manually in this correction phase. Earlier user-reported PASS results remain historical evidence. Initial implementation commit/push is complete; these corrections have not been staged, committed or pushed.
