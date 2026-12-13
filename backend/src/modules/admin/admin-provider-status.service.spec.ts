import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Connection, Model, Types } from 'mongoose';
import { ProviderStatus, ProviderType } from '../../common/provider-status';
import { User } from '../auth/schemas/user.schema';
import { Airline } from '../airlines/schemas/airline.schema';
import { NotificationService } from '../notifications/notification.service';
import { AdminAuditLogService } from './admin-audit-log.service';
import { AdminProviderStatusService } from './admin-provider-status.service';

describe('AdminProviderStatusService', () => {
  const id = '6712f8a64ed426807929a123';
  let service: AdminProviderStatusService;
  let airlines: { findById: jest.Mock; updateOne: jest.Mock };
  let users: { find: jest.Mock };
  let hotelCollection: { findOne: jest.Mock; updateOne: jest.Mock };
  let flightCollection: { distinct: jest.Mock };
  let flightBookingCollection: { distinct: jest.Mock };
  let hotelReservationCollection: { distinct: jest.Mock };
  let notifications: { createNotification: jest.Mock };
  let auditLog: { record: jest.Mock };

  beforeEach(() => {
    const query = { select: jest.fn().mockResolvedValue({ status: ProviderStatus.Active }) };
    airlines = {
      findById: jest.fn().mockReturnValue(query),
      updateOne: jest.fn().mockResolvedValue({ matchedCount: 1 }),
    };
    const moderatorQuery = {
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([{ _id: new Types.ObjectId(id) }]),
    };
    users = { find: jest.fn().mockReturnValue(moderatorQuery) };
    hotelCollection = {
      findOne: jest.fn().mockResolvedValue({ status: ProviderStatus.Active }),
      updateOne: jest.fn().mockResolvedValue({ matchedCount: 1 }),
    };
    flightCollection = { distinct: jest.fn().mockResolvedValue([]) };
    flightBookingCollection = { distinct: jest.fn().mockResolvedValue([]) };
    hotelReservationCollection = { distinct: jest.fn().mockResolvedValue([]) };
    notifications = { createNotification: jest.fn().mockResolvedValue({}) };
    auditLog = { record: jest.fn().mockResolvedValue({}) };
    service = new AdminProviderStatusService(
      airlines as unknown as Model<Airline>,
      users as unknown as Model<User>,
      { collection: jest.fn((name: string) => ({
        hotels: hotelCollection,
        flights: flightCollection,
        flight_bookings: flightBookingCollection,
        hotel_reservations: hotelReservationCollection,
      })[name]) } as unknown as Connection,
      notifications as unknown as NotificationService,
      auditLog as unknown as AdminAuditLogService,
    );
  });

  it('notifies travelers with active airline bookings, including return-leg matches', async () => {
    const flightId = new Types.ObjectId();
    const travelerId = new Types.ObjectId();
    flightCollection.distinct.mockResolvedValue([flightId]);
    flightBookingCollection.distinct.mockResolvedValue([travelerId]);

    await service.deactivate(ProviderType.Airline, id, 'admin-id');

    expect(flightCollection.distinct).toHaveBeenCalledWith('_id', { airlineId: expect.any(Types.ObjectId) });
    expect(flightBookingCollection.distinct).toHaveBeenCalledWith('userId', {
      status: { $in: ['Pending Payment', 'Confirmed'] },
      $or: [{ flightId: { $in: [flightId] } }, { returnFlightId: { $in: [flightId] } }],
    });
    expect(notifications.createNotification).toHaveBeenCalledWith(travelerId.toString(), expect.objectContaining({
      type: 'provider_suspension',
      message: expect.stringContaining('Existing Confirmed bookings remain valid'),
    }));
    expect(airlines.updateOne).toHaveBeenCalledTimes(1);
  });

  it('notifies travelers with active hotel reservations without changing their reservations', async () => {
    const travelerId = new Types.ObjectId();
    hotelReservationCollection.distinct.mockResolvedValue([travelerId]);

    await service.deactivate(ProviderType.Hotel, id, 'admin-id');

    expect(hotelReservationCollection.distinct).toHaveBeenCalledWith('userId', {
      hotelId: expect.any(Types.ObjectId),
      status: { $in: ['Pending Payment', 'Confirmed'] },
    });
    expect(notifications.createNotification).toHaveBeenCalledWith(travelerId.toString(), expect.objectContaining({
      type: 'provider_suspension',
      message: expect.stringContaining('new bookings are unavailable'),
    }));
    expect(hotelCollection.updateOne).toHaveBeenCalledTimes(1);
  });

  it.each([ProviderType.Airline, ProviderType.Hotel])('deactivates an active %s and notifies its assigned moderator', async (type) => {
    await expect(service.deactivate(type, id, 'admin-id')).resolves.toEqual({
      id,
      providerType: type,
      status: ProviderStatus.Deactivated,
    });
    expect(type === ProviderType.Airline ? airlines.updateOne : hotelCollection.updateOne).toHaveBeenCalledWith(
      { _id: expect.any(Types.ObjectId), $or: [{ status: ProviderStatus.Active }, { status: { $exists: false } }] },
      { $set: { status: ProviderStatus.Deactivated } },
    );
    expect(users.find).toHaveBeenCalledWith({
      assignedProviderId: expect.any(Types.ObjectId),
      role: { $in: [type === ProviderType.Airline ? 'Airline Moderator' : 'Hotel Moderator'] },
    });
    expect(notifications.createNotification).toHaveBeenCalledWith(id, expect.objectContaining({
      type: 'provider_suspension',
      category: 'provider',
      eventId: id,
    }));
    expect(auditLog.record).toHaveBeenCalledWith(
      'admin-id',
      'provider_deactivated',
      type,
      id,
    );
  });

  it('reactivates only a deactivated provider without changing related records or sending a deactivation notice', async () => {
    const query = { select: jest.fn().mockResolvedValue({ status: ProviderStatus.Deactivated }) };
    airlines.findById.mockReturnValue(query);
    await expect(service.reactivate(ProviderType.Airline, id, 'admin-id')).resolves.toEqual({
      id,
      providerType: ProviderType.Airline,
      status: ProviderStatus.Active,
    });
    expect(airlines.updateOne).toHaveBeenCalledWith(
      { _id: expect.any(Types.ObjectId), status: ProviderStatus.Deactivated },
      { $set: { status: ProviderStatus.Active } },
    );
    expect(notifications.createNotification).not.toHaveBeenCalled();
    expect(auditLog.record).toHaveBeenCalledWith('admin-id', 'provider_reactivated', 'airline', id);
  });

  it('does not change provider state when audit logging is not configured', async () => {
    const serviceWithoutAudit = new AdminProviderStatusService(
      airlines as unknown as Model<Airline>,
      undefined,
      undefined,
      undefined,
      undefined,
    );

    await expect(serviceWithoutAudit.deactivate(ProviderType.Airline, id, 'admin-id'))
      .rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(airlines.findById).not.toHaveBeenCalled();
    expect(airlines.updateOne).not.toHaveBeenCalled();
  });

  it('rejects malformed and unknown provider IDs', async () => {
    await expect(service.deactivate(ProviderType.Airline, 'bad-id', 'admin-id')).rejects.toBeInstanceOf(BadRequestException);
    airlines.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(null) });
    await expect(service.deactivate(ProviderType.Airline, id, 'admin-id')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects invalid transitions and concurrent updates', async () => {
    await expect(service.deactivate(ProviderType.Airline, id, 'admin-id')).resolves.toBeDefined();
    airlines.findById.mockReturnValue({ select: jest.fn().mockResolvedValue({ status: ProviderStatus.Deactivated }) });
    await expect(service.deactivate(ProviderType.Airline, id, 'admin-id')).rejects.toBeInstanceOf(ConflictException);
    airlines.findById.mockReturnValue({ select: jest.fn().mockResolvedValue({ status: ProviderStatus.Active }) });
    airlines.updateOne.mockResolvedValue({ matchedCount: 0 });
    await expect(service.deactivate(ProviderType.Airline, id, 'admin-id')).rejects.toBeInstanceOf(ConflictException);
  });

  it('fails closed when a hotel store is unavailable', async () => {
    service = new AdminProviderStatusService();
    await expect(service.deactivate(ProviderType.Hotel, id, 'admin-id')).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
