# BLG-02 — Published post browsing and details

`GET /api/posts?page=1&limit=20&tag=cairo` is public and returns a paginated `items` array with `total`, `page`, `limit`, and `totalPages`. Only Published, non-deleted posts are included. `tag` is optional, limited to 1–30 characters, and matches an exact tag case-insensitively. Invalid pagination or tag values return `400`; an empty result returns an empty `items` array.

`GET /api/posts/:id` returns one Published, non-deleted post with its author ID, createdAt date, body, tags, images, like/comment counters, and comments array ordered oldest first. Drafts, deleted posts, invalid IDs, and missing posts return `404`.

## BLG-05 — Blog post comments

`POST /api/posts/:id/comments` requires an authenticated registered user and a JSON body containing `content` (trimmed, 1–500 characters). The response is `201` with the comment's ID, post ID, author ID, content, and creation time. Invalid/blank/oversized content returns `400`; unauthenticated users receive `401`, disallowed roles receive `403`, and invalid, draft, deleted, or missing posts return `404`. Successful creation increments the post's `commentCount`.

`GET /api/posts/:id/comments` is public and returns comments for a Published, non-deleted post in chronological order (creation time, then ID). Draft, deleted, invalid, or missing posts return `404`. This same list is included in the published post detail response.

## BLG-06 — Blog post likes

`POST /api/posts/:id/like` requires an authenticated registered user and likes a Published, non-deleted post. `DELETE /api/posts/:id/like` removes that user's like. Both return `{ "liked": boolean, "likeCount": number }`. Repeated requests are idempotent, and a unique `(postId, userId)` index prevents duplicate likes under concurrent requests. The count is atomically incremented or decremented only when the user's like state changes. Public post lists/details and author summaries expose the current `likeCount`. Invalid IDs and unpublished, deleted, or missing posts return `404`; guests receive `401`.

## BLG-07 — Comment editing and deletion

`PATCH /api/comments/:id` requires an authenticated registered user who authored the comment and updates `content` (trimmed, 1–500 characters), returning `200` with the updated comment while preserving `createdAt` ordering and `commentCount`. `DELETE /api/comments/:id` requires the authenticated comment author, removes the comment, atomically decrements the parent post's `commentCount`, and returns `204 No Content`. Invalid content returns `400`; guests receive `401`, disallowed roles receive `403`, and invalid IDs, missing comments, or comments owned by another user return `404`.

## BLG-09 — Blog post search and ranking

`GET /api/posts?search=<keyword>` (or `q` / `keyword`) and `GET /api/posts/search` allow guests and registered users to search Published, non-deleted posts by keyword (1–100 characters) across post `title`, `tags`, and author `name`. Each result includes `title`, `authorId` / `authorName`, `createdAt`, `excerpt`, `likeCount`, `commentCount`, and `interactionScore` (`likeCount + commentCount`). Results are ranked by `interactionScore` descending, breaking ties with newer `createdAt` timestamps first. Drafts and deleted posts are excluded, and no-match searches return `{ items: [], total: 0, page, limit, totalPages: 0 }`.

## BLG-10 — Blog post image management

`POST /api/posts/:id/images` requires the authenticated post author and accepts `multipart/form-data` (`files`) with JPG/PNG images up to 5 MB each via the shared GEN-08 `MediaUploadService`, allowing at most 5 total images per post and persisting `{ assetId, url }` on the post. `DELETE /api/posts/:id/images/:imageId` requires the authenticated post author, verifies the image belongs to that post, removes the stored asset through `MediaUploadService.removeForEntity`, and removes the reference from the post's `images` array.

## BLG-13 — Blog post itinerary attachments

`PATCH /api/posts/:id/itinerary` requires the authenticated post author (`Registered User`), validates `{ itineraryId }` against the existing `Itinerary` model (`ownerId === author.id`), and persists `itineraryId` on the blog post without duplicating itinerary content. Published post retrieval (`GET /api/posts/:id` and `GET /api/posts`) resolves and includes `itineraryId` and `itinerary` summary (`{ id, title, countries, startDate, numberOfDays, visibility }`) when the referenced itinerary exists and is `Public`, while safely returning `null` when the itinerary is `Private`, deleted, or invalid.
