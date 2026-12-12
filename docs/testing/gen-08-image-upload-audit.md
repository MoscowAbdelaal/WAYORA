# GEN-08: Image upload rules

## Requirement

Accept JPG and PNG uploads up to 5 MB per image, with up to five images per blog post, activity, or hotel, and one logo per airline. Store uploads server-side and serve them by URL; reject invalid uploads.

## Revalidation finding

The existing shared media pipeline satisfies the stated limits and formats. No application-code changes were needed.

## Evidence

- `media-files.interceptor.ts` sets Multer file-size and request-file-count limits and returns structured field errors for oversized or excessive multipart files.
- `media.constants.ts` configures five slots for hotel, post, and activity images and one slot for airline logos.
- `media-upload.service.ts` checks actual JPG/PNG signature bytes against the declared MIME type, validates file size from the buffer, reserves unique per-entity slots, stores files under the configured server directory, writes asset metadata, and removes partial writes after a failed upload.
- The public media route serves only ready assets with a safe generated filename and a server-verified image MIME type.
- Swagger documents multipart fields, count, format, size and error responses.

## Verification

- Media upload service tests: 18/18 passed.
- Multipart HTTP e2e tests: 3/3 passed, including unauthenticated rejection, a file over 5 MiB, and more than five files in one request.
- Entity-specific service tests cover the one-logo airline cap and five-image post cap, plus five-image conflict/rollback behavior.
- Backend full suite from adjacent GEN-07 verification: 117 suites, 1,395 tests passed; backend lint and build passed.
- No deployed filesystem or browser-hosted upload check was run.

## Open specification detail

The workbook says “5 MB” but does not say whether that means decimal megabytes (5,000,000 bytes) or binary mebibytes (5,242,880 bytes). The existing implementation uses `5 * 1024 * 1024` bytes, the common binary interpretation. No code change was made without a defined unit; if the workbook intended decimal MB, requests between those two sizes currently exceed the limit.

## Files changed for revalidation

- `docs/requirements-validation/wayora-requirements-validation.canvas.tsx`
- `docs/testing/gen-08-image-upload-audit.md`
