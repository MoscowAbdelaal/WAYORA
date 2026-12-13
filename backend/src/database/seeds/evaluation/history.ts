import type { DateTime } from 'luxon';
import type { Fixture } from './fixtures';
import { fixtureEmail, fixtureId } from './fixtures';

export const evaluationReviews = [
  [
    5,
    'We arrived well before check-in and the desk kept our bags. By the time we came back from lunch, someone had put a jug of cold water in the room.',
  ],
  [
    4,
    'Room 107 was quiet at night. The courtyard was lovely after breakfast, though getting a taxi at the front door took a while.',
  ],
  [
    3,
    'The beds were comfortable. The room was smaller than I expected for two people with suitcases, and breakfast ran out of eggs on Sunday.',
  ],
  [
    5,
    'We asked for an early breakfast before the train and the staff packed bread and fruit for us. I appreciated that more than the room upgrade.',
  ],
  [
    4,
    'Clean room and a good shower. Ask for a room away from the stairs if you’re a light sleeper.',
  ],
  [
    4,
    'We spent an hour sitting in the courtyard after dark. Getting the air conditioner started took a few minutes, but the front desk helped.',
  ],
  [
    5,
    'The desk drew us a walking route around the busy road. We used the same little lane every morning to get coffee.',
  ],
  [
    2,
    'The room and linens were clean, but the room wasn’t ready until well after check-in. We would have planned lunch first if somebody had told us.',
  ],
  [
    5,
    'Breakfast outside was the best part of our stay. We could hear the city waking up from the courtyard without it feeling noisy.',
  ],
  [
    4,
    'The shower had strong pressure and there were enough outlets by both beds. The room facing the street got some traffic noise.',
  ],
  [
    4,
    'A comfortable base for a short trip. The packed breakfast was simple, and they remembered we had asked for it the night before.',
  ],
] as const;

export function evaluationHistory(
  day: DateTime,
  hasLuxorAirport: boolean,
): Fixture[] {
  const records: Fixture[] = [];
  const add = (model: string, key: string, values: Fixture['values']) =>
    records.push({ model, key, values });

  // Completed historical fixtures have no synthetic Stripe IDs. New confirmations
  // and cancellations are driven through the booking and payment APIs separately.
  for (const [index, review] of [
    [-1, null] as const,
    ...evaluationReviews.entries(),
  ]) {
    const key = index === -1 ? 'HB1' : `RV1:stay:${index + 1}`;
    const owner = index === -1 ? 'U1' : index === 0 ? 'U5' : `author:${index}`;
    const checkout = day.minus({ days: 3 + (index + 1) * 3 });
    const checkin = checkout.minus({ days: 2 });
    const price = 200_000;
    add('HotelReservation', key, {
      bookingReference:
        index === -1 ? 'SPHB2222' : `SPRV22${'ABCDEFGHJKL'[index]}2`,
      userId: fixtureId(owner),
      hotelId: fixtureId('H1'),
      cityId: 'cairo',
      cityName: 'Cairo',
      countryCode: 'EG',
      countryName: 'Egypt',
      checkIn: checkin.toISODate(),
      checkOut: checkout.toISODate(),
      nights: 2,
      rooms: [
        {
          roomId: fixtureId('R7'),
          name: '107',
          type: 'Twin',
          beds: 2,
          maxOccupancy: 2,
          adults: 1,
          children: [],
          pricePerNight: price,
          currency: 'EGP',
          totalStayPrice: price * 2,
        },
      ],
      status: 'Completed',
      totalAmount: { value: price * 2, currency: 'EGP' },
      createdAt: checkin.minus({ days: 10 }).toJSDate(),
      holdExpiresAt: checkin
        .minus({ days: 10 })
        .plus({ minutes: 10 })
        .toJSDate(),
      completedAt: checkout.plus({ hours: 12 }).toJSDate(),
    });
    if (review)
      add('HotelReview', `RV1:${index + 1}`, {
        hotelId: fixtureId('H1'),
        userId: fixtureId(owner),
        reservationId: fixtureId(key),
        rating: review[0],
        text: review[1],
        createdAt: checkout.plus({ days: 1 }).toJSDate(),
      });
  }
  if (hasLuxorAirport)
    add('FlightBooking', 'FB6', {
      bookingReference: 'SPFB2222',
      userId: fixtureId('U1'),
      flightId: fixtureId('F6'),
      cabinId: fixtureId('F6:Economy'),
      seats: 1,
      passengers: [
        {
          firstName: 'Nour',
          lastName: 'Hassan',
          email: fixtureEmail('U1'),
          dateOfBirth: '1995-03-12',
          passportOrIdNumber: 'TESTSP1U1',
          extraBags: 0,
          extraBagWeightsKg: [],
        },
      ],
      totalAmount: { value: 100_000, currency: 'EGP' },
      status: 'Completed',
      createdAt: day.minus({ days: 16 }).toJSDate(),
      completedAt: day.minus({ days: 10 }).plus({ hours: 16 }).toJSDate(),
    });
  add('ContentReport', 'REP3', {
    reporterId: fixtureId('U7').toString(),
    contentType: 'review',
    contentId: fixtureId('RV1:3').toString(),
    reason: 'Please check the room details mentioned in this review.',
  });
  add('Notification', 'NOT1:schedule', {
    userId: fixtureId('U1').toString(),
    type: 'flight_schedule_change',
    category: 'flight',
    title: 'Flight schedule updated',
    message: 'Check your itinerary for the latest departure time.',
  });
  return records;
}
