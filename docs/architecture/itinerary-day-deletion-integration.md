# Day deletion (ITN-07)

## Endpoint and confirmation

`DELETE /api/itineraries/:id/days/:dayId` requires the authenticated owner and JSON body `{ "confirm": true }`. It returns 200 with the updated enriched itinerary. Missing confirmation, false, null, numeric values and the string "true" return 400; unknown body fields are rejected. The service also checks boolean true so bypassing the HTTP DTO does not bypass confirmation. A frontend should show the selected day and consequences, then send this request only after approval. A boolean confirms API intent; it cannot prove a human saw a dialog or bind approval to an earlier snapshot.

Missing/non-owned itineraries and missing, malformed or wrong-itinerary day IDs return 404. No administrator bypass is granted. Missing/invalid authentication returns 401. If the day disappears after the ownership read but before the atomic write, the request returns 409 and must be reloaded/reconfirmed. Repeating a completed deletion returns 404 rather than deleting the next numbered day.

## Persistence and derivation

The implementation reuses ITN-05 embedded days and the existing atomic writeDays pipeline. The update filter includes itinerary ID, authenticated owner ID and stable day ID. It filters out exactly that day, preserving survivor IDs, order and content, and updates numberOfDays and distinct cityIds in the same atomic document operation. There is no separate save that could overwrite another concurrent day change.

Day numbers and dates are not stored independently: deriveItineraryDays assigns contiguous one-based ordinals and UTC dates from the current startDate. Deleting a day therefore closes numbering/date gaps on subsequent reads and in the mutation response. Deleting the only day yields empty days/cityIds/cities and count zero; adding another day starts again at 1. Existing title, countries, startDate, owner and visibility are retained.

## ITN-14 dependency — explicitly incomplete

Repository inspection at origin/develop 6108882 found no budget-entry, activity-cost or intercity-transport model/service, and no external day references in production code. [ITN-14 (#65)](https://github.com/MoscowAbdelaal/WAYORA/issues/65) remains a separate dependency. This change does not create competing budget fields, claim zero totals, simulate recalculation, or mark budget consistency as tested.

Before ITN-14 integration is considered complete, its owner must connect day deletion to removal/invalidation of day-linked budget entries and activity/transport references, and recompute category/day/itinerary totals using that module's currency rules. If such records are embedded, keep removal and cache refresh atomic in the same document. If they live in separate collections, use a transaction or another explicitly designed consistency mechanism; do not perform an unprotected after-delete callback that can leave partial results. Budget totals and external reference cleanup require real integration tests at that time.

Currently there are no such related records to orphan. Existing survivor day IDs remain stable for future references. This feature is ready for testing of deletion/structure/access only; the complete budget-related Definition of Done remains pending ITN-14.

## Verification and scope

Tests use isolated temporary MongoDB and real schemas/services for persistence and concurrent deletion, with separate HTTP tests for guards, validation and response status. No existing Atlas or development data is touched. See docs/testing/itn07-testing-report.md and docs/testing/itn07-swagger.md.
