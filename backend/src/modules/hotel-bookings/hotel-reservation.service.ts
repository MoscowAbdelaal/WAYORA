import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { HydratedDocument, Model, Types } from 'mongoose';
import { PlatformCurrencyService } from '../../common/currency/platform-currency.service';
import { FieldValidationError } from '../../common/validation/validation-error.util';
import { City } from '../../common/reference/city.schema';
import { Country } from '../../common/reference/country.schema';
import { ProviderStatus } from '../../common/provider-status';
import { generateBookingReference } from '../flight-bookings/booking-reference';
import { HOTEL_SEARCH_CLOCK, type HotelSearchClock } from '../hotels/hotel-search.service';
import { HotelRoomsService } from '../hotels/hotel-rooms.service';
import { stayCoveredByPeriods, stayDateProblems, stayNights, utcCalendarDate } from '../hotels/hotel-stay-availability';
import { Hotel } from '../hotels/schemas/hotel.schema';
import { HotelRoom } from '../hotels/schemas/hotel-room.schema';
import { CreateHotelReservationDto } from './dto/create-hotel-reservation.dto';
import { HotelReservationResponseDto } from './dto/hotel-reservation-response.dto';
import { HotelReservationGuard } from './hotel-reservation.guard';
import { HotelReservationStatus } from './hotel-reservation-status';
import { HotelReservation, HotelReservationRoom } from './schemas/hotel-reservation.schema';

/** Unpaid room holds last 10 minutes (HTL-18). Payment confirmation is a separate step. */
export const HOTEL_HOLD_MS = 10 * 60 * 1000;
const REFERENCE_ATTEMPTS = 5;

/**
 * Creates one Pending Payment reservation for the authenticated user (HTL-16).
 * Every selected room is held together. The status is not Confirmed.
 */
@Injectable()
export class HotelReservationService {
  constructor(
    private readonly roomService: HotelRoomsService,
    private readonly guard: HotelReservationGuard,
    private readonly currency: PlatformCurrencyService,
    @Optional() @Inject(HOTEL_SEARCH_CLOCK) private readonly clock?: HotelSearchClock,
    @Optional() @InjectModel(HotelReservation.name) private readonly reservations?: Model<HotelReservation>,
    @Optional() @InjectModel(Hotel.name) private readonly hotels?: Model<Hotel>,
    @Optional() @InjectModel(HotelRoom.name) private readonly rooms?: Model<HotelRoom>,
    @Optional() @InjectModel(City.name) private readonly cities?: Model<City>,
    @Optional() @InjectModel(Country.name) private readonly countries?: Model<Country>,
  ) {}

  async create(userId: string, input: CreateHotelReservationDto, idempotencyKey?: string): Promise<HotelReservationResponseDto> {
    if (!Types.ObjectId.isValid(userId)) invalid('userId', 'The authenticated user is not valid');
    if (idempotencyKey !== undefined && !/^[A-Za-z0-9_-]{8,128}$/.test(idempotencyKey)) {
      invalid('Idempotency-Key', 'Use 8 to 128 letters, digits, underscores or hyphens');
    }
    const attempt = idempotencyKey === undefined ? undefined : {
      idempotencyKey,
      requestDigest: createHash('sha256').update(JSON.stringify([
        input.hotelId, input.checkIn, input.checkOut,
        input.rooms.map(({ roomId, adults, children }) => [roomId, adults, children]),
      ])).digest('hex'),
    };
    if (attempt) {
      await this.requireReservations().init();
      const replay = await this.findReplay(userId, attempt);
      if (replay) return toHotelReservationResponse(replay);
    }
    const dateProblems = stayDateProblems(input.checkIn, input.checkOut, utcCalendarDate(this.now()));
    if (dateProblems.length > 0) {
      throw new BadRequestException({
        message: dateProblems.map((problem) => problem.message),
        errors: dateProblems.map((problem) => ({ field: problem.field, messages: [problem.message] })),
      });
    }
    assertGuests(input);
    let created: HotelReservationDocument;
    try {
      const hotel = await this.loadHotel(input.hotelId);
      const location = await this.locationOf(hotel);
      const selected = await this.loadRooms(hotel._id, input);
      const currency = await this.currency.getCurrency();
      if (selected.some((room) => room.currency !== currency)) {
        throw new ServiceUnavailableException('A room price does not use the platform currency');
      }
      created = await this.guard.lockAll(
        input.rooms.map((room) => room.roomId),
        () => this.hold(userId, input, hotel, location, currency, attempt),
      );
    } catch (error) {
      if (attempt && (error instanceof ConflictException || isDuplicateKeyOn(error, 'idempotencyKey'))) {
        const replay = await this.findReplay(userId, attempt);
        if (replay) return toHotelReservationResponse(replay);
      }
      throw error;
    }
    return toHotelReservationResponse(created);
  }

  private async findReplay(userId: string, attempt: ReservationAttempt, session?: import('mongoose').ClientSession) {
    const reservation = await this.requireReservations()
      .findOne({ userId: new Types.ObjectId(userId), idempotencyKey: attempt.idempotencyKey }).session(session ?? null).exec();
    if (reservation && reservation.requestDigest !== attempt.requestDigest) {
      throw new ConflictException('This Idempotency-Key was already used for a different reservation request');
    }
    return reservation;
  }

  private async hold(
    userId: string,
    input: CreateHotelReservationDto,
    hotel: Hotel & { _id: Types.ObjectId },
    location: { cityId: string; cityName: string; countryCode: string; countryName: string },
    currency: string,
    requestAttempt?: ReservationAttempt,
  ): Promise<HotelReservationDocument> {
    const reservations = this.requireReservations();
    const session = await reservations.db.startSession();
    let created: HotelReservationDocument | undefined;
    try {
      for (let attempt = 1; ; attempt += 1) {
        const reservationId = new Types.ObjectId();
        const bookingReference = generateBookingReference();
        try {
          await session.withTransaction(async () => {
            const replay = requestAttempt && await this.findReplay(userId, requestAttempt, session);
            created = replay || await this.claim(reservationId, bookingReference, userId, input, hotel._id, location, currency, session, requestAttempt);
          });
          break;
        } catch (error) {
          if (isDuplicateKeyOn(error, 'bookingReference') && attempt < REFERENCE_ATTEMPTS) continue;
          throw error;
        }
      }
    } finally {
      await session.endSession();
    }
    if (!created) throw new ServiceUnavailableException('The reservation could not be created');
    return created;
  }

  private async claim(
    reservationId: Types.ObjectId,
    bookingReference: string,
    userId: string,
    input: CreateHotelReservationDto,
    hotelId: Types.ObjectId,
    location: { cityId: string; cityName: string; countryCode: string; countryName: string },
    currency: string,
    session: import('mongoose').ClientSession,
    attempt?: ReservationAttempt,
  ): Promise<HotelReservationDocument> {
    const now = this.now();
    const holdExpiresAt = new Date(now.getTime() + HOTEL_HOLD_MS);
    const hotel = await this.requireHotels().findById(hotelId).session(session).exec();
    if (!hotel || hotel.status !== ProviderStatus.Active) {
      throw new ConflictException('Deactivated hotels cannot be reserved');
    }
    const nights = stayNights(input.checkIn, input.checkOut);
    const fresh = await this.requireRooms().find({
      _id: { $in: input.rooms.map((room) => new Types.ObjectId(room.roomId)) },
      hotelId,
    }).session(session).exec();
    const byId = new Map(fresh.map((room) => [room._id.toString(), room]));
    const snapshots: HotelReservationRoom[] = [];
    for (const [index, requested] of input.rooms.entries()) {
      const room = byId.get(requested.roomId);
      if (!room) invalid(`rooms.${index}.roomId`, 'Room was not found in this hotel');
      if (requested.adults + requested.children.length > room.maxOccupancy) {
        invalid(`rooms.${index}`, `This room holds at most ${room.maxOccupancy} guests`);
      }
      if (!roomAvailable(room, input.checkIn, input.checkOut)) {
        throw new ConflictException('A selected room is no longer available for the entire stay');
      }
      const claim = await this.guard.activeOverlapStatus(requested.roomId, input.checkIn, input.checkOut);
      if (claim) throw new ConflictException(`A selected room overlaps a ${claim} reservation`);
      const totalStayPrice = room.pricePerNight * nights;
      if (!Number.isSafeInteger(totalStayPrice)) invalid('checkOut', 'The stay is too long to price in minor units');
      snapshots.push({
        roomId: room._id,
        name: room.name,
        type: room.type,
        beds: room.beds,
        maxOccupancy: room.maxOccupancy,
        adults: requested.adults,
        children: [...requested.children],
        pricePerNight: room.pricePerNight,
        currency: room.currency,
        totalStayPrice,
      });
    }
    const total = snapshots.reduce((sum, room) => sum + room.totalStayPrice, 0);
    if (!Number.isSafeInteger(total)) invalid('checkOut', 'The stay is too long to price in minor units');
    for (const snapshot of [...snapshots].sort((left, right) => left.roomId.toString().localeCompare(right.roomId.toString()))) {
      await this.requireRooms().updateOne(
        { _id: snapshot.roomId, hotelId },
        { $pull: { heldStays: { holdExpiresAt: { $ne: null, $lte: now } } } },
        { session },
      ).exec();
      const result = await this.requireRooms().updateOne(
        {
          _id: snapshot.roomId,
          hotelId,
          status: ProviderStatus.Active,
          pricePerNight: snapshot.pricePerNight,
          currency,
          $nor: [
            { blockedPeriods: { $elemMatch: { startDate: { $lt: input.checkOut }, endDate: { $gt: input.checkIn } } } },
            {
              heldStays: {
                $elemMatch: {
                  startDate: { $lt: input.checkOut },
                  endDate: { $gt: input.checkIn },
                  $or: [{ holdExpiresAt: null }, { holdExpiresAt: { $gt: now } }],
                },
              },
            },
          ],
        },
        {
          $push: {
            heldStays: {
              reservationId,
              startDate: input.checkIn,
              endDate: input.checkOut,
              holdExpiresAt,
            },
          },
        },
        { session },
      ).exec();
      if (result.matchedCount !== 1) throw new ConflictException('A selected room is no longer available for the entire stay');
    }
    const [created] = await this.requireReservations().create([{
      _id: reservationId,
      bookingReference,
      ...attempt,
      userId: new Types.ObjectId(userId),
      hotelId,
      ...location,
      checkIn: input.checkIn,
      checkOut: input.checkOut,
      nights,
      rooms: snapshots,
      status: HotelReservationStatus.PendingPayment,
      totalAmount: { value: total, currency },
      holdExpiresAt,
    }], { session });
    return created;
  }

  private async loadHotel(hotelId: string): Promise<Hotel & { _id: Types.ObjectId }> {
    if (!Types.ObjectId.isValid(hotelId)) throw new NotFoundException('Hotel not found');
    const hotel = await this.requireHotels().findById(hotelId).exec();
    if (!hotel) throw new NotFoundException('Hotel not found');
    if (hotel.status !== ProviderStatus.Active) throw new ConflictException('Deactivated hotels cannot be reserved');
    return hotel as Hotel & { _id: Types.ObjectId };
  }

  private async loadRooms(hotelId: Types.ObjectId, input: CreateHotelReservationDto): Promise<HotelRoom[]> {
    const found = await this.requireRooms().find({
      _id: { $in: input.rooms.map((room) => new Types.ObjectId(room.roomId)) },
      hotelId,
    }).exec();
    const byId = new Map(found.map((room) => [room._id.toString(), room]));
    const errors: FieldValidationError[] = [];
    input.rooms.forEach((requested, index) => {
      const room = byId.get(requested.roomId);
      if (!room) {
        errors.push({ field: `rooms.${index}.roomId`, messages: ['Room was not found in this hotel'] });
        return;
      }
      const guests = requested.adults + requested.children.length;
      if (guests > room.maxOccupancy) {
        errors.push({ field: `rooms.${index}`, messages: [`This room holds at most ${room.maxOccupancy} guests`] });
      }
    });
    if (errors.length > 0) {
      throw new BadRequestException({ message: errors.flatMap((error) => error.messages), errors });
    }
    const free = await this.roomService.freeRoomsForHotels([hotelId.toString()], input.checkIn, input.checkOut);
    const freeIds = new Set((free.get(hotelId.toString()) ?? []).map((room) => room.id));
    if (input.rooms.some((room) => !freeIds.has(room.roomId))) {
      throw new ConflictException('A selected room is no longer available for the entire stay');
    }
    return found;
  }

  private async locationOf(hotel: Pick<Hotel, 'cityId' | 'countryCode'>): Promise<{
    cityId: string;
    cityName: string;
    countryCode: string;
    countryName: string;
  }> {
    if (!this.cities || !this.countries) {
      throw new ServiceUnavailableException('Hotel reference data is unavailable; run the reference seed');
    }
    const [city, country] = await Promise.all([
      this.cities.findOne({ city_id: hotel.cityId }).lean(),
      this.countries.findOne({ code: hotel.countryCode }).lean(),
    ]);
    if (!city || !country || city.country_code !== country.code) {
      throw new ServiceUnavailableException('Hotel reference data is inconsistent; run the reference seed');
    }
    return { cityId: city.city_id, cityName: city.name, countryCode: country.code, countryName: country.name };
  }

  private now(): Date {
    return (this.clock ?? (() => new Date()))();
  }

  private requireReservations(): Model<HotelReservation> {
    if (!this.reservations) throw new ServiceUnavailableException('Hotel reservations are unavailable because the database is not configured');
    return this.reservations;
  }

  private requireHotels(): Model<Hotel> {
    if (!this.hotels) throw new ServiceUnavailableException('Hotel reservations are unavailable because the database is not configured');
    return this.hotels;
  }

  private requireRooms(): Model<HotelRoom> {
    if (!this.rooms) throw new ServiceUnavailableException('Hotel reservations are unavailable because the database is not configured');
    return this.rooms;
  }
}

type HotelReservationDocument = HydratedDocument<HotelReservation>;
type ReservationAttempt = { idempotencyKey: string; requestDigest: string };

function assertGuests(input: CreateHotelReservationDto): void {
  const errors: FieldValidationError[] = [];
  const seen = new Set<string>();
  input.rooms.forEach((room, index) => {
    if (seen.has(room.roomId)) errors.push({ field: `rooms.${index}.roomId`, messages: ['Select each room only once'] });
    seen.add(room.roomId);
    if (!Number.isInteger(room.adults) || room.adults < 0) {
      errors.push({ field: `rooms.${index}.adults`, messages: ['adults must be a whole number of at least 0'] });
    }
    if (!Array.isArray(room.children) || room.children.some((age) => !Number.isInteger(age) || age < 0 || age > 17)) {
      errors.push({ field: `rooms.${index}.children`, messages: ['Each child must be a whole number of years from 0 through 17'] });
    }
    if (Number.isInteger(room.adults) && room.adults >= 0 && Array.isArray(room.children) && room.children.every((age) => Number.isInteger(age)) && room.adults + room.children.length < 1) {
      errors.push({ field: `rooms.${index}`, messages: ['Assign at least one guest to each room'] });
    }
  });
  const adults = input.rooms.reduce((sum, room) => sum + (Number.isInteger(room.adults) && room.adults > 0 ? room.adults : 0), 0);
  if (adults < 1) errors.push({ field: 'rooms', messages: ['A reservation needs at least one adult'] });
  if (errors.length > 0) throw new BadRequestException({ message: errors.flatMap((error) => error.messages), errors });
}

function roomAvailable(room: HotelRoom, checkIn: string, checkOut: string): boolean {
  return room.status === ProviderStatus.Active
    && stayCoveredByPeriods(room.availabilityPeriods ?? [], checkIn, checkOut)
    && !(room.blockedPeriods ?? []).some((period) => period.startDate < checkOut && period.endDate > checkIn);
}

export function toHotelReservationResponse(reservation: HotelReservationDocument): HotelReservationResponseDto {
  return {
    id: reservation._id.toString(),
    bookingReference: reservation.bookingReference,
    status: reservation.status,
    hotelId: reservation.hotelId.toString(),
    city: { city_id: reservation.cityId, name: reservation.cityName },
    country: { code: reservation.countryCode, name: reservation.countryName },
    checkIn: reservation.checkIn,
    checkOut: reservation.checkOut,
    nights: reservation.nights,
    rooms: reservation.rooms.map((room) => ({
      roomId: room.roomId.toString(),
      name: room.name,
      type: room.type,
      beds: room.beds,
      maxOccupancy: room.maxOccupancy,
      adults: room.adults,
      children: [...room.children],
      pricePerNight: room.pricePerNight,
      currency: room.currency,
      totalStayPrice: room.totalStayPrice,
    })),
    totalAmount: { value: reservation.totalAmount.value, currency: reservation.totalAmount.currency },
    holdExpiresAt: reservation.holdExpiresAt.toISOString(),
    ...(reservation.confirmedAt ? { confirmedAt: reservation.confirmedAt.toISOString() } : {}),
  };
}

function invalid(field: string, message: string): never {
  throw new BadRequestException({ message: [message], errors: [{ field, messages: [message] }] });
}

function isDuplicateKeyOn(error: unknown, field: string): boolean {
  const details = error as { code?: number; keyPattern?: Record<string, unknown> } | null;
  return details?.code === 11000 && details.keyPattern?.[field] !== undefined;
}
