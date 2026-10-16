# Frontend Development Conventions — Next.js

## 1. Directory Structure
```
frontend/src/
├── app/                  # Next.js App Router pages and layouts
├── components/
│   ├── ui/               # Generic design system primitives (button, card, spinner, etc.)
│   └── shared/           # Cross-feature shared widgets (navbar, footer, notifications)
├── features/             # Domain-specific components (flights/, hotels/, itineraries/, blog/)
├── lib/
│   ├── api/              # Centralized apiClient and endpoint wrappers
│   ├── config/           # Environment and global configuration
│   └── utils/            # Helper utilities (formatting, dates, currency)
├── hooks/                # Custom React hooks
└── types/                # Shared TypeScript interface definitions
```

## 2. Next.js Rendering Strategies
As mandated by the official project description, different pages require different rendering strategies:

| Page / Feature | Rendering Strategy | Rationale |
| :--- | :--- | :--- |
| **Published Blog Post** | ISR / Static Rendering | Fast static delivery with background revalidation |
| **Blog Listing / Search** | Dynamic SSR | Real-time tag/keyword filtering and ranking |
| **Public Author Page** | ISR / Static Rendering | Publicly browsable static content |
| **Blog Editor / Drafts** | Dynamic SSR + Client Components | Interactive rich editing and auto-saving |
| **Likes & Comments** | Client Components | Real-time interactive actions |
| **Public Itinerary Detail** | ISR / Static Rendering | Public itinerary showcase |
| **Public Itinerary Search** | Dynamic SSR | Parameter-driven duration/country filters |
| **Private Itinerary Detail** | Dynamic SSR | Authenticated owner-specific view |
| **Itinerary Editor** | Dynamic SSR + Client Components | Drag-and-drop days, inline activity edits |
| **User Booking Pages** | Dynamic SSR | Real-time seat hold status, Stripe Elements |
| **Flight / Hotel Search** | Dynamic SSR | Live inventory and date availability checks |
| **Admin / Moderator Dashboards** | Dynamic SSR | Real-time moderation tables and metrics |

## 3. Centralized API Client
- Always use `apiClient` from `src/lib/api/client.ts`.
- Never make unconfigured raw `fetch()` calls or hardcode `http://localhost:4000`.
- The client automatically attaches `credentials: 'include'` for secure cookie handling and parses uniform error payloads.

```typescript
import { apiClient } from '@/lib/api/client';
import { PaginatedResponse } from '@/types/api';

// Example usage
const flights = await apiClient.get<PaginatedResponse<Flight>>('/flights/search', {
  origin: 'CAI',
  destination: 'DXB',
  departureDate: '2026-12-01',
});
```

## 4. UI Patterns & States
- **Loading States**: Display skeleton screens or `<Spinner />` during asynchronous transitions.
- **Empty States (GEN-04)**: Use `<EmptyState />` when lists or searches return zero records.
- **Destructive Actions (GEN-03)**: Always trigger a modal confirmation before deletions or cancellations.
- **Validation Messages (GEN-02)**: Render inline, field-level validation errors directly below form inputs.

