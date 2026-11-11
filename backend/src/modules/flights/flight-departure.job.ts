import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Model } from 'mongoose';
import { FLIGHT_CLOCK, systemFlightClock } from './flight-clock';
import type { FlightClock } from './flight-clock';
import { FlightStatus, flightStatusesThatCanBecome } from './flight-status';
import { Flight } from './schemas/flight.schema';

/**
 * Writes Departed to flights whose departure time has been reached (FLT-30), so stored data catches up
 * with the effective status. Correctness never depends on this job: every operation already treats an
 * overdue Scheduled flight as Departed through effectiveFlightStatus()/bookableFlightFilter().
 */
@Injectable()
export class FlightDepartureJob {
  private readonly logger = new Logger(FlightDepartureJob.name);

  constructor(
    @Optional() @InjectModel(Flight.name) private readonly flights?: Model<Flight>,
    @Optional() @Inject(FLIGHT_CLOCK) private readonly clock: FlightClock = systemFlightClock,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE, { name: 'flight-departure', waitForCompletion: true })
  async run(): Promise<void> {
    try {
      const departed = await this.markDepartedFlights();
      if (departed > 0) this.logger.log(`Marked ${departed} flight(s) as Departed`);
    } catch (error) {
      // The next run retries; reads stay correct meanwhile because they use the effective status.
      this.logger.error(`Departure job failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * One conditional, idempotent update: only flights still in a status that may become Departed (Scheduled)
   * with departureTime <= now change. Cancelled, already Departed, and future flights are never touched, so
   * repeated or overlapping runs are safe. Returns the number of flights changed.
   */
  async markDepartedFlights(now = this.clock.now()): Promise<number> {
    if (!this.flights) return 0;
    const result = await this.flights.updateMany(
      { status: { $in: flightStatusesThatCanBecome(FlightStatus.Departed) }, departureTime: { $lte: now } },
      { $set: { status: FlightStatus.Departed, departedAt: now } },
    );
    return result.modifiedCount;
  }
}
