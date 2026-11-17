# ITN-12 manual Swagger scenarios

Restart the backend to load this branch. When configured with PORT=4000, base URL is http://localhost:4000/api and Swagger is http://localhost:4000/api/docs. These checks are pending manual execution.

1. POST /api/auth/login as the itinerary owner. GET /api/auth/me and verify the owner ID. Obtain an owned activity's stable _id from itinerary detail (create a custom activity through ITN-10 if necessary).
2. POST /api/activities/{id}/images. Select multipart files and attach a real JPG or PNG <= 5 MiB. Expect 201 with images containing id, entityType itinerary-activity, entityId matching the activity, MIME/size and generated URL. Save the image id.
3. GET /api/activities/{id}/images. Expect 200 with the same stored image references. Open the returned URL and verify the image loads. Restarting the server should retain the records and bytes when using the same database/storage configuration.
4. Add images until there are five in total. A sixth must return 400. One request containing more than five files must also return 400.
5. Try GIF/text disguised as PNG, or a mismatched declared MIME. Expect 400. A file over 5 MiB should return 413; a valid-signature file exactly at 5 MiB is permitted. Submitting without files or under a different multipart field returns 400.
6. DELETE /api/activities/{id}/images/{imageId}. Expect 200 with message Image removed successfully. GET list must omit it and another upload should now fit. Unless another media record references the same bytes, its old URL should return 404.
7. Try deleting the saved image through a different owned activity ID. Expect 404 and original association unchanged. Unknown image IDs return 404; malformed image IDs return 400. Unknown/non-owned activity IDs return 404.
8. Log out and log in as a second account. Verify its different ID through /api/auth/me. Feature upload/list/delete must return 404 for the original owner's activity; repeat mutations if its itinerary is Public. Confirm original data is unchanged as owner.
9. Check bypass protection: POST /api/media/itinerary-activity/{id} and DELETE /api/media/{imageId} as the second user must also return 404. An owner generic upload must appear in the feature GET list.
10. Without an access cookie, upload/removal returns 401. Swagger uses the browser cookie; changing an Authorization header does not replace the logged-in identity.

Existing GEN-08 file URLs are public by URL; owner-only listing/mutation does not provide private file delivery. Do not test deletion or database cleanup against other users' real data. Remove test images before deleting disposable activities to avoid leaving media pending a future orphan-cleanup policy. Shared-reference retention is covered by isolated automated tests; do not alter production media indexes to reproduce that test manually.
