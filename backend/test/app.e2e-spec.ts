import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import {
  FLIGHT_BOOKING_READ_REPOSITORY,
  HOTEL_RESERVATION_READ_REPOSITORY,
} from '../src/modules/admin/booking-read-repository';
import { FlightBookingAdminReadAdapter } from '../src/modules/flight-bookings/flight-booking-admin-read.adapter';
import { HotelReservationAdminReadAdapter } from '../src/modules/hotel-bookings/hotel-reservation-admin-read.adapter';

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;
  let moduleFixture: TestingModule;

  beforeEach(async () => {
    moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
  });

  it('/api (GET)', () => {
    return request(app.getHttpServer())
      .get('/api')
      .expect(200)
      .expect('Hello World!');
  });

  it('/api/health (GET)', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/health')
      .expect(200);

    expect(response.body).toHaveProperty('status', 'ok');
    expect(response.body).toHaveProperty('service', 'wayora-backend');
    expect(response.body).toHaveProperty('database');
  });

  it('registers both production ACC-17 booking read adapters', () => {
    expect(moduleFixture.get(FLIGHT_BOOKING_READ_REPOSITORY, { strict: false }))
      .toBeInstanceOf(FlightBookingAdminReadAdapter);
    expect(moduleFixture.get(HOTEL_RESERVATION_READ_REPOSITORY, { strict: false }))
      .toBeInstanceOf(HotelReservationAdminReadAdapter);
  });

  it('mounts the authenticated booking-policy routes', () => {
    return request(app.getHttpServer())
      .get('/api/bookings/flight/6712f8a64ed426807929a789/policies')
      .expect(401);
  });

  it('documents policy review and the explicit acceptance request', () => {
    const { paths } = SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('WAYORA').build());
    const review = paths['/api/bookings/{type}/{id}/policies'].get;
    const accept = paths['/api/bookings/{type}/{id}/accept-policies'].post;
    expect(review?.parameters).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: 'type', in: 'path', schema: expect.objectContaining({ enum: ['flight', 'hotel'] }) }),
      expect.objectContaining({ name: 'id', in: 'path' }),
    ]));
    expect(accept?.requestBody).toMatchObject({ required: true });
  });

  afterEach(async () => {
    await app.close();
  });
});
