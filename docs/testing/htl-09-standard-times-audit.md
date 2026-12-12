# HTL-09 Standard Hotel Times Audit

## Requirement

The workbook requires a hotel moderator to configure the property's standard check-in and check-out times and show those times on the hotel details page and booking summary.

## Implementation reviewed

- The assigned hotel moderator sets both times through `PUT /api/hotels/:id/policies`; times may be updated without changing cancellation tiers.
- Backend DTO and service validation require valid local `HH:mm` values and reject missing counterpart values, invalid hours/minutes, other roles, and moderators assigned to another hotel.
- `GET /api/hotels/:id` returns the configured times for the hotel page.
- The booking-policy API reads the same hotel times and the booking flow displays them before policy acceptance/payment. A time update changes the policy revision, so prior acceptance must be refreshed.
- The hotel manager settings form allows the assigned moderator to view and update both times; frontend coverage verifies its fields and validation feedback.

## Verification

- `hotels.service.spec.ts`: 16 tests passed.
- `hotels.e2e-spec.ts` and `booking-policies.e2e-spec.ts`: 46 tests passed, covering moderator authorization, invalid values, hotel details, booking policy retrieval, and policy revision after a time update.
- `hotel-manager.test.tsx` and `provider-policy-review.test.tsx`: 5 frontend tests passed.

## Outcome

HTL-09 is implemented and verified. Unconfigured properties return null times, and the UI labels them as not configured rather than inventing values.
