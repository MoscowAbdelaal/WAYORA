import { Injectable, Logger, OnApplicationBootstrap, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Airport } from '../../common/reference/airport.schema';
import { isValidIanaZone } from './airport-time';

/**
 * Startup check (GEN-06): logs one error listing every seeded airport whose `time_zone` is missing or not a valid
 * IANA identifier, e.g. after the reference data was edited outside the seeder (which rejects such data). The app
 * still starts: flight responses for those airports fail safely (503 for single flights, null local fields in lists).
 */
@Injectable()
export class AirportTimeZoneCheck implements OnApplicationBootstrap {
  private readonly logger = new Logger(AirportTimeZoneCheck.name);

  constructor(@Optional() @InjectModel(Airport.name) private readonly airports?: Model<Airport>) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.findInvalidZones().catch((error: unknown) => {
      this.logger.warn(`Airport time zones could not be checked: ${error instanceof Error ? error.message : String(error)}`);
      return [];
    });
  }

  /** Airports with a missing or invalid time zone, also logged as one error. */
  async findInvalidZones(): Promise<{ iata_code: string; time_zone: unknown }[]> {
    if (!this.airports) return [];
    const airports = await this.airports.find({}, { _id: 0, iata_code: 1, time_zone: 1 }).lean<{ iata_code: string; time_zone: unknown }[]>().exec();
    const invalid = airports
      .filter((airport) => !isValidIanaZone(airport.time_zone))
      .sort((a, b) => a.iata_code.localeCompare(b.iata_code));
    if (invalid.length > 0) {
      this.logger.error(
        `${invalid.length} airport(s) have no valid IANA time zone; their flights cannot show local times: ` +
          invalid.map((airport) => `${airport.iata_code} (${JSON.stringify(airport.time_zone ?? null)})`).join(', '),
      );
    }
    return invalid;
  }
}
