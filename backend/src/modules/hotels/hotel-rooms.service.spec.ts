import { BadRequestException, ConflictException, ForbiddenException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Connection, Model, Types } from 'mongoose';
import { ProviderStatus } from '../../common/provider-status';
import { PlatformCurrencyService } from '../../common/currency/platform-currency.service';
import type { AuthenticatedUser } from '../auth/auth-session.service';
import { User, UserRole, UserSchema } from '../auth/schemas/user.schema';
import { ResourceAccessPolicy } from '../authorization/resource-access.policy';
import { CreateHotelRoomDto } from './dto/create-hotel-room.dto';
import { CreateHotelRoomAvailabilityDto } from './dto/create-hotel-room-availability.dto';
import { UpdateHotelRoomAvailabilityDto } from './dto/update-hotel-room-availability.dto';
import { UpdateHotelRoomDto } from './dto/update-hotel-room.dto';
import { HotelRoomStatus } from './dto/hotel-room-status-response.dto';
import { HotelRoomStatusQueryDto } from './dto/hotel-room-status-query.dto';
import { HotelRoomStatusReservations } from './hotel-room-status';
import { HotelRoomsService } from './hotel-rooms.service';
import { Hotel, HotelSchema } from './schemas/hotel.schema';
import { HotelRoom, HotelRoomSchema } from './schemas/hotel-room.schema';

jest.setTimeout(120_000);

describe('HotelRoomsService (HTL-03)', () => {
  let mongo: MongoMemoryServer;
  let connection: Connection;
  let hotels: Model<Hotel>;
  let rooms: Model<HotelRoom>;
  let users: Model<User>;
  let service: HotelRoomsService;
  let hotelId: Types.ObjectId;
  let moderator: AuthenticatedUser;
  let reservationGuard: { withInventoryLock: jest.Mock; activeOverlapStatus: jest.Mock; hasConfirmedReservationOverlap: jest.Mock; hasActiveReservation: jest.Mock; hasReservationHistory: jest.Mock };

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-hotel-rooms-test' }).asPromise();
    hotels = connection.model(Hotel.name, HotelSchema) as Model<Hotel>;
    rooms = connection.model(HotelRoom.name, HotelRoomSchema) as Model<HotelRoom>;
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
    reservationGuard = {
      withInventoryLock: jest.fn(async (_roomId: string, operation: () => Promise<unknown>) => operation()),
      activeOverlapStatus: jest.fn().mockResolvedValue(undefined),
      hasConfirmedReservationOverlap: jest.fn().mockResolvedValue(false),
      hasActiveReservation: jest.fn().mockResolvedValue(false),
      hasReservationHistory: jest.fn().mockResolvedValue(false),
    };
    service = new HotelRoomsService(
      new ResourceAccessPolicy(),
      { getCurrency: jest.fn(async () => 'EGP') } as unknown as PlatformCurrencyService,
      rooms,
      hotels,
      users,
      undefined,
      reservationGuard,
    );
  });

  afterAll(async () => {
    await connection?.close();
    await mongo?.stop();
  });

  const input = (overrides: Partial<CreateHotelRoomDto> = {}): CreateHotelRoomDto => ({
    name: '301', type: 'Deluxe King', beds: 2, maxOccupancy: 3, pricePerNight: 125000, ...overrides,
  });

  it('creates and lists a room with the configured platform currency', async () => {
    const created = await service.create(moderator, hotelId.toString(), input());
    expect(created).toMatchObject({ hotelId: hotelId.toString(), name: '301', type: 'Deluxe King', beds: 2, maxOccupancy: 3, pricePerNight: 125000, currency: 'EGP' });
    await expect(service.list(moderator, hotelId.toString())).resolves.toEqual([created]);
  });

  it('enforces uniqueness within a hotel while allowing another hotel to reuse the name', async () => {
    await service.create(moderator, hotelId.toString(), input());
    await expect(service.create(moderator, hotelId.toString(), input())).rejects.toBeInstanceOf(ConflictException);
    const otherHotel = await hotels.create({
      name: 'Other', address: 'Elsewhere', cityId: 'cairo', countryCode: 'EG', description: 'Hotel', photos: [],
      starClassification: 3, amenities: [], status: ProviderStatus.Active,
    });
    const otherModerator = await users.create({
      name: 'Other Moderator', email: `${new Types.ObjectId()}@example.com`, passwordHash: 'test',
      role: UserRole.HotelModerator, assignedProviderId: otherHotel._id, termsAndPrivacyConsent: true,
    });
    await expect(service.create({ ...moderator, id: otherModerator.id }, otherHotel.id, input())).resolves.toMatchObject({ name: '301' });
  });

  it('rejects another hotel, non-moderator and deactivated hotel', async () => {
    const other = await hotels.create({
      name: 'Other', address: 'Elsewhere', cityId: 'cairo', countryCode: 'EG', description: 'Hotel', photos: [],
      starClassification: 3, amenities: [], status: ProviderStatus.Active,
    });
    await expect(service.create(moderator, other.id, input())).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.create({ ...moderator, role: UserRole.RegisteredUser }, hotelId.toString(), input())).rejects.toBeInstanceOf(ForbiddenException);
    await hotels.updateOne({ _id: hotelId }, { $set: { status: ProviderStatus.Deactivated } });
    await expect(service.create(moderator, hotelId.toString(), input())).rejects.toBeInstanceOf(ConflictException);
  });

  it('creates non-overlapping availability periods and retrieves them in date order', async () => {
    const room = await service.create(moderator, hotelId.toString(), input());
    const first: CreateHotelRoomAvailabilityDto = { startDate: '2026-06-01', endDate: '2026-07-01' };
    const second: CreateHotelRoomAvailabilityDto = { startDate: '2026-08-01', endDate: '2026-09-01' };
    await expect(service.addAvailability(moderator, hotelId.toString(), room.id, second)).resolves.toMatchObject({ roomId: room.id });
    await service.addAvailability(moderator, hotelId.toString(), room.id, first);
    await expect(service.availability(moderator, hotelId.toString(), room.id)).resolves.toEqual({
      roomId: room.id,
      periods: [first, second],
      blockedPeriods: [],
    });
  });

  it('blocks a valid date range and rejects invalid, repeated, and reserved blocks', async () => {
    const room = await service.create(moderator, hotelId.toString(), input());
    const block = { startDate: '2026-06-01', endDate: '2026-06-05' };
    await expect(service.blockDates(moderator, hotelId.toString(), room.id, block)).resolves.toMatchObject({
      roomId: room.id, blockedPeriods: [block],
    });
    await expect(service.blockDates(moderator, hotelId.toString(), room.id, block)).rejects.toBeInstanceOf(ConflictException);
    await expect(service.blockDates(moderator, hotelId.toString(), room.id, { startDate: '2026-02-30', endDate: '2026-03-01' }))
      .rejects.toBeInstanceOf(BadRequestException);
    for (const status of ['Confirmed', 'Pending Payment']) {
      reservationGuard.activeOverlapStatus.mockResolvedValue(status);
      await expect(service.blockDates(moderator, hotelId.toString(), room.id, { startDate: '2026-07-01', endDate: '2026-07-05' }))
        .rejects.toThrow(`overlap a ${status} reservation`);
    }
  });

  it('deactivates rooms only when no active reservation exists and excludes inactive rooms from stay results', async () => {
    const room = await service.create(moderator, hotelId.toString(), input());
    await service.addAvailability(moderator, hotelId.toString(), room.id, { startDate: '2026-06-01', endDate: '2026-07-01' });
    reservationGuard.hasActiveReservation.mockResolvedValue(true);
    await expect(service.deactivate(moderator, hotelId.toString(), room.id)).rejects.toBeInstanceOf(ConflictException);
    reservationGuard.hasActiveReservation.mockResolvedValue(false);
    await expect(service.deactivate(moderator, hotelId.toString(), room.id)).resolves.toMatchObject({ status: ProviderStatus.Deactivated });
    await expect(service.roomsForStay(hotelId.toString(), '2026-06-10', '2026-06-12')).resolves.toEqual([]);
  });

  it('excludes blocked and reserved dates from stay availability and prevents reopening blocked dates', async () => {
    const room = await service.create(moderator, hotelId.toString(), input());
    await service.addAvailability(moderator, hotelId.toString(), room.id, { startDate: '2026-06-01', endDate: '2026-07-01' });
    await service.blockDates(moderator, hotelId.toString(), room.id, { startDate: '2026-06-10', endDate: '2026-06-12' });
    await expect(service.roomsForStay(hotelId.toString(), '2026-06-10', '2026-06-11')).resolves.toEqual([]);
    await expect(service.addAvailability(moderator, hotelId.toString(), room.id, { startDate: '2026-06-11', endDate: '2026-06-15' }))
      .rejects.toBeInstanceOf(ConflictException);
    reservationGuard.activeOverlapStatus.mockResolvedValue('Pending Payment');
    await expect(service.roomsForStay(hotelId.toString(), '2026-06-15', '2026-06-16')).resolves.toEqual([]);
    reservationGuard.activeOverlapStatus.mockResolvedValue('Confirmed');
    await expect(service.roomsForStay(hotelId.toString(), '2026-06-15', '2026-06-16')).resolves.toEqual([]);
  });

  it('deletes only rooms with no reservation history', async () => {
    const room = await service.create(moderator, hotelId.toString(), input());
    reservationGuard.hasReservationHistory.mockResolvedValue(true);
    await expect(service.delete(moderator, hotelId.toString(), room.id)).rejects.toBeInstanceOf(ConflictException);
    reservationGuard.hasReservationHistory.mockResolvedValue(false);
    await expect(service.delete(moderator, hotelId.toString(), room.id)).resolves.toBeUndefined();
    await expect(service.delete(moderator, hotelId.toString(), room.id)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects cross-hotel blocking, deactivation, and deletion', async () => {
    const room = await service.create(moderator, hotelId.toString(), input());
    const other = await hotels.create({
      name: 'Other', address: 'Elsewhere', cityId: 'cairo', countryCode: 'EG', description: 'Hotel', photos: [],
      starClassification: 3, amenities: [], status: ProviderStatus.Active,
    });
    await expect(service.blockDates(moderator, other.id, room.id, { startDate: '2026-06-01', endDate: '2026-06-02' }))
      .rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.deactivate(moderator, other.id, room.id)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.delete(moderator, other.id, room.id)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('fails closed for room mutations when reservation checks are not connected', async () => {
    service = new HotelRoomsService(
      new ResourceAccessPolicy(), { getCurrency: jest.fn(async () => 'EGP') } as unknown as PlatformCurrencyService,
      rooms, hotels, users,
    );
    const room = await service.create(moderator, hotelId.toString(), input());
    await expect(service.blockDates(moderator, hotelId.toString(), room.id, { startDate: '2026-06-01', endDate: '2026-06-02' }))
      .rejects.toMatchObject({ status: 503 });
  });

  it('rejects invalid and overlapping availability periods', async () => {
    const room = await service.create(moderator, hotelId.toString(), input());
    await expect(service.addAvailability(moderator, hotelId.toString(), room.id, { startDate: '2026-02-30', endDate: '2026-03-01' }))
      .rejects.toBeInstanceOf(BadRequestException);
    await service.addAvailability(moderator, hotelId.toString(), room.id, { startDate: '2026-06-01', endDate: '2026-07-01' });
    await expect(service.addAvailability(moderator, hotelId.toString(), room.id, { startDate: '2026-06-15', endDate: '2026-08-01' }))
      .rejects.toBeInstanceOf(ConflictException);
    await expect(service.addAvailability(moderator, hotelId.toString(), room.id, { startDate: '2026-09-01', endDate: '2026-09-01' }))
      .rejects.toBeInstanceOf(BadRequestException);
  });

  it('enforces room ownership for availability management', async () => {
    const room = await service.create(moderator, hotelId.toString(), input());
    const otherHotel = await hotels.create({
      name: 'Other', address: 'Elsewhere', cityId: 'cairo', countryCode: 'EG', description: 'Hotel', photos: [],
      starClassification: 3, amenities: [], status: ProviderStatus.Active,
    });
    await expect(service.addAvailability(moderator, otherHotel.id, room.id, { startDate: '2026-06-01', endDate: '2026-07-01' }))
      .rejects.toBeInstanceOf(ForbiddenException);
    const otherModerator = await users.create({
      name: 'Other Moderator', email: `${new Types.ObjectId()}@example.com`, passwordHash: 'test',
      role: UserRole.HotelModerator, assignedProviderId: otherHotel._id, termsAndPrivacyConsent: true,
    });
    await expect(service.addAvailability(
      { ...moderator, id: otherModerator.id }, otherHotel.id, room.id,
      { startDate: '2026-06-01', endDate: '2026-07-01' },
    )).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.availability(moderator, hotelId.toString(), new Types.ObjectId().toString()))
      .rejects.toBeInstanceOf(NotFoundException);
  });

  it('updates future room fields without changing the room identity or currency', async () => {
    const room = await service.create(moderator, hotelId.toString(), input());
    const update: UpdateHotelRoomDto = { beds: 3, maxOccupancy: 4, pricePerNight: 150000 };
    await expect(service.update(moderator, hotelId.toString(), room.id, update)).resolves.toMatchObject({
      id: room.id, hotelId: room.hotelId, beds: 3, maxOccupancy: 4, pricePerNight: 150000, currency: 'EGP',
    });
    await expect(service.update(moderator, hotelId.toString(), room.id, {})).rejects.toBeInstanceOf(BadRequestException);
  });

  it('repairs a legacy room currency on price edit and rejects mismatched room prices on reads', async () => {
    const room = await service.create(moderator, hotelId.toString(), input());
    await service.addAvailability(moderator, hotelId.toString(), room.id, {
      startDate: '2026-06-01', endDate: '2026-07-01',
    });
    await rooms.updateOne({ _id: new Types.ObjectId(room.id) }, { $set: { currency: 'USD' } });

    await expect(service.list(moderator, hotelId.toString())).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(service.roomsForStay(hotelId.toString(), '2026-06-10', '2026-06-12'))
      .rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(service.update(moderator, hotelId.toString(), room.id, { beds: 3 }))
      .rejects.toBeInstanceOf(ServiceUnavailableException);
    expect((await rooms.findById(room.id).lean())?.beds).toBe(2);

    await expect(service.update(moderator, hotelId.toString(), room.id, { pricePerNight: 150000 }))
      .resolves.toMatchObject({ pricePerNight: 150000, currency: 'EGP' });
  });

  it('replaces availability atomically and rejects overlapping submitted periods', async () => {
    const room = await service.create(moderator, hotelId.toString(), input());
    const replacement: UpdateHotelRoomAvailabilityDto = {
      periods: [
        { startDate: '2026-09-01', endDate: '2026-10-01' },
        { startDate: '2026-06-01', endDate: '2026-07-01' },
      ],
    };
    await expect(service.replaceAvailability(moderator, hotelId.toString(), room.id, replacement)).resolves.toEqual({
      roomId: room.id,
      periods: [replacement.periods[1], replacement.periods[0]],
      blockedPeriods: [],
    });
    await expect(service.replaceAvailability(moderator, hotelId.toString(), room.id, {
      periods: [{ startDate: '2026-06-01', endDate: '2026-07-01' }, { startDate: '2026-06-15', endDate: '2026-08-01' }],
    })).rejects.toBeInstanceOf(ConflictException);
  });

  it('does not remove availability used by a confirmed reservation', async () => {
    const room = await service.create(moderator, hotelId.toString(), input());
    const current = { startDate: '2027-01-01', endDate: '2027-01-30' };
    await service.addAvailability(moderator, hotelId.toString(), room.id, current);
    reservationGuard.hasConfirmedReservationOverlap.mockResolvedValue(true);

    await expect(service.replaceAvailability(moderator, hotelId.toString(), room.id, {
      periods: [{ startDate: '2027-01-01', endDate: '2027-01-10' }, { startDate: '2027-01-14', endDate: '2027-01-30' }],
    })).rejects.toThrow('Availability cannot be removed for dates with a confirmed reservation');

    expect(reservationGuard.withInventoryLock).toHaveBeenCalledWith(room.id, expect.any(Function));
    expect(reservationGuard.hasConfirmedReservationOverlap).toHaveBeenCalledWith(room.id, '2027-01-10', '2027-01-14');
    await expect(service.availability(moderator, hotelId.toString(), room.id)).resolves.toMatchObject({ periods: [current] });
  });

  it('returns available and blocked status for the requested range', async () => {
    const available = await service.create(moderator, hotelId.toString(), input({ name: '301' }));
    const blocked = await service.create(moderator, hotelId.toString(), input({ name: '302' }));
    service = new HotelRoomsService(
      new ResourceAccessPolicy(),
      { getCurrency: jest.fn(async () => 'EGP') } as unknown as PlatformCurrencyService,
      rooms, hotels, users,
      { reservationsForRange: jest.fn().mockResolvedValue([]) },
      reservationGuard,
    );
    const range: HotelRoomStatusQueryDto = { startDate: '2026-06-01', endDate: '2026-06-05' };
    await service.addAvailability(moderator, hotelId.toString(), available.id, range);
    await expect(service.status(moderator, hotelId.toString(), range)).resolves.toMatchObject({
      rooms: [
        { roomId: available.id, roomName: '301', status: HotelRoomStatus.Available },
        { roomId: blocked.id, roomName: '302', status: HotelRoomStatus.Blocked },
      ],
    });
  });

  it('accepts a stay only when bookable periods cover every night', async () => {
    const room = await service.create(moderator, hotelId.toString(), input());
    await service.addAvailability(moderator, hotelId.toString(), room.id, { startDate: '2026-12-01', endDate: '2026-12-03' });
    await service.addAvailability(moderator, hotelId.toString(), room.id, { startDate: '2026-12-03', endDate: '2026-12-05' });
    await expect(service.roomsForStay(hotelId.toString(), '2026-12-01', '2026-12-02')).resolves.toMatchObject([{ id: room.id }]);
    await expect(service.roomsForStay(hotelId.toString(), '2026-12-01', '2026-12-05')).resolves.toMatchObject([{ id: room.id }]);
    await expect(service.roomsForStay(hotelId.toString(), '2026-12-01', '2026-12-06')).resolves.toEqual([]);
  });

  it('overlays a booking reference when the booking integration reports a reservation', async () => {
    const room = await service.create(moderator, hotelId.toString(), input());
    const reservations: HotelRoomStatusReservations = {
      reservationsForRange: jest.fn().mockResolvedValue([{ roomId: room.id, reservationReference: 'HTL-123' }]),
    };
    const integrated = new HotelRoomsService(
      new ResourceAccessPolicy(),
      { getCurrency: jest.fn(async () => 'EGP') } as unknown as PlatformCurrencyService,
      rooms,
      hotels,
      users,
      reservations,
    );
    await expect(integrated.status(moderator, hotelId.toString(), { startDate: '2026-06-01', endDate: '2026-06-05' }))
      .resolves.toMatchObject({ rooms: [{ status: HotelRoomStatus.Booked, reservationReference: 'HTL-123' }] });
  });

  it('fails closed when the room status reservation adapter is missing', async () => {
    const room = await service.create(moderator, hotelId.toString(), input());
    await service.addAvailability(moderator, hotelId.toString(), room.id, { startDate: '2026-06-01', endDate: '2026-06-05' });
    await expect(service.status(moderator, hotelId.toString(), { startDate: '2026-06-01', endDate: '2026-06-05' }))
      .rejects.toMatchObject({ status: 503 });
  });
});
