# GEN-02 Field-Level Validation Audit

**Requirement:** The system shall show field-level validation messages on all forms.
**Audit base:** Local `develop` at `6fa22fe` (2026-12-12).
**Scope:** All 30 application TSX files containing a form. The UI component test file containing sample form markup is excluded.

## Coverage inventory

| Form source | Field feedback evidence |
| --- | --- |
| `frontend/src/app/account/change-password/page.tsx` | `currentPassword` and `newPassword` use shared parsed API field errors. |
| `frontend/src/app/account/page.tsx` | Profile fields use shared parsed API field errors. |
| `frontend/src/app/login/page.tsx` | Email and password errors are rendered inline from the auth error contract. |
| `frontend/src/app/register/page.tsx` | Registration fields and consent use inline field errors. |
| `frontend/src/features/blog/blog-feed-view.tsx` | Search and tag query errors map to their filter controls. |
| `frontend/src/features/blog/blog-post-form.tsx` | Title, body, tags, visibility, image selection, and itinerary attachment errors map to their controls. |
| `frontend/src/features/blog/post-comments-section.tsx` | Create/edit comment content errors map to the comment textarea. |
| `frontend/src/features/blog/report-content-panel.tsx` | Report reason errors map to the reason control. |
| `frontend/src/features/bookings/passenger-details.tsx` | Passenger input errors map to indexed passenger controls. |
| `frontend/src/features/bookings/payment-checkout.tsx` | Stripe `PaymentElement` renders card-field validation in its hosted input UI; the page also exposes Stripe validation feedback. |
| `frontend/src/features/dashboard/admin-booking-analytics.tsx` | UTC date range errors map to the date controls. |
| `frontend/src/features/dashboard/admin-records.tsx` | Filter validation flows through the dashboard field-error context. |
| `frontend/src/features/dashboard/provider-records.tsx` | Required assigned-flight selection error maps to its combobox. |
| `frontend/src/features/dashboard/shared.tsx` | Administrative action fields receive structured validation errors through `ValidationContext`. |
| `frontend/src/features/flights/flight-search-form.tsx` | Search criteria and backend field errors map to search controls. |
| `frontend/src/features/flights/manage/airline-policies.tsx` | Policy fields map client and server validation errors. |
| `frontend/src/features/flights/manage/cabin-editor.tsx` | Cabin, fare, and nested cabin errors map to the relevant controls. |
| `frontend/src/features/flights/manage/create-flight-form.tsx` | Flight input errors map from client and server validation. |
| `frontend/src/features/flights/manage/schedule-editor.tsx` | Schedule errors map to their matching inputs. |
| `frontend/src/features/flights/search-refinements.tsx` | Search refinement errors map to filter controls. |
| `frontend/src/features/hotels/hotel-details-view.tsx` | Availability date errors map to check-in and check-out controls. |
| `frontend/src/features/hotels/hotel-manager.tsx` | Hotel profile, room, policy, period, and status errors map to their controls. |
| `frontend/src/features/hotels/hotel-search-view.tsx` | Stay, guest, room, price, and destination errors map to inputs or the labelled destination group. |
| `frontend/src/features/hotels/reservation-records.tsx` | Review and review-edit rating/text errors map inline. |
| `frontend/src/features/hotels/reserve-hotel.tsx` | Stay dates, room assignment, guests, and child ages map to the matching controls. |
| `frontend/src/features/itineraries/itinerary-create-view.tsx` | Title, date, and country errors use the shared error parser and display inline. |
| `frontend/src/features/itineraries/itinerary-editor-view.tsx` | Trip details, day, activity, budget, transport, image upload, and hotel-search controls show field errors. |
| `frontend/src/features/itineraries/itinerary-flight-search-panel.tsx` | Airport, date, and passenger errors map to search controls. |
| `frontend/src/features/itineraries/itinerary-hotel-search-panel.tsx` | City-group, guest, and room errors map to search controls. |
| `frontend/src/features/itineraries/public-itineraries-view.tsx` | Keyword, country, city, and duration errors map to discovery filters. |

## Shared contract and tests

- `frontend/src/lib/api/field-errors.ts` parses the current `errors[]` contract and supported legacy field-error shapes. Its unit tests cover those response forms.
- The parser is reused in dashboard validation, account/auth forms, comments/reports, hotel flows, itinerary creation/editor/search, and blog post submission.
- Regression tests cover multi-field passenger mapping, comment/report errors, dashboard filters and selections, hotel detail/manager/reservation errors, itinerary editor/create errors, and the shared parser.
- Stripe controls its card input internals. The application cannot attach React `aria-describedby` attributes inside Stripe's isolated payment element; Stripe's own element supplies inline field validation, with a page-level accessible summary for validation failures.

## Revalidation

- Current source inventory: 30 application form TSX files, plus one test fixture with form markup. All 30 application form files listed above were rechecked on current `develop`.
- Focused frontend regressions: 7 files passed, 59 tests passed. Coverage included the shared field-error parser, dashboard validation, passenger fields, blog comments, hotel detail validation, itinerary creation, and itinerary editor validation.
- Frontend lint: `npm run lint` passed.
- Frontend production build: `npm run build -- --webpack` passed, including TypeScript validation.
- Backend validation utility: `npm test -- --runInBand src/common/validation/validation-error.util.spec.ts` passed (1 suite, 2 tests).
- Backend lint: `npm run lint` passed.
- Backend build: `npm run build` passed.

The full frontend suite was also run: 82 files and 556 tests passed, with one failure in the unrelated itinerary activity-image upload test (`itinerary-editor-view.test.tsx`). The focused itinerary editor suite passed on rerun (7 files/59 tests total), and the upload test passed when run alone. This appears transient and does not indicate a GEN-02 field-validation regression, but is recorded rather than hidden.

## Remaining limitation

The payment-card inputs are rendered by Stripe's `PaymentElement`, so WAYORA cannot control its internal field markup. The provider renders its field validation in-place; WAYORA retains an accessible form-level message for payment validation responses.
