import { setTimeout } from 'node:timers/promises';
import { ConfigModule } from '@nestjs/config';
import { createConnection, Types } from 'mongoose';
import Stripe from 'stripe';
import { accounts, fixtureEmail, fixtureId } from './fixtures';
import { readTarget } from './evaluation-seed';

type Flight = { type: 'flight'; flight: string };
type Hotel = { type: 'hotel'; room: string; start: number; end: number };
type Scenario = (Flight | Hotel) & {
  id: string;
  owner: string;
  outcome: 'confirmed' | 'cancelled' | 'expired';
};

const scenarios: Scenario[] = [
  { id: 'FB7', owner: 'U2', type: 'flight', flight: 'F8', outcome: 'expired' },
  {
    id: 'HB3',
    owner: 'U2',
    type: 'hotel',
    room: 'R2',
    start: 11,
    end: 12,
    outcome: 'expired',
  },
  {
    id: 'FB1',
    owner: 'U1',
    type: 'flight',
    flight: 'F4',
    outcome: 'confirmed',
  },
  {
    id: 'FB3',
    owner: 'U2',
    type: 'flight',
    flight: 'F4',
    outcome: 'confirmed',
  },
  {
    id: 'FB4',
    owner: 'U6',
    type: 'flight',
    flight: 'F9',
    outcome: 'confirmed',
  },
  {
    id: 'FB5',
    owner: 'U2',
    type: 'flight',
    flight: 'F5',
    outcome: 'confirmed',
  },
  {
    id: 'HB2',
    owner: 'U1',
    type: 'hotel',
    room: 'R1',
    start: 20,
    end: 22,
    outcome: 'confirmed',
  },
  {
    id: 'HB4',
    owner: 'U2',
    type: 'hotel',
    room: 'R8',
    start: 5,
    end: 6,
    outcome: 'confirmed',
  },
  {
    id: 'HB5',
    owner: 'U2',
    type: 'hotel',
    room: 'R4',
    start: 6,
    end: 7,
    outcome: 'confirmed',
  },
  {
    id: 'FB2',
    owner: 'U1',
    type: 'flight',
    flight: 'F4',
    outcome: 'cancelled',
  },
  {
    id: 'HB6',
    owner: 'U1',
    type: 'hotel',
    room: 'R3',
    start: 9,
    end: 10,
    outcome: 'cancelled',
  },
];

async function main() {
  ConfigModule.forRoot({ envFilePath: ['.env.local', '.env'] });
  process.env.EVALUATION_PASSCODE ||= process.env.SEED_DEV_PASSWORD;
  const args = process.argv.slice(2);
  const target = readTarget('verify', args, process.env);
  const api = new URL(
    args.find((arg) => arg.startsWith('--api='))?.slice(6) ??
      'http://127.0.0.1:4102',
  );
  if (
    api.protocol !== 'http:' ||
    !['127.0.0.1', 'localhost'].includes(api.hostname) ||
    api.username ||
    api.password
  )
    throw new Error('Use a local evaluation API URL');
  const key = process.env.STRIPE_SECRET_KEY?.trim() ?? '';
  if (!key.startsWith('sk_test_'))
    throw new Error('A Stripe test secret key is required');
  const stripe = new Stripe(key, { maxNetworkRetries: 1, timeout: 12_000 });
  const balance = await stripe.balance.retrieve();
  if (balance.livemode)
    throw new Error('Stripe returned a live account balance');

  const db = await createConnection(target.uri, {
    serverSelectionTimeoutMS: 5000,
  }).asPromise();
  try {
    const run = await db
      .collection('evaluation_seed_runs')
      .findOne({ _id: 'sp1' } as never);
    if (run?.date !== target.date.toISODate())
      throw new Error('The evaluation DB is missing the requested seed date');
    const cookies = new Map<string, string>();
    async function request(
      path: string,
      body?: object,
      cookie?: string,
      idempotencyKey?: string,
    ) {
      const response = await fetch(new URL('/api' + path, api), {
        method: body ? 'POST' : 'GET',
        redirect: 'error',
        signal: AbortSignal.timeout(35_000),
        headers: {
          ...(body ? { 'Content-Type': 'application/json' } : {}),
          ...(cookie ? { Cookie: cookie } : {}),
          ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        const message =
          typeof payload.message === 'string' ? payload.message : '';
        throw new Error(
          `${path.split('/').slice(0, 3).join('/')} returned ${response.status} ${message}`,
        );
      }
      return {
        data: await response.json(),
        cookies: response.headers.getSetCookie(),
      };
    }
    async function login(owner: string) {
      const existing = cookies.get(owner);
      if (existing) return existing;
      const result = await request('/auth/login', {
        email: fixtureEmail(owner),
        password: target.password,
      });
      if (result.data.id !== fixtureId(owner).toString())
        throw new Error('API did not return the expected fixture user');
      const cookie = result.cookies
        .map((value) => value.split(';')[0])
        .join('; ');
      if (!cookie) throw new Error('API did not issue authentication cookies');
      cookies.set(owner, cookie);
      return cookie;
    }

    if (args.includes('--hold-f5')) {
      const cookie = await login('U7');
      const existingHold = await db.collection('flight_bookings').findOne({
        userId: fixtureId('U7'),
        flightId: fixtureId('F5'),
        status: 'Pending Payment',
        holdExpiresAt: { $gt: new Date() },
      });
      if (existingHold) {
        console.log(
          `HOLD-F5 already active until ${existingHold.holdExpiresAt.toISOString()}`,
        );
        return;
      }
      const { data: hold } = await request(
        '/flight-bookings',
        {
          flightId: fixtureId('F5').toString(),
          cabinId: fixtureId('F5:Economy').toString(),
          passengers: [
            {
              firstName: 'Farah',
              lastName: 'Adel',
              email: fixtureEmail('U7'),
              dateOfBirth: '1995-03-12',
              passportOrIdNumber: 'TESTSP1U7',
            },
          ],
        },
        cookie,
        `sp1-f5-hold-${Date.now()}`,
      );
      if (
        !(await db.collection('flight_bookings').findOne({
          _id: new Types.ObjectId(hold.id),
          userId: fixtureId('U7'),
        }))
      ) {
        throw new Error('HOLD-F5 was not found in the target database');
      }
      console.log(`HOLD-F5 is active until ${hold.holdExpiresAt}`);
      return;
    }
    if (args.includes('--verify-fx')) {
      const cookie = await login('U1');
      const { data } = await request(
        `/itineraries/${fixtureId('I5')}/budget-summary/converted`,
        undefined,
        cookie,
      );
      const fx = data.conversion;
      if (
        fx?.targetCurrency !== 'EGP' ||
        !fx?.rateDate ||
        !fx.appliedRates?.some(
          (rate: { sourceCurrency: string; targetCurrency: string }) =>
            rate.sourceCurrency === 'USD' && rate.targetCurrency === 'EGP',
        )
      ) {
        throw new Error('FX result did not include a dated USD-to-EGP quote');
      }
      console.log(
        `FX1: USD/EGP rate date ${fx.rateDate}; cached=${fx.cached}; fallback=${fx.fallbackReason ?? 'none'}`,
      );
      return;
    }

    const expired: {
      scenario: Scenario;
      bookingId: Types.ObjectId;
      intentId: string;
    }[] = [];
    const webhookSmoke = args.includes('--webhook-smoke');
    if (webhookSmoke && !target.showcase)
      throw new Error(
        'Webhook rehearsal belongs in the isolated showcase profile',
      );
    const runScenarios: Scenario[] = webhookSmoke
      ? [
          {
            id: 'WEBHOOK-SMOKE',
            owner: 'U7',
            type: 'flight',
            flight: 'F7',
            outcome: 'confirmed',
          },
        ]
      : scenarios;
    for (const scenario of runScenarios) {
      const cookie = await login(scenario.owner);
      const ownerName = accounts
        .find(([id]) => id === scenario.owner)![1]
        .split(' ');
      const path =
        scenario.type === 'flight' ? '/flight-bookings' : '/hotel-bookings';
      const bookings = db.collection(
        scenario.type === 'flight' ? 'flight_bookings' : 'hotel_reservations',
      );
      const date = (offset: number) =>
        target.date.plus({ days: offset }).toISODate()!;
      const payload =
        scenario.type === 'flight'
          ? {
              flightId: fixtureId(scenario.flight).toString(),
              cabinId: fixtureId(`${scenario.flight}:Economy`).toString(),
              passengers: [
                {
                  firstName: ownerName[0],
                  lastName: ownerName.slice(1).join(' '),
                  email: fixtureEmail(scenario.owner),
                  dateOfBirth: '1995-03-12',
                  passportOrIdNumber: `TESTSP1${scenario.owner}`,
                },
              ],
            }
          : {
              hotelId: fixtureId('H1').toString(),
              checkIn: date(scenario.start),
              checkOut: date(scenario.end),
              rooms: [
                {
                  roomId: fixtureId(scenario.room).toString(),
                  adults: 1,
                  children: [],
                },
              ],
            };
      const { data: hold } = await request(
        path,
        payload,
        cookie,
        `wayora-sp1:${target.database}:${date(0)}:${scenario.id}`.replaceAll(
          ':',
          scenario.type === 'hotel' ? '-' : ':',
        ),
      );
      const bookingId = new Types.ObjectId(hold.id);
      const record = await bookings.findOne({ _id: bookingId });
      if (
        !record ||
        String(record.userId) !== fixtureId(scenario.owner).toString()
      ) {
        throw new Error(
          'Authenticated API is not using the selected local evaluation database',
        );
      }
      let payment = await db.collection('payments').findOne({ bookingId });
      if (!payment) {
        const policyPath = `/bookings/${scenario.type}/${bookingId}`;
        const { data: policy } = await request(
          `${policyPath}/policies`,
          undefined,
          cookie,
        );
        await request(
          `${policyPath}/accept-policies`,
          { accepted: true, revision: policy.revision },
          cookie,
        );
        await request(
          '/payments',
          { bookingType: scenario.type, bookingId: bookingId.toString() },
          cookie,
        );
        payment = await db.collection('payments').findOne({ bookingId });
      }
      if (!payment?.stripePaymentId)
        throw new Error(`${scenario.id}: no Stripe PaymentIntent stored`);
      const intent = await stripe.paymentIntents.retrieve(
        payment.stripePaymentId,
      );
      if (
        intent.livemode ||
        intent.currency !== 'egp' ||
        intent.amount !== payment.amount
      )
        throw new Error('Unexpected Stripe mode, amount or currency');
      if (scenario.outcome === 'expired') {
        expired.push({ scenario, bookingId, intentId: intent.id });
        console.log(
          `${scenario.id}: real unpaid test intent; awaiting hold expiry`,
        );
        continue;
      }
      const paid =
        intent.status === 'succeeded'
          ? intent
          : await stripe.paymentIntents.confirm(
              intent.id,
              {
                payment_method: 'pm_card_visa',
              },
              { idempotencyKey: `wayora-eval-confirm:${intent.id}` },
            );
      if (paid.status !== 'succeeded' || paid.amount_received !== intent.amount)
        throw new Error(`${scenario.id}: Stripe test payment did not succeed`);
      if (webhookSmoke) {
        for (let attempt = 0; attempt < 45; attempt++) {
          if (
            (await bookings.findOne({ _id: bookingId }))?.status === 'Confirmed'
          )
            break;
          await setTimeout(1000);
        }
      } else {
        await request(`/payments/${payment._id}/verify`, {}, cookie);
      }
      const settled = await bookings.findOne({ _id: bookingId });
      if (scenario.outcome === 'cancelled') {
        if (settled?.status !== 'Cancelled')
          await request(`${path}/${bookingId}/cancel`, {}, cookie);
        let refundId: string | undefined;
        for (let attempt = 0; attempt < 90 && !refundId; attempt++) {
          const refund = await db.collection('refunds').findOne({ bookingId });
          refundId = refund?.stripeRefundId ?? undefined;
          if (!refundId) await setTimeout(1000);
        }
        if (!refundId)
          throw new Error(`${scenario.id}: refund is not reconciled yet`);
        const refund = await stripe.refunds.retrieve(refundId);
        if (refund.status !== 'succeeded' || refund.payment_intent !== paid.id)
          throw new Error(`${scenario.id}: Stripe refund did not succeed`);
        if (
          (await bookings.findOne({ _id: bookingId }))?.status !== 'Cancelled'
        )
          throw new Error(`${scenario.id}: booking was not cancelled`);
        console.log(
          `${scenario.id}: Cancelled; Stripe test refund succeeded (${refund.amount / 100} EGP)`,
        );
      } else {
        if (settled?.status !== 'Confirmed')
          throw new Error(`${scenario.id}: app did not confirm the booking`);
        console.log(
          `${scenario.id}: Confirmed; Stripe test payment succeeded (${paid.amount / 100} EGP)`,
        );
      }
    }
    for (const { scenario, bookingId, intentId } of expired) {
      const collection = db.collection(
        scenario.type === 'flight' ? 'flight_bookings' : 'hotel_reservations',
      );
      const booking = await collection.findOne({ _id: bookingId });
      const intent = await stripe.paymentIntents.retrieve(intentId);
      if (booking?.status === 'Expired' && intent.status === 'canceled') {
        console.log(`${scenario.id}: Expired; Stripe test intent cancelled`);
      } else {
        if (args.includes('--require-expired'))
          throw new Error(
            `${scenario.id}: hold or Stripe intent has not expired`,
          );
        console.log(
          `${scenario.id}: Pending expiry; rerun after the ten-minute hold and worker cycle`,
        );
      }
    }
  } finally {
    await db.close();
  }
}

main().catch((error: Error & { type?: string; code?: string }) => {
  console.error(
    error.type?.startsWith('Stripe')
      ? `Stripe failed: ${error.type} (${error.code ?? 'no code'})`
      : error.name === 'Error'
        ? error.message
        : error.name,
  );
  process.exitCode = 1;
});
