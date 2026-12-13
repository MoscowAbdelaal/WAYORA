import { stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Connection, Model, Types } from 'mongoose';
import {
  hashPassword,
  verifyPassword,
} from '../../../modules/auth/password-hasher';
import {
  loadReferenceDatasets,
  seedReferenceData,
} from '../reference-data.seeder';
import { SeedModule } from '../seed.module';
import { deterministicId } from '../demo-data.seeder';
import { Airline } from '../../../modules/airlines/schemas/airline.schema';
import {
  accounts,
  buildFixtures,
  evaluationDate,
  fixtureEmail,
  fixtureId,
} from './fixtures';

import { evaluationHistory, evaluationReviews } from './history';
import {
  addEstimatedItineraryCosts,
  itineraryCostBackfill,
} from './itinerary-costs';

import { showcaseFixtures, showcaseHotels } from './showcase';

type Mode = 'seed' | 'verify' | 'reset' | 'prepare-lock' | 'prepare-inactive';

export function readTarget(
  mode: string,
  args: string[],
  env: NodeJS.ProcessEnv,
) {
  if (
    !['seed', 'verify', 'reset', 'prepare-lock', 'prepare-inactive'].includes(
      mode,
    )
  ) {
    throw new Error(
      'Use seed, verify, reset, prepare-lock or prepare-inactive',
    );
  }
  const readOption = (name: string) => {
    const options = args.filter((arg) => arg.startsWith(`--${name}=`));
    if (options.length > 1) throw new Error(`Specify --${name} once`);
    return options[0]?.slice(name.length + 3);
  };
  const atlas = args.includes('--atlas');
  const database = readOption('database');
  const date = evaluationDate(readOption('date') ?? '');
  if (
    !database ||
    !/^[-\w]+$/.test(database) ||
    (!atlas && !/^wayora[_-]evaluation(?:[_-]|$)/i.test(database))
  ) {
    throw new Error(
      'Provide an explicit --database name. Local names must begin with wayora_evaluation or wayora-evaluation.',
    );
  }
  const uri = env.EVALUATION_MONGODB_URI?.trim();
  if (!uri)
    throw new Error(
      'Set EVALUATION_MONGODB_URI for the intended seed database',
    );
  let parsed: URL;
  try {
    parsed = new URL(uri);
  } catch {
    throw new Error('EVALUATION_MONGODB_URI is invalid');
  }
  if (atlas) {
    if (mode !== 'seed' && mode !== 'verify')
      throw new Error('Atlas supports only seed and verify');
    if (mode === 'seed' && !args.includes('--confirm'))
      throw new Error('Atlas seed requires --confirm');
    if (
      parsed.protocol !== 'mongodb+srv:' ||
      !parsed.hostname.endsWith('.mongodb.net') ||
      parsed.pathname !== `/${database}` ||
      ['admin', 'local', 'config'].includes(database)
    ) {
      throw new Error(
        'Atlas requires a mongodb+srv URI with the exact application database in its path',
      );
    }
  } else {
    if (
      parsed.protocol !== 'mongodb:' ||
      !['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname)
    ) {
      throw new Error(
        'Use a loopback MongoDB target or explicitly select --atlas',
      );
    }
    if (
      parsed.pathname !== '/' &&
      parsed.pathname !== '' &&
      parsed.pathname !== `/${database}`
    ) {
      throw new Error('MongoDB URI database does not match --database');
    }
  }
  if (env.PLATFORM_CURRENCY !== 'EGP')
    throw new Error('Set PLATFORM_CURRENCY=EGP for evaluation');
  if (
    [
      env.STRIPE_SECRET_KEY,
      env.STRIPE_PUBLISHABLE_KEY,
      env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY,
    ].some((key) => /^(sk|pk|rk)_live_/i.test(key?.trim() ?? ''))
  ) {
    throw new Error(
      'Evaluation scripts cannot run with live Stripe credentials',
    );
  }
  if (mode === 'reset' && !args.includes('--confirm'))
    throw new Error('Reset requires --confirm');
  const password = env.EVALUATION_PASSCODE;
  if (
    !password ||
    password.length < 8 ||
    !/[a-z]/i.test(password) ||
    !/\d/.test(password)
  ) {
    throw new Error(
      'EVALUATION_PASSCODE requires at least eight characters, including a letter and a digit',
    );
  }
  parsed.pathname = `/${database}`;
  if (!atlas) parsed.searchParams.set('directConnection', 'true');
  const showcase = args.includes('--showcase');
  if (!atlas && showcase !== database.endsWith('_showcase')) {
    throw new Error(
      'Use --showcase only with a database whose name ends in _showcase',
    );
  }
  const sessionId = readOption('session-id');
  if (
    mode === 'prepare-inactive' &&
    (!sessionId || !/^[a-f0-9]{24}$/i.test(sessionId))
  ) {
    throw new Error(
      'Provide U2’s MongoDB session document ID using --session-id',
    );
  }
  return {
    sessionId,
    atlas,
    showcase,
    mode: mode as Mode,
    database,
    uri: parsed.toString(),
    date,
    password,
    referenceDir: readOption('reference-dir'),
  };
}

export async function runEvaluation(
  mode: string,
  args: string[],
  env: NodeJS.ProcessEnv = process.env,
) {
  const target = readTarget(mode, args, env);
  const reference = await loadReferenceDatasets(
    target.referenceDir ? resolve(target.referenceDir) : undefined,
  );
  const zones = new Map(
    reference.airports.map((airport) => [airport.iata_code, airport.time_zone]),
  );
  const cities = new Map(
    reference.cities.map((city) => [city.city_id, city.country_code]),
  );
  const passwordHash = await hashPassword(target.password);
  const fixtures = buildFixtures(target.date, zones, cities, passwordHash);
  fixtures.push(...evaluationHistory(target.date, zones.has('LXR')));
  if (target.showcase)
    fixtures.push(
      ...showcaseFixtures(target.date, reference.airports, passwordHash),
    );
  addEstimatedItineraryCosts(fixtures);
  const photoRoot = resolve(
    __dirname,
    '../../../../../frontend/public/seed/evaluation',
  );
  const albums = [
    ['H1', 'courtyard-cairo'],
    ['H2', 'lantern-cairo'],
    ['H4', 'west-bank-luxor'],
    ...showcaseHotels.map(([id, , slug]) => [id, slug]),
  ];
  const addImages = async (
    id: string,
    owner: string,
    entityType: string,
    names: string[],
  ) => {
    const images = await Promise.all(
      names.map(async (name) => ({
        name,
        file: await stat(resolve(photoRoot, name)).catch(() => undefined),
      })),
    );
    if (images.some(({ file }) => !file?.isFile())) return [];
    return images.map(({ name, file }, slot) => {
      const key = `${id}:photo:${slot}`;
      const url = '/seed/evaluation/' + name;
      fixtures.push({
        model: 'MediaAsset',
        key,
        values: {
          entityType,
          entityId: fixtureId(id).toString(),
          ownerId: fixtureId(owner).toString(),
          storageName: `${fixtureId(key)}.jpg`,
          mimeType: 'image/jpeg',
          size: file!.size,
          slot,
          status: 'ready',
          url,
        },
      });
      return { assetId: fixtureId(key).toString(), url };
    });
  };
  for (const [id, slug] of albums) {
    const hotel = fixtures.find((fixture) => fixture.key === id);
    if (!hotel) continue;
    const photos = await addImages(
      id,
      'A1',
      'hotel',
      ['exterior', 'room', 'breakfast'].map((view) => `${slug}/${view}.jpg`),
    );
    if (photos.length) hotel.values.photos = photos;
  }
  for (const [id, names] of [
    ['P1', ['courtyard-cairo/breakfast.jpg']],
    ['P2', ['courtyard-cairo/exterior.jpg', 'west-bank-luxor/exterior.jpg']],
  ] as const) {
    const post = fixtures.find((fixture) => fixture.key === id)!;
    const images = await addImages(id, 'U1', 'blog-post', [...names]);
    if (images.length) post.values.images = images;
  }
  const airlineLogos = new Map<string, { assetId: string; url: string }>();
  for (const [id, filename] of [
    ['AL1', 'papyrus-air.jpg'],
    ['AL2', 'meridian-wings.jpg'],
    ['AL4', 'delta-dunes-air.jpg'],
  ]) {
    const [logo] = await addImages(id, 'A1', 'airline-logo', [filename]);
    if (!logo) continue;
    airlineLogos.set(id, logo);
    fixtures.find((fixture) => fixture.key === id)!.values.logo = logo;
  }
  if (fixtures.some((fixture) => fixture.key === 'I2')) {
    await addImages('I2:activity:0', 'U1', 'itinerary-activity', [
      'courtyard-cairo/breakfast.jpg',
    ]);
    await addImages('I2:activity:2', 'U1', 'itinerary-activity', [
      'west-bank-luxor/exterior.jpg',
    ]);
  }
  const app = await NestFactory.createApplicationContext(
    SeedModule.forSeedDatabase(target.uri),
    {
      logger: false,
      abortOnError: false,
    },
  );
  try {
    const connection = app.get<Connection>(getConnectionToken());
    if (connection.name !== target.database)
      throw new Error('Connected database differs from --database');
    const get = <T>(name: string) => app.get<Model<T>>(getModelToken(name));
    const ledger = connection.collection<{ _id: string; date: string }>(
      'evaluation_seed_runs',
    );
    const runDate = target.date.toISODate()!;
    const existing = await ledger.findOne({ _id: 'sp1' });
    if (existing && existing.date !== runDate) {
      throw new Error(
        'This database has a different evaluation date. Use its original date or a new local database.',
      );
    }

    if (target.mode === 'prepare-lock') {
      if (!existing)
        throw new Error('Run seed before preparing the login lock');
      const result = await get('User').updateOne(
        { _id: fixtureId('U4'), email: fixtureEmail('U4') },
        {
          $set: {
            failedLoginAttempts: 5,
            lockUntil: new Date(Date.now() + 15 * 60_000),
          },
        },
      );
      if (!result.matchedCount) throw new Error('U4 seed account is missing');
      console.log('U4 login lock applied for 15 minutes.');
      return;
    }

    if (target.mode === 'prepare-inactive') {
      if (!existing)
        throw new Error('Run seed before preparing the inactive session');
      const now = Date.now();
      const result = await get('AuthSession').updateOne(
        {
          _id: new Types.ObjectId(target.sessionId!),
          userId: fixtureId('U2'),
          revokedAt: null,
          expiresAt: { $gt: new Date(now) },
        },
        { $set: { lastActivityAt: new Date(now - 31 * 60_000) } },
      );
      if (!result.matchedCount)
        throw new Error('No active session matched that ID for U2');
      console.log('The selected U2 session has been inactive for 31 minutes.');
      return;
    }

    if (target.mode === 'verify') {
      if (!existing)
        throw new Error('No evaluation seed exists in this database');
      const missing: string[] = [];
      const fixturesByModel = new Map<string, (typeof fixtures)[number][]>();
      for (const fixture of fixtures) {
        const group = fixturesByModel.get(fixture.model) ?? [];
        group.push(fixture);
        fixturesByModel.set(fixture.model, group);
      }
      for (const [modelName, group] of fixturesByModel) {
        const existingIds = await get(modelName).distinct('_id', {
          _id: { $in: group.map(({ key }) => fixtureId(key)) },
        });
        const existingSet = new Set(existingIds.map(String));
        for (const fixture of group) {
          if (!existingSet.has(fixtureId(fixture.key).toString()))
            missing.push(fixture.key);
        }
      }
      for (const [key, , role, provider] of accounts) {
        const account = await get<{
          passwordHash: string;
          role: string;
          assignedProviderId: string | null;
        }>('User')
          .findOne({ _id: fixtureId(key), email: fixtureEmail(key) })
          .select('+passwordHash')
          .lean();
        if (
          !account ||
          account.role !== role ||
          String(account.assignedProviderId) !==
            String(provider ? fixtureId(provider) : null) ||
          !(await verifyPassword(target.password, account.passwordHash))
        )
          missing.push(`${key} account settings`);
      }
      if (missing.length)
        throw new Error(
          `Missing or mismatched fixtures: ${missing.join(', ')}`,
        );
      console.log(
        `Verified presence of ${fixtures.length} implemented documents and account access data.`,
      );
    } else {
      if (target.mode === 'reset' && !existing)
        throw new Error('Run seed before resetting this database');
      for (const model of new Set(fixtures.map((fixture) => fixture.model)))
        await get(model).init();
      await connection.createCollection('evaluation_seed_runs');
      if (target.mode === 'seed') {
        await seedReferenceData(
          {
            countries: get('Country'),
            cities: get('City'),
            airports: get('Airport'),
            attractions: get('Attraction'),
          },
          reference,
          { preserveExisting: target.atlas },
        );
      }
      await connection.transaction(async (session) => {
        const marker = await ledger.findOne({ _id: 'sp1' }, { session });
        if (marker && marker.date !== runDate)
          throw new Error('Evaluation date changed during the run');
        if (target.mode === 'reset') {
          const ids = (model: string) =>
            fixtures
              .filter((fixture) => fixture.model === model)
              .map((fixture) => fixtureId(fixture.key));
          const flights = ids('Flight');
          if (
            (await get('FlightBooking')
              .exists({
                _id: { $nin: ids('FlightBooking') },
                $or: [
                  { flightId: { $in: flights } },
                  { returnFlightId: { $in: flights } },
                ],
              })
              .session(session)) ||
            (await get('HotelReservation')
              .exists({
                hotelId: { $in: ids('Hotel') },
                _id: { $nin: ids('HotelReservation') },
              })
              .session(session))
          ) {
            throw new Error(
              'Reset stopped because bookings refer to these fixtures; restoring inventory requires a booking-aware workflow',
            );
          }
          await get('AuthSession')
            .deleteMany({ userId: { $in: ids('User') } })
            .session(session);
        }
        if (target.mode === 'seed') {
          for (const modelName of new Set(fixtures.map(({ model }) => model))) {
            const model = get(modelName);
            const group = fixtures.filter(({ model }) => model === modelName);
            const existingIds = await model
              .find({ _id: { $in: group.map(({ key }) => fixtureId(key)) } })
              .select('_id')
              .lean()
              .session(session);
            if (!marker && existingIds.length)
              throw new Error(`Existing fixture ID collision in ${modelName}`);
            const seen = new Set(existingIds.map(({ _id }) => String(_id)));
            const missing = group.filter(
              ({ key }) => !seen.has(String(fixtureId(key))),
            );
            if (missing.length) {
              await model.insertMany(
                missing.map(({ key, values }) => ({
                  _id: fixtureId(key),
                  ...values,
                })),
                { ordered: true, session },
              );
            }
          }
        }
        if (target.mode === 'reset') {
          for (const fixture of fixtures) {
            const model = get(fixture.model);
            const _id = fixtureId(fixture.key);
            const document = new model({ _id, ...fixture.values });
            await document.validate();
            await model.replaceOne({ _id }, document.toObject(), {
              upsert: true,
              session,
            });
          }
        }
        for (const fixture of fixtures) {
          const field =
            fixture.model === 'Hotel'
              ? 'photos'
              : fixture.model === 'BlogPost'
                ? 'images'
                : null;
          if (!field || !fixture.values[field]) continue;
          await get(fixture.model).updateOne(
            { _id: fixtureId(fixture.key), [`${field}.0`]: { $exists: false } },
            { $set: { [field]: fixture.values[field] } },
            { session },
          );
        }
        for (const [id, logo] of airlineLogos) {
          await get('Airline').updateOne(
            { _id: fixtureId(id), 'logo.url': '/seed/wayora-placeholder.svg' },
            { $set: { logo } },
            { session },
          );
        }
        if (target.mode === 'seed' && marker && target.showcase) {
          for (const code of ['MS', 'EK', 'BA', 'LH', 'AF', 'NH', 'SV', 'AA']) {
            const name = `airline-${code.toLowerCase()}.jpg`;
            const file = await stat(resolve(photoRoot, name)).catch(
              () => undefined,
            );
            if (!file?.isFile()) continue;
            const legacy = await get<Airline>('Airline')
              .findOne({
                _id: deterministicId('airline', code),
                'logo.url': '/seed/wayora-placeholder.svg',
              })
              .select('logo')
              .lean()
              .session(session);
            if (
              !legacy?.logo?.assetId ||
              !Types.ObjectId.isValid(legacy.logo.assetId)
            )
              continue;
            const url = `/seed/evaluation/${name}`;
            await get('Airline').updateOne(
              { _id: legacy._id },
              { $set: { 'logo.url': url } },
              { session },
            );
            await get('MediaAsset').updateOne(
              {
                _id: new Types.ObjectId(legacy.logo.assetId),
                entityId: legacy._id.toString(),
              },
              { $set: { url, mimeType: 'image/jpeg', size: file.size } },
              { session },
            );
          }
        }
        if (target.mode === 'seed' && marker) {
          const costs = itineraryCostBackfill(fixtures);
          if (costs.length)
            await get('Itinerary').bulkWrite(costs, { session });
        }
        if (target.showcase && target.mode === 'seed') {
          // Enrich legacy showcase flights without replacing identifiers or booked inventory.
          const oldFlights = fixtures
            .filter(
              ({ model, key }) =>
                model === 'Flight' &&
                /^DEMO:[A-Z]{3}:[A-Z]{3}:AL[12](?::return)?$/.test(key),
            )
            .map((flight) => ({
              updateOne: {
                filter: {
                  _id: fixtureId(flight.key),
                  status: 'Scheduled',
                  'cabins.1': { $exists: false },
                  cabins: {
                    $not: {
                      $elemMatch: {
                        $or: [
                          { bookedSeats: { $gt: 0 } },
                          { heldSeats: { $gt: 0 } },
                        ],
                      },
                    },
                  },
                },
                update: {
                  $set: {
                    departureTime: flight.values.departureTime,
                    arrivalTime: flight.values.arrivalTime,
                    cabins: flight.values.cabins,
                  },
                },
              },
            }));
          if (oldFlights.length)
            await get('Flight').bulkWrite(oldFlights, { session });
        }
        if (target.showcase) {
          for (const [index, [id]] of showcaseHotels.entries()) {
            await get('Hotel').updateOne(
              { _id: fixtureId(id), reviewCount: 0 },
              {
                $set: { reviewCount: 1, averageRating: index === 0 ? 5 : 4 },
              },
              { session },
            );
          }
        }
        const ratings = evaluationReviews.map(([rating]) => rating);
        await get('Hotel').updateOne(
          { _id: fixtureId('H1'), reviewCount: 0 },
          {
            $set: {
              reviewCount: ratings.length,
              averageRating:
                ratings.reduce((sum, rating) => sum + rating, 0) /
                ratings.length,
            },
          },
          { session },
        );
        await ledger.updateOne(
          { _id: 'sp1' },
          { $setOnInsert: { date: runDate } },
          { upsert: true, session },
        );
      });
      console.log(
        `${target.mode === 'reset' ? 'Restored' : 'Seeded'} ${fixtures.length} evaluation documents in ${target.database}.`,
      );
    }
    const missingReferences = ['CAI', 'LXR', 'DXB'].filter(
      (code) => !zones.has(code),
    );
    if (!cities.has('luxor')) missingReferences.push('luxor');
    if (missingReferences.length)
      console.log(
        `Blocked on official references: ${missingReferences.join(', ')}.`,
      );
    console.log(
      'Catalog and historical fixture verification is separate from Stripe, FX, and the live evaluation checklist.',
    );
  } finally {
    await app.close();
  }
}

if (require.main === module) {
  ConfigModule.forRoot({ envFilePath: ['.env.local', '.env'] });
  runEvaluation(process.argv[2], process.argv.slice(3)).catch(
    (error: unknown) => {
      // Driver and transport errors can embed connection options or secret material.
      console.error(
        error instanceof Error && !/Mongo|ValidationError/.test(error.name)
          ? error.message
          : 'Database or schema operation failed; check the local test output.',
      );
      process.exitCode = 1;
    },
  );
}
