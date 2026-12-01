# WAYORA Usability Review (`GEN-15`)

## Scope reviewed

Reviewed the integrated WAYORA user interface (`frontend/src`) and cross-module user journeys across:
1. **Platform Overview & Onboarding (`/`)**: Primary setup actions, module status indicators, and step-by-step principal user workflows.
2. **Flight Inspection & Recovery States (`/flights/[id]`)**: Flight detail presentation, local airport time-zone clarity, cabin/baggage/cancellation summaries, and loading/error/not-found recovery paths.
3. **Itinerary & Blog Cross-Module Workflows**: Creating and ordering itinerary days, managing Public/Private visibility, authoring Draft/Published blog posts, attaching images (`BLG-10`) and owned itineraries (`BLG-13`), and ranked search (`BLG-09`).
4. **Shared Design System Primitives (`src/components/ui/`)**: `Button`, `StatusBadge`, `EmptyState`, `Card`, and `Spinner`.

## Findings and implemented improvements

| Finding | Improvement Implemented |
| --- | --- |
| The overview showed two different health links, one of which pointed to `/api/health` on the Next.js frontend even though no such route exists. | Removed the broken proxy destination and made the health action point to the configured backend origin. |
| API documentation and health links were hard-coded to localhost, which breaks when the backend uses `NEXT_PUBLIC_API_URL` on another host. | Built both destinations dynamically from the configured `NEXT_PUBLIC_API_URL` origin. |
| The main page described a system configuration panel without explaining what to do next or how the principal user journeys connect across modules. | Renamed the panel and actions to plain-language labels (“API connection address”, “Read API documentation”, “Check API health”), added a “Principal user workflows” section (`Step 1` to `Step 3`) showing the next actions for Flights, Itineraries, and Blog Posts, and updated active module badges. |
| The overview previously repeated the same setup links in the header and main panel. | Removed duplicate header links so the primary panel presents the two setup actions without clutter. |
| `/flights/[id]` detail view (`FlightDetailsView`) and error boundary (`FlightDetailsError`) lacked a return navigation path, leaving users stranded compared to `FlightNotFound` (`not-found.tsx`). | Added a consistent `← Back to home` breadcrumb link on `FlightDetailsView` and a `Back to home` fallback link alongside `Try again` on `FlightDetailsError`. |
| `<Button />` and `<EmptyState />` omitted an explicit `type="button"` default, which in HTML defaults to `type="submit"` and can trigger unintended form submissions in multi-step forms. `<Button />` also lacked `aria-busy` during loading transitions. | Defaulted `<Button />` to `type="button"` (while preserving explicit `type="submit"` / `type="reset"`), added `aria-busy={isLoading}`, and set `type="button"` on `<EmptyState />` action buttons. |
| `<StatusBadge />` only mapped Flight/Booking/Account statuses and treated Blog (`Published`, `Draft`) and Itinerary (`Public`, `Private`) statuses as generic grey fallback states. | Extended `EntityStatus` and `StatusBadge` styling so `Published` and `Public` use emerald active styling, `Draft` uses amber in-progress styling, `Deactivated` uses red alert styling, and `Private` uses neutral styling across all modules. |

## Cross-module interaction consistency checklist

- **Primary actions**: Styled with primary high-contrast blue (`bg-blue-600`) and action-oriented verb labels (`Read API documentation`, `Check API health`, `Try again`, `Back to home`).
- **Destructive actions (`GEN-03`)**: Explicit confirmation required before deleting itinerary days (`{"confirm": true}`) or deactivating accounts, and soft deletion (`deletedAt`) used for blog posts to preserve comment/like integrity.
- **Validation & error feedback (`GEN-02`)**: Uniform field-level `{ message, error: [{ field, messages }] }` responses across Auth, Flights, Itineraries, and Blog endpoints.
- **Empty & recovery states (`GEN-04`)**: Empty search pages return valid empty collections (`items: [], total: 0`) and UI error/not-found states provide immediate retry or return navigation.
