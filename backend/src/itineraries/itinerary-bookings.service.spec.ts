import { Model, Types } from 'mongoose';
import { ServiceUnavailableException } from '@nestjs/common';
import { PlatformCurrencyService } from '../common/currency/platform-currency.service';
import { FlightBooking } from '../modules/flight-bookings/schemas/flight-booking.schema';
import { HotelReservation } from '../modules/hotel-bookings/schemas/hotel-reservation.schema';
import { ItineraryBookingsService } from './itinerary-bookings.service';
import { BudgetCalculatorService } from './budget-calculator.service';
import { Itinerary } from './schemas/itinerary.schema';

describe('ITN-27 exact booking cost resolution', () => {
  function fixture(type: 'flight' | 'hotel', status = 'Confirmed', value = 1) {
    const ownerId = new Types.ObjectId(), bookingId = new Types.ObjectId(), dayId = new Types.ObjectId();
    const source = { userId: ownerId, status, totalAmount: { value, currency: 'USD' } };
    const model = { findOne: jest.fn().mockReturnValue({ select: () => ({ lean: () => ({ exec: async () => source }) }) }) };
    const currency = { assertConfigured: jest.fn().mockResolvedValue('USD') };
    const service = new ItineraryBookingsService(currency as unknown as PlatformCurrencyService, undefined,
      model as unknown as Model<FlightBooking>, model as unknown as Model<HotelReservation>);
    const record = { ownerId, days: [{ _id: dayId, cityId: 'new_york', notes: '', activities: [], budgetEntries: [],
      bookingLinks: [{ _id: new Types.ObjectId(), bookingId, bookingType: type }] }] } as Pick<Itinerary, 'ownerId' | 'days'>;
    return { source, model, currency, service, record, ownerId, bookingId, dayId };
  }
  it.each(['flight', 'hotel'] as const)('converts one minor unit exactly once for %s without losing source currency', async (type) => {
    const f = fixture(type); const costs = await f.service.costs(f.record);
    expect(costs).toEqual([{ dayId: f.dayId, bookingType: type, amount: '0.01', currency: 'USD' }]);
    expect(f.model.findOne).toHaveBeenCalledWith({ _id: f.bookingId, userId: f.ownerId });
    const totals = new BudgetCalculatorService().summarize(new Date('2030-12-01'), f.record.days, [], costs).byCurrency[0];
    expect(totals.total).toBe('0.01'); expect(type === 'hotel' ? totals.categories.Accommodation : totals.intercityTransport).toBe('0.01');
  });
  it('preserves the largest safe integer booking amount using exact decimal strings', async () => {
    const f = fixture('flight', 'Completed', Number.MAX_SAFE_INTEGER);
    expect((await f.service.costs(f.record))[0].amount).toBe('90071992547409.91');
  });
  it.each([0, -1, 0.5, Number.MAX_SAFE_INTEGER + 1])('fails closed for invalid/unsafe authoritative minor amount %s', async (value) => {
    const f = fixture('flight', 'Confirmed', value); await expect(f.service.costs(f.record)).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
  it.each(['Pending Payment', 'Cancelled', 'Expired'])('does not charge %s records or invent refund accounting', async (status) => {
    const f = fixture('hotel', status); expect(await f.service.costs(f.record)).toEqual([]); expect(f.currency.assertConfigured).not.toHaveBeenCalled();
  });
  it('rejects corrupt duplicate references rather than charging a booking twice', async () => {
    const f = fixture('flight'); f.record.days[0].bookingLinks.push(f.record.days[0].bookingLinks[0]);
    await expect(f.service.costs(f.record)).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
  it('needs no booking access for an itinerary with no links', async () => {
    const f = fixture('flight'); f.record.days[0].bookingLinks = [];
    expect(await f.service.costs(f.record)).toEqual([]); expect(f.model.findOne).not.toHaveBeenCalled();
  });
});
