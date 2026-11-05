# Airline Profile Integration (FLT-01)

`AirlinesModule` owns airline profiles. Each profile has a `name`, a unique two-character IATA `code`, and a `logo`. Administrators create profiles; each airline moderator edits only the airline they are assigned to. Flight creation, cabin management, and other flight features are separate modules and should reference airlines by their `_id`.

## Stored shape

Collection `airlines`:

| Field | Notes |
| --- | --- |
| `name` | Required, trimmed |
| `code` | Required, `^[A-Z0-9]{2}$` after uppercasing, unique index |
| `logo` | `{ assetId, url }`: the GEN-08 `media_assets` record for entity type `airline-logo`, entity ID = airline `_id` |

## Moderator assignment

`User.assignedProviderId` (ObjectId, default `null`) holds the single provider a moderator is assigned to. The user's role decides how it is read: for an `Airline Moderator` it is an airline ID, and for a `Hotel Moderator` it is a hotel ID. Using one field means a moderator can never be linked to both an airline and a hotel.

- **ACC-13** (administrator moderator creation) sets this field. No API in FLT-01 writes it.
- FLT-01 reads it from the database on every edit and passes it to `ResourceAccessPolicy.assertAirlineModeratorProfileAccess()`. It never comes from the request.
- A moderator without an assignment cannot edit any airline (fails closed).
- FLT-29 and other airline-moderator features should resolve `assignedProviderId` the same way before calling the existing `ResourceAccessPolicy` booking checks.

Use `POST /api/admin/moderators` to create and assign airline moderator accounts once ACC-13 is merged. Before that endpoint is available in the target environment, test accounts may still be linked manually by setting `role: "Airline Moderator"` and `assignedProviderId: ObjectId("<airline id>")` in MongoDB.

## Logo handling (GEN-08)

Both write endpoints reuse `MediaFilesInterceptor` (multipart `files` field, 5 MB limit) and `MediaUploadService`. No upload rules are duplicated in the airline module.

- **Create**: the airline ID is generated first, the logo is uploaded for `airline-logo/<id>`, and then the profile is inserted. If the insert fails, for example because a concurrent request took the same code, the uploaded logo is removed.
- **Edit**: `MediaUploadService.replaceEntityImages()` validates the new file before removing the airline's existing logo record and file, then stores the replacement. An invalid replacement leaves the current logo untouched.

Authorization runs in guards before the multipart body is parsed, so unauthenticated or unauthorized requests never reach the upload.
