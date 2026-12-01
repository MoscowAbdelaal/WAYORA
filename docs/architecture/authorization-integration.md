# Authorization integration guide

ACC-11 provides reusable authentication, role, and resource-ownership checks for feature modules. The current `develop` branch does not contain the booking or itinerary controllers, so those modules must apply the resource policies when their endpoints are added.

## Protect an endpoint

Use `@Authorize()` for any signed-in user, or pass the allowed roles to the same decorator:

```ts
@Get(':id')
@Authorize()
getPrivateItinerary(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
  return this.itinerariesService.getForOwner(id, request.authUser.id);
}
```

`@Authorize()` runs `AccessTokenGuard` before `RoleGuard`. The access guard reads the authenticated identity from the existing HTTP-only access cookie. Use the attached `request.authUser`; never accept a user identity or role from request parameters or bodies.

## Enforce resource ownership

Fetch the resource from persistence, then pass its persisted owner/provider ID and the authenticated actor to `ResourceAccessPolicy`. Respond with the resource only after the policy succeeds. The policy uses 404 for owner/provider mismatches to avoid disclosing whether another user's resource exists; role mismatches return 403.

```ts
const itinerary = await this.itinerariesService.findById(id);
this.resourceAccess.assertPrivateItineraryAccess(
  { id: request.authUser.id, role: request.authUser.role },
  itinerary.ownerId,
);
return itinerary;
```

Apply the same check to reads, edits, deletes, and other protected operations. For lists, constrain the database query by the authenticated owner instead of loading all records and filtering afterward.

## Itinerary permissions

All authenticated roles (registered users, administrators, and both moderator roles) may create their own itineraries and edit or delete only their own itineraries. Use `@Authorize()` on these routes. Creation derives `ownerId` from `request.authUser.id`; never accept ownership from the client. Updates and deletes must call `assertPrivateItineraryAccess` with the persisted owner. Administrators have no override for another account's private itinerary; ownership mismatches return 404. Booking and provider permissions remain role-specific.

## Booking permissions

- Registered users: call `assertOwnBooking(actor, booking.ownerId)` for an individual booking. List queries must filter by the authenticated user ID.
- Administrators: call `assertAdminBookingAccess(actor)` only from the administrative booking functionality allowed by ACC-17.
- Airline moderators: call `assertAirlineModeratorBookingAccess(actor, booking.airlineId)`.
- Hotel moderators: call `assertHotelModeratorReservationAccess(actor, reservation.hotelId)`.

Provider moderator actors require `assignedProviderId`. Resolve that value from trusted persisted account/provider association data. Never populate it from a request field. The association is stored as `User.assignedProviderId`, which is interpreted by role (airline for Airline Moderators, hotel for Hotel Moderators) and written by ACC-13. Load it from the database for the authenticated user. A moderator without an assignment fails closed. Airline profile edits use `assertAirlineModeratorProfileAccess(actor, airlineId)`. Airline profiles are public, so this check returns `403` rather than `404` (see `airline-profile-integration.md`).

## Integration status

ACC-11 supplies the shared guard/decorator and stateless ownership policy. It does not create booking or itinerary endpoints: none exist in the current `develop` codebase. Feature owners must invoke the policy in their service/controller operations and add module-level tests when those resources are implemented.
