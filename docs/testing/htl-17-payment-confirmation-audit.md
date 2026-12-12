# HTL-17 Hotel Payment Confirmation Audit

## Requirement

After successful payment, the workbook requires the full reservation to become Confirmed, receive a unique booking reference, display a confirmation page, and notify the user in-app with reservation details.

## Implementation reviewed

- PAY-01 verifies the payment outcome and invokes the hotel confirmation service from its transaction. A failed or unverified payment cannot confirm the reservation.
- The confirmation transaction changes the one reservation to Confirmed, stamps `confirmedAt`, stores the payment ID, and releases every room hold by converting its hold expiry to null. It rejects expired holds and requires the reservation's accepted policies.
- A booking reference is created once when the Pending Payment hold is created, is protected by a unique database index, and is preserved through payment confirmation and retries. The confirmation page reads the persisted reservation and displays its Confirmed status, reference, and every selected room.
- GEN-01 notification contains the booking reference, hotel name, stay dates, room names, and total. A persisted notification claim prevents duplicate notifications; a failed notification can be retried without undoing payment confirmation.

## Verification

- `hotel-reservation-confirmation.service.spec.ts`: 5 transaction-backed tests passed, covering all-room confirmation, stable reference, failed/unverified/expired payment rejection, policy acceptance, one-time notification, retry after notification failure, and concurrent callbacks.
- `payments.e2e-spec.ts`: 15 tests passed, including successful hotel payment confirmation from a linked completed Checkout Session and authenticated reconciliation.
- `hotel-reservations.test.tsx`: 15 frontend tests passed, including confirmation page status, persisted reference, and all confirmed rooms.

## Outcome and specification note

The confirmation behavior is implemented and verified. The reference is generated at hold creation and retained after payment, rather than first generated after payment. The workbook does not explicitly state whether references must remain absent until payment succeeds. HTL-17 is therefore tracked as Conditional pending confirmation of that timing interpretation; no code change was made to alter established hold and retry behavior.
