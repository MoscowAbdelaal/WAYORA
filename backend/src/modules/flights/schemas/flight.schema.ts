import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { FlightStatus } from '../flight-status';
import { Cabin, CabinSchema } from './cabin.schema';

export type FlightDocument = HydratedDocument<Flight>;

/**
 * A scheduled flight (FLT-03). Airports are stored only as seeded `iata_code` references; their
 * names, cities, countries and time zones are resolved from the airport reference data when needed.
 * Cabin categories are embedded in `cabins` (FLT-04).
 */
@Schema({ collection: 'flights', timestamps: true, versionKey: false })
export class Flight {
  /** Airline code followed by 1-4 digits, e.g. MS985. */
  @Prop({ required: true, uppercase: true, trim: true })
  flightNumber!: string;

  /** Set from the creating moderator's persisted airline assignment, never from the request. */
  @Prop({ type: Types.ObjectId, required: true, index: true })
  airlineId!: Types.ObjectId;

  @Prop({ required: true, uppercase: true, trim: true })
  departureAirport!: string;

  @Prop({ required: true, uppercase: true, trim: true })
  arrivalAirport!: string;

  /** Departure instant in UTC. */
  @Prop({ type: Date, required: true })
  departureTime!: Date;

  /** Arrival instant in UTC. */
  @Prop({ type: Date, required: true })
  arrivalTime!: Date;

  /** Calendar date at the departure airport (yyyy-MM-dd); the duplicate-flight key. */
  @Prop({ required: true, match: /^\d{4}-\d{2}-\d{2}$/ })
  departureLocalDate!: string;

  /**
   * Stored status (FLT-30); enum-validated, so no other value can be saved. It can lag behind time: use
   * effectiveFlightStatus() from flight-status.ts, which treats an overdue Scheduled flight as Departed.
   */
  @Prop({ type: String, enum: Object.values(FlightStatus), default: FlightStatus.Scheduled, required: true })
  status!: FlightStatus;

  /** When the departure job recorded the flight as Departed (FLT-30); null until then. */
  @Prop({ type: Date, default: null })
  departedAt!: Date | null;

  /** When the airline cancelled the flight (FLT-06); null while Scheduled. */
  @Prop({ type: Date, default: null })
  cancelledAt!: Date | null;

  /** The airline moderator who cancelled the flight (FLT-06). */
  @Prop({ type: Types.ObjectId, default: null })
  cancelledBy!: Types.ObjectId | null;

  /** At most one cabin per category; uniqueness is enforced by the atomic update that adds cabins. */
  @Prop({ type: [CabinSchema], default: [] })
  cabins!: (Cabin & { _id: Types.ObjectId })[];

  /** Maintained by Mongoose timestamps; a FLT-28 seat selection also touches it (see FlightCabinsService.updateCabin). */
  updatedAt?: Date;
}

export const FlightSchema = SchemaFactory.createForClass(Flight);
/** One flight number per airline per local departure date, guaranteed even under concurrent requests. */
FlightSchema.index({ airlineId: 1, flightNumber: 1, departureLocalDate: 1 }, { unique: true });
/** Flight search (FLT-11): equality on route and status, then the UTC departure-time range. */
FlightSchema.index({ departureAirport: 1, arrivalAirport: 1, status: 1, departureTime: 1 });
/** Departure job (FLT-30): Scheduled flights whose departure time has been reached. */
FlightSchema.index({ status: 1, departureTime: 1 });
