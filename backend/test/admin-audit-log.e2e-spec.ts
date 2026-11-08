import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { Reflector } from '@nestjs/core';
import { AdminAuditLogController } from '../src/modules/admin/admin-audit-log.controller';
import { AdminAuditLogService } from '../src/modules/admin/admin-audit-log.service';
import { AccessTokenGuard } from '../src/modules/auth/access-token.guard';
import { AuthSessionService } from '../src/modules/auth/auth-session.service';
import { RoleGuard } from '../src/modules/authorization/role.guard';
import { UserRole } from '../src/modules/auth/schemas/user.schema';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';

describe('Administrative audit log endpoint (GEN-07)', () => {
  let app: INestApplication;
  const auditLogs = {
    list: jest.fn().mockResolvedValue({ auditLogs: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0, hasNextPage: false, hasPreviousPage: false } }),
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [AdminAuditLogController],
      providers: [
        { provide: AdminAuditLogService, useValue: auditLogs },
        { provide: AuthSessionService, useValue: { authenticateAccessToken: jest.fn(async (token: string) => ({
          id: `${token}-id`, name: 'Test User', email: 'test@example.com',
          role: token === 'administrator' ? UserRole.Administrator : UserRole.RegisteredUser,
          mustChangePassword: false,
        })) } },
        AccessTokenGuard,
        RoleGuard,
        Reflector,
      ],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
  });

  afterAll(() => app.close());

  it('allows administrators to read audit logs', async () => {
    await request(app.getHttpServer()).get('/api/admin/audit-logs?action=account_suspended').set('Cookie', 'access_token=administrator').expect(200);
    expect(auditLogs.list).toHaveBeenCalledWith(expect.objectContaining({ action: 'account_suspended', page: 1, limit: 20 }));
  });

  it('rejects non-administrators and guests', async () => {
    await request(app.getHttpServer()).get('/api/admin/audit-logs').expect(401);
    await request(app.getHttpServer()).get('/api/admin/audit-logs').set('Cookie', 'access_token=registered-user').expect(403);
  });

  it('rejects invalid audit filters', async () => {
    await request(app.getHttpServer()).get('/api/admin/audit-logs?action=not-an-action').set('Cookie', 'access_token=administrator').expect(400);
    expect(auditLogs.list).toHaveBeenCalledTimes(1);
  });
});
