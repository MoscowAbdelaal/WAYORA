# API Conventions — REST & HTTP Contracts

## 1. Base URL & Route Prefix
All backend REST routes are mounted under the `/api` prefix:
`http://localhost:4000/api/<resource>`

Swagger documentation is available at:
`http://localhost:4000/api/docs`

## 2. HTTP Methods Semantics
- `GET`: Safe, idempotent resource retrieval.
- `POST`: Resource creation, non-idempotent actions (e.g. holds, payments, cancellations).
- `PUT`: Complete resource replacement or idempotent configuration replacement (e.g. policies).
- `PATCH`: Partial resource updates (e.g. profile update, post edit).
- `DELETE`: Resource removal or deactivation.

## 3. Pagination, Filtering & Sorting (GEN-05)
Every list endpoint longer than 10 items must be paginated with a default page size of 10.

### Query Parameters:
- `page`: 1-based page number (default: `1`)
- `limit`: Items per page (default: `10`, max: `50`)
- `sort`: Field to sort by (e.g. `price`, `duration`, `departureDate`)
- `order`: `asc` or `desc` (default: `asc`)

### Standard Paginated Response Shape:
```json
{
  "items": [],
  "total": 42,
  "page": 1,
  "limit": 10,
  "totalPages": 5
}
```

## 4. Standard Error Response Shape
All error responses from the backend follow a deterministic JSON format:
```json
{
  "statusCode": 400,
  "timestamp": "2026-10-16T18:00:00.000Z",
  "path": "/api/flights/search",
  "message": "minPrice cannot exceed maxPrice",
  "error": "Bad Request"
}
```

## 5. Security & Cookie Conventions (ACC-19)
- Authentication is handled exclusively through `httpOnly`, `Secure`, `SameSite=Strict` cookies.
- No bearer tokens in headers and no tokens stored in client `localStorage` or `sessionStorage`.
- Frontend checks authentication state by calling `GET /api/auth/me`.

