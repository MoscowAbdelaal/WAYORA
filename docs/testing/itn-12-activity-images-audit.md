# ITN-12 Activity Images Audit

## Requirement

Users can attach and remove images from an activity under shared media upload rules.

## Implementation reviewed

- Activity image routes call the shared `MediaUploadService` and authorize against the activity's itinerary owner.
- Shared validation accepts verified JPG/PNG content only, limits each image to 5 MiB and each activity to five images, stores generated server filenames, and serves image URLs through the shared media route.
- Failed batches roll back their file/metadata reservations. Removing an image validates its activity association and cleans up bytes when no media record references them.
- The itinerary editor exposes upload and remove controls. Added frontend tests for both actions.

## Verification

- `test/itinerary-activity-images.node-test.cjs`: 26/26 passed, covering owner access, upload/list/URL/remove, formats and size/count limits, rollback, concurrency, and cleanup.
- `frontend/src/features/itineraries/itinerary-editor-view.test.tsx`: 20/20 passed, including attaching and removing an activity image.
- Backend and frontend lint passed; backend build and frontend webpack production build passed.

## Outcome

ITN-12 is implemented and verified. No known gap remains.
