# ACC-16 Registered User Suspension Audit

**Official requirement:** Administrators can suspend and reactivate registered users. Suspended users cannot log in; their existing bookings remain valid and their content remains visible unless hidden through GEN-10.

## Evidence

- `backend/src/modules/admin/admin-accounts.controller.ts` protects suspend/reactivate routes with the administrator role.
- `backend/src/modules/admin/admin-accounts.service.ts` validates account IDs and transitions, only changes the account status, revokes active sessions when suspending, records an administrator audit event, and creates an in-app suspension notification. It does not update booking records or content.
- `backend/src/modules/auth/auth-session.service.ts` rejects login for Suspended accounts before creating a session. The access-token/session guard also checks current account status, so a previously issued access token cannot keep a suspended account authenticated.
- `backend/src/modules/blog/blog.service.ts` excludes content from Deactivated authors, not Suspended authors; its `isHidden` filter preserves GEN-10 moderation behavior.
- `backend/src/itineraries/itineraries.service.ts` excludes Deactivated itinerary owners and explicitly filters hidden itineraries. Suspended owners' Public itineraries remain discoverable.
- `docs/architecture/account-deactivation-integration.md` records that suspension does not hide existing content.

## Focused verification

- Focused ACC-16 backend verification: `admin-accounts.service.spec.ts`, `auth-session.service.spec.ts`, `public-itinerary-discovery.integration.spec.ts`, and `blog.service.spec.ts`: 4 suites, 151 tests passed.
- Full backend verification: lint and Nest build passed; 116 unit suites / 1,380 tests passed; 35 e2e suites / 502 tests passed.
- Full frontend verification: lint and production build passed; 81 test files / 535 tests passed.
- Added regressions verify published blog posts from a Suspended author remain visible and a Suspended author's Public itinerary remains discoverable, viewable, and clonable.

## Outcome

ACC-16 behavior is present and verified. Suspension and deactivation remain separate statuses; GEN-10 hidden content remains hidden independently of account suspension.
