import {
  INestApplication,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Connection, Model, Types } from 'mongoose';
import request from 'supertest';
import { App } from 'supertest/types';
import { Hotel } from '../src/modules/hotels/schemas/hotel.schema';
import { HotelSchema } from '../src/modules/hotels/schemas/hotel.schema';
import { ProviderStatus } from '../src/common/provider-status';
import { AuthSessionService } from '../src/modules/auth/auth-session.service';
import { UserRole } from '../src/modules/auth/schemas/user.schema';
import { AccessTokenGuard } from '../src/modules/auth/access-token.guard';
import { RoleGuard } from '../src/modules/authorization/role.guard';
import { AuthorizationModule } from '../src/modules/authorization/authorization.module';
import { HotelsService } from '../src/modules/hotels/hotels.service';
import { ItinerariesService } from '../src/itineraries/itineraries.service';
import {
  Favourite,
  FavouriteSchema,
} from '../src/itineraries/schemas/favourite.schema';
import { FavouritesController } from '../src/itineraries/favourites.controller';
import { FavouritesService } from '../src/itineraries/favourites.service';
import { validationExceptionFactory } from '../src/common/validation/validation-error.util';

jest.setTimeout(120_000);

describe('Favourites API (BON-02)', () => {
  let mongo: MongoMemoryServer;
  let connection: Connection;
  let hotels: Model<Hotel>;
  let favourites: Model<Favourite>;
  let app: INestApplication<App>;
  const userId = new Types.ObjectId().toString();
  let hotelId: string;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await mongoose
      .createConnection(mongo.getUri(), {
        dbName: 'wayora-favourites-api-test',
      })
      .asPromise();
    hotels = connection.model(Hotel.name, HotelSchema) as Model<Hotel>;
    favourites = connection.model(
      Favourite.name,
      FavouriteSchema,
    ) as Model<Favourite>;
  });

  beforeEach(async () => {
    await connection.dropDatabase();
    const hotel = await hotels.create({
      name: 'Nile View',
      address: 'Corniche',
      cityId: 'cairo',
      countryCode: 'EG',
      description: 'Hotel',
      photos: [],
      starClassification: 4,
      amenities: [],
      status: ProviderStatus.Active,
    });
    hotelId = hotel._id.toString();
    const fixture = await Test.createTestingModule({
      imports: [AuthorizationModule],
      controllers: [FavouritesController],
      providers: [
        FavouritesService,
        AccessTokenGuard,
        RoleGuard,
        Reflector,
        { provide: getModelToken(Favourite.name), useValue: favourites },
        { provide: getModelToken(Hotel.name), useValue: hotels },
        {
          provide: HotelsService,
          useValue: {
            findById: jest.fn(async (id: string) => ({
              id,
              name: 'Nile View',
            })),
          },
        },
        {
          provide: ItinerariesService,
          useValue: {
            publicDetail: jest.fn(async (id: string) => ({
              _id: id,
              title: 'Public trip',
            })),
          },
        },
        {
          provide: AuthSessionService,
          useValue: {
            authenticateAccessToken: jest.fn(async (token: string) => {
              if (token === 'invalid') throw new UnauthorizedException();
              return {
                id: userId,
                name: 'Test User',
                email: 'test@example.com',
                role:
                  token === 'moderator'
                    ? UserRole.HotelModerator
                    : UserRole.RegisteredUser,
                mustChangePassword: false,
              };
            }),
          },
        },
      ],
    }).compile();
    app = fixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
        exceptionFactory: validationExceptionFactory,
      }),
    );
    await app.init();
  });

  afterEach(async () => app.close());

  afterAll(async () => {
    await connection?.close();
    await mongo?.stop();
  });

  it('lets a registered user save, list, and remove their hotel favourite', async () => {
    await request(app.getHttpServer())
      .post(`/api/favourites/hotels/${hotelId}`)
      .set('Cookie', 'access_token=registered')
      .expect(200);
    const listed = await request(app.getHttpServer())
      .get('/api/favourites')
      .set('Cookie', 'access_token=registered')
      .expect(200);
    expect(listed.body.items).toHaveLength(1);
    expect(listed.body.items[0]).toMatchObject({
      type: 'hotel',
      itemId: hotelId,
      item: { name: 'Nile View' },
    });
    await request(app.getHttpServer())
      .delete(`/api/favourites/hotels/${hotelId}`)
      .set('Cookie', 'access_token=registered')
      .expect(200, { removed: true });
    await expectCount(0);
  });

  it('ignores unknown query parameters because the favourites list has no query contract', async () => {
    await request(app.getHttpServer())
      .post(`/api/favourites/hotels/${hotelId}`)
      .set('Cookie', 'access_token=registered')
      .expect(200);

    const listed = await request(app.getHttpServer())
      .get('/api/favourites?unexpectedField=bad')
      .set('Cookie', 'access_token=registered')
      .expect(200);

    expect(listed.body.items).toHaveLength(1);
    expect(listed.body.items[0]).toMatchObject({ type: 'hotel', itemId: hotelId });
  });

  it.each([
    ['/api/favourites/hotels/000000000000000000000000', 'hotel'],
    ['/api/favourites/itineraries/000000000000000000000000', 'itinerary'],
  ])('idempotently removes an unsaved favourite through %s', async (path) => {
    await request(app.getHttpServer())
      .delete(path)
      .set('Cookie', 'access_token=registered')
      .expect(200, { removed: true });
    expect(await favourites.countDocuments({ ownerId: new Types.ObjectId(userId) })).toBe(0);
  });

  it('rejects missing authentication and non-registered roles', async () => {
    await request(app.getHttpServer()).get('/api/favourites').expect(401);
    await request(app.getHttpServer())
      .get('/api/favourites')
      .set('Cookie', 'access_token=invalid')
      .expect(401);
    await request(app.getHttpServer())
      .post(`/api/favourites/hotels/${hotelId}`)
      .set('Cookie', 'access_token=moderator')
      .expect(403);
    await expectCount(0);
  });

  it('rejects unavailable hotels through the HTTP endpoint', async () => {
    await hotels.updateOne(
      { _id: hotelId },
      { $set: { status: ProviderStatus.Deactivated } },
    );
    await request(app.getHttpServer())
      .post(`/api/favourites/hotels/${hotelId}`)
      .set('Cookie', 'access_token=registered')
      .expect(404);
    await expectCount(0);
  });

  async function expectCount(count: number): Promise<void> {
    expect(
      await favourites.countDocuments({ ownerId: new Types.ObjectId(userId) }),
    ).toBe(count);
  }
});
