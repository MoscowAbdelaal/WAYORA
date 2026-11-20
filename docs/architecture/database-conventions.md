# Database Conventions & Concurrency Rules — MongoDB Atlas

## 1. Single Shared Database Architecture
All eight developers connect their local NestJS backend instances to the single, shared MongoDB Atlas database provisioned by the Team Leader (Moscow).

- **Database Name**: `wayora`
- **Security Rule**: The connection string must reside solely in `backend/.env` (ignored by Git). Never commit Atlas connection URIs.
- **Reference Datasets (GEN-12)**: The database is seeded at setup with official reference datasets for countries, cities, airports, and attractions. All modules must reference these canonical IDs.

## 2. Embedding vs Referencing Guidelines
Per Section 5 of the official project description:
- **Embedded Documents**: Use for bounded, parent-owned data that does not change independently:
  - Flight cabin categories and baggage tiers inside `Flight`
  - Itinerary activities and day budget entries inside `ItineraryDay`
  - Cancellation tiers inside `AirlinePolicy` and `HotelPolicy`
- **Referenced Documents (ObjectId)**: Use for shared or independently queried/changing data:
  - `User` references
  - `Airport`, `City`, `Country` references
  - `FlightBooking` referencing `Flight` and `User`
  - `HotelBooking` referencing `Hotel`, `Room`, and `User`
  - `Payment` and `Refund` referencing `Booking`

## 3. Concurrency Control & Inventory Protection
A simple "read-then-write" query is strictly forbidden for booking inventory, as concurrent requests will cause overbooking.

### Flight Seat Holds (FLT-22)
- When a user proceeds to payment, the system must atomically hold requested seats in the cabin category using atomic update operations:
```typescript
const flight = await this.flightModel.findOneAndUpdate(
  {
    _id: flightId,
    'cabins.type': cabinType,
    $expr: {
      $gte: [
        { $subtract: ['$cabins.totalSeats', { $add: ['$cabins.bookedSeats', '$cabins.heldSeats'] }] },
        requestedSeats,
      ],
    },
  },
  {
    $inc: { 'cabins.$.heldSeats': requestedSeats },
  },
  { new: true },
);

if (!flight) {
  throw new ConflictException('Insufficient available seats in requested cabin category');
}
```
- A seat hold is temporary (10 minutes). A scheduled background job or TTL mechanism checks expired holds and increments available capacity back.

### Hotel Room Availability (HTL-18)
- A hotel reservation can include multiple rooms across a date range.
- All selected rooms must be held together atomically for 10 minutes.
- If any room overlaps an existing Confirmed reservation, an unexpired hold, or a blocked range for any date in the stay, the entire transaction is aborted and rejected.
- A minute job moves a due `Pending Payment` reservation to `Expired` and removes its room claims in one transaction. Repeating the job is safe. A hold whose deadline has passed no longer claims a room, even before that job runs.

## 4. Status Enums & Lifecycles (GEN-11, FLT-30)
- **Flight Booking & Hotel Reservation Lifecycle**:
  `Pending Payment` -> `Confirmed` -> `Completed`
  - `Pending Payment` -> `Expired` (upon 10-minute hold expiration)
  - `Confirmed` -> `Cancelled` (user cancellation or provider cancellation)
  - `Confirmed` -> `Completed` when the check-out date is today or earlier in UTC. Check-out is not a night. A minute job and the review submission both use the same conditional update, so repeating it changes nothing. Pending Payment, Cancelled, and Expired reservations are not completed.
- **Flight Status Lifecycle**:
  `Scheduled` -> `Departed` (from the UTC departure instant; treated as Departed immediately, recorded by a job every minute)
  `Scheduled` -> `Cancelled` (provider-initiated with 100% refund)

