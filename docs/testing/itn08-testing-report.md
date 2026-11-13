# ITN-08 acceptance and testing report

Date: 2026-11-13. Branch: feature/ITN-08-itinerary-day-reordering. No changes committed/pushed by this task.

Final execution: **26 tests passed, 0 failed** using `node --test test/itinerary-reordering.node-test.cjs` after compiling the backend. `npm run build` passed. `npm run lint` exited successfully with existing duplicate-key warnings in unrelated flight tests. `git diff --check` passed. No dependency installation or version changes were made.

| Acceptance criterion | Implementation/test evidence | Status |
| --- | --- | --- |
| A day can be moved to a valid position | Owner-only reorder endpoint; first-to-last, middle-to-first, last-to-middle, same-position, single-day and position 60 tests | SATISFIED |
| Resulting order matches the requested order | MongoDB pipeline reconstructs IDs with current stored contents; response/detail/persisted ID assertions | SATISFIED |
| Numbers remain sequential | Shared deriveItineraryDays; four-day and 60-day ordinal assertions | SATISFIED |
| Dates recalculate consistently | Shared UTC derivation; leap date sequence, year-boundary groups and later start-date edit tests | SATISFIED |
| Related city groupings and budget calculations remain consistent | Consecutive canonical-city groups are derived/refreshed and tested, including merged/separate visits. No budget model/calculator exists to integrate. | PARTIAL — budgets pending ITN-14 #65 |
| Unauthorized requests are rejected | Existing authentication/ownership guards and atomic owner filter; all four non-owner roles rejected, absent authentication 401, injection rejected | SATISFIED |

Additional tests reject invalid/missing/foreign day IDs and invalid positions without writes, reject stale order after an intervening append (409), and preserve a concurrent notes update. No budget tests or zero totals are fabricated. Stable day IDs preserve current references but do not substitute for future budget/transport recalculation tests.

The Node built-in test suite runs actual compiled controllers, guards, DTOs, service and MongoDB persistence, with stubbed session identity and a fresh temporary local database. It does not connect to Atlas. Jest-based regressions cannot currently run reliably because installed Jest/ts-jest major versions differ from the manifest; this task does not install or alter dependencies. The standalone suite is not automatically discovered by existing Jest CI commands. Full ITN-08 budget acceptance and CI test-runner integration remain pending.

See itinerary-day-reordering-integration.md for reproduction commands and itn08-swagger.md for manual test requests. Full backend build and lint passed during implementation; lint reported existing duplicate-key warnings in unrelated flight tests.

## Swagger authorization investigation

The user confirmed that GET /api/auth/me in the affected Swagger session returned admin@wayora.com, ID 6ae8e2abbcb7ce0ecf38c4e6, matching the owner of itinerary 6af32739b0a3895e5cd1d4b9. The observed 200 responses were therefore expected owner requests, not a demonstrated authorization bypass.

AccessTokenGuard authenticates the access_token cookie using AuthSessionService, which verifies the token and persisted session/user. The controller passes request.authUser to the service. Both the itinerary lookup and atomic update filter by the authenticated owner ID; the resource policy also compares actor ID against owner ID. There is no administrator ownership bypass.

The four non-owner role tests explicitly assert distinct user IDs, expect 404 and verify the full persisted document is unchanged. An additional HTTP test proves an owner cookie plus another identity's Authorization header still authenticates the owner (200), a non-owner cookie plus an owner header remains rejected (404), and a header without a cookie is unauthenticated (401). Session identities are stubbed in this isolated suite; it does not exercise real login issuance. No production code was changed for this investigation.

For the manual retest, log out and successfully log in as the second account on the same localhost origin, then confirm /api/auth/me returns an ID different from 6ae8e2abbcb7ce0ecf38c4e6 before retrying reorder. Expect 404 and unchanged order. Browser HttpOnly cookies, rather than a manually supplied bearer header, determine the identity.
