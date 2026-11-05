import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { Model } from 'mongoose';
import { Airport } from '../../common/reference/airport.schema';
import { City } from '../../common/reference/city.schema';
import { Country } from '../../common/reference/country.schema';
import { AirportReferenceService } from './airport-reference.service';

const seededAirports: Airport[] = [
  { iata_code: 'CAI', name: 'Cairo International Airport', city_id: 'cairo', country_code: 'EG', time_zone: 'Africa/Cairo' },
  { iata_code: 'DXB', name: 'Dubai International Airport', city_id: 'dubai', country_code: 'AE', time_zone: 'Asia/Dubai' },
];
const seededCities: Pick<City, 'city_id' | 'name'>[] = [
  { city_id: 'cairo', name: 'Cairo' },
  { city_id: 'dubai', name: 'Dubai' },
];
const seededCountries: Pick<Country, 'code' | 'name'>[] = [
  { code: 'EG', name: 'Egypt' },
  { code: 'AE', name: 'United Arab Emirates' },
];

/** Builds a chainable query mock resolving to `result` from `.exec()`. */
interface QueryMock<T> {
  sort: jest.Mock<QueryMock<T>>;
  lean: jest.Mock<QueryMock<T>>;
  exec: jest.Mock<Promise<T>>;
}

function query<T>(result: T | Promise<T>): QueryMock<T> {
  const chain: QueryMock<T> = {
    sort: jest.fn(() => chain),
    lean: jest.fn(() => chain),
    exec: jest.fn(() => Promise.resolve(result)),
  };
  return chain;
}

describe('AirportReferenceService', () => {
  let airports: Record<string, jest.Mock>;
  let cities: Record<string, jest.Mock>;
  let countries: Record<string, jest.Mock>;
  let service: AirportReferenceService;

  beforeEach(() => {
    airports = {
      find: jest.fn((filter: { iata_code?: { $in: string[] } }) =>
        query(filter.iata_code
          ? seededAirports.filter((airport) => filter.iata_code!.$in.includes(airport.iata_code))
          : seededAirports),
      ),
      estimatedDocumentCount: jest.fn(() => query(seededAirports.length)),
    };
    cities = { find: jest.fn(() => query(seededCities)) };
    countries = { find: jest.fn(() => query(seededCountries)) };
    service = new AirportReferenceService(
      airports as unknown as Model<Airport>,
      cities as unknown as Model<City>,
      countries as unknown as Model<Country>,
    );
  });

  describe('listAirports', () => {
    it('returns seeded airports sorted by IATA code with resolved city and country names', async () => {
      const result = await service.listAirports();

      expect(airports.find.mock.results[0].value.sort).toHaveBeenCalledWith({ iata_code: 1 });
      expect(cities.find).toHaveBeenCalledWith({ city_id: { $in: ['cairo', 'dubai'] } }, expect.any(Object));
      expect(countries.find).toHaveBeenCalledWith({ code: { $in: ['EG', 'AE'] } }, expect.any(Object));
      expect(result.airports).toEqual([
        {
          iata_code: 'CAI',
          name: 'Cairo International Airport',
          city_id: 'cairo',
          country_code: 'EG',
          time_zone: 'Africa/Cairo',
          city: { city_id: 'cairo', name: 'Cairo' },
          country: { code: 'EG', name: 'Egypt' },
        },
        {
          iata_code: 'DXB',
          name: 'Dubai International Airport',
          city_id: 'dubai',
          country_code: 'AE',
          time_zone: 'Asia/Dubai',
          city: { city_id: 'dubai', name: 'Dubai' },
          country: { code: 'AE', name: 'United Arab Emirates' },
        },
      ]);
    });

    it('fails safely when airports have not been seeded', async () => {
      airports.find.mockReturnValueOnce(query([]));
      await expect(service.listAirports()).rejects.toBeInstanceOf(ServiceUnavailableException);
    });

    it('fails safely when a referenced city or country is not seeded', async () => {
      cities.find.mockReturnValueOnce(query([seededCities[0]]));
      await expect(service.listAirports()).rejects.toThrow(/DXB references an unseeded city or country/);
    });

    it('fails safely when reference data cannot be read', async () => {
      airports.find.mockReturnValueOnce(query(Promise.reject(new Error('connection lost'))));
      await expect(service.listAirports()).rejects.toBeInstanceOf(ServiceUnavailableException);
    });

    it('fails safely when the database is not configured', async () => {
      await expect(new AirportReferenceService().listAirports()).rejects.toBeInstanceOf(ServiceUnavailableException);
    });
  });

  describe('requireAirports', () => {
    it('accepts seeded IATA codes after trimming and uppercasing', async () => {
      const resolved = await service.requireAirports({ originAirport: ' cai ', destinationAirport: 'DXB' });

      expect(airports.find).toHaveBeenCalledWith({ iata_code: { $in: ['CAI', 'DXB'] } }, expect.any(Object));
      expect(resolved.originAirport).toMatchObject({ iata_code: 'CAI', time_zone: 'Africa/Cairo' });
      expect(resolved.destinationAirport).toMatchObject({ iata_code: 'DXB', time_zone: 'Asia/Dubai' });
    });

    it('rejects unknown IATA codes with field-level errors for every invalid field', async () => {
      const attempt = service.requireAirports({ originAirport: 'XXX', destinationAirport: 'ZZZ', via: 'CAI' });

      await expect(attempt).rejects.toBeInstanceOf(BadRequestException);
      await expect(attempt).rejects.toMatchObject({
        response: {
          errors: [
            { field: 'originAirport', messages: ['originAirport must be an airport IATA code from the predefined airport list'] },
            { field: 'destinationAirport', messages: ['destinationAirport must be an airport IATA code from the predefined airport list'] },
          ],
        },
      });
    });

    it('reports unseeded data as unavailable rather than as an invalid code', async () => {
      airports.find.mockReturnValueOnce(query([]));
      airports.estimatedDocumentCount.mockReturnValueOnce(query(0));
      await expect(service.requireAirports({ originAirport: 'CAI' })).rejects.toBeInstanceOf(ServiceUnavailableException);
    });

    it('fails safely when the database is not configured', async () => {
      await expect(new AirportReferenceService().requireAirport('CAI'))
        .rejects.toBeInstanceOf(ServiceUnavailableException);
    });
  });

  describe('requireAirport and getTimeZone', () => {
    it('resolves a single airport reference', async () => {
      await expect(service.requireAirport('dxb')).resolves.toMatchObject({ iata_code: 'DXB' });
    });

    it('uses the supplied request field name in errors', async () => {
      await expect(service.requireAirport('LAX', 'departureAirport')).rejects.toMatchObject({
        response: { errors: [{ field: 'departureAirport' }] },
      });
    });

    it('returns the seeded IANA time zone unchanged', async () => {
      await expect(service.getTimeZone('CAI')).resolves.toBe('Africa/Cairo');
      await expect(service.getTimeZone('DXB')).resolves.toBe('Asia/Dubai');
    });
  });

  it('exposes no airport create, update, or delete operations', () => {
    const methods = Object.getOwnPropertyNames(AirportReferenceService.prototype).filter((name) => name !== 'constructor');
    expect(methods.filter((name) => /create|insert|update|upsert|save|delete|remove|edit/i.test(name))).toEqual([]);
  });
});
