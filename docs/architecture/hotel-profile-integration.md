# Hotel Profile Integration (HTL-01)

`HotelsModule` owns hotel profiles in the `hotels` collection. Administrators create profiles. A hotel moderator edits only the hotel stored on their persisted `assignedProviderId`. Room types, availability, policies, and reviews are separate requirements and are not part of this module.

## Stored shape

| Field | Notes |
| --- | --- |
| `name` | Required, trimmed, maximum 120 characters |
| `address` | Hotel-specific text, required, trimmed, maximum 300 characters |
| `cityId` | Exact seeded `Cities.csv` `city_id`. The display name is not copied onto the hotel |
| `countryCode` | Seeded `Countries.csv` code, and it must be the country of `cityId` |
| `description` | Required, trimmed, maximum 2000 characters |
| `photos` | `{ assetId, url }[]` for GEN-08 entity type `hotel`, entity ID = hotel `_id`. One to five images |
| `starClassification` | Integer from 1 to 5. The issue requires accepted values, and no other in-repo document defines the scale |
| `amenities` | One to thirty unique non-empty labels, 80 characters each. No official amenity catalog exists in the repository, so this is not a second city/country list |
| `status` | `Active` or `Deactivated` for ACC-15. New profiles are `Active`. HTL-01 requests cannot set it |

ACC-13 continues to check hotel existence by `_id` in `hotels`. That lookup matches this collection.

## Authorization

`POST /api/hotels` uses `@Authorize(UserRole.Administrator)` (`401` without a session, `403` for every other role).

`PATCH /api/hotels/:id` uses `@Authorize(UserRole.HotelModerator)`, then `ResourceAccessPolicy.assertHotelModeratorProfileAccess()`. The assigned hotel id is read from the user document. A missing assignment or a different hotel returns `403`. An unknown id for the assigned hotel returns `404`.

`GET /api/hotels/:id` is public so a saved profile can be read back. It returns the HTL-01 fields only. Check-in/out times and reviews stay with their own requirements.

## Reference data and photos

City and country checks use the seeded `cities` and `countries` collections. An unknown city, unknown country, or country that does not belong to the city is `400`. If those collections are not configured, or a stored reference can no longer be resolved, the response is `503`.

Photos reuse `MediaFilesInterceptor` and `MediaUploadService`. Create uploads after the location is valid, and deletes the new assets if the insert fails. Edit validates a replacement set before `replaceEntityImages()` removes the current photos.

## Assumptions recorded because the workbook is not in the repository

- Star classification is the integer range 1 through 5.
- Amenities are free unique labels rather than a predefined enumeration.
- Text length limits are the ones in the table above.
- Retrieval uses `GET /api/hotels/:id` even though the endpoint table also reserves that route for the later public profile details.
