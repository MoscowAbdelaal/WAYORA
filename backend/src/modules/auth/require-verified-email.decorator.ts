import { applyDecorators, UseGuards } from '@nestjs/common';
import { AccessTokenGuard } from './access-token.guard';
import { EmailVerifiedGuard } from './email-verified.guard';

/**
 * Apply to authenticated booking-creation/payment-confirmation endpoints.
 * It intentionally includes AccessTokenGuard so it is safe to use on its own.
 */
export function RequireVerifiedEmail() {
  return applyDecorators(UseGuards(AccessTokenGuard, EmailVerifiedGuard));
}
