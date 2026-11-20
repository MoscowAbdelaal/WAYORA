import { BadRequestException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Model } from 'mongoose';
import { Airport } from '../common/reference/airport.schema';
import type { AuthenticatedUser } from '../modules/auth/auth-session.service';
import { UserRole } from '../modules/auth/schemas/user.schema';
import { AirportReferenceService } from '../modules/flights/airport-reference.service';
import { FlightSearchService } from '../modules/flights/flight-search.service';
import { TripType } from '../modules/flights/round-trip';
import { FlightSortField, SortOrder } from '../modules/flights/dto/search-flights-query.dto';
import { ItinerariesService } from './itineraries.service';
import { ItineraryFlightSearchService } from './itinerary-flight-search.service';
import { ItineraryFlightSearchQueryDto } from './dto/itinerary-flight-search-query.dto';
import { Test, TestingModule } from '@nestjs/testing';
import { ConfigModule } from '@nestjs/config';
import { ModulesContainer } from '@nestjs/core';
import { FlightsModule } from '../modules/flights/flights.module';
import { HotelsModule } from '../modules/hotels/hotels.module';
import { ItinerariesModule } from './itineraries.module';
import { AuthModule } from '../modules/auth/auth.module';
import { AuthorizationModule } from '../modules/authorization/authorization.module';
import { PlatformCurrencyModule } from '../common/currency/platform-currency.module';
import { FLIGHT_BOOKING_NOTIFICATION_SOURCE } from '../modules/flights/flight-booking-integration';

describe('ITN-26 canonical mapping, date defaults and delegation', () => {
  const actor = { id: 'owner', role: UserRole.RegisteredUser } as AuthenticatedUser;
  function fixture(destinations = [{ iata_code: 'CAI', country_code: 'EG' }, { iata_code: 'SPX', country_code: 'EG' }]) {
    const city = { city_id: 'cairo', name: 'Display text is not a matching key', country_code: 'EG' };
    const itinerary = { startDate: new Date('2030-12-30'), days: [{ city, date: '2030-12-30' }, { city, date: '2030-12-31' }, { city: { ...city, city_id: 'paris' }, date: '2031-01-01' }] };
    const itineraries = { detail: jest.fn().mockResolvedValue(itinerary), publicDetail: jest.fn() };
    const result = { items: [], total: 0, page: 1, limit: 10, totalPages: 0 };
    const flights = { find: jest.fn().mockResolvedValue(result) };
    const references = { requireAirport: jest.fn().mockResolvedValue({ iata_code: 'LHR' }) };
    const airports = { find: jest.fn().mockReturnValue({ sort: () => ({ lean: () => ({ exec: async () => destinations }) }) }) };
    const service = new ItineraryFlightSearchService(itineraries as unknown as ItinerariesService, flights as unknown as FlightSearchService,
      references as unknown as AirportReferenceService, airports as unknown as Model<Airport>);
    const query = Object.assign(new ItineraryFlightSearchQueryDto(), { departureAirport: 'lhr', passengers: 2 });
    return { service, itineraries, itinerary, flights, references, airports, query, result };
  }
  it('maps only by canonical city_id, delegates all destinations and keeps each raw result unchanged', async () => {
    const f = fixture(); const result = await f.service.search('trip', actor, f.query);
    expect(f.airports.find).toHaveBeenCalledWith({ city_id: 'cairo' }, expect.any(Object));
    expect(result.destinationAirports).toEqual(['CAI', 'SPX']); expect(f.flights.find).toHaveBeenCalledTimes(2);
    expect(result.results[0].search).toBe(f.result);
    expect(f.flights.find.mock.calls.map(([q]) => q.arrivalAirport)).toEqual(['CAI', 'SPX']);
    expect(f.flights.find).toHaveBeenCalledWith(expect.objectContaining({ departureAirport: 'LHR', departureDate: '2030-12-30', passengers: 2, tripType: TripType.OneWay }));
  });
  it('defaults round-trip return to the last itinerary day, not exclusive checkout or the first group end', async () => {
    const f = fixture(); f.query.tripType = TripType.RoundTrip;
    const result = await f.service.search('trip', actor, f.query);
    expect(result.returnDate).toBe('2031-01-01');
    expect(f.flights.find).toHaveBeenCalledWith(expect.objectContaining({ returnDate: '2031-01-01', tripType: TripType.RoundTrip }));
  });
  it('allows explicit dates and forwards shared passenger/pagination/filter/sort options unchanged', async () => {
    const f = fixture(); Object.assign(f.query, { tripType: TripType.RoundTrip, departureDate: '2031-02-01', returnDate: '2031-02-05',
      page: 2, limit: 3, returnPage: 4, returnLimit: 5, minPrice: 100, maxPrice: 500, sort: FlightSortField.Price, order: SortOrder.Desc });
    await f.service.search('trip', actor, f.query);
    expect(f.flights.find).toHaveBeenCalledWith(expect.objectContaining({ ...f.query, departureAirport: 'LHR', arrivalAirport: 'CAI' }));
  });
  it('returns explicit unsupported destination without guessing a same-name airport', async () => {
    const f = fixture([]); const result = await f.service.search('trip', actor, f.query);
    expect(result).toMatchObject({ status: 'unsupported-destination', reason: 'no-airports-for-city', destinationAirports: [], results: [] });
    expect(f.references.requireAirport).toHaveBeenCalledWith('lhr', 'departureAirport'); expect(f.flights.find).not.toHaveBeenCalled();
  });
  it.each(['returnDate', 'returnPage', 'returnLimit'].flatMap((field) => [
    { field, soleOrigin: false }, { field, soleOrigin: true },
  ]))('rejects one-way return fields before unsupported-destination early return: %j', async ({ field, soleOrigin }) => {
    const f = fixture(soleOrigin ? [{ iata_code: 'LHR', country_code: 'EG' }] : []);
    Object.assign(f.query, { [field]: field === 'returnDate' ? '2030-12-07' : 1 });
    await expect(f.service.search('trip', actor, f.query)).rejects.toBeInstanceOf(BadRequestException);
    expect(f.flights.find).not.toHaveBeenCalled();
  });
  it('skips identical origin/destination pairs without hiding other airports in the city', async () => {
    const f = fixture(); f.references.requireAirport.mockResolvedValue({ iata_code: 'CAI' });
    const result = await f.service.search('trip', actor, f.query); expect(result.destinationAirports).toEqual(['CAI', 'SPX']);
    expect(f.flights.find).toHaveBeenCalledTimes(1); expect(result.results[0].arrivalAirport).toBe('SPX');
  });
  it('reports unsupported destination if the only matching airport is the origin', async () => {
    const f = fixture([{ iata_code: 'LHR', country_code: 'EG' }]);
    expect(await f.service.search('trip', actor, f.query)).toMatchObject({ status: 'unsupported-destination', reason: 'no-distinct-destination-airport', results: [] });
    expect(f.flights.find).not.toHaveBeenCalled();
  });
  it('rejects a missing first day before airport inventory search', async () => {
    const f = fixture(); f.itinerary.days = [];
    await expect(f.service.search('trip', actor, f.query)).rejects.toBeInstanceOf(BadRequestException); expect(f.flights.find).not.toHaveBeenCalled();
  });
  it('rejects an unknown origin even when the destination has no airports', async () => {
    const f = fixture([]); f.references.requireAirport.mockRejectedValue(new BadRequestException());
    await expect(f.service.search('trip', actor, f.query)).rejects.toBeInstanceOf(BadRequestException); expect(f.airports.find).not.toHaveBeenCalled();
  });
  it('fails explicitly on inconsistent destination-country references', async () => {
    const f = fixture([{ iata_code: 'CAI', country_code: 'XX' }]);
    await expect(f.service.search('trip', actor, f.query)).rejects.toBeInstanceOf(ServiceUnavailableException); expect(f.flights.find).not.toHaveBeenCalled();
  });
  it('reuses existing Public access after an owner miss', async () => {
    const f = fixture(); f.itineraries.detail.mockRejectedValue(new NotFoundException()); f.itineraries.publicDetail.mockResolvedValue(f.itinerary);
    await f.service.search('trip', actor, f.query); expect(f.itineraries.publicDetail).toHaveBeenCalledWith('trip');
  });
  it('denies inaccessible Private data before resolving origin or searching flights', async () => {
    const f = fixture(); f.itineraries.detail.mockRejectedValue(new NotFoundException()); f.itineraries.publicDetail.mockRejectedValue(new NotFoundException());
    await expect(f.service.search('trip', actor, f.query)).rejects.toBeInstanceOf(NotFoundException); expect(f.references.requireAirport).not.toHaveBeenCalled();
  });
  it('does not bypass persistence failures through Public access', async () => {
    const f = fixture(); f.itineraries.detail.mockRejectedValue(new ServiceUnavailableException());
    await expect(f.service.search('trip', actor, f.query)).rejects.toBeInstanceOf(ServiceUnavailableException); expect(f.itineraries.publicDetail).not.toHaveBeenCalled();
  });
  it('propagates existing flight validation/availability errors without substituting results', async () => {
    const f = fixture(); f.flights.find.mockRejectedValue(new BadRequestException('Existing search validation'));
    await expect(f.service.search('trip', actor, f.query)).rejects.toBeInstanceOf(BadRequestException);
  });
  it('shares one configured flight module without losing booking integration providers', async () => {
    const previousUri = process.env.MONGODB_URI; delete process.env.MONGODB_URI;
    let module: TestingModule | undefined;
    try {
      const notificationSource = {};
      const sharedHotels = HotelsModule.forRoot();
      const sharedFlights = FlightsModule.forRoot({ providers: [{ provide: FLIGHT_BOOKING_NOTIFICATION_SOURCE, useValue: notificationSource }] });
      module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }), AuthModule.forRoot(),
        AuthorizationModule, PlatformCurrencyModule.forRoot(), sharedHotels, sharedFlights, ItinerariesModule.forRoot(sharedHotels, sharedFlights)] }).compile();
      expect([...module.get(ModulesContainer).values()].filter((item) => item.metatype === FlightsModule)).toHaveLength(1);
      expect(module.get(FLIGHT_BOOKING_NOTIFICATION_SOURCE)).toBe(notificationSource);
      expect(module.get(ItineraryFlightSearchService)).toBeInstanceOf(ItineraryFlightSearchService);
    } finally {
      await module?.close(); if (previousUri === undefined) delete process.env.MONGODB_URI; else process.env.MONGODB_URI = previousUri;
    }
  });
});
