# ACC-15 Moderator and Provider Status Audit

**Official requirement:** Administrators can suspend/reactivate moderator accounts and deactivate/reactivate hotels and airlines. Suspended moderators cannot log in. Deactivated-provider listings are hidden and new bookings are rejected, while existing Confirmed bookings stay valid. Affected parties receive in-app notifications.

## Evidence

- `backend/src/modules/admin/admin-accounts.service.ts` restricts account status changes to registered users and moderators, enforces Active ↔ Suspended transitions, revokes a suspended account's sessions, and records audit/notification events. `backend/src/modules/auth/auth.service.ts` blocks suspended-account login.
- `backend/src/modules/admin/admin-provider-status.service.ts` validates provider existence and Active ↔ Deactivated transitions, writes status with compare-and-set semantics, and records audit events. Reactivation changes provider status only.
- Flight and hotel searches filter deactivated providers. Flight booking creation and hotel reservation creation recheck provider status. The provider status service does not update flight bookings or hotel reservations.
- On deactivation, in-app notices now go to the assigned moderator accounts and users with `Pending Payment` or `Confirmed` bookings. Airline matching includes both `flightId` and `returnFlightId`, so a customer is notified if the airline operates either round-trip leg. Recipient IDs are deduplicated.
- `docs/architecture/provider-status-integration.md` and `docs/api/api-contracts.md` describe the integrated current behavior.

## Verification

- Backend unit suites for provider/account status, flight/hotel search, and flight/hotel booking creation: 6 suites, 74 tests passed.
- Provider status API e2e suite: 1 suite, 3 tests passed.
- Full backend verification: lint and Nest build passed; 116 unit suites / 1,378 tests passed; 35 e2e suites / 502 tests passed.
- Full frontend verification: lint and production build passed; 81 test files / 535 tests passed.

## Outcome

ACC-15 is implemented and verified. Deactivation preserves existing booking records and sends in-app notices to provider moderators and users with active bookings.
