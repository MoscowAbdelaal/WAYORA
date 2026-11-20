import { BadRequestException, Inject, Injectable, Optional, ServiceUnavailableException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { City } from '../../common/reference/city.schema';
import { Country } from '../../common/reference/country.schema';
import { FieldValidationError } from '../../common/validation/validation-error.util';
import { ProviderStatus } from '../../common/provider-status';
import { HotelSearchResponseDto, HotelSearchResultDto } from './dto/hotel-search-response.dto';
import { SearchHotelsQueryDto } from './dto/search-hotels-query.dto';
import { HotelRoomsService } from './hotel-rooms.service';
import { selectRoomsForRequest, utcCalendarDate } from './hotel-stay-availability';
import { Hotel, HotelPhoto } from './schemas/hotel.schema';

/** Supplies the instant used to reject a check-in before today. */
export const HOTEL_SEARCH_CLOCK = Symbol('HOTEL_SEARCH_CLOCK');
export type HotelSearchClock = () => Date;

/**
 * Public hotel search (HTL-11). Guests and registered users receive the same results.
 * Availability comes from HotelRoomsService, which booking will reuse.
 */
@Injectable()
export class HotelSearchService {
  constructor(
    private readonly rooms: HotelRoomsService,
    @Optional() @Inject(HOTEL_SEARCH_CLOCK) private readonly clock?: HotelSearchClock,
    @Optional() @InjectModel(Hotel.name) private readonly hotels?: Model<Hotel>,
    @Optional() @InjectModel(City.name) private readonly cities?: Model<City>,
    @Optional() @InjectModel(Country.name) private readonly countries?: Model<Country>,
  ) {}

  async search(query: SearchHotelsQueryDto): Promise<HotelSearchResponseDto> {
    const errors: FieldValidationError[] = [];
    const checkIn = calendarDate(query.checkIn, 'checkIn', errors);
    const checkOut = calendarDate(query.checkOut, 'checkOut', errors);
    if (checkIn && checkOut && checkOut <= checkIn) {
      errors.push({ field: 'checkOut', messages: ['checkOut must be after checkIn'] });
    }
    if (checkIn && checkIn < utcCalendarDate((this.clock ?? (() => new Date()))())) {
      errors.push({ field: 'checkIn', messages: ['checkIn cannot be before today'] });
    }
    const guests = wholeCount(query.guests, 'guests', errors);
    const roomCount = wholeCount(query.rooms ?? 1, 'rooms', errors);
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    if (!Number.isInteger(page) || page < 1) errors.push({ field: 'page', messages: ['page must be a whole number of at least 1'] });
    if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
      errors.push({ field: 'limit', messages: ['limit must be a whole number from 1 to 50'] });
    }
    const location = await this.resolveLocation(query, errors);
    if (errors.length > 0 || !checkIn || !checkOut || guests === undefined || roomCount === undefined || !location) {
      throw new BadRequestException({
        message: errors.flatMap((error) => error.messages),
        errors,
      });
    }

    const hotels = this.requireHotels();
    const filter: { status: ProviderStatus; cityId?: string; countryCode?: string } = { status: ProviderStatus.Active };
    if (location.city) filter.cityId = location.city.city_id;
    if (location.country) filter.countryCode = location.country.code;
    const matches = await hotels.find(filter).sort({ name: 1, _id: 1 }).lean().exec();
    const freeRooms = await this.rooms.freeRoomsForHotels(
      matches.map((hotel) => hotel._id.toString()),
      checkIn,
      checkOut,
    );
    const fitting = matches.flatMap((hotel) => {
      const available = freeRooms.get(hotel._id.toString()) ?? [];
      return selectRoomsForRequest(available, roomCount, guests) ? [{ hotel, availableRoomCount: available.length }] : [];
    });

    const start = (page - 1) * limit;
    const pageItems = fitting.slice(start, start + limit);
    return {
      items: await Promise.all(pageItems.map((item) => this.toResult(item.hotel, item.availableRoomCount))),
      total: fitting.length,
      page,
      limit,
      totalPages: fitting.length === 0 ? 0 : Math.ceil(fitting.length / limit),
      criteria: {
        ...(location.city ? { city: location.city } : {}),
        ...(location.country ? { country: location.country } : {}),
        checkIn,
        checkOut,
        guests,
        rooms: roomCount,
      },
    };
  }

  private async resolveLocation(
    query: SearchHotelsQueryDto,
    errors: FieldValidationError[],
  ): Promise<{ city?: { city_id: string; name: string }; country?: { code: string; name: string } } | undefined> {
    const cityId = query.cityId?.trim();
    const countryCode = query.countryCode?.trim().toUpperCase();
    if (!cityId && !countryCode) {
      errors.push({ field: 'cityId', messages: ['Provide a cityId or a countryCode'] });
      return undefined;
    }
    const { cities, countries } = this.requireReferenceData();
    const city = cityId ? await cities.findOne({ city_id: cityId }).lean() : null;
    const country = countryCode ? await countries.findOne({ code: countryCode }).lean() : null;
    if (cityId && !city) errors.push({ field: 'cityId', messages: ['cityId must reference a canonical seeded city_id'] });
    if (countryCode && !country) {
      errors.push({ field: 'countryCode', messages: ['countryCode must reference a canonical seeded country code'] });
    }
    if (city && country && city.country_code !== country.code) {
      errors.push({ field: 'countryCode', messages: ['countryCode does not match the seeded country of cityId'] });
    }
    if (errors.some((error) => error.field === 'cityId' || error.field === 'countryCode')) return undefined;
    return {
      ...(city ? { city: { city_id: city.city_id, name: city.name } } : {}),
      ...(country ? { country: { code: country.code, name: country.name } } : {}),
    };
  }

  private async toResult(hotel: Hotel & { _id: { toString(): string } }, availableRoomCount: number): Promise<HotelSearchResultDto> {
    const { cities, countries } = this.requireReferenceData();
    const [city, country] = await Promise.all([
      cities.findOne({ city_id: hotel.cityId }).lean(),
      countries.findOne({ code: hotel.countryCode }).lean(),
    ]);
    if (!city || !country || city.country_code !== country.code) {
      throw new ServiceUnavailableException('Hotel reference data is inconsistent; run the reference seed');
    }
    return {
      id: hotel._id.toString(),
      name: hotel.name,
      address: hotel.address,
      city: { city_id: city.city_id, name: city.name },
      country: { code: country.code, name: country.name },
      description: hotel.description,
      photos: (hotel.photos ?? []).map((photo: HotelPhoto) => ({ assetId: photo.assetId, url: photo.url })),
      starClassification: hotel.starClassification,
      amenities: [...(hotel.amenities ?? [])],
      availableRoomCount,
    };
  }

  private requireHotels(): Model<Hotel> {
    if (!this.hotels) throw new ServiceUnavailableException('Hotel search is unavailable because the database is not configured');
    return this.hotels;
  }

  private requireReferenceData(): { cities: Model<City>; countries: Model<Country> } {
    if (!this.cities || !this.countries) {
      throw new ServiceUnavailableException('Hotel reference data is unavailable; run the reference seed');
    }
    return { cities: this.cities, countries: this.countries };
  }
}

function calendarDate(value: string, field: 'checkIn' | 'checkOut', errors: FieldValidationError[]): string | undefined {
  if (!isCalendarDate(value)) {
    errors.push({ field, messages: [`${field} must be a real calendar date`] });
    return undefined;
  }
  return value;
}

function wholeCount(value: number, field: 'guests' | 'rooms', errors: FieldValidationError[]): number | undefined {
  if (!Number.isInteger(value) || value < 1) {
    errors.push({ field, messages: [`${field} must be a whole number of at least 1`] });
    return undefined;
  }
  return value;
}

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}
