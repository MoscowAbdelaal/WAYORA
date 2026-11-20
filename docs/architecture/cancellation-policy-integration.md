# Cancellation Policy and Refund-Tier Selection (FLT-09)

An airline's cancellation policy decides the refund percentage when a **user** cancels a Confirmed booking (FLT-26). FLT-09 stores the policy and provides the evaluation. It never creates refunds: PAY-03 refunds the returned percentage of the booking's paid amount. Airline-initiated cancellations (FLT-06) always refund 100% and don't use this policy.

## Stored shape

`Airline.cancellationPolicy` (null until the first save):

| Field | Rule |
| --- | --- |
| `tiers[].daysBeforeDeparture` | Whole number ≥ 0, unique within the policy |
| `tiers[].refundPercentage` | 0–100 inclusive; decimals allowed (product-owner decision) |
| `version` | Starts at 1 and increases on every save. The save is a conditional update on the previous version, so concurrent saves can't both claim the same version |
| `updatedAt` | Time of the last save |

Tiers are stored **sorted ascending by threshold**. A `PUT` replaces the whole policy. An empty tier list is valid, meaning every cancellation refunds 0%; the spec sets no maximum number of tiers. Only the airline's assigned moderator can save, as the API contract assigns this to "Airline Mod". Administrators can't, and deactivated airlines get `403`.

## Which policy applies (product-owner decision: snapshot at booking)

A booking is evaluated against **the policy the user accepted**, not the airline's current one:

1. **When the user accepts the policies before payment (PAY-02)**, `BookingPolicyService` stores the exact reviewed cancellation tiers and their version for each segment in `booking_policy_acceptances`, along with the booking ID, owner, policy revision, and `acceptedAt`. PAY-01 links the payment to the validated `acceptanceId`.
2. **When the user cancels (FLT-26)**, load the acceptance linked to the payment. Use the segment's accepted `{ airlineId, version, tiers }` and the receipt's `acceptedAt` as `capturedAt`, then call `FlightCancellationPolicyService.evaluateForFlight(flightId, snapshot, now)`.
3. **PAY-03** refunds `round(paidAmount × refundPercentage / 100)` in minor units. The rounding rule belongs to PAY-03, because decimal percentages can produce fractional minor units. A result of 0% creates no positive-value refund (PAY-03).

While the payment hold is open, a change requires fresh acceptance before payment. Changing the policy after payment leaves the paid booking's accepted terms and refund calculation unchanged.

## Refund-tier selection

`evaluateCancellationRefund(tiers, departureUtc, cancelledAt, departureTimeZone)` in `airlines/cancellation-refund.ts` is pure: no I/O and no side effects. It returns:

```ts
{ refundPercentage, daysRemaining, appliedTier, beforeDeparture }
```

- **Days remaining** = the departure date minus the cancellation date, both read as **calendar dates in the departure airport's IANA time zone** (product-owner decision). Cancelling at any time on 1 Dec for an 8 Dec departure counts as 7 days.
  - Instants are compared in UTC, and the zone is used only to find the dates, so a daylight-saving transition can't add or remove a day.
  - Local-time strings are never compared.
- **Selected tier** = the one with the highest `daysBeforeDeparture` that is ≤ the days remaining. If none qualifies, the refund is **0%**. A `0` threshold therefore applies on the day of departure, before the departure time.
- **At or after the departure instant:** `beforeDeparture: false` and 0%. FLT-26 must reject such cancellations ("Reject cancellation after departure").

## Service for other modules

`FlightCancellationPolicyService`, exported by `FlightsModule`, provides policy lookup and refund evaluation:

| Method | Used by |
| --- | --- |
| `getPolicyForFlight(flightId)` | FLT-17 flight details: the airline's current tiers plus `departureTimeZone` |
| `snapshotForFlight(flightId, capturedAt?)` | Captures the current cancellation tiers for a flight |
| `evaluateForFlight(flightId, snapshot, cancelledAt?)` | FLT-26: the percentage to pass to PAY-03. It rejects a snapshot from another airline |

Nothing outside the airline-policy service writes `Airline.cancellationPolicy`, and evaluation never modifies any data.

## For other owners
- **PAY-01:** persist the validated acceptance ID with the payment so FLT-26 can locate the reviewed tiers for the paid booking.
- **FLT-26 (hassanazzazy):** show the evaluated percentage and amount before the user confirms, reject the cancellation when `beforeDeparture` is false, then pass the percentage to PAY-03.
- **PAY-03 (khaledmesbah2060-jpg):** apply the percentage to the booking's stored paid amount and define the rounding for decimal percentages.
