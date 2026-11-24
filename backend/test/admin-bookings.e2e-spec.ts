import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Reflector } from '@nestjs/core';
import request from 'supertest';
import { App } from 'supertest/types';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { AdminBookingsController } from '../src/modules/admin/admin-bookings.controller';
import { AdminBookingsService } from '../src/modules/admin/admin-bookings.service';
import { AdminBookingType } from '../src/modules/admin/booking-read-repository';
import { ListAdminBookingsQueryDto } from '../src/modules/admin/dto/list-admin-bookings-query.dto';
import { AccessTokenGuard } from '../src/modules/auth/access-token.guard';
import { AuthSessionService } from '../src/modules/auth/auth-session.service';
import { UserRole } from '../src/modules/auth/schemas/user.schema';
import { RoleGuard } from '../src/modules/authorization/role.guard';

describe('Admin booking list (e2e)', () => {
  let app: INestApplication<App>;
  let authSessions: { authenticateAccessToken: jest.Mock };
  let bookings: { listBookings: jest.Mock };

  beforeEach(async () => {
    authSessions = {
      authenticateAccessToken: jest.fn(async (token: string) => ({
        id: `${token}-id`,
        name: 'Test User',
        email: 'test@example.com',
        role: roleForToken(token),
      })),
    };
    bookings = {
      listBookings: jest.fn(async (query: ListAdminBookingsQueryDto) => ({
        bookings: [{
          bookingType: query.bookingType ?? AdminBookingType.Flight,
          bookingReference: 'WAY-ABC123',
          user: { id: 'user-1', name: 'Amina Hassan' },
          provider: { id: 'provider-1', name: 'Example Provider' },
          dates: {
            startDate: '2026-12-01T08:00:00.000Z',
            endDate: '2026-12-01T12:00:00.000Z',
          },
          amount: { value: 450, currency: 'USD' },
          status: 'Confirmed',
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
    };
    const fixture = await Test.createTestingModule({
      controllers: [AdminBookingsController],
      providers: [
        { provide: AuthSessionService, useValue: authSessions },
        { provide: AdminBookingsService, useValue: bookings },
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
    }));
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
  });

  it('rejects guests and non-admin roles before reading bookings', async () => {
    await request(app.getHttpServer()).get('/api/admin/bookings').expect(401);
    for (const token of ['registered-user', 'hotel-moderator', 'airline-moderator']) {
      await request(app.getHttpServer())
        .get('/api/admin/bookings')
        .set('Cookie', `access_token=${token}`)
        .expect(403);
    }
    expect(bookings.listBookings).not.toHaveBeenCalled();
  });

  it('allows administrators to read a filtered booking list', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/admin/bookings?bookingType=hotel&status=Confirmed&dateFrom=2026-12-01T00:00:00.000Z&page=1&limit=10')
      .set('Cookie', 'access_token=administrator')
      .expect(200);

    expect(bookings.listBookings).toHaveBeenCalledWith(expect.objectContaining({
      bookingType: AdminBookingType.Hotel,
      status: 'Confirmed',
      dateFrom: '2026-12-01T00:00:00.000Z',
      page: 1,
      limit: 10,
    }));
    expect(response.body.bookings[0]).toEqual(expect.objectContaining({
      bookingType: AdminBookingType.Hotel,
      bookingReference: 'WAY-ABC123',
      user: { id: 'user-1', name: 'Amina Hassan' },
      provider: { id: 'provider-1', name: 'Example Provider' },
      status: 'Confirmed',
    }));
  });

  it('returns an empty successful page with pagination metadata for an administrator', async () => {
    const emptyPage = {
      bookings: [],
      pagination: {
        page: 1,
        limit: 10,
        total: 0,
        totalPages: 0,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    };
    bookings.listBookings.mockResolvedValueOnce(emptyPage);

    await request(app.getHttpServer())
      .get('/api/admin/bookings?status=NotFound')
      .set('Cookie', 'access_token=administrator')
      .expect(200, emptyPage);
  });

  it('exposes no write routes for bookings', async () => {
    await request(app.getHttpServer())
      .post('/api/admin/bookings')
      .set('Cookie', 'access_token=administrator')
      .expect(404);
    await request(app.getHttpServer())
      .delete('/api/admin/bookings/ABC123')
      .set('Cookie', 'access_token=administrator')
      .expect(404);
    expect(bookings.listBookings).not.toHaveBeenCalled();
  });

  it('rejects invalid date ranges and types at the HTTP boundary', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/admin/bookings?bookingType=train&dateFrom=tomorrow&limit=101')
      .set('Cookie', 'access_token=administrator')
      .expect(400);

    expect(response.body.message).toEqual(expect.arrayContaining([
      expect.stringContaining('bookingType'),
      expect.stringContaining('dateFrom'),
      expect.stringContaining('limit'),
    ]));
    expect(bookings.listBookings).not.toHaveBeenCalled();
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
