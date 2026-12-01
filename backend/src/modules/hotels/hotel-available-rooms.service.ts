import { BadRequestException, Inject, Injectable, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { City } from '../../common/reference/city.schema';
import { Country } from '../../common/reference/country.schema';
import { ProviderStatus } from '../../common/provider-status';
import { AvailableHotelRoomsQueryDto } from './dto/available-hotel-rooms-query.dto';
import { AvailableHotelRoomsResponseDto, AvailableStayRoomDto } from './dto/available-hotel-rooms-response.dto';
import type { AvailableHotelRoom } from './hotel-room-availability';
import { HotelRoomsService } from './hotel-rooms.service';
import { HOTEL_SEARCH_CLOCK, type HotelSearchClock } from './hotel-search.service';
import { stayDateProblems, stayNights, utcCalendarDate } from './hotel-stay-availability';
import { Hotel } from './schemas/hotel.schema';

/**
 * Public room details for a hotel stay (HTL-15).
 * Availability is HotelRoomsService.freeRoomsForHotels, the same check hotel search uses.
 * Returning these rooms does not create a reservation or a payment hold.
 */
@Injectable()
export class HotelAvailableRoomsService {
  constructor(
    private readonly rooms: HotelRoomsService,
    @Optional() @Inject(HOTEL_SEARCH_CLOCK) private readonly clock?: HotelSearchClock,
    @Optional() @InjectModel(Hotel.name) private readonly hotels?: Model<Hotel>,
    @Optional() @InjectModel(City.name) private readonly cities?: Model<City>,
    @Optional() @InjectModel(Country.name) private readonly countries?: Model<Country>,
  ) {}

  async forStay(hotelId: string, query: AvailableHotelRoomsQueryDto): Promise<AvailableHotelRoomsResponseDto> {
    if (!Types.ObjectId.isValid(hotelId)) throw new NotFoundException('Hotel not found');
    const dateProblems = stayDateProblems(query.checkIn, query.checkOut, utcCalendarDate((this.clock ?? (() => new Date()))()));
    if (dateProblems.length > 0) {
      throw new BadRequestException({
        message: dateProblems.map((problem) => problem.message),
        errors: dateProblems.map((problem) => ({ field: problem.field, messages: [problem.message] })),
      });
    }

    const hotel = await this.requireHotels().findById(hotelId).lean().exec();
    if (!hotel) throw new NotFoundException('Hotel not found');
    const location = await this.location(hotel.cityId, hotel.countryCode);
    const nights = stayNights(query.checkIn, query.checkOut);
    const free = hotel.status === ProviderStatus.Active
      ? (await this.rooms.freeRoomsForHotels([hotelId], query.checkIn, query.checkOut)).get(hotelId) ?? []
      : [];
    const chosen = this.choose(free, query);
    return {
      hotelId,
      city: location.city,
      country: location.country,
      checkIn: query.checkIn,
      checkOut: query.checkOut,
      nights,
      rooms: chosen.map((room) => quote(room, nights)),
    };
  }

  private choose(free: AvailableHotelRoom[], query: AvailableHotelRoomsQueryDto): AvailableHotelRoom[] {
    const quotable = free.filter(canQuote);
    if (!query.roomIds?.length) return quotable;
    if (new Set(query.roomIds).size !== query.roomIds.length) {
      invalid('roomIds', 'Select each room only once');
    }
    const byId = new Map(quotable.map((room) => [room.id, room]));
    const missing = query.roomIds.filter((id) => !byId.has(id));
    if (missing.length > 0) invalid('roomIds', 'Every selected room must be available for the entire stay');
    const selected = query.roomIds.map((id) => byId.get(id)!);
    if (query.guests !== undefined && selected.reduce((sum, room) => sum + (room.maxOccupancy ?? 0), 0) < query.guests) {
      invalid('guests', 'The selected rooms cannot accommodate the requested guests');
    }
    return selected;
  }

  private async location(cityId: string, countryCode: string): Promise<{
    city: { city_id: string; name: string };
    country: { code: string; name: string };
  }> {
    if (!this.cities || !this.countries) {
      throw new ServiceUnavailableException('Hotel reference data is unavailable; run the reference seed');
    }
    const [city, country] = await Promise.all([
      this.cities.findOne({ city_id: cityId }).lean(),
      this.countries.findOne({ code: countryCode }).lean(),
    ]);
    if (!city || !country || city.country_code !== country.code) {
      throw new ServiceUnavailableException('Hotel reference data is inconsistent; run the reference seed');
    }
    return {
      city: { city_id: city.city_id, name: city.name },
      country: { code: country.code, name: country.name },
    };
  }

  private requireHotels(): Model<Hotel> {
    if (!this.hotels) throw new ServiceUnavailableException('Hotel rooms are unavailable because the database is not configured');
    return this.hotels;
  }
}

function canQuote(room: AvailableHotelRoom): boolean {
  return Number.isInteger(room.price) && (room.price ?? 0) >= 1
    && Number.isInteger(room.beds) && (room.beds ?? 0) >= 1
    && Number.isInteger(room.maxOccupancy) && (room.maxOccupancy ?? 0) >= 1
    && typeof room.type === 'string' && room.type.length > 0
    && typeof room.currency === 'string' && room.currency.length > 0;
}

function quote(room: AvailableHotelRoom, nights: number): AvailableStayRoomDto {
  const pricePerNight = room.price as number;
  const totalStayPrice = pricePerNight * nights;
  if (!Number.isSafeInteger(totalStayPrice)) invalid('checkOut', 'The stay is too long to price in minor units');
  return {
    id: room.id,
    name: room.name,
    type: room.type as string,
    beds: room.beds as number,
    maxOccupancy: room.maxOccupancy as number,
    pricePerNight,
    currency: room.currency as string,
    totalStayPrice,
  };
}

function invalid(field: string, message: string): never {
  throw new BadRequestException({ message: [message], errors: [{ field, messages: [message] }] });
}
