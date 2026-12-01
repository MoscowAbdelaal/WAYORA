import { ConflictException, ServiceUnavailableException } from '@nestjs/common';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose, { Connection, Model, Types } from 'mongoose';
import { PlatformCurrencyService } from '../../common/currency/platform-currency.service';
import { ProviderStatus } from '../../common/provider-status';
import { City, CitySchema } from '../../common/reference/city.schema';
import { Country, CountrySchema } from '../../common/reference/country.schema';
import { User, UserSchema } from '../auth/schemas/user.schema';
import { ResourceAccessPolicy } from '../authorization/resource-access.policy';
import { NotificationCategory, NotificationType } from '../notifications/notification.constants';
import { NotificationService } from '../notifications/notification.service';
import { PolicyBookingType } from '../payments/dto/booking-policies.dto';
import { PolicyAcceptance, PolicyAcceptanceSchema } from '../payments/schemas/policy-acceptance.schema';
import { HotelReservationConfirmationService } from './hotel-reservation-confirmation.service';
import { HotelReservationGuard } from './hotel-reservation.guard';
import { HOTEL_HOLD_MS, HotelReservationService } from './hotel-reservation.service';
import { HotelReservationStatus } from './hotel-reservation-status';
import { HotelReservation, HotelReservationSchema } from './schemas/hotel-reservation.schema';
import { HotelRoomsService } from '../hotels/hotel-rooms.service';
import { Hotel, HotelSchema } from '../hotels/schemas/hotel.schema';
import { HotelRoom, HotelRoomSchema } from '../hotels/schemas/hotel-room.schema';

jest.setTimeout(180_000);

describe('HotelReservationConfirmationService (HTL-17)', () => {
  let replSet: MongoMemoryReplSet;
  let connection: Connection;
  let hotels: Model<Hotel>;
  let rooms: Model<HotelRoom>;
  let reservations: Model<HotelReservation>;
  let acceptances: Model<PolicyAcceptance>;
  let service: HotelReservationService;
  let confirmation: HotelReservationConfirmationService;
  let notifications: { createNotification: jest.Mock };
  const clockState = { now: new Date('2026-11-20T12:00:00.000Z') };

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
    connection = await mongoose.createConnection(replSet.getUri(), { dbName: 'wayora-hotel-confirmation' }).asPromise();
    hotels = connection.model(Hotel.name, HotelSchema) as Model<Hotel>;
    rooms = connection.model(HotelRoom.name, HotelRoomSchema) as Model<HotelRoom>;
    reservations = connection.model(HotelReservation.name, HotelReservationSchema) as Model<HotelReservation>;
    acceptances = connection.model(PolicyAcceptance.name, PolicyAcceptanceSchema) as Model<PolicyAcceptance>;
    const users = connection.model(User.name, UserSchema) as Model<User>;
    connection.model(City.name, CitySchema);
    connection.model(Country.name, CountrySchema);
    await Promise.all([hotels, rooms, reservations, acceptances].map((model) => model.createCollection()));
    await Promise.all([hotels, rooms, reservations, acceptances].map((model) => model.createIndexes()));
    const cities = connection.model(City.name) as Model<City>;
    const countries = connection.model(Country.name) as Model<Country>;
    const clock = () => clockState.now;
    const guard = new HotelReservationGuard(reservations, clock);
    const currency = { getCurrency: async () => 'EGP' } as PlatformCurrencyService;
    const roomService = new HotelRoomsService(new ResourceAccessPolicy(), currency, rooms, hotels, users, undefined, guard);
    service = new HotelReservationService(roomService, guard, currency, clock, reservations, hotels, rooms, cities, countries);
    notifications = { createNotification: jest.fn().mockResolvedValue({ id: 'notice-1' }) };
    confirmation = new HotelReservationConfirmationService(
      reservations, rooms, hotels, acceptances, notifications as unknown as NotificationService, clock,
    );
  });

  beforeEach(async () => {
    await Promise.all([hotels.deleteMany({}), rooms.deleteMany({}), reservations.deleteMany({}), acceptances.deleteMany({})]);
    const cities = connection.model(City.name) as Model<City>;
    const countries = connection.model(Country.name) as Model<Country>;
    await Promise.all([cities.deleteMany({}), countries.deleteMany({})]);
    await countries.create({ code: 'EG', name: 'Egypt', currency: 'EGP' });
    await cities.create({ city_id: 'cairo', name: 'Cairo', country_code: 'EG' });
    clockState.now = new Date('2026-11-20T12:00:00.000Z');
    notifications.createNotification.mockClear();
    notifications.createNotification.mockResolvedValue({ id: 'notice-1' });
  });

  afterAll(async () => {
    await connection?.close();
    await replSet?.stop();
  });

  async function reserved() {
    const hotel = await hotels.create({
      name: 'Nile View', address: '1 Street', cityId: 'cairo', countryCode: 'EG', description: 'Hotel',
      photos: [], starClassification: 4, amenities: ['Wi-Fi'], status: ProviderStatus.Active,
    });
    const first = await rooms.create(room(hotel._id, '201'));
    const second = await rooms.create(room(hotel._id, '202'));
    const owner = new Types.ObjectId().toString();
    const created = await service.create(owner, {
      hotelId: hotel.id,
      checkIn: '2026-12-01',
      checkOut: '2026-12-04',
      rooms: [
        { roomId: first.id, adults: 1, children: [] },
        { roomId: second.id, adults: 1, children: [4] },
      ],
    });
    return { hotel, first, second, owner, created };
  }

  async function accept(reservationId: string, owner: string) {
    await acceptances.create({
      bookingType: PolicyBookingType.Hotel,
      bookingId: new Types.ObjectId(reservationId),
      userId: new Types.ObjectId(owner),
      revision: 'a'.repeat(64),
      acceptedAt: clockState.now,
      snapshot: { bookingType: PolicyBookingType.Hotel },
    });
  }

  it('confirms every selected room under the existing reference and notifies the owner once', async () => {
    const { first, second, owner, created } = await reserved();
    await accept(created.id, owner);
    const result = await confirmation.confirmVerifiedPayment({
      reservationId: created.id, paymentId: 'pi_hotel_1', outcome: 'succeeded',
    });
    const repeated = await confirmation.confirmVerifiedPayment({
      reservationId: created.id, paymentId: 'pi_hotel_2', outcome: 'succeeded',
    });

    expect(result.status).toBe(HotelReservationStatus.Confirmed);
    expect(result.bookingReference).toBe(created.bookingReference);
    expect(repeated.bookingReference).toBe(created.bookingReference);
    expect(result.confirmedAt).toBe(clockState.now.toISOString());
    expect(result.rooms.map((room) => room.roomId)).toEqual([first.id, second.id]);
    expect(result.totalAmount).toEqual(created.totalAmount);
    expect(await reservations.countDocuments()).toBe(1);
    expect((await reservations.findById(created.id).lean())?.paymentId).toBe('pi_hotel_1');
    for (const roomId of [first.id, second.id]) {
      const stays = (await rooms.findById(roomId).lean())?.heldStays ?? [];
      expect(stays).toHaveLength(1);
      expect(stays[0].holdExpiresAt).toBeNull();
      expect(stays[0].reservationId.toString()).toBe(created.id);
    }
    expect(notifications.createNotification).toHaveBeenCalledTimes(1);
    expect(notifications.createNotification).toHaveBeenCalledWith(owner, expect.objectContaining({
      type: NotificationType.BookingConfirmation,
      category: NotificationCategory.Booking,
      bookingId: created.id,
      title: `Reservation ${created.bookingReference} confirmed`,
      message: expect.stringContaining('Rooms: 201, 202'),
    }));
  });

  it('rejects a failed, unverified, unpaid, or expired payment without confirming', async () => {
    const { owner, created, first } = await reserved();
    await expect(confirmation.confirmVerifiedPayment({
      reservationId: created.id, paymentId: 'pi_failed', outcome: 'failed',
    })).rejects.toThrow('A failed payment cannot confirm the reservation');
    await expect(confirmation.confirmVerifiedPayment({
      reservationId: created.id, paymentId: 'pi_unverified', outcome: 'unverified',
    })).rejects.toThrow('An unverified payment cannot confirm the reservation');
    await expect(confirmation.confirmVerifiedPayment({
      reservationId: created.id, paymentId: 'pi_hotel_1', outcome: 'succeeded',
    })).rejects.toThrow('Accept the provider policies');
    clockState.now = new Date(clockState.now.getTime() + HOTEL_HOLD_MS);
    await accept(created.id, owner);
    await expect(confirmation.confirmVerifiedPayment({
      reservationId: created.id, paymentId: 'pi_hotel_1', outcome: 'succeeded',
    })).rejects.toBeInstanceOf(ConflictException);
    expect((await reservations.findById(created.id).lean())?.status).toBe(HotelReservationStatus.PendingPayment);
    expect((await rooms.findById(first.id).lean())?.heldStays[0].holdExpiresAt).toEqual(new Date('2026-11-20T12:10:00.000Z'));
    expect(notifications.createNotification).not.toHaveBeenCalled();
  });

  it('keeps the confirmation when the notification fails and sends it on the next callback', async () => {
    const { owner, created } = await reserved();
    await accept(created.id, owner);
    notifications.createNotification.mockRejectedValueOnce(new Error('notification down'));
    await expect(confirmation.confirmVerifiedPayment({
      reservationId: created.id, paymentId: 'pi_hotel_1', outcome: 'succeeded',
    })).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect((await reservations.findById(created.id).lean())?.status).toBe(HotelReservationStatus.Confirmed);
    const repeated = await confirmation.confirmVerifiedPayment({
      reservationId: created.id, paymentId: 'pi_hotel_1', outcome: 'succeeded',
    });
    expect(repeated.bookingReference).toBe(created.bookingReference);
    expect(notifications.createNotification).toHaveBeenCalledTimes(2);
    expect(await reservations.countDocuments()).toBe(1);
  });

  it('lets only one of two concurrent callbacks confirm and notify', async () => {
    const { owner, created } = await reserved();
    await accept(created.id, owner);
    const payment = { reservationId: created.id, paymentId: 'pi_hotel_1', outcome: 'succeeded' as const };
    const results = await Promise.all([
      confirmation.confirmVerifiedPayment(payment),
      confirmation.confirmVerifiedPayment(payment),
    ]);
    expect(new Set(results.map((result) => result.bookingReference))).toEqual(new Set([created.bookingReference]));
    expect(await reservations.countDocuments({ status: HotelReservationStatus.Confirmed })).toBe(1);
    expect(notifications.createNotification).toHaveBeenCalledTimes(1);
  });

  it('does not confirm an expired, completed, or cancelled reservation, or a stay missing one room', async () => {
    const { owner, created, first, second } = await reserved();
    await accept(created.id, owner);
    const payment = { reservationId: created.id, paymentId: 'pi_late', outcome: 'succeeded' as const };

    await reservations.updateOne({ _id: created.id }, { $set: { status: HotelReservationStatus.Expired } });
    await expect(confirmation.confirmVerifiedPayment(payment)).rejects.toThrow('cannot become Confirmed');
    expect((await reservations.findById(created.id).lean())?.status).toBe(HotelReservationStatus.Expired);
    expect((await rooms.findById(first.id).lean())?.heldStays[0].holdExpiresAt).toEqual(new Date('2026-11-20T12:10:00.000Z'));

    await reservations.updateOne({ _id: created.id }, { $set: { status: HotelReservationStatus.Completed } });
    await expect(confirmation.confirmVerifiedPayment(payment)).rejects.toThrow('cannot become Confirmed');
    expect((await reservations.findById(created.id).lean())?.status).toBe(HotelReservationStatus.Completed);

    await reservations.updateOne({ _id: created.id }, { $set: { status: HotelReservationStatus.Cancelled } });
    await expect(confirmation.confirmVerifiedPayment(payment)).rejects.toThrow('cannot become Confirmed');

    await reservations.updateOne({ _id: created.id }, { $set: { status: HotelReservationStatus.PendingPayment } });
    await rooms.updateOne({ _id: second.id }, { $set: { heldStays: [] } });
    await expect(confirmation.confirmVerifiedPayment(payment)).rejects.toBeInstanceOf(ConflictException);
    expect((await reservations.findById(created.id).lean())?.status).toBe(HotelReservationStatus.PendingPayment);
    expect((await rooms.findById(first.id).lean())?.heldStays[0].holdExpiresAt).toEqual(new Date('2026-11-20T12:10:00.000Z'));
    expect((await rooms.findById(second.id).lean())?.heldStays).toEqual([]);
    expect(notifications.createNotification).not.toHaveBeenCalled();
  });
});

function room(hotelId: Types.ObjectId, name: string) {
  return {
    hotelId, name, type: 'Double', beds: 1, maxOccupancy: 2, pricePerNight: 10000, currency: 'EGP',
    availabilityPeriods: [{ startDate: '2026-12-01', endDate: '2026-12-04' }],
    blockedPeriods: [], status: ProviderStatus.Active,
  };
}
