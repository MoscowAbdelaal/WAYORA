import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Connection, Model, Types } from 'mongoose';
import { ProviderStatus } from '../../common/provider-status';
import { City, CitySchema } from '../../common/reference/city.schema';
import { Country, CountrySchema } from '../../common/reference/country.schema';
import type { AuthenticatedUser } from '../auth/auth-session.service';
import { AccountStatus, User, UserRole, UserSchema } from '../auth/schemas/user.schema';
import { ResourceAccessPolicy } from '../authorization/resource-access.policy';
import { MediaEntityType, UploadedMediaFile } from '../media/media.constants';
import { MediaUploadService } from '../media/media-upload.service';
import { CreateHotelDto } from './dto/create-hotel.dto';
import { HotelsService } from './hotels.service';
import { Hotel, HotelSchema } from './schemas/hotel.schema';
import { HotelReview, HotelReviewSchema } from './schemas/hotel-review.schema';
import { HotelRoomAvailability } from './hotel-room-availability';

jest.setTimeout(120_000);

describe('HotelsService (HTL-01)', () => {
  let mongo: MongoMemoryServer;
  let connection: Connection;
  let hotels: Model<Hotel>;
  let users: Model<User>;
  let cities: Model<City>;
  let countries: Model<Country>;
  let reviews: Model<HotelReview>;
  let media: { upload: jest.Mock; replaceEntityImages: jest.Mock; removeForEntity: jest.Mock };
  let service: HotelsService;
  let admin: AuthenticatedUser;
  const photo: UploadedMediaFile = { buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47]), mimetype: 'image/png', size: 4 };

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-hotels-test' }).asPromise();
    hotels = connection.model(Hotel.name, HotelSchema) as Model<Hotel>;
    users = connection.model(User.name, UserSchema) as Model<User>;
    cities = connection.model(City.name, CitySchema) as Model<City>;
    countries = connection.model(Country.name, CountrySchema) as Model<Country>;
    reviews = connection.model(HotelReview.name, HotelReviewSchema) as Model<HotelReview>;
  });

  beforeEach(async () => {
    await connection.dropDatabase();
    await Promise.all([cities.createIndexes(), countries.createIndexes()]);
    await countries.create([
      { code: 'EG', name: 'Egypt', currency: 'EGP' },
      { code: 'AE', name: 'United Arab Emirates', currency: 'AED' },
    ]);
    await cities.create([
      { city_id: 'cairo', name: 'Cairo', country_code: 'EG' },
      { city_id: 'dubai', name: 'Dubai', country_code: 'AE' },
    ]);
    let assetCounter = 0;
    const asset = (entityId: string, count = 1) => {
      const images = Array.from({ length: count }, () => {
        assetCounter += 1;
        return { id: `asset-${assetCounter}`, entityId, url: `http://localhost:4000/api/media/files/hotel-${assetCounter}.png` };
      });
      return { images };
    };
    media = {
      upload: jest.fn(async (_type: MediaEntityType, entityId: string, _owner: string, files: UploadedMediaFile[]) =>
        asset(entityId, files.length),
      ),
      replaceEntityImages: jest.fn(async (_type: MediaEntityType, entityId: string, _owner: string, files: UploadedMediaFile[]) =>
        asset(entityId, files.length),
      ),
      removeForEntity: jest.fn().mockResolvedValue({ message: 'Image removed successfully' }),
    };
    service = new HotelsService(
      media as unknown as MediaUploadService,
      new ResourceAccessPolicy(),
      hotels,
      users,
      cities,
      countries,
      reviews,
    );
    admin = await account(UserRole.Administrator);
  });

  afterAll(async () => {
    await connection?.close();
    await mongo?.stop();
  });

  async function account(role: UserRole, assignedProviderId: Types.ObjectId | null = null): Promise<AuthenticatedUser> {
    const user = await users.create({
      name: `${role} user`,
      email: `${new Types.ObjectId()}@example.com`,
      passwordHash: 'hash',
      role,
      termsAndPrivacyConsent: true,
      assignedProviderId,
    });
    return { id: user.id, name: user.name, email: user.email, role, mustChangePassword: false };
  }

  function input(overrides: Partial<CreateHotelDto> = {}): CreateHotelDto {
    return {
      name: 'Nile View Hotel',
      address: '12 Corniche El Nil',
      cityId: 'cairo',
      countryCode: 'EG',
      description: 'A riverside hotel near downtown Cairo.',
      starClassification: 4,
      amenities: ['Wi-Fi', 'Pool'],
      ...overrides,
    };
  }

  describe('create', () => {
    it('stores a valid profile with canonical city and country and GEN-08 photos', async () => {
      const created = await service.create(admin, input(), [photo]);

      expect(media.upload).toHaveBeenCalledWith(MediaEntityType.Hotel, created.id, admin.id, [photo]);
      expect(created).toEqual({
        id: expect.any(String),
        name: 'Nile View Hotel',
        address: '12 Corniche El Nil',
        city: { city_id: 'cairo', name: 'Cairo' },
        country: { code: 'EG', name: 'Egypt' },
        description: 'A riverside hotel near downtown Cairo.',
        photos: [{ assetId: 'asset-1', url: 'http://localhost:4000/api/media/files/hotel-1.png' }],
        starClassification: 4,
        amenities: ['Wi-Fi', 'Pool'],
      });
      expect(await hotels.findById(created.id).lean()).toMatchObject({
        name: 'Nile View Hotel',
        cityId: 'cairo',
        countryCode: 'EG',
        status: ProviderStatus.Active,
      });
      expect(await service.findById(created.id)).toEqual(created);
    });

    it('rejects a missing photo and an unknown or mismatched location before uploading', async () => {
      await expect(service.create(admin, input(), undefined)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(admin, input({ cityId: 'paris' }), [photo])).rejects.toMatchObject({
        response: { errors: [{ field: 'cityId' }] },
      });
      await expect(service.create(admin, input({ countryCode: 'AE' }), [photo])).rejects.toMatchObject({
        response: { errors: [{ field: 'countryCode' }] },
      });
      expect(media.upload).not.toHaveBeenCalled();
      expect(await hotels.countDocuments()).toBe(0);
    });

    it('removes uploaded photos when the profile cannot be stored', async () => {
      jest.spyOn(hotels, 'create').mockRejectedValueOnce(new Error('write failed') as never);
      await expect(service.create(admin, input(), [photo])).rejects.toThrow('write failed');
      expect(media.removeForEntity).toHaveBeenCalledWith('asset-1', MediaEntityType.Hotel, expect.any(String));
    });

    it('reports that hotel profiles are unavailable without a database', async () => {
      const offline = new HotelsService(media as unknown as MediaUploadService, new ResourceAccessPolicy());
      await expect(offline.create(admin, input(), [photo])).rejects.toBeInstanceOf(ServiceUnavailableException);
    });
  });

  describe('update', () => {
    it('lets the assigned moderator change the profile and reads the change back', async () => {
      const created = await service.create(admin, input(), [photo]);
      const moderator = await account(UserRole.HotelModerator, new Types.ObjectId(created.id));

      const updated = await service.update(
        moderator,
        created.id,
        { name: 'Nile View Suites', starClassification: 5, cityId: 'dubai', countryCode: 'AE' },
        [photo, photo],
      );

      expect(updated.name).toBe('Nile View Suites');
      expect(updated.starClassification).toBe(5);
      expect(updated.city).toEqual({ city_id: 'dubai', name: 'Dubai' });
      expect(updated.country).toEqual({ code: 'AE', name: 'United Arab Emirates' });
      expect(updated.photos).toHaveLength(2);
      expect(updated.address).toBe(created.address);
      expect(await service.findById(created.id)).toEqual(updated);
    });

    it('rejects another hotel, a missing assignment, and a non-moderator', async () => {
      const created = await service.create(admin, input(), [photo]);
      const other = await service.create(admin, input({ name: 'Other Hotel' }), [photo]);
      const moderator = await account(UserRole.HotelModerator, new Types.ObjectId(created.id));
      const unassigned = await account(UserRole.HotelModerator);
      const stranger = await account(UserRole.RegisteredUser);

      await expect(service.update(moderator, other.id, { name: 'Taken' }, undefined)).rejects.toBeInstanceOf(ForbiddenException);
      await expect(service.update(unassigned, created.id, { name: 'Taken' }, undefined)).rejects.toBeInstanceOf(ForbiddenException);
      await expect(service.update(stranger, created.id, { name: 'Taken' }, undefined)).rejects.toBeInstanceOf(ForbiddenException);
      expect((await hotels.findById(other.id).lean())?.name).toBe('Other Hotel');
      expect((await hotels.findById(created.id).lean())?.name).toBe('Nile View Hotel');
    });

    it('rejects an empty edit and a missing assigned hotel', async () => {
      const created = await service.create(admin, input(), [photo]);
      const moderator = await account(UserRole.HotelModerator, new Types.ObjectId(created.id));
      const missingId = new Types.ObjectId();
      const assignedToMissing = await account(UserRole.HotelModerator, missingId);
      await expect(service.update(moderator, created.id, {}, undefined)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.update(assignedToMissing, missingId.toString(), { name: 'Missing' }, undefined))
        .rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('details', () => {
    it('returns the stored profile with empty policy, reviews and no stay dates', async () => {
      const created = await service.create(admin, input(), [photo]);
      const details = await service.getDetails(created.id);

      expect(details).toMatchObject({
        id: created.id,
        name: 'Nile View Hotel',
        address: '12 Corniche El Nil',
        city: { city_id: 'cairo', name: 'Cairo' },
        country: { code: 'EG', name: 'Egypt' },
        description: 'A riverside hotel near downtown Cairo.',
        starClassification: 4,
        amenities: ['Wi-Fi', 'Pool'],
        checkInTime: null,
        checkOutTime: null,
        cancellationPolicy: { configured: false, tiers: [] },
        averageRating: null,
        reviewCount: 0,
        reviews: [],
        roomAvailability: { status: 'dates-required' },
      });
      expect(details.photos).toHaveLength(1);
    });

    it('returns saved check-in times, cancellation tiers and reviews', async () => {
      const created = await service.create(admin, input(), [photo]);
      await hotels.updateOne(
        { _id: created.id },
        {
          $set: {
            checkInTime: '15:00',
            checkOutTime: '11:00',
            cancellationPolicy: {
              version: 1,
              tiers: [
                { daysBeforeCheckIn: 1, refundPercentage: 0 },
                { daysBeforeCheckIn: 7, refundPercentage: 50 },
              ],
            },
          },
        },
      );
      await reviews.create({ hotelId: created.id, userId: new Types.ObjectId(), reservationId: new Types.ObjectId(), rating: 4, text: 'Comfortable rooms' });
      await reviews.create({ hotelId: created.id, userId: new Types.ObjectId(), reservationId: new Types.ObjectId(), rating: 5, text: 'Excellent location' });

      const details = await service.getDetails(created.id);
      expect(details.checkInTime).toBe('15:00');
      expect(details.checkOutTime).toBe('11:00');
      expect(details.cancellationPolicy).toEqual({
        configured: true,
        tiers: [
          { daysBeforeCheckIn: 7, refundPercentage: 50 },
          { daysBeforeCheckIn: 1, refundPercentage: 0 },
        ],
      });
      expect(details.averageRating).toBe(4.5);
      expect(details.reviewCount).toBe(2);
      expect(details.reviews.map((review) => review.text)).toEqual(['Excellent location', 'Comfortable rooms']);
    });

    it('asks room management for rooms that cover the whole stay and does not invent any', async () => {
      const created = await service.create(admin, input(), [photo]);
      const availability: HotelRoomAvailability = {
        roomsForStay: jest.fn().mockResolvedValue([{ id: 'room-1', name: 'Nile Suite', type: 'Suite' }]),
      };
      const connected = new HotelsService(
        media as unknown as MediaUploadService,
        new ResourceAccessPolicy(),
        hotels,
        users,
        cities,
        countries,
        reviews,
        availability,
      );

      await expect(connected.getDetails(created.id, { checkIn: '2026-12-01', checkOut: '2026-12-04' })).resolves.toMatchObject({
        roomAvailability: {
          status: 'ready',
          checkIn: '2026-12-01',
          checkOut: '2026-12-04',
          rooms: [{ id: 'room-1', name: 'Nile Suite', type: 'Suite' }],
        },
      });
      expect(availability.roomsForStay).toHaveBeenCalledWith(created.id, '2026-12-01', '2026-12-04');

      await expect(service.getDetails(created.id, { checkIn: '2026-12-01', checkOut: '2026-12-04' })).resolves.toMatchObject({
        roomAvailability: { status: 'unavailable', checkIn: '2026-12-01', checkOut: '2026-12-04' },
      });
    });

    it('rejects an unknown hotel and invalid stay dates', async () => {
      const created = await service.create(admin, input(), [photo]);
      await expect(service.getDetails(new Types.ObjectId().toString())).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.getDetails('not-an-id')).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.getDetails(created.id, { checkIn: '2026-12-01' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.getDetails(created.id, { checkIn: '2026-02-31', checkOut: '2026-03-02' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.getDetails(created.id, { checkIn: '2026-12-05', checkOut: '2026-12-01' })).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('standard times', () => {
    it('saves check-in and check-out for the assigned hotel and exposes them to details and later workflows', async () => {
      const created = await service.create(admin, input(), [photo]);
      const moderator = await account(UserRole.HotelModerator, new Types.ObjectId(created.id));

      await expect(service.standardTimes(created.id)).resolves.toEqual({ checkInTime: null, checkOutTime: null });

      const saved = await service.setStandardTimes(moderator, created.id, { checkInTime: '15:00', checkOutTime: '11:00' });
      expect(saved).toEqual({ checkInTime: '15:00', checkOutTime: '11:00' });
      await expect(service.standardTimes(created.id)).resolves.toEqual(saved);
      await expect(service.getDetails(created.id)).resolves.toMatchObject(saved);

      const updated = await service.setStandardTimes(moderator, created.id, { checkInTime: '16:00', checkOutTime: '10:30' });
      expect(updated).toEqual({ checkInTime: '16:00', checkOutTime: '10:30' });
      expect((await hotels.findById(created.id).lean())?.cancellationPolicy ?? null).toBeNull();
    });

    it('rejects invalid times and a moderator of another hotel', async () => {
      const created = await service.create(admin, input(), [photo]);
      const other = await service.create(admin, input({ name: 'Desert Inn' }), [photo]);
      const moderator = await account(UserRole.HotelModerator, new Types.ObjectId(created.id));
      const outsider = await account(UserRole.HotelModerator, new Types.ObjectId(other.id));

      await expect(service.setStandardTimes(moderator, created.id, { checkInTime: '24:00', checkOutTime: '11:00' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.setStandardTimes(moderator, created.id, { checkInTime: '15:60', checkOutTime: '11:00' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.setStandardTimes(moderator, created.id, { checkInTime: '3:00', checkOutTime: '11:00' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.setStandardTimes(outsider, created.id, { checkInTime: '15:00', checkOutTime: '11:00' })).rejects.toBeInstanceOf(ForbiddenException);
      await expect(service.standardTimes(created.id)).resolves.toEqual({ checkInTime: null, checkOutTime: null });
    });

    it('pages public reviews newest first from the maintained rating', async () => {
      const created = await service.create(admin, input(), [photo]);
      await hotels.updateOne({ _id: created.id }, { $set: { averageRating: 4.2, reviewCount: 3 } });
      const saved = await reviews.create([
        publicReview(created.id, 1, 'Old'),
        publicReview(created.id, 1, 'Mid'),
        publicReview(created.id, 1, 'New'),
      ]);
      await reviews.collection.updateOne({ _id: saved[0]._id }, { $set: { createdAt: new Date('2026-11-01T00:00:00.000Z') } });
      await reviews.collection.updateOne({ _id: saved[1]._id }, { $set: { createdAt: new Date('2026-11-02T00:00:00.000Z') } });
      await reviews.collection.updateOne({ _id: saved[2]._id }, { $set: { createdAt: new Date('2026-11-03T00:00:00.000Z') } });

      const first = await service.listReviews(created.id, { page: 1, limit: 2 });
      expect(first).toMatchObject({ averageRating: 4.2, reviewCount: 3, total: 3, page: 1, limit: 2, totalPages: 2 });
      expect(first.items.map((item) => item.text)).toEqual(['New', 'Mid']);
      expect(JSON.stringify(first)).not.toMatch(/userId|reservationId/);
      const second = await service.listReviews(created.id, { page: 2, limit: 2 });
      expect(second.items.map((item) => item.text)).toEqual(['Old']);
    });

    it('allows a review author to read their hidden review, but not another user’s', async () => {
      const created = await service.create(admin, input(), [photo]);
      const reviewer = await account(UserRole.RegisteredUser);
      const other = await account(UserRole.RegisteredUser);
      const review = await reviews.create({
        hotelId: created.id,
        userId: reviewer.id,
        reservationId: new Types.ObjectId(),
        rating: 2,
        text: 'Hidden review text',
        isHidden: true,
      });

      await expect(service.findOwnedReview(review.id, reviewer)).resolves.toMatchObject({
        id: review.id,
        authorName: reviewer.name,
        rating: 2,
        text: 'Hidden review text',
      });
      await expect(service.findOwnedReview(review.id, other)).rejects.toBeInstanceOf(NotFoundException);
      expect(JSON.stringify(await service.listReviews(created.id, { page: 1, limit: 10 }))).not.toContain('Hidden review text');
    });

    it('shows deactivated review authors as Deleted user without exposing author IDs', async () => {
      const created = await service.create(admin, input(), [photo]);
      const deactivated = await users.create({
        name: 'Former traveler', email: 'former@example.com', passwordHash: 'hash',
        role: UserRole.RegisteredUser, status: AccountStatus.Deactivated,
        termsAndPrivacyConsent: true,
      });
      await reviews.create({
        hotelId: created.id, userId: deactivated._id, reservationId: new Types.ObjectId(),
        rating: 4, text: 'A retained review',
      });

      const result = await service.listReviews(created.id, { page: 1, limit: 10 });

      expect(result.items).toMatchObject([{ authorName: 'Deleted user', text: 'A retained review' }]);
      expect(JSON.stringify(result)).not.toMatch(/userId|reservationId|former traveler/i);
      await expect(service.getDetails(created.id)).resolves.toMatchObject({ reviews: [{ authorName: 'Deleted user' }] });
    });

    it('returns an unrated empty page when a hotel has no reviews', async () => {
      const created = await service.create(admin, input(), [photo]);
      await expect(service.listReviews(created.id, { page: 1, limit: 10 })).resolves.toEqual({
        averageRating: null, reviewCount: 0, items: [], total: 0, page: 1, limit: 10, totalPages: 0,
      });
      await expect(service.listReviews('not-an-id', { page: 1, limit: 10 })).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});

function publicReview(hotelId: string, rating: number, text: string) {
  return {
    hotelId, userId: new Types.ObjectId(), reservationId: new Types.ObjectId(), rating, text,
  };
}
