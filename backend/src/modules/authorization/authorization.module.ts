import { Global, Module } from '@nestjs/common';
import { ResourceAccessPolicy } from './resource-access.policy';
import { RoleGuard } from './role.guard';

@Global()
@Module({
  providers: [RoleGuard, ResourceAccessPolicy],
  exports: [RoleGuard, ResourceAccessPolicy],
})
export class AuthorizationModule {}
