# BLG-13: attach an itinerary to a blog post

## Setup

Sign in as a Registered User who owns at least one itinerary and can create a blog post. Use a test itinerary; its visibility may be Private or Public. The form displays only itineraries owned by the signed-in author.

## Manual browser steps

1. Open **Write a Travel Blog Post** and wait for the **Attach an itinerary (optional)** picker to appear.
2. Choose one of your itineraries, enter a title and story, then save the post as a draft.
3. Open **My Posts**, edit the new draft, and confirm its itinerary remains selected. Use **Attach now** or **Save changes** to persist the association.
4. Publish a post attached to a Public itinerary. Open the published post and confirm its itinerary summary shows the title, duration, start date, and country.
5. Attach a Private itinerary to a published post and confirm public post details do not show a private itinerary summary. Backend public-read projection remains authoritative.
6. Sign in as a different Registered User, open post authoring, and verify the first user's itinerary is not available in the picker.
7. For direct endpoint authorization checks, use the existing BLG-13 service/controller tests; do not edit ownership fields or insert itinerary IDs into production records.

## Automated evidence

Backend coverage in `backend/src/modules/blog/blog.service.spec.ts` verifies author and itinerary ownership, invalid identifiers, persistence of the reference, public itinerary projection, and safe handling of Private/missing/hidden references. Frontend tests cover selecting an owned itinerary during draft creation, using **Attach now** while editing, and rendering the Public summary on a published post. GitHub Actions must pass before merging. Owner-run browser verification remains separate.
