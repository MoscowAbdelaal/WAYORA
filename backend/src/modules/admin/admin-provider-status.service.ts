import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, Model, Types } from 'mongoose';
import { ProviderStatus, ProviderType } from '../../common/provider-status';
import { User, UserRole } from '../auth/schemas/user.schema';
import { Airline } from '../airlines/schemas/airline.schema';
import { FlightBookingStatus } from '../flight-bookings/flight-booking-status';
import { HotelReservationStatus } from '../hotel-bookings/hotel-reservation-status';
import { NotificationCategory, NotificationType } from '../notifications/notification.constants';
import { NotificationService } from '../notifications/notification.service';
import { AdminAuditLogService } from './admin-audit-log.service';
import { AdminAuditAction, AdminAuditTargetType } from './schemas/admin-audit-log.schema';

@Injectable()
export class AdminProviderStatusService {
  constructor(
    @Optional() @InjectModel(Airline.name) private readonly airlines?: Model<Airline>,
    @Optional() @InjectModel(User.name) private readonly users?: Model<User>,
    @Optional() @InjectConnection() private readonly connection?: Connection,
    @Optional() private readonly notifications?: NotificationService,
    @Optional() private readonly auditLog?: AdminAuditLogService,
  ) {}

  deactivate(type: ProviderType, id: string, actorId: string) {
    return this.changeStatus(type, id, actorId, ProviderStatus.Deactivated);
  }

  reactivate(type: ProviderType, id: string, actorId: string) {
    return this.changeStatus(type, id, actorId, ProviderStatus.Active);
  }

  private async changeStatus(type: ProviderType, id: string, actorId: string, nextStatus: ProviderStatus) {
    const auditLog = this.requireAuditLog();
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException({ message: ['id must be a valid provider ID'], errors: [{ field: 'id', messages: ['id must be a valid provider ID'] }] });
    }
    const objectId = new Types.ObjectId(id);
    const currentStatus = await this.readStatus(type, objectId);
    if (!currentStatus) throw new NotFoundException(`${capitalize(type)} not found`);
    const expectedStatus = nextStatus === ProviderStatus.Deactivated ? ProviderStatus.Active : ProviderStatus.Deactivated;
    if (currentStatus !== expectedStatus) {
      throw new ConflictException(
        nextStatus === ProviderStatus.Deactivated
          ? 'Only active providers can be deactivated'
          : 'Only deactivated providers can be reactivated',
      );
    }

    const modified = await this.writeStatus(type, objectId, expectedStatus, nextStatus);
    if (!modified) throw new ConflictException('Provider status changed while the request was being processed');

    const targetType = type === ProviderType.Airline ? AdminAuditTargetType.Airline : AdminAuditTargetType.Hotel;
    await auditLog.record(
      actorId,
      nextStatus === ProviderStatus.Deactivated ? AdminAuditAction.ProviderDeactivated : AdminAuditAction.ProviderReactivated,
      targetType,
      id,
    );

    if (nextStatus === ProviderStatus.Deactivated) {
      await this.notifyAffectedParties(type, objectId);
    }
    return { id, providerType: type, status: nextStatus };
  }

  private async readStatus(type: ProviderType, id: Types.ObjectId): Promise<ProviderStatus | undefined> {
    if (type === ProviderType.Airline) {
      if (!this.airlines) throw this.unavailable();
      const airline = await this.airlines.findById(id).select('status');
      return airline ? airline.status ?? ProviderStatus.Active : undefined;
    }
    const hotels = this.requireHotels();
    const hotel = await hotels.findOne({ _id: id }, { projection: { status: 1 } });
    if (!hotel) return undefined;
    if (hotel.status === undefined) return ProviderStatus.Active;
    if (!isProviderStatus(hotel.status)) {
      throw new ServiceUnavailableException('Hotel provider status contains an unsupported value');
    }
    return hotel.status;
  }

  private async writeStatus(
    type: ProviderType,
    id: Types.ObjectId,
    expected: ProviderStatus,
    next: ProviderStatus,
  ): Promise<boolean> {
    const filter = expected === ProviderStatus.Active
      ? { _id: id, $or: [{ status: ProviderStatus.Active }, { status: { $exists: false } }] }
      : { _id: id, status: expected };
    if (type === ProviderType.Airline) {
      if (!this.airlines) throw this.unavailable();
      const result = await this.airlines.updateOne(filter, { $set: { status: next } });
      return result.matchedCount > 0;
    }
    const result = await this.requireHotels().updateOne(filter, { $set: { status: next } });
    return result.matchedCount > 0;
  }

  private async notifyAffectedParties(type: ProviderType, providerId: Types.ObjectId): Promise<void> {
    const users = this.users;
    if (!users || !this.notifications) throw this.unavailable();
    const roles = type === ProviderType.Airline
      ? [UserRole.AirlineModerator]
      : [UserRole.HotelModerator];
    const moderators = await users.find({ assignedProviderId: providerId, role: { $in: roles } }).select('_id').lean().exec();
    const bookingUsers = await this.findActiveBookingUserIds(type, providerId);
    const recipientIds = new Set([
      ...moderators.map((moderator) => moderator._id.toString()),
      ...bookingUsers,
    ]);
    await Promise.all([...recipientIds].map((userId) => this.notifications!.createNotification(userId, {
      type: NotificationType.ProviderSuspension,
      category: NotificationCategory.Provider,
      title: `${capitalize(type)} deactivated`,
      message: `An administrator deactivated this ${type}. Existing Confirmed bookings remain valid, and new bookings are unavailable.`,
      eventId: providerId.toString(),
    })));
  }

  private async findActiveBookingUserIds(type: ProviderType, providerId: Types.ObjectId): Promise<string[]> {
    if (!this.connection) throw this.unavailable();
    if (type === ProviderType.Airline) {
      const flightIds = await this.connection.collection('flights').distinct('_id', { airlineId: providerId });
      if (flightIds.length === 0) return [];
      const userIds = await this.connection.collection('flight_bookings').distinct('userId', {
        status: { $in: [FlightBookingStatus.PendingPayment, FlightBookingStatus.Confirmed] },
        $or: [
          { flightId: { $in: flightIds } },
          { returnFlightId: { $in: flightIds } },
        ],
      });
      return userIds.map((userId) => userId.toString());
    }
    const userIds = await this.connection.collection('hotel_reservations').distinct('userId', {
      hotelId: providerId,
      status: { $in: [HotelReservationStatus.PendingPayment, HotelReservationStatus.Confirmed] },
    });
    return userIds.map((userId) => userId.toString());
  }

  private requireHotels() {
    if (!this.connection) throw this.unavailable();
    return this.connection.collection('hotels');
  }

  private unavailable() {
    return new ServiceUnavailableException('Provider status controls are unavailable because the database or notifications are not configured');
  }

  private requireAuditLog(): AdminAuditLogService {
    if (!this.auditLog) {
      throw new ServiceUnavailableException('Administrative audit logging is unavailable');
    }
    return this.auditLog;
  }
}

function isProviderStatus(value: unknown): value is ProviderStatus {
  return Object.values(ProviderStatus).includes(value as ProviderStatus);
}

function capitalize(value: string): string {
  return value[0].toUpperCase() + value.slice(1);
}
