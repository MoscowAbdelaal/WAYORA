# WAYORA Manual UI Acceptance Checklist

This checklist is for the project owner to run after automated checks pass. No browser walkthrough was performed while preparing it. Follow the requirements' focused guides linked below for detailed expected responses and edge cases.

## What the “22 / 24” count means

The official workbook contains 115 requirement IDs: 104 mandatory and 11 bonus. The traceability canvas now has all 115 IDs. Its current statuses break down as 91 `Implemented and verified`, 6 automated verification with owner UI checks pending, 4 CI verification with owner UI checks pending, 2 user verification pending, 5 conditional, 5 partially verified, and 2 implemented with a documented limitation or clarification. I previously gave both 22 and 24 because I counted the nonstandard status rows inconsistently. **24 is the reproducible count of rows not carrying the exact `Implemented and verified` label; it does not mean 24 unfinished features.**

The current audit found no confirmed unimplemented code item among those 24 rows. They represent owner UI/manual checks, external-service checks, unresolved wording, or documented limits. That does not mean every behavior has been manually accepted: the owner checks and external-provider runs in this document are still open. Requirements with unresolved wording are listed separately in “Clarifications to resolve.”

## 1. Start the app safely

1. In the repository, sync the branch you intend to test:

   ```sh
   git checkout develop
   git pull --ff-only origin develop
   ```

2. Follow [local development setup](../setup/local-development.md). Use a disposable local or seed database, never a shared production database. Keep `backend/.env` private and do not paste or commit its credentials.
3. Start MongoDB using the replica-set configuration required by the backend. Confirm the connection string points to your disposable development database.
4. In terminal 1, start the backend:

   ```sh
   cd backend
   npm run start:dev
   ```

5. In terminal 2, start the frontend:

   ```sh
   cd frontend
   npm run dev
   ```

6. Open `http://localhost:3000`. Use role accounts from [seeded accounts](../qa/seeded-accounts.csv) and confirm the app has the demo records required by the flow. The [seed verification audit](gen-12-reference-data-seeding-audit.md) explains how to check the disposable dataset.
7. For email-dependent checks, start Mailpit and configure local SMTP. For payment/refund checks, use Stripe test mode and its configured webhook forwarding. For budget conversion, configure the approved exchange-rate provider. If any external service is unavailable, record that scenario as **Blocked**, not Pass.

## 2. Run the outstanding UI checks

| Requirement | Manual steps to run | Detailed guide |
| --- | --- | --- |
| ACC-02 email verification | Register a disposable traveller, open the actual verification email in Mailpit, click the link as received, confirm success, then reopen the same link and confirm the used-link state. Repeat while signed in and verify the session refreshes. | [ACC-02 email verification](acc-02-email-verification.md) |
| ACC-07 password reset | Request a reset for a disposable account, use the email link, set a new password, sign in with it, and try the old link again. Confirm the request page does not disclose whether an email exists. | [ACC-07 password reset](acc-07-password-reset-ui.md) |
| BON-02 favourites | As a registered traveller, save and remove a hotel and a public itinerary; open Favourites, follow each card, remove an item there, and check empty/loading/error states. Confirm guest/admin/moderator controls follow their role rules. | [BON-02 favourites](bon-02-favourites-ui.md) |
| GEN-09 reporting | As a registered traveller, report one visible post, comment, review, and itinerary. Submit a duplicate report and try a hidden/unpublished target. Confirm duplicate or invalid reports are rejected and the admin report queue shows the correct target. | [GEN-09 reporting audit](gen-09-content-reporting-audit.md) |
| GEN-10 hidden content | As an admin, hide a reported post/comment/review/itinerary. Check the public page no longer exposes hidden content; sign in as the owner and confirm the permitted owner view remains available. Try the same admin action as a moderator and traveller. | [GEN-10 hidden-content audit](gen-10-hidden-content-access-audit.md) |
| GEN-11 hotel provider cancellation | Create a disposable confirmed hotel reservation. As the assigned Hotel Moderator, cancel it from Hotel reservations and confirm the status, room availability, refund state, and traveller notification. Retry once and verify no duplicate refund or notification. | [GEN-11 hotel cancellation](gen-11-hotel-provider-cancellation-ui.md) |
| FLT-05 flight editing | On a disposable scheduled flight with no booking, change an airport and both local times. Create a separate booking for another flight and confirm its route can no longer be changed. Check time-only edits and the conflict/reload message. | [FLT-05 flight editing](flt-05-flight-editing-ui.md) |
| FLT-27 flight change | On a confirmed round-trip test booking, change outbound only and then return only. Verify the other segment, passenger data, cabin, and booking remain intact; confirm the fare difference/refund state and retry behavior. | [FLT-27 flight change](flt-27-flight-change-ui.md) |
| FLT-28 seat selection | Open eligible booking details, assign an available seat to each passenger on outbound and return separately, refresh, and verify saved seats. Try a seat made unavailable by another session and confirm a useful recovery state. | [FLT-28 seat selection](flt-28-seat-selection.md) |
| HTL-26 moderator reply | Sign in as the Hotel Moderator assigned to a hotel with an unreplied public review. Reply, confirm the public reply appears, then test another hotel's review and an already-replied review. | [HTL-26 review replies](htl-26-review-reply-ui.md) |
| ITN-27 booking links | Link an owned Confirmed/Completed flight booking and hotel reservation to itinerary days. Confirm the budget refreshes, then unlink and confirm the source bookings remain unchanged. Ensure Pending/Expired/Cancelled bookings are unavailable. | [ITN-27 booking links](itn-27-booking-links-ui.md) |
| ITN-28 itinerary PDF | Open an owned itinerary, download its PDF, verify saved days/activities and budget, and test the Public-reader route. Try a private itinerary as a different account and confirm access is denied. | [ITN-28 PDF export](itn28-swagger.md) |
| BLG-13 itinerary attachment | Create/edit a blog post and attach one of the author's itineraries. Verify a Public itinerary summary appears on the published post, while a Private itinerary's details are not exposed. Try an itinerary owned by another user. | [BLG-13 attachment](blg13-itinerary-attachment-ui.md) |

## 3. External service checks

These are operational integration checks, not missing UI controls. Use test accounts and test credentials only.

- **PAY-03 Stripe refund:** cancel a disposable paid booking through a supported cancellation flow. Confirm one test refund in Stripe, the persisted Pending/Refunded/Failed state, and one in-app notification. Confirm retries do not create duplicate refunds. See [PAY-03 refund audit](pay-03-refund-lifecycle-audit.md).
- **ITN-18 exchange rates:** change the itinerary's preferred currency, trigger conversion, and inspect the rate date/totals. Temporarily make the provider unavailable in a safe local environment and confirm the documented cached-rate fallback. See [ITN-18 conversion audit](itn-18-budget-currency-conversion-audit.md).
- **GEN-01-B email delivery:** trigger an email-backed notification/invitation and verify it arrives in the configured Mailpit inbox. The placeholder SMTP host is expected to fail. Do not classify that failure as an application defect until SMTP configuration is valid.

## 4. Usability and visual review

Run the main journeys as Guest, Registered User, Administrator, Hotel Moderator, and Airline Moderator. At 360px, 768px, and 1280px widths, inspect labels, alignment, primary actions, error recovery, focus visibility, keyboard navigation, dialogs, and light/dark contrast. Record any newly observed issue with route, role, viewport, exact steps, expected result, and screenshot.

- **GEN-14:** use the navigation and route-return flows; confirm users can identify the next step in search, booking, account, and dashboard journeys. Reference: [information architecture review](../architecture/gen-14-information-architecture.md).
- **GEN-15:** time the principal workflows and note avoidable steps or unclear labels. Reference: [usability review](../usability-review.md) and [GEN-15 revalidation](gen15-usability-revalidation.md).
- **GEN-16:** exercise loading, empty, success, validation, server failure, retry, and destructive-confirmation states, including passenger and booking forms. Reference: [feedback-state review](../architecture/gen-16-feedback-states.md).
- **GEN-17:** compare shared controls, forms, cards, tables, navigation, and dialogs across roles in light and dark mode. Reference: [visual consistency review](../architecture/gen-17-visual-style.md).
- For the broader integrated release pass, use the role-by-role flows in [M2 UI release readiness](m2-ui-08-integration-readiness.md).

## 5. Clarifications and evidence limits

Record these separately from test failures. They do not justify inventing behavior during a UI run.

- **FLT-12:** official wording does not specify what happens if an airline cancels only one segment; current code cancels the entire trip.
- **HTL-17:** booking reference is created at hold time and retained after confirmation; workbook wording does not establish whether it must be created only after payment.
- **GEN-07:** audit entries are append-only, but state mutation and audit insert do not share a transaction; outage recovery policy is documented.
- **GEN-08:** workbook says 5 MB without defining decimal MB versus binary MiB; current limit is 5 MiB.
- **GEN-10:** hidden itinerary deletion is a soft hide; workbook does not specify hard versus soft deletion.
- **GEN-11:** flight provider-cancellation triggering is not fully specified by the lifecycle wording; airline flight cancellation is also covered by FLT-06.

## 6. Report results

For each row, record **Pass**, **Fail**, or **Blocked**, the role/account type, date, browser, exact observed result, and evidence in the project's manual QA tracking files. If a test fails, capture the route and response without exposing cookies, reset/verification tokens, payment details, or `.env` values. Do not mark a blocked external-service run as passed.
