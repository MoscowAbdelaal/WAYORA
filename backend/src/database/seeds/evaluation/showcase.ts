import { DateTime } from 'luxon';
import type { Airport } from '../../../common/reference/airport.schema';
import { UserRole } from '../../../modules/auth/schemas/user.schema';
import { fixtureEmail, fixtureId, type Fixture } from './fixtures';

export const showcaseHotels = [
  [
    'DEMO-RIVER',
    'Riverbank Guest House',
    'riverbank-luxor',
    'A small Nubian-style guest house with a turquoise entrance and a shaded breakfast terrace.',
    2450,
  ],
  [
    'DEMO-TERRACE',
    'Terrace House Luxor',
    'terrace-luxor',
    'A terracotta boutique stay with rattan furniture and a sheltered breakfast room.',
    3200,
  ],
] as const;

export const showcaseFlightDays = 28;

// Catalog coordinates are used only to estimate fictional flight times and fares.
const airportCoordinates: Readonly<Record<string, readonly [number, number]>> =
  {
    CAI: [30.12, 31.41],
    LXR: [25.67, 32.71],
    DXB: [25.25, 55.36],
    LHR: [51.47, -0.45],
    JFK: [40.64, -73.78],
    CDG: [49.01, 2.55],
    HND: [35.55, 139.78],
    RUH: [24.96, 46.7],
    FRA: [50.04, 8.57],
  };

function estimateRoute(from: Airport, to: Airport) {
  const origin = airportCoordinates[from.iata_code];
  const destination = airportCoordinates[to.iata_code];
  if (!origin || !destination) return { distance: 3000, duration: 265 };
  const radians = Math.PI / 180;
  const [lat1, lon1] = origin.map((value) => value * radians);
  const [lat2, lon2] = destination.map((value) => value * radians);
  const arc =
    Math.sin((lat2 - lat1) / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin((lon2 - lon1) / 2) ** 2;
  const distance = 12_742 * Math.asin(Math.sqrt(arc));
  return {
    distance,
    duration: Math.max(65, Math.round((40 + (distance / 820) * 60) / 5) * 5),
  };
}

export function showcaseFlights(day: DateTime, airports: Airport[]): Fixture[] {
  const fixtures: Fixture[] = [];
  // Preserve the original two waves by key so repeat seeding cannot create duplicates.
  const originalHubs = [
    ...new Map(
      airports
        .filter(({ iata_code }) => iata_code !== 'LXR')
        .map((airport) => [airport.country_code, airport]),
    ).values(),
  ];
  const originalRoutes = new Set(
    originalHubs.flatMap((from) =>
      originalHubs
        .filter((to) => to.country_code !== from.country_code)
        .map((to) => `${from.iata_code}:${to.iata_code}`),
    ),
  );
  const sorted = [...airports].sort((a, b) =>
    a.iata_code.localeCompare(b.iata_code),
  );
  let routeNumber = 2200;
  let legacyNumber = 800;
  let legacyReturnNumber = 1800;
  for (const from of sorted)
    for (const to of sorted) {
      if (from.iata_code === to.iata_code) continue;
      const route = `${from.iata_code}:${to.iata_code}`;
      const existingWaves = originalRoutes.has(route);
      const { distance, duration } = estimateRoute(from, to);
      const number = routeNumber++;
      for (let offset = 0; offset < showcaseFlightDays; offset++) {
        const localDate = day.plus({ days: offset }).toISODate()!;
        for (const [index, airline] of ['AL1', 'AL2'].entries()) {
          const base = `DEMO:${route}:${airline}`;
          const key =
            existingWaves && offset === 14
              ? base
              : existingWaves && offset === 18
                ? `${base}:return`
                : `${base}:${offset}`;
          const airlineCode = index === 0 ? 'QX' : 'QY';
          const flightNumber =
            existingWaves && offset === 14
              ? legacyNumber++
              : existingWaves && offset === 18
                ? legacyReturnNumber++
                : number;
          const departure = DateTime.fromISO(localDate, {
            zone: from.time_zone,
          }).set({
            hour: (index === 0 ? 6 : 13) + (number % 5),
            minute: (number % 4) * 15,
          });
          const weekend = [5, 6, 7].includes(departure.weekday);
          const shoulder =
            [12, 1].includes(departure.month) &&
            (departure.day >= 23 || departure.day <= 3);
          const variation = (number * 17 + offset * 13 + index * 7) % 11;
          const domestic = from.country_code === to.country_code;
          const baseFare =
            (domestic ? 2400 : 4900) + distance * (domestic ? 2.25 : 2.45);
          const fare =
            50 *
            Math.round(
              (baseFare * (1 + (weekend ? 0.1 : 0) + (shoulder ? 0.14 : 0)) +
                variation * 125 +
                index * 650) /
                50,
            );
          const cabin = (
            type: string,
            totalSeats: number,
            price: number,
            bags: number,
            weight: number,
          ) => ({
            _id: fixtureId(`${key}:${type}`),
            type,
            totalSeats,
            price: price * 100,
            currency: 'EGP',
            freeBaggageAllowance: bags,
            maxBaggageWeightKg: weight,
            bookedSeats: 0,
            heldSeats: 0,
          });
          fixtures.push({
            model: 'Flight',
            key,
            values: {
              airlineId: fixtureId(airline),
              flightNumber: `${airlineCode}${flightNumber}`,
              departureAirport: from.iata_code,
              arrivalAirport: to.iata_code,
              departureLocalDate: localDate,
              departureTime: departure.toJSDate(),
              arrivalTime: departure
                .plus({ minutes: duration + index * 10 })
                .toJSDate(),
              status: 'Scheduled',
              cabins: [
                cabin(
                  'Economy',
                  (distance < 1000 ? 92 : distance < 4500 ? 138 : 211) +
                    variation,
                  fare,
                  1,
                  23,
                ),
                cabin(
                  'Business',
                  distance < 1000 ? 8 : 16,
                  50 * Math.round((fare * (2.1 + index * 0.15)) / 50),
                  2,
                  32,
                ),
              ],
            },
          });
        }
      }
    }
  return fixtures;
}

export function showcaseFixtures(
  day: DateTime,
  airports: Airport[],
  passwordHash: string,
): Fixture[] {
  const result: Fixture[] = [];
  const add = (model: string, key: string, values: Fixture['values']) =>
    result.push({ model, key, values });
  const date = (offset: number) => day.plus({ days: offset }).toISODate()!;
  for (const [
    index,
    [id, name, , description, price],
  ] of showcaseHotels.entries()) {
    add('Hotel', id, {
      name,
      description,
      cityId: 'luxor',
      countryCode: 'EG',
      address: `${18 + index} Palm Street, Luxor`,
      checkInTime: '14:00',
      checkOutTime: '12:00',
      starClassification: 4,
      averageRating: index === 0 ? 5 : 4,
      reviewCount: 1,
      amenities: ['Breakfast', 'Wi-Fi', 'Air conditioning'],
      cancellationPolicy: {
        version: 1,
        tiers: [{ daysBeforeCheckIn: 3, refundPercentage: 50 }],
      },
    });
    add('User', `${id}:moderator`, {
      name: index ? 'Mona Hakim' : 'Hossam Riad',
      email: fixtureEmail(`demo.m${index + 1}`),
      role: UserRole.HotelModerator,
      assignedProviderId: fixtureId(id),
      passwordHash,
      emailVerified: true,
      preferredCurrency: 'EGP',
      termsAndPrivacyConsent: true,
    });
    const owner = fixtureId(`DEMO:traveller:${index}`);
    const stay = `${id}:review-stay`;
    const checkout = day.minus({ days: index + 6 });
    add('HotelReservation', stay, {
      bookingReference: index === 0 ? 'SPDR2222' : 'SPDT2222',
      userId: owner,
      hotelId: fixtureId(id),
      cityId: 'luxor',
      cityName: 'Luxor',
      countryCode: 'EG',
      countryName: 'Egypt',
      checkIn: checkout.minus({ days: 1 }).toISODate(),
      checkOut: checkout.toISODate(),
      nights: 1,
      rooms: [
        {
          roomId: fixtureId(`${id}:room:0`),
          name: '201',
          type: 'Double',
          beds: 1,
          maxOccupancy: 2,
          adults: 1,
          children: [],
          pricePerNight: price * 100,
          currency: 'EGP',
          totalStayPrice: price * 100,
        },
      ],
      status: 'Completed',
      totalAmount: { value: price * 100, currency: 'EGP' },
      holdExpiresAt: checkout.minus({ days: 10 }).toJSDate(),
      completedAt: checkout.plus({ hours: 12 }).toJSDate(),
    });
    add('HotelReview', `${id}:review`, {
      userId: owner,
      hotelId: fixtureId(id),
      reservationId: fixtureId(stay),
      rating: index === 0 ? 5 : 4,
      text:
        index === 0
          ? 'The guest house packed breakfast for our early trip across the river. We ate it in the shade by the landing and came back for tea after lunch.'
          : 'The terrace was lovely in the evening. Our room faced the stairs, and I would book one further down the corridor next time.',
    });
    for (let room = 0; room < 4; room++)
      add('HotelRoom', `${id}:room:${room}`, {
        hotelId: fixtureId(id),
        name: String(201 + room),
        type: room < 2 ? 'Double' : 'Family',
        beds: room < 2 ? 1 : 3,
        maxOccupancy: room < 2 ? 2 : 4,
        currency: 'EGP',
        pricePerNight: (price + room * 450) * 100,
        availabilityPeriods: [{ startDate: date(0), endDate: date(180) }],
      });
  }

  result.push(...showcaseFlights(day, airports));
  const trips = [
    [
      'Fatma Amin',
      'A slow morning on the west bank',
      'I rode over before breakfast and mistook the first donkey cart for my ride. The driver laughed, pointed to the next lane, and told me where to buy bread while I waited.',
    ],
    [
      'Adam Mostafa',
      'Cairo after the museum closed',
      'Our museum visit ended at five. We followed the foot traffic into a side street and found a tea shop with exactly three stools. The owner moved one into the doorway so we could see the evening rush.',
    ],
    [
      'Nadia Fawzi',
      'Three days with one small bag',
      'The guest house had laundry drying in the sun, so I asked if I could wash my shirt. By the next morning it was folded beside the bread basket. I cut two stops from my plans and stayed for breakfast.',
    ],
    [
      'Hassan Sherif',
      'The long lunch before the train',
      'The station clock ran a little ahead of my watch. We left the café early, but packed the last pastries in a paper bag and ate them while waiting on a cool bench in the shade.',
    ],
  ];
  for (const [index, [name, title, body]] of trips.entries()) {
    const owner = `DEMO:traveller:${index}`;
    const itinerary = `DEMO:itinerary:${index}`;
    add('User', owner, {
      name,
      email: fixtureEmail(`demo.u${index + 1}`),
      passwordHash,
      role: UserRole.RegisteredUser,
      emailVerified: true,
      preferredCurrency: 'EGP',
      termsAndPrivacyConsent: true,
    });
    add('Itinerary', itinerary, {
      title,
      ownerId: fixtureId(owner),
      countries: ['EG'],
      visibility: 'Public',
      startDate: new Date(date(16 + index)),
      numberOfDays: 3,
      cityIds: ['cairo', 'luxor'],
      days: ['cairo', 'luxor', 'luxor'].map((cityId, n) => ({
        _id: fixtureId(`${itinerary}:day:${n}`),
        cityId,
        notes:
          n === 0
            ? body
            : [
                'Leave after breakfast and keep time for the train.',
                'Cross before it gets hot. Return for lunch in the courtyard.',
              ][n - 1],
        activities: [
          {
            name: ['Market breakfast', 'River crossing', 'Temple walk'][n],
            description: body,
            time: '09:00',
          },
        ],
      })),
    });
    add('BlogPost', `DEMO:journal:${index}`, {
      authorId: fixtureId(owner).toString(),
      title,
      body,
      tags: ['egypt', 'slow-travel'],
      itineraryId: fixtureId(itinerary).toString(),
      status: 'Published',
    });
    add('Favourite', `DEMO:favourite:${index}:hotel`, {
      ownerId: fixtureId(owner),
      type: 'hotel',
      itemId: fixtureId(showcaseHotels[index % 2][0]),
    });
    add('Favourite', `DEMO:favourite:${index}:trip`, {
      ownerId: fixtureId(owner),
      type: 'itinerary',
      itemId: fixtureId(`DEMO:itinerary:${(index + 1) % trips.length}`),
    });
  }
  for (const [index, [city, title, detail]] of [
    [
      'paris',
      'A quiet morning near Canal Saint-Martin',
      'We took breakfast to the canal just after the delivery vans left. The benches were still damp, so we walked toward the old footbridge.',
    ],
    [
      'london',
      'Rain at Borough Market',
      'The rain started just as our train pulled in. We spent an extra hour at the market and came out with bread still warm through its paper bag.',
    ],
    [
      'tokyo',
      'Breakfast before the first museum',
      'I got to the station early and followed the sound of dishes to a tiny counter. The owner slid over an English menu while the rice finished steaming.',
    ],
  ].entries()) {
    const reference = airports.find((airport) => airport.city_id === city);
    if (!reference) continue;
    const key = `DEMO:city-plan:${city}`;
    add('Itinerary', key, {
      ownerId: fixtureId(`DEMO:traveller:${index}`),
      title,
      countries: [reference.country_code],
      visibility: 'Public',
      startDate: new Date(date(14)),
      cityIds: [city],
      numberOfDays: 1,
      days: [
        {
          _id: fixtureId(`${key}:day`),
          cityId: city,
          notes: detail,
          activities: [
            { name: 'Morning walk', description: detail, time: '09:30' },
          ],
        },
      ],
    });
  }
  return result;
}
