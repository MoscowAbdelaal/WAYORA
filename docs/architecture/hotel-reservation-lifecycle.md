# Hotel Reservation Lifecycle (GEN-11)

A hotel reservation is created as `Pending Payment`. These are the only later changes:

| From | To | When |
| --- | --- | --- |
| Pending Payment | Confirmed | PAY-01 has verified a successful payment, the hold deadline is still ahead, and the guest accepted the hotel policy |
| Pending Payment | Expired | The 10-minute hold has ended without that payment |
| Confirmed | Completed | The UTC check-out date is today or earlier |
| Confirmed | Cancelled | The owner cancels through the hotel cancellation workflow |

`Completed`, `Cancelled`, and `Expired` stay as they are. A second payment, a late payment, or a completion job cannot move them back to `Confirmed`. Confirmation, expiry, completion, and cancellation all use the same transition check.

Expiry, confirmation, and cancellation change the reservation and its room claims in one transaction. Every room on the reservation moves together. Expiry removes each room's hold. If one room cannot be released, the reservation stays `Pending Payment` and the rooms that were still held stay held. Confirmation keeps the same rooms and clears the hold deadline only when every room still has the hold. Cancellation removes every confirmed claim. Completion does not release those claims: the stay has ended, and a new search cannot start before the current UTC date.

A repeated confirmation, expiry, completion, or cancellation does not create a second reservation, a second room claim, or a second refund. A payment callback that arrives after expiry does not confirm the stay.

## Assumptions

- `Pending Payment` does not become `Cancelled`. An unpaid hold expires.
- `Confirmed` does not become `Expired`. The hold deadline only expires an unpaid reservation.
- Check-out completion uses the UTC calendar date, because the reservation stores dates and not a hotel time zone.
