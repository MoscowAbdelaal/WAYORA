import {
  BadRequestException,
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Airport } from '../../common/reference/airport.schema';
import { City } from '../../common/reference/city.schema';
import { Country } from '../../common/reference/country.schema';
import { AirportDto, AirportListResponseDto } from './dto/airport-response.dto';
import { normalizeAirportCode } from './validators/is-airport-code.decorator';

const AIRPORT_FIELDS = { _id: 0, iata_code: 1, name: 1, city_id: 1, country_code: 1, time_zone: 1 };

/**
 * Read-only access to the seeded airport reference data (FLT-02).
 * Airports are written only by the setup seed; this service intentionally exposes no write operations.
 */
@Injectable()
export class AirportReferenceService {
  constructor(
    @Optional() @InjectModel(Airport.name) private readonly airports?: Model<Airport>,
    @Optional() @InjectModel(City.name) private readonly cities?: Model<City>,
    @Optional() @InjectModel(Country.name) private readonly countries?: Model<Country>,
  ) {}

  /** Lists every seeded airport with city and country names resolved from the seeded datasets. */
  async listAirports(): Promise<AirportListResponseDto> {
    const airports = await this.readReference(() =>
      this.requireModel(this.airports).find({}, AIRPORT_FIELDS).sort({ iata_code: 1 }).lean<Airport[]>().exec(),
    );
    if (airports.length === 0) throw unseeded();
    return { airports: await this.withNames(airports) };
  }

  /**
   * Resolves stored airport codes (e.g. a flight's departure and arrival) to their seeded records with city and
   * country names, keyed by iata_code. A code missing from the reference data means the stored data is
   * inconsistent, so it fails with 503 rather than a client error (FLT-17).
   */
  async describeAirports(codes: string[]): Promise<Map<string, AirportDto>> {
    const unique = [...new Set(codes)];
    const airports = await this.readReference(() =>
      this.requireModel(this.airports).find({ iata_code: { $in: unique } }, AIRPORT_FIELDS).lean<Airport[]>().exec(),
    );
    const missing = unique.filter((code) => !airports.some((airport) => airport.iata_code === code));
    if (missing.length > 0) {
      throw new ServiceUnavailableException(`Airport reference data has no record for ${missing.join(', ')}`);
    }
    return new Map((await this.withNames(airports)).map((airport) => [airport.iata_code, airport]));
  }

  /** Adds city and country names from the seeded Cities.csv and Countries.csv records. */
  private async withNames(airports: Airport[]): Promise<AirportDto[]> {
    const [cities, countries] = await this.readReference(() =>
      Promise.all([
        this.requireModel(this.cities)
          .find({ city_id: { $in: airports.map((airport) => airport.city_id) } }, { _id: 0, city_id: 1, name: 1 })
          .lean<Pick<City, 'city_id' | 'name'>[]>()
          .exec(),
        this.requireModel(this.countries)
          .find({ code: { $in: airports.map((airport) => airport.country_code) } }, { _id: 0, code: 1, name: 1 })
          .lean<Pick<Country, 'code' | 'name'>[]>()
          .exec(),
      ]),
    );
    const cityNames = new Map(cities.map((city) => [city.city_id, city.name]));
    const countryNames = new Map(countries.map((country) => [country.code, country.name]));

    return airports.map((airport): AirportDto => {
      const cityName = cityNames.get(airport.city_id);
      const countryName = countryNames.get(airport.country_code);
      if (cityName === undefined || countryName === undefined) {
        throw new ServiceUnavailableException(
          `Airport reference data is inconsistent: ${airport.iata_code} references an unseeded city or country`,
        );
      }
      return {
        iata_code: airport.iata_code,
        name: airport.name,
        city_id: airport.city_id,
        country_code: airport.country_code,
        time_zone: airport.time_zone,
        city: { city_id: airport.city_id, name: cityName },
        country: { code: airport.country_code, name: countryName },
      };
    });
  }

  /**
   * Shared airport-reference validator for flight creation and flight search.
   * Accepts a map of request field name to submitted IATA code, normalizes each code, and resolves all
   * of them against the seeded airports. Unknown codes are rejected together with field-level errors.
   */
  async requireAirports<F extends string>(references: Record<F, string>): Promise<Record<F, Airport>> {
    const fields = Object.keys(references) as F[];
    const normalized = new Map(fields.map((field) => [field, normalizeAirportCode(String(references[field]))]));
    const codes = [...new Set(normalized.values())];

    const airports = await this.readReference(() =>
      this.requireModel(this.airports).find({ iata_code: { $in: codes } }, AIRPORT_FIELDS).lean<Airport[]>().exec(),
    );
    const byCode = new Map(airports.map((airport) => [airport.iata_code, airport]));

    const unknown = fields.filter((field) => !byCode.has(normalized.get(field)!));
    if (unknown.length > 0) {
      const seeded = await this.readReference(() => this.requireModel(this.airports).estimatedDocumentCount().exec());
      if (seeded === 0) throw unseeded();
      const errors = unknown.map((field) => ({
        field,
        messages: [`${field} must be an airport IATA code from the predefined airport list`],
      }));
      throw new BadRequestException({
        message: errors.flatMap((error) => error.messages),
        errors,
      });
    }

    return Object.fromEntries(fields.map((field) => [field, byCode.get(normalized.get(field)!)!])) as Record<
      F,
      Airport
    >;
  }

  /** Resolves a single airport reference; `field` names the request property in validation errors. */
  async requireAirport(iataCode: string, field = 'iataCode'): Promise<Airport> {
    const resolved = await this.requireAirports({ [field]: iataCode });
    return resolved[field];
  }

  /** Returns the airport's IANA time zone exactly as seeded, for flight-time conversion and display (GEN-06). */
  async getTimeZone(iataCode: string, field = 'iataCode'): Promise<string> {
    return (await this.requireAirport(iataCode, field)).time_zone;
  }

  private requireModel<T>(model: Model<T> | undefined): Model<T> {
    if (!model) {
      throw new ServiceUnavailableException(
        'Airport reference data is unavailable because the database is not configured',
      );
    }
    return model;
  }

  private async readReference<T>(read: () => Promise<T>): Promise<T> {
    try {
      return await read();
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error;
      throw new ServiceUnavailableException('Airport reference data could not be read');
    }
  }
}

function unseeded() {
  return new ServiceUnavailableException(
    'Airport reference data has not been seeded; run the reference-data seed during setup',
  );
}
