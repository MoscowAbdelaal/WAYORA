import { BadRequestException, ConflictException, Injectable, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import type Stripe from 'stripe';
import type { AccessActor } from '../authorization/resource-access.policy';
import { UserRole } from '../auth/schemas/user.schema';
import { FlightBookingStatus } from '../flight-bookings/flight-booking-status';
import { FlightBooking } from '../flight-bookings/schemas/flight-booking.schema';
import { FlightStatus } from '../flights/flight-status';
import { Flight } from '../flights/schemas/flight.schema';
import { FlightInventoryService } from '../flights/flight-inventory.service';
import { PlatformCurrencyService } from '../../common/currency/platform-currency.service';
import { RefundBookingType, RefundReason } from './refund-status';
import { RefundService } from './refund.service';
import { StripeTestGateway } from './stripe-test-gateway';
import { FlightBookingChange, FlightBookingChangeDocument, FlightBookingChangeStatus } from './schemas/flight-booking-change.schema';
import { FlightBookingSegmentDirection } from '../flight-bookings/dto/select-seat.dto';

@Injectable()
export class FlightBookingChangeService {
  constructor(
    private readonly inventory: FlightInventoryService,
    private readonly refunds: RefundService,
    private readonly currency: PlatformCurrencyService,
    private readonly stripe: StripeTestGateway,
    @Optional() @InjectModel(FlightBooking.name) private readonly bookings?: Model<FlightBooking>,
    @Optional() @InjectModel(Flight.name) private readonly flights?: Model<Flight>,
    @Optional() @InjectModel(FlightBookingChange.name) private readonly changes?: Model<FlightBookingChange>,
  ) {}

  async request(actor: AccessActor, bookingId: string, replacementFlightId: string, replacementCabinId: string, idempotencyKey: string, direction = FlightBookingSegmentDirection.Outbound) {
    if (actor.role !== UserRole.RegisteredUser) throw new ConflictException('Only registered users may change a flight booking');
    if (!Object.values(FlightBookingSegmentDirection).includes(direction)) throw new BadRequestException('A valid booking segment direction is required');
    if (!Types.ObjectId.isValid(bookingId) || !Types.ObjectId.isValid(replacementFlightId) || !Types.ObjectId.isValid(replacementCabinId)) throw new NotFoundException('Booking or replacement flight not found');
    if (!idempotencyKey || idempotencyKey.length > 128 || !/^[\x21-\x7e]+$/.test(idempotencyKey)) throw new BadRequestException('A valid Idempotency-Key header is required');
    const bookings = this.require(this.bookings, 'Flight bookings');
    const flights = this.require(this.flights, 'Flights');
    const changes = this.require(this.changes, 'Flight booking changes');
    const ownerId = new Types.ObjectId(actor.id);
    const existing = await changes.findOne({ bookingId: new Types.ObjectId(bookingId), userId: ownerId, idempotencyKey }).exec();
    if (existing) return this.resume(existing);
    const booking = await bookings.findOne({ _id: new Types.ObjectId(bookingId), userId: ownerId }).lean().exec();
    if (!booking) throw new NotFoundException('Booking not found');
    if (booking.status !== FlightBookingStatus.Confirmed) throw new ConflictException('Only Confirmed bookings can be changed');
    const isReturn = direction === FlightBookingSegmentDirection.Return;
    const originalFlightId = isReturn ? booking.returnFlightId : booking.flightId;
    const originalCabinId = isReturn ? booking.returnCabinId : booking.cabinId;
    if (isReturn && (!booking.returnFlightId || !booking.returnCabinId)) throw new ConflictException('A return segment is not available on this booking');
    if (!originalFlightId || !originalCabinId) throw new ConflictException('The selected booking segment is unavailable');
    if (String(originalFlightId) === replacementFlightId) throw new ConflictException('Choose a different flight for this change');
    const [original, replacement] = await Promise.all([flights.findById(originalFlightId).lean().exec(), flights.findById(new Types.ObjectId(replacementFlightId)).lean().exec()]);
    if (!original || !replacement) throw new NotFoundException('Flight not found');
    if (original.departureAirport !== replacement.departureAirport || original.arrivalAirport !== replacement.arrivalAirport) throw new ConflictException('Replacement flight must use the same route');
    if (replacement.status !== FlightStatus.Scheduled || replacement.departureTime <= new Date()) throw new ConflictException('Replacement flight is not bookable');
    const oldCabin = original.cabins.find((cabin) => cabin._id.equals(originalCabinId));
    const newCabin = replacement.cabins.find((cabin) => cabin._id.equals(new Types.ObjectId(replacementCabinId)));
    if (!oldCabin || !newCabin) throw new NotFoundException('Cabin not found');
    if (oldCabin.type !== newCabin.type) throw new ConflictException('Replacement flight must use the same cabin');
    if (oldCabin.currency !== newCabin.currency) throw new ConflictException('Replacement fare currency must match the original booking');
    if (oldCabin.currency !== booking.totalAmount.currency) throw new ConflictException('The booking and flight fares must use the same currency');
    const difference = (newCabin.price - oldCabin.price) * booking.seats;
    if (!Number.isSafeInteger(difference) || !Number.isSafeInteger(booking.totalAmount.value + difference) || booking.totalAmount.value + difference < 0) throw new ConflictException('The fare adjustment is outside the supported amount range');
    await this.currency.assertConfigured(newCabin.currency);
    const change = await changes.create({ bookingId: booking._id, userId: ownerId, originalFlightId, originalCabinId, direction, replacementFlightId: replacement._id, replacementCabinId: newCabin._id, seats: booking.seats, amountDifference: difference, currency: newCabin.currency, status: FlightBookingChangeStatus.PendingPayment, stripePaymentId: null, stripeCheckoutSessionId: null, idempotencyKey, appliedAt: null });
    if (difference <= 0) {
      await this.apply(change, difference < 0);
      return this.view(await changes.findById(change._id).orFail().exec());
    }
    return this.resume(change);
  }

  async handleIntent(intent: Stripe.PaymentIntent, type: Stripe.Event.Type): Promise<void> {
    const id = intent.metadata?.wayora_change_id;
    if (!id || !Types.ObjectId.isValid(id)) return;
    const change = await this.require(this.changes, 'Flight booking changes').findById(id).exec();
    if (!change) return;
    if (change.stripePaymentId && change.stripePaymentId !== intent.id) throw new BadRequestException('Stripe payment does not match the booking change');
    if (type === 'payment_intent.succeeded') {
      if (intent.status !== 'succeeded' || intent.amount_received !== change.amountDifference || intent.currency.toUpperCase() !== change.currency) throw new BadRequestException('Stripe did not capture the fare difference');
      await this.require(this.changes, 'Flight booking changes').updateOne(
        { _id: change._id, status: FlightBookingChangeStatus.PendingPayment, $or: [{ stripePaymentId: null }, { stripePaymentId: intent.id }] },
        { $set: { stripePaymentId: intent.id } },
      ).exec();
      await this.apply(change, false);
    } else if (type === 'payment_intent.canceled') {
      await this.require(this.changes, 'Flight booking changes').updateOne({ _id: change._id, status: FlightBookingChangeStatus.PendingPayment }, { $set: { status: FlightBookingChangeStatus.Cancelled } }).exec();
    }
  }

  async handleCheckoutSession(session: Stripe.Checkout.Session): Promise<void> {
    const id = session.metadata?.wayora_change_id;
    if (!id || !Types.ObjectId.isValid(id)) return;
    const change = await this.require(this.changes, 'Flight booking changes').findById(id).exec();
    if (!change || change.stripeCheckoutSessionId !== session.id) return;
    if (session.status === 'expired') {
      await this.require(this.changes, 'Flight booking changes').updateOne(
        { _id: change._id, status: FlightBookingChangeStatus.PendingPayment },
        { $set: { status: FlightBookingChangeStatus.Cancelled } },
      ).exec();
      return;
    }
    if (session.livemode !== false || session.status !== 'complete' || session.payment_status !== 'paid') return;
    const paymentIntentId = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id;
    if (!paymentIntentId) return;
    let intent: Stripe.PaymentIntent;
    try {
      intent = await this.stripe.client.paymentIntents.retrieve(paymentIntentId);
    } catch {
      throw new ServiceUnavailableException('Stripe payment verification is temporarily unavailable');
    }
    await this.handleIntent(intent, 'payment_intent.succeeded');
  }

  async verify(actor: AccessActor, bookingId: string, changeId: string) {
    if (actor.role !== UserRole.RegisteredUser) throw new ConflictException('Only registered users may verify a flight change');
    if (!Types.ObjectId.isValid(bookingId) || !Types.ObjectId.isValid(changeId)) throw new NotFoundException('Flight change not found');
    const changes = this.require(this.changes, 'Flight booking changes');
    const change = await changes.findOne({ _id: new Types.ObjectId(changeId), bookingId: new Types.ObjectId(bookingId), userId: new Types.ObjectId(actor.id) }).exec();
    if (!change) throw new NotFoundException('Flight change not found');
    let clientSecret: string | null = null;
    if (change.stripePaymentId && change.status === FlightBookingChangeStatus.PendingPayment) {
      let intent: Stripe.PaymentIntent;
      try {
        intent = await this.stripe.client.paymentIntents.retrieve(change.stripePaymentId);
      } catch {
        throw new ServiceUnavailableException('Stripe payment verification is temporarily unavailable');
      }
      if (intent.status === 'succeeded') await this.handleIntent(intent, 'payment_intent.succeeded');
      else if (intent.status === 'canceled') await this.handleIntent(intent, 'payment_intent.canceled');
      else if (this.canCollectPayment(intent.status)) clientSecret = intent.client_secret;
    } else if (change.stripeCheckoutSessionId && change.status === FlightBookingChangeStatus.PendingPayment) {
      let session: Stripe.Checkout.Session;
      try {
        session = await this.stripe.client.checkout.sessions.retrieve(change.stripeCheckoutSessionId);
      } catch {
        throw new ServiceUnavailableException('Stripe payment verification is temporarily unavailable');
      }
      await this.handleCheckoutSession(session);
    }
    return { ...this.view(await changes.findById(change._id).orFail().exec()), clientSecret };
  }

  private async apply(change: FlightBookingChangeDocument, refundDifference: boolean): Promise<void> {
    const bookings = this.require(this.bookings, 'Flight bookings');
    const changes = this.require(this.changes, 'Flight booking changes');
    const session = await bookings.db.startSession();
    try {
      await session.withTransaction(async () => {
        const current = await changes.findOne({ _id: change._id, status: { $in: [FlightBookingChangeStatus.PendingPayment, FlightBookingChangeStatus.Applied] } }).session(session).exec();
        if (!current || current.status === FlightBookingChangeStatus.Applied) return;
        const segmentFields = current.direction === FlightBookingSegmentDirection.Return
          ? { returnFlightId: current.originalFlightId, returnCabinId: current.originalCabinId }
          : { flightId: current.originalFlightId, cabinId: current.originalCabinId };
        const booking = await bookings.findOne({ _id: current.bookingId, userId: current.userId, status: FlightBookingStatus.Confirmed, ...segmentFields }).session(session).exec();
        if (!booking) throw new ConflictException('The booking is no longer eligible for this change');
        await this.inventory.reserveSeats(String(current.replacementFlightId), String(current.replacementCabinId), current.seats, session);
        await this.inventory.confirmHeldSeats(String(current.replacementFlightId), String(current.replacementCabinId), current.seats, session);
        await this.inventory.releaseBookedSeats(String(current.originalFlightId), String(current.originalCabinId), current.seats, session);
        const replacementFields = current.direction === FlightBookingSegmentDirection.Return
          ? { returnFlightId: current.replacementFlightId, returnCabinId: current.replacementCabinId }
          : { flightId: current.replacementFlightId, cabinId: current.replacementCabinId };
        await bookings.updateOne({ _id: booking._id, status: FlightBookingStatus.Confirmed, ...segmentFields }, { $set: replacementFields, $inc: { 'totalAmount.value': current.amountDifference } }, { session }).exec();
        if (refundDifference) await this.refunds.requestBookingRefundAmount({
          bookingId: booking._id,
          bookingType: RefundBookingType.Flight,
          userId: booking.userId,
          amount: Math.abs(current.amountDifference),
          currency: current.currency,
          reason: RefundReason.FareAdjustment,
          operationId: `fare-adjustment:${current._id}`,
        }, session);
        await changes.updateOne({ _id: current._id, status: current.status }, { $set: { status: FlightBookingChangeStatus.Applied, appliedAt: new Date() } }, { session }).exec();
      });
    } finally { await session.endSession(); }
  }

  private async resume(change: FlightBookingChangeDocument) {
    if (change.status !== FlightBookingChangeStatus.PendingPayment || change.amountDifference <= 0) return this.view(change);
    try {
      if (change.stripeCheckoutSessionId && !change.stripePaymentId) {
        const session = await this.stripe.client.checkout.sessions.retrieve(change.stripeCheckoutSessionId);
        if (session.status === 'complete' || session.status === 'expired') {
          await this.handleCheckoutSession(session);
          const refreshed = await this.require(this.changes, 'Flight booking changes').findById(change._id).orFail().exec();
          return this.view(refreshed);
        }
        await this.stripe.client.checkout.sessions.expire(change.stripeCheckoutSessionId);
        await this.require(this.changes, 'Flight booking changes').updateOne(
          { _id: change._id, status: FlightBookingChangeStatus.PendingPayment },
          { $set: { status: FlightBookingChangeStatus.Cancelled } },
        ).exec();
        return this.view(await this.require(this.changes, 'Flight booking changes').findById(change._id).orFail().exec());
      }
      const intent = change.stripePaymentId
        ? await this.stripe.client.paymentIntents.retrieve(change.stripePaymentId)
        : await this.stripe.client.paymentIntents.create({
            amount: change.amountDifference,
            currency: change.currency.toLowerCase(),
            allowed_payment_method_types: ['card'],
            metadata: { wayora_change_id: String(change._id) },
          }, { idempotencyKey: `flight-change-payment:${change._id}` });
      if (intent.livemode !== false || intent.amount !== change.amountDifference || intent.currency.toUpperCase() !== change.currency || intent.metadata?.wayora_change_id !== String(change._id)) {
        throw new ServiceUnavailableException('Stripe payment could not be verified');
      }
      await this.require(this.changes, 'Flight booking changes').updateOne(
        { _id: change._id, status: FlightBookingChangeStatus.PendingPayment, $or: [{ stripePaymentId: null }, { stripePaymentId: intent.id }] },
        { $set: { stripePaymentId: intent.id } },
      ).exec();
      if (intent.status === 'succeeded') {
        await this.handleIntent(intent, 'payment_intent.succeeded');
        return this.view(await this.require(this.changes, 'Flight booking changes').findById(change._id).orFail().exec());
      }
      if (intent.status === 'canceled') {
        await this.handleIntent(intent, 'payment_intent.canceled');
        return this.view(await this.require(this.changes, 'Flight booking changes').findById(change._id).orFail().exec());
      }
      return { ...this.view(change), clientSecret: this.canCollectPayment(intent.status) ? intent.client_secret : null };
    } catch {
      throw new ServiceUnavailableException('Secure card payment is temporarily unavailable');
    }
  }
  private view(change: FlightBookingChangeDocument) { return { id: String(change._id), bookingId: String(change.bookingId), status: change.status, amountDifference: change.amountDifference, currency: change.currency, checkoutUrl: null as string | null, clientSecret: null }; }
  private canCollectPayment(status: Stripe.PaymentIntent.Status) { return status === 'requires_payment_method' || status === 'requires_confirmation' || status === 'requires_action'; }
  private require<T>(value: T | undefined, name: string): T { if (!value) throw new ServiceUnavailableException(`${name} are unavailable because the database is not configured`); return value; }
}
