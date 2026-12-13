import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createConnection } from 'mongoose';
import { BudgetCalculatorService } from '../../../itineraries/budget-calculator.service';
import { buildFixtures, evaluationDate, fixtureId } from './fixtures';
import { loadReferenceDatasets } from '../reference-data.seeder';
import { showcaseFlights } from './showcase';
import { readTarget, runEvaluation } from './evaluation-seed';

const database = 'wayora_evaluation_jest';
const args = ['--date=2031-05-20', `--database=${database}`];
const config = {
  PLATFORM_CURRENCY: 'EGP',
  EVALUATION_PASSCODE: 'FixtureOnly42',
};

describe('evaluation seed target guards', () => {
  const env = {
    ...config,
    EVALUATION_MONGODB_URI: 'mongodb://127.0.0.1:27017/',
  };

  it('rejects Atlas, a mismatched database, invalid dates and live keys before connecting', () => {
    expect(() =>
      readTarget('seed', args, {
        ...env,
        EVALUATION_MONGODB_URI: 'mongodb+srv://cluster.invalid/',
      }),
    ).toThrow('loopback');
    expect(() =>
      readTarget('seed', args, {
        ...env,
        EVALUATION_MONGODB_URI: 'mongodb://127.0.0.1/wayora',
      }),
    ).toThrow('does not match');
    expect(() =>
      readTarget('seed', ['--date=2031-02-29', args[1]], env),
    ).toThrow('valid date');
    expect(() =>
      readTarget('seed', args, {
        ...env,
        STRIPE_SECRET_KEY: 'sk_live_placeholder',
      }),
    ).toThrow('live Stripe');
    expect(() => readTarget('reset', args, env)).toThrow('--confirm');
  });
  it('requires an explicit named Atlas target and does not allow a remote reset', () => {
    const atlas = {
      ...env,
      EVALUATION_MONGODB_URI: 'mongodb+srv://cluster.mongodb.net/wayora',
    };
    const options = [
      '--date=2031-05-20',
      '--database=wayora',
      '--atlas',
      '--showcase',
    ];
    expect(() => readTarget('seed', options, atlas)).toThrow('--confirm');
    expect(() => readTarget('reset', [...options, '--confirm'], atlas)).toThrow(
      'only seed and verify',
    );
    expect(() =>
      readTarget('verify', options, {
        ...atlas,
        EVALUATION_MONGODB_URI: 'mongodb+srv://cluster.mongodb.net/',
      }),
    ).toThrow('exact application database');
    const target = readTarget('seed', [...options, '--confirm'], atlas);
    expect(target).toMatchObject({
      atlas: true,
      database: 'wayora',
      showcase: true,
      uri: 'mongodb+srv://cluster.mongodb.net/wayora',
    });
  });
});

describe('evaluation seed against a disposable MongoDB', () => {
  let mongo: MongoMemoryReplSet;
  let env: NodeJS.ProcessEnv;

  beforeAll(async () => {
    mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    env = { ...config, EVALUATION_MONGODB_URI: mongo.getUri(database) };
  }, 60_000);

  afterAll(async () => {
    await mongo?.stop();
  });

  it('seeds, verifies, reruns, re-arms the lock and restores only fixture records', async () => {
    const client = await createConnection(mongo.getUri(database)).asPromise();
    try {
      const collection = (name: string) => client.collection(name);
      const users = collection('users');
      const flights = collection('flights');
      const rooms = collection('hotel_rooms');
      const itineraries = collection('itineraries');
      await users.insertOne({
        _id: fixtureId('unrelated'),
        email: 'unrelated@example.test',
      });
      await runEvaluation('seed', args, env);
      await runEvaluation('verify', args, env);
      expect(await users.countDocuments()).toBe(25);
      expect(await flights.findOne({ _id: fixtureId('F3') })).toMatchObject({
        cabins: [{ totalSeats: 1, bookedSeats: 0, currency: 'EGP' }],
      });
      expect(await flights.findOne({ _id: fixtureId('F10') })).toMatchObject({
        departureAirport: 'DXB',
        departureLocalDate: '2031-05-25',
        departureTime: new Date('2031-05-25T05:00:00Z'),
      });
      expect(await flights.findOne({ _id: fixtureId('F1') })).toMatchObject({
        arrivalAirport: 'LXR',
      });
      expect(await rooms.findOne({ _id: fixtureId('R5') })).toMatchObject({
        blockedPeriods: [{ startDate: '2031-05-25', endDate: '2031-05-28' }],
      });
      expect(await itineraries.findOne({ _id: fixtureId('I5') })).toMatchObject(
        {
          ownerId: fixtureId('U1'),
          visibility: 'Private',
        },
      );
      expect(
        await collection('blog_posts').findOne({ _id: fixtureId('P14') }),
      ).toMatchObject({
        tags: ['luxor'],
        likeCount: 10,
      });

      await runEvaluation('prepare-lock', args, env);
      expect(await users.findOne({ _id: fixtureId('U4') })).toMatchObject({
        failedLoginAttempts: 5,
      });
      const sessions = collection('authsessions');
      const now = Date.now();
      await sessions.insertMany([
        {
          _id: fixtureId('session:U2'),
          userId: fixtureId('U2'),
          refreshTokenHash: 'test-u2',
          lastActivityAt: new Date(now),
          expiresAt: new Date(now + 3600_000),
        },
        {
          _id: fixtureId('session:U1'),
          userId: fixtureId('U1'),
          refreshTokenHash: 'test-u1',
          lastActivityAt: new Date(now),
          expiresAt: new Date(now + 3600_000),
        },
      ]);
      await expect(
        runEvaluation(
          'prepare-inactive',
          [...args, `--session-id=${fixtureId('session:U1')}`],
          env,
        ),
      ).rejects.toThrow('No active session matched');
      await runEvaluation(
        'prepare-inactive',
        [...args, `--session-id=${fixtureId('session:U2')}`],
        env,
      );
      const inactive = await sessions.findOne({ _id: fixtureId('session:U2') });
      expect(inactive?.lastActivityAt.getTime()).toBeLessThan(
        now - 30 * 60_000,
      );
      await users.updateOne(
        { _id: fixtureId('U1') },
        { $set: { preferredCurrency: 'USD' } },
      );
      await runEvaluation('seed', args, env);
      expect(await users.countDocuments()).toBe(25);
      expect(await users.findOne({ _id: fixtureId('U1') })).toMatchObject({
        preferredCurrency: 'USD',
      });

      await collection('flight_bookings').insertOne({
        flightId: fixtureId('F3'),
      });
      await expect(
        runEvaluation('reset', [...args, '--confirm'], env),
      ).rejects.toThrow('bookings refer');
      await collection('flight_bookings').deleteOne({
        flightId: fixtureId('F3'),
      });
      await runEvaluation('reset', [...args, '--confirm'], env);
      expect(await users.findOne({ _id: fixtureId('U1') })).toMatchObject({
        preferredCurrency: 'EGP',
      });
      expect(await users.findOne({ _id: fixtureId('U4') })).toMatchObject({
        failedLoginAttempts: 0,
      });
      expect(await sessions.countDocuments()).toBe(0);
      expect(
        await users.findOne({ _id: fixtureId('unrelated') }),
      ).toMatchObject({ email: 'unrelated@example.test' });
      await runEvaluation('verify', args, env);
    } finally {
      await client.close();
    }
  }, 60_000);
});

describe('workbook fixture plan with the required reference keys', () => {
  it('plans the exact Cairo–Luxor outbound fare, the independent 60-day clone, and the 4,500 EGP budget', () => {
    const zones = new Map([
      ['CAI', 'Africa/Cairo'],
      ['LXR', 'Africa/Cairo'],
      ['DXB', 'Asia/Dubai'],
    ]);
    const cities = new Map([
      ['cairo', 'EG'],
      ['luxor', 'EG'],
    ]);
    const entries = buildFixtures(
      evaluationDate('2031-05-20'),
      zones,
      cities,
      'test hash',
    );
    const get = (key: string) =>
      entries.find((entry) => entry.key === key)!.values;
    expect(get('F1')).toMatchObject({
      departureAirport: 'CAI',
      arrivalAirport: 'LXR',
      departureLocalDate: '2031-05-25',
      cabins: [
        {
          type: 'Economy',
          price: 100_000,
          totalSeats: 20,
          maxBaggageWeightKg: 23,
        },
        { type: 'Business', price: 200_000 },
      ],
    });
    expect(get('I3')).toMatchObject({ numberOfDays: 60, visibility: 'Public' });
    expect(get('I3c')).toMatchObject({
      numberOfDays: 60,
      ownerId: fixtureId('U2'),
      visibility: 'Private',
      attribution: { sourceItineraryId: fixtureId('I3') },
    });
    expect(get('I3c').days).not.toEqual(get('I3').days);
    type BudgetInputs = Parameters<BudgetCalculatorService['summarize']>;
    const { startDate, days, transportCosts } = get('I4') as unknown as {
      startDate: BudgetInputs[0];
      days: BudgetInputs[1];
      transportCosts: BudgetInputs[2];
    };
    expect(
      new BudgetCalculatorService().summarize(startDate, days, transportCosts)
        .byCurrency,
    ).toMatchObject([{ currency: 'EGP', total: '4500.00' }]);
  });
});

describe('daily showcase flight schedule', () => {
  it('covers each distinct airport pair with two carriers on every day and varies fares and cabins', async () => {
    const { airports } = await loadReferenceDatasets();
    const start = evaluationDate('2026-12-14');
    const schedule = showcaseFlights(start, airports);
    const pairs = new Map<string, Set<string>>();
    const fares = new Set<number>();
    const numbers = new Set<string>();
    for (const { values } of schedule) {
      const route = `${values.departureLocalDate}:${values.departureAirport}:${values.arrivalAirport}`;
      if (!pairs.has(route)) pairs.set(route, new Set());
      pairs.get(route)!.add(String(values.airlineId));
      const flight = `${values.departureLocalDate}:${values.airlineId}:${values.flightNumber}`;
      expect(numbers.has(flight)).toBe(false);
      numbers.add(flight);
      const [economy, business] = values.cabins as {
        price: number;
        type: string;
      }[];
      expect(economy.type).toBe('Economy');
      expect(business.price).toBeGreaterThan(economy.price);
      expect(economy.price).toBeGreaterThan(200_000);
      fares.add(economy.price);
      expect(Number(values.arrivalTime)).toBeGreaterThan(
        Number(values.departureTime),
      );
    }
    for (let offset = 0; offset < 28; offset++) {
      const date = start.plus({ days: offset }).toISODate();
      for (const from of airports)
        for (const to of airports) {
          if (from.iata_code !== to.iata_code) {
            expect(
              pairs.get(`${date}:${from.iata_code}:${to.iata_code}`)?.size,
            ).toBe(2);
          }
        }
    }
    expect(schedule).toHaveLength(
      28 * airports.length * (airports.length - 1) * 2,
    );
    expect(fares.size).toBeGreaterThan(100);
  });
});
