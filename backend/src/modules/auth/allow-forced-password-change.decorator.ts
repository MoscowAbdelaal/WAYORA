import { SetMetadata } from '@nestjs/common';

export const ALLOW_FORCED_PASSWORD_CHANGE = 'auth:allow-forced-password-change';

/** Mark a limited identity or password-change route a temporary-password session may use. */
export const AllowForcedPasswordChange = () =>
  SetMetadata(ALLOW_FORCED_PASSWORD_CHANGE, true);
