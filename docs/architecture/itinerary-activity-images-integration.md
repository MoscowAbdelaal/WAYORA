# ITN-12 activity image integration

The feature reuses MediaUploadService, MediaFilesInterceptor, MediaAsset and GEN-08 server storage. No separate image validator, upload pipeline, storage adapter or duplicate image collection is added. ItinerariesModule imports MediaModule; MediaModule registers the existing itinerary model to verify ownership for activity-specific operations, including the generic media routes.

## Endpoints

| Method / path | Request | Response |
| --- | --- | --- |
| POST /api/activities/:id/images | multipart/form-data, one or more files under files | 201, {images:[{id,entityType,entityId,mimeType,size,url}]} |
| GET /api/activities/:id/images | No body | 200, same image records ordered by slot; images:[] when empty |
| DELETE /api/activities/:id/images/:imageId | No body | 200, {message:"Image removed successfully"} |

All three require an access cookie and ownership of the itinerary containing that activity. Administrator has no bypass. Public itinerary visibility grants no image mutation rights. The generic POST /api/media/itinerary-activity/:id and DELETE /api/media/:imageId use the same activity ownership check, so they cannot bypass feature authorization. Forced-password sessions retain the existing restriction.

Missing/invalid authentication returns 401, forced-password sessions 403, missing/malformed/non-owned activities 404. A valid media ID belonging to another activity returns 404; malformed media ID 400. Missing files, wrong multipart file field, non-JPG/PNG signature, declared MIME mismatch, excess count and full capacity return 400. Oversized multipart files return 413. Database/storage failures return 503. Shared service direct-call size validation returns 400; HTTP multipart overflow returns 413.

## References, limits and persistence

The authoritative association is media_assets with entityType itinerary-activity and entityId equal to the stable activity ObjectId. GET images resolves these stored associations rather than maintaining a duplicate image array. Actual activity existence and itinerary ownerId are checked in MongoDB, not accepted from the client. ObjectId casing is normalized for uploads, list and feature removal. Generated UUID filenames ignore original client paths/names. Uploaded bytes live under MEDIA_STORAGE_DIR, with URLs based on MEDIA_PUBLIC_BASE_URL and /api/media/files/:storageName.

GEN-08 enforces JPG/PNG signatures and matching MIME type; this is its existing signature validator, not a newly introduced full image decoder. Maximum size is 5 * 1024 * 1024 bytes (5 MiB) per image, including the exact boundary. At most five images may be attached, across repeated/batched/concurrent requests and both upload endpoints. The real unique entityType/entityId/slot index enforces the limit; deploy the existing media indexes. Pending reservations also consume slots. Failed uploads roll back only their own files/metadata and preserve existing images.

Ownership is rechecked after file writes; activity deletion detected at that point rolls back the upload. This is not a cross-collection transaction: later activity/day/itinerary deletion does not automatically garbage-collect existing media. A general orphan-media retention/cleanup policy is not implemented here. Clients should remove images before deleting their containing activity when physical cleanup is desired. Mutation of nonexistent activities fails closed.

Removal targets the exact entity/image association. Before unlinking bytes, shared metadata is checked for another reference to storageName; only the selected association is deleted when another exists. Normal uploads do not deduplicate files or provide a sharing API, and storageName is unique. The retention check supports legacy/shared metadata; arbitrary URL copies outside the media system are not tracked references. Tests simulate legacy references only in an isolated database.

File retrieval retains the shared service's public-by-generated-URL behavior and public cache header; this task does not claim private file delivery or add new file-access rules. Owner-only image listing does not make a previously shared URL private. Image formats, storage settings and URL serving for other media features remain unchanged.

## Verification

From backend:

```powershell
npm run build
$env:MONGOMS_SYSTEM_BINARY = (Resolve-Path './node_modules/.cache/mongodb-memory-server/mongod-x64-win32-8.2.6.exe').Path
node --test test/itinerary-activity-images.node-test.cjs test/itinerary-activities.node-test.cjs test/itinerary-city-grouping.node-test.cjs test/itinerary-reordering.node-test.cjs
npm run lint
```

Use a compatible binary/download on other machines. Tests use fresh temporary MongoDB databases and a dedicated generated temporary upload directory, never Atlas/development data or the real upload folder. They execute compiled controllers, authentication/ownership guards, shared interceptor/service, real media indexes and actual filesystem operations; session identities are stubbed. Actual login issuance is not tested.

The standalone suites require explicit invocation and are not automatically discovered by existing Jest CI commands. The attempted existing media Jest suite failed at TypeScript parsing before executing tests; installed Jest/ts-jest versions still mismatch the manifest. No dependency changes were made. The existing Jest service fixture was updated for the shared-reference check, and its generic uploader-only removal case now uses a hotel; real activity authorization is covered by the new HTTP suite.
