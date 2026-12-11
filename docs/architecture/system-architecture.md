# WAYORA System Architecture

## 1. Overview
WAYORA is a unified web-based Travel Planning & Booking Platform designed and developed for Software Project I (Winter 2026). It integrates flight booking, hotel reservations, day-by-day itinerary planning, currency-converted budgeting, travel blogging, and administrator/moderator supervision.

## 2. Technology Stack & Architectural Pattern
WAYORA strictly follows the **Model-View-Controller (MVC)** architectural pattern:

- **Model (MongoDB Atlas & Mongoose / NestJS)**: MongoDB Atlas serves as the single persistent data store shared by all team members. Domain entities, Mongoose schemas, and data manipulation logic are encapsulated in NestJS services.
- **View (Next.js + React + TypeScript)**: Next.js with App Router delivers server-side rendered (SSR), incrementally regenerated (ISR), and client-side interactive user interfaces.
- **Controller (NestJS Controllers)**: NestJS controllers handle HTTP routing, validate incoming payloads via DTOs, invoke business services, enforce authorization guards, and format REST API responses.

```
+-------------------------------------------------------------+
|                      Next.js Frontend                       |
|   (Public Pages, Booking Flows, Itinerary Editor, Dashboards)  |
+-------------------------------------------------------------+
                              |
                     HTTPS / REST API (/api)
                              |
+-------------------------------------------------------------+
|                       NestJS Backend                        |
|  Controllers -> Validation Pipes -> Guards -> Services      |
+-------------------------------------------------------------+
          |                      |                   |
   MongoDB Atlas           Stripe Test Mode     FXRatesAPI
  (Shared Database)       (Card-free Payments) (Server-side rates)
```

## 3. High-Level Domain Modules & Responsibilities
The platform is organized into feature-based modules:

1. **Authentication, Accounts & Administration (Moscow)**
   - Registration, login, logout, password reset, account deactivation.
   - HttpOnly, Secure cookie-based JWT sessions (ACC-19).
   - Account lockout after 5 failed attempts (ACC-05).
   - Role-Based Access Control (RBAC) and ownership verification (ACC-11).
   - Admin oversight: user suspension, moderator creation, audit logs (GEN-07), and report resolution (GEN-10).

2. **Frontend Foundation & Integration (Sarah)**
   - Reusable design system, shared UI components, navigation, centralized API client.
   - Consistent loading, error, empty (GEN-04), and confirmation states (GEN-03).
   - Role-aware route guards and client integration support.

3. **Flight Management (Sokkary)**
   - Airline profile, predefined airports list (FLT-02), flight schedules in airport local times and stored in UTC (FLT-03, GEN-06).
   - Cabin category configuration (Economy, Premium Economy, Business, First) with seat counts, pricing, and baggage policies (FLT-04, FLT-08).
   - Cancellation tiers (FLT-09) and flight search/filtering (FLT-11, FLT-12, FLT-15).

4. **Flight Booking (Azzazy)**
   - Passenger details and baggage additions (FLT-19).
   - Booking lifecycle and atomic seat reservation hold (10-minute expiry) to prevent overbooking under concurrency (FLT-22).
   - Booking confirmation, e-ticket generation (FLT-23), retrieval (FLT-25), and policy-based cancellation (FLT-26).
   - Passenger manifest CSV export for airline moderators (FLT-29).

5. **Hotel Management (Abu Arab)**
   - Hotel profiles, room types, bed counts, max occupancy, and per-night pricing (HTL-01, HTL-03).
   - Non-overlapping bookable date ranges (HTL-04) and room date blocking/deactivation (HTL-06).
   - Cancellation tiers (HTL-10) and full-stay search across destination, dates, and guests (HTL-11, HTL-12, HTL-15).
   - Eligible guest reviews post check-out (HTL-23, HTL-24).

6. **Payments & Refunds (Mesbah)**
   - Stripe test-mode integration using PaymentIntents and Stripe Elements (PAY-01).
   - Provider policy display and timestamped acceptance recording prior to payment (PAY-02).
   - Server-side webhook verification of payment outcomes; bookings never confirmed client-side.
   - Automated refunds via Stripe Refunds API upon cancellation (PAY-03).
   - Single platform currency enforcement (PAY-04).

7. **Itinerary Planning & Budgeting (Maleeka)**
   - Itinerary CRUD, country selection, ordered days (up to 60 days) with automatic date derivation (ITN-01, ITN-05).
   - Consecutive same-city grouping (ITN-09), day reordering, and day deletion with date/budget recalculation (ITN-07, ITN-08).
   - Day activities, image attachments (GEN-08), day budgets (food, lodging, in-city transport, activities) and intercity transport entries (ITN-10, ITN-14, ITN-16).
   - FXRatesAPI integration cached daily for preferred currency conversion (ITN-18).
   - Public sharing, keyword search, and independent private cloning with attribution (ITN-20, ITN-21).
   - Reusable context-aware hotel and flight searches (ITN-25, ITN-26).

8. **Blog, Community & Moderation (Ritaj)**
   - Travel post creation (Draft / Published), markdown body, tags, and image attachments (BLG-01, BLG-08, BLG-10).
   - Published post browsing, tag filtering, full-text keyword search, and interaction score ranking (BLG-02, BLG-09).
   - Chronological comments and single-user likes (BLG-05, BLG-06, BLG-07).
   - Public author profile page (BLG-12).
   - Reporting inappropriate posts, comments, reviews, or itineraries (GEN-09).

## 4. Key Cross-Cutting Architecture
- **In-App Notifications (GEN-01)**: Triggered for booking confirmations, cancellations, refunds, schedule changes, and suspensions. Authenticated users can review the persisted inbox at `/notifications`, see their unread count in the site header, and mark individual notifications read.
- **Audit Logging (GEN-07)**: Administrative actions (account suspensions, content deletions, provider deactivations) recorded immutably.
- **Shared Media Storage (GEN-08)**: Server-side JPG/PNG validation (<= 5 MB, max 5 images per post/hotel/activity, 1 logo per airline).
- **Time Zones (GEN-06)**: Predefined IANA airport time zones; departures/arrivals entered locally and stored in UTC.

