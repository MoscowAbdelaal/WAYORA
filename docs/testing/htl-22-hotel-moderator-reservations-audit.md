# HTL-22 Hotel Moderator Reservations Audit

## Requirement

A hotel moderator must be able to view reservations for their assigned hotel, including the guest, stay dates, and reservation status.

## Implementation reviewed and updated

- The reservation endpoint requires the Hotel Moderator role and verifies that the requested hotel matches the provider assignment stored on the authenticated account. It returns only that hotel's reservation records.
- The response includes each reservation's booking reference, current status, dates, room assignments, guest counts and children ages, plus the booking account's display name. It omits the account ID and email.
- The moderator dashboard now displays the guest name in its assigned-hotel reservation table. When legacy data has no associated account, the UI states that guest details are unavailable.

## Verification

- `hotel-moderator-reservation.service.spec.ts`: 3 MongoDB-backed tests passed, including assigned-provider isolation, guest display name, account-data privacy, empty lists, unassigned moderators, and missing hotels.
- `hotels.e2e-spec.ts`: 44 HTTP end-to-end tests passed, including unauthenticated/incorrect-role rejection and the assigned-hotel reservation response.
- `dashboard.test.tsx`: 56 frontend tests passed, including display of the guest name and reservation pagination.
- Backend and frontend lint passed.
- Backend build and frontend webpack production build passed, including frontend TypeScript checking.

## Outcome

HTL-22 is implemented and verified.
