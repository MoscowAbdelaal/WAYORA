import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Connection, Model } from 'mongoose';
import { Airport, AirportSchema } from '../../common/reference/airport.schema';
import { City, CitySchema } from '../../common/reference/city.schema';
import { Country, CountrySchema } from '../../common/reference/country.schema';
import { Attraction, AttractionSchema } from '../../common/reference/attraction.schema';
import { parseCsv } from './reference-csv';
import {
  REFERENCE_DATA_DIR,
  ReferenceDatasets,
  ReferenceModels,
  isIanaTimeZone,
  loadReferenceDatasets,
  seedReferenceData,
  validateReferenceDatasets,
  getSupportedCurrencyCodes,
} from './reference-data.seeder';

jest.setTimeout(120_000);

describe('Reference data seeder (GEN-12, FLT-02)', () => {
  let mongo: MongoMemoryServer;
  let connection: Connection;
  let models: ReferenceModels;
  let datasets: ReferenceDatasets;
  let officialAirportRows: string[][];
  let officialAttractionRows: string[][];

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-seed-test' }).asPromise();
    models = {
      countries: connection.model(Country.name, CountrySchema) as Model<Country>,
      cities: connection.model(City.name, CitySchema) as Model<City>,
      airports: connection.model(Airport.name, AirportSchema) as Model<Airport>,
      attractions: connection.model(Attraction.name, AttractionSchema) as Model<Attraction>,
    };
    officialAirportRows = parseCsv(await readFile(join(REFERENCE_DATA_DIR, 'Airports.csv'), 'utf8')).slice(1);
    officialAttractionRows = parseCsv(await readFile(join(REFERENCE_DATA_DIR, 'Attractions.csv'), 'utf8')).slice(1);
  });

  beforeEach(async () => {
    await connection.dropDatabase();
    datasets = await loadReferenceDatasets();
  });

  afterAll(async () => {
    await connection?.close();
    await mongo?.stop();
  });

  it('loads every official airport with all required fields preserved exactly', async () => {
    await seedReferenceData(models, datasets);

    const stored = await models.airports
      .find({}, { _id: 0, iata_code: 1, name: 1, city_id: 1, country_code: 1, time_zone: 1 })
      .sort({ iata_code: 1 })
      .lean();
    const expected = officialAirportRows
      .map(([iata_code, name, city_id, country_code, time_zone]) => ({ iata_code, name, city_id, country_code, time_zone }))
      .sort((a, b) => a.iata_code.localeCompare(b.iata_code));

    expect(officialAirportRows).toHaveLength(8);
    expect(stored).toEqual(expected);
    expect(stored.find((airport) => airport.iata_code === 'FRA')?.time_zone).toBe('Europe/Berlin');
    const storedCountries = await models.countries.find({}, { _id: 0, code: 1, name: 1, currency: 1 }).sort({ code: 1 }).lean();
    expect(storedCountries).toEqual([...datasets.countries].sort((a, b) => a.code.localeCompare(b.code)));
    expect(getSupportedCurrencyCodes(storedCountries)).toEqual(['AED', 'EGP', 'EUR', 'GBP', 'JPY', 'SAR', 'USD']);
    const storedCities = await models.cities.find({}, { _id: 0, city_id: 1, name: 1, country_code: 1 }).sort({ city_id: 1 }).lean();
    expect(storedCities).toEqual([...datasets.cities].sort((a, b) => a.city_id.localeCompare(b.city_id)));
    const storedAttractions = await models.attractions
      .find({}, { _id: 0, attraction_id: 1, name: 1, city_id: 1 })
      .sort({ attraction_id: 1 })
      .lean();
    const expectedAttractions = officialAttractionRows
      .map(([attraction_id, name, city_id]) => ({ attraction_id, name, city_id }))
      .sort((a, b) => a.attraction_id.localeCompare(b.attraction_id));
    expect(storedAttractions).toEqual(expectedAttractions);
  });

  it('creates no duplicate records when seeding is rerun', async () => {
    const first = await seedReferenceData(models, datasets);
    const second = await seedReferenceData(models, await loadReferenceDatasets());

    expect(first.find((result) => result.dataset === 'airports')).toMatchObject({ records: 8, inserted: 8 });
    expect(second.every((result) => result.inserted === 0 && result.updated === 0)).toBe(true);
    expect(await models.airports.countDocuments()).toBe(8);
    expect(await models.cities.countDocuments()).toBe(8);
    expect(await models.countries.countDocuments()).toBe(8);
    expect(await models.attractions.countDocuments()).toBe(8);
  });

  it('enforces a unique index on iata_code', async () => {
    await seedReferenceData(models, datasets);

    const indexes = await models.airports.collection.indexes();
    expect(indexes).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: { iata_code: 1 }, unique: true }),
    ]));
    await expect(models.airports.collection.insertOne({ ...datasets.airports[0] }))
      .rejects.toMatchObject({ code: 11000 });
  });

  it('restores drifted reference values from the official dataset on rerun', async () => {
    await seedReferenceData(models, datasets);
    await models.airports.updateOne({ iata_code: 'CAI' }, { $set: { time_zone: 'Europe/London' } });

    const rerun = await seedReferenceData(models, datasets);

    expect(rerun.find((result) => result.dataset === 'airports')).toMatchObject({ inserted: 0, updated: 1 });
    expect(await models.airports.findOne({ iata_code: 'CAI' }).lean()).toMatchObject({ time_zone: 'Africa/Cairo' });
  });

  it('rejects invalid datasets before writing anything', async () => {
    datasets.airports[0] = { ...datasets.airports[0], city_id: 'atlantis' };

    await expect(seedReferenceData(models, datasets)).rejects.toThrow(/unknown city_id atlantis/);
    expect(await models.countries.countDocuments()).toBe(0);
    expect(await models.airports.countDocuments()).toBe(0);
  });

  it('rejects attractions that reference an unknown city', () => {
    const invalid = {
      countries: [{ code: 'EG', name: 'Egypt', currency: 'EGP' }],
      cities: [{ city_id: 'cairo', name: 'Cairo', country_code: 'EG' }],
      airports: [{ iata_code: 'CAI', name: 'Cairo International Airport', city_id: 'cairo', country_code: 'EG', time_zone: 'Africa/Cairo' }],
      attractions: [{ attraction_id: 'att-1', name: 'Unknown', city_id: 'atlantis' }],
    };
    expect(() => validateReferenceDatasets(invalid)).toThrow(/unknown city_id atlantis/);
  });
});

describe('validateReferenceDatasets', () => {
  const valid = (): ReferenceDatasets => ({
    countries: [{ code: 'EG', name: 'Egypt', currency: 'EGP' }, { code: 'AE', name: 'United Arab Emirates', currency: 'AED' }],
    cities: [{ city_id: 'cairo', name: 'Cairo', country_code: 'EG' }],
    airports: [{ iata_code: 'CAI', name: 'Cairo International Airport', city_id: 'cairo', country_code: 'EG', time_zone: 'Africa/Cairo' }],
    attractions: [{ attraction_id: 'att-1', name: 'Pyramids', city_id: 'cairo' }],
  });

  it('accepts consistent datasets', () => {
    expect(() => validateReferenceDatasets(valid())).not.toThrow();
  });

  it('rejects duplicate IATA codes', () => {
    const datasets = valid();
    datasets.airports.push({ ...datasets.airports[0] });
    expect(() => validateReferenceDatasets(datasets)).toThrow(/duplicate iata_code CAI/);
  });

  it('rejects unknown country references and city/country mismatches', () => {
    const datasets = valid();
    datasets.airports[0].country_code = 'AE';
    datasets.cities.push({ city_id: 'atlantis', name: 'Atlantis', country_code: 'XX' });
    expect(() => validateReferenceDatasets(datasets)).toThrow(/does not match city cairo/);
    expect(() => validateReferenceDatasets(datasets)).toThrow(/unknown country_code XX/);
  });

  it('rejects time zones that are not IANA identifiers', () => {
    const datasets = valid();
    datasets.airports[0].time_zone = '+02:00';
    expect(() => validateReferenceDatasets(datasets)).toThrow(/not an IANA time-zone identifier/);
  });

  it.each(['Africa/Cairo', 'America/New_York', 'Europe/Berlin'])('recognizes %s as IANA', (zone) => {
    expect(isIanaTimeZone(zone)).toBe(true);
  });

  it.each(['+02:00', 'UTC+2', 'GMT', 'Mars/Olympus_Mons', ''])('rejects %p', (zone) => {
    expect(isIanaTimeZone(zone)).toBe(false);
  });

  it('derives distinct supported currency codes from country records', () => {
    expect(getSupportedCurrencyCodes([
      { code: 'EG', name: 'Egypt', currency: ' egp ' },
      { code: 'US', name: 'United States', currency: 'USD' },
      { code: 'FR', name: 'France', currency: 'usd' },
    ])).toEqual(['EGP', 'USD']);
  });
});
