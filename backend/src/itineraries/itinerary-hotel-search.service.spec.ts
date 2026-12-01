import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Types } from 'mongoose';
import type { AuthenticatedUser } from '../modules/auth/auth-session.service';
import { UserRole } from '../modules/auth/schemas/user.schema';
import { HotelSearchService } from '../modules/hotels/hotel-search.service';
import { ItinerariesService } from './itineraries.service';
import { groupConsecutiveItineraryDays } from './itinerary-days';
import { ItineraryHotelSearchService } from './itinerary-hotel-search.service';
import { ItineraryHotelSearchQueryDto } from './dto/itinerary-hotel-search-query.dto';
import { Test, TestingModule } from '@nestjs/testing';
import { ConfigModule } from '@nestjs/config';
import { ModulesContainer } from '@nestjs/core';
import { HotelsModule } from '../modules/hotels/hotels.module';
import { ItinerariesModule } from './itineraries.module';
import { AuthModule } from '../modules/auth/auth.module';
import { AuthorizationModule } from '../modules/authorization/authorization.module';
import { PlatformCurrencyModule } from '../common/currency/platform-currency.module';

describe('ITN-25 date derivation and hotel search delegation', () => {
  const actor = { id: new Types.ObjectId().toString(), role: UserRole.RegisteredUser } as AuthenticatedUser;
  function fixture(startDate: string, cityIds: string[]) {
    const days = cityIds.map((cityId) => ({ _id: new Types.ObjectId(), cityId, notes: '' }));
    const cityGroups = groupConsecutiveItineraryDays(new Date(startDate), days).map((g) => ({ ...g,
      city: { city_id: g.cityId, name: 'Display name is not a search key', country_code: 'EG' } }));
    const itineraries = { detail: jest.fn().mockResolvedValue({ cityGroups }), publicDetail: jest.fn() };
    const response = { items: [], total: 0, page: 2, limit: 5, totalPages: 0 };
    const hotels = { search: jest.fn().mockResolvedValue(response) };
    const service = new ItineraryHotelSearchService(itineraries as unknown as ItinerariesService, hotels as unknown as HotelSearchService);
    const query = Object.assign(new ItineraryHotelSearchQueryDto(), { groupStartDayId: days[0]._id.toString(), guests: 3, rooms: 2, page: 2, limit: 5 });
    return { service, hotels, itineraries, query, days, response };
  }
  it.each([
    ['2026-12-30', ['cairo', 'cairo', 'cairo'], '2027-01-02'],
    ['2028-02-28', ['cairo', 'cairo'], '2028-03-01'],
    ['2027-02-28', ['cairo'], '2027-03-01'],
    ['2026-12-01', ['cairo'], '2026-12-02'],
  ])('derives exclusive checkout across calendar boundaries from %s', async (start, cities, end) => {
    const f = fixture(start, cities);
    expect(await f.service.search('trip', actor, f.query)).toBe(f.response);
    expect(f.hotels.search).toHaveBeenCalledTimes(1);
    expect(f.hotels.search).toHaveBeenCalledWith({ cityId: 'cairo', countryCode: 'EG', checkIn: start, checkOut: end, guests: 3, rooms: 2, page: 2, limit: 5 });
    expect(f.itineraries.publicDetail).not.toHaveBeenCalled();
  });
  it('keeps a later non-consecutive visit to the same city separate', async () => {
    const f = fixture('2026-12-01', ['cairo', 'paris', 'cairo']); f.query.groupStartDayId = f.days[2]._id.toString().toUpperCase();
    await f.service.search('trip', actor, f.query);
    expect(f.hotels.search).toHaveBeenCalledWith(expect.objectContaining({ cityId: 'cairo', checkIn: '2026-12-03', checkOut: '2026-12-04' }));
  });
  it('rejects a day inside a group rather than treating it as a separate visit', async () => {
    const f = fixture('2026-12-01', ['cairo', 'cairo']); f.query.groupStartDayId = f.days[1]._id.toString();
    await expect(f.service.search('trip', actor, f.query)).rejects.toBeInstanceOf(NotFoundException); expect(f.hotels.search).not.toHaveBeenCalled();
  });
  it('rejects an empty itinerary without querying hotels', async () => {
    const f = fixture('2026-12-01', ['cairo']); f.itineraries.detail.mockResolvedValue({ cityGroups: [] });
    await expect(f.service.search('trip', actor, f.query)).rejects.toBeInstanceOf(NotFoundException); expect(f.hotels.search).not.toHaveBeenCalled();
  });
  it('allows the existing Public access fallback after an owner miss', async () => {
    const f = fixture('2026-12-01', ['cairo']); const detail = await f.itineraries.detail();
    f.itineraries.detail.mockRejectedValue(new NotFoundException()); f.itineraries.publicDetail.mockResolvedValue(detail);
    await f.service.search('trip', actor, f.query); expect(f.itineraries.publicDetail).toHaveBeenCalledWith('trip'); expect(f.hotels.search).toHaveBeenCalledTimes(1);
  });
  it('denies inaccessible sources before hotel search', async () => {
    const f = fixture('2026-12-01', ['cairo']); f.itineraries.detail.mockRejectedValue(new NotFoundException()); f.itineraries.publicDetail.mockRejectedValue(new NotFoundException());
    await expect(f.service.search('trip', actor, f.query)).rejects.toBeInstanceOf(NotFoundException); expect(f.hotels.search).not.toHaveBeenCalled();
  });
  it('propagates reference/persistence errors without bypassing them through Public access', async () => {
    const f = fixture('2026-12-01', ['cairo']); f.itineraries.detail.mockRejectedValue(new ServiceUnavailableException());
    await expect(f.service.search('trip', actor, f.query)).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(f.itineraries.publicDetail).not.toHaveBeenCalled(); expect(f.hotels.search).not.toHaveBeenCalled();
  });
  it('composes the actual modules with one shared hotel module and reservation guard', async () => {
    const previousUri = process.env.MONGODB_URI;
    delete process.env.MONGODB_URI;
    let module: TestingModule | undefined;
    try {
      const sharedHotels = HotelsModule.forRoot();
      module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        AuthModule.forRoot(), AuthorizationModule, PlatformCurrencyModule.forRoot(), sharedHotels, ItinerariesModule.forRoot(sharedHotels)] }).compile();
      expect([...module.get(ModulesContainer).values()].filter((item) => item.metatype === HotelsModule)).toHaveLength(1);
      expect(module.get(ItineraryHotelSearchService)).toBeInstanceOf(ItineraryHotelSearchService);
    } finally {
      await module?.close();
      if (previousUri === undefined) delete process.env.MONGODB_URI;
      else process.env.MONGODB_URI = previousUri;
    }
  });
});
