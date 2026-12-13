# Backend Development Conventions — NestJS

## 1. Feature Module Structure
Every domain must be encapsulated inside a dedicated feature module under `backend/src/modules/<feature>/`:
```
backend/src/modules/<feature>/
├── <feature>.module.ts
├── <feature>.controller.ts
├── <feature>.service.ts
├── schemas/
│   └── <feature>.schema.ts
├── dto/
│   ├── create-<feature>.dto.ts
│   └── update-<feature>.dto.ts
└── <feature>.service.spec.ts
```

## 2. Controllers vs Services
- **Controllers**: Strictly handle HTTP routing, extract parameters/headers/cookies, invoke services, and define Swagger decorators. No database queries or business algorithms in controllers.
- **Services**: Contain all domain rules, calculations, concurrency guards, transactions, and Mongoose model operations.

## 3. Data Transfer Objects (DTOs) & Validation
- All request bodies and query parameters must be typed using classes decorated with `class-validator` and `class-transformer`.
- Global `ValidationPipe` is enabled with `whitelist: true`, `forbidNonWhitelisted: true`, and `transform: true`.
- Example DTO:
```typescript
import { IsString, IsNotEmpty, MinLength, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateItineraryDto {
  @ApiProperty({ description: 'Itinerary title', maxLength: 100 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  title: string;
}
```

## 4. Error Handling
- Never throw unhandled errors. Use built-in NestJS `HttpException` subclasses (`NotFoundException`, `BadRequestException`, `ForbiddenException`, `ConflictException`).
- The global `HttpExceptionFilter` formats all exceptions consistently:
```json
{
  "statusCode": 400,
  "timestamp": "2026-10-16T18:00:00.000Z",
  "path": "/api/...",
  "message": "Validation failed",
  "error": "Bad Request"
}
```

ValidationPipe failures use the shared field-level contract through `validationExceptionFactory`:
```json
{
  "statusCode": 400,
  "timestamp": "2026-10-16T18:00:00.000Z",
  "path": "/api/auth/register",
  "message": ["email must be an email", "password must be longer than or equal to 8 characters"],
  "error": [
    { "field": "email", "messages": ["email must be an email"] },
    { "field": "password", "messages": ["password must be longer than or equal to 8 characters"] }
  ]
}
```
The `error` array is reserved for field records; unexpected exceptions return a generic message and never include stack traces.

Business-rule validation exceptions may also include a top-level `field` path when a domain check identifies a specific submitted field. For example, a flight baggage limit response can identify `passengers.0.extraBags`; the exception filter preserves this path so clients can place the message beside the relevant input.

## 5. Security & Authorization
- **Authentication**: JWT tokens issued as `httpOnly`, `Secure`, `SameSite=Strict` cookies. Never return tokens in response bodies.
- **Roles**: Supported roles are `Guest`, `Registered User`, `Airline Moderator`, `Hotel Moderator`, `Administrator`.
- **Ownership Checks**: Every endpoint accessing a private resource (booking, private itinerary, comment) must verify that the requesting user's ID matches the resource's `ownerId` (ACC-11).
- **Moderator Assignment**: Airline/Hotel moderators must only perform mutations on their explicitly assigned airline or hotel.

## 6. Swagger / OpenAPI Documentation
- All endpoints must be annotated with `@ApiTags()`, `@ApiOperation()`, and appropriate `@ApiResponse()` decorators.
- Document both success responses (200, 201) and common error responses (400, 401, 403, 404, 409).
- Accessible at `/api/docs`.

