# WAYORA Usability Review — 2026-11-09

## Scope reviewed

The supplied frontend currently exposes only the project overview at `/`. No blog editor, sign-in form, booking flow, itinerary workflow, or module-specific navigation is present in this checkout, so those journeys cannot yet be evaluated or changed here.

## Findings and changes

| Finding | Change |
| --- | --- |
| The overview showed two different health links, one of which pointed to `/api/health` on the Next.js frontend even though no such route exists. | Removed the broken proxy destination and made the health action point to the configured backend origin. |
| API documentation and health links were hard-coded to localhost, which breaks when the backend uses `NEXT_PUBLIC_API_URL` on another host. | Build both destinations from the configured API URL. |
| The main page described a system configuration panel but its actions did not say what to do next. | Renamed the panel and actions to plain-language labels: “API connection address”, “Read API documentation”, and “Check API health”. |
| The overview previously repeated the same setup links in the header and main panel. | Removed the duplicate header links; the main panel presents the two primary setup actions. |

## Remaining review work

Review and test the blog authoring, authentication, booking, hotel, and itinerary journeys when their frontend pages are available. Coordinate module-specific fixes with their owners as those workflows enter the integrated application.
