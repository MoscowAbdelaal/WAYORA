import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type FlightSeatAssignmentDocument = HydratedDocument<FlightSeatAssignment>;

/**
 * One selected seat for one passenger of one booking (FLT-28, optional). Kept in its own collection rather than
 * embedded in the flight, so selecting a seat never rewrites the flight document and uniqueness is enforced by
 * indexes:
 * - (flightId, cabinId, seatId) is unique: two passengers can never hold the same seat; a duplicate-key error
 *   means "seat no longer available" (409);
 * - (bookingId, passengerId, flightId) is unique: a passenger holds at most one seat per booking segment.
 *
 * Release is status-based: an assignment only counts while its booking is Confirmed, or Pending Payment with an
 * unexpired hold (see activeSeatAssignmentStages). Assignments of expired or cancelled bookings are ignored and
 * may be replaced when someone selects that seat; cancelling a flight (FLT-06) deletes its assignments.
 */
@Schema({ collection: 'flight_seat_assignments', versionKey: false })
export class FlightSeatAssignment {
  @Prop({ type: Types.ObjectId, required: true })
  flightId!: Types.ObjectId;

  /** The booking's cabin; seat IDs are numbered per cabin. */
  @Prop({ type: Types.ObjectId, required: true })
  cabinId!: Types.ObjectId;

  /** Row + letter within the cabin, e.g. `12A` (seat-layout.ts). */
  @Prop({ required: true, match: /^[1-9]\d{0,2}[A-Z]$/ })
  seatId!: string;

  @Prop({ type: Types.ObjectId, required: true })
  bookingId!: Types.ObjectId;

  /** The passenger's `_id` inside the booking's passengers array (FLT-19). */
  @Prop({ type: Types.ObjectId, required: true })
  passengerId!: Types.ObjectId;

  @Prop({ type: Date, required: true })
  assignedAt!: Date;
}

export const FlightSeatAssignmentSchema = SchemaFactory.createForClass(FlightSeatAssignment);
FlightSeatAssignmentSchema.index({ flightId: 1, cabinId: 1, seatId: 1 }, { unique: true });
FlightSeatAssignmentSchema.index({ bookingId: 1, passengerId: 1, flightId: 1 }, { unique: true });
