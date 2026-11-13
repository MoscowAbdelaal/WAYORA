# BLG-02 — Published post browsing and details

`GET /api/posts?page=1&limit=20&tag=cairo` is public and returns a paginated `items` array with `total`, `page`, `limit`, and `totalPages`. Only Published, non-deleted posts are included. `tag` is optional, limited to 1–30 characters, and matches an exact tag case-insensitively. Invalid pagination or tag values return `400`; an empty result returns an empty `items` array.

`GET /api/posts/:id` returns one Published, non-deleted post with its author ID, createdAt date, body, tags, images, like/comment counters, and comments array. Drafts, deleted posts, invalid IDs, and missing posts return `404`. The current repository has no comment model/service yet; comments therefore return as an empty array until BLG-05 is implemented.
