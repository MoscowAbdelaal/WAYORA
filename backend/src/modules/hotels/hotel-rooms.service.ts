import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { PlatformCurrencyService } from '../../common/currency/platform-currency.service';
import { ProviderStatus } from '../../common/provider-status';
import type { AuthenticatedUser } from '../auth/auth-session.service';
import { User } from '../auth/schemas/user.schema';
import { ResourceAccessPolicy } from '../authorization/resource-access.policy';
import { CreateHotelRoomDto } from './dto/create-hotel-room.dto';
import { HotelRoom, HotelRoomDocument } from './schemas/hotel-room.schema';
import { Hotel } from './schemas/hotel.schema';
import { HotelRoomResponseDto } from './dto/hotel-room-response.dto';
import { CreateHotelRoomAvailabilityDto } from './dto/create-hotel-room-availability.dto';
import { HotelRoomAvailabilityResponseDto } from './dto/hotel-room-availability-response.dto';
import { UpdateHotelRoomDto } from './dto/update-hotel-room.dto';
import { UpdateHotelRoomAvailabilityDto } from './dto/update-hotel-room-availability.dto';
import { HotelRoomStatus, HotelRoomStatusListResponseDto } from './dto/hotel-room-status-response.dto';
import { HotelRoomStatusQueryDto } from './dto/hotel-room-status-query.dto';
import { HOTEL_ROOM_STATUS_RESERVATIONS } from './hotel-room-status';
import type { HotelRoomStatusReservations } from './hotel-room-status';
import { HOTEL_ROOM_RESERVATION_GUARD, type HotelRoomReservationGuard } from './hotel-room-reservation-guard';
import type { AvailableHotelRoom, HotelRoomAvailability } from './hotel-room-availability';
import { stayCoveredByPeriods } from './hotel-stay-availability';

@Injectable()
export class HotelRoomsService implements HotelRoomAvailability {
  constructor(
    private readonly resourceAccess: ResourceAccessPolicy,
    private readonly currency: PlatformCurrencyService,
    @Optional() @InjectModel(HotelRoom.name) private readonly rooms?: Model<HotelRoom>,
    @Optional() @InjectModel(Hotel.name) private readonly hotels?: Model<Hotel>,
    @Optional() @InjectModel(User.name) private readonly users?: Model<User>,
    @Optional() @Inject(HOTEL_ROOM_STATUS_RESERVATIONS) private readonly reservations?: HotelRoomStatusReservations,
    @Optional() @Inject(HOTEL_ROOM_RESERVATION_GUARD) private readonly reservationGuard?: HotelRoomReservationGuard,
  ) {}

  async create(actor: AuthenticatedUser, hotelId: string, input: CreateHotelRoomDto): Promise<HotelRoomResponseDto> {
    const rooms = this.requireRooms();
    if (!Types.ObjectId.isValid(hotelId)) throw hotelNotFound();
    this.resourceAccess.assertHotelModeratorProfileAccess(
      { id: actor.id, role: actor.role, assignedProviderId: await this.assignedHotelId(actor.id) },
      hotelId,
    );
    const hotel = await this.requireHotel(hotelId);
    if ((hotel.status ?? ProviderStatus.Active) !== ProviderStatus.Active) {
      throw new ConflictException('Deactivated hotels cannot add rooms');
    }
    const name = input.name.trim();
    const duplicate = await rooms.findOne({ hotelId: hotel._id, name }).select('_id').lean().exec();
    if (duplicate) throw new ConflictException('A room with this name already exists in this hotel');
    const currency = await this.currency.getCurrency();
    try {
      const room = await rooms.create({
        hotelId: hotel._id,
        name,
        type: input.type.trim(),
        beds: input.beds,
        maxOccupancy: input.maxOccupancy,
        pricePerNight: input.pricePerNight,
        currency,
      });
      return toResponse(room);
    } catch (error) {
      if (isDuplicateKeyError(error)) throw new ConflictException('A room with this name already exists in this hotel');
      throw error;
    }
  }

  async list(actor: AuthenticatedUser, hotelId: string): Promise<HotelRoomResponseDto[]> {
    const rooms = this.requireRooms();
    if (!Types.ObjectId.isValid(hotelId)) throw hotelNotFound();
    this.resourceAccess.assertHotelModeratorProfileAccess(
      { id: actor.id, role: actor.role, assignedProviderId: await this.assignedHotelId(actor.id) },
      hotelId,
    );
    await this.requireHotel(hotelId);
    const currency = await this.currency.getCurrency();
    const records = await rooms.find({ hotelId: new Types.ObjectId(hotelId) }).sort({ name: 1, _id: 1 }).exec();
    records.forEach((room) => assertRoomCurrency(room.currency, currency));
    return records.map(toResponse);
  }

  async update(actor: AuthenticatedUser, hotelId: string, roomId: string, input: UpdateHotelRoomDto): Promise<HotelRoomResponseDto> {
    const rooms = this.requireRooms();
    if (!Types.ObjectId.isValid(hotelId) || !Types.ObjectId.isValid(roomId)) throw new NotFoundException('Room not found');
    this.resourceAccess.assertHotelModeratorProfileAccess(
      { id: actor.id, role: actor.role, assignedProviderId: await this.assignedHotelId(actor.id) },
      hotelId,
    );
    await this.requireHotel(hotelId);
    const currency = await this.currency.getCurrency();
    const updates = Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined));
    if (Object.keys(updates).length === 0) throw new BadRequestException('At least one room field is required');
    const roomFilter = { _id: new Types.ObjectId(roomId), hotelId: new Types.ObjectId(hotelId) };
    if (input.pricePerNight !== undefined) {
      // A moderator explicitly supplying a replacement price supplies it in the current platform currency.
      updates.currency = currency;
    } else {
      const existing = await rooms.findOne(roomFilter).select('currency').exec();
      if (!existing) throw new NotFoundException('Room not found');
      assertRoomCurrency(existing.currency, currency);
    }
    const room = await rooms.findOneAndUpdate(
      { ...roomFilter, ...(input.pricePerNight === undefined ? { currency } : {}) },
      { $set: updates },
      { returnDocument: 'after', runValidators: true },
    ).exec();
    if (!room) throw new NotFoundException('Room not found');
    assertRoomCurrency(room.currency, currency);
    return toResponse(room);
  }

  async addAvailability(
    actor: AuthenticatedUser,
    hotelId: string,
    roomId: string,
    input: CreateHotelRoomAvailabilityDto,
  ): Promise<HotelRoomAvailabilityResponseDto> {
    const rooms = this.requireRooms();
    if (!Types.ObjectId.isValid(hotelId) || !Types.ObjectId.isValid(roomId)) throw hotelNotFound();
    this.resourceAccess.assertHotelModeratorProfileAccess(
      { id: actor.id, role: actor.role, assignedProviderId: await this.assignedHotelId(actor.id) },
      hotelId,
    );
    await this.requireHotel(hotelId);
    const startDate = normalizeDate(input.startDate, 'startDate');
    const endDate = normalizeDate(input.endDate, 'endDate');
    if (startDate >= endDate) throw new BadRequestException('endDate must be after startDate');

    const result = await rooms.updateOne(
      {
        _id: new Types.ObjectId(roomId),
        hotelId: new Types.ObjectId(hotelId),
        $or: [
          { availabilityPeriods: { $exists: false } },
          { availabilityPeriods: { $not: { $elemMatch: { startDate: { $lt: endDate }, endDate: { $gt: startDate } } } } },
        ],
      $nor: [{ blockedPeriods: { $elemMatch: { startDate: { $lt: endDate }, endDate: { $gt: startDate } } } }],
      },
      { $push: { availabilityPeriods: { startDate, endDate } } },
    ).exec();
    if (result.matchedCount === 0) {
      const room = await rooms.findById(roomId).select('_id hotelId availabilityPeriods').lean().exec();
      if (!room) throw new NotFoundException('Room not found');
      if (room.hotelId.toString() !== hotelId) throw new NotFoundException('Room not found');
      throw new ConflictException('Availability period overlaps an existing period or room block');
    }
    return this.availability(actor, hotelId, roomId);
  }

  async availability(actor: AuthenticatedUser, hotelId: string, roomId: string): Promise<HotelRoomAvailabilityResponseDto> {
    const rooms = this.requireRooms();
    if (!Types.ObjectId.isValid(hotelId) || !Types.ObjectId.isValid(roomId)) throw new NotFoundException('Room not found');
    this.resourceAccess.assertHotelModeratorProfileAccess(
      { id: actor.id, role: actor.role, assignedProviderId: await this.assignedHotelId(actor.id) },
      hotelId,
    );
    const room = await rooms.findById(roomId).select('hotelId availabilityPeriods blockedPeriods').lean().exec();
    if (!room) throw new NotFoundException('Room not found');
    if (room.hotelId.toString() !== hotelId) throw new NotFoundException('Room not found');
    return {
      roomId,
      periods: [...(room.availabilityPeriods ?? [])].sort((a, b) => a.startDate.localeCompare(b.startDate)),
      blockedPeriods: [...(room.blockedPeriods ?? [])].sort((a, b) => a.startDate.localeCompare(b.startDate)),
    };
  }

  async blockDates(
    actor: AuthenticatedUser,
    hotelId: string,
    roomId: string,
    input: CreateHotelRoomAvailabilityDto,
  ): Promise<HotelRoomAvailabilityResponseDto> {
    const { room } = await this.authorizedRoom(actor, hotelId, roomId);
    const startDate = normalizeDate(input.startDate, 'startDate');
    const endDate = normalizeDate(input.endDate, 'endDate');
    if (startDate >= endDate) throw new BadRequestException('endDate must be after startDate');
    const guard = this.requireReservationGuard();
    await guard.withInventoryLock(roomId, async () => {
      const reservationStatus = await guard.activeOverlapStatus(roomId, startDate, endDate);
      if (reservationStatus) throw new ConflictException(`The requested dates overlap a ${reservationStatus} reservation`);
      const result = await this.requireRooms().updateOne({
        _id: room._id,
        hotelId: new Types.ObjectId(hotelId),
        status: ProviderStatus.Active,
        $or: [
          { blockedPeriods: { $exists: false } },
          { blockedPeriods: { $not: { $elemMatch: { startDate: { $lt: endDate }, endDate: { $gt: startDate } } } } },
        ],
      }, { $push: { blockedPeriods: { startDate, endDate } } }).exec();
      if (result.matchedCount === 0) throw new ConflictException('The room is inactive or the block overlaps an existing block');
    });
    return this.availability(actor, hotelId, roomId);
  }

  async deactivate(actor: AuthenticatedUser, hotelId: string, roomId: string): Promise<HotelRoomResponseDto> {
    const { room } = await this.authorizedRoom(actor, hotelId, roomId);
    if (room.status === ProviderStatus.Deactivated) return toResponse(room as HotelRoomDocument);
    return this.requireReservationGuard().withInventoryLock(roomId, async () => {
      if (await this.requireReservationGuard().hasActiveReservation(roomId)) {
        throw new ConflictException('A room with a Confirmed reservation or active Pending Payment hold cannot be deactivated');
      }
      const updated = await this.requireRooms().findOneAndUpdate(
        { _id: room._id, hotelId: new Types.ObjectId(hotelId), status: ProviderStatus.Active },
        { $set: { status: ProviderStatus.Deactivated } },
        { returnDocument: 'after' },
      ).exec();
      if (!updated) throw new ConflictException('The room changed while it was being deactivated');
      return toResponse(updated);
    });
  }

  async delete(actor: AuthenticatedUser, hotelId: string, roomId: string): Promise<void> {
    const { room } = await this.authorizedRoom(actor, hotelId, roomId);
    const guard = this.requireReservationGuard();
    await guard.withInventoryLock(roomId, async () => {
      if (await guard.hasReservationHistory(roomId)) throw new ConflictException('A room with reservation history cannot be deleted');
      if (await guard.hasActiveReservation(roomId)) {
        throw new ConflictException('A room with a Confirmed reservation or active Pending Payment hold cannot be deleted');
      }
      const result = await this.requireRooms().deleteOne({ _id: room._id, hotelId: new Types.ObjectId(hotelId) }).exec();
      if (result.deletedCount === 0) throw new NotFoundException('Room not found');
    });
  }

  async roomsForStay(hotelId: string, checkIn: string, checkOut: string): Promise<AvailableHotelRoom[]> {
    if (!Types.ObjectId.isValid(hotelId)) throw new NotFoundException('Hotel not found');
    const grouped = await this.freeRoomsForHotels([hotelId], checkIn, checkOut);
    return grouped.get(hotelId) ?? [];
  }

  /** Rooms free for every night of the stay, grouped by hotel. Search and room details share this check. */
  async freeRoomsForHotels(hotelIds: readonly string[], checkIn: string, checkOut: string): Promise<Map<string, AvailableHotelRoom[]>> {
    const startDate = normalizeDate(checkIn, 'checkIn');
    const endDate = normalizeDate(checkOut, 'checkOut');
    if (startDate >= endDate) throw new BadRequestException('checkOut must be after checkIn');
    const ids = hotelIds.filter((id) => Types.ObjectId.isValid(id)).map((id) => new Types.ObjectId(id));
    const grouped = new Map<string, AvailableHotelRoom[]>();
    if (ids.length === 0) return grouped;
    const currency = await this.currency.getCurrency();
    const candidates = await this.requireRooms().find({
      hotelId: { $in: ids },
      status: { $ne: ProviderStatus.Deactivated },
      availabilityPeriods: { $elemMatch: { startDate: { $lt: endDate }, endDate: { $gt: startDate } } },
      $nor: [{ blockedPeriods: { $elemMatch: { startDate: { $lt: endDate }, endDate: { $gt: startDate } } } }],
    }).sort({ name: 1, _id: 1 }).lean().exec();
    candidates.forEach((room) => assertRoomCurrency(room.currency, currency));
    const covered = candidates.filter((room) => stayCoveredByPeriods(room.availabilityPeriods ?? [], startDate, endDate));
    const guard = this.reservationGuard;
    const free = guard
      ? await Promise.all(covered.map(async (room) => !(await guard.activeOverlapStatus(room._id.toString(), startDate, endDate))))
      : covered.map(() => true);
    covered.forEach((room, index) => {
      if (!free[index]) return;
      const hotelKey = room.hotelId.toString();
      const list = grouped.get(hotelKey) ?? [];
      list.push({
        id: room._id.toString(),
        name: room.name,
        type: room.type,
        beds: room.beds,
        maxOccupancy: room.maxOccupancy,
        price: room.pricePerNight,
        currency: room.currency,
      });
      grouped.set(hotelKey, list);
    });
    return grouped;
  }

  private async authorizedRoom(actor: AuthenticatedUser, hotelId: string, roomId: string) {
    if (!Types.ObjectId.isValid(hotelId) || !Types.ObjectId.isValid(roomId)) throw new NotFoundException('Room not found');
    this.resourceAccess.assertHotelModeratorProfileAccess(
      { id: actor.id, role: actor.role, assignedProviderId: await this.assignedHotelId(actor.id) }, hotelId,
    );
    await this.requireHotel(hotelId);
    const room = await this.requireRooms().findOne({ _id: new Types.ObjectId(roomId), hotelId: new Types.ObjectId(hotelId) }).exec();
    if (!room) throw new NotFoundException('Room not found');
    return { room };
  }

  private requireReservationGuard(): HotelRoomReservationGuard {
    if (!this.reservationGuard) throw new ServiceUnavailableException('Hotel reservation checks are unavailable');
    return this.reservationGuard;
  }

  async replaceAvailability(
    actor: AuthenticatedUser,
    hotelId: string,
    roomId: string,
    input: UpdateHotelRoomAvailabilityDto,
  ): Promise<HotelRoomAvailabilityResponseDto> {
    this.requireRooms();
    if (!Types.ObjectId.isValid(hotelId) || !Types.ObjectId.isValid(roomId)) throw new NotFoundException('Room not found');
    const periods = input.periods.map((period) => ({
      startDate: normalizeDate(period.startDate, 'startDate'),
      endDate: normalizeDate(period.endDate, 'endDate'),
    }));
    periods.forEach((period) => {
      if (period.startDate >= period.endDate) throw new BadRequestException('endDate must be after startDate');
    });
    const sorted = [...periods].sort((a, b) => a.startDate.localeCompare(b.startDate));
    for (let index = 1; index < sorted.length; index += 1) {
      if (sorted[index].startDate < sorted[index - 1].endDate) {
        throw new ConflictException('Availability periods overlap');
      }
    }
    const guard = this.requireReservationGuard();
    return guard.withInventoryLock(roomId, async () => {
      const { room } = await this.authorizedRoom(actor, hotelId, roomId);
      const removed = removedAvailabilityRanges(room.availabilityPeriods ?? [], sorted);
      for (const range of removed) {
        if (await guard.hasConfirmedReservationOverlap(roomId, range.startDate, range.endDate)) {
          throw new ConflictException('Availability cannot be removed for dates with a confirmed reservation');
        }
      }

      const result = await this.requireRooms().updateOne(
        {
          _id: new Types.ObjectId(roomId),
          hotelId: new Types.ObjectId(hotelId),
          $nor: sorted.map(period => ({
            blockedPeriods: { $elemMatch: { startDate: { $lt: period.endDate }, endDate: { $gt: period.startDate } } },
          })),
        },
        { $set: { availabilityPeriods: sorted } },
      ).exec();
      if (result.matchedCount === 0) {
        const exists = await this.requireRooms().exists({ _id: new Types.ObjectId(roomId), hotelId: new Types.ObjectId(hotelId) }).exec();
        if (!exists) throw new NotFoundException('Room not found');
        throw new ConflictException('A submitted availability period overlaps a room block');
      }
      return this.availability(actor, hotelId, roomId);
    });
  }

  async status(
    actor: AuthenticatedUser,
    hotelId: string,
    query: HotelRoomStatusQueryDto,
  ): Promise<HotelRoomStatusListResponseDto> {
    const rooms = this.requireRooms();
    if (!Types.ObjectId.isValid(hotelId)) throw hotelNotFound();
    this.resourceAccess.assertHotelModeratorProfileAccess(
      { id: actor.id, role: actor.role, assignedProviderId: await this.assignedHotelId(actor.id) },
      hotelId,
    );
    await this.requireHotel(hotelId);
    const startDate = normalizeDate(query.startDate, 'startDate');
    const endDate = normalizeDate(query.endDate, 'endDate');
    if (startDate >= endDate) throw new BadRequestException('endDate must be after startDate');
    if (!this.reservations) {
      throw new ServiceUnavailableException('Hotel reservation status is unavailable because its adapter is not configured');
    }
    const [roomRecords, bookings] = await Promise.all([
      rooms.find({ hotelId: new Types.ObjectId(hotelId) }).sort({ name: 1, _id: 1 }).lean().exec(),
      this.reservations.reservationsForRange(hotelId, startDate, endDate),
    ]);
    const bookingByRoom = new Map(bookings.map((booking) => [booking.roomId, booking.reservationReference]));
    return {
      hotelId,
      startDate,
      endDate,
      rooms: roomRecords.map((room) => {
        const reservationReference = bookingByRoom.get(room._id.toString());
        if (reservationReference) return { roomId: room._id.toString(), roomName: room.name, status: HotelRoomStatus.Booked, reservationReference };
        const available = room.status !== ProviderStatus.Deactivated
          && (room.availabilityPeriods ?? []).some((period) => period.startDate <= startDate && period.endDate >= endDate)
          && !(room.blockedPeriods ?? []).some((period) => period.startDate < endDate && period.endDate > startDate);
        return { roomId: room._id.toString(), roomName: room.name, status: available ? HotelRoomStatus.Available : HotelRoomStatus.Blocked };
      }),
    };
  }

  private async requireHotel(hotelId: string): Promise<Hotel & { _id: Types.ObjectId }> {
    if (!this.hotels) throw new ServiceUnavailableException('Hotel rooms are unavailable because the database is not configured');
    const hotel = await this.hotels.findById(hotelId).exec();
    if (!hotel) throw hotelNotFound();
    return hotel as Hotel & { _id: Types.ObjectId };
  }

  private async assignedHotelId(userId: string): Promise<string | undefined> {
    if (!this.users) throw new ServiceUnavailableException('Hotel rooms are unavailable because the database is not configured');
    const user = await this.users.findById(userId).select('assignedProviderId').exec();
    return user?.assignedProviderId?.toString();
  }

  private requireRooms(): Model<HotelRoom> {
    if (!this.rooms) throw new ServiceUnavailableException('Hotel rooms are unavailable because the database is not configured');
    return this.rooms;
  }
}

function normalizeDate(value: string, field: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new BadRequestException(`${field} must use YYYY-MM-DD`);
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    throw new BadRequestException(`${field} must be a valid calendar date`);
  }
  return value;
}

function removedAvailabilityRanges(
  current: readonly { startDate: string; endDate: string }[],
  replacement: readonly { startDate: string; endDate: string }[],
): { startDate: string; endDate: string }[] {
  const removed: { startDate: string; endDate: string }[] = [];
  for (const existing of current) {
    let cursor = existing.startDate;
    for (const next of replacement) {
      if (next.endDate <= cursor || next.startDate >= existing.endDate) continue;
      const coveredStart = next.startDate < existing.startDate ? existing.startDate : next.startDate;
      const coveredEnd = next.endDate > existing.endDate ? existing.endDate : next.endDate;
      if (coveredStart > cursor) removed.push({ startDate: cursor, endDate: coveredStart });
      if (coveredEnd > cursor) cursor = coveredEnd;
      if (cursor >= existing.endDate) break;
    }
    if (cursor < existing.endDate) removed.push({ startDate: cursor, endDate: existing.endDate });
  }
  return removed;
}

function toResponse(room: HotelRoomDocument): HotelRoomResponseDto {
  return {
    id: room._id.toString(), hotelId: room.hotelId.toString(), name: room.name, type: room.type,
    beds: room.beds, maxOccupancy: room.maxOccupancy, pricePerNight: room.pricePerNight, currency: room.currency,
    status: room.status ?? ProviderStatus.Active,
  };
}

function hotelNotFound(): NotFoundException {
  return new NotFoundException('Hotel not found');
}

function assertRoomCurrency(roomCurrency: string | undefined, configuredCurrency: string): void {
  if (roomCurrency !== configuredCurrency) {
    throw new ServiceUnavailableException('A room price does not use the platform currency');
  }
}

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 11000;
}
