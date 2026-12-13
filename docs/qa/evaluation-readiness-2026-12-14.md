# Local SP1 readiness for 14 December 2026

Source is the student pack's 81-row Seed List. Development fixtures and live probe evidence below refer to `wayora_evaluation_local` unless marked showcase. Keep the worksheet's Ready column clear for any scenario that still needs an evaluator-session action.

## Seeded rows

- Reference and accounts. REF, A1, U1–U3, U5–U7, M1–M5, ACC-LIST. Canonical references include LXR and the project city key `luxor`. The account verifier checked the base passwords and provider assignments. The four roles logged in against the app, and U3 was rejected.
- Flight inventory. AL1, AL2, AL4, F1–F11, EMPTY. Cairo–Luxor round-trip search returned both legs. F3 has one Economy seat. Use LXR → HND on 17 December for the empty case. F7 is CAI → DXB on 21 December. Departure is 13:00 Cairo (11:00 UTC) and arrival is 18:40 Dubai (14:40 UTC).
- Flight and hotel payments. FB1, FB3–FB5, HB2, HB4, HB5 were confirmed after real Stripe test payments. Keep FB1 and HB2 protected. FB2 and HB6 were paid and then cancelled with successful test refunds of EGP 500 and EGP 1,200. FB7 and HB3 expired naturally, their test intents were cancelled, and F8 seats and room R2 were released. FB3 and HB4 still quote refunds of EGP 500 and EGP 450.
- History and stays. FB6, H1, H2, H4, R1–R8, HB1, RV1. FB6 and HB1 are synthetic completed history. The H1 review API returned 11 reviews. H1, H2 and H4 each have three distinct ImageGen photos.
- Itineraries and blog. I1–I7 including I3c, P1–P14, C1/L1. The fixture regression test checked the 60-day clone and the EGP 4,500 budget. P15 is present for the account-deactivation scenario. Seeded activity and blog image metadata point to project-served photos.
- Admin, notifications, and media. REP1–REP4, MOD1, LOG1, NOT1, IMG. The admin API returned four open reports and at least three audit entries. U1 had booking, refund or cancellation, and schedule notifications. The upload rehearsal accepted JPG/PNG and rejected the PDF, oversized JPG, and six-image batch. See the runbook for the media pack command.
- FX and build. FX1, FXF, BUILD. A fresh USD-to-EGP request returned a real quote dated 12 December. The isolated showcase intentionally failed its refresh and returned the previously fetched quote with `cached=true` and `fallbackReason=daily-refresh-failed`. The Next.js production build passed and its output was saved at `/tmp/wayora-evaluation-next-build.log`.

## Repeat or verify on the day

- CFG and STR. EGP and real Stripe test records were verified. A separate showcase booking was confirmed solely by a Stripe CLI-forwarded event. Point the running listener at the evaluation API, configure that listener's signing secret, and open the test dashboard for the evaluator.
- U4, S1, HOLD-F5. The local rehearsal returned 429 for the locked user, 401 for the selected inactive session, and a ten-minute F5 hold. Recreate these states immediately before use.
- NEW-MOD and AL3/H3. Leave them for live creation. The runbook lists reserved emails and suggested provider details alongside the prepared media files.
- REN1–REN3. Build output identifies static and dynamic routes. Keep the actual page rendering walkthrough for the evaluator.
- BON-*. The showcase favourites were verified. Email delivery is disabled in the rehearsal backend. Check the bonus features you intend to claim before the slot, particularly fare changes and analytics. No local result here certifies the deployment bonus.

## Showcase

The showcase catalog contains five stays and 15 distinct hotel photos. The recurring showcase schedule covers all 72 directional airport pairs with two airlines daily from 14 December 2026 through 10 January 2027. The hotel API returned three rated, available recommendation candidates. Extra accounts, journals, itineraries, and favourites are isolated from the official database.

Atlas was not contacted. The existing reset guard prevents rewriting inventory over API-created bookings. Use a fresh local database and new Stripe test transactions for a second paid rehearsal.
