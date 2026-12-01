import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Connection, Model, Types } from 'mongoose';
import { ProviderStatus } from '../../common/provider-status';
import type { AuthenticatedUser } from '../auth/auth-session.service';
import { User, UserRole, UserSchema } from '../auth/schemas/user.schema';
import { ResourceAccessPolicy } from '../authorization/resource-access.policy';
import { HotelCancellationPolicyService } from './hotel-cancellation-policy.service';
import { Hotel, HotelSchema } from './schemas/hotel.schema';

jest.setTimeout(120_000);

describe('HotelCancellationPolicyService (HTL-10)', () => {
  let mongo: MongoMemoryServer;
  let connection: Connection;
  let hotels: Model<Hotel>;
  let users: Model<User>;
  let service: HotelCancellationPolicyService;
  let hotelId: Types.ObjectId;
  let moderator: AuthenticatedUser;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-hotel-cancellation-test' }).asPromise();
    hotels = connection.model(Hotel.name, HotelSchema) as Model<Hotel>;
    users = connection.model(User.name, UserSchema) as Model<User>;
  });

  beforeEach(async () => {
    await connection.dropDatabase();
    hotelId = new Types.ObjectId();
    await hotels.create({
      _id: hotelId, name: 'Nile View', address: 'Corniche', cityId: 'cairo', countryCode: 'EG',
      description: 'Hotel', photos: [], starClassification: 4, amenities: [], status: ProviderStatus.Active,
    });
    const user = await users.create({
      name: 'Moderator', email: `${new Types.ObjectId()}@example.com`, passwordHash: 'test',
      role: UserRole.HotelModerator, assignedProviderId: hotelId, termsAndPrivacyConsent: true,
    });
    moderator = { id: user.id, name: user.name, email: user.email, role: user.role, mustChangePassword: false };
    service = new HotelCancellationPolicyService(new ResourceAccessPolicy(), hotels, users);
  });

  afterAll(async () => {
    await connection?.close();
    await mongo?.stop();
  });

  const tiers = [
    { daysBeforeCheckIn: 14, refundPercentage: 100 },
    { daysBeforeCheckIn: 1, refundPercentage: 0 },
  ];

  it('replaces tiers, keeps the next version, and calculates the boundary refund', async () => {
    const first = await service.replacePolicy(moderator, hotelId.toString(), tiers);
    expect(first).toEqual({
      configured: true,
      version: 1,
      tiers: [
        { daysBeforeCheckIn: 1, refundPercentage: 0 },
        { daysBeforeCheckIn: 14, refundPercentage: 100 },
      ],
    });
    await expect(service.refundFor(hotelId.toString(), 14)).resolves.toMatchObject({ refundPercentage: 100 });
    await expect(service.refundFor(hotelId.toString(), 13)).resolves.toMatchObject({
      refundPercentage: 0,
      appliedTier: { daysBeforeCheckIn: 1, refundPercentage: 0 },
    });
    await expect(service.refundFor(hotelId.toString(), 0)).resolves.toMatchObject({ refundPercentage: 0, appliedTier: null });

    const second = await service.replacePolicy(moderator, hotelId.toString(), []);
    expect(second).toEqual({ configured: true, version: 2, tiers: [] });
    await expect(service.refundFor(hotelId.toString(), 30)).resolves.toEqual({
      refundPercentage: 0,
      daysRemaining: 30,
      appliedTier: null,
    });
  });

  it('rejects duplicate thresholds, out-of-range percentages, and another hotel', async () => {
    await expect(service.replacePolicy(moderator, hotelId.toString(), [
      { daysBeforeCheckIn: 7, refundPercentage: 12.5 },
      { daysBeforeCheckIn: 7, refundPercentage: 20 },
    ])).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.replacePolicy(moderator, hotelId.toString(), [{ daysBeforeCheckIn: 1, refundPercentage: 100.1 }])).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.replacePolicy(moderator, hotelId.toString(), [{ daysBeforeCheckIn: -1, refundPercentage: 10 }])).rejects.toBeInstanceOf(BadRequestException);

    const other = await hotels.create({
      name: 'Other', address: 'Elsewhere', cityId: 'cairo', countryCode: 'EG', description: 'Hotel', photos: [],
      starClassification: 3, amenities: [], status: ProviderStatus.Active,
    });
    await expect(service.replacePolicy(moderator, other.id, tiers)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.refundFor(hotelId.toString(), 5)).resolves.toMatchObject({ refundPercentage: 0, appliedTier: null });
  });
});
