import { createHash } from 'node:crypto';
import { DateTime } from 'luxon';
import { Types } from 'mongoose';
import {
  AccountStatus,
  UserRole,
} from '../../../modules/auth/schemas/user.schema';
import { CabinType } from '../../../modules/flights/cabin-type';
import { FlightStatus } from '../../../modules/flights/flight-status';
import { ProviderStatus } from '../../../common/provider-status';
import {
  AdminAuditAction,
  AdminAuditTargetType,
} from '../../../modules/admin/schemas/admin-audit-log.schema';
import { BlogPostStatus } from '../../../modules/blog/schemas/blog-post.schema';

export const evaluationZone = 'Africa/Cairo';

export function evaluationDate(value: string): DateTime {
  const date = DateTime.fromISO(value, { zone: evaluationZone });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !date.isValid) {
    throw new Error('--date must be a valid date in YYYY-MM-DD format');
  }
  return date;
}

export function fixtureId(key: string): Types.ObjectId {
  return new Types.ObjectId(
    createHash('sha256')
      .update('wayora:sp1-evaluation:' + key)
      .digest('hex')
      .slice(0, 24),
  );
}

export type Fixture = {
  model: string;
  key: string;
  values: Record<string, unknown>;
};

export const accounts = [
  ['A1', 'Mariam El-Sayed', UserRole.Administrator],
  ['U1', 'Nour Hassan', UserRole.RegisteredUser],
  ['U2', 'Omar Nabil', UserRole.RegisteredUser],
  ['U3', 'Salma Hatem', UserRole.RegisteredUser],
  ['U4', 'Youssef Kamal', UserRole.RegisteredUser],
  ['U5', 'Lina Fawzy', UserRole.RegisteredUser],
  ['U6', 'Karim Saleh', UserRole.RegisteredUser],
  ['U7', 'Farah Adel', UserRole.RegisteredUser],
  ['M1', 'Dina Mahmoud', UserRole.AirlineModerator, 'AL1'],
  ['M2', 'Tarek Amin', UserRole.AirlineModerator, 'AL2'],
  ['M3', 'Hana Zaki', UserRole.HotelModerator, 'H1'],
  ['M4', 'Rami Fouad', UserRole.HotelModerator, 'H2'],
  ['M5', 'Malak Samir', UserRole.AirlineModerator, 'AL4'],
] as const;

export function fixtureEmail(key: string): string {
  return `sp1.${key.toLowerCase()}@example.test`;
}

const tiers = [
  [7, 100],
  [3, 50],
  [1, 20],
] as const;
const airlines = [
  ['AL1', 'Papyrus Air', 'QX'],
  ['AL2', 'Meridian Wings', 'QY'],
  ['AL4', 'Delta Dunes Air', 'QZ'],
] as const;

const routes = [
  ['F1', 'AL1', 'CAI', 'LXR', 5, 8, 70],
  ['F2', 'AL1', 'LXR', 'CAI', 9, 17, 75],
  ['F3', 'AL1', 'CAI', 'RUH', 6, 9, 150],
  ['F4', 'AL1', 'CAI', 'CDG', 5, 12, 265],
  ['F5', 'AL1', 'CAI', 'DXB', 8, 10, 220],
  ['F6', 'AL1', 'LXR', 'CAI', -10, 14, 75],
  ['F7', 'AL2', 'CAI', 'DXB', 7, 13, 220],
  ['F8', 'AL2', 'CAI', 'DXB', 10, 11, 220],
  ['F9', 'AL4', 'CAI', 'RUH', 8, 10, 150],
  ['F10', 'AL2', 'DXB', 'CAI', 5, 9, 235],
  ['F11', 'AL2', 'CAI', 'DXB', 8, 16, 220],
] as const;

const hotels = [
  [
    'H1',
    'Courtyard House Cairo',
    'cairo',
    '12 Garden Street, Cairo',
    'A small courtyard hotel with shaded breakfast tables and quiet rooms facing the garden.',
  ],
  [
    'H2',
    'Cairo Lantern Rooms',
    'cairo',
    '24 Market Street, Cairo',
    'Simple twin rooms and a small lobby suitable for early airport departures.',
  ],
  [
    'H4',
    'West Bank Guest House',
    'luxor',
    '8 Palm Lane, Luxor',
    'A guest house with a shaded terrace for breakfast before crossing to the temples.',
  ],
] as const;

export function buildFixtures(
  day: DateTime,
  zones: ReadonlyMap<string, string>,
  cities: ReadonlyMap<string, string>,
  passwordHash: string,
): Fixture[] {
  const entries: Fixture[] = [];
  const add = (model: string, key: string, values: Fixture['values']) =>
    entries.push({ model, key, values });
  const date = (offset: number) => day.plus({ days: offset }).toISODate()!;
  const period = (start: number, end: number) => ({
    startDate: date(start),
    endDate: date(end),
  });

  for (const [key, name, code] of airlines) {
    add('Airline', key, {
      name,
      code,
      logo: {
        assetId: fixtureId(`${key}:logo`).toString(),
        url: '/seed/wayora-placeholder.svg',
      },
      status: ProviderStatus.Active,
      cancellationPolicy: {
        version: 1,
        updatedAt: day.minus({ days: 1 }).toJSDate(),
        tiers: tiers.map(([daysBeforeDeparture, refundPercentage]) => ({
          daysBeforeDeparture,
          refundPercentage,
        })),
      },
      baggagePolicy: {
        currency: 'EGP',
        extraBagPrice: 20_000,
        maxExtraBagsPerPassenger: 2,
      },
    });
  }
  for (const [key, name, cityId, address, description] of hotels) {
    const countryCode = cities.get(cityId);
    if (!countryCode) continue;
    add('Hotel', key, {
      name,
      cityId,
      countryCode,
      address,
      description,
      starClassification: key === 'H1' ? 4 : 3,
      amenities: ['Wi-Fi', 'Breakfast', 'Air conditioning'],
      checkInTime: '14:00',
      checkOutTime: '12:00',
      cancellationPolicy: {
        version: 1,
        tiers: tiers.map(([daysBeforeCheckIn, refundPercentage]) => ({
          daysBeforeCheckIn,
          refundPercentage,
        })),
      },
      status: ProviderStatus.Active,
      averageRating: null,
      reviewCount: 0,
    });
  }
  for (const [key, name, role, provider] of accounts) {
    add('User', key, {
      email: fixtureEmail(key),
      name,
      role,
      passwordHash,
      preferredCurrency: 'EGP',
      termsAndPrivacyConsent: true,
      emailVerified: true,
      status: key === 'U3' ? AccountStatus.Suspended : AccountStatus.Active,
      assignedProviderId: provider ? fixtureId(provider) : null,
    });
  }

  for (const [
    index,
    [key, airline, from, to, offset, hour, minutes],
  ] of routes.entries()) {
    const departureZone = zones.get(from);
    if (!departureZone || !zones.has(to)) continue;
    const departure = DateTime.fromISO(date(offset), {
      zone: departureZone,
    }).set({ hour });
    const cabin = (
      type: CabinType,
      price: number,
      totalSeats: number,
      weight: number,
    ) => ({
      _id: fixtureId(`${key}:${type}`),
      type,
      price,
      totalSeats,
      currency: 'EGP',
      bookedSeats: 0,
      heldSeats: 0,
      freeBaggageAllowance: 1,
      maxBaggageWeightKg: weight,
    });
    const status =
      key === 'F6' ? FlightStatus.Departed : FlightStatus.Scheduled;
    add('Flight', key, {
      airlineId: fixtureId(airline),
      flightNumber: `${airlines.find(([id]) => id === airline)![2]}${610 + index}`,
      departureAirport: from,
      arrivalAirport: to,
      departureTime: departure.toJSDate(),
      arrivalTime: departure.plus({ minutes }).toJSDate(),
      departureLocalDate: date(offset),
      status,
      departedAt:
        status === FlightStatus.Departed ? departure.toJSDate() : null,
      cabins: [
        cabin(
          CabinType.Economy,
          (['F7', 'F8', 'F10', 'F11'].includes(key) ? 7200 : 1000) * 100,
          key === 'F3' ? 1 : 20,
          23,
        ),
        ...(key === 'F3' ? [] : [cabin(CabinType.Business, 200_000, 8, 32)]),
      ],
    });
  }

  const room = (
    key: string,
    hotel: string,
    name: string,
    price: number,
    start: number,
    end: number,
  ) =>
    add('HotelRoom', key, {
      hotelId: fixtureId(hotel),
      name,
      pricePerNight: price * 100,
      currency: 'EGP',
      type: 'Twin',
      beds: 2,
      maxOccupancy: 2,
      availabilityPeriods: [period(start, end)],
      blockedPeriods: key === 'R5' ? [period(5, 8)] : [],
    });
  [1000, 1500, 1200, 1600, 1400, 2000, 2000, 900].forEach((price, index) =>
    room(`R${index + 1}`, 'H1', String(101 + index), price, 1, 30),
  );
  room('H2:1', 'H2', '201', 800, 5, 8);
  room('H2:2', 'H2', '202', 800, 5, 8);
  if (cities.has('luxor')) room('H4:1', 'H4', '301', 1250, 7, 9);

  addItineraries(add, day, cities);
  addBlog(add, day, passwordHash);
  const reports = [
    [
      'REP1',
      'U2',
      'post',
      'P5',
      'The post describes a meeting point that appears to be on private property.',
    ],
    [
      'REP2',
      'U1',
      'comment',
      'C2',
      'Please check whether this comment is relevant to the post.',
    ],
    ...(cities.has('luxor')
      ? [
          [
            'REP4',
            'U6',
            'itinerary',
            'I7',
            'The itinerary may have an inaccessible route.',
          ],
        ]
      : []),
  ];
  for (const [key, reporter, contentType, content, reason] of reports) {
    add('ContentReport', key, {
      reporterId: fixtureId(reporter).toString(),
      contentType,
      contentId: fixtureId(content).toString(),
      reason,
    });
  }
  for (const [index, [action, targetType, target]] of [
    [AdminAuditAction.AccountSuspended, AdminAuditTargetType.Account, 'U3'],
    [AdminAuditAction.AccountReactivated, AdminAuditTargetType.Account, 'U6'],
    [AdminAuditAction.ProviderReactivated, AdminAuditTargetType.Airline, 'AL4'],
  ].entries()) {
    add('AdminAuditLog', `LOG1:${index}`, {
      actorId: fixtureId('A1').toString(),
      action,
      targetType,
      targetId: fixtureId(target).toString(),
      occurredAt: day.minus({ days: 10 - index }).toJSDate(),
    });
  }
  return entries;
}

function addItineraries(
  add: (model: string, key: string, values: Fixture['values']) => void,
  day: DateTime,
  cities: ReadonlyMap<string, string>,
) {
  const plans = [
    [
      'I1',
      'U1',
      'Four days between Cairo and Luxor',
      'Private',
      ['cairo', 'cairo', 'luxor', 'luxor'],
    ],
    [
      'I2',
      'U1',
      'Five slow mornings along the Nile',
      'Public',
      ['cairo', 'cairo', 'luxor', 'luxor', 'luxor'],
    ],
    [
      'I3',
      'U1',
      'Sixty days of rail journeys and river towns',
      'Public',
      Array.from({ length: 60 }, (_, i) => (i < 30 ? 'cairo' : 'luxor')),
    ],
    [
      'I3c',
      'U2',
      'Sixty days of rail journeys and river towns',
      'Private',
      Array.from({ length: 60 }, (_, i) => (i < 30 ? 'cairo' : 'luxor')),
    ],
    [
      'I4',
      'U1',
      'Cairo and Luxor cost breakdown',
      'Private',
      ['cairo', 'luxor'],
    ],
    ['I5', 'U1', 'Cairo budget in pounds and dollars', 'Private', ['cairo']],
    ['I6', 'U5', 'A weekend around old Cairo', 'Public', ['cairo', 'cairo']],
    ['I7', 'U2', 'Across the river before breakfast', 'Public', ['luxor']],
  ] as const;
  const descriptions = [
    [
      'Breakfast near the market',
      'Leave time for flatbread and coffee before the streets get busy.',
    ],
    [
      'Walk through the old lanes',
      'Start early, carry water, and stop where the shopkeepers are opening their shutters.',
    ],
    [
      'Cross to the west bank',
      'Take the river crossing early and leave the middle of the day free for lunch and shade.',
    ],
    [
      'Temple visit at opening',
      'Allow a quiet hour before the bigger groups arrive, then head back for a late breakfast.',
    ],
  ];
  const decimal = (value: number) => Types.Decimal128.fromString(String(value));
  for (const [key, owner, title, visibility, cityIds] of plans) {
    if (cityIds.some((city) => !cities.has(city))) continue;
    const days = cityIds.map((cityId, index) => {
      const [name, description] = descriptions[index % descriptions.length];
      const activity = {
        _id: fixtureId(`${key}:activity:${index}`),
        name,
        description,
        time: '09:00',
      };
      const activities =
        key === 'I4' || key === 'I5'
          ? index === 0
            ? [
                {
                  ...activity,
                  cost: decimal(key === 'I4' ? 700 : 50),
                  costCurrency: key === 'I4' ? 'EGP' : 'USD',
                },
              ]
            : []
          : [activity];
      const budget =
        index > 0
          ? []
          : key === 'I4'
            ? ([
                ['Food', 500],
                ['Accommodation', 2000],
                ['In-city Transport', 300],
              ] as const)
            : key === 'I5'
              ? ([['Food', 1000]] as const)
              : key === 'I2'
                ? ([['Food', 450]] as const)
                : [];
      return {
        _id: fixtureId(`${key}:day:${index}`),
        cityId,
        notes: description,
        activities,
        budgetEntries: budget.map(([category, amount]) => ({
          _id: fixtureId(`${key}:${category}`),
          category,
          amount: decimal(amount),
          currency: 'EGP',
        })),
      };
    });
    add('Itinerary', key, {
      ownerId: fixtureId(owner),
      title,
      countries: ['EG'],
      visibility,
      days,
      startDate: new Date(day.plus({ days: 5 }).toISODate()!),
      numberOfDays: days.length,
      cityIds: [...new Set(cityIds)],
      transportCosts: ['I2', 'I4'].includes(key)
        ? [
            {
              _id: fixtureId(`${key}:train`),
              dayId: days[0]._id,
              mode: 'Train',
              fromCityId: 'cairo',
              toCityId: 'luxor',
              currency: 'EGP',
              amount: decimal(1000),
            },
          ]
        : [],
      ...(key === 'I3c'
        ? {
            attribution: {
              sourceItineraryId: fixtureId('I3'),
              authorId: fixtureId('U1'),
              authorName: accounts[1][1],
            },
          }
        : {}),
    });
  }
}

function addBlog(
  add: (model: string, key: string, values: Fixture['values']) => void,
  day: DateTime,
  passwordHash: string,
) {
  const stories = [
    [
      'The ferry I nearly missed',
      'I walked to the river before breakfast and discovered my phone still showed Cairo time from the last sync. The ferryman waved me aboard anyway. We waited for a cyclist, then crossed slowly enough to watch the bakeries switch their lights off.',
    ],
    [
      'A bench facing the Nile',
      'Our first plan was two temples before lunch. By eleven we were sitting on a bench eating oranges instead. The boat traffic was more interesting than the timetable, and I wrote the rest of our plans on the back of a receipt.',
    ],
    [
      'The long way back to the station',
      'The driver pointed out a shortcut, but I followed a lane that smelled of toasted sesame. It ended at a courtyard with three cats and a tailor who drew me a better map. I made the train with six minutes to spare.',
    ],
    [
      'Tea after the last tour group',
      'The kiosk had run out of water by the time we reached it. The owner offered tea and pulled two stools into the shade. We waited until the tour buses left and walked back along a much quieter road.',
    ],
    [
      'A notebook full of closing times',
      'I wrote down the museum hours and still arrived during the break. A guard showed me where to get lunch. I spent an hour there and returned to find the same guard explaining the queue to another traveller.',
    ],
    [
      'Wind on the west bank',
      'We thought we would rent bikes. By breakfast the wind had changed our minds, so we took a short walk instead. The small bakery we stopped at wrapped its bread in yesterday’s newspaper, which we unfolded over dinner.',
    ],
    [
      'An evening near the station',
      'The hotel clerk suggested eating near the station. We took one look at the queue and joined it. Our plates arrived just as the evening trains started calling, and the only sound at our end of the table was cutlery.',
    ],
    [
      'The first boat of the morning',
      'At dawn the river looked grey rather than blue. A delivery worker set a crate beside my feet and asked where I was heading. He knew the crossing time down to the minute; my printed schedule was half an hour out.',
    ],
    [
      'One room with a courtyard view',
      'Our room overlooked a courtyard where someone watered the plants every evening. We ended up leaving the curtains open until the pots were quiet. It was the first stop on the trip where neither of us set an alarm.',
    ],
    [
      'A good day to do less',
      'My original itinerary had six stops. We did two, bought cold guava juice, and went back for a nap. When I read the plan later I crossed out the word wasted and wrote afternoon instead.',
    ],
    [
      'Breakfast with an early start',
      'We asked for breakfast before the kitchen opened. The night clerk said he could find bread and fruit if we gave him five minutes. He came back with both, wrapped separately for the river crossing.',
    ],
  ];
  const post = (
    key: string,
    owner: string,
    title: string,
    body: string,
    tags: string[],
    score = 0,
  ) => {
    const createdAt = day
      .minus({ days: 20, minutes: 30 - (Number(key.slice(1)) || 16) })
      .toJSDate();
    add('BlogPost', key, {
      authorId: fixtureId(owner).toString(),
      title,
      body,
      tags,
      createdAt,
      updatedAt: createdAt,
      status: key === 'P1' ? BlogPostStatus.Draft : BlogPostStatus.Published,
      likeCount: score,
      commentCount: key === 'P2' ? 3 : 0,
    });
  };
  post(
    'P1',
    'U1',
    'Notes from an early walk',
    'I still need to ask about the name of the bakery near our hotel.',
    ['egypt', 'walking'],
  );
  post(
    'P2',
    'U1',
    'A morning on the Nile',
    stories[1][1],
    ['egypt', 'nile'],
    1,
  );
  post('P3', 'U2', 'An evening in Cairo', stories[2][1], ['egypt']);
  post('P15', 'U5', 'The courtyard at dusk', stories[8][1], ['egypt']);
  post('U6:post', 'U6', 'A quiet morning before the flight', stories[9][1], [
    'egypt',
  ]);
  const authorNames = [
    'Aya Ashraf',
    'Adel Sami',
    'Reem Galal',
    'Nadia Raouf',
    'Bassem Omar',
    'Laila Shawky',
    'Amina Sherif',
    'Nabil Nasser',
    'Yara Emad',
    'Khaled Mounir',
    'Sara Abbas',
  ];
  for (const [i, [title, body]] of stories.entries()) {
    const key = `P${i + 4}`;
    const author = `author:${i + 1}`;
    add('User', author, {
      name: authorNames[i],
      email: fixtureEmail(author.replace(':', '.')),
      passwordHash,
      role: UserRole.RegisteredUser,
      preferredCurrency: 'EGP',
      emailVerified: true,
      termsAndPrivacyConsent: true,
    });
    const likes = Math.min(i + 1, 10);
    post(key, author, `Luxor: ${title}`, body, ['luxor'], likes);
    for (let n = 0; n < likes; n++) {
      add('BlogLike', `${key}:like:${n}`, {
        postId: fixtureId(key).toString(),
        userId: fixtureId(`author:${((i + n + 1) % 11) + 1}`).toString(),
      });
    }
  }
  for (const [key, author, content] of [
    [
      'C1',
      'U2',
      'Was this the early crossing? We are trying to get there before the heat.',
    ],
    [
      'C2',
      'U5',
      'The bakery beside the landing was open before seven when we went.',
    ],
    [
      'C3',
      'U6',
      'We waited until after sunset and walked the same route back.',
    ],
  ]) {
    add('BlogComment', key, {
      authorId: fixtureId(author).toString(),
      postId: fixtureId('P2').toString(),
      content,
    });
  }
  add('BlogLike', 'L1', {
    postId: fixtureId('P2').toString(),
    userId: fixtureId('U2').toString(),
  });
}
