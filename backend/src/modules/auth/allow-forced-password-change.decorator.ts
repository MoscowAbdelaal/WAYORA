import { SetMetadata } from '@nestjs/common';

export const ALLOW_FORCED_PASSWORD_CHANGE = 'auth:allow-forced-password-change';

/** Mark the only route a temporary-password session may use before replacing its password. */
export const AllowForcedPasswordChange = () =>
  SetMetadata(ALLOW_FORCED_PASSWORD_CHANGE, true);
