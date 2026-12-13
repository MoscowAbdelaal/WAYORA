# ACC-17 booking read-adapter integration

`GET /api/admin/bookings` reads the existing flight-booking and hotel-reservation collections through source-owned, read-only adapters. `FlightBookingAdminReadAdapter` is provided by `FlightBookingsModule`; `HotelReservationAdminReadAdapter` is provided by `HotelsModule`. `AppModule` imports those modules into `AdminModule` and binds their exported adapters to the ACC-17 repository tokens. The endpoint does not define booking schemas or a status enum.

## Source-module contract

Each source module provides a class implementing `AdminBookingReadRepository`:

- `count(filters)` returns the number of source records matching the filters.
- `list(filters, { skip, limit })` returns only the normalized read projection, sorted by `dates.startDate` descending and then `bookingReference` ascending.
- `status` is passed to the existing source status field unchanged. Do not translate it into new lifecycle states.
- Date filters are inclusive. Include a record when its service interval overlaps the requested range: `record.startDate <= dateTo` and `record.endDate >= dateFrom`. If only one bound is provided, apply only that bound.
- `count` and `list` must apply the same filter semantics.
- Implementations must query the existing booking/reservation records and expose no write methods.

The normalized record shape is:

```ts
{
  bookingReference: string;
  user: { id: string; name: string };
  provider: { id: string; name: string };
  dates: { startDate: Date; endDate: Date };
  amount: { value: number; currency: string };
  status: string; // source value, unchanged
}
```

## Register the adapters

The source modules export their adapters and are registered as imports/providers to `AdminModule.forRoot()` in `AppModule`:

```ts
AdminModule.forRoot({
  imports: [FlightsModule, HotelsModule],
  providers: [
    { provide: FLIGHT_BOOKING_READ_REPOSITORY, useExisting: FlightBookingAdminReadAdapter },
    { provide: HOTEL_RESERVATION_READ_REPOSITORY, useExisting: HotelReservationAdminReadAdapter },
  ],
});
```

Each imported module must export the matching adapter class. The admin module requires both adapters for an untyped combined list; if either is missing it fails closed. A request filtered to one booking type only requires that type's adapter.

## Combined pagination

When no booking type is selected, the aggregator requests each source's first `skip + limit` records, merges the sorted projections by service start date, and slices the requested page. This produces correct combined pages across independent sources. Source modules should index their service date and booking reference sort fields. Page and limit follow the account-list convention (`page=1`, `limit=20`, maximum limit `100`).

The endpoint exposes only `GET`; booking edits, cancellation, and deletion remain in the owning modules' workflows.
