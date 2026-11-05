# ADR 001: Technology Stack and System Architecture

## Status
Accepted

## Context
WAYORA is a full-stack Travel Planning and Booking Platform developed for Software Project I (Winter 2026) by an eight-member engineering team. The system requires high consistency across flight bookings, hotel reservations, multi-currency trip planning, and community blogging.

## Decisions

### 1. Unified Single Application Architecture
- **Decision**: Build one unified Next.js frontend, one NestJS backend, and one shared MongoDB Atlas database.
- **Rationale**: Prevents eight disconnected codebases. Enforces single source of truth for user models, bookings, and payments.

### 2. Cookie-Based Authentication (ACC-19)
- **Decision**: Issue JWT access and refresh tokens exclusively as `httpOnly`, `Secure`, `SameSite=Strict` cookies.
- **Rationale**: Tokens stored in `localStorage` or `sessionStorage` are vulnerable to Cross-Site Scripting (XSS). HttpOnly cookies guarantee that scripts cannot read tokens.

### 3. Payment Verification via Stripe Test Mode (PAY-01, PAY-03)
- **Decision**: Integrate Stripe Elements and PaymentIntents directly between client and Stripe, and confirm bookings only after server-side webhook verification.
- **Rationale**: Protects PCI compliance (card data never touches our backend) and prevents client-side payment tampering.

### 4. Single Platform Currency (PAY-04) with Backend FXRatesAPI (ITN-18)
- **Decision**: All flight and hotel bookings, pricing, and payments are stored and transacted in a single platform currency. Multi-currency conversions apply exclusively to user itinerary budget displays using backend-cached FXRatesAPI rates.
- **Rationale**: Eliminates exchange rate drift and financial reconciliation bugs during booking holds and refunds.

### 5. Atomic Concurrency Control for Inventory (FLT-22, HTL-18)
- **Decision**: Use MongoDB atomic queries (`$inc`, `$gte` conditions) and 10-minute temporary holds for seat and room reservations.
- **Rationale**: Prevents double bookings and race conditions when multiple users book the last seat or room concurrently.

