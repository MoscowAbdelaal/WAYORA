# Itinerary visibility (ITN-20)

The existing owner-only `PATCH /api/itineraries/:id` accepts `{ "visibility": "Public" }` or `{ "visibility": "Private" }`, optionally alongside other supported itinerary edits. Values are case-sensitive; null, numbers, arrays and unsupported strings return 400. The creation DTO does not accept visibility, so new documents retain the schema's Private default. Changing visibility preserves the document and all other data; only visibility and the normal updatedAt timestamp change for a visibility-only request.

Authentication, forced-password-change restrictions and the shared ownership policy remain on management endpoints. All account roles may manage only their own itinerary; being able to view a Public itinerary grants no edit/delete permissions and no administrator bypass. Non-owners receive 404, absent/invalid authentication receives 401.

## Shared read endpoints

- `GET /api/itineraries/public/search?page=1&limit=10`: unauthenticated Public-only browsing. Default page size 10, maximum 50, newest update first with _id tie-break. Returns items/total/page/limit/totalPages; empty results return items [], total 0, totalPages 0. Personal owner lists remain separate and owner-scoped.
- `GET /api/itineraries/public/:id`: unauthenticated read-only Public detail; missing, Private, deleted, missing-author or deactivated-author records return 404. Malformed IDs return 404.

Every request queries current visibility directly from MongoDB. Search uses the same visibility/author filtering for both rows and total in an aggregation facet. There is no application cache or search index to invalidate. Public responses set Cache-Control: no-store; subsequent requests after a completed change to Private cannot retrieve that itinerary through either public endpoint. Already delivered content cannot be revoked from a viewer's possession.

Deletion currently removes the itinerary document physically; deleted records therefore cannot appear in queries. Public reads also enforce the existing ACC-12 requirement to hide content belonging to deactivated authors, joining the canonical users collection and failing closed if the author is missing. The author response allows only _id/name, never email, password hash or session fields. The itinerary response uses an explicit public field allowlist and resolves country/city display names through existing canonical reference lookup.

This implements the public-discovery/viewing foundation required for ITN-20. Advanced keyword/duration/country/city search and cloning remain ITN-21 work. This branch is based on ITN-03; it does not import or alter the separate ITN-05 implementation.

## Tests and manual acceptance

Unit tests check visibility DTO validation under production implicit-conversion settings and the Private schema default. HTTP tests use the actual controller, guards, service, schema and isolated MongoDB persistence; only session authentication is stubbed. They cover visibility transitions, public access, owner-only editing/deletion for all roles, invalid visibility, hard deletion, deactivated authors, pagination and data preservation. Test fixtures never use Atlas or existing development data.

Swagger checklist: docs/testing/itinerary-visibility-swagger.md. Run focused tests and the existing ITN-01/03 authorization regressions before requesting a commit. Commit/push/PR/merge require the user's authorization.
