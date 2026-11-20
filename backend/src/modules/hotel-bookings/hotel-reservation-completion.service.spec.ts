import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Connection, Model, Types } from 'mongoose';
import { HotelReservationCompletionService } from './hotel-reservation-completion.service';
import { HotelReservationStatus } from './hotel-reservation-status';
import { HotelReservation, HotelReservationSchema } from './schemas/hotel-reservation.schema';

describe('HotelReservationCompletionService (HTL-23)', () => {
  let mongo: MongoMemoryServer;
  let connection: Connection;
  let reservations: Model<HotelReservation>;
  let service: HotelReservationCompletionService;
  const now = new Date('2026-11-20T12:00:00.000Z');

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-hotel-completion' }).asPromise();
    reservations = connection.model(HotelReservation.name, HotelReservationSchema) as Model<HotelReservation>;
    service = new HotelReservationCompletionService(reservations, () => now);
  });

  beforeEach(async () => {
    await reservations.deleteMany({});
  });

  afterAll(async () => {
    await connection?.close();
    await mongo?.stop();
  });

  it('completes a confirmed stay once check-out is today or earlier, and a second run changes nothing', async () => {
    const due = await reservations.create(stay('ABCD2345', HotelReservationStatus.Confirmed, '2026-11-18', '2026-11-20'));
    const earlier = await reservations.create(stay('EFGH2345', HotelReservationStatus.Confirmed, '2026-11-01', '2026-11-10'));
    const future = await reservations.create(stay('JKLM2345', HotelReservationStatus.Confirmed, '2026-12-01', '2026-12-04'));
    const unpaid = await reservations.create(stay('NPQR2345', HotelReservationStatus.PendingPayment, '2026-11-01', '2026-11-10'));
    const cancelled = await reservations.create(stay('STUV2345', HotelReservationStatus.Cancelled, '2026-11-01', '2026-11-10'));
    const expired = await reservations.create(stay('WXYZ2345', HotelReservationStatus.Expired, '2026-11-01', '2026-11-10'));
    const already = await reservations.create({
      ...stay('ABCD6789', HotelReservationStatus.Completed, '2026-11-01', '2026-11-08'),
      completedAt: new Date('2026-11-08T00:00:00.000Z'),
    });

    await expect(service.completeDueStays()).resolves.toBe(2);
    await expect(service.completeDueStays()).resolves.toBe(0);

    const completed = await reservations.findById(due.id);
    expect(completed?.status).toBe(HotelReservationStatus.Completed);
    expect(completed?.completedAt).toEqual(now);
    expect((await reservations.findById(earlier.id))?.status).toBe(HotelReservationStatus.Completed);
    expect((await reservations.findById(future.id))?.status).toBe(HotelReservationStatus.Confirmed);
    expect((await reservations.findById(unpaid.id))?.status).toBe(HotelReservationStatus.PendingPayment);
    expect((await reservations.findById(cancelled.id))?.status).toBe(HotelReservationStatus.Cancelled);
    expect((await reservations.findById(expired.id))?.status).toBe(HotelReservationStatus.Expired);
    expect((await reservations.findById(already.id))?.completedAt).toEqual(new Date('2026-11-08T00:00:00.000Z'));
  });
});

function stay(bookingReference: string, status: HotelReservationStatus, checkIn: string, checkOut: string) {
  return {
    bookingReference,
    userId: new Types.ObjectId(),
    hotelId: new Types.ObjectId(),
    cityId: 'cairo',
    cityName: 'Cairo',
    countryCode: 'EG',
    countryName: 'Egypt',
    checkIn,
    checkOut,
    nights: 2,
    rooms: [{
      roomId: new Types.ObjectId(), name: '201', type: 'Double', beds: 1, maxOccupancy: 2,
      adults: 1, children: [], pricePerNight: 10000, currency: 'EGP', totalStayPrice: 20000,
    }, {
      roomId: new Types.ObjectId(), name: '202', type: 'Double', beds: 1, maxOccupancy: 2,
      adults: 1, children: [4], pricePerNight: 10000, currency: 'EGP', totalStayPrice: 20000,
    }],
    status,
    totalAmount: { value: 40000, currency: 'EGP' },
    holdExpiresAt: new Date('2026-11-20T12:10:00.000Z'),
  };
}
