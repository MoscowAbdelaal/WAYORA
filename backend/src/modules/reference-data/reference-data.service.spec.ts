import { Model } from 'mongoose';
import { Attraction } from '../../common/reference/attraction.schema';
import { City } from '../../common/reference/city.schema';
import { Country } from '../../common/reference/country.schema';
import { ReferenceDataService } from './reference-data.service';

function query<T>(value: T) {
  const chain: { sort: jest.Mock; lean: jest.Mock; exec: jest.Mock } = {
    sort: jest.fn(),
    lean: jest.fn(),
    exec: jest.fn().mockResolvedValue(value),
  };
  chain.sort.mockReturnValue(chain);
  chain.lean.mockReturnValue(chain);
  return chain;
}

describe('ReferenceDataService', () => {
  it('returns sorted canonical country, city, and attraction choices without Mongo IDs', async () => {
    const countryQuery = query([{ code: 'EG', name: 'Egypt', currency: 'EGP' }]);
    const cityQuery = query([{ city_id: 'cairo', name: 'Cairo', country_code: 'EG' }]);
    const attractionQuery = query([{ attraction_id: 'museum', name: 'National Museum', city_id: 'cairo' }]);
    const service = new ReferenceDataService(
      { find: jest.fn(() => countryQuery) } as unknown as Model<Country>,
      { find: jest.fn(() => cityQuery) } as unknown as Model<City>,
      { find: jest.fn(() => attractionQuery) } as unknown as Model<Attraction>,
    );

    await expect(service.list()).resolves.toEqual({
      countries: [{ code: 'EG', name: 'Egypt', currency: 'EGP' }],
      cities: [{ city_id: 'cairo', name: 'Cairo', country_code: 'EG' }],
      attractions: [{ attraction_id: 'museum', name: 'National Museum', city_id: 'cairo' }],
    });
    expect(countryQuery.sort).toHaveBeenCalledWith({ name: 1, code: 1 });
    expect(cityQuery.sort).toHaveBeenCalledWith({ name: 1, city_id: 1 });
    expect(attractionQuery.sort).toHaveBeenCalledWith({ name: 1, attraction_id: 1 });
  });

  it('returns a safe unavailable response when reference data is not configured', async () => {
    await expect(new ReferenceDataService().list()).rejects.toMatchObject({ status: 503 });
  });

  it('does not return an empty country or city catalog as a successful response', async () => {
    const empty = () => ({ find: jest.fn(() => query([])) });
    const service = new ReferenceDataService(
      empty() as unknown as Model<Country>,
      empty() as unknown as Model<City>,
      empty() as unknown as Model<Attraction>,
    );
    await expect(service.list()).rejects.toMatchObject({ status: 503 });
  });
});
