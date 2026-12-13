import { join } from 'node:path';
import { Model } from 'mongoose';
import { Airport } from '../../common/reference/airport.schema';
import { City } from '../../common/reference/city.schema';
import { Country } from '../../common/reference/country.schema';
import { Attraction } from '../../common/reference/attraction.schema';
import { isValidIanaZone } from '../../modules/flights/airport-time';
import { readReferenceCsv } from './reference-csv';

/** Directory holding the official reference CSVs exported unchanged from the project mock-data workbook. */
export const REFERENCE_DATA_DIR = join(__dirname, 'data');

const COUNTRY_COLUMNS = ['code', 'name', 'currency'] as const;
const CITY_COLUMNS = ['city_id', 'name', 'country_code'] as const;
const AIRPORT_COLUMNS = ['iata_code', 'name', 'city_id', 'country_code', 'time_zone'] as const;
const ATTRACTION_COLUMNS = ['attraction_id', 'name', 'city_id'] as const;

export interface ReferenceDatasets {
  countries: Country[];
  cities: City[];
  airports: Airport[];
  attractions: Attraction[];
}

export interface ReferenceModels {
  countries: Model<Country>;
  cities: Model<City>;
  airports: Model<Airport>;
  attractions: Model<Attraction>;
}

export interface SeedResult {
  dataset: keyof ReferenceDatasets;
  records: number;
  inserted: number;
  updated: number;
}

export async function loadReferenceDatasets(dir = REFERENCE_DATA_DIR): Promise<ReferenceDatasets> {
  const [countries, cities, airports, attractions] = await Promise.all([
    readReferenceCsv(join(dir, 'Countries.csv'), COUNTRY_COLUMNS),
    readReferenceCsv(join(dir, 'Cities.csv'), CITY_COLUMNS),
    readReferenceCsv(join(dir, 'Airports.csv'), AIRPORT_COLUMNS),
    readReferenceCsv(join(dir, 'Attractions.csv'), ATTRACTION_COLUMNS),
  ]);
  return { countries, cities, airports, attractions };
}

/** Rejects duplicate identifiers, broken cross-dataset references, and non-IANA time zones. */
export function validateReferenceDatasets({ countries, cities, airports, attractions }: ReferenceDatasets): void {
  const errors: string[] = [];
  const countryCodes = uniqueKeys(countries, 'code', 'Countries.csv', errors);
  const cityCountries = new Map(cities.map((city) => [city.city_id, city.country_code]));
  uniqueKeys(cities, 'city_id', 'Cities.csv', errors);
  uniqueKeys(airports, 'iata_code', 'Airports.csv', errors);

  for (const city of cities) {
    if (!countryCodes.has(city.country_code)) {
      errors.push(`Cities.csv ${city.city_id} references unknown country_code ${city.country_code}`);
    }
  }
  uniqueKeys(attractions, 'attraction_id', 'Attractions.csv', errors);
  for (const attraction of attractions) {
    if (!cityCountries.has(attraction.city_id)) {
      errors.push(`Attractions.csv ${attraction.attraction_id} references unknown city_id ${attraction.city_id}`);
    }
  }
  for (const airport of airports) {
    const cityCountry = cityCountries.get(airport.city_id);
    if (cityCountry === undefined) {
      errors.push(`Airports.csv ${airport.iata_code} references unknown city_id ${airport.city_id}`);
    } else if (cityCountry !== airport.country_code) {
      errors.push(
        `Airports.csv ${airport.iata_code} country_code ${airport.country_code} does not match city ${airport.city_id} country_code ${cityCountry}`,
      );
    }
    if (!countryCodes.has(airport.country_code)) {
      errors.push(`Airports.csv ${airport.iata_code} references unknown country_code ${airport.country_code}`);
    }
    if (!isIanaTimeZone(airport.time_zone)) {
      errors.push(`Airports.csv ${airport.iata_code} time_zone ${airport.time_zone} is not an IANA time-zone identifier`);
    }
  }

  if (errors.length > 0) {
    throw new Error(`Reference data is invalid:\n- ${errors.join('\n- ')}`);
  }
}

/**
 * Idempotently upserts the reference datasets by their canonical identifiers, parents first.
 * Unique indexes are created before writing so reruns can never produce duplicates.
 */
export async function seedReferenceData(
  models: ReferenceModels,
  datasets: ReferenceDatasets,
  options: { preserveExisting?: boolean } = {},
): Promise<SeedResult[]> {
  validateReferenceDatasets(datasets);
  return [
    await upsertAll('countries', models.countries, datasets.countries, 'code', options.preserveExisting),
    await upsertAll('cities', models.cities, datasets.cities, 'city_id', options.preserveExisting),
    await upsertAll('airports', models.airports, datasets.airports, 'iata_code', options.preserveExisting),
    await upsertAll('attractions', models.attractions, datasets.attractions, 'attraction_id', options.preserveExisting),
  ];
}

/** Returns the distinct supported currency codes from the official country dataset. */
export function getSupportedCurrencyCodes(countries: Country[]): string[] {
  return [
    ...new Set(
      countries
        .map((country) => country.currency?.trim().toUpperCase())
        .filter((currency): currency is string => Boolean(currency)),
    ),
  ].sort();
}

async function upsertAll<T extends object>(
  dataset: keyof ReferenceDatasets,
  model: Model<T>,
  records: T[],
  key: keyof T & string,
  preserveExisting = false,
): Promise<SeedResult> {
  await model.createIndexes();
  if (records.length === 0) return { dataset, records: 0, inserted: 0, updated: 0 };
  const operations = records.map((record) => ({
    updateOne: {
      filter: { [key]: record[key] },
      update: preserveExisting ? { $setOnInsert: record } : { $set: record },
      ...(preserveExisting ? { timestamps: false } : {}),
      upsert: true,
    },
  })) as Parameters<Model<T>['bulkWrite']>[0];
  const result = await model.bulkWrite(operations, { ordered: true });
  return {
    dataset,
    records: records.length,
    inserted: result.upsertedCount,
    updated: result.modifiedCount,
  };
}

function uniqueKeys<T>(records: T[], key: keyof T & string, file: string, errors: string[]): Set<T[keyof T]> {
  const seen = new Set<T[keyof T]>();
  for (const record of records) {
    if (seen.has(record[key])) errors.push(`${file} contains duplicate ${key} ${String(record[key])}`);
    seen.add(record[key]);
  }
  return seen;
}

/**
 * Accepts region-based IANA identifiers (e.g. Africa/Cairo) and rejects fixed offsets such as +02:00. Delegates to
 * the shared GEN-06 validator so seeding, startup checks and flight-time conversion agree on what is valid.
 */
export function isIanaTimeZone(value: string): boolean {
  return isValidIanaZone(value);
}
