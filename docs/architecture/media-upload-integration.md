# Shared Media Upload Integration (GEN-08)

The `MediaModule` owns image validation, server-side storage, generated URLs, and media association metadata. Airline, hotel, blog, and itinerary modules should reuse this service instead of implementing separate file rules.

## Entity types and limits

| Entity type | Per-entity limit |
| --- | ---: |
| `airline-logo` | 1 |
| `hotel` | 5 |
| `blog-post` | 5 |
| `itinerary-activity` | 5 |

The maximum size is 5 MiB per file. The upload controller accepts at most five files in one request. JPEG and PNG are identified from their file signatures, and the detected type must match the declared multipart MIME type. Original filenames and extensions are never used for storage paths.

## HTTP API

`POST /api/media/:entityType/:entityId` accepts multipart form data with one or more files under the `files` field. Authentication and authorization for the target entity are required. Administrators or the assigned provider moderator may upload hotel or airline media; a registered user may upload to their own existing blog post; and an itinerary owner may upload to an activity in their itinerary. The ownership check runs before any media slot is reserved or bytes are stored. Feature services that call `MediaUploadService.upload()` directly must first complete their own entity authorization. The service records `entityType`, `entityId`, authenticated `ownerId`, MIME type, size, slot, and usable URL in `media_assets`.

Example response:

```json
{
  "images": [
    {
      "id": "6712f8a64ed426807929a123",
      "entityType": "hotel",
      "entityId": "hotel-id",
      "mimeType": "image/jpeg",
      "size": 248120,
      "url": "http://localhost:4000/api/media/files/0193e35c-2a4a-7c10-8f8d-402f7731491a.jpg"
    }
  ]
}
```

`GET /api/media/files/:storageName` serves stored bytes with the verified image content type and `X-Content-Type-Options: nosniff`. `DELETE /api/media/:assetId` removes an asset uploaded by the authenticated user. Owning feature modules should perform their normal entity authorization before calling `MediaUploadService.removeForEntity(assetId, entityType, entityId)` as part of a feature-specific removal flow. To swap an entity's images, for example to replace an airline's single logo, call `MediaUploadService.replaceEntityImages(entityType, entityId, ownerId, files)` after authorization. It validates the new files first, removes the entity's existing images only if they pass, and then stores the replacements.

## Storage configuration

Set `MEDIA_STORAGE_DIR` to the server-side directory for image bytes and `MEDIA_PUBLIC_BASE_URL` to the public backend origin used to construct URLs. The default local configuration stores files under `backend/uploads/` and serves them through the API. The upload directory is ignored by Git.

## Feature module integration

Feature modules should store the returned media URL or asset ID on their own entity using their existing schema and authorization rules. Use the `entityType` values listed above. The media metadata collection tracks image limits and association without introducing duplicate airline, hotel, post, or itinerary schemas. A module must not accept a client-supplied uploader ID; the upload service gets that value from the authenticated request.

## ITN-12 activity integration

For itinerary activities, the authoritative association is media_assets.entityType = itinerary-activity plus the canonical stable activity ObjectId in entityId. No duplicate embedded image array is maintained. Feature routes POST/GET /api/activities/:id/images and DELETE /api/activities/:id/images/:imageId delegate to this service. Both feature and generic media uploads/removals verify the real owning itinerary; an authenticated uploader alone cannot target another user's activity. Activity IDs are canonicalized to lowercase ObjectId strings so casing cannot split the five-image limit. removeForEntity requires the authenticated ownerId as a fourth argument for itinerary-activity; existing feature signatures remain compatible for other types.

The service checks ownership again after upload and rolls back its reservations/files if the activity disappeared during the write. Removal retains bytes if another media record references the same storageName; normal uploads generate independent UUID filenames with a unique storageName index. Read URLs retain GEN-08's public-by-URL behavior; owner authorization applies to listing and mutation, not file retrieval. See itinerary-activity-images-integration.md for boundaries, tests and manual verification.
