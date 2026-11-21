# Hotel Reservation Cancellation (HTL-21)

A registered user can cancel their own `Confirmed` hotel reservation before its check-in date. `GET /api/hotel-bookings/:id/cancellation-quote` shows the refund and does not change the reservation. `POST /api/hotel-bookings/:id/cancel` is the confirmation. The body is empty. A room id is rejected, so one room cannot be cancelled on its own.

The refund percentage comes from the hotel cancellation tiers the guest accepted at payment. A later edit of the hotel policy does not change that receipt. `evaluateHotelCancellationRefund()` selects the highest tier whose `daysBeforeCheckIn` does not exceed the whole UTC days from today until check-in. That percentage is applied to the reservation total. Check-in day, and any day after it, is rejected.

Cancellation and room release commit together. The reservation becomes `Cancelled`, and every room claim for that reservation is removed. A different hold on the same room stays. A positive refund is recorded through `RefundService`. A refund that rounds to zero does not create a refund record and does not call Stripe. The reservation stores `cancelledAt` and `userCancellationRefundPercentage`. The refund record stores the amount, percentage, reason, and later Stripe status.

A reservation that is not `Confirmed` is rejected. Another user's reservation is not found. A repeated or concurrent cancellation returns the stored result and does not release rooms again or create a second refund.

## Assumptions

- The accepted payment receipt is the hotel's configured cancellation policy for this stay. The live hotel document is not read again at cancellation.
- Days remaining use UTC calendar dates because a hotel reservation has no time zone.
- The owner confirms the quoted refund by calling the cancel route. The route calculates the refund again at that moment.
- Audit data is the cancellation time, the applied percentage, and the refund record when the amount is positive.
