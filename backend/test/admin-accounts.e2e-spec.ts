import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Reflector } from '@nestjs/core';
import request from 'supertest';
import { App } from 'supertest/types';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { validationExceptionFactory } from '../src/common/validation/validation-error.util';
import { AdminAccountsController } from '../src/modules/admin/admin-accounts.controller';
import { AdminAccountsService } from '../src/modules/admin/admin-accounts.service';
import { ListAccountsQueryDto } from '../src/modules/admin/dto/list-accounts-query.dto';
import { AccessTokenGuard } from '../src/modules/auth/access-token.guard';
import { AuthSessionService } from '../src/modules/auth/auth-session.service';
import { AccountStatus, UserRole } from '../src/modules/auth/schemas/user.schema';
import { RoleGuard } from '../src/modules/authorization/role.guard';

describe('Admin account listing (e2e)', () => {
  let app: INestApplication<App>;
  let authSessions: { authenticateAccessToken: jest.Mock };
  let accounts: { listAccounts: jest.Mock; suspendAccount: jest.Mock; reactivateAccount: jest.Mock };

  beforeEach(async () => {
    authSessions = {
      authenticateAccessToken: jest.fn(async (token: string) => ({
        id: `${token}-id`,
        name: 'Test User',
        email: 'test@example.com',
        role: roleForToken(token),
      })),
    };
    accounts = {
      listAccounts: jest.fn(async (query: ListAccountsQueryDto) => ({
        accounts: [{
          name: 'Amina Hassan',
          email: 'amina@example.com',
          role: UserRole.RegisteredUser,
          status: AccountStatus.Active,
          registrationDate: '2026-10-16T10:30:00.000Z',
        }],
        pagination: {
          page: query.page,
          limit: query.limit,
          total: 1,
          totalPages: 1,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      })),
      suspendAccount: jest.fn(async (id: string) => ({ id, status: AccountStatus.Suspended })),
      reactivateAccount: jest.fn(async (id: string) => ({ id, status: AccountStatus.Active })),
    };
    const fixture = await Test.createTestingModule({
      controllers: [AdminAccountsController],
      providers: [
        { provide: AuthSessionService, useValue: authSessions },
        { provide: AdminAccountsService, useValue: accounts },
        AccessTokenGuard,
        RoleGuard,
        Reflector,
      ],
    }).compile();
    app = fixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
      transformOptions: { enableImplicitConversion: true },
      exceptionFactory: validationExceptionFactory,
    }));
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
  });

  it('requires an authenticated administrator', async () => {
    await request(app.getHttpServer()).get('/api/admin/accounts').expect(401);
    for (const token of ['registered-user', 'hotel-moderator', 'airline-moderator']) {
      await request(app.getHttpServer())
        .get('/api/admin/accounts')
        .set('Cookie', `access_token=${token}`)
        .expect(403);
    }
    expect(accounts.listAccounts).not.toHaveBeenCalled();
  });

  it('allows an administrator and returns the documented safe account fields', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/admin/accounts?search=amina&role=Registered%20User&status=Active&page=2&limit=5')
      .set('Cookie', 'access_token=administrator')
      .expect(200);

    expect(accounts.listAccounts).toHaveBeenCalledWith(expect.objectContaining({
      search: 'amina',
      role: UserRole.RegisteredUser,
      status: AccountStatus.Active,
      page: 2,
      limit: 5,
    }));
    expect(response.body).toEqual({
      accounts: [{
        name: 'Amina Hassan',
        email: 'amina@example.com',
        role: UserRole.RegisteredUser,
        status: AccountStatus.Active,
        registrationDate: '2026-10-16T10:30:00.000Z',
      }],
      pagination: {
        page: 2,
        limit: 5,
        total: 1,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    });
    expect(JSON.stringify(response.body)).not.toMatch(/passwordHash|token|temporaryPassword/);
  });

  it('returns a successful empty page with pagination metadata for an administrator', async () => {
    const emptyPage = {
      accounts: [],
      pagination: {
        page: 1,
        limit: 10,
        total: 0,
        totalPages: 0,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    };
    accounts.listAccounts.mockResolvedValueOnce(emptyPage);

    await request(app.getHttpServer())
      .get('/api/admin/accounts?search=missing@example.com')
      .set('Cookie', 'access_token=administrator')
      .expect(200, emptyPage);
  });

  it('rejects invalid filters and out-of-range pagination', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/admin/accounts?role=Guest&status=Deleted&page=0&limit=101')
      .set('Cookie', 'access_token=administrator')
      .expect(400);

    expect(response.body.message).toEqual(expect.arrayContaining([
      expect.stringContaining('role'),
      expect.stringContaining('status'),
      expect.stringContaining('page'),
      expect.stringContaining('limit'),
    ]));
    expect(accounts.listAccounts).not.toHaveBeenCalled();
  });

  it('restricts account suspension and reactivation to administrators', async () => {
    await request(app.getHttpServer()).patch('/api/admin/accounts/6712f8a64ed426807929a123/suspend').expect(401);
    for (const token of ['registered-user', 'hotel-moderator', 'airline-moderator']) {
      await request(app.getHttpServer())
        .patch('/api/admin/accounts/6712f8a64ed426807929a123/reactivate')
        .set('Cookie', `access_token=${token}`)
        .expect(403);
    }
    expect(accounts.suspendAccount).not.toHaveBeenCalled();
    expect(accounts.reactivateAccount).not.toHaveBeenCalled();
  });

  it('lets administrators suspend and reactivate an account', async () => {
    const id = '6712f8a64ed426807929a123';
    await request(app.getHttpServer())
      .patch(`/api/admin/accounts/${id}/suspend`)
      .set('Cookie', 'access_token=administrator')
      .expect(200, { id, status: AccountStatus.Suspended });
    await request(app.getHttpServer())
      .patch(`/api/admin/accounts/${id}/reactivate`)
      .set('Cookie', 'access_token=administrator')
      .expect(200, { id, status: AccountStatus.Active });
    expect(accounts.suspendAccount).toHaveBeenCalledWith(id, 'administrator-id');
    expect(accounts.reactivateAccount).toHaveBeenCalledWith(id, 'administrator-id');
  });

  afterEach(async () => app.close());
});

function roleForToken(token: string): UserRole {
  switch (token) {
    case 'administrator':
      return UserRole.Administrator;
    case 'hotel-moderator':
      return UserRole.HotelModerator;
    case 'airline-moderator':
      return UserRole.AirlineModerator;
    default:
      return UserRole.RegisteredUser;
  }
}
