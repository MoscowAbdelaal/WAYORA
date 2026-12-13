# GEN-09 content reporting UI

The existing `/api/reports` service accepts reports for posts, comments, hotel reviews, and public itineraries. The UI now exposes the two missing targets:

- Hotel detail pages provide a **Report review** action for each displayed review. The submitted target ID is that review's ID.
- Public itinerary detail pages provide a **Report itinerary** action for the itinerary being viewed.

Both actions use the shared report form and existing `POST /api/reports` API. Only registered users can submit. Guests receive a sign-in link that preserves the public content route using the frontend's safe `next` route validation; administrator and moderator accounts do not see the action. Reportability validation and the unique one-report-per-item constraint remain backend enforced.

Automated frontend tests cover target IDs, role visibility, guest return links, successful submission, and duplicate handling through the shared form. Backend `reports.service.spec.ts` covers all supported target types, role/target validation, duplicate prevention, and controller behavior. Manual browser cases QA-1434 and QA-1435 remain Not Run.
