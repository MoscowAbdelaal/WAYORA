# Flight Editing and Booking Integration (FLT-05)

FLT-05 lets an airline moderator edit the departure and arrival times, cabin prices and cabin seat counts of their own airline's `Scheduled` flights. The rules depend on booking data owned by the flight-booking module (FLT-19 to FLT-25, GEN-11), which does not exist yet. Following the ACC-17 adapter pattern, the Flights module defines the contracts and the booking module implements them.

## Inventory counters on cabins

Each embedded cabin stores `bookedSeats` and `heldSeats` (default `0`) next to `totalSeats`, as described in `database-conventions.md`. The booking module must keep them up to date with atomic `$inc` updates on the flight document:

- **Hold (FLT-22):** `$inc heldSeats` with the condition `totalSeats - bookedSeats - heldSeats >= requested`.
- **Confirm (FLT-23):** in one update, decrement `heldSeats` and increment `bookedSeats`.
- **Expire or cancel:** decrement the relevant counter.

A seat-count edit is one conditional update on the same document. It matches only while `newTotal >= bookedSeats + heldSeats` for that cabin, so a concurrent hold and a reduction can never both succeed.

## Contracts the booking module provides

Defined in `modules/flights/flight-booking-integration.ts`:

| Token | Interface | Used for |
| --- | --- | --- |
| `FLIGHT_SEAT_HOLD_RELEASER` | `releaseExpiredHolds(flightId): Promise<void>`: release holds past their 10-minute expiry and decrement `heldSeats` | Called before a seat-count change so expired holds don't count |
| `FLIGHT_BOOKING_NOTIFICATION_SOURCE` | `listConfirmedBookings(flightId): Promise<{ bookingId, userId }[]>`: **Confirmed** bookings only, where `userId` is the registered user who booked | Schedule-change notifications |

Register them through `FlightsModule.forRoot()`:

```ts
FlightsModule.forRoot({
  imports: [FlightBookingsModule],
  providers: [
    { provide: FLIGHT_SEAT_HOLD_RELEASER, useExisting: FlightSeatHoldService },
    { provide: FLIGHT_BOOKING_NOTIFICATION_SOURCE, useExisting: FlightBookingNotificationReader },
  ],
});
```

If they are not registered, which is the case today:
- No holds can exist, so `heldSeats` stays `0`.
- Schedule edits are saved, and the response reports `skippedReason: "No flight booking integration registered"`. `FlightEditingService` also logs a warning on every time change, so a missing registration is easy to spot.

## Price snapshot (FLT-22/FLT-23)

Cabin price edits change only `cabins.$.price`. Existing bookings stay unchanged **only if the booking module stores the agreed price on each booking** when the booking is created. It must never read the cabin price again afterwards. New bookings pick up the current price through the normal booking workflow.

## Schedule-change notifications (GEN-01)

After a time edit has been saved and actually changed a time, `FlightEditingService` creates one `flight_schedule_change` notification (category `flight`) per Confirmed booking. It goes to the booking owner, because passengers are not accounts (FLT-19). Each notification sets `eventId` to the flight ID and `bookingId` to the booking, and its message lists the old and new local times at both airports. Nothing is sent for rejected edits, unchanged times, or cabin edits. If creating a notification fails, the saved edit is kept, and the failure is counted in the response and logged.

## Not editable

Flight number, airline, status and airports cannot be changed through FLT-05. Airport editing isn't listed among FLT-05's editable fields, so the rule "airports cannot change once a flight has a booking" always holds. Cancellation is FLT-06; adding cabins is FLT-04.
