import { BadRequestException } from '@nestjs/common';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Connection, Model, Types } from 'mongoose';
import { PlatformCurrencyService } from '../../common/currency/platform-currency.service';
import { ProviderStatus } from '../../common/provider-status';
import { Airport, AirportSchema } from '../../common/reference/airport.schema';
import { Attraction, AttractionSchema } from '../../common/reference/attraction.schema';
import { City, CitySchema } from '../../common/reference/city.schema';
import { Country, CountrySchema } from '../../common/reference/country.schema';
import { loadReferenceDatasets, seedReferenceData } from '../../database/seeds/reference-data.seeder';
import { Airline, AirlineSchema } from '../airlines/schemas/airline.schema';
import { AirportReferenceService } from './airport-reference.service';
import { CabinType } from './cabin-type';
import { OneWaySearchResponseDto, RoundTripSearchResponseDto } from './dto/flight-search-response.dto';
import { FlightSortField, SearchFlightsQueryDto, SortOrder } from './dto/search-flights-query.dto';
import type { FlightClock } from './flight-clock';
import { FlightSearchService } from './flight-search.service';
import { FlightStatus } from './flight-status';
import { TripType } from './round-trip';
import { Flight, FlightSchema } from './schemas/flight.schema';

jest.setTimeout(120_000);

/** Fixed clock well before every searched date. */
const NOW = new Date('2030-10-01T00:00:00.000Z');

describe('Flight search price filter and sorting (FLT-15)', () => {
  let mongo: MongoMemoryServer;
  let connection: Connection;
  let flights: Model<Flight>;
  let airlines: Model<Airline>;
  let service: FlightSearchService;
  let egyptAir: Types.ObjectId;
  const clock: FlightClock = { now: () => NOW };

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-search-filters-test' }).asPromise();
    const airports = connection.model(Airport.name, AirportSchema) as unknown as Model<Airport>;
    const cities = connection.model(City.name, CitySchema) as unknown as Model<City>;
    const countries = connection.model(Country.name, CountrySchema) as unknown as Model<Country>;
    const attractions = connection.model(Attraction.name, AttractionSchema) as unknown as Model<Attraction>;
    flights = connection.model(Flight.name, FlightSchema) as unknown as Model<Flight>;
    airlines = connection.model(Airline.name, AirlineSchema) as unknown as Model<Airline>;
    await seedReferenceData({ airports, cities, countries, attractions }, await loadReferenceDatasets());
    const currency = { getCurrency: async () => 'EGP' } as unknown as PlatformCurrencyService;
    service = new FlightSearchService(new AirportReferenceService(airports, cities, countries), currency, flights, clock);
  });

  beforeEach(async () => {
    await Promise.all([flights.deleteMany({}), airlines.deleteMany({})]);
    egyptAir = await airline('MS');
  });

  afterAll(async () => {
    await connection?.close();
    await mongo?.stop();
  });

  async function airline(code: string, status = ProviderStatus.Active): Promise<Types.ObjectId> {
    return (await airlines.create({ name: `${code} Air`, code, status, logo: { assetId: 'a', url: `http://x/${code}.png` } }))._id;
  }

  type CabinSpec = { type?: CabinType; price: number; totalSeats?: number };
  let counter = 0;
  async function flight(options: {
    departure?: string;
    minutes?: number;
    cabins?: CabinSpec[];
    price?: number;
    from?: string;
    to?: string;
    status?: FlightStatus;
    airlineId?: Types.ObjectId;
  } = {}) {
    const departureTime = new Date(options.departure ?? '2030-12-05T10:00:00.000Z');
    const cabins = options.cabins ?? [{ price: options.price ?? 50000 }];
    return flights.create({
      flightNumber: `MS${++counter}`,
      airlineId: options.airlineId ?? egyptAir,
      departureAirport: options.from ?? 'CAI',
      arrivalAirport: options.to ?? 'LHR',
      departureTime,
      arrivalTime: new Date(departureTime.getTime() + (options.minutes ?? 300) * 60_000),
      departureLocalDate: departureTime.toISOString().slice(0, 10),
      status: options.status ?? FlightStatus.Scheduled,
      cabins: cabins.map((cabin, index) => ({
        type: cabin.type ?? Object.values(CabinType)[index],
        price: cabin.price,
        totalSeats: cabin.totalSeats ?? 10,
        bookedSeats: 0,
        heldSeats: 0,
        currency: 'EGP',
        freeBaggageAllowance: 1,
        maxBaggageWeightKg: 23,
      })),
    });
  }

  function query(overrides: Partial<SearchFlightsQueryDto> = {}): SearchFlightsQueryDto {
    return Object.assign(new SearchFlightsQueryDto(), {
      departureAirport: 'CAI',
      arrivalAirport: 'LHR',
      departureDate: '2030-12-05',
      passengers: 2,
      ...overrides,
    });
  }

  const search = (overrides: Partial<SearchFlightsQueryDto> = {}) => service.find(query(overrides)) as Promise<OneWaySearchResponseDto>;
  const ids = (page: { items: { flightId: string }[] }) => page.items.map((item) => item.flightId);

  async function fieldErrors(overrides: Partial<SearchFlightsQueryDto>) {
    const error = await service.find(query(overrides)).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(BadRequestException);
    return ((error as BadRequestException).getResponse() as { errors: { field: string; messages: string[] }[] }).errors;
  }

  describe('inclusive price filter (per passenger, minor units)', () => {
    let at29999: string, at30000: string, at35000: string, at40000: string, at40001: string;

    beforeEach(async () => {
      // Distinct departure times keep the default order predictable.
      at29999 = (await flight({ price: 29999, departure: '2030-12-05T06:00:00.000Z' })).id;
      at30000 = (await flight({ price: 30000, departure: '2030-12-05T07:00:00.000Z' })).id;
      at35000 = (await flight({ price: 35000, departure: '2030-12-05T08:00:00.000Z' })).id;
      at40000 = (await flight({ price: 40000, departure: '2030-12-05T09:00:00.000Z' })).id;
      at40001 = (await flight({ price: 40001, departure: '2030-12-05T10:00:00.000Z' })).id;
    });

    it('includes a flight priced exactly at minPrice', async () => {
      await expect(search({ minPrice: 30000 }).then(ids)).resolves.toEqual([at30000, at35000, at40000, at40001]);
    });

    it('includes a flight priced exactly at maxPrice', async () => {
      await expect(search({ maxPrice: 40000 }).then(ids)).resolves.toEqual([at29999, at30000, at35000, at40000]);
    });

    it('includes both boundaries and excludes flights outside the range', async () => {
      const result = await search({ minPrice: 30000, maxPrice: 40000 });
      expect(ids(result)).toEqual([at30000, at35000, at40000]);
      expect(ids(result)).not.toContain(at29999);
      expect(ids(result)).not.toContain(at40001);
      expect(result.total).toBe(3);
    });

    it('accepts minPrice equal to maxPrice', async () => {
      await expect(search({ minPrice: 35000, maxPrice: 35000 }).then(ids)).resolves.toEqual([at35000]);
    });

    it('treats 0 as a valid minimum', async () => {
      await expect(search({ minPrice: 0 }).then((result) => result.total)).resolves.toBe(5);
    });
  });

  describe('cabins inside a flight', () => {
    it('lists only the cabins whose fare is within the range', async () => {
      const mixed = await flight({ cabins: [{ type: CabinType.Economy, price: 10000 }, { type: CabinType.Business, price: 50000 }] });

      const [item] = (await search({ minPrice: 40000, maxPrice: 60000 })).items;

      expect(item.flightId).toBe(mixed.id);
      expect(item.cabins.map((cabin) => [cabin.type, cabin.price])).toEqual([[CabinType.Business, 50000]]);
    });

    it('ignores cabins without enough seats for the passengers when filtering and when sorting by price', async () => {
      // Economy is cheap but has 1 seat for 2 passengers, so this flight's price is its Business fare.
      const cheapButFull = await flight({
        departure: '2030-12-05T06:00:00.000Z',
        cabins: [{ type: CabinType.Economy, price: 10000, totalSeats: 1 }, { type: CabinType.Business, price: 70000 }],
      });
      const midPriced = await flight({ departure: '2030-12-05T07:00:00.000Z', price: 50000 });

      await expect(search({ maxPrice: 20000 }).then(ids)).resolves.toEqual([]);
      const sorted = await search({ sort: FlightSortField.Price });
      expect(ids(sorted)).toEqual([midPriced.id, cheapButFull.id]);
      expect(sorted.items[1].cabins.map((cabin) => cabin.type)).toEqual([CabinType.Business]);
    });
  });

  describe('sorting', () => {
    it('sorts by the lowest listed cabin fare, ascending by default and descending on request', async () => {
      const a = await flight({ departure: '2030-12-05T06:00:00.000Z', price: 70000 });
      const b = await flight({ departure: '2030-12-05T07:00:00.000Z', cabins: [{ price: 90000 }, { price: 20000 }] }); // lowest 20000
      const c = await flight({ departure: '2030-12-05T08:00:00.000Z', price: 45000 });

      await expect(search({ sort: FlightSortField.Price }).then(ids)).resolves.toEqual([b.id, c.id, a.id]);
      await expect(search({ sort: FlightSortField.Price, order: SortOrder.Desc }).then(ids)).resolves.toEqual([a.id, c.id, b.id]);
    });

    it('sorts by duration (arrival - departure in UTC)', async () => {
      const fiveHours = await flight({ departure: '2030-12-05T06:00:00.000Z', minutes: 300 });
      const fourHours = await flight({ departure: '2030-12-05T07:00:00.000Z', minutes: 240 });
      const sixHours = await flight({ departure: '2030-12-05T08:00:00.000Z', minutes: 360 });

      await expect(search({ sort: FlightSortField.Duration }).then(ids)).resolves.toEqual([fourHours.id, fiveHours.id, sixHours.id]);
      await expect(search({ sort: FlightSortField.Duration, order: SortOrder.Desc }).then(ids))
        .resolves.toEqual([sixHours.id, fiveHours.id, fourHours.id]);
    });

    it('sorts by departure time (UTC instant), ascending by default and descending on request', async () => {
      const noon = await flight({ departure: '2030-12-05T10:00:00.000Z', price: 20000 });
      const morning = await flight({ departure: '2030-12-05T06:00:00.000Z', price: 90000 });
      const evening = await flight({ departure: '2030-12-05T16:00:00.000Z', price: 50000 });

      await expect(search({ sort: FlightSortField.DepartureTime }).then(ids)).resolves.toEqual([morning.id, noon.id, evening.id]);
      await expect(search({ sort: FlightSortField.DepartureTime, order: SortOrder.Desc }).then(ids))
        .resolves.toEqual([evening.id, noon.id, morning.id]);
      await expect(search({ sort: FlightSortField.DepartureTime }).then((result) => result.filters))
        .resolves.toEqual({ minPrice: null, maxPrice: null, sort: FlightSortField.DepartureTime, order: SortOrder.Asc, cabinType: null });
    });

    it('sorts by the departure instant, not the local clock string, across a DST fall-back', async () => {
      // 3 Nov 2030 in New York: 01:30 EDT (05:30Z) and 01:30 EST (06:30Z) have the same local string.
      const route = { from: 'JFK', to: 'HND' };
      const later = await flight({ ...route, departure: '2030-11-03T06:30:00.000Z', minutes: 300 });
      const earlier = await flight({ ...route, departure: '2030-11-03T05:30:00.000Z', minutes: 300 });
      const byDeparture = (order: SortOrder) =>
        search({ departureAirport: 'JFK', arrivalAirport: 'HND', departureDate: '2030-11-03', sort: FlightSortField.DepartureTime, order });

      await expect(byDeparture(SortOrder.Asc).then(ids)).resolves.toEqual([earlier.id, later.id]);
      await expect(byDeparture(SortOrder.Desc).then(ids)).resolves.toEqual([later.id, earlier.id]);
    });

    it('filters by price before sorting by departure time, and pages are slices of the sorted result', async () => {
      const outOfRange = await flight({ departure: '2030-12-05T05:00:00.000Z', price: 99000 });
      const first = await flight({ departure: '2030-12-05T07:00:00.000Z', price: 30000 });
      const second = await flight({ departure: '2030-12-05T09:00:00.000Z', price: 31000 });
      const third = await flight({ departure: '2030-12-05T11:00:00.000Z', price: 32000 });
      const refined = { maxPrice: 40000, sort: FlightSortField.DepartureTime, order: SortOrder.Desc, limit: 2 };

      const page1 = await search({ ...refined, page: 1 });
      const page2 = await search({ ...refined, page: 2 });
      expect([ids(page1), ids(page2)]).toEqual([[third.id, second.id], [first.id]]);
      expect(page1.total).toBe(3);
      expect([...ids(page1), ...ids(page2)]).not.toContain(outOfRange.id);
    });

    it('uses UTC instants across time zones, even where local wall-clock times would mislead', async () => {
      // 3 Nov 2030: New York falls back at 02:00 EDT, so 01:30 local happens twice. Both flights "depart 01:30".
      const route = { from: 'JFK', to: 'HND' };
      // 01:30 EDT (05:30Z), 5 h -> arrives 10:30Z = 19:30 in Tokyo.
      const firstOneThirty = await flight({ ...route, departure: '2030-11-03T05:30:00.000Z', minutes: 300 });
      // 01:30 EST (06:30Z), 4.5 h -> arrives 11:00Z = 20:00 in Tokyo. Local strings would make it look 30 min longer.
      const secondOneThirty = await flight({ ...route, departure: '2030-11-03T06:30:00.000Z', minutes: 270 });

      const result = await search({ departureAirport: 'JFK', arrivalAirport: 'HND', departureDate: '2030-11-03', sort: FlightSortField.Duration });

      expect(ids(result)).toEqual([secondOneThirty.id, firstOneThirty.id]);
      expect(result.items.map((item) => item.departureLocalTime)).toEqual(['2030-11-03T01:30', '2030-11-03T01:30']);
    });

    it('breaks ties by earlier departure time, then flight ID, in both directions', async () => {
      const late = await flight({ departure: '2030-12-05T12:00:00.000Z', price: 50000, minutes: 300 });
      const earlyA = await flight({ departure: '2030-12-05T06:00:00.000Z', price: 50000, minutes: 300 });
      const earlyB = await flight({ departure: '2030-12-05T06:00:00.000Z', price: 50000, minutes: 300 });
      const [firstId, secondId] = [earlyA, earlyB].map((entry) => entry.id).sort();

      for (const sort of [FlightSortField.Price, FlightSortField.Duration]) {
        for (const order of [SortOrder.Asc, SortOrder.Desc]) {
          await expect(search({ sort, order }).then(ids)).resolves.toEqual([firstId, secondId, late.id]);
        }
      }
    });

    it('breaks departure-time ties (identical instants) by flight ID ascending, in both directions', async () => {
      const a = await flight({ departure: '2030-12-05T06:00:00.000Z' });
      const b = await flight({ departure: '2030-12-05T06:00:00.000Z' });
      const later = await flight({ departure: '2030-12-05T09:00:00.000Z' });
      const [firstId, secondId] = [a.id, b.id].sort();

      await expect(search({ sort: FlightSortField.DepartureTime }).then(ids)).resolves.toEqual([firstId, secondId, later.id]);
      await expect(search({ sort: FlightSortField.DepartureTime, order: SortOrder.Desc }).then(ids))
        .resolves.toEqual([later.id, firstId, secondId]);
    });

    it('keeps the default order (departure time, then flight ID) without sort', async () => {
      const second = await flight({ departure: '2030-12-05T08:00:00.000Z', price: 10000 });
      const first = await flight({ departure: '2030-12-05T07:00:00.000Z', price: 90000 });
      await expect(search().then(ids)).resolves.toEqual([first.id, second.id]);
    });
  });

  describe('criteria preservation and eligibility', () => {
    it('applies filters and sorting on top of the unchanged search criteria and FLT-11 rules, and echoes them', async () => {
      const inRangeCheap = await flight({ departure: '2030-12-05T09:00:00.000Z', price: 31000 });
      const inRangeDear = await flight({ departure: '2030-12-05T06:00:00.000Z', price: 39000 });
      // Each of these is priced inside the range but must stay excluded by the search criteria or eligibility.
      await flight({ price: 35000, status: FlightStatus.Cancelled });
      await flight({ price: 35000, airlineId: await airline('EK', ProviderStatus.Deactivated) });
      await flight({ price: 35000, to: 'CDG' });
      await flight({ price: 35000, departure: '2030-12-06T10:00:00.000Z' });
      await flight({ price: 35000, cabins: [{ price: 35000, totalSeats: 1 }] });

      const result = await search({ minPrice: 30000, maxPrice: 40000, sort: FlightSortField.Price, order: SortOrder.Desc });

      expect(ids(result)).toEqual([inRangeDear.id, inRangeCheap.id]);
      expect(result.criteria).toEqual({ departureAirport: 'CAI', arrivalAirport: 'LHR', departureDate: '2030-12-05', passengers: 2 });
      expect(result.filters).toEqual({ minPrice: 30000, maxPrice: 40000, sort: FlightSortField.Price, order: SortOrder.Desc, cabinType: null });
    });

    it('echoes order asc when only sort is supplied, and nulls when nothing is applied', async () => {
      await expect(search({ sort: FlightSortField.Duration }).then((result) => result.filters))
        .resolves.toEqual({ minPrice: null, maxPrice: null, sort: FlightSortField.Duration, order: SortOrder.Asc, cabinType: null });
      await expect(search().then((result) => result.filters))
        .resolves.toEqual({ minPrice: null, maxPrice: null, sort: null, order: null, cabinType: null });
    });

    it('returns an empty result in the same shape when no flight is in range', async () => {
      await flight({ price: 50000 });
      await expect(search({ minPrice: 60000, sort: FlightSortField.Price })).resolves.toEqual({
        currency: 'EGP', items: [], total: 0, page: 1, limit: 10, totalPages: 0,
        criteria: { departureAirport: 'CAI', arrivalAirport: 'LHR', departureDate: '2030-12-05', passengers: 2 },
        filters: { minPrice: 60000, maxPrice: null, sort: FlightSortField.Price, order: SortOrder.Asc, cabinType: null },
      });
    });
  });

  describe('pagination', () => {
    it('filters and sorts before paginating, so pages are slices of the full result', async () => {
      const prices = [41000, 12000, 55000, 33000, 70000, 25000, 64000, 18000, 47000, 29000, 90000, 5000];
      const created = [];
      for (const [index, price] of prices.entries()) {
        created.push(await flight({ price, departure: `2030-12-05T${String(index + 1).padStart(2, '0')}:00:00.000Z` }));
      }
      const expected = created
        .map((entry, index) => ({ id: entry.id, price: prices[index] }))
        .filter((entry) => entry.price >= 10000 && entry.price <= 65000)
        .sort((a, b) => b.price - a.price)
        .map((entry) => entry.id);

      const pages = [];
      for (let page = 1; page <= 3; page++) {
        pages.push(await search({ minPrice: 10000, maxPrice: 65000, sort: FlightSortField.Price, order: SortOrder.Desc, page, limit: 4 }));
      }

      expect(pages[0]).toMatchObject({ total: 9, totalPages: 3, limit: 4 });
      expect(pages.flatMap(ids)).toEqual(expected);
    });
  });

  describe('round trip', () => {
    const roundTrip = (overrides: Partial<SearchFlightsQueryDto> = {}) =>
      service.find(query({ tripType: TripType.RoundTrip, returnDate: '2030-12-10', ...overrides })) as Promise<RoundTripSearchResponseDto>;

    it('applies the filter and sort to the outbound and return segments independently and echoes them', async () => {
      const outCheap = await flight({ departure: '2030-12-05T06:00:00.000Z', price: 20000 });
      const outMid = await flight({ departure: '2030-12-05T07:00:00.000Z', price: 30000, minutes: 360 });
      const outMid2 = await flight({ departure: '2030-12-05T08:00:00.000Z', price: 32000, minutes: 240 });
      const retIn = await flight({ from: 'LHR', to: 'CAI', departure: '2030-12-10T06:00:00.000Z', price: 25000, minutes: 300 });
      const retIn2 = await flight({ from: 'LHR', to: 'CAI', departure: '2030-12-10T07:00:00.000Z', price: 35000, minutes: 200 });
      await flight({ from: 'LHR', to: 'CAI', departure: '2030-12-10T08:00:00.000Z', price: 50000 });

      const result = await roundTrip({ minPrice: 25000, maxPrice: 35000, sort: FlightSortField.Duration });

      expect(ids(result.outbound)).toEqual([outMid2.id, outMid.id]);
      expect(ids(result.outbound)).not.toContain(outCheap.id);
      expect(ids(result.return)).toEqual([retIn2.id, retIn.id]);
      expect(result.criteria).toEqual({ departureAirport: 'CAI', arrivalAirport: 'LHR', departureDate: '2030-12-05', returnDate: '2030-12-10', passengers: 2 });
      expect(result.filters).toEqual({ minPrice: 25000, maxPrice: 35000, sort: FlightSortField.Duration, order: SortOrder.Asc, cabinType: null });
    });

    it('pairs on the filtered segments, so both are empty when the filter removes every compatible partner', async () => {
      await flight({ departure: '2030-12-05T06:00:00.000Z', price: 30000 });
      await flight({ from: 'LHR', to: 'CAI', departure: '2030-12-10T06:00:00.000Z', price: 90000 });

      const result = await roundTrip({ maxPrice: 50000 });

      expect(result.outbound).toEqual({ currency: 'EGP', items: [], total: 0, page: 1, limit: 10, totalPages: 0 });
      expect(result.return).toEqual({ currency: 'EGP', items: [], total: 0, page: 1, limit: 10, totalPages: 0 });
    });
  });

  describe('cabin-class filter (FLT-12(c))', () => {
    it('lists only the requested cabin, leaves out flights without it, and echoes it', async () => {
      const both = await flight({
        departure: '2030-12-05T06:00:00.000Z',
        cabins: [{ type: CabinType.Economy, price: 30000 }, { type: CabinType.Business, price: 90000 }],
      });
      await flight({ departure: '2030-12-05T07:00:00.000Z', cabins: [{ type: CabinType.Economy, price: 25000 }] });

      const result = await search({ cabinType: CabinType.Business });

      expect(ids(result)).toEqual([both.id]);
      expect(result.items[0].cabins.map((cabin) => cabin.type)).toEqual([CabinType.Business]);
      expect(result.total).toBe(1);
      expect(result.filters).toEqual({ minPrice: null, maxPrice: null, sort: null, order: null, cabinType: CabinType.Business });
      await expect(search().then((all) => all.total)).resolves.toBe(2);
    });

    it('still requires enough seats in that cabin, even when another cabin has room', async () => {
      await flight({
        cabins: [{ type: CabinType.Economy, price: 30000, totalSeats: 50 }, { type: CabinType.First, price: 150000, totalSeats: 1 }],
      });

      await expect(search({ cabinType: CabinType.First, passengers: 2 }).then((result) => result.total)).resolves.toBe(0);
      await expect(search({ cabinType: CabinType.First, passengers: 1 }).then((result) => result.total)).resolves.toBe(1);
    });

    it('combines with the price range and price sort, which then use only that cabin\'s fare', async () => {
      // Economy fares would order these the other way round.
      const cheaperBusiness = await flight({
        departure: '2030-12-05T06:00:00.000Z',
        cabins: [{ type: CabinType.Economy, price: 40000 }, { type: CabinType.Business, price: 80000 }],
      });
      const pricierBusiness = await flight({
        departure: '2030-12-05T07:00:00.000Z',
        cabins: [{ type: CabinType.Economy, price: 20000 }, { type: CabinType.Business, price: 95000 }],
      });
      await flight({
        departure: '2030-12-05T08:00:00.000Z',
        cabins: [{ type: CabinType.Economy, price: 10000 }, { type: CabinType.Business, price: 120000 }],
      });

      const result = await search({ cabinType: CabinType.Business, maxPrice: 100000, sort: FlightSortField.Price, order: SortOrder.Desc });

      expect(ids(result)).toEqual([pricierBusiness.id, cheaperBusiness.id]);
      expect(result.items.flatMap((item) => item.cabins.map((cabin) => cabin.price))).toEqual([95000, 80000]);
    });

    it('applies to both round-trip segments, so both are empty when the return has no such cabin', async () => {
      const out = await flight({
        departure: '2030-12-05T06:00:00.000Z',
        cabins: [{ type: CabinType.Economy, price: 30000 }, { type: CabinType.Business, price: 90000 }],
      });
      const economyOnlyReturn = await flight({
        from: 'LHR', to: 'CAI', departure: '2030-12-10T06:00:00.000Z', cabins: [{ type: CabinType.Economy, price: 30000 }],
      });
      const roundTrip = (overrides: Partial<SearchFlightsQueryDto>) =>
        service.find(query({ tripType: TripType.RoundTrip, returnDate: '2030-12-10', ...overrides })) as Promise<RoundTripSearchResponseDto>;

      const business = await roundTrip({ cabinType: CabinType.Business });
      expect([business.outbound.total, business.return.total]).toEqual([0, 0]);
      expect(business.filters.cabinType).toBe(CabinType.Business);

      const businessReturn = await flight({
        from: 'LHR', to: 'CAI', departure: '2030-12-10T07:00:00.000Z', cabins: [{ type: CabinType.Business, price: 85000 }],
      });
      const paired = await roundTrip({ cabinType: CabinType.Business });
      expect(ids(paired.outbound)).toEqual([out.id]);
      expect(ids(paired.return)).toEqual([businessReturn.id]);
      expect(ids(paired.return)).not.toContain(economyOnlyReturn.id);
      expect([...paired.outbound.items, ...paired.return.items].flatMap((item) => item.cabins.map((cabin) => cabin.type)))
        .toEqual([CabinType.Business, CabinType.Business]);
    });
  });

  describe('validation', () => {
    it('rejects minPrice greater than maxPrice', async () => {
      await expect(fieldErrors({ minPrice: 40001, maxPrice: 40000 }))
        .resolves.toEqual([{ field: 'minPrice', messages: ['minPrice cannot exceed maxPrice'] }]);
    });

    it('rejects order without sort', async () => {
      await expect(fieldErrors({ order: SortOrder.Desc }))
        .resolves.toEqual([{ field: 'order', messages: ['order requires sort (price, duration or departureTime)'] }]);
    });

    it('reports filter errors together with the existing search validation, on round trips too', async () => {
      await expect(fieldErrors({ tripType: TripType.RoundTrip, returnDate: undefined, minPrice: 2, maxPrice: 1, arrivalAirport: 'cai' }))
        .resolves.toEqual([
          { field: 'returnDate', messages: ['returnDate is required when tripType is round-trip'] },
          { field: 'minPrice', messages: ['minPrice cannot exceed maxPrice'] },
          { field: 'arrivalAirport', messages: ['arrivalAirport must be different from departureAirport'] },
        ]);
    });
  });
});
