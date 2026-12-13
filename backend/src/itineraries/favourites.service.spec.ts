import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Connection, Model, Types } from 'mongoose';
import { ProviderStatus } from '../common/provider-status';
import { UserRole } from '../modules/auth/schemas/user.schema';
import { Hotel } from '../modules/hotels/schemas/hotel.schema';
import { HotelsService } from '../modules/hotels/hotels.service';
import { ItinerariesService } from './itineraries.service';
import {
  Favourite,
  FavouriteSchema,
  FavouriteType,
} from './schemas/favourite.schema';
import { HotelSchema } from '../modules/hotels/schemas/hotel.schema';
import { FavouritesService } from './favourites.service';
import type { AuthenticatedUser } from '../modules/auth/auth-session.service';

jest.setTimeout(120_000);

describe('FavouritesService (BON-02)', () => {
  let mongo: MongoMemoryServer;
  let connection: Connection;
  let favourites: Model<Favourite>;
  let hotels: Model<Hotel>;
  let hotelsService: { findById: jest.Mock };
  let itineraries: { publicDetail: jest.Mock };
  let service: FavouritesService;
  const userId = new Types.ObjectId().toString();
  const otherUserId = new Types.ObjectId().toString();
  const actor = (id = userId, role = UserRole.RegisteredUser): AuthenticatedUser => ({
    id,
    name: 'Test User',
    email: 'test@example.com',
    role,
    mustChangePassword: false,
  });

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await mongoose
      .createConnection(mongo.getUri(), { dbName: 'wayora-favourites-test' })
      .asPromise();
    favourites = connection.model(
      Favourite.name,
      FavouriteSchema,
    ) as unknown as Model<Favourite>;
    hotels = connection.model(Hotel.name, HotelSchema) as unknown as Model<Hotel>;
  });

  beforeEach(async () => {
    await connection.dropDatabase();
    hotelsService = {
      findById: jest.fn(async (id: string) => ({ id, name: 'Nile View' })),
    };
    itineraries = {
      publicDetail: jest.fn(async (id: string) => ({
        _id: id,
        title: 'Cairo trip',
        visibility: 'Public',
      })),
    };
    service = new FavouritesService(
      favourites,
      hotels,
      hotelsService as unknown as HotelsService,
      itineraries as unknown as ItinerariesService,
    );
  });

  afterAll(async () => {
    await connection?.close();
    await mongo?.stop();
  });

  async function createHotel(
    status = ProviderStatus.Active,
  ): Promise<Types.ObjectId> {
    const [hotel] = await hotels.create([
      {
        name: 'Nile View',
        address: 'Corniche',
        cityId: 'cairo',
        countryCode: 'EG',
        description: 'Hotel',
        photos: [],
        starClassification: 4,
        amenities: [],
        status,
      },
    ]);
    return hotel._id;
  }

  it('saves an existing active hotel idempotently and scopes it to the user', async () => {
    const hotelId = await createHotel();
    await expect(
      service.saveHotel(actor(), hotelId.toString()),
    ).resolves.toMatchObject({
      type: FavouriteType.Hotel,
      itemId: hotelId.toString(),
      item: { name: 'Nile View' },
    });
    await service.saveHotel(actor(), hotelId.toString());
    await service.saveHotel(
      actor(otherUserId),
      hotelId.toString(),
    );
    expect(await favourites.countDocuments({ itemId: hotelId })).toBe(2);
    expect(
      await favourites.countDocuments({ ownerId: new Types.ObjectId(userId) }),
    ).toBe(1);
  });

  it('rejects missing and deactivated hotels', async () => {
    await expect(
      service.saveHotel(actor(), new Types.ObjectId().toString()),
    ).rejects.toBeInstanceOf(NotFoundException);
    const hotelId = await createHotel(ProviderStatus.Deactivated);
    await expect(
      service.saveHotel(actor(), hotelId.toString()),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('saves only public itineraries through the shared public-detail visibility rules', async () => {
    const itineraryId = new Types.ObjectId().toString();
    await expect(
      service.saveItinerary(actor(), itineraryId),
    ).resolves.toMatchObject({
      type: FavouriteType.Itinerary,
      itemId: itineraryId,
      item: { title: 'Cairo trip' },
    });
    itineraries.publicDetail.mockRejectedValueOnce(
      new NotFoundException('Itinerary not found'),
    );
    await expect(
      service.saveItinerary(actor(), new Types.ObjectId().toString()),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(itineraries.publicDetail).toHaveBeenCalledWith(itineraryId);
  });

  it('lists own saved entries and safely omits references that later become unavailable', async () => {
    const hotelId = await createHotel();
    const itineraryId = new Types.ObjectId();
    await service.saveHotel(actor(), hotelId.toString());
    await service.saveItinerary(actor(), itineraryId.toString());
    itineraries.publicDetail.mockRejectedValueOnce(
      new NotFoundException('Hidden itinerary'),
    );
    const page = await service.list(actor());
    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toMatchObject({
      type: FavouriteType.Hotel,
      item: { name: 'Nile View' },
    });
    expect(page.items[0]).not.toHaveProperty('ownerId');
  });

  it('removes only the caller’s relation and is safe to repeat', async () => {
    const hotelId = await createHotel();
    await service.saveHotel(actor(), hotelId.toString());
    await service.saveHotel(
      actor(otherUserId),
      hotelId.toString(),
    );
    await expect(
      service.remove(actor(), 'hotel', hotelId.toString()),
    ).resolves.toEqual({ removed: true });
    await service.remove(actor(), 'hotel', hotelId.toString());
    expect(await favourites.countDocuments({ itemId: hotelId })).toBe(1);
  });

  it('rejects moderator and administrator access', async () => {
    await expect(
      service.list(actor(userId, UserRole.HotelModerator)),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.list(actor(userId, UserRole.Administrator)),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
