# M2 UI-08 Integration and Release Readiness

**Issue:** [#242 — M2 UI-08 Frontend Integration, QA and Release Readiness](https://github.com/MoscowAbdelaal/WAYORA/issues/242)
**Checkpoint:** Initial checkpoint A evidence, captured 30 November 2026
**Base:** `origin/develop` at `9b78efb`
**Status:** In progress. This report records local automated checks and actionable gaps; it is not a release sign-off.

## Scope and setup

The issue's initial technical prerequisites are shared foundations #115, #117 and #118. Module issues #235–#241 and #243 are integration targets, not prerequisites to start. This pass used a clean worktree based on the synchronized `develop` branch and Node.js 24.22.3, matching the frontend CI runtime.

No `backend/.env` or `frontend/.env.local` was present. No shared database, Stripe test credentials, FX provider credentials, SMTP, or test accounts were configured. Consequently, these checks did not exercise a running integrated application, real cookies/CORS, role route access, live inventory/payment/refund behavior, or the complete user journeys. Historical reports in this repository are not treated as evidence from this pass.

## Checkpoint evidence

| Checkpoint | Result | Evidence / remaining work |
| --- | --- | --- |
| A — shared foundation | Partial | Frontend central API client sends credentials; auth provider restores `/auth/me`; backend config enables credentialed CORS and API cookies. Source review only; validate against a running configured environment. Added a frontend env template and setup guide. |
| B — module smoke tests | Partial | Frontend production build includes auth, flight, hotel, booking, blog and dashboard routes. Build is not a live API smoke test. Verify each route and API interaction with integrated services. |
| C — workflows and authorization | Not verified end-to-end | Automated unit tests pass, but no browser automation or configured live environment was available. Run the manual matrix below with seeded users and Stripe test mode. |
| D — submission readiness | Open | No clean setup verification by a second team member, responsive/accessibility pass, critical-defect disposition, or team-leader sign-off has been recorded. |

## Local automated verification

All commands were run from the relevant application directory under Node 24.22.3.

| Command | Result |
| --- | --- |
| `frontend: npm test` | Pass — 48 files, 321 tests (on the updated `develop` baseline) |
| `frontend: npm run lint` | Pass |
| `frontend: npm run build` | Pass — Next.js 16.4.6 production build and TypeScript check |
| `backend: npm run lint` | Pass |
| `backend: npm run build` | Pass |
| `backend: npm test -- --runInBand --watch=false` | Pass — 105 suites, 1,326 tests |
| `backend: node --test test/*.node-test.cjs` (after build) | Pass — 147 tests |
| `frontend: npm audit` | 7 moderate, 0 high/critical |
| `backend: npm audit` | 30 total, including 7 high (see dependency follow-up) |

The standalone backend tests require compiled `dist` output. An initial invocation concurrent with the first build failed because those files did not yet exist; rerunning after build passed all 147 tests. That ordering failure is not a product regression.

Backend unit output includes expected negative-case logger errors (for invalid airport timezone and simulated service outages) and email delivery warnings from mocked/unconfigured mail transport; all test assertions passed.

## Configuration reviewed and corrected

- Root setup instructions already referenced `frontend/.env.example`, but the file was absent. Added the template with the local API URL and optional Stripe **publishable test key** placeholder; no secrets are included.
- Replaced the generated `create-next-app` frontend README with project-specific Node 24 setup and check instructions.
- Backend CORS source allows the configured frontend origin and local development origins with credentials. Auth cookies are HTTP-only, path-scoped to `/api`, secure in production and `SameSite=Strict`. These are code-review findings only; browser behavior still needs verification with the actual deployment origins.
- Updated `next` and `eslint-config-next` from 16.4.1 to 16.4.6 after the production build refused the old version due to a published security advisory. The Next.js advisory identifies the affected range and fix; see [GHSA-7qx7-33qx-rqx2](https://github.com/vercel/next.js/security/advisories/GHSA-7qx7-33qx-rqx2). Seven moderate frontend audit findings remain for triage.
- Backend audit reports seven high findings across the current dependency tree, including direct `mongoose` and `nodemailer` dependencies and transitive Nest/Multer/Undici packages. Some suggested fixes cross major versions. Do not apply broad upgrades in this integration pass without compatibility review; assign owners, confirm affected paths, and track remediations before release.

## Integration and manual test matrix

These scenarios are **pending**. Record the build/commit, account role, environment, expected result, observed result, and evidence for each before marking it passed.

| ID | Scenario | Expected result | Status |
| --- | --- | --- | --- |
| M1 | Clean setup: copy both env templates, install, start backend/frontend | Documented setup works without committing secrets | Pending second-person run |
| M2 | Register, login, refresh/session restore, logout, profile, expired session | Cookie session restores and clears; protected calls redirect/deny consistently | Pending configured services |
| M3 | Guest / registered user / airline moderator / hotel moderator / admin route matrix | Allowed routes work; forbidden routes and API calls are denied by backend guards | Pending seeded role accounts |
| M4 | One-way and round-trip flight search, pairing, filters, sorting, local times | Results and ordering are correct; dates/times use the airport's local zone | Pending integrated API |
| M5 | Flight passenger/baggage → summary → hold → Stripe test payment → confirmation/e-ticket → bookings → cancellation/refund | One logical booking is held and charged once; confirmation and refund state match backend | Pending Stripe + database |
| M6 | Hotel search/details → guest/room selection → hold → payment → confirmation → reservations → cancellation/refund | Selected room/date range is preserved; payment, confirmation and refund state agree | Pending Stripe + database |
| M7 | Itinerary CRUD, days/activities, budget/FX, visibility, discovery and clone | Owner permissions, privacy and converted currency values remain correct | Pending FX/live API |
| M8 | Blog browse/search, author draft/publish/edit, tags, comments, likes, reporting | Content state and owner/moderator boundaries behave correctly | Pending integrated API |
| M9 | Moderator flight/hotel management and assigned-provider limits; admin accounts/providers/reports/audit | Provider scoping and admin-only actions are enforced server-side | Pending role accounts |
| M10 | Desktop/tablet/mobile layouts; keyboard navigation, focus, labels and dialogs | No clipped workflows; controls are operable and state is announced clearly | Pending manual accessibility pass |
| M11 | Loading/empty/success/validation/API failure/retry, unavailable inventory, hold expiry, payment timeout/failure, destructive confirmation | Clear recovery feedback; no duplicate booking/charge on retry; state is authoritative | Pending integrated services |
| M12 | Search/filter/pagination, currency/date formatting, denied ownership and invalid state transitions | Stable results, locale-aware display, and server-side rejection of invalid access/state | Pending integrated API |

## Known gaps and follow-up

1. Complete M1–M12 against an integrated environment; capture evidence and retest failures. The user journeys above are required release gates, not presumed passes from unit tests.
2. The seven high backend dependency audit findings are tracked in [#264](https://github.com/MoscowAbdelaal/WAYORA/issues/264), assigned to Moscow for security/dependency triage. Confirm reachability and compatibility before upgrading; do not close #242 until high/critical blockers are fixed or formally dispositioned and the team leader signs off.
3. Seven moderate frontend audit findings remain; review and assign them before submission.
4. Pull request #262 (flight booking UI) merged into `develop` during this pass. Its booking screens are now included in the updated baseline; repeat module smoke and journey checks as feature PRs land.
5. No browser E2E suite was found in the frontend package or CI workflow. The current automated frontend coverage is unit/component level; add integrated browser coverage or attach reproducible manual evidence for the required journeys.
