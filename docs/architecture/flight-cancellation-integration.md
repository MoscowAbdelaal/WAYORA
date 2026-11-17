# Flight Cancellation (FLT-06) and Hand-off to Booking and Payment Owners

`POST /api/flights/:id/cancel` lets an airline moderator cancel their own Scheduled flight. The cancellation is required to cancel bookings, refund them through PAY-03, release holds, and notify users. When FLT-06 was implemented, **FLT-22, FLT-23, GEN-11 and PAY-03 did not exist yet**. So that FLT-06 could work end to end, it adds **minimal versions** of the pieces it needs inside the owners' modules. Each piece is marked `MINIMAL VERSION` in code, and the owners are expected to extend them rather than replace them.

## Cancellation sequence

1. **Validate** (nothing is written on failure):
   - `confirmCancellation: true` is required (`400`; same convention as ACC-12's `confirmDeactivation`).
   - airline-moderator role (`401`/`403`);
   - the persisted moderator assignment must match the flight's airline (`403`), and the airline must be active;
   - the flight must exist (`404`) and be `Scheduled` (`409`);
   - the booking integration must be registered (otherwise `503`, failing closed).
2. **One MongoDB transaction**, so either everything commits or everything rolls back:
   1. `findOneAndUpdate({ _id, airlineId, status: 'Scheduled' }, { status: 'Cancelled', cancelledAt, cancelledBy, cabins.$[].bookedSeats: 0, cabins.$[].heldSeats: 0 })`. Only one competing request can match. The others get `409`, and so does a request that loses a write conflict.
   2. `FLIGHT_CANCELLATION_HANDLER.handleFlightCancelled()`, implemented by the booking module, runs with the same session:
      - Confirmed bookings → **Cancelled**;
      - Pending Payment bookings → **Expired**, which releases their holds;
      - one 100% `RefundService.requestRefund()` per cancelled booking.
3. **After the commit**, one GEN-01 `booking_cancellation` notification goes to each affected **booking owner**:
   - Confirmed bookings: "cancelled … a full (100%) refund has been initiated".
   - Pending Payment bookings: "your unpaid reservation has been released".

**If anything fails inside the transaction** (database error, PAY-03 or currency failure, concurrent booking change), it all rolls back. The flight stays Scheduled, no booking changes, and no refund is recorded, so a retry is safe. **Stripe is not called inside the transaction.** Refund records are created as `Pending`, and PAY-03 executes them afterwards with their idempotency key (see below). An external call can't be rolled back, so it must never run inside the transaction.

## Flights module: owned by Sokkary (FLT-06)

| Item | Purpose |
| --- | --- |
| `FlightCancellationService`, `POST /api/flights/:id/cancel`, `CancelFlightDto`, `FlightCancellationResponseDto` | The endpoint and the sequence above |
| `Flight.cancelledAt`, `Flight.cancelledBy` | Audit fields; the flight record is kept |
| `FLIGHT_CANCELLATION_HANDLER` contract (`flight-booking-integration.ts`) | What the booking module must implement |
| `bookableFlightFilter(now)` (`flight-status.ts`) | `{ status: 'Scheduled', departureTime: { $gt: now } }`; replaced the FLT-06 `BOOKABLE_FLIGHT_FILTER` constant in FLT-30 so departed flights are excluded too. **FLT-11 search includes it** so cancelled and departed flights are hidden |
| `FlightInventoryService.reserveSeats()` / `confirmHeldSeats()` (exported) | Atomic seat holds and confirmations that **include `bookableFlightFilter(now)` in the same update**, so a Cancelled flight can never take new holds or bookings, even when racing a cancellation |

## Minimal pieces added for hassanazzazy (FLT-19/22/23/26, GEN-11): `modules/flight-bookings/`

**What I built**
- `FlightBookingStatus`: `Pending Payment`, `Confirmed`, `Completed`, `Expired`, `Cancelled` (GEN-11).
- `FlightBooking` schema (collection `flight_bookings`), with only the fields cancellation needs:
  - `userId` (the booking owner), `flightId`, `cabinId`, `seats`;
  - `status`;
  - `totalAmount: { value, currency }`, the agreed price snapshot in PAY-04 minor units;
  - `holdExpiresAt`, `cancelledAt`, `expiredAt`, `closeReason`.
- `FlightBookingCancellationService`, which implements `FLIGHT_CANCELLATION_HANDLER` using only the GEN-11 transitions `Confirmed → Cancelled` and `Pending Payment → Expired`.
- `FlightBookingsModule`, registered in `AppModule` through `FlightsModule.forRoot({ imports, providers })`.

**What remains for the owner**
- Passengers and baggage (FLT-19), booking reference and e-ticket (FLT-23), payment linkage, the listing APIs (FLT-25), user cancellation (FLT-26), and expiry jobs (FLT-22).
- **Creating a hold (FLT-22):** create the `Pending Payment` booking and call `FlightInventoryService.reserveSeats()` in one transaction. Set `holdExpiresAt` to 10 minutes later.
- **Confirming (FLT-23):** in one transaction, require `status: 'Pending Payment'` **and** call `FlightInventoryService.confirmHeldSeats()`. That call rejects cancelled flights.
- **Late payments:** a payment that succeeds for a booking that is no longer `Pending Payment` (for example, Expired because the flight was cancelled) must **not** confirm it (GEN-11). It must be refunded through PAY-03 instead.
- Implement the FLT-05 contracts as well: `FLIGHT_SEAT_HOLD_RELEASER` and `FLIGHT_BOOKING_NOTIFICATION_SOURCE` (`flight-editing-integration.md`).

## Minimal pieces added for khaledmesbah2060-jpg (PAY-01/PAY-03): `modules/payments/`

**What I built**
- `RefundStatus`: `Pending`, `Refunded`, `Failed` (PAY-03 #57).
- `Refund` schema (collection `refunds`):
  - `bookingId` with a **unique index**, so there is at most one refund per booking;
  - `bookingType`, `userId`;
  - `amount: { value, currency }`, in PAY-04 minor units;
  - `percentage`, `reason` (`flight_cancelled_by_airline`), `status`;
  - `idempotencyKey` (unique, `refund:flight:<bookingId>`);
  - `stripeRefundId`, `failureReason`, `attempts`.
- `RefundService.requestRefund()`. It checks the paid currency against the PAY-04 platform currency (failing closed), then **upserts by `bookingId` with `$setOnInsert`**. Retries, concurrent calls and transaction re-runs therefore return the same record and never create a second refund.

**What remains for the owner**
- **Executing refunds:** process `Pending` refunds through the Stripe Refunds API, using `idempotencyKey` as the Stripe `Idempotency-Key`. Then set `stripeRefundId` and `Refunded`, or `Failed` with a `failureReason`.
- **Retries:** retry `Failed` or stuck `Pending` refunds; the retry policy is PAY-03's. Handle refund webhooks idempotently.
- Expose refund status in booking details and send the refund-status notifications PAY-03 requires.
- Link refunds to the PAY-01 payment record (payment intent) once it exists. **No Stripe call is made yet**, because there are no payment records to refund against.

## Assumptions to confirm

- **Pending Payment on a cancelled flight → `Expired`.** GEN-11 allows only `Pending Payment → Expired` for unpaid bookings, so this is the closest permitted transition. `closeReason: 'flight_cancelled'` distinguishes it from a timed-out hold.
- **Notification recipients:** the booking owner, as in FLT-05, because passengers are not accounts. Owners of pending bookings are also notified that their reservation was released.
- **Refund amount** = 100% of the booking's stored `totalAmount`.
- **NEW-02** (listed as a prerequisite) still has no GitHub issue.
- Transactions require a replica set. MongoDB Atlas provides one; tests use `MongoMemoryReplSet`.
