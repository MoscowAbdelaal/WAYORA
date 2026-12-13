import { BadRequestException, Inject, Injectable, Optional, ServiceUnavailableException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { City } from '../../common/reference/city.schema';
import { Country } from '../../common/reference/country.schema';
import { FieldValidationError } from '../../common/validation/validation-error.util';
import { ProviderStatus } from '../../common/provider-status';
import { HotelSearchResponseDto, HotelSearchResultDto } from './dto/hotel-search-response.dto';
import { HotelSearchOrder, HotelSearchSort, SearchHotelsQueryDto } from './dto/search-hotels-query.dto';
import { HotelRoomsService } from './hotel-rooms.service';
import { qualifyingNightlyPrice, stayDateProblems, utcCalendarDate } from './hotel-stay-availability';
import { Hotel, HotelPhoto } from './schemas/hotel.schema';

interface QualifyingHotel {
  id: string;
  nightlyPrice: number;
  currency: string | null;
  availableRoomCount: number;
}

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
    const dateProblems = stayDateProblems(query.checkIn, query.checkOut, utcCalendarDate((this.clock ?? (() => new Date()))()));
    for (const problem of dateProblems) errors.push({ field: problem.field, messages: [problem.message] });
    const guests = wholeCount(query.guests, 'guests', errors);
    const roomCount = wholeCount(query.rooms ?? 1, 'rooms', errors);
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    if (!Number.isInteger(page) || page < 1) errors.push({ field: 'page', messages: ['page must be a whole number of at least 1'] });
    if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
      errors.push({ field: 'limit', messages: ['limit must be a whole number from 1 to 50'] });
    }
    validateFilters(query, errors);
    const location = await this.resolveLocation(query, errors);
    if (errors.length > 0 || dateProblems.length > 0 || guests === undefined || roomCount === undefined || !location) {
      throw new BadRequestException({
        message: errors.flatMap((error) => error.messages),
        errors,
      });
    }

    const hotels = this.requireHotels();
    const filter: {
      status: ProviderStatus;
      cityId?: string;
      countryCode?: string;
      averageRating?: { $gte: number };
    } = { status: ProviderStatus.Active };
    if (location.city) filter.cityId = location.city.city_id;
    if (location.country) filter.countryCode = location.country.code;
    if (query.minRating !== undefined) filter.averageRating = { $gte: query.minRating };
    const matches = await hotels.find(filter).select('_id').lean().exec();
    const checkIn = query.checkIn;
    const checkOut = query.checkOut;
    const freeRooms = await this.rooms.freeRoomsForHotels(
      matches.map((hotel) => hotel._id.toString()),
      checkIn,
      checkOut,
    );
    const fitting = matches.flatMap((hotel): QualifyingHotel[] => {
      const id = hotel._id.toString();
      const available = freeRooms.get(id) ?? [];
      const nightlyPrice = qualifyingNightlyPrice(available, roomCount, guests);
      if (nightlyPrice === null) return [];
      if (query.minPrice !== undefined && nightlyPrice < query.minPrice) return [];
      if (query.maxPrice !== undefined && nightlyPrice > query.maxPrice) return [];
      return [{ id, nightlyPrice, currency: available.find((room) => room.price === nightlyPrice)?.currency ?? null, availableRoomCount: available.length }];
    });

    const pageItems = await this.orderedPage(fitting, query.sort, query.order ?? HotelSearchOrder.Asc, page, limit);
    const docs = pageItems.length === 0
      ? []
      : await hotels.find({ _id: { $in: pageItems.map((item) => new Types.ObjectId(item.id)) } }).lean().exec();
    const byId = new Map(docs.map((hotel) => [hotel._id.toString(), hotel]));
    return {
      items: await Promise.all(pageItems.map((item) => this.toResult(byId.get(item.id)!, item))),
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
      filters: appliedFilters(query),
    };
  }

  /**
   * Sorts the qualifying hotels in MongoDB and returns one page. Full hotel documents are loaded only for that page.
   * Equal prices or ratings keep name, then id, ascending.
   */
  private async orderedPage(
    fitting: readonly QualifyingHotel[],
    sort: HotelSearchSort | undefined,
    order: HotelSearchOrder,
    page: number,
    limit: number,
  ): Promise<QualifyingHotel[]> {
    if (fitting.length === 0) return [];
    // Use $switch instead of $getField with a computed key: computed $getField.field
    // expressions are only supported by MongoDB 7.2+, while this query must also
    // work against older supported MongoDB deployments.
    const priceBranches = fitting.map((item) => ({
      case: { $eq: ['$_id', new Types.ObjectId(item.id)] },
      // MongoDB requires this key in each $switch branch; it is not a Promise method.
      // oxlint-disable-next-line no-thenable
      then: item.nightlyPrice,
    }));
    const direction = order === HotelSearchOrder.Desc ? -1 : 1;
    const sortSpec: Record<string, 1 | -1> = sort === HotelSearchSort.Price
      ? { nightlyPrice: direction, name: 1, _id: 1 }
      : sort === HotelSearchSort.Rating
        ? { averageRating: direction, name: 1, _id: 1 }
        : { name: 1, _id: 1 };
    const rows = await this.requireHotels().aggregate<{ _id: Types.ObjectId }>([
      { $match: { _id: { $in: fitting.map((item) => new Types.ObjectId(item.id)) } } },
      {
        $addFields: {
          nightlyPrice: { $switch: { branches: priceBranches, default: null } },
        },
      },
      { $project: { _id: 1, nightlyPrice: 1, name: 1, averageRating: 1 } },
      { $sort: sortSpec },
      { $skip: (page - 1) * limit },
      { $limit: limit },
    ]).exec();
    const byId = new Map(fitting.map((item) => [item.id, item]));
    return rows.map((row) => byId.get(row._id.toString())!);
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

  private async toResult(hotel: Hotel & { _id: { toString(): string } }, availability: QualifyingHotel): Promise<HotelSearchResultDto> {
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
      availableRoomCount: availability.availableRoomCount,
      nightlyPrice: availability.nightlyPrice,
      currency: availability.currency,
      averageRating: hotel.averageRating ?? null,
      reviewCount: hotel.reviewCount ?? 0,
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

function appliedFilters(query: SearchHotelsQueryDto) {
  return {
    minPrice: query.minPrice ?? null,
    maxPrice: query.maxPrice ?? null,
    minRating: query.minRating ?? null,
    sort: query.sort ?? null,
    order: query.sort ? query.order ?? HotelSearchOrder.Asc : null,
  };
}

function validateFilters(query: SearchHotelsQueryDto, errors: FieldValidationError[]): void {
  for (const field of ['minPrice', 'maxPrice'] as const) {
    const value = query[field];
    if (value !== undefined && (!Number.isInteger(value) || value < 0)) {
      errors.push({ field, messages: [`${field} must be a whole number of at least 0`] });
    }
  }
  if (query.minPrice !== undefined && query.maxPrice !== undefined && query.minPrice > query.maxPrice) {
    errors.push({ field: 'minPrice', messages: ['minPrice cannot exceed maxPrice'] });
  }
  if (query.minRating !== undefined && (!Number.isInteger(query.minRating) || query.minRating < 1 || query.minRating > 5)) {
    errors.push({ field: 'minRating', messages: ['minRating must be a whole number from 1 to 5'] });
  }
  if (query.sort !== undefined && query.sort !== HotelSearchSort.Price && query.sort !== HotelSearchSort.Rating) {
    errors.push({ field: 'sort', messages: ['sort must be price or rating'] });
  }
  if (query.order !== undefined && query.order !== HotelSearchOrder.Asc && query.order !== HotelSearchOrder.Desc) {
    errors.push({ field: 'order', messages: ['order must be asc or desc'] });
  }
  if (query.order !== undefined && query.sort === undefined) {
    errors.push({ field: 'order', messages: ['order requires sort (price or rating)'] });
  }
}

function wholeCount(value: number, field: 'guests' | 'rooms', errors: FieldValidationError[]): number | undefined {
  if (!Number.isInteger(value) || value < 1) {
    errors.push({ field, messages: [`${field} must be a whole number of at least 1`] });
    return undefined;
  }
  return value;
}
