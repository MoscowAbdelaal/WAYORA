# ITN-01 Itinerary Lifecycle Audit

## Requirement

Registered users can create an itinerary with a title up to 100 characters, one or more predefined countries, and a start date; edit those fields; and delete after confirmation. New itineraries are private. Deleted itineraries disappear from public search, while existing clones remain independent.

## Findings and implementation

- Title and date are required and validated by the DTO; title length is capped at 100 characters and the schema trims titles and defaults visibility to Private.
- Create and update now check every country code against the canonical seeded country collection. Unknown codes are rejected before a write. A missing country reference model returns service unavailable rather than accepting unchecked input.
- Editing and deleting require ownership. The itinerary editor asks for confirmation before deletion.
- Public search filters out deleted records. Cloning creates a separate itinerary with independent IDs and copied snapshot data, so removing the source does not alter existing clones.

## Verification

- `src/itineraries/itineraries.service.spec.ts`: 8/8 passed, including rejection of unknown countries on create and update.
- `test/itineraries.e2e-spec.ts`: 54/54 passed.
- `src/itineraries/public-itinerary-discovery.integration.spec.ts`: 34/34 passed, including deleted-source visibility and independent clones.
- Backend lint and build passed.

## Outcome

ITN-01 is implemented and verified. No known requirement gap remains.
