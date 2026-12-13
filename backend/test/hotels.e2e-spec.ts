import { INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Connection, Model, Types } from 'mongoose';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { App } from 'supertest/types';
import { PlatformCurrencyService } from '../src/common/currency/platform-currency.service';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { City, CitySchema } from '../src/common/reference/city.schema';
import { Country, CountrySchema } from '../src/common/reference/country.schema';
import { validationExceptionFactory } from '../src/common/validation/validation-error.util';
import { HotelCancellationPolicyService } from '../src/modules/hotels/hotel-cancellation-policy.service';
import { HotelSearchController } from '../src/modules/hotels/hotel-search.controller';
import { HOTEL_SEARCH_CLOCK, HotelSearchService } from '../src/modules/hotels/hotel-search.service';
import { HotelAvailableRoomsService } from '../src/modules/hotels/hotel-available-rooms.service';
import { HotelReservationCompletionService } from '../src/modules/hotel-bookings/hotel-reservation-completion.service';
import { HotelReservationController } from '../src/modules/hotel-bookings/hotel-reservation.controller';
import { HotelReservationGuard, hotelReservationGuardProvider } from '../src/modules/hotel-bookings/hotel-reservation.guard';
import { HotelReviewController } from '../src/modules/hotel-bookings/hotel-review.controller';
import { HotelReviewService } from '../src/modules/hotel-bookings/hotel-review.service';
import { HotelModeratorReservationService } from '../src/modules/hotel-bookings/hotel-moderator-reservation.service';
import { HotelReservationReadService } from '../src/modules/hotel-bookings/hotel-reservation-read.service';
import { HotelReservationService } from '../src/modules/hotel-bookings/hotel-reservation.service';
import { HotelReservation, HotelReservationSchema } from '../src/modules/hotel-bookings/schemas/hotel-reservation.schema';
import { HotelReservationStatus } from '../src/modules/hotel-bookings/hotel-reservation-status';
import { HOTEL_ROOM_STATUS_RESERVATIONS } from '../src/modules/hotels/hotel-room-status';
import { HotelRoomsService } from '../src/modules/hotels/hotel-rooms.service';
import { HotelsController } from '../src/modules/hotels/hotels.controller';
import { HotelsService } from '../src/modules/hotels/hotels.service';
import { ProviderStatus } from '../src/common/provider-status';
import { HotelRoom, HotelRoomSchema } from '../src/modules/hotels/schemas/hotel-room.schema';
import { Hotel, HotelSchema } from '../src/modules/hotels/schemas/hotel.schema';
import { HotelReview, HotelReviewSchema } from '../src/modules/hotels/schemas/hotel-review.schema';
import { AccessTokenGuard } from '../src/modules/auth/access-token.guard';
import { AuthSessionService, AuthenticatedUser } from '../src/modules/auth/auth-session.service';
import { User, UserRole, UserSchema } from '../src/modules/auth/schemas/user.schema';
import { ResourceAccessPolicy } from '../src/modules/authorization/resource-access.policy';
import { RoleGuard } from '../src/modules/authorization/role.guard';
import { MediaUploadService } from '../src/modules/media/media-upload.service';
import { MediaAsset, MediaAssetSchema } from '../src/modules/media/schemas/media-asset.schema';

jest.setTimeout(120_000);

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);

describe('Hotel profile endpoints (e2e, HTL-01)', () => {
  let mongo: MongoMemoryServer;
  let connection: Connection;
  let hotels: Model<Hotel>;
  let rooms: Model<HotelRoom>;
  let reservations: Model<HotelReservation>;
  let reviews: Model<HotelReview>;
  let users: Model<User>;
  let cities: Model<City>;
  let countries: Model<Country>;
  let assets: Model<MediaAsset>;
  let storageDir: string;
  let app: INestApplication<App>;
  let sessions: Map<string, AuthenticatedUser>;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-hotels-e2e' }).asPromise();
    hotels = connection.model(Hotel.name, HotelSchema) as unknown as Model<Hotel>;
    rooms = connection.model(HotelRoom.name, HotelRoomSchema) as unknown as Model<HotelRoom>;
    reservations = connection.model(HotelReservation.name, HotelReservationSchema) as unknown as Model<HotelReservation>;
    reviews = connection.model(HotelReview.name, HotelReviewSchema) as unknown as Model<HotelReview>;
    users = connection.model(User.name, UserSchema) as unknown as Model<User>;
    cities = connection.model(City.name, CitySchema) as unknown as Model<City>;
    countries = connection.model(Country.name, CountrySchema) as unknown as Model<Country>;
    assets = connection.model(MediaAsset.name, MediaAssetSchema) as unknown as Model<MediaAsset>;
  });

  beforeEach(async () => {
    await connection.dropDatabase();
    await Promise.all([cities.createIndexes(), countries.createIndexes(), assets.createIndexes()]);
    await countries.create([
      { code: 'EG', name: 'Egypt', currency: 'EGP' },
      { code: 'AE', name: 'United Arab Emirates', currency: 'AED' },
    ]);
    await cities.create([
      { city_id: 'cairo', name: 'Cairo', country_code: 'EG' },
      { city_id: 'dubai', name: 'Dubai', country_code: 'AE' },
    ]);
    storageDir = await mkdtemp(join(tmpdir(), 'wayora-hotels-e2e-'));
    sessions = new Map();
    const config = {
      get: jest.fn((key: string) => {
        if (key === 'media.storageDir') return storageDir;
        if (key === 'platformCurrency') return 'EGP';
        return 'http://localhost:4000';
      }),
    };

    const fixture = await Test.createTestingModule({
      controllers: [HotelSearchController, HotelsController, HotelReservationController, HotelReviewController],
      providers: [
        HotelsService,
        HotelReservationGuard,
        hotelReservationGuardProvider,
        { provide: HOTEL_ROOM_STATUS_RESERVATIONS, useExisting: HotelReservationGuard },
        HotelRoomsService,
        HotelCancellationPolicyService,
        HotelSearchService,
        HotelAvailableRoomsService,
        HotelReservationService,
        HotelReservationCompletionService,
        HotelReservationReadService,
        HotelModeratorReservationService,
        HotelReviewService,
        { provide: HOTEL_SEARCH_CLOCK, useValue: () => new Date('2026-11-20T12:00:00.000Z') },
        PlatformCurrencyService,
        ResourceAccessPolicy,
        AccessTokenGuard,
        RoleGuard,
        Reflector,
        { provide: ConfigService, useValue: config },
        { provide: getModelToken(Hotel.name), useValue: hotels },
        { provide: getModelToken(HotelRoom.name), useValue: rooms },
        { provide: getModelToken(HotelReservation.name), useValue: reservations },
        { provide: getModelToken(HotelReview.name), useValue: reviews },
        { provide: getModelToken(User.name), useValue: users },
        { provide: getModelToken(City.name), useValue: cities },
        { provide: getModelToken(Country.name), useValue: countries },
        {
          provide: MediaUploadService,
          useFactory: () => new MediaUploadService(config as unknown as ConfigService, assets),
        },
        {
          provide: AuthSessionService,
          useValue: {
            authenticateAccessToken: jest.fn(async (token: string) => {
              const user = sessions.get(token);
              if (!user) throw new UnauthorizedException('Invalid or expired session');
              return user;
            }),
          },
        },
      ],
    }).compile();

    app = fixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
      exceptionFactory: validationExceptionFactory,
    }));
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
  });

  afterEach(async () => {
    await app.close();
    await rm(storageDir, { recursive: true, force: true });
  });

  afterAll(async () => {
    await connection?.close();
    await mongo?.stop();
  });

  async function login(role: UserRole, assignedProviderId?: string): Promise<string> {
    const user = await users.create({
      name: `${role} account`,
      email: `${new Types.ObjectId()}@example.com`,
      passwordHash: 'hash',
      role,
      termsAndPrivacyConsent: true,
      assignedProviderId: assignedProviderId ? new Types.ObjectId(assignedProviderId) : null,
    });
    const token = `token-${user.id}`;
    sessions.set(token, { id: user.id, name: user.name, email: user.email, role, mustChangePassword: false });
    return `access_token=${token}`;
  }

  function createRequest(
    cookie: string | undefined,
    fields: Record<string, string>,
    photo: Buffer | null = PNG,
  ) {
    const req = request(app.getHttpServer()).post('/api/hotels');
    if (cookie) req.set('Cookie', cookie);
    for (const [key, value] of Object.entries(fields)) req.field(key, value);
    if (photo) req.attach('files', photo, { filename: 'hotel.png', contentType: 'image/png' });
    return req;
  }

  const validFields = {
    name: ' Nile View Hotel ',
    address: ' 12 Corniche El Nil ',
    cityId: 'cairo',
    countryCode: 'eg',
    description: ' A riverside hotel near downtown Cairo. ',
    starClassification: '4',
    amenities: '["Wi-Fi","Pool"]',
  };

  async function createHotel(name = 'Nile View Hotel') {
    const admin = await login(UserRole.Administrator);
    const response = await createRequest(admin, { ...validFields, name }).expect(201);
    return response.body as { id: string; name: string; photos: Array<{ assetId: string }> };
  }

  describe('POST /api/hotels', () => {
    it('lets an administrator create a profile and retrieve the stored fields', async () => {
      const admin = await login(UserRole.Administrator);
      const response = await createRequest(admin, validFields).expect(201);

      expect(response.body).toEqual({
        id: expect.any(String),
        name: 'Nile View Hotel',
        address: '12 Corniche El Nil',
        city: { city_id: 'cairo', name: 'Cairo' },
        country: { code: 'EG', name: 'Egypt' },
        description: 'A riverside hotel near downtown Cairo.',
        photos: [{ assetId: expect.any(String), url: expect.stringMatching(/\/api\/media\/files\/[0-9a-f-]{36}\.png$/) }],
        starClassification: 4,
        amenities: ['Wi-Fi', 'Pool'],
      });
      const stored = await hotels.findById(response.body.id).lean();
      expect(stored).toMatchObject({ cityId: 'cairo', countryCode: 'EG', status: 'Active' });
      const asset = await assets.findById(response.body.photos[0].assetId).lean();
      expect(asset).toMatchObject({ entityType: 'hotel', entityId: response.body.id, status: 'ready' });

      const retrieved = await request(app.getHttpServer()).get(`/api/hotels/${response.body.id}`).expect(200);
      expect(retrieved.body).toMatchObject(response.body);
      expect(retrieved.body).toMatchObject({
        checkInTime: null,
        checkOutTime: null,
        cancellationPolicy: { configured: false, tiers: [] },
        averageRating: null,
        reviewCount: 0,
        reviews: [],
        roomAvailability: { status: 'dates-required' },
      });
    });

    it('rejects unauthenticated requests with 401', async () => {
      await createRequest(undefined, validFields).expect(401);
      await createRequest('access_token=forged', validFields).expect(401);
      expect(await hotels.countDocuments()).toBe(0);
    });

    it.each([UserRole.RegisteredUser, UserRole.AirlineModerator, UserRole.HotelModerator])(
      'rejects creation by a %s with 403',
      async (role) => {
        const cookie = await login(role);
        await createRequest(cookie, validFields).expect(403);
        expect(await hotels.countDocuments()).toBe(0);
        expect(await assets.countDocuments()).toBe(0);
      },
    );

    it.each([
      ['missing name', { ...validFields, name: '' }, 'name'],
      ['missing address', { ...validFields, address: '   ' }, 'address'],
      ['missing description', { ...validFields, description: '' }, 'description'],
      ['star below 1', { ...validFields, starClassification: '0' }, 'starClassification'],
      ['star above 5', { ...validFields, starClassification: '6' }, 'starClassification'],
      ['non-numeric star', { ...validFields, starClassification: 'five' }, 'starClassification'],
      ['duplicate amenities', { ...validFields, amenities: '["Pool","pool"]' }, 'amenities'],
      ['empty amenities', { ...validFields, amenities: '[]' }, 'amenities'],
      ['unknown field', { ...validFields, status: 'Deactivated' }, 'status'],
    ])('rejects %s with 400', async (_label, fields, field) => {
      const admin = await login(UserRole.Administrator);
      const response = await createRequest(admin, fields).expect(400);
      expect(JSON.stringify(response.body)).toContain(field);
      expect(await hotels.countDocuments()).toBe(0);
    });

    it('rejects an unknown city, a mismatched country, and a missing photo', async () => {
      const admin = await login(UserRole.Administrator);
      const unknownCity = await createRequest(admin, { ...validFields, cityId: 'paris' }).expect(400);
      expect(JSON.stringify(unknownCity.body)).toContain('cityId');
      const mismatch = await createRequest(admin, { ...validFields, countryCode: 'AE' }).expect(400);
      expect(JSON.stringify(mismatch.body)).toContain('countryCode');
      await createRequest(admin, validFields, null).expect(400);
      await createRequest(admin, validFields, Buffer.from('not-an-image')).expect(400);
      expect(await hotels.countDocuments()).toBe(0);
    });
  });

  describe('PATCH /api/hotels/:id', () => {
    it('lets the assigned moderator edit the profile and returns the persisted change', async () => {
      const created = await createHotel();
      const cookie = await login(UserRole.HotelModerator, created.id);
      const response = await request(app.getHttpServer())
        .patch(`/api/hotels/${created.id}`)
        .set('Cookie', cookie)
        .field('name', 'Nile View Suites')
        .field('starClassification', '5')
        .attach('files', PNG, { filename: 'replacement.png', contentType: 'image/png' })
        .expect(200);

      expect(response.body.name).toBe('Nile View Suites');
      expect(response.body.starClassification).toBe(5);
      expect(response.body.photos).toHaveLength(1);
      expect(response.body.photos[0].assetId).not.toBe(created.photos[0].assetId);
      const retrieved = await request(app.getHttpServer()).get(`/api/hotels/${created.id}`).expect(200);
      expect(retrieved.body).toMatchObject(response.body);
    });

    it('rejects a moderator editing a different hotel and other roles', async () => {
      const first = await createHotel('First Hotel');
      const second = await createHotel('Second Hotel');
      const owner = await login(UserRole.HotelModerator, first.id);
      const outsider = await login(UserRole.HotelModerator, second.id);
      const admin = await login(UserRole.Administrator);
      const guest = await login(UserRole.RegisteredUser);

      await request(app.getHttpServer())
        .patch(`/api/hotels/${second.id}`)
        .set('Cookie', owner)
        .field('name', 'Not yours')
        .expect(403);
      await request(app.getHttpServer())
        .patch(`/api/hotels/${first.id}`)
        .set('Cookie', admin)
        .field('name', 'Admin edit')
        .expect(403);
      await request(app.getHttpServer())
        .patch(`/api/hotels/${first.id}`)
        .set('Cookie', guest)
        .field('name', 'Guest edit')
        .expect(403);
      await request(app.getHttpServer()).patch(`/api/hotels/${first.id}`).field('name', 'Anon').expect(401);
      await request(app.getHttpServer())
        .patch(`/api/hotels/${second.id}`)
        .set('Cookie', outsider)
        .field('cityId', 'cairo')
        .field('countryCode', 'AE')
        .expect(400);

      expect((await hotels.findById(first.id).lean())?.name).toBe('First Hotel');
      expect((await hotels.findById(second.id).lean())?.name).toBe('Second Hotel');
      expect((await hotels.findById(second.id).lean())?.countryCode).toBe('EG');
    });

    it('returns 404 for an unknown hotel owned by the moderator assignment and 400 for an empty edit', async () => {
      const missingId = new Types.ObjectId().toString();
      const cookie = await login(UserRole.HotelModerator, missingId);
      await request(app.getHttpServer())
        .patch(`/api/hotels/${missingId}`)
        .set('Cookie', cookie)
        .field('name', 'Missing')
        .expect(404);
      const created = await createHotel();
      const owner = await login(UserRole.HotelModerator, created.id);
      await request(app.getHttpServer()).patch(`/api/hotels/${created.id}`).set('Cookie', owner).expect(400);
    });
  });

  describe('POST /api/hotels/:id/rooms (HTL-03)', () => {
    it('lets the assigned hotel moderator add a validated room and persists it', async () => {
      const hotel = await createHotel();
      const moderator = await login(UserRole.HotelModerator, hotel.id);

      const response = await request(app.getHttpServer())
        .post(`/api/hotels/${hotel.id}/rooms`)
        .set('Cookie', moderator)
        .send({ name: '301', type: 'Deluxe King', beds: 2, maxOccupancy: 3, pricePerNight: 125000 })
        .expect(201);

      expect(response.body).toMatchObject({
        hotelId: hotel.id,
        name: '301',
        type: 'Deluxe King',
        beds: 2,
        maxOccupancy: 3,
        pricePerNight: 125000,
        currency: 'EGP',
      });
      expect(await rooms.findById(response.body.id).lean()).toMatchObject({
        hotelId: new Types.ObjectId(hotel.id),
        name: '301',
        maxOccupancy: 3,
        pricePerNight: 125000,
      });
    });

    it('rejects missing authentication, wrong roles, other hotels, invalid values, and duplicate names', async () => {
      const hotel = await createHotel();
      const other = await createHotel('Desert Inn');
      const owner = await login(UserRole.HotelModerator, hotel.id);
      const outsider = await login(UserRole.HotelModerator, other.id);
      const input = { name: '301', type: 'Deluxe King', beds: 2, maxOccupancy: 3, pricePerNight: 125000 };

      await request(app.getHttpServer()).post(`/api/hotels/${hotel.id}/rooms`).send(input).expect(401);
      await request(app.getHttpServer())
        .post(`/api/hotels/${hotel.id}/rooms`)
        .set('Cookie', await login(UserRole.Administrator))
        .send(input)
        .expect(403);
      await request(app.getHttpServer())
        .post(`/api/hotels/${hotel.id}/rooms`)
        .set('Cookie', outsider)
        .send(input)
        .expect(403);
      await request(app.getHttpServer())
        .post(`/api/hotels/${hotel.id}/rooms`)
        .set('Cookie', owner)
        .send({ ...input, beds: 0 })
        .expect(400);
      await request(app.getHttpServer())
        .post(`/api/hotels/${hotel.id}/rooms`)
        .set('Cookie', owner)
        .send(input)
        .expect(201);
      await request(app.getHttpServer())
        .post(`/api/hotels/${hotel.id}/rooms`)
        .set('Cookie', owner)
        .send(input)
        .expect(409);
      expect(await rooms.countDocuments({ hotelId: new Types.ObjectId(hotel.id) })).toBe(1);
    });
  });

  describe('room bookable periods (HTL-04)', () => {
    it('lets the assigned moderator add and retrieve a period, and rejects overlaps or invalid dates', async () => {
      const hotel = await createHotel();
      const moderator = await login(UserRole.HotelModerator, hotel.id);
      const room = await rooms.create({
        hotelId: new Types.ObjectId(hotel.id), name: '301', type: 'Deluxe King', beds: 2,
        maxOccupancy: 3, pricePerNight: 125000, currency: 'EGP', availabilityPeriods: [], blockedPeriods: [],
        status: ProviderStatus.Active,
      });
      const path = `/api/hotels/${hotel.id}/rooms/${room.id}/availability`;
      const first = { startDate: '2027-01-10', endDate: '2027-01-20' };

      const created = await request(app.getHttpServer()).post(path).set('Cookie', moderator).send(first).expect(201);
      expect(created.body).toMatchObject({ roomId: room.id, periods: [first], blockedPeriods: [] });
      const listed = await request(app.getHttpServer()).get(path).set('Cookie', moderator).expect(200);
      expect(listed.body).toMatchObject({ roomId: room.id, periods: [first], blockedPeriods: [] });

      await request(app.getHttpServer())
        .post(path)
        .set('Cookie', moderator)
        .send({ startDate: '2027-01-19', endDate: '2027-01-25' })
        .expect(409);
      await request(app.getHttpServer())
        .post(path)
        .set('Cookie', moderator)
        .send({ startDate: '2027-02-30', endDate: '2027-03-02' })
        .expect(400);
    });

    it('rejects unauthenticated, wrong-role, and cross-hotel requests', async () => {
      const hotel = await createHotel();
      const other = await createHotel('Desert Inn');
      const room = await rooms.create({
        hotelId: new Types.ObjectId(hotel.id), name: '301', type: 'Deluxe King', beds: 2,
        maxOccupancy: 3, pricePerNight: 125000, currency: 'EGP', availabilityPeriods: [], blockedPeriods: [],
        status: ProviderStatus.Active,
      });
      const path = `/api/hotels/${hotel.id}/rooms/${room.id}/availability`;
      const period = { startDate: '2027-01-10', endDate: '2027-01-20' };

      await request(app.getHttpServer()).post(path).send(period).expect(401);
      await request(app.getHttpServer())
        .post(path)
        .set('Cookie', await login(UserRole.RegisteredUser))
        .send(period)
        .expect(403);
      await request(app.getHttpServer())
        .post(`/api/hotels/${other.id}/rooms/${room.id}/availability`)
        .set('Cookie', await login(UserRole.HotelModerator, other.id))
        .send(period)
        .expect(404);
    });
  });

  describe('room blocks and lifecycle (HTL-06)', () => {
    let bookingReference = 23456;

    async function addRoom(hotelId: string) {
      return rooms.create({
        hotelId: new Types.ObjectId(hotelId), name: '601', type: 'Double', beds: 1,
        maxOccupancy: 2, pricePerNight: 10000, currency: 'EGP',
        availabilityPeriods: [{ startDate: '2027-01-01', endDate: '2027-02-01' }], blockedPeriods: [],
        status: ProviderStatus.Active,
      });
    }

    async function addReservation(roomId: string, hotelId: string, status: HotelReservationStatus) {
      const user = await users.create({
        name: 'Room guest', email: `${new Types.ObjectId()}@example.com`, passwordHash: 'hash',
        role: UserRole.RegisteredUser, termsAndPrivacyConsent: true,
      });
      const reservation = reviewReservation(
        `HTL${bookingReference++}`, user.id, hotelId, status, '2027-01-10', '2027-01-12',
      );
      reservation.rooms[0].roomId = new Types.ObjectId(roomId);
      return reservations.create(reservation);
    }

    it('validates and blocks date ranges, rejecting overlaps with Confirmed and active Pending Payment stays', async () => {
      const hotel = await createHotel();
      const moderator = await login(UserRole.HotelModerator, hotel.id);
      const room = await addRoom(hotel.id);
      const path = `/api/hotels/${hotel.id}/rooms/${room.id}/blocks`;

      await request(app.getHttpServer()).post(path).send({ startDate: '2027-01-03', endDate: '2027-01-04' }).expect(401);
      await request(app.getHttpServer())
        .post(path).set('Cookie', await login(UserRole.RegisteredUser)).send({ startDate: '2027-01-03', endDate: '2027-01-04' }).expect(403);
      await request(app.getHttpServer())
        .post(path).set('Cookie', moderator).send({ startDate: '2027-02-30', endDate: '2027-03-01' }).expect(400);

      const first = { startDate: '2027-01-03', endDate: '2027-01-04' };
      await request(app.getHttpServer()).post(path).set('Cookie', moderator).send(first).expect(201);
      await request(app.getHttpServer()).post(path).set('Cookie', moderator).send(first).expect(409);

      for (const status of [HotelReservationStatus.Confirmed, HotelReservationStatus.PendingPayment]) {
        await addReservation(room.id, hotel.id, status);
        await request(app.getHttpServer())
          .post(path).set('Cookie', moderator)
          .send({ startDate: '2027-01-10', endDate: '2027-01-11' }).expect(409);
      }
      expect((await rooms.findById(room.id).lean())?.blockedPeriods).toEqual([first]);
    });

    it('deactivates only rooms without active stays and deletes only rooms with no reservation history', async () => {
      const hotel = await createHotel();
      const moderator = await login(UserRole.HotelModerator, hotel.id);
      const activeRoom = await addRoom(hotel.id);
      const deactivatePath = `/api/hotels/${hotel.id}/rooms/${activeRoom.id}/deactivate`;

      await request(app.getHttpServer()).patch(deactivatePath).expect(401);
      await request(app.getHttpServer())
        .patch(deactivatePath).set('Cookie', await login(UserRole.Administrator)).expect(403);
      await addReservation(activeRoom.id, hotel.id, HotelReservationStatus.Confirmed);
      await request(app.getHttpServer()).patch(deactivatePath).set('Cookie', moderator).expect(409);
      await reservations.deleteMany({ 'rooms.roomId': new Types.ObjectId(activeRoom.id) });

      const deactivated = await request(app.getHttpServer()).patch(deactivatePath).set('Cookie', moderator).expect(200);
      expect(deactivated.body.status).toBe(ProviderStatus.Deactivated);
      expect((await rooms.findById(activeRoom.id).lean())?.status).toBe(ProviderStatus.Deactivated);
      const search = await request(app.getHttpServer()).get('/api/hotels/search').query({
        cityId: 'cairo', checkIn: '2027-01-10', checkOut: '2027-01-12', guests: 1,
      }).expect(200);
      expect(search.body.items.map((item: { id: string }) => item.id)).not.toContain(hotel.id);

      const historicalRoom = await addRoom(hotel.id);
      await addReservation(historicalRoom.id, hotel.id, HotelReservationStatus.Cancelled);
      await request(app.getHttpServer())
        .delete(`/api/hotels/${hotel.id}/rooms/${historicalRoom.id}`).set('Cookie', moderator).expect(409);

      const unusedRoom = await addRoom(hotel.id);
      await request(app.getHttpServer())
        .delete(`/api/hotels/${hotel.id}/rooms/${unusedRoom.id}`).set('Cookie', moderator).expect(200);
      expect(await rooms.exists({ _id: unusedRoom._id })).toBeNull();
    });
  });

  describe('GET /api/hotels/:id/availability (HTL-08)', () => {
    it('reports Available, Booked with reference, and Blocked for the selected date range', async () => {
      let referenceSuffix = 23472;
      async function addReservation(roomId: string, hotelId: string, status: HotelReservationStatus) {
        const user = await users.create({
          name: 'Room guest', email: `${new Types.ObjectId()}@example.com`, passwordHash: 'hash',
          role: UserRole.RegisteredUser, termsAndPrivacyConsent: true,
        });
        const reservation = reviewReservation(
          `HTL${referenceSuffix++}`, user.id, hotelId, status, '2027-01-10', '2027-01-12',
        );
        reservation.rooms[0].roomId = new Types.ObjectId(roomId);
        return reservations.create(reservation);
      }

      const hotel = await createHotel();
      const moderator = await login(UserRole.HotelModerator, hotel.id);
      const roomsForStatus = await Promise.all(['Available', 'Confirmed', 'Pending', 'Expired', 'Blocked'].map((name) => rooms.create({
        hotelId: new Types.ObjectId(hotel.id), name, type: 'Double', beds: 1, maxOccupancy: 2,
        pricePerNight: 10000, currency: 'EGP',
        availabilityPeriods: [{ startDate: '2027-01-01', endDate: '2027-02-01' }],
        blockedPeriods: name === 'Blocked' ? [{ startDate: '2027-01-11', endDate: '2027-01-12' }] : [],
        status: ProviderStatus.Active,
      })));
      const statusByName = new Map(roomsForStatus.map((room) => [room.name, room]));
      await addReservation(statusByName.get('Confirmed')!.id, hotel.id, HotelReservationStatus.Confirmed);
      await addReservation(statusByName.get('Pending')!.id, hotel.id, HotelReservationStatus.PendingPayment);
      const expired = reviewReservation(
        `HTL${referenceSuffix++}`, new Types.ObjectId().toString(), hotel.id,
        HotelReservationStatus.PendingPayment, '2027-01-10', '2027-01-12',
      );
      expired.rooms[0].roomId = new Types.ObjectId(statusByName.get('Expired')!.id);
      expired.holdExpiresAt = new Date('2026-11-20T11:59:00.000Z');
      await reservations.create(expired);

      const path = `/api/hotels/${hotel.id}/availability`;
      await request(app.getHttpServer()).get(path).query({ startDate: '2027-01-10', endDate: '2027-01-12' }).expect(401);
      await request(app.getHttpServer())
        .get(path).set('Cookie', await login(UserRole.RegisteredUser)).query({ startDate: '2027-01-10', endDate: '2027-01-12' }).expect(403);
      await request(app.getHttpServer())
        .get(path).set('Cookie', moderator).query({ startDate: '2027-02-30', endDate: '2027-03-01' }).expect(400);

      const response = await request(app.getHttpServer())
        .get(path).set('Cookie', moderator).query({ startDate: '2027-01-10', endDate: '2027-01-12' }).expect(200);
      expect(response.body.rooms).toEqual(expect.arrayContaining([
        { roomId: statusByName.get('Available')!.id, roomName: 'Available', status: 'Available' },
        { roomId: statusByName.get('Confirmed')!.id, roomName: 'Confirmed', status: 'Booked', reservationReference: expect.any(String) },
        { roomId: statusByName.get('Pending')!.id, roomName: 'Pending', status: 'Booked', reservationReference: expect.any(String) },
        { roomId: statusByName.get('Expired')!.id, roomName: 'Expired', status: 'Available' },
        { roomId: statusByName.get('Blocked')!.id, roomName: 'Blocked', status: 'Blocked' },
      ]));
      expect(response.body.rooms.find((room: { roomName: string }) => room.roomName === 'Confirmed').reservationReference).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
      expect(JSON.stringify(response.body)).not.toMatch(/userId|email|paymentId/);
    });
  });

  describe('room availability replacement (HTL-05)', () => {
    it('rejects removing availability that covers a confirmed stay and preserves the saved periods', async () => {
      const hotel = await createHotel();
      const moderator = await login(UserRole.HotelModerator, hotel.id);
      const room = await rooms.create({
        hotelId: new Types.ObjectId(hotel.id), name: '301', type: 'Deluxe King', beds: 2,
        maxOccupancy: 3, pricePerNight: 125000, currency: 'EGP',
        availabilityPeriods: [{ startDate: '2027-01-01', endDate: '2027-01-30' }], blockedPeriods: [],
        status: ProviderStatus.Active,
      });
      const confirmed = reviewReservation(
        'HTL52345', new Types.ObjectId().toString(), hotel.id,
        HotelReservationStatus.Confirmed, '2027-01-10', '2027-01-14',
      );
      confirmed.rooms[0].roomId = new Types.ObjectId(room.id);
      const savedReservation = await reservations.create(confirmed);

      await request(app.getHttpServer())
        .patch(`/api/hotels/${hotel.id}/rooms/${room.id}`)
        .set('Cookie', moderator)
        .send({ beds: 3, maxOccupancy: 4, pricePerNight: 150000 })
        .expect(200);
      expect((await reservations.findById(savedReservation.id).lean())?.rooms[0].pricePerNight).toBe(10000);

      await request(app.getHttpServer())
        .patch(`/api/hotels/${hotel.id}/rooms/${room.id}/availability`)
        .set('Cookie', moderator)
        .send({ periods: [
          { startDate: '2027-01-01', endDate: '2027-01-10' },
          { startDate: '2027-01-14', endDate: '2027-01-30' },
        ] })
        .expect(409);

      expect((await rooms.findById(room.id).lean())?.availabilityPeriods).toEqual([
        { startDate: '2027-01-01', endDate: '2027-01-30' },
      ]);
    });
  });

  describe('GET /api/hotels/:id', () => {
    it('returns saved policy and reviews, and does not invent rooms for a stay', async () => {
      const created = await createHotel();
      await hotels.updateOne(
        { _id: created.id },
        {
          $set: {
            checkInTime: '15:00',
            checkOutTime: '11:00',
            cancellationPolicy: { version: 1, tiers: [{ daysBeforeCheckIn: 3, refundPercentage: 80 }] },
          },
        },
      );
      await reviews.create({
        hotelId: created.id,
        userId: new Types.ObjectId(),
        reservationId: new Types.ObjectId(),
        rating: 5,
        text: 'Quiet and clean',
      });

      const response = await request(app.getHttpServer()).get(`/api/hotels/${created.id}`).expect(200);
      expect(response.body.checkInTime).toBe('15:00');
      expect(response.body.checkOutTime).toBe('11:00');
      expect(response.body.cancellationPolicy.configured).toBe(true);
      expect(response.body.reviews).toEqual([
        expect.objectContaining({ rating: 5, text: 'Quiet and clean' }),
      ]);
      expect(response.body.averageRating).toBe(5);

      const stay = await request(app.getHttpServer())
        .get(`/api/hotels/${created.id}`)
        .query({ checkIn: '2026-12-01', checkOut: '2026-12-04' })
        .expect(200);
      expect(stay.body.roomAvailability).toEqual({
        status: 'unavailable',
        checkIn: '2026-12-01',
        checkOut: '2026-12-04',
      });
    });

    it('returns 404 for an unknown id and 400 for invalid stay dates', async () => {
      const created = await createHotel();
      await request(app.getHttpServer()).get(`/api/hotels/${new Types.ObjectId().toString()}`).expect(404);
      await request(app.getHttpServer()).get('/api/hotels/not-an-id').expect(404);
      const response = await request(app.getHttpServer())
        .get(`/api/hotels/${created.id}`)
        .query({ checkIn: '2026-12-04', checkOut: '2026-12-01' })
        .expect(400);
      expect(JSON.stringify(response.body)).toContain('checkOut');
    });
  });

  describe('PUT /api/hotels/:id/policies', () => {
    it('lets the assigned moderator set times and returns them from hotel details', async () => {
      const hotel = await createHotel();
      const cookie = await login(UserRole.HotelModerator, hotel.id);
      const saved = await request(app.getHttpServer())
        .put(`/api/hotels/${hotel.id}/policies`)
        .set('Cookie', cookie)
        .send({ checkInTime: '15:00', checkOutTime: '11:00' })
        .expect(200);
      expect(saved.body).toMatchObject({ checkInTime: '15:00', checkOutTime: '11:00' });

      const replaced = await request(app.getHttpServer())
        .put(`/api/hotels/${hotel.id}/policies`)
        .set('Cookie', cookie)
        .send({ checkInTime: '16:00', checkOutTime: '10:30' })
        .expect(200);
      expect(replaced.body).toMatchObject({ checkInTime: '16:00', checkOutTime: '10:30' });

      const details = await request(app.getHttpServer()).get(`/api/hotels/${hotel.id}`).expect(200);
      expect(details.body.checkInTime).toBe('16:00');
      expect(details.body.checkOutTime).toBe('10:30');
    });

    it('rejects invalid times, other roles, and another hotel', async () => {
      const hotel = await createHotel();
      const other = await createHotel('Desert Inn');
      const cookie = await login(UserRole.HotelModerator, hotel.id);
      const outsider = await login(UserRole.HotelModerator, other.id);

      await request(app.getHttpServer()).put(`/api/hotels/${hotel.id}/policies`).send({ checkInTime: '15:00', checkOutTime: '11:00' }).expect(401);
      await request(app.getHttpServer())
        .put(`/api/hotels/${hotel.id}/policies`)
        .set('Cookie', await login(UserRole.Administrator))
        .send({ checkInTime: '15:00', checkOutTime: '11:00' })
        .expect(403);
      await request(app.getHttpServer())
        .put(`/api/hotels/${hotel.id}/policies`)
        .set('Cookie', outsider)
        .send({ checkInTime: '15:00', checkOutTime: '11:00' })
        .expect(403);

      for (const body of [
        { checkInTime: '24:00', checkOutTime: '11:00' },
        { checkInTime: '15:00', checkOutTime: '11:60' },
        { checkInTime: '15:00' },
        { checkInTime: '15:00', checkOutTime: '11:00', currency: 'EGP' },
      ]) {
        await request(app.getHttpServer()).put(`/api/hotels/${hotel.id}/policies`).set('Cookie', cookie).send(body).expect(400);
      }
      const details = await request(app.getHttpServer()).get(`/api/hotels/${hotel.id}`).expect(200);
      expect(details.body.checkInTime).toBeNull();
      expect(details.body.checkOutTime).toBeNull();
    });
  });

  describe('hotel cancellation tiers', () => {
    const tiers = [
      { daysBeforeCheckIn: 14, refundPercentage: 50 },
      { daysBeforeCheckIn: 7, refundPercentage: 25 },
      { daysBeforeCheckIn: 3, refundPercentage: 0 },
    ];

    it('saves tiers for the assigned hotel and selects the refund from days remaining', async () => {
      const hotel = await createHotel();
      const cookie = await login(UserRole.HotelModerator, hotel.id);
      const saved = await request(app.getHttpServer())
        .put(`/api/hotels/${hotel.id}/policies`)
        .set('Cookie', cookie)
        .send({ tiers })
        .expect(200);
      expect(saved.body.cancellationPolicy).toEqual({
        configured: true,
        version: 1,
        tiers: [
          { daysBeforeCheckIn: 3, refundPercentage: 0 },
          { daysBeforeCheckIn: 7, refundPercentage: 25 },
          { daysBeforeCheckIn: 14, refundPercentage: 50 },
        ],
      });
      expect(saved.body.checkInTime).toBeNull();

      const details = await request(app.getHttpServer()).get(`/api/hotels/${hotel.id}`).expect(200);
      expect(details.body.cancellationPolicy.configured).toBe(true);
      expect(details.body.cancellationPolicy.tiers.map((tier: { daysBeforeCheckIn: number }) => tier.daysBeforeCheckIn)).toEqual([14, 7, 3]);

      const exact = await request(app.getHttpServer()).get(`/api/hotels/${hotel.id}/policies/refund`).query({ daysRemaining: 7 }).expect(200);
      expect(exact.body).toEqual({
        refundPercentage: 25,
        daysRemaining: 7,
        appliedTier: { daysBeforeCheckIn: 7, refundPercentage: 25 },
      });
      const none = await request(app.getHttpServer()).get(`/api/hotels/${hotel.id}/policies/refund`).query({ daysRemaining: 2 }).expect(200);
      expect(none.body).toEqual({ refundPercentage: 0, daysRemaining: 2, appliedTier: null });

      const replaced = await request(app.getHttpServer())
        .put(`/api/hotels/${hotel.id}/policies`)
        .set('Cookie', cookie)
        .send({ tiers: [{ daysBeforeCheckIn: 0, refundPercentage: 100 }] })
        .expect(200);
      expect(replaced.body.cancellationPolicy.version).toBe(2);
      const sameDay = await request(app.getHttpServer()).get(`/api/hotels/${hotel.id}/policies/refund`).query({ daysRemaining: 0 }).expect(200);
      expect(sameDay.body.refundPercentage).toBe(100);
    });

    it('rejects invalid tiers and a moderator of another hotel', async () => {
      const hotel = await createHotel();
      const other = await createHotel('Desert Inn');
      const cookie = await login(UserRole.HotelModerator, hotel.id);
      const outsider = await login(UserRole.HotelModerator, other.id);

      for (const tiersBody of [
        [{ daysBeforeCheckIn: 7, refundPercentage: 25 }, { daysBeforeCheckIn: 7, refundPercentage: 10 }],
        [{ daysBeforeCheckIn: -1, refundPercentage: 10 }],
        [{ daysBeforeCheckIn: 1.5, refundPercentage: 10 }],
        [{ daysBeforeCheckIn: 1, refundPercentage: 101 }],
        [{ daysBeforeCheckIn: 1, refundPercentage: -1 }],
      ]) {
        await request(app.getHttpServer()).put(`/api/hotels/${hotel.id}/policies`).set('Cookie', cookie).send({ tiers: tiersBody }).expect(400);
      }
      await request(app.getHttpServer()).put(`/api/hotels/${hotel.id}/policies`).set('Cookie', outsider).send({ tiers }).expect(403);
      await request(app.getHttpServer()).put(`/api/hotels/${hotel.id}/policies`).send({ tiers }).expect(401);
      const preview = await request(app.getHttpServer()).get(`/api/hotels/${hotel.id}/policies/refund`).query({ daysRemaining: 30 }).expect(200);
      expect(preview.body).toEqual({ refundPercentage: 0, daysRemaining: 30, appliedTier: null });
    });
  });

  describe('GET /api/hotels/search', () => {
    async function addRoom(
      hotelId: string,
      name: string,
      maxOccupancy: number,
      periods: Array<{ startDate: string; endDate: string }>,
      extra: { status?: ProviderStatus; blockedPeriods?: Array<{ startDate: string; endDate: string }>; pricePerNight?: number } = {},
    ) {
      await rooms.create({
        hotelId: new Types.ObjectId(hotelId),
        name,
        type: 'Double',
        beds: 1,
        maxOccupancy,
        pricePerNight: extra.pricePerNight ?? 10000,
        currency: 'EGP',
        availabilityPeriods: periods,
        blockedPeriods: extra.blockedPeriods ?? [],
        status: extra.status ?? ProviderStatus.Active,
      });
    }

    it('returns only active hotels that can hold the stay without authentication', async () => {
      const open = await createHotel('Nile View');
      const closed = await createHotel('Closed House');
      await hotels.updateOne({ _id: closed.id }, { $set: { status: ProviderStatus.Deactivated } });
      const stay = [{ startDate: '2026-12-01', endDate: '2026-12-04' }];
      await addRoom(open.id, '201', 2, stay);
      await addRoom(closed.id, '101', 4, stay);

      const result = await request(app.getHttpServer())
        .get('/api/hotels/search')
        .query({ cityId: 'cairo', checkIn: '2026-12-01', checkOut: '2026-12-04', guests: 2 })
        .expect(200);

      expect(result.body.items.map((item: { name: string }) => item.name)).toEqual(['Nile View']);
      expect(result.body).toMatchObject({
        total: 1,
        criteria: { city: { city_id: 'cairo', name: 'Cairo' }, guests: 2, rooms: 1 },
      });
      expect(result.body.items[0].availableRoomCount).toBe(1);
      expect(JSON.stringify(result.body)).not.toMatch(/userId|reservationReference|Pending Payment/);

      const registered = await request(app.getHttpServer())
        .get('/api/hotels/search')
        .set('Cookie', await login(UserRole.RegisteredUser))
        .query({ cityId: 'cairo', checkIn: '2026-12-01', checkOut: '2026-12-04', guests: 2 })
        .expect(200);
      expect(registered.body).toEqual(result.body);
    });

    it('rejects a past check-in, a reversed stay, and an unknown city', async () => {
      const past = await request(app.getHttpServer())
        .get('/api/hotels/search')
        .query({ cityId: 'cairo', checkIn: '2026-11-19', checkOut: '2026-11-21', guests: 1 })
        .expect(400);
      expect(JSON.stringify(past.body)).toContain('checkIn');
      const reversed = await request(app.getHttpServer())
        .get('/api/hotels/search')
        .query({ cityId: 'cairo', checkIn: '2026-12-04', checkOut: '2026-12-01', guests: 1 })
        .expect(400);
      expect(JSON.stringify(reversed.body)).toContain('checkOut');
      const unknown = await request(app.getHttpServer())
        .get('/api/hotels/search')
        .query({ cityId: 'paris', checkIn: '2026-12-01', checkOut: '2026-12-04', guests: 1 })
        .expect(400);
      expect(JSON.stringify(unknown.body)).toContain('cityId');
    });

    it('returns an empty list when the free rooms cannot cover the guests or a blocked night', async () => {
      const hotel = await createHotel('Nile View');
      await addRoom(hotel.id, '201', 2, [{ startDate: '2026-12-01', endDate: '2026-12-04' }], {
        blockedPeriods: [{ startDate: '2026-12-02', endDate: '2026-12-03' }],
      });

      const result = await request(app.getHttpServer())
        .get('/api/hotels/search')
        .query({ countryCode: 'eg', checkIn: '2026-12-01', checkOut: '2026-12-04', guests: 2, rooms: 1 })
        .expect(200);

      expect(result.body).toEqual({
        items: [],
        total: 0,
        page: 1,
        limit: 10,
        totalPages: 0,
        criteria: {
          country: { code: 'EG', name: 'Egypt' },
          checkIn: '2026-12-01',
          checkOut: '2026-12-04',
          guests: 2,
          rooms: 1,
        },
        filters: { minPrice: null, maxPrice: null, minRating: null, sort: null, order: null },
      });
    });

    it('filters by price and rating and rejects an invalid filter', async () => {
      const stay = [{ startDate: '2026-12-01', endDate: '2026-12-04' }];
      const cheap = await createHotel('Cheap');
      const rated = await createHotel('Rated');
      const plain = await createHotel('Plain');
      await addRoom(cheap.id, 'A', 2, stay, { pricePerNight: 10000 });
      await addRoom(rated.id, 'B', 2, stay, { pricePerNight: 20000 });
      await addRoom(plain.id, 'C', 2, stay, { pricePerNight: 15000 });
      await hotels.updateOne({ _id: rated.id }, { $set: { averageRating: 4, reviewCount: 1 } });

      const listed = await request(app.getHttpServer())
        .get('/api/hotels/search')
        .query({ cityId: 'cairo', checkIn: '2026-12-01', checkOut: '2026-12-04', guests: 2, minPrice: 15000, minRating: 4, sort: 'price' })
        .expect(200);
      expect(listed.body.items.map((item: { name: string }) => item.name)).toEqual(['Rated']);
      expect(listed.body.criteria).toMatchObject({ guests: 2, rooms: 1 });
      expect(listed.body.filters).toMatchObject({ minPrice: 15000, minRating: 4, sort: 'price', order: 'asc' });

      const priceRange = await request(app.getHttpServer())
        .get('/api/hotels/search')
        .query({ cityId: 'cairo', checkIn: '2026-12-01', checkOut: '2026-12-04', guests: 2, minPrice: 10000, maxPrice: 15000, sort: 'price', order: 'desc' })
        .expect(200);
      expect(priceRange.body.items.map((item: { name: string }) => item.name)).toEqual(['Plain', 'Cheap']);

      const ratingSort = await request(app.getHttpServer())
        .get('/api/hotels/search')
        .query({ cityId: 'cairo', checkIn: '2026-12-01', checkOut: '2026-12-04', guests: 2, minRating: 4, sort: 'rating', order: 'desc' })
        .expect(200);
      expect(ratingSort.body.items.map((item: { name: string }) => item.name)).toEqual(['Rated']);

      const invalid = await request(app.getHttpServer())
        .get('/api/hotels/search')
        .query({ cityId: 'cairo', checkIn: '2026-12-01', checkOut: '2026-12-04', guests: 2, minPrice: 20, maxPrice: 10 })
        .expect(400);
      expect(JSON.stringify(invalid.body)).toContain('minPrice');
      await request(app.getHttpServer())
        .get('/api/hotels/search')
        .query({ cityId: 'cairo', checkIn: '2026-12-01', checkOut: '2026-12-04', guests: 2, minRating: 6 })
        .expect(400);
    });
  });

  describe('GET /api/hotels/:id/rooms/available', () => {
    it('prices every night of the stay and omits a room that misses one night', async () => {
      const hotel = await createHotel('Nile View');
      const stay = [{ startDate: '2026-12-01', endDate: '2026-12-04' }];
      await rooms.create({
        hotelId: new Types.ObjectId(hotel.id), name: '201', type: 'Double', beds: 1, maxOccupancy: 2,
        pricePerNight: 10000, currency: 'EGP', availabilityPeriods: stay, blockedPeriods: [], status: ProviderStatus.Active,
      });
      await rooms.create({
        hotelId: new Types.ObjectId(hotel.id), name: '202', type: 'Single', beds: 1, maxOccupancy: 1,
        pricePerNight: 8000, currency: 'EGP', availabilityPeriods: [{ startDate: '2026-12-01', endDate: '2026-12-02' }],
        blockedPeriods: [], status: ProviderStatus.Active,
      });

      const result = await request(app.getHttpServer())
        .get(`/api/hotels/${hotel.id}/rooms/available`)
        .query({ checkIn: '2026-12-01', checkOut: '2026-12-04' })
        .expect(200);

      expect(result.body.nights).toBe(3);
      expect(result.body.city).toEqual({ city_id: 'cairo', name: 'Cairo' });
      expect(result.body.country).toEqual({ code: 'EG', name: 'Egypt' });
      expect(result.body.rooms).toEqual([
        { id: expect.any(String), name: '201', type: 'Double', beds: 1, maxOccupancy: 2, pricePerNight: 10000, currency: 'EGP', totalStayPrice: 30000 },
      ]);
      expect(result.body.rooms[0].city).toBeUndefined();
      expect(JSON.stringify(result.body.rooms)).not.toMatch(/userId|reservation/);
    });

    it('rejects an invalid date range before returning a price', async () => {
      const hotel = await createHotel('Nile View');
      const response = await request(app.getHttpServer())
        .get(`/api/hotels/${hotel.id}/rooms/available`)
        .query({ checkIn: '2026-12-04', checkOut: '2026-12-01' })
        .expect(400);
      expect(JSON.stringify(response.body)).toContain('checkOut');
      expect(JSON.stringify(response.body)).not.toContain('totalStayPrice');
    });
  });

  describe('POST /api/hotel-bookings', () => {
    it('requires the authenticated registered user and rejects a client user id or total', async () => {
      const hotel = await createHotel();
      const body = {
        hotelId: hotel.id,
        checkIn: '2026-12-01',
        checkOut: '2026-12-04',
        rooms: [{ roomId: new Types.ObjectId().toString(), adults: 1, children: [] }],
        userId: new Types.ObjectId().toString(),
        total: 1,
      };
      await request(app.getHttpServer()).post('/api/hotel-bookings').send(body).expect(401);
      const moderator = await login(UserRole.HotelModerator, hotel.id);
      await request(app.getHttpServer()).post('/api/hotel-bookings').set('Cookie', moderator).send(body).expect(403);
      const guest = await login(UserRole.RegisteredUser);
      const rejected = await request(app.getHttpServer()).post('/api/hotel-bookings').set('Cookie', guest).send(body).expect(400);
      expect(JSON.stringify(rejected.body)).toContain('userId');
      expect(JSON.stringify(rejected.body)).toContain('total');
      const noAdult = await request(app.getHttpServer()).post('/api/hotel-bookings').set('Cookie', guest).send({
        hotelId: hotel.id,
        checkIn: '2026-12-01',
        checkOut: '2026-12-04',
        rooms: [{ roomId: new Types.ObjectId().toString(), adults: 0, children: [4] }],
      }).expect(400);
      expect(JSON.stringify(noAdult.body)).toContain('adult');
      expect(await reservations.countDocuments()).toBe(0);
    });
  });

  describe('GET /api/hotel-bookings', () => {
    it('lists only the caller’s reservations and refuses another user’s details', async () => {
      const hotel = await createHotel('Nile View');
      const cookie = await login(UserRole.RegisteredUser);
      const ownerId = cookie.replace('access_token=token-', '');
      const other = await login(UserRole.RegisteredUser);
      await reservations.create({
        bookingReference: 'JKLM6789',
        userId: new Types.ObjectId(ownerId),
        hotelId: new Types.ObjectId(hotel.id),
        cityId: 'cairo',
        cityName: 'Cairo',
        countryCode: 'EG',
        countryName: 'Egypt',
        checkIn: '2026-12-01',
        checkOut: '2026-12-04',
        nights: 3,
        rooms: [{
          roomId: new Types.ObjectId(), name: '201', type: 'Double', beds: 1, maxOccupancy: 2,
          adults: 2, children: [], pricePerNight: 10000, currency: 'EGP', totalStayPrice: 30000,
        }],
        status: HotelReservationStatus.Confirmed,
        totalAmount: { value: 30000, currency: 'EGP' },
        holdExpiresAt: new Date('2026-11-20T12:10:00.000Z'),
      });

      await request(app.getHttpServer()).get('/api/hotel-bookings').expect(401);
      await request(app.getHttpServer()).get('/api/hotel-bookings').set('Cookie', await login(UserRole.HotelModerator, hotel.id)).expect(403);
      const rejected = await request(app.getHttpServer()).get('/api/hotel-bookings').query({ userId: other.replace('access_token=token-', '') }).set('Cookie', cookie).expect(400);
      expect(JSON.stringify(rejected.body)).toContain('userId');
      const listed = await request(app.getHttpServer()).get('/api/hotel-bookings').set('Cookie', cookie).expect(200);
      expect(listed.body.upcoming).toHaveLength(1);
      expect(listed.body.past).toEqual([]);
      expect(listed.body.cancelled).toEqual([]);
      expect(listed.body.upcoming[0]).toMatchObject({
        bookingReference: 'JKLM6789', status: 'Confirmed', hotelName: 'Nile View', totalAmount: { value: 30000, currency: 'EGP' },
      });
      expect(listed.body.upcoming[0].userId).toBeUndefined();
      const empty = await request(app.getHttpServer()).get('/api/hotel-bookings').set('Cookie', other).expect(200);
      expect(empty.body).toEqual({ upcoming: [], past: [], cancelled: [] });

      const id = listed.body.upcoming[0].id as string;
      await request(app.getHttpServer()).get(`/api/hotel-bookings/${id}`).set('Cookie', cookie).expect(200);
      await request(app.getHttpServer()).get(`/api/hotel-bookings/${id}`).set('Cookie', other).expect(404);
      await request(app.getHttpServer()).get(`/api/hotel-bookings/${id}`).set('Cookie', await login(UserRole.Administrator)).expect(200);
      await request(app.getHttpServer()).get('/api/hotel-bookings/not-an-id').set('Cookie', cookie).expect(404);
    });
  });

  describe('GET /api/hotels/:id/reservations', () => {
    it('lets only the assigned hotel moderator list that hotel’s reservations', async () => {
      const hotel = await createHotel('Nile View');
      const other = await createHotel('Desert View');
      const moderator = await login(UserRole.HotelModerator, hotel.id);
      const outsider = await login(UserRole.HotelModerator, other.id);
      const guest = await users.create({
        name: 'Traveler Moscow', email: `${new Types.ObjectId()}@example.com`, passwordHash: 'hash',
        role: UserRole.RegisteredUser, termsAndPrivacyConsent: true,
      });
      await reservations.create({
        bookingReference: 'ABCD2345',
        userId: guest._id,
        hotelId: new Types.ObjectId(hotel.id),
        cityId: 'cairo',
        cityName: 'Cairo',
        countryCode: 'EG',
        countryName: 'Egypt',
        checkIn: '2026-12-01',
        checkOut: '2026-12-04',
        nights: 3,
        rooms: [{
          roomId: new Types.ObjectId(), name: '201', type: 'Double', beds: 1, maxOccupancy: 2,
          adults: 2, children: [7], pricePerNight: 10000, currency: 'EGP', totalStayPrice: 30000,
        }],
        status: HotelReservationStatus.Confirmed,
        totalAmount: { value: 30000, currency: 'EGP' },
        holdExpiresAt: new Date('2026-11-20T12:10:00.000Z'),
      });

      await request(app.getHttpServer()).get(`/api/hotels/${hotel.id}/reservations`).expect(401);
      await request(app.getHttpServer()).get(`/api/hotels/${hotel.id}/reservations`).set('Cookie', await login(UserRole.RegisteredUser)).expect(403);
      await request(app.getHttpServer()).get(`/api/hotels/${hotel.id}/reservations`).set('Cookie', await login(UserRole.Administrator)).expect(403);
      await request(app.getHttpServer()).get(`/api/hotels/${hotel.id}/reservations`).set('Cookie', outsider).expect(403);
      const rejected = await request(app.getHttpServer()).get(`/api/hotels/${hotel.id}/reservations`).query({ userId: new Types.ObjectId().toString() }).set('Cookie', moderator).expect(400);
      expect(JSON.stringify(rejected.body)).toContain('userId');

      const listed = await request(app.getHttpServer()).get(`/api/hotels/${hotel.id}/reservations`).set('Cookie', moderator).expect(200);
      expect(listed.body.items).toEqual([
        expect.objectContaining({
          bookingReference: 'ABCD2345',
          guestName: 'Traveler Moscow',
          status: 'Confirmed',
          checkIn: '2026-12-01',
          checkOut: '2026-12-04',
          rooms: [expect.objectContaining({ name: '201', adults: 2, children: [7] })],
        }),
      ]);
      expect(listed.body.items[0].userId).toBeUndefined();
      expect(listed.body.items[0].guestEmail).toBeUndefined();
      const empty = await request(app.getHttpServer()).get(`/api/hotels/${other.id}/reservations`).set('Cookie', outsider).expect(200);
      expect(empty.body).toEqual({ items: [] });
    });
  });

  describe('hotel reviews (HTL-23)', () => {
    it('rejects an invalid rating, a long review, and a review of a stay that is not completed', async () => {
      const cookie = await login(UserRole.RegisteredUser);
      const userId = cookie.replace('access_token=token-', '');
      const hotel = await createHotel('Nile View');
      const future = await reservations.create(reviewReservation('NPQR2345', userId, hotel.id, HotelReservationStatus.Confirmed, '2026-12-01', '2026-12-04'));
      const unpaid = await reservations.create(reviewReservation('STUV2345', userId, hotel.id, HotelReservationStatus.PendingPayment, '2026-11-01', '2026-11-10'));
      const other = await reservations.create(reviewReservation('WXYZ2345', new Types.ObjectId().toString(), hotel.id, HotelReservationStatus.Completed, '2026-11-01', '2026-11-10'));

      await request(app.getHttpServer()).post(`/api/hotel-bookings/${future.id}/review`).send({ rating: 5 }).expect(401);
      await request(app.getHttpServer()).post(`/api/hotel-bookings/${future.id}/review`).set('Cookie', await login(UserRole.HotelModerator)).send({ rating: 5 }).expect(403);
      const rating = await request(app.getHttpServer()).post(`/api/hotel-bookings/${future.id}/review`).set('Cookie', cookie).send({ rating: 6 }).expect(400);
      expect(JSON.stringify(rating.body)).toContain('rating');
      const fraction = await request(app.getHttpServer()).post(`/api/hotel-bookings/${future.id}/review`).set('Cookie', cookie).send({ rating: 1.5 }).expect(400);
      expect(JSON.stringify(fraction.body)).toContain('rating');
      const text = await request(app.getHttpServer()).post(`/api/hotel-bookings/${future.id}/review`).set('Cookie', cookie).send({ rating: 5, text: 'a'.repeat(1001) }).expect(400);
      expect(JSON.stringify(text.body)).toContain('text');
      const clientUser = await request(app.getHttpServer()).post(`/api/hotel-bookings/${future.id}/review`).set('Cookie', cookie).send({ rating: 5, userId }).expect(400);
      expect(JSON.stringify(clientUser.body)).toContain('userId');
      await request(app.getHttpServer()).post(`/api/hotel-bookings/${future.id}/review`).set('Cookie', cookie).send({ rating: 5 }).expect(409);
      await request(app.getHttpServer()).post(`/api/hotel-bookings/${unpaid.id}/review`).set('Cookie', cookie).send({ rating: 5 }).expect(409);
      await request(app.getHttpServer()).post(`/api/hotel-bookings/${other.id}/review`).set('Cookie', cookie).send({ rating: 5 }).expect(404);
      await request(app.getHttpServer()).patch(`/api/reviews/${new Types.ObjectId().toString()}`).send({ rating: 4 }).expect(401);
      await request(app.getHttpServer()).delete(`/api/reviews/${new Types.ObjectId().toString()}`).set('Cookie', await login(UserRole.HotelModerator)).expect(403);

      const stillConfirmed = await reservations.findById(future.id);
      expect(stillConfirmed?.status).toBe('Confirmed');
    });
  });

  describe('POST /api/reviews/:id/reply', () => {
    it('saves the assigned moderator reply and rejects another hotel or an invalid review', async () => {
      const hotel = await createHotel('Nile View');
      const other = await createHotel('Desert');
      await hotels.updateOne({ _id: hotel.id }, { $set: { averageRating: 5, reviewCount: 1 } });
      const review = await reviews.create({
        hotelId: hotel.id,
        userId: new Types.ObjectId(),
        reservationId: new Types.ObjectId(),
        rating: 5,
        text: 'Quiet and clean',
      });
      const moderator = await login(UserRole.HotelModerator, hotel.id);
      const stranger = await login(UserRole.HotelModerator, other.id);

      await request(app.getHttpServer()).post(`/api/reviews/${review.id}/reply`).send({ text: 'Thanks' }).expect(401);
      await request(app.getHttpServer()).post(`/api/reviews/${review.id}/reply`).set('Cookie', await login(UserRole.RegisteredUser)).send({ text: 'Thanks' }).expect(403);
      await request(app.getHttpServer()).post(`/api/reviews/${review.id}/reply`).set('Cookie', stranger).send({ text: 'Thanks' }).expect(403);
      await request(app.getHttpServer()).post('/api/reviews/not-an-id/reply').set('Cookie', moderator).send({ text: 'Thanks' }).expect(404);
      await request(app.getHttpServer()).post(`/api/reviews/${new Types.ObjectId().toString()}/reply`).set('Cookie', moderator).send({ text: 'Thanks' }).expect(404);
      const blank = await request(app.getHttpServer()).post(`/api/reviews/${review.id}/reply`).set('Cookie', moderator).send({ text: '   ' }).expect(400);
      expect(JSON.stringify(blank.body)).toContain('text');
      const extra = await request(app.getHttpServer()).post(`/api/reviews/${review.id}/reply`).set('Cookie', moderator).send({ text: 'Thanks', hotelId: other.id }).expect(400);
      expect(JSON.stringify(extra.body)).toContain('hotelId');

      const saved = await request(app.getHttpServer()).post(`/api/reviews/${review.id}/reply`).set('Cookie', moderator).send({ text: '  Thank you  ' }).expect(201);
      expect(saved.body).toEqual({ reviewId: review.id, text: 'Thank you', createdAt: expect.any(String) });
      expect(saved.body.moderatorId).toBeUndefined();

      const listed = await request(app.getHttpServer()).get(`/api/hotels/${hotel.id}/reviews`).expect(200);
      expect(listed.body.items).toEqual([expect.objectContaining({
        id: review.id,
        text: 'Quiet and clean',
        reply: { text: 'Thank you', createdAt: saved.body.createdAt },
      })]);
      expect(listed.body.items[0].reply.moderatorId).toBeUndefined();
      const details = await request(app.getHttpServer()).get(`/api/hotels/${hotel.id}`).expect(200);
      expect(details.body.reviews[0].reply).toEqual({ text: 'Thank you', createdAt: saved.body.createdAt });
      await request(app.getHttpServer()).post(`/api/reviews/${review.id}/reply`).set('Cookie', moderator).send({ text: 'Again' }).expect(409);
    });
  });

  describe('GET /api/hotels/:id/reviews', () => {
    it('returns the maintained rating and a newest-first page to guests and registered users', async () => {
      const hotel = await createHotel('Nile View');
      const empty = await request(app.getHttpServer()).get(`/api/hotels/${hotel.id}/reviews`).expect(200);
      expect(empty.body).toEqual({
        averageRating: null, reviewCount: 0, items: [], total: 0, page: 1, limit: 10, totalPages: 0,
      });
      const signedIn = await request(app.getHttpServer()).get(`/api/hotels/${hotel.id}/reviews`).set('Cookie', await login(UserRole.RegisteredUser)).expect(200);
      expect(signedIn.body.reviewCount).toBe(0);

      await hotels.updateOne({ _id: hotel.id }, { $set: { averageRating: 4.5, reviewCount: 2 } });
      const older = await reviews.create({
        hotelId: hotel.id, userId: new Types.ObjectId(), reservationId: new Types.ObjectId(), rating: 5, text: 'Older',
      });
      const newer = await reviews.create({
        hotelId: hotel.id, userId: new Types.ObjectId(), reservationId: new Types.ObjectId(), rating: 4, text: 'Newer',
      });
      await reviews.collection.updateOne({ _id: older._id }, { $set: { createdAt: new Date('2026-11-01T00:00:00.000Z') } });
      await reviews.collection.updateOne({ _id: newer._id }, { $set: { createdAt: new Date('2026-11-02T00:00:00.000Z') } });

      const listed = await request(app.getHttpServer()).get(`/api/hotels/${hotel.id}/reviews`).query({ page: 1, limit: 1 }).expect(200);
      expect(listed.body).toMatchObject({ averageRating: 4.5, reviewCount: 2, total: 2, page: 1, limit: 1, totalPages: 2 });
      expect(listed.body.items).toEqual([expect.objectContaining({ rating: 4, text: 'Newer' })]);
      expect(listed.body.items[0].userId).toBeUndefined();
      expect(listed.body.items[0].reservationId).toBeUndefined();
      const rejected = await request(app.getHttpServer()).get(`/api/hotels/${hotel.id}/reviews`).query({ userId: new Types.ObjectId().toString() }).expect(400);
      expect(JSON.stringify(rejected.body)).toContain('userId');
      await request(app.getHttpServer()).get(`/api/hotels/${hotel.id}/reviews`).query({ limit: 51 }).expect(400);
      await request(app.getHttpServer()).get('/api/hotels/not-an-id/reviews').expect(404);
    });
  });
});

function reviewReservation(bookingReference: string, userId: string, hotelId: string, status: HotelReservationStatus, checkIn: string, checkOut: string) {
  return {
    bookingReference,
    userId: new Types.ObjectId(userId),
    hotelId: new Types.ObjectId(hotelId),
    cityId: 'cairo',
    cityName: 'Cairo',
    countryCode: 'EG',
    countryName: 'Egypt',
    checkIn,
    checkOut,
    nights: 2,
    rooms: [{
      roomId: new Types.ObjectId(), name: '201', type: 'Double', beds: 1, maxOccupancy: 2,
      adults: 2, children: [], pricePerNight: 10000, currency: 'EGP', totalStayPrice: 20000,
    }],
    status,
    totalAmount: { value: 20000, currency: 'EGP' },
    holdExpiresAt: new Date('2026-11-20T12:10:00.000Z'),
  };
}
