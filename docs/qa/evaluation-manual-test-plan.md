# WAYORA manual evaluation plan

Use this checklist against the configured main application database. The evaluation fixtures have been seeded to Atlas database `wayora_seed` for **2026-12-14**. Record Pass/Fail and a short note for every scenario. This database now contains synthetic evaluation accounts and booking fixtures, so treat it as a test/staging database before exposing it as a public production environment.

## Start the local app

1. The main Atlas database has already been seeded and verified for the confirmed date **2026-12-14**. From `backend/`, this read-only command checks it again:

   ```sh
   npm run seed:evaluation -- verify --atlas --showcase --date=2026-12-14 --database=wayora_seed
   ```

2. Start the API using the configured backend `.env` (Terminal 1). Its current `MONGODB_URI` points to the same Atlas database, `wayora_seed`:

   ```sh
   cd backend
   npm run start:dev
   ```

3. Start the frontend (Terminal 2):

   ```sh
   cd frontend
   npm run dev
   ```

4. Open `http://localhost:3000`. Use separate private windows/profiles for the guest, traveler, moderator, and administrator sessions. Evaluation accounts use `sp1.<id lowercase>@example.test`; use the local `EVALUATION_PASSCODE` value for their password. Never paste that passcode into this document or commit it.

5. For payment scenarios, use Stripe test-mode keys only and run the Stripe CLI webhook listener described in `evaluation-seed.md`, forwarding to the API's configured port. Use a Stripe test card, never a real card. The browser should return to WAYORA and show the final booking status after webhook verification.

## Guest scenarios

| ID | Steps | Expected |
| --- | --- | --- |
| G-01 | Open `/`, search for a flight and a stay, then open result cards and detail pages. | Public search and details load; stay cards and their photos are visible. No sign-in is required to browse. |
| G-02 | Start a booking, review, or other restricted action while signed out. | The app sends the guest to login, preserves only an allowed local destination, and does not execute the protected operation before authentication. |
| G-03 | Try an invalid/external `next` value such as `//example.com` on the login URL. | It is rejected and the app uses its safe default; the browser never navigates to the external host. |
| G-04 | Open administrator, hotel-management, and airline-management areas directly. | Guest receives the signed-out/forbidden experience and no protected data or mutation controls are exposed. |

## Registered traveler scenarios

Use `sp1.u1@example.test` for general traveler checks and `sp1.u2@example.test` for disposable booking/cancellation checks.

| ID | Steps | Expected |
| --- | --- | --- |
| T-01 | Sign in as U1; refresh the page and open `/account`. | Session restores, permitted profile is shown, and no secrets are returned or displayed. |
| T-02 | Search hotels in Cairo and other seeded cities; inspect recommendation sections and stay detail. | Searchable stays show images, ratings where reviews exist, and prices with readable thousands/decimal formatting and currency. |
| T-03 | Sign in as U1, reserve an available flight, accept its provider policy, and complete a Stripe test payment. | The booking becomes confirmed only after payment verification; the confirmation is visible in WAYORA. |
| T-04 | Reserve an available stay with children/guest counts, choose a room, accept policy, and complete a Stripe test payment. | Guest limits and child-age controls are usable; the stay booking is confirmed only after payment verification. |
| T-05 | As U2, cancel an eligible seeded future booking and inspect the refund status in the app and Stripe test dashboard. | Cancellation follows the policy, creates at most one refund, and the UI presents pending/completed status accurately. |
| T-06 | Change a flight date with a fare difference, then cancel the booking if eligible. Repeat with a seat change. | Any extra fare is paid through WAYORA's integrated Stripe flow; a seat/date change alone does not block eligible cancellation. |
| T-07 | Create or edit an itinerary, add an activity and budget, publish/share it, then download its PDF. | Itinerary costs and dates are sensible, published view is read-only, PDF downloads, and private itineraries remain private. |
| T-08 | Publish a journal post, add a review to an eligible completed stay, and use a favorite. | Author/user actions succeed under traveler permissions; moderation/report actions remain available where specified. |

## Hotel moderator scenarios

Use M3 (`sp1.m3@example.test`, assigned H1) and M4 (`sp1.m4@example.test`, assigned H2).

| ID | Steps | Expected |
| --- | --- | --- |
| H-01 | Open hotel management and edit the assigned property's profile, photos, room details, and availability. | Changes save and are reflected in public search/details; photos remain local and load. |
| H-02 | Attempt to edit the other moderator's hotel by navigating directly to its ID. | The backend rejects the operation; no cross-owner changes occur. |
| H-03 | Inspect reservations/reviews for the assigned hotel and attempt a booking-only/admin action. | Only permitted hotel operations are available; admin-only and unrelated provider operations are denied. |

## Airline moderator scenarios

Use M1 (`sp1.m1@example.test`, AL1), M2 (`sp1.m2@example.test`, AL2), or M5 (`sp1.m5@example.test`, AL4).

| ID | Steps | Expected |
| --- | --- | --- |
| A-01 | Open flight management, create or edit a flight, and update cabins, seat availability, and the airline policy. | The moderator can manage only the assigned airline and changes appear in eligible flight search results. |
| A-02 | Try to edit a flight belonging to a different airline using its direct URL/ID. | The backend denies the request and leaves the other airline unchanged. |
| A-03 | Try opening account administration, hotel management, or audit-log controls. | Admin-only and hotel-only operations remain inaccessible. |

## Administrator scenarios

Use A1 (`sp1.a1@example.test`). Run this after the traveler and moderator scenarios so you do not suspend an account needed for another session.

| ID | Steps | Expected |
| --- | --- | --- |
| AD-01 | Open account management, suspend U7, try signing in as U7, then reactivate U7. | Suspension blocks login; reactivation restores login; each successful action appears in the audit log. |
| AD-02 | Deactivate a hotel, search for it, attempt a new booking, then reactivate it. | It is hidden from search and cannot receive new bookings while inactive; reactivation restores eligible listings without changing existing bookings. |
| AD-03 | Deactivate an airline, search for its flights, attempt a new booking, then reactivate it. | It is hidden from search and cannot receive new bookings while inactive; existing confirmed bookings remain valid. |
| AD-04 | Review in-app notifications and audit records after the account/provider changes. | Affected users receive the required notifications; audit entries identify actor, action, resource, and timestamp. Ordinary users/moderators cannot read or modify the audit log. |
| AD-05 | Review reports and hide/unhide a reported content item. | The selected moderation action is applied, logged where required, and public visibility follows the content status. |

## Photo coverage check

The standard demo seed creates 250 hotels across Cairo, Dubai, London, New York, Paris, Tokyo, Riyadh, and Frankfurt. Each gets a local image; Cairo reuses the existing evaluation gallery and the other seven destinations have generated local JPG assets. The official evaluation hotels retain their own three-photo galleries. After seeding, browse hotel search and several hotel details in each city, and confirm that image requests succeed rather than showing a broken-image icon.

## Deployment gate

- Finish and record the scenarios above against a local or staging database before using a production database.
- Deploy the Next.js app from `frontend/` and NestJS API from `backend/`; configure each service's environment variables in its hosting dashboard, never in source control.
- For Vercel + Render, set `NEXT_PUBLIC_SITE_URL` to the public frontend origin, `NEXT_PUBLIC_API_URL` to that same origin plus `/api`, and the server-only `WAYORA_API_ORIGIN` to the Render backend origin without a path. Next.js rewrites `/api/*` through the frontend origin to Render, keeping the browser's API requests and auth cookies same-origin. Set Render `FRONTEND_URL` to the exact frontend origin.
- Backend auth cookies remain `Secure` in production and `SameSite=Strict`; the same-origin Vercel proxy allows those cookies to work with the default Vercel and Render hostnames without weakening the cookie policy. Verify login, session restore, logout, and refresh on the deployed frontend.
- Configure MongoDB Atlas network access, production JWT secrets, email delivery, media persistence, and Stripe webhook secrets separately for staging and production.
- The Atlas seed command does not reset remote data. The existing `wayora_seed` database contains synthetic demo accounts, inventory, and evaluation fixtures; do not run a remote reset or treat it as clean production data.
- The evaluation date D was confirmed as 2026-12-14.
