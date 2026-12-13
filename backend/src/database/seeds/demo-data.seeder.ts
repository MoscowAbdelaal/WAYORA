import { createHash } from 'node:crypto';
import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { Model, Types } from 'mongoose';
import { Airport } from '../../common/reference/airport.schema';
import { Attraction } from '../../common/reference/attraction.schema';
import { City } from '../../common/reference/city.schema';
import { Country } from '../../common/reference/country.schema';
import { Favourite, FavouriteType } from '../../itineraries/schemas/favourite.schema';
import { Itinerary } from '../../itineraries/schemas/itinerary.schema';
import { AdminAuditLog } from '../../modules/admin/schemas/admin-audit-log.schema';
import { Airline } from '../../modules/airlines/schemas/airline.schema';
import { AuthSession } from '../../modules/auth/schemas/auth-session.schema';
import { AccountStatus, User, UserRole } from '../../modules/auth/schemas/user.schema';
import { hashPassword, verifyPassword } from '../../modules/auth/password-hasher';
import { BlogComment } from '../../modules/blog/schemas/blog-comment.schema';
import { BlogLike } from '../../modules/blog/schemas/blog-like.schema';
import { BlogPost, BlogPostStatus } from '../../modules/blog/schemas/blog-post.schema';
import { FlightBooking, FlightBookingPassenger } from '../../modules/flight-bookings/schemas/flight-booking.schema';
import { FlightBookingCloseReason, FlightBookingStatus } from '../../modules/flight-bookings/flight-booking-status';
import { Flight } from '../../modules/flights/schemas/flight.schema';
import { FlightSeatAssignment } from '../../modules/flights/schemas/flight-seat-assignment.schema';
import { CabinType } from '../../modules/flights/cabin-type';
import { FlightStatus } from '../../modules/flights/flight-status';
import { TripType } from '../../modules/flights/round-trip';
import { HotelReservation } from '../../modules/hotel-bookings/schemas/hotel-reservation.schema';
import { HotelReservationStatus } from '../../modules/hotel-bookings/hotel-reservation-status';
import { HotelReview } from '../../modules/hotels/schemas/hotel-review.schema';
import { HotelRoom } from '../../modules/hotels/schemas/hotel-room.schema';
import { Hotel } from '../../modules/hotels/schemas/hotel.schema';
import { MediaAsset } from '../../modules/media/schemas/media-asset.schema';
import { MediaAssetStatus } from '../../modules/media/schemas/media-asset.schema';
import { MediaEntityType } from '../../modules/media/media.constants';
import { Notification } from '../../modules/notifications/schemas/notification.schema';
import { NotificationCategory, NotificationType } from '../../modules/notifications/notification.constants';
import { Payment } from '../../modules/payments/schemas/payment.schema';
import { PaymentStatus } from '../../modules/payments/schemas/payment.schema';
import { PolicyAcceptance } from '../../modules/payments/schemas/policy-acceptance.schema';
import { Refund } from '../../modules/payments/schemas/refund.schema';
import { PolicyBookingType } from '../../modules/payments/dto/booking-policies.dto';
import { RefundBookingType, RefundReason, RefundStatus } from '../../modules/payments/refund-status';
import { ContentReport } from '../../modules/reports/schemas/content-report.schema';
import { ReportStatus } from '../../modules/reports/schemas/content-report.schema';
import { ProviderStatus } from '../../common/provider-status';
import { TransportCost } from '../../itineraries/schemas/transport-cost.schema';
import { BUDGET_CATEGORIES } from '../../itineraries/schemas/budget-entry.schema';
import { DateTime } from 'luxon';

export interface DemoSeedModels {
  countries: Model<Country>;
  cities: Model<City>;
  airports: Model<Airport>;
  attractions: Model<Attraction>;
  users: Model<User>;
  authSessions: Model<AuthSession>;
  airlines: Model<Airline>;
  flights: Model<Flight>;
  flightSeatAssignments: Model<FlightSeatAssignment>;
  flightBookings: Model<FlightBooking>;
  hotels: Model<Hotel>;
  hotelRooms: Model<HotelRoom>;
  hotelReservations: Model<HotelReservation>;
  hotelReviews: Model<HotelReview>;
  payments: Model<Payment>;
  policyAcceptances: Model<PolicyAcceptance>;
  refunds: Model<Refund>;
  blogPosts: Model<BlogPost>;
  blogComments: Model<BlogComment>;
  blogLikes: Model<BlogLike>;
  itineraries: Model<Itinerary>;
  favourites: Model<Favourite>;
  notifications: Model<Notification>;
  reports: Model<ContentReport>;
  mediaAssets: Model<MediaAsset>;
  auditLogs: Model<AdminAuditLog>;
}

export interface DemoSeedOptions {
  password: string;
  currency: string;
}

export interface DemoSeedResult {
  inserted: Record<string, number>;
  counts: Record<string, number>;
}

export const SEED_ACCOUNT_SPECS = buildAccountSpecs();
export const MINIMUM_SEEDED_BOOKINGS = 2_000;
export const DEMO_REFERENCE_DATE = new Date('2026-12-01T12:00:00.000Z');
export const DEMO_LAST_SERVICE_DATE = '2027-12-31';
const DAYS_MS = 24 * 60 * 60 * 1000;
const DEMO_CITIES = ['cairo', 'dubai', 'london', 'new_york', 'paris', 'tokyo', 'riyadh', 'frankfurt'];
const DEMO_HOTEL_PHOTOS: Readonly<Record<string, readonly string[]>> = {
  cairo: [
    '/seed/evaluation/courtyard-cairo/exterior.jpg',
    '/seed/evaluation/courtyard-cairo/room.jpg',
    '/seed/evaluation/courtyard-cairo/breakfast.jpg',
  ],
  dubai: ['/seed/demo-hotels/dubai.jpg'],
  london: ['/seed/demo-hotels/london.jpg'],
  new_york: ['/seed/demo-hotels/new-york.jpg'],
  paris: ['/seed/demo-hotels/paris.jpg'],
  tokyo: ['/seed/demo-hotels/tokyo.jpg'],
  riyadh: ['/seed/demo-hotels/riyadh.jpg'],
  frankfurt: ['/seed/demo-hotels/frankfurt.jpg'],
};
const AIRLINE_FIXTURES = [
  ['EgyptAir', 'MS'], ['Emirates', 'EK'], ['British Airways', 'BA'], ['Lufthansa', 'LH'],
  ['Air France', 'AF'], ['All Nippon Airways', 'NH'], ['Saudia', 'SV'], ['American Airlines', 'AA'],
] as const;
const HOTEL_ADJECTIVES = ['Cedar', 'Harbour', 'Lantern', 'Orchard', 'Atlas', 'Garden', 'Juniper', 'Vista', 'Canopy', 'Olive'];
const HOTEL_NOUNS = ['House', 'Retreat', 'Lodge', 'Suites', 'Hotel'];
const AMENITY_SETS = [
  ['Wi-Fi', 'Breakfast', 'Air conditioning'],
  ['Wi-Fi', 'Airport shuttle', 'Restaurant'],
  ['Wi-Fi', 'Pool', 'Fitness centre'],
  ['Wi-Fi', 'Family rooms', '24-hour reception'],
];
/** Representative per-day planning estimates, not live travel quotes. */
const ITINERARY_DAILY_COSTS: Readonly<Record<string, readonly [string, number, number, number, number]>> = {
  cairo: ['EGP', 600, 2500, 300, 700],
  dubai: ['AED', 75, 420, 35, 90],
  london: ['GBP', 24, 110, 12, 28],
  new_york: ['USD', 32, 180, 18, 45],
  paris: ['EUR', 28, 125, 14, 35],
  tokyo: ['JPY', 3000, 12000, 900, 2500],
  riyadh: ['SAR', 55, 300, 25, 70],
  frankfurt: ['EUR', 25, 115, 13, 30],
};

export function deterministicId(namespace: string, key: string): Types.ObjectId {
  return new Types.ObjectId(createHash('sha256').update(`${namespace}:${key}`).digest('hex').slice(0, 24));
}

export function getDemoReferenceDate(): Date {
  return new Date(DEMO_REFERENCE_DATE);
}

export async function seedDemoData(models: DemoSeedModels, options: DemoSeedOptions): Promise<DemoSeedResult> {
  if (!/^[A-Z]{3}$/.test(options.currency)) throw new Error('PLATFORM_CURRENCY must be a supported three-letter code');
  if (options.password.length < 8 || !/[A-Za-z]/.test(options.password) || !/\d/.test(options.password)) {
    throw new Error('SEED_DEV_PASSWORD must meet the application password requirements');
  }

  const referenceDate = getDemoReferenceDate();
  const sharedPasswordHash = await hashPassword(options.password);
  const inserted: Record<string, number> = {};
  const increment = (collection: string, didInsert: boolean) => {
    inserted[collection] = (inserted[collection] ?? 0) + Number(didInsert);
  };
  const counts: Record<string, number> = {};

  for (const model of Object.values(models)) await model.init();
  const currencies = await models.countries.find({}).select('currency').lean().exec();
  if (!currencies.some((country) => country.currency?.toUpperCase() === options.currency)) {
    throw new Error(`PLATFORM_CURRENCY ${options.currency} is not present in the seeded Countries.csv`);
  }
  const cities = await models.cities.find({ city_id: { $in: DEMO_CITIES } }).lean().exec();
  const cityById = new Map(cities.map((city) => [city.city_id, city]));
  if (cityById.size !== DEMO_CITIES.length) throw new Error('Canonical seed city reference data is incomplete');
  const countries = new Map((await models.countries.find({}).lean().exec()).map((country) => [country.code, country]));
  const airports = await models.airports.find({}).sort({ iata_code: 1 }).lean().exec();
  const attractions = await models.attractions.find({}).lean().exec();
  if (airports.length < 2 || attractions.length === 0) throw new Error('Canonical airport or attraction references are missing');

  const accountByEmail = new Map<string, Types.ObjectId>();
  const admin = SEED_ACCOUNT_SPECS.find((spec) => spec.email === 'admin@example.com')!;
  const adminId = deterministicId('user', admin.email);
  const adminInserted = await seedUser(models.users, admin, adminId, sharedPasswordHash, referenceDate);
  increment('users', adminInserted);
  accountByEmail.set(admin.email, adminId);

  const assetIdFor = (type: MediaEntityType, entityId: string, slot = 0) =>
    deterministicId('media', `${type}:${entityId}:${slot}`);

  const airlineIds = AIRLINE_FIXTURES.map(([, code]) => deterministicId('airline', code));
  for (let i = 0; i < AIRLINE_FIXTURES.length; i += 1) {
    const [name, code] = AIRLINE_FIXTURES[i];
    const id = airlineIds[i];
    const logoId = assetIdFor(MediaEntityType.AirlineLogo, id.toString());
    const logoFilename = `airline-${code.toLowerCase()}.jpg`;
    const logoUrl = `/seed/evaluation/${logoFilename}`;
    const logoPath = resolve(process.cwd(), `../frontend/public${logoUrl}`);
    if (!existsSync(logoPath)) throw new Error(`Seed airline image is missing: ${logoFilename}`);
    const logoSize = statSync(logoPath).size;
    const status = i === 1 ? ProviderStatus.Deactivated : ProviderStatus.Active;
    const cancellationPolicy = {
      version: 1,
      updatedAt: new Date(referenceDate.getTime() - 180 * DAYS_MS),
      tiers: [
        { daysBeforeDeparture: 0, refundPercentage: 0 },
        { daysBeforeDeparture: 7, refundPercentage: 50 },
        { daysBeforeDeparture: 30, refundPercentage: 100 },
      ],
    };
    const baggagePolicy = { extraBagPrice: 5000, currency: options.currency, maxExtraBagsPerPassenger: 2 };
    increment('airlines', await seedDocument(models.airlines, 'airline', code, {
      _id: id, name, code, logo: { assetId: logoId.toString(), url: logoUrl }, status,
      cancellationPolicy, baggagePolicy, createdAt: new Date(referenceDate.getTime() - 365 * DAYS_MS),
      updatedAt: new Date(referenceDate.getTime() - 180 * DAYS_MS),
    }));
    increment('media_assets', await seedMediaAsset(models.mediaAssets, {
      _id: logoId, entityType: MediaEntityType.AirlineLogo, entityId: id.toString(), ownerId: adminId.toString(),
      storageName: logoFilename, mimeType: 'image/jpeg', size: logoSize, url: logoUrl, slot: 0,
      status: MediaAssetStatus.Ready,
    }, referenceDate));
  }

  const hotelIds = Array.from({ length: 250 }, (_, index) => deterministicId('hotel', String(index + 1).padStart(3, '0')));
  const reviewHotelIndexes = new Set(Array.from({ length: 20 }, (_, index) => 100 + index));
  for (let i = 0; i < hotelIds.length; i += 1) {
    const city = cityById.get(DEMO_CITIES[i % DEMO_CITIES.length])!;
    const country = countries.get(city.country_code)!;
    const id = hotelIds[i];
    const photoId = assetIdFor(MediaEntityType.Hotel, id.toString());
    const photoUrls = DEMO_HOTEL_PHOTOS[city.city_id];
    if (!photoUrls?.length) throw new Error(`No demo hotel photo is configured for ${city.city_id}`);
    const photoUrl = photoUrls[i % photoUrls.length];
    const photoFilename = photoUrl.split('/').at(-1)!;
    const photoPath = resolve(process.cwd(), `../frontend/public${photoUrl}`);
    if (!existsSync(photoPath)) throw new Error(`Demo hotel image is missing: ${photoFilename}`);
    const photoSize = statSync(photoPath).size;
    const cityName = city.name;
    const rating = reviewHotelIndexes.has(i) ? 1 + (i % 5) : null;
    const reviewCount = reviewHotelIndexes.has(i) ? 1 : 0;
    increment('hotels', await seedDocument(models.hotels, 'hotel', String(i + 1), {
      _id: id,
      name: `${HOTEL_ADJECTIVES[i % HOTEL_ADJECTIVES.length]} ${cityName} ${HOTEL_NOUNS[Math.floor(i / HOTEL_ADJECTIVES.length) % HOTEL_NOUNS.length]} ${String(i + 1).padStart(3, '0')}`,
      address: `${10 + (i % 80)} ${['Garden', 'Market', 'River', 'Station', 'Museum'][i % 5]} Street, ${cityName}`,
      cityId: city.city_id,
      countryCode: city.country_code,
      description: `A fictional sample stay in ${cityName}, created for local WAYORA testing. The listing uses the canonical city and country references and a locally served destination photo.`,
      photos: [{ assetId: photoId.toString(), url: photoUrl }],
      starClassification: 2 + (i % 4),
      amenities: AMENITY_SETS[i % AMENITY_SETS.length],
      checkInTime: '15:00',
      checkOutTime: '11:00',
      cancellationPolicy: { version: 1, tiers: [
        { daysBeforeCheckIn: 0, refundPercentage: 0 },
        { daysBeforeCheckIn: 7, refundPercentage: 50 },
        { daysBeforeCheckIn: 30, refundPercentage: 100 },
      ] },
      status: i === 30 || i === 148 ? ProviderStatus.Deactivated : ProviderStatus.Active,
      averageRating: rating,
      reviewCount,
      createdAt: new Date(referenceDate.getTime() - 365 * DAYS_MS),
      updatedAt: new Date(referenceDate.getTime() - 30 * DAYS_MS),
    }));
    // Refresh the seeded media fields too, so an existing local demo database stops
    // serving the old placeholder after the photo fixtures are upgraded.
    await models.hotels.updateOne({ _id: id }, { $set: { photos: [{ assetId: photoId.toString(), url: photoUrl }] } });
    increment('media_assets', await seedMediaAsset(models.mediaAssets, {
      _id: photoId, entityType: MediaEntityType.Hotel, entityId: id.toString(), ownerId: adminId.toString(),
      storageName: `seed-hotel-${String(i + 1).padStart(3, '0')}.jpg`, mimeType: 'image/jpeg', size: photoSize,
      url: photoUrl, slot: 0, status: MediaAssetStatus.Ready,
    }, referenceDate));
    await models.mediaAssets.updateOne({ _id: photoId }, { $set: {
      storageName: `seed-hotel-${String(i + 1).padStart(3, '0')}.jpg`, mimeType: 'image/jpeg', size: photoSize,
      url: photoUrl, slot: 0, status: MediaAssetStatus.Ready,
    } });
    if (!country) throw new Error(`Hotel city ${city.city_id} references a missing country`);
  }

  const specsByEmail = new Map(SEED_ACCOUNT_SPECS.map((spec) => [spec.email, spec]));
  for (const spec of SEED_ACCOUNT_SPECS) {
    if (spec.email === admin.email) continue;
    const id = deterministicId('user', spec.email);
    const assignedProviderId = spec.role === UserRole.HotelModerator ? hotelIds[0]
      : spec.role === UserRole.AirlineModerator ? airlineIds[0] : undefined;
    increment('users', await seedUser(models.users, spec, id, sharedPasswordHash, referenceDate, assignedProviderId));
    accountByEmail.set(spec.email, id);
  }

  const accountIds = Array.from(accountByEmail.entries()).map(([email, id]) => ({ email, id, spec: specsByEmail.get(email)! }));
  const registered = accountIds.filter(({ spec }) => spec.role === UserRole.RegisteredUser);
  const activityUsers = registered.filter(({ email }) => !['traveler.zero@example.com', 'traveler.unverified@example.com'].includes(email));
  const airlineModeratorId = accountByEmail.get('airline.moderator@example.com')!;

  const flightIds: Types.ObjectId[] = [];
  const flightCabins = new Map<string, { id: Types.ObjectId; price: number; totalSeats: number }[]>();
  const airportCodes = airports.map((airport) => airport.iata_code);
  const activeAirlineIndexes = [0, 2, 3, 4, 5, 6, 7];
  for (let group = 0; group < 60; group += 1) {
    const airlineIndex = group === 48 ? 1 : activeAirlineIndexes[group % activeAirlineIndexes.length];
    const airline = AIRLINE_FIXTURES[airlineIndex];
    const id = deterministicId('flight', String(group + 1).padStart(3, '0'));
    flightIds.push(id);
    const routeIndex = group % airportCodes.length;
    const departureAirport = airportCodes[routeIndex];
    const arrivalAirport = airportCodes[(routeIndex + 1 + (group % (airportCodes.length - 1))) % airportCodes.length];
    const departureTime = flightDeparture(referenceDate, group);
    const flightStatus = group >= 36 && group < 48 ? FlightStatus.Departed
      : group === 48 ? FlightStatus.Cancelled : FlightStatus.Scheduled;
    const cabins = Object.values(CabinType).map((type, cabinIndex) => {
      const cabinId = deterministicId('cabin', `${group}:${type}`);
      const soldOut = (group < 12 || (group >= 12 && group < 24)) && cabinIndex === 0;
      return {
        _id: cabinId,
        type,
        totalSeats: soldOut ? 5 : 25,
        price: 18_000 + cabinIndex * 12_000 + (group % 7) * 1_000,
        currency: options.currency,
        freeBaggageAllowance: cabinIndex === 0 ? 1 : 2,
        maxBaggageWeightKg: cabinIndex === 0 ? 23 : 32,
        bookedSeats: group >= 12 && group < 24 || group >= 36 && group < 48 ? bookingSeatsForCabin(group, cabinIndex, true) : 0,
        heldSeats: group < 12 ? bookingSeatsForCabin(group, cabinIndex, false) : 0,
        extraBaggage: null,
      };
    });
    flightCabins.set(id.toString(), cabins.map(({ _id, price, totalSeats }) => ({ id: _id, price, totalSeats })));
    increment('flights', await seedDocument(models.flights, 'flight', String(group + 1), {
      _id: id,
      flightNumber: `${airline[1]}${String(700 + group).padStart(3, '0')}`,
      airlineId: airlineIds[airlineIndex],
      departureAirport,
      arrivalAirport,
      departureTime,
      arrivalTime: new Date(departureTime.getTime() + (3 + (group % 8)) * 60 * 60 * 1000),
      departureLocalDate: dateInZone(departureTime, airports.find((airport) => airport.iata_code === departureAirport)?.time_zone ?? 'UTC'),
      status: flightStatus,
      departedAt: flightStatus === FlightStatus.Departed ? departureTime : null,
      cancelledAt: flightStatus === FlightStatus.Cancelled ? new Date(referenceDate.getTime() - DAYS_MS) : null,
      cancelledBy: flightStatus === FlightStatus.Cancelled ? airlineModeratorId : null,
      cabins,
      createdAt: new Date(referenceDate.getTime() - 180 * DAYS_MS),
      updatedAt: new Date(referenceDate.getTime() - 20 * DAYS_MS),
    }));
  }

  const recurringFlights = await seedRecurringFlights({
    models, airports, airlineIds, currency: options.currency, referenceDate, increment,
  });

  const flightRecords: SeedBookingRecord[] = [];
  for (let group = 0; group < 60; group += 1) {
    const status = flightStatusForGroup(group);
    for (let slot = 0; slot < 5; slot += 1) {
      const globalIndex = group * 5 + slot;
      const user = chooseActivityUser(activityUsers, globalIndex);
      const flightId = flightIds[group];
      const cabins = flightCabins.get(flightId.toString())!;
      const cabinIndex = group < 24 ? 0 : slot % cabins.length;
      const cabin = cabins[cabinIndex];
      const id = deterministicId('flight-booking', String(globalIndex + 1).padStart(4, '0'));
      const createdAt = bookingCreatedAt(referenceDate, status);
      const holdExpiresAt = new Date(createdAt.getTime() + 10 * 60 * 1000);
      const cancellationByAirline = group === 48;
      const passengers: FlightBookingPassenger[] = [{
        _id: deterministicId('passenger', `${globalIndex + 1}:1`),
        firstName: 'Sample',
        lastName: `Traveller ${String(globalIndex + 1).padStart(3, '0')}`,
        email: user.email,
        dateOfBirth: '1990-01-01',
        passportOrIdNumber: `SEED${String(globalIndex + 1).padStart(8, '0')}`,
        extraBags: 0,
        extraBagWeightsKg: [],
      }];
      const record: Record<string, unknown> = {
        _id: id,
        bookingReference: referenceCode('flight', globalIndex + 1),
        userId: user.id,
        flightId,
        cabinId: cabin.id,
        tripType: TripType.OneWay,
        returnFlightId: null,
        returnCabinId: null,
        seats: 1,
        passengers,
        status,
        totalAmount: { value: cabin.price, currency: options.currency },
        holdExpiresAt,
        cancelledAt: status === FlightBookingStatus.Cancelled ? new Date(referenceDate.getTime() - DAYS_MS) : null,
        userCancellationRefundPercentage: status === FlightBookingStatus.Cancelled ? 100 : null,
        expiredAt: status === FlightBookingStatus.Expired ? new Date(referenceDate.getTime() - DAYS_MS) : null,
        completedAt: status === FlightBookingStatus.Completed ? new Date(referenceDate.getTime() - 25 * DAYS_MS) : null,
        closeReason: status === FlightBookingStatus.Cancelled
          ? cancellationByAirline ? FlightBookingCloseReason.FlightCancelled : FlightBookingCloseReason.UserCancelled
          : null,
        idempotencyKey: null,
        requestDigest: null,
        createdAt,
        updatedAt: status === FlightBookingStatus.PendingPayment ? createdAt : new Date(referenceDate.getTime() - 1_000),
      };
      increment('flight_bookings', await seedDocument(models.flightBookings, 'flight-booking', String(globalIndex + 1), record));
      flightRecords.push({ id, userId: user.id, type: 'flight', status: status as string, total: cabin.price, currency: options.currency,
        createdAt, holdExpiresAt, providerIndex: AIRLINE_FIXTURES.findIndex((airline) => airline[1] === (group === 48 ? AIRLINE_FIXTURES[1][1] : AIRLINE_FIXTURES[activeAirlineIndexes[group % activeAirlineIndexes.length]][1])), flightId, cabinId: cabin.id, slot, group });
    }
  }

  // Add a calendar-year schedule with deterministic records. One generated booking per distinct
  // schedule instance keeps the QA volume useful while remaining below each cabin's seat capacity.
  const recurringBookingCount = Math.min(1_205, recurringFlights.length);
  for (let index = 0; index < recurringBookingCount; index += 1) {
    const schedule = recurringFlights[index];
    const user = chooseActivityUser(activityUsers, index + 500);
    const cabin = schedule.cabins[0];
    const id = deterministicId('flight-booking-v2', String(index + 1).padStart(5, '0'));
    const createdAt = new Date(schedule.departureTime.getTime() - 30 * DAYS_MS);
    const record: Record<string, unknown> = {
      _id: id,
      bookingReference: referenceCode('flight-v2', index + 1),
      userId: user.id,
      flightId: schedule.id,
      cabinId: cabin._id,
      tripType: TripType.OneWay,
      returnFlightId: null,
      returnCabinId: null,
      seats: 1,
      passengers: [{ _id: deterministicId('passenger-v2', `${index + 1}:1`), firstName: user.spec.name.split(' ')[0],
        lastName: `Guest ${String(index + 1).padStart(4, '0')}`, email: user.email,
        dateOfBirth: '1990-01-01', passportOrIdNumber: `SEED${String(index + 1).padStart(8, '0')}`,
        extraBags: 0, extraBagWeightsKg: [] }],
      status: FlightBookingStatus.Confirmed,
      totalAmount: { value: cabin.price, currency: options.currency },
      holdExpiresAt: new Date(createdAt.getTime() + 10 * 60_000),
      cancelledAt: null, userCancellationRefundPercentage: null, expiredAt: null, completedAt: null,
      closeReason: null, idempotencyKey: null, requestDigest: null,
      createdAt, updatedAt: createdAt,
    };
    increment('flight_bookings', await seedDocument(models.flightBookings, 'flight-booking-v2', String(index + 1), record));
    flightRecords.push({ id, userId: user.id, type: 'flight', status: FlightBookingStatus.Confirmed, total: cabin.price,
      currency: options.currency, createdAt, holdExpiresAt: new Date(createdAt.getTime() + 10 * 60_000),
      providerIndex: schedule.airlineIndex, flightId: schedule.id, cabinId: cabin._id, slot: 0 });
  }

  const roomByIndex: HotelRoomFixture[] = [];
  let nextRoomIndex = 0;
  for (let hotelIndex = 0; hotelIndex < 250; hotelIndex += 1) {
    const roomCount = hotelIndex === 146 ? 1 : hotelIndex === 0 ? 3 : 2;
    for (let slot = 0; slot < roomCount; slot += 1) {
      const index = nextRoomIndex++;
      const id = deterministicId('hotel-room', String(index + 1).padStart(4, '0'));
      const maxOccupancy = 2 + (index % 4);
      const price = 7_000 + (index % 12) * 1_500;
      const availabilityPeriods = [{ startDate: isoDate(referenceDate), endDate: '2028-01-01' }];
      const record: Record<string, unknown> = {
        _id: id,
        hotelId: hotelIds[hotelIndex],
        name: `Room ${String(slot + 1).padStart(2, '0')}`,
        type: ['Standard', 'Deluxe', 'Family'][index % 3],
        beds: Math.min(maxOccupancy, 1 + (index % 3)),
        maxOccupancy,
        pricePerNight: price,
        currency: options.currency,
        availabilityPeriods,
        blockedPeriods: hotelIndex === 9
          ? [{ startDate: isoDate(addDays(referenceDate, 160)), endDate: isoDate(addDays(referenceDate, 170)) }]
          : index === 16 ? [{ startDate: isoDate(addDays(referenceDate, 23)), endDate: isoDate(addDays(referenceDate, 25)) }] : [],
        heldStays: [],
        status: ProviderStatus.Active,
        createdAt: new Date(referenceDate.getTime() - 180 * DAYS_MS),
        updatedAt: new Date(referenceDate.getTime() - 30 * DAYS_MS),
      };
      increment('hotel_rooms', await seedDocument(models.hotelRooms, 'hotel-room', String(index + 1), record));
      roomByIndex.push({ id, hotelIndex, hotelId: hotelIds[hotelIndex], maxOccupancy, price, slot });
    }
  }

  const hotelRecords: SeedBookingRecord[] = [];
  const pendingAndConfirmedRoomHolds = new Map<string, { reservationId: Types.ObjectId; startDate: string; endDate: string; holdExpiresAt: Date | null }[]>();
  const hotelBookingCount = roomByIndex.length;
  for (let index = 0; index < hotelBookingCount; index += 1) {
    const fixture = roomByIndex[index];
    // Assign at most one stay per person within each 100-record status window. Consecutive
    // status windows use different travel periods, preventing impossible overlapping stays.
    const user = activityUsers[index % activityUsers.length];
    const hotel = await models.hotels.findById(fixture.hotelId).lean().exec();
    if (!hotel) throw new Error(`Seed hotel ${fixture.hotelId} is missing`);
    if (hotel.status === ProviderStatus.Deactivated) continue;
    const city = cityById.get(hotel.cityId)!;
    const country = countries.get(hotel.countryCode)!;
    const status = hotelStatusForIndex(index, hotelBookingCount);
    const dates = stayForStatus(referenceDate, status);
    const id = deterministicId('hotel-reservation', String(index + 1).padStart(4, '0'));
    const createdAt = bookingCreatedAt(referenceDate, status as unknown as FlightBookingStatus);
    const holdExpiresAt = status === HotelReservationStatus.PendingPayment
      ? new Date(referenceDate.getTime() + 8 * 60 * 1000)
      : new Date(createdAt.getTime() + 10 * 60 * 1000);
    const adults = index % 20 === 0 ? fixture.maxOccupancy : Math.min(fixture.maxOccupancy, 1 + (index % fixture.maxOccupancy));
    const children = index % 17 === 0 && adults < fixture.maxOccupancy ? [6] : [];
    const nights = dates.nights;
    const total = fixture.price * nights;
    const reservation: Record<string, unknown> = {
      _id: id,
      bookingReference: referenceCode('hotel', index + 1),
      userId: user.id,
      idempotencyKey: undefined,
      requestDigest: undefined,
      hotelId: fixture.hotelId,
      cityId: city.city_id,
      cityName: city.name,
      countryCode: country.code,
      countryName: country.name,
      checkIn: dates.checkIn,
      checkOut: dates.checkOut,
      nights,
      rooms: [{
        roomId: fixture.id, name: `Room ${String(fixture.slot + 1).padStart(2, '0')}`,
        type: ['Standard', 'Deluxe', 'Family'][index % 3], beds: Math.min(fixture.maxOccupancy, 1 + (index % 3)),
        maxOccupancy: fixture.maxOccupancy, adults, children, pricePerNight: fixture.price,
        currency: options.currency, totalStayPrice: total,
      }],
      status,
      totalAmount: { value: total, currency: options.currency },
      holdExpiresAt,
      expiredAt: status === HotelReservationStatus.Expired ? new Date(referenceDate.getTime() - DAYS_MS) : null,
      cancelledAt: status === HotelReservationStatus.Cancelled ? new Date(referenceDate.getTime() - DAYS_MS) : null,
      userCancellationRefundPercentage: status === HotelReservationStatus.Cancelled ? 100 : null,
      confirmedAt: status === HotelReservationStatus.Confirmed ? new Date(createdAt.getTime() + 12 * 60 * 1000) : null,
      paymentId: null,
      confirmationNotifiedAt: null,
      completedAt: status === HotelReservationStatus.Completed ? new Date(`${dates.checkOut}T12:00:00.000Z`) : null,
      createdAt,
      updatedAt: status === HotelReservationStatus.PendingPayment ? createdAt : new Date(referenceDate.getTime() - 1_000),
    };
    increment('hotel_reservations', await seedDocument(models.hotelReservations, 'hotel-reservation', String(index + 1), reservation));
    hotelRecords.push({ id, userId: user.id, type: 'hotel', status: status as string, total, currency: options.currency,
      createdAt, holdExpiresAt, providerIndex: fixture.hotelIndex, hotelId: fixture.hotelId, roomId: fixture.id,
      checkIn: dates.checkIn, checkOut: dates.checkOut, nights, roomName: `Room ${String(fixture.slot + 1).padStart(2, '0')}`,
      adults, children, pricePerNight: fixture.price, maxOccupancy: fixture.maxOccupancy, index });
    if (status === HotelReservationStatus.PendingPayment || status === HotelReservationStatus.Confirmed) {
      const key = fixture.id.toString();
      const holds = pendingAndConfirmedRoomHolds.get(key) ?? [];
      holds.push({ reservationId: id, startDate: dates.checkIn, endDate: dates.checkOut,
        holdExpiresAt: status === HotelReservationStatus.Confirmed ? null : holdExpiresAt });
      pendingAndConfirmedRoomHolds.set(key, holds);
    }
  }

  for (const [roomId, heldStays] of pendingAndConfirmedRoomHolds) {
    const room = await models.hotelRooms.findById(roomId).exec();
    if (!room) throw new Error(`Seed room ${roomId} is missing`);
    if (room.heldStays.length === 0) {
      room.heldStays = heldStays;
      await room.save();
    }
  }

  const allBookingRecords = [...flightRecords, ...hotelRecords];
  for (const record of allBookingRecords) {
    const snapshot = await buildPolicySnapshot(record, models, options.currency);
    const revision = createHash('sha256').update(JSON.stringify({ bookingId: record.id.toString(), userId: record.userId.toString(), policies: snapshot })).digest('hex');
    const acceptedAt = new Date(record.createdAt.getTime() + 60_000);
    const acceptanceId = deterministicId('policy-acceptance', record.id.toString());
    increment('booking_policy_acceptances', await seedDocument(models.policyAcceptances, 'policy-acceptance', record.id.toString(), {
      _id: acceptanceId, bookingType: record.type === 'flight' ? PolicyBookingType.Flight : PolicyBookingType.Hotel,
      bookingId: record.id, userId: record.userId, revision, acceptedAt, snapshot,
    }));
    const paymentStatus = getPaymentStatus(record);
    const paid = paymentStatus === PaymentStatus.Succeeded || paymentStatus === PaymentStatus.RefundRequired;
    const stripePaymentId = paid ? `pi_seed_${createHash('sha1').update(record.id.toString()).digest('hex').slice(0, 24)}` : null;
    const paymentId = deterministicId('payment', `${record.type}:${record.id.toString()}`);
    increment('payments', await seedDocument(models.payments, 'payment', `${record.type}:${record.id.toString()}`, {
      _id: paymentId,
      bookingType: record.type === 'flight' ? PolicyBookingType.Flight : PolicyBookingType.Hotel,
      bookingId: record.id, userId: record.userId, acceptanceId, holdExpiresAt: record.holdExpiresAt,
      stripePaymentId, amount: record.total, currency: record.currency, status: paymentStatus,
      createdAt: new Date(record.createdAt.getTime() + 2 * 60_000), updatedAt: new Date(record.createdAt.getTime() + 2 * 60_000),
    }));
    if (record.type === 'hotel' && record.status === HotelReservationStatus.Confirmed) {
      await models.hotelReservations.updateOne({ _id: record.id, paymentId: null }, { $set: { paymentId: stripePaymentId } }, { runValidators: true });
    }
    const refundSpec = getRefundSpec(record);
    if (refundSpec) {
      increment('refunds', await seedDocument(models.refunds, 'refund', record.id.toString(), {
        _id: deterministicId('refund', record.id.toString()), bookingId: record.id,
        bookingType: record.type === 'flight' ? RefundBookingType.Flight : RefundBookingType.Hotel,
        userId: record.userId, amount: { value: record.total, currency: record.currency }, percentage: 100,
        reason: refundSpec.reason, status: refundSpec.status,
        idempotencyKey: `refund:${record.type}:${record.id.toString()}`,
        stripeRefundId: refundSpec.status === RefundStatus.Refunded ? `re_seed_${createHash('sha1').update(record.id.toString()).digest('hex').slice(0, 24)}` : null,
        failureReason: refundSpec.status === RefundStatus.Failed ? 'Seeded test fixture: simulated Stripe failure.' : null,
        attempts: refundSpec.status === RefundStatus.Pending ? 0 : 1,
        nextAttemptAt: refundSpec.status === RefundStatus.Pending ? new Date('2099-01-01T00:00:00.000Z') : null,
        notifiedStatus: null,
        createdAt: new Date(record.createdAt.getTime() + 15 * 60_000), updatedAt: new Date(record.createdAt.getTime() + 15 * 60_000),
      }));
    }
  }

  const reviewRows = hotelRecords.filter((record) => record.status === HotelReservationStatus.Completed
    && record.providerIndex >= 100 && record.providerIndex < 120 && (record.index ?? 0) % 2 === 0);
  for (let index = 0; index < reviewRows.length; index += 1) {
    const booking = reviewRows[index];
    const rating = 1 + (booking.providerIndex % 5);
    const reviewCreatedAt = new Date(Date.parse(`${booking.checkOut}T12:00:00.000Z`) + DAYS_MS);
    increment('reviews', await seedDocument(models.hotelReviews, 'hotel-review', booking.id.toString(), {
      _id: deterministicId('hotel-review', booking.id.toString()), hotelId: booking.hotelId!, userId: booking.userId,
      reservationId: booking.id, rating,
      text: index % 4 === 0 ? '' : index % 3 === 0 ? 'A pleasant stay with a convenient location and clear check-in instructions.'
        : 'موقع جميل وإقامة مريحة. Die Zimmer waren sauber und die Anreise war unkompliziert.',
      reply: null, isHidden: false, hiddenAt: null, hiddenBy: null,
      createdAt: reviewCreatedAt, updatedAt: reviewCreatedAt,
    }));
  }

  const itineraryIds = await seedItineraries(models, { registered: activityUsers, attractions, cityById, countries, flightRecords, hotelRecords,
    currency: options.currency, referenceDate, increment });
  await seedBlog(models, { registered: activityUsers, itineraryIds, referenceDate, increment });
  await seedFavourites(models, { registered, hotelIds, itineraryIds, increment });
  await seedNotifications(models, { accountIds, flightRecords, hotelRecords, referenceDate, increment });
  await seedReports(models, { registered, itineraryIds, increment });

  for (const [name, model] of Object.entries(models)) {
    if (['authSessions', 'flightSeatAssignments', 'auditLogs'].includes(name)) continue;
    counts[collectionName(name)] = await model.countDocuments({});
  }
  counts.auth_sessions = await models.authSessions.countDocuments({});
  counts.flight_seat_assignments = await models.flightSeatAssignments.countDocuments({});
  counts.admin_audit_logs = await models.auditLogs.countDocuments({});
  if ((counts.flight_bookings ?? 0) + (counts.hotel_reservations ?? 0) < MINIMUM_SEEDED_BOOKINGS) {
    throw new Error(`Seeded booking count is below ${MINIMUM_SEEDED_BOOKINGS}`);
  }
  return { inserted, counts };
}

export async function verifyDemoData(models: DemoSeedModels, password: string): Promise<string[]> {
  const failures: string[] = [];
  const verificationDate = DEMO_REFERENCE_DATE;
  const counts: Record<string, number> = {};
  const roles = Object.values(UserRole);
  const users = await models.users.find({}).select('+passwordHash').lean().exec();
  for (const role of roles) {
    const account = users.find((candidate) => candidate.role === role && candidate.email.endsWith('@example.com'));
    if (!account) failures.push(`No seeded account exists for role ${role}`);
  }
  for (const spec of SEED_ACCOUNT_SPECS) {
    const account = users.find((candidate) => candidate.email === spec.email);
    if (!account) failures.push(`Seed account ${spec.email} is missing`);
    else {
      if (account.role !== spec.role || account.status !== spec.status) failures.push(`Seed account ${spec.email} has an unexpected role or status`);
      if (!(await verifyPassword(password, account.passwordHash))) failures.push(`Seed account ${spec.email} password does not verify through the application password hasher`);
    }
  }
  const emailCount = await models.users.countDocuments({});
  const distinctEmails = await models.users.distinct('email');
  if (distinctEmails.length !== emailCount) failures.push('Duplicate user email addresses exist');
  const zeroActivityUser = users.find((candidate) => candidate.email === 'traveler.zero@example.com');
  if (zeroActivityUser) {
    const zeroId = zeroActivityUser._id;
    const activityChecks = await Promise.all([
      models.flightBookings.countDocuments({ userId: zeroId }), models.hotelReservations.countDocuments({ userId: zeroId }),
      models.itineraries.countDocuments({ ownerId: zeroId }), models.blogPosts.countDocuments({ authorId: zeroId.toString() }),
      models.blogComments.countDocuments({ authorId: zeroId.toString() }), models.blogLikes.countDocuments({ userId: zeroId.toString() }),
      models.favourites.countDocuments({ ownerId: zeroId }), models.notifications.countDocuments({ userId: zeroId.toString() }),
      models.reports.countDocuments({ reporterId: zeroId.toString() }),
    ]);
    if (activityChecks.some((count) => count !== 0)) failures.push('traveler.zero@example.com should have no activity records');
  } else failures.push('traveler.zero@example.com seed account is missing');
  const heavyUser = users.find((candidate) => candidate.email === 'traveler.heavy@example.com');
  if (!heavyUser || (await models.flightBookings.countDocuments({ userId: heavyUser._id })) < 30) {
    failures.push('traveler.heavy@example.com should have at least 30 flight bookings for high-activity cases');
  }

  const airlines = await models.airlines.find({}).lean().exec();
  const airlineIds = new Set(airlines.map((record) => record._id.toString()));
  for (const airline of airlines) if (!Object.values(ProviderStatus).includes(airline.status)) failures.push(`Airline ${airline._id} has an invalid provider status`);
  const hotels = await models.hotels.find({}).lean().exec();
  const hotelIds = new Set(hotels.map((record) => record._id.toString()));
  const cityRows = await models.cities.find({}).lean().exec();
  const countryRows = await models.countries.find({}).lean().exec();
  const cityIds = new Set(cityRows.map((record) => record.city_id));
  const countryCodes = new Set(countryRows.map((record) => record.code));
  const airportRows = await models.airports.find({}).lean().exec();
  const airportCodes = new Set(airportRows.map((record) => record.iata_code));
  const attractionRows = await models.attractions.find({}).lean().exec();
  const attractionIds = new Set(attractionRows.map((record) => record.attraction_id));
  const userIds = new Set(users.map((record) => record._id.toString()));

  for (const hotel of hotels) {
    if (!Object.values(ProviderStatus).includes(hotel.status)) failures.push(`Hotel ${hotel._id} has an invalid provider status`);
    if (!cityIds.has(hotel.cityId) || !countryCodes.has(hotel.countryCode)) failures.push(`Hotel ${hotel._id} has an invalid canonical city/country reference`);
    if (!hotel.photos.length || hotel.photos.some((photo) => !photo.assetId || !photo.url.startsWith('/seed/'))) failures.push(`Hotel ${hotel._id} has a missing/non-local image fixture`);
    if (hotel.reviewCount === 0 && hotel.averageRating !== null) failures.push(`Hotel ${hotel._id} with no reviews must have a null average rating`);
  }
  const flights = await models.flights.find({}).lean().exec();
  const flightIds = new Set(flights.map((record) => record._id.toString()));
  const cabinById = new Map<string, { flightId: string; price: number; currency: string; totalSeats: number }>();
  for (const flight of flights) {
    if (!Object.values(FlightStatus).includes(flight.status)) failures.push(`Flight ${flight._id} has an invalid status`);
    if (!airlineIds.has(flight.airlineId.toString())) failures.push(`Flight ${flight._id} references a missing airline`);
    if (!airportCodes.has(flight.departureAirport) || !airportCodes.has(flight.arrivalAirport)) failures.push(`Flight ${flight._id} references a missing airport`);
    if (flight.departureAirport === flight.arrivalAirport) failures.push(`Flight ${flight._id} has the same departure and arrival airport`);
    if (flight.arrivalTime <= flight.departureTime) failures.push(`Flight ${flight._id} has reversed schedule dates`);
    for (const cabin of flight.cabins) {
      cabinById.set(cabin._id.toString(), { flightId: flight._id.toString(), price: cabin.price, currency: cabin.currency, totalSeats: cabin.totalSeats });
      if (cabin.bookedSeats + cabin.heldSeats > cabin.totalSeats) failures.push(`Cabin ${cabin._id} exceeds its capacity`);
    }
  }
  const flightBookings = await models.flightBookings.find({}).lean().exec();
  const expectedHeldSeats = new Map<string, number>();
  const expectedBookedSeats = new Map<string, number>();
  for (const booking of flightBookings) {
    if (!Object.values(FlightBookingStatus).includes(booking.status)) failures.push(`Flight booking ${booking._id} has an invalid status`);
    const cabin = cabinById.get(booking.cabinId.toString());
    if (!userIds.has(booking.userId.toString()) || !flightIds.has(booking.flightId.toString()) || cabin?.flightId !== booking.flightId.toString()) failures.push(`Flight booking ${booking._id} has an orphan reference`);
    if (!cabin || booking.totalAmount.value !== cabin.price * booking.seats || booking.totalAmount.currency !== cabin.currency) failures.push(`Flight booking ${booking._id} total differs from its cabin price`);
    if (booking.status === FlightBookingStatus.Completed && (!booking.completedAt || booking.completedAt > verificationDate)) failures.push(`Completed flight booking ${booking._id} has invalid completedAt`);
    if (booking.status === FlightBookingStatus.PendingPayment && (!booking.holdExpiresAt || booking.holdExpiresAt <= verificationDate)) failures.push(`Pending flight booking ${booking._id} does not have a live hold at the dataset anchor`);
    if (booking.status === FlightBookingStatus.PendingPayment && booking.holdExpiresAt && booking.holdExpiresAt > verificationDate) expectedHeldSeats.set(booking.cabinId.toString(), (expectedHeldSeats.get(booking.cabinId.toString()) ?? 0) + booking.seats);
    if ([FlightBookingStatus.Confirmed, FlightBookingStatus.Completed].includes(booking.status)) expectedBookedSeats.set(booking.cabinId.toString(), (expectedBookedSeats.get(booking.cabinId.toString()) ?? 0) + booking.seats);
    const bookingCreatedAt = (booking as typeof booking & { createdAt?: Date }).createdAt;
    const bookingUser = await models.users.findById(booking.userId).select('createdAt').lean().exec();
    const userCreatedAt = (bookingUser as (typeof bookingUser & { createdAt?: Date }) | null)?.createdAt;
    if (bookingCreatedAt && userCreatedAt && bookingCreatedAt < userCreatedAt) failures.push(`Flight booking ${booking._id} predates its user account`);
    const flight = flights.find((item) => item._id.equals(booking.flightId));
    if (flight && bookingCreatedAt && bookingCreatedAt >= flight.departureTime) failures.push(`Flight booking ${booking._id} was created at or after departure`);
  }
  for (const flight of flights) for (const cabin of flight.cabins) {
    if (cabin.heldSeats !== (expectedHeldSeats.get(cabin._id.toString()) ?? 0)) failures.push(`Cabin ${cabin._id} held-seat count differs from pending bookings`);
    if (cabin.bookedSeats !== (expectedBookedSeats.get(cabin._id.toString()) ?? 0)) failures.push(`Cabin ${cabin._id} booked-seat count differs from confirmed/completed bookings`);
    if (!Object.values(CabinType).includes(cabin.type)) failures.push(`Cabin ${cabin._id} has an invalid cabin type`);
  }
  const hotelRooms = await models.hotelRooms.find({}).lean().exec();
  const roomsById = new Map(hotelRooms.map((room) => [room._id.toString(), room]));
  for (const room of hotelRooms) if (!hotelIds.has(room.hotelId.toString())) failures.push(`Hotel room ${room._id} references a missing hotel`);
  const reservations = await models.hotelReservations.find({}).lean().exec();
  const staysByUser = new Map<string, { checkIn: string; checkOut: string; id: string }[]>();
  for (const reservation of reservations) {
    if (!Object.values(HotelReservationStatus).includes(reservation.status)) failures.push(`Hotel reservation ${reservation._id} has an invalid status`);
    if (!userIds.has(reservation.userId.toString()) || !hotelIds.has(reservation.hotelId.toString())) failures.push(`Hotel reservation ${reservation._id} has an orphan user/hotel reference`);
    if (reservation.checkOut <= reservation.checkIn) failures.push(`Hotel reservation ${reservation._id} has reversed dates`);
    const reservationCreatedAt = (reservation as typeof reservation & { createdAt?: Date }).createdAt;
    if (reservationCreatedAt && reservationCreatedAt >= new Date(`${reservation.checkIn}T00:00:00.000Z`)) failures.push(`Hotel reservation ${reservation._id} was created at or after check-in`);
    if (reservation.status === HotelReservationStatus.Completed && reservation.checkOut > '2026-12-01') failures.push(`Completed hotel reservation ${reservation._id} is not in the past at the dataset anchor`);
    if ([HotelReservationStatus.PendingPayment, HotelReservationStatus.Confirmed, HotelReservationStatus.Completed].includes(reservation.status)) {
      const stays = staysByUser.get(reservation.userId.toString()) ?? [];
      stays.push({ checkIn: reservation.checkIn, checkOut: reservation.checkOut, id: reservation._id.toString() });
      staysByUser.set(reservation.userId.toString(), stays);
    }
    const nights = (Date.parse(`${reservation.checkOut}T00:00:00Z`) - Date.parse(`${reservation.checkIn}T00:00:00Z`)) / DAYS_MS;
    if (nights !== reservation.nights) failures.push(`Hotel reservation ${reservation._id} has inconsistent night count`);
    const total = reservation.rooms.reduce((sum, room) => sum + room.totalStayPrice, 0);
    if (total !== reservation.totalAmount.value || reservation.totalAmount.currency !== reservation.rooms[0]?.currency) failures.push(`Hotel reservation ${reservation._id} total differs from room line items`);
    for (const bookedRoom of reservation.rooms) {
      const room = roomsById.get(bookedRoom.roomId.toString());
      if (!room || room.hotelId.toString() !== reservation.hotelId.toString()) failures.push(`Hotel reservation ${reservation._id} references a missing or foreign room`);
      if (bookedRoom.adults + bookedRoom.children.length > bookedRoom.maxOccupancy) failures.push(`Hotel reservation ${reservation._id} exceeds occupancy`);
      if (bookedRoom.totalStayPrice !== bookedRoom.pricePerNight * reservation.nights) failures.push(`Hotel reservation ${reservation._id} has an incorrect nightly total`);
    }
  }
  for (const [userId, stays] of staysByUser) {
    stays.sort((a, b) => a.checkIn.localeCompare(b.checkIn));
    for (let index = 1; index < stays.length; index += 1) {
      if (stays[index].checkIn < stays[index - 1].checkOut) failures.push(`User ${userId} has overlapping hotel stays ${stays[index - 1].id} and ${stays[index].id}`);
    }
  }
  const oneBookingHotelId = deterministicId('hotel', '147');
  const oneBookingHotelReservations = reservations.filter((reservation) => reservation.hotelId.equals(oneBookingHotelId));
  if (oneBookingHotelReservations.length !== 1) failures.push('Hotel 147 should have exactly one seeded reservation');
  for (const room of hotelRooms) {
    if (!room.availabilityPeriods.some((period) => period.startDate <= '2026-12-01' && period.endDate >= '2028-01-01')) {
      failures.push(`Room ${room._id} does not cover the full fixed search window`);
    }
  }
  for (const room of hotelRooms) {
    const active = room.heldStays.filter((stay) => stay.holdExpiresAt === null || stay.holdExpiresAt > verificationDate);
    for (let i = 0; i < active.length; i += 1) for (let j = i + 1; j < active.length; j += 1) {
      if (active[i].startDate < active[j].endDate && active[j].startDate < active[i].endDate) failures.push(`Hotel room ${room._id} has overlapping active stays`);
    }
  }
  const reviews = await models.hotelReviews.find({}).lean().exec();
  const reviewGroups = new Map<string, number[]>();
  for (const review of reviews) {
    const reservation = reservations.find((item) => item._id.equals(review.reservationId));
    if (!hotelIds.has(review.hotelId.toString()) || !userIds.has(review.userId.toString()) || reservation?.status !== HotelReservationStatus.Completed) failures.push(`Review ${review._id} lacks a matching completed stay`);
    const reviewCreatedAt = (review as typeof review & { createdAt?: Date }).createdAt;
    if (reservation?.completedAt && reviewCreatedAt && reviewCreatedAt < reservation.completedAt) failures.push(`Review ${review._id} predates completion of its stay`);
    if (!Number.isInteger(review.rating) || review.rating < 1 || review.rating > 5) failures.push(`Review ${review._id} rating is outside 1-5`);
    const list = reviewGroups.get(review.hotelId.toString()) ?? [];
    list.push(review.rating);
    reviewGroups.set(review.hotelId.toString(), list);
  }
  for (const hotel of hotels) {
    const ratings = reviewGroups.get(hotel._id.toString()) ?? [];
    if (hotel.reviewCount !== ratings.length) failures.push(`Hotel ${hotel._id} reviewCount does not match reviews`);
    if (ratings.length && hotel.averageRating !== Number((ratings.reduce((sum, value) => sum + value, 0) / ratings.length).toFixed(2))) failures.push(`Hotel ${hotel._id} averageRating does not match reviews`);
  }
  const posts = await models.blogPosts.find({}).lean().exec();
  for (const post of posts) if (!Object.values(BlogPostStatus).includes(post.status)) failures.push(`Blog post ${post._id} has an invalid status`);
  const postIds = new Set(posts.map((post) => post._id.toString()));
  const comments = await models.blogComments.find({}).lean().exec();
  const likes = await models.blogLikes.find({}).lean().exec();
  for (const comment of comments) if (!postIds.has(comment.postId) || !userIds.has(comment.authorId)) failures.push(`Comment ${comment._id} has an orphan post/author`);
  for (const like of likes) if (!postIds.has(like.postId) || !userIds.has(like.userId)) failures.push(`Like ${like._id} has an orphan post/user`);
  for (const post of posts) {
    if (post.likeCount !== likes.filter((like) => like.postId === post._id.toString()).length) failures.push(`Post ${post._id} likeCount differs from likes`);
    if (post.commentCount !== comments.filter((comment) => comment.postId === post._id.toString()).length) failures.push(`Post ${post._id} commentCount differs from comments`);
    if (post.itineraryId && !itineraryIdsFrom(await models.itineraries.find({}).select('_id').lean().exec()).has(post.itineraryId)) failures.push(`Post ${post._id} has an orphan itinerary reference`);
  }
  const itineraries = await models.itineraries.find({}).lean().exec();
  for (const itinerary of itineraries) {
    if (!userIds.has(itinerary.ownerId.toString())) failures.push(`Itinerary ${itinerary._id} has a missing owner`);
    if (itinerary.days.length > 60 || itinerary.days.some((day) => !cityIds.has(day.cityId))) failures.push(`Itinerary ${itinerary._id} has too many days or an unknown city`);
    for (const day of itinerary.days) {
      if (day.activities === undefined) continue; // Older lean documents may omit the nested schema default.
      if (!Array.isArray(day.activities)) {
        failures.push(`Itinerary ${itinerary._id} day ${day._id} has invalid activities; expected an array`);
        continue;
      }
      for (const activity of day.activities) {
        if (activity.attractionId && !attractionIds.has(activity.attractionId)) failures.push(`Itinerary ${itinerary._id} has an unknown attraction`);
      }
    }
  }
  for (const booking of allBookingsForVerify(flightBookings, reservations)) {
    const paymentType = booking.type === 'flight' ? PolicyBookingType.Flight : PolicyBookingType.Hotel;
    const payment = await models.payments.findOne({ bookingType: paymentType, bookingId: booking.id }).lean().exec();
    if (!payment || payment.userId.toString() !== booking.userId.toString() || payment.amount !== booking.total || payment.currency !== booking.currency) failures.push(`Booking ${booking.id} has no matching payment snapshot`);
    if (!payment?.acceptanceId || !(await models.policyAcceptances.exists({ _id: payment.acceptanceId, bookingId: booking.id, userId: booking.userId }))) failures.push(`Payment ${payment?._id ?? booking.id} has no matching policy acceptance`);
  }
  const mediaAssets = await models.mediaAssets.find({}).lean().exec();
  const publicRoot = resolve(process.cwd(), '../frontend/public');
  for (const asset of mediaAssets) {
    const relativePath = asset.url.replace(/^\//, '');
    const localPath = resolve(publicRoot, relativePath);
    const isLocalStaticSeedAsset = asset.url.startsWith('/seed/') &&
      !relativePath.split(/[\\/]/).includes('..') &&
      (localPath === publicRoot || localPath.startsWith(publicRoot + '/')) &&
      existsSync(localPath);
    if (!isLocalStaticSeedAsset) failures.push(`Media asset ${asset._id} has a missing or non-local URL`);
  }
  const refunds = await models.refunds.find({}).lean().exec();
  for (const refund of refunds) {
    if (!Object.values(RefundStatus).includes(refund.status)) failures.push(`Refund ${refund._id} has an invalid status`);
    const paymentType = refund.bookingType === RefundBookingType.Flight ? PolicyBookingType.Flight : PolicyBookingType.Hotel;
    const payment = await models.payments.findOne({ bookingType: paymentType, bookingId: refund.bookingId }).lean().exec();
    if (!payment || refund.amount.value > payment.amount || refund.amount.currency !== payment.currency) failures.push(`Refund ${refund._id} exceeds or mismatches its payment`);
  }
  const payments = await models.payments.find({}).lean().exec();
  for (const payment of payments) if (!Object.values(PaymentStatus).includes(payment.status)) failures.push(`Payment ${payment._id} has an invalid status`);
  const reports = await models.reports.find({}).lean().exec();
  for (const report of reports) if (!Object.values(ReportStatus).includes(report.status)) failures.push(`Content report ${report._id} has an invalid status`);
  const notifications = await models.notifications.find({}).lean().exec();
  for (const notification of notifications) {
    if (!Object.values(NotificationType).includes(notification.type)) failures.push(`Notification ${notification._id} has an invalid type`);
    if (!Object.values(NotificationCategory).includes(notification.category)) failures.push(`Notification ${notification._id} has an invalid category`);
  }
  const expectedCounts = {
    users: SEED_ACCOUNT_SPECS.length,
    airlines: 8,
    flights: 3_228,
    hotels: 250,
    hotel_rooms: 500,
    flight_bookings: 1_505,
    hotel_reservations: 496,
    reviews: reviewRowsExpected(hotels),
    blog_posts: 40,
    itineraries: 24,
  };
  const countModels: Record<string, Model<unknown>> = {
    users: models.users as Model<unknown>, airlines: models.airlines as Model<unknown>, flights: models.flights as Model<unknown>,
    hotels: models.hotels as Model<unknown>, hotel_rooms: models.hotelRooms as Model<unknown>, flight_bookings: models.flightBookings as Model<unknown>,
    hotel_reservations: models.hotelReservations as Model<unknown>, reviews: models.hotelReviews as Model<unknown>, blog_posts: models.blogPosts as Model<unknown>,
    itineraries: models.itineraries as Model<unknown>,
  };
  for (const [name, expected] of Object.entries(expectedCounts)) {
    const actual = await countModels[name].countDocuments({});
    counts[name] = actual;
    if (actual < expected) failures.push(`${name} count ${actual} is below the target ${expected}`);
  }
  if (counts.flight_bookings + counts.hotel_reservations < MINIMUM_SEEDED_BOOKINGS) failures.push(`Total booking records are below ${MINIMUM_SEEDED_BOOKINGS}`);
  const staticImagePath = resolve(process.cwd(), '../frontend/public/seed/wayora-placeholder.svg');
  if (!existsSync(staticImagePath)) failures.push(`Static placeholder image is missing at ${staticImagePath}`);
  return failures;
}

interface RecurringFlightFixture {
  id: Types.ObjectId;
  airlineIndex: number;
  departureTime: Date;
  cabins: { _id: Types.ObjectId; price: number }[];
}

/** Daily, timezone-correct service across four established airport pairs, for the fixed QA year. */
async function seedRecurringFlights(input: {
  models: DemoSeedModels;
  airports: Airport[];
  airlineIds: Types.ObjectId[];
  currency: string;
  referenceDate: Date;
  increment: (collection: string, didInsert: boolean) => void;
}): Promise<RecurringFlightFixture[]> {
  const airportByCode = new Map(input.airports.map((airport) => [airport.iata_code, airport]));
  const routes = [
    { from: 'CAI', to: 'DXB', hours: 3, minutes: 45, hour: 8, airlines: [0, 2] },
    { from: 'LHR', to: 'CDG', hours: 1, minutes: 20, hour: 10, airlines: [2, 4] },
    { from: 'JFK', to: 'LHR', hours: 7, minutes: 0, hour: 19, airlines: [7, 2] },
    { from: 'HND', to: 'DXB', hours: 11, minutes: 0, hour: 22, airlines: [5, 0] },
  ];
  const routeRows = routes.flatMap((route, index) => [
    { ...route, routeIndex: index * 2 },
    { ...route, from: route.to, to: route.from, routeIndex: index * 2 + 1 },
  ]);
  for (const route of routeRows) {
    if (!airportByCode.has(route.from) || !airportByCode.has(route.to)) {
      throw new Error(`Recurring flight route ${route.from}-${route.to} is missing from canonical airport references`);
    }
  }
  const fixtures: RecurringFlightFixture[] = [];
  const documents: Record<string, unknown>[] = [];
  const start = DateTime.fromJSDate(input.referenceDate, { zone: 'utc' }).toISODate()!;
  const dayCount = Math.round((Date.parse(`${DEMO_LAST_SERVICE_DATE}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / DAYS_MS) + 1;
  for (let dayOffset = 0; dayOffset < dayCount; dayOffset += 1) {
    const date = DateTime.fromISO(start, { zone: 'utc' }).plus({ days: dayOffset }).toISODate()!;
    for (const route of routeRows) {
      const departureAirport = airportByCode.get(route.from)!;
      const airlineIndex = route.airlines[dayOffset % route.airlines.length];
      const airlineCode = AIRLINE_FIXTURES[airlineIndex][1];
      const id = deterministicId('flight-schedule-v2', `${route.routeIndex}:${date}`);
      const localDeparture = DateTime.fromISO(date, { zone: departureAirport.time_zone }).set({ hour: route.hour, minute: 0, second: 0, millisecond: 0 });
      const departureTime = localDeparture.toUTC().toJSDate();
      const arrivalTime = new Date(departureTime.getTime() + route.hours * 60 * 60_000 + route.minutes * 60_000);
      const season = [6, 7, 8, 12].includes(localDeparture.month) ? 1.22 : [3, 4, 10, 11].includes(localDeparture.month) ? 1.08 : 1;
      const weekday = localDeparture.weekday >= 5 ? 1.12 : 1;
      const distanceFactor = route.hours >= 7 ? 2.1 : route.hours >= 3 ? 1.45 : 1;
      const cabinTypes = Object.values(CabinType);
      const cabins = cabinTypes.map((type, cabinIndex) => ({
        _id: deterministicId('flight-schedule-v2-cabin', `${route.routeIndex}:${date}:${type}`),
        type,
        totalSeats: 24,
        price: Math.round((8_000 + cabinIndex * 12_000) * season * weekday * distanceFactor),
        currency: input.currency,
        freeBaggageAllowance: cabinIndex === 0 ? 1 : 2,
        maxBaggageWeightKg: cabinIndex === 0 ? 23 : 32,
        bookedSeats: dayOffset * routeRows.length + route.routeIndex < 1_205 && cabinIndex === 0 ? 1 : 0,
        heldSeats: 0,
        extraBaggage: null,
      }));
      const flightNumber = `${airlineCode}${String(1200 + route.routeIndex).padStart(4, '0')}`;
      const fixture = { id, airlineIndex, departureTime, cabins: cabins.map(({ _id, price }) => ({ _id, price })) };
      fixtures.push(fixture);
      documents.push({ _id: id, flightNumber, airlineId: input.airlineIds[airlineIndex], departureAirport: route.from,
        arrivalAirport: route.to, departureTime, arrivalTime, departureLocalDate: date, status: FlightStatus.Scheduled,
        departedAt: null, cancelledAt: null, cancelledBy: null, cabins,
        createdAt: new Date(input.referenceDate.getTime() - 30 * DAYS_MS), updatedAt: new Date(input.referenceDate.getTime() - 30 * DAYS_MS) });
    }
  }
  const ids = documents.map((document) => document._id);
  const existing = new Set((await input.models.flights.find({ _id: { $in: ids } }).select('_id').lean().exec()).map((flight) => flight._id.toString()));
  const missing = documents.filter((document) => !existing.has((document._id as Types.ObjectId).toString()));
  for (let offset = 0; offset < missing.length; offset += 500) {
    await input.models.flights.insertMany(missing.slice(offset, offset + 500), { ordered: true });
  }
  for (const document of documents) input.increment('flights', !existing.has((document._id as Types.ObjectId).toString()));
  return fixtures;
}

export function buildAccountSpecs(): SeedAccountSpec[] {
  const registered: SeedAccountSpec[] = Array.from({ length: 100 }, (_, index) => ({
    email: `traveler${String(index + 1).padStart(3, '0')}@example.com`,
    name: `Traveler ${String(index + 1).padStart(3, '0')}`,
    role: UserRole.RegisteredUser,
    status: AccountStatus.Active,
    emailVerified: true,
    mustChangePassword: false,
    termsAndPrivacyConsent: true,
    edgeCase: index === 99 ? 'pagination tail' : 'standard registered user',
  }));
  return [
    { email: 'admin@example.com', name: 'WAYORA Seed Administrator', role: UserRole.Administrator, status: AccountStatus.Active, emailVerified: true, mustChangePassword: false, termsAndPrivacyConsent: true, edgeCase: 'administrator role' },
    { email: 'airline.moderator@example.com', name: 'WAYORA Airline Moderator', role: UserRole.AirlineModerator, status: AccountStatus.Active, emailVerified: true, mustChangePassword: false, termsAndPrivacyConsent: false, edgeCase: 'assigned to EgyptAir' },
    { email: 'hotel.moderator@example.com', name: 'WAYORA Hotel Moderator', role: UserRole.HotelModerator, status: AccountStatus.Active, emailVerified: true, mustChangePassword: false, termsAndPrivacyConsent: false, edgeCase: 'assigned to first sample hotel' },
    ...registered,
    { email: 'traveler.heavy@example.com', name: 'Nour Hassan', role: UserRole.RegisteredUser, status: AccountStatus.Active, emailVerified: true, mustChangePassword: false, termsAndPrivacyConsent: true, edgeCase: 'heavy activity account' },
    { email: 'traveler.zero@example.com', name: 'Jo', role: UserRole.RegisteredUser, status: AccountStatus.Active, emailVerified: true, mustChangePassword: false, termsAndPrivacyConsent: true, edgeCase: 'zero activity account' },
    { email: 'traveler.unverified@example.com', name: 'Unverified Traveller', role: UserRole.RegisteredUser, status: AccountStatus.Active, emailVerified: false, mustChangePassword: false, termsAndPrivacyConsent: true, edgeCase: 'unverified account' },
    { email: 'traveler.suspended@example.com', name: 'Suspended Traveller', role: UserRole.RegisteredUser, status: AccountStatus.Suspended, emailVerified: true, mustChangePassword: false, termsAndPrivacyConsent: true, edgeCase: 'suspended account with preserved records' },
    { email: 'traveler.deactivated@example.com', name: 'Deactivated Traveller', role: UserRole.RegisteredUser, status: AccountStatus.Deactivated, emailVerified: true, mustChangePassword: false, termsAndPrivacyConsent: true, edgeCase: 'deactivated account' },
    { email: 'traveler.unicode@example.com', name: 'Mina Özdemir آل حسن ✈️', role: UserRole.RegisteredUser, status: AccountStatus.Active, emailVerified: true, mustChangePassword: false, termsAndPrivacyConsent: true, edgeCase: 'Unicode name and RTL text' },
    { email: 'traveler.long-name@example.com', name: 'Aleksandra Wiśniewska-Kowalczyk van der Meer', role: UserRole.RegisteredUser, status: AccountStatus.Active, emailVerified: true, mustChangePassword: false, termsAndPrivacyConsent: true, edgeCase: 'long but plausible name' },
  ];
}

function chooseActivityUser(users: { email: string; id: Types.ObjectId; spec: SeedAccountSpec }[], index: number) {
  const heavyUser = users.find((user) => user.email === 'traveler.heavy@example.com');
  const primaryUser = users.find((user) => user.email === 'traveler001@example.com');
  const regularUsers = users.filter((user) => user.email !== 'traveler.heavy@example.com');
  if (index === 0 && primaryUser) return primaryUser;
  if (heavyUser && index % 8 === 0) return heavyUser;
  return regularUsers[index % regularUsers.length];
}

export interface SeedAccountSpec {
  email: string;
  name: string;
  role: UserRole;
  status: AccountStatus;
  emailVerified: boolean;
  mustChangePassword: boolean;
  termsAndPrivacyConsent: boolean;
  edgeCase: string;
}

interface SeedBookingRecord {
  id: Types.ObjectId;
  userId: Types.ObjectId;
  type: 'flight' | 'hotel';
  status: string;
  total: number;
  currency: string;
  createdAt: Date;
  holdExpiresAt: Date;
  providerIndex: number;
  flightId?: Types.ObjectId;
  cabinId?: Types.ObjectId;
  hotelId?: Types.ObjectId;
  roomId?: Types.ObjectId;
  slot?: number;
  group?: number;
  checkIn?: string;
  checkOut?: string;
  nights?: number;
  roomName?: string;
  adults?: number;
  children?: number[];
  pricePerNight?: number;
  maxOccupancy?: number;
  index?: number;
}

interface HotelRoomFixture {
  id: Types.ObjectId;
  hotelIndex: number;
  hotelId: Types.ObjectId;
  maxOccupancy: number;
  price: number;
  slot: number;
}

async function seedUser(model: Model<User>, spec: SeedAccountSpec, id: Types.ObjectId, passwordHash: string, referenceDate: Date, assignedProviderId?: Types.ObjectId) {
  const emailIndex = SEED_ACCOUNT_SPECS.findIndex((account) => account.email === spec.email);
  const createdAt = new Date(Date.UTC(2025, 0, 1 + Math.max(0, emailIndex)));
  return seedDocument(model, 'user', spec.email, {
    _id: id,
    name: spec.name,
    email: spec.email,
    phoneNumber: `+1-202-555-01${String(emailIndex % 100).padStart(2, '0')}`,
    preferredCurrency: 'USD',
    passwordHash,
    role: spec.role,
    status: spec.status,
    emailVerified: spec.emailVerified,
    emailVerificationTokenHash: null,
    emailVerificationExpiresAt: null,
    failedLoginAttempts: 0,
    lockUntil: null,
    mustChangePassword: spec.mustChangePassword,
    termsAndPrivacyConsent: spec.termsAndPrivacyConsent,
    assignedProviderId: assignedProviderId ?? null,
    createdAt,
    updatedAt: createdAt,
  });
}

async function seedMediaAsset(model: Model<MediaAsset>, data: Partial<MediaAsset> & { _id: Types.ObjectId }, referenceDate: Date) {
  return seedDocument(model, 'media', data._id.toString(), { ...data, createdAt: new Date(referenceDate.getTime() - 90 * DAYS_MS), updatedAt: new Date(referenceDate.getTime() - 90 * DAYS_MS) });
}

async function seedDocument<T>(model: Model<T>, namespace: string, key: string, data: Record<string, unknown>): Promise<boolean> {
  const _id = data._id instanceof Types.ObjectId ? data._id : deterministicId(namespace, key);
  if (await model.exists({ _id } as never)) return false;
  await model.create({ ...data, _id } as unknown as T);
  return true;
}

function bookingSeatsForCabin(group: number, cabinIndex: number, booked: boolean): number {
  if (!booked && group < 12) return cabinIndex === 0 ? 5 : 0;
  if (booked && group >= 12 && group < 24) return cabinIndex === 0 ? 5 : 0;
  if (booked && group >= 36 && group < 48) return cabinIndex === 0 ? 2 : 1;
  return 0;
}

function flightStatusForGroup(group: number): FlightBookingStatus {
  if (group < 12) return FlightBookingStatus.PendingPayment;
  if (group < 24) return FlightBookingStatus.Confirmed;
  if (group < 36) return FlightBookingStatus.Expired;
  if (group < 48) return FlightBookingStatus.Completed;
  return FlightBookingStatus.Cancelled;
}

function hotelStatusForIndex(index: number, length: number): HotelReservationStatus {
  const groupSize = Math.ceil(length / 5);
  const group = Math.min(4, Math.floor(index / groupSize));
  return [HotelReservationStatus.PendingPayment, HotelReservationStatus.Confirmed, HotelReservationStatus.Completed,
    HotelReservationStatus.Expired, HotelReservationStatus.Cancelled][group];
}

function flightDeparture(referenceDate: Date, group: number): Date {
  if (group < 12) return addDays(referenceDate, 30 + group);
  if (group < 24) return addDays(referenceDate, 45 + group - 12);
  if (group < 36) return addDays(referenceDate, 90 + group - 24);
  if (group < 48) return addDays(referenceDate, -40 - group + 36);
  return addDays(referenceDate, 60 + group - 48);
}

function stayForStatus(referenceDate: Date, status: HotelReservationStatus) {
  const start = status === HotelReservationStatus.PendingPayment ? addDays(referenceDate, 60)
    : status === HotelReservationStatus.Confirmed ? addDays(referenceDate, 30)
      : status === HotelReservationStatus.Completed ? addDays(referenceDate, -40)
        : status === HotelReservationStatus.Expired ? addDays(referenceDate, 90) : addDays(referenceDate, 120);
  const checkIn = isoDate(start);
  const checkOut = isoDate(addDays(start, 3));
  return { checkIn, checkOut, nights: 3 };
}

function bookingCreatedAt(referenceDate: Date, status: FlightBookingStatus): Date {
  if (status === FlightBookingStatus.PendingPayment) return new Date(referenceDate.getTime() - 2 * 60_000);
  if (status === FlightBookingStatus.Completed) return new Date(referenceDate.getTime() - 90 * DAYS_MS);
  if (status === FlightBookingStatus.Confirmed) return new Date(referenceDate.getTime() - 30 * DAYS_MS);
  if (status === FlightBookingStatus.Expired) return new Date(referenceDate.getTime() - 15 * DAYS_MS);
  return new Date(referenceDate.getTime() - 20 * DAYS_MS);
}

function getPaymentStatus(record: SeedBookingRecord): PaymentStatus {
  if (record.status === FlightBookingStatus.PendingPayment || record.status === HotelReservationStatus.PendingPayment) return PaymentStatus.Pending;
  if (record.status === FlightBookingStatus.Expired || record.status === HotelReservationStatus.Expired) {
    if (record.type === 'flight' && record.group === 24 && record.slot === 1) return PaymentStatus.Failed;
    if (record.type === 'hotel' && record.index === 180) return PaymentStatus.Failed;
    return PaymentStatus.Cancelled;
  }
  return PaymentStatus.Succeeded;
}

function getRefundSpec(record: SeedBookingRecord): { reason: RefundReason; status: RefundStatus } | null {
  if (record.status === FlightBookingStatus.Cancelled || record.status === HotelReservationStatus.Cancelled) {
    return { reason: record.type === 'flight' && record.group === 48 ? RefundReason.FlightCancelledByAirline : RefundReason.UserCancellation,
      status: [RefundStatus.Pending, RefundStatus.Refunded, RefundStatus.Failed][(record.index ?? (record.group ?? 0)) % 3] };
  }
  return null;
}

async function buildPolicySnapshot(record: SeedBookingRecord, models: DemoSeedModels, currency: string): Promise<Record<string, unknown>> {
  if (record.type === 'hotel') {
    const hotel = await models.hotels.findById(record.hotelId).lean().exec();
    if (!hotel) throw new Error('Hotel booking policy fixture has no hotel');
    return { bookingType: PolicyBookingType.Hotel, hotelId: hotel._id.toString(), hotelName: hotel.name,
      policies: { checkInTime: hotel.checkInTime, checkOutTime: hotel.checkOutTime,
        cancellationPolicy: { configured: true, version: hotel.cancellationPolicy?.version ?? 0, tiers: hotel.cancellationPolicy?.tiers ?? [] } } };
  }
  const flight = await models.flights.findById(record.flightId).lean().exec();
  const airline = flight ? await models.airlines.findById(flight.airlineId).lean().exec() : null;
  const cabin = flight?.cabins.find((item) => item._id.equals(record.cabinId!));
  if (!flight || !airline || !cabin) throw new Error('Flight booking policy fixture has incomplete references');
  const tiers = airline.cancellationPolicy?.tiers ?? [];
  const baggage = airline.baggagePolicy;
  return { bookingType: PolicyBookingType.Flight, segments: [{ direction: 'outbound', flightNumber: flight.flightNumber,
    airlineName: airline.name,
    cancellationPolicy: { airlineId: airline._id.toString(), configured: Boolean(airline.cancellationPolicy),
      version: airline.cancellationPolicy?.version ?? 0, tiers, updatedAt: airline.cancellationPolicy?.updatedAt?.toISOString() ?? null },
    baggagePolicy: { flightId: flight._id.toString(), cabinId: cabin._id.toString(), freeBaggageAllowance: cabin.freeBaggageAllowance,
      source: baggage ? 'airline' : 'none', extraBagPrice: baggage?.extraBagPrice ?? null, currency: baggage?.currency ?? currency,
      maxExtraBagsPerPassenger: baggage?.maxExtraBagsPerPassenger ?? 0, maxWeightPerBagKg: cabin.maxBaggageWeightKg } }] };
}

async function seedItineraries(models: DemoSeedModels, input: {
  registered: { email: string; id: Types.ObjectId; spec: SeedAccountSpec }[]; attractions: Attraction[];
  cityById: Map<string, City>; countries: Map<string, Country>; flightRecords: SeedBookingRecord[]; hotelRecords: SeedBookingRecord[];
  currency: string; referenceDate: Date; increment: (collection: string, didInsert: boolean) => void;
}): Promise<Types.ObjectId[]> {
  const ids: Types.ObjectId[] = [];
  for (let index = 0; index < 24; index += 1) {
    const user = input.registered[index % input.registered.length];
    const cityId = DEMO_CITIES[index % DEMO_CITIES.length];
    const city = input.cityById.get(cityId)!;
    const id = deterministicId('itinerary', String(index + 1).padStart(3, '0'));
    ids.push(id);
    const dayCount = index === 23 ? 60 : 1 + index % 5;
    const days = Array.from({ length: dayCount }, (_, dayIndex) => {
      const selectedCityId = DEMO_CITIES[(index + dayIndex) % DEMO_CITIES.length];
      const [costCurrency, food, accommodation, localTransport, activities] = ITINERARY_DAILY_COSTS[selectedCityId];
      const attraction = input.attractions.find((item) => item.city_id === selectedCityId);
      const dayId = deterministicId('itinerary-day', `${index}:${dayIndex}`);
      const activityId = deterministicId('itinerary-activity', `${index}:${dayIndex}`);
      const budgetId = deterministicId('itinerary-budget', `${index}:${dayIndex}`);
      return {
        _id: dayId,
        bookingLinks: [],
        cityId: selectedCityId,
        notes: index === 23 && dayIndex === 0 ? 'A longer sample plan for checking scroll position and day navigation.' : '',
        activities: dayIndex === 0 ? [{ _id: activityId,
          name: attraction?.name ?? 'Explore the old town',
          description: index === 22 && dayIndex === 0
            ? 'A full-day walk through the historic district with time for a market visit, a local lunch, and a relaxed evening. Special details: Café, Straße, القاهرة, 東京, and ✨.'
            : `Visit ${attraction?.name ?? 'a local neighbourhood'} and leave time to explore at your own pace.`,
          time: '10:00', cost: Types.Decimal128.fromString(String(activities)), costCurrency,
          ...(attraction ? { attractionId: attraction.attraction_id } : {}) }] : [],
        budgetEntries: [
          { _id: budgetId, category: BUDGET_CATEGORIES[0], amount: Types.Decimal128.fromString(String(food)), currency: costCurrency },
          ...(dayCount > 1 && dayIndex < dayCount - 1 ? [{
            _id: deterministicId('itinerary-budget', `${index}:${dayIndex}:accommodation`),
            category: BUDGET_CATEGORIES[1], amount: Types.Decimal128.fromString(String(accommodation)), currency: costCurrency,
          }] : []),
          { _id: deterministicId('itinerary-budget', `${index}:${dayIndex}:transport`), category: BUDGET_CATEGORIES[2], amount: Types.Decimal128.fromString(String(localTransport)), currency: costCurrency },
          { _id: deterministicId('itinerary-budget', `${index}:${dayIndex}:activities`), category: BUDGET_CATEGORIES[3], amount: Types.Decimal128.fromString(String(activities)), currency: costCurrency },
        ],
      };
    });
    const transportCosts: TransportCost[] = dayCount >= 2 ? [{
      _id: deterministicId('transport-cost', String(index)), mode: 'Train', fromCityId: cityId,
      toCityId: DEMO_CITIES[(index + 1) % DEMO_CITIES.length], amount: Types.Decimal128.fromString('45.00'),
      currency: ITINERARY_DAILY_COSTS[cityId][0], dayId: days[0]._id,
    } as TransportCost] : [];
    const publicVisibility = index % 3 === 0;
    const flight = input.flightRecords.find((record) => record.userId.equals(user.id));
    const hotel = input.hotelRecords.find((record) => record.userId.equals(user.id));
    if (index < 8 && flight && days[0]) (days[0].bookingLinks as unknown[]).push({ _id: deterministicId('itinerary-booking-link', `${index}:f`), bookingType: 'flight', bookingId: flight.id });
    if (index < 8 && hotel && days[0]) (days[0].bookingLinks as unknown[]).push({ _id: deterministicId('itinerary-booking-link', `${index}:h`), bookingType: 'hotel', bookingId: hotel.id });
    input.increment('itineraries', await seedDocument(models.itineraries, 'itinerary', String(index + 1), {
      _id: id, title: index === 23 ? 'A sixty-day rail and city exploration plan across Europe and Asia' : `${city.name} ${['weekend', 'family', 'food', 'museum'][index % 4]} plan ${String(index + 1).padStart(2, '0')}`,
      countries: [...new Set(days.map((day) => input.cityById.get(day.cityId)?.country_code).filter((code): code is string => Boolean(code)))], startDate: addDays(input.referenceDate, 30 + index), ownerId: user.id,
      visibility: publicVisibility ? 'Public' : 'Private', isHidden: index === 21, hiddenAt: index === 21 ? new Date(input.referenceDate.getTime() - DAYS_MS) : null,
      hiddenBy: index === 21 ? deterministicId('user', 'admin@example.com') : null,
      days, transportCosts, numberOfDays: dayCount, cityIds: [...new Set(days.map((day) => day.cityId))],
      ...(index === 7 ? { attribution: { sourceItineraryId: ids[0], authorId: input.registered[0].id, authorName: input.registered[0].spec.name } } : {}),
      createdAt: new Date(input.referenceDate.getTime() - 100 * DAYS_MS + index * 1000),
      updatedAt: new Date(input.referenceDate.getTime() - 10 * DAYS_MS + index * 1000),
    }));
  }
  return ids;
}

async function seedBlog(models: DemoSeedModels, input: { registered: { email: string; id: Types.ObjectId; spec: SeedAccountSpec }[]; itineraryIds: Types.ObjectId[]; referenceDate: Date; increment: (collection: string, didInsert: boolean) => void }) {
  const postIds: string[] = [];
  const commentCounts = new Map<string, number>();
  const likeCounts = new Map<string, number>();
  for (let index = 0; index < 40; index += 1) {
    const author = input.registered[index % input.registered.length];
    const id = deterministicId('blog-post', String(index + 1)).toString();
    postIds.push(id);
    const status = index % 5 === 0 ? BlogPostStatus.Draft : BlogPostStatus.Published;
    const hidden = index === 37;
    const deletedAt = index === 38 ? new Date(input.referenceDate.getTime() - DAYS_MS) : null;
    const commentCount = status === BlogPostStatus.Published && !deletedAt ? index % 4 : 0;
    const likeCount = status === BlogPostStatus.Published && !deletedAt ? index % 7 : 0;
    commentCounts.set(id, commentCount);
    likeCounts.set(id, likeCount);
    input.increment('blog_posts', await seedDocument(models.blogPosts, 'blog-post', String(index + 1), {
      _id: new Types.ObjectId(id),
      title: index === 39 ? 'A long weekend in Frankfurt: museums, cafés, and a quiet walk beside the Main' : `${['A morning in', 'Notes from', 'A family route through', 'Food stops around'][index % 4]} ${DEMO_CITIES[index % DEMO_CITIES.length].replace('_', ' ')} ${index + 1}`,
      body: index === 39
        ? 'Begin with a slow breakfast, visit the Römerberg before the busiest hours, and leave a generous break before the museum afternoon. Check local opening times before setting out. The plan is intentionally flexible, with practical notes for public transport and a quieter walk at the end of the day.'
        : `A practical sample travel note for ${DEMO_CITIES[index % DEMO_CITIES.length].replace('_', ' ')}. Start early, check opening hours, and keep time for a meal near the route. This fictional post exists to exercise search, tags, pagination, and post detail states in a local test database.`,
      tags: [DEMO_CITIES[index % DEMO_CITIES.length], ['Food', 'Museums', 'Family', 'Weekend'][index % 4]],
      images: [], status, authorId: author.id.toString(), itineraryId: index % 6 === 0 ? input.itineraryIds[index % input.itineraryIds.length].toString() : null,
      likeCount, commentCount, deletedAt, isHidden: hidden, hiddenAt: hidden ? new Date(input.referenceDate.getTime() - DAYS_MS) : null,
      hiddenBy: hidden ? deterministicId('user', 'admin@example.com').toString() : null,
      createdAt: new Date(input.referenceDate.getTime() - (80 - index) * DAYS_MS), updatedAt: new Date(input.referenceDate.getTime() - (80 - index) * DAYS_MS),
    }));
  }
  for (let postIndex = 0; postIndex < postIds.length; postIndex += 1) {
    const postId = postIds[postIndex];
    for (let index = 0; index < (commentCounts.get(postId) ?? 0); index += 1) {
      const author = input.registered[(postIndex + index + 1) % input.registered.length];
      const content = index === 2 ? 'مقال مفيد عن رحلة هادئة. Sehr schön geplant — besonders der Hinweis zum Museum.'
        : index === 1 ? 'Saved this route for a future weekend. The timing notes are helpful.'
          : 'Thanks for sharing a clear and useful itinerary.';
      input.increment('blog_comments', await seedDocument(models.blogComments, 'blog-comment', `${postId}:${index}`, {
        _id: deterministicId('blog-comment', `${postId}:${index}`), postId, authorId: author.id.toString(), content,
        isHidden: false, hiddenAt: null, hiddenBy: null, createdAt: new Date(input.referenceDate.getTime() - 5 * DAYS_MS + index * 1000),
        updatedAt: new Date(input.referenceDate.getTime() - 5 * DAYS_MS + index * 1000),
      }));
    }
    for (let index = 0; index < (likeCounts.get(postId) ?? 0); index += 1) {
      const user = input.registered[(postIndex + index + 2) % input.registered.length];
      input.increment('blog_likes', await seedDocument(models.blogLikes, 'blog-like', `${postId}:${user.id}`, {
        _id: deterministicId('blog-like', `${postId}:${user.id}`), postId, userId: user.id.toString(),
        createdAt: new Date(input.referenceDate.getTime() - 4 * DAYS_MS), updatedAt: new Date(input.referenceDate.getTime() - 4 * DAYS_MS),
      }));
    }
  }
}

async function seedFavourites(models: DemoSeedModels, input: { registered: { email: string; id: Types.ObjectId; spec: SeedAccountSpec }[]; hotelIds: Types.ObjectId[]; itineraryIds: Types.ObjectId[]; increment: (collection: string, didInsert: boolean) => void }) {
  for (let index = 0; index < 32; index += 1) {
    const user = input.registered[index % input.registered.length];
    const type = index % 2 === 0 ? FavouriteType.Hotel : FavouriteType.Itinerary;
    const itemId = type === FavouriteType.Hotel ? input.hotelIds[index % input.hotelIds.length] : input.itineraryIds[index % input.itineraryIds.length];
    input.increment('favourites', await seedDocument(models.favourites, 'favourite', `${user.id}:${type}:${itemId}`, {
      _id: deterministicId('favourite', `${user.id}:${type}:${itemId}`), ownerId: user.id, type, itemId,
      savedAt: new Date(Date.UTC(2026, 4, 1 + index)),
    }));
  }
}

async function seedNotifications(models: DemoSeedModels, input: { accountIds: { email: string; id: Types.ObjectId; spec: SeedAccountSpec }[]; flightRecords: SeedBookingRecord[]; hotelRecords: SeedBookingRecord[]; referenceDate: Date; increment: (collection: string, didInsert: boolean) => void }) {
  const suspended = input.accountIds.find(({ email }) => email === 'traveler.suspended@example.com')!;
  input.increment('notifications', await seedDocument(models.notifications, 'notification', 'suspended-account', {
    _id: deterministicId('notification', 'suspended-account'), userId: suspended.id.toString(), type: NotificationType.AccountSuspension,
    category: NotificationCategory.Account, title: 'Account suspended', message: 'This sample account is suspended for local authorization testing.',
    eventId: 'seed-account-suspension', readAt: null, createdAt: new Date(input.referenceDate.getTime() - DAYS_MS), updatedAt: new Date(input.referenceDate.getTime() - DAYS_MS),
  }));
  for (let index = 0; index < 12; index += 1) {
    const user = input.accountIds.filter(({ spec }) => spec.role === UserRole.RegisteredUser)[index];
    const relatedBooking = input.flightRecords.find((record) => record.userId.equals(user.id));
    const type = relatedBooking?.status === FlightBookingStatus.Confirmed ? NotificationType.BookingConfirmation : NotificationType.FlightScheduleChange;
    input.increment('notifications', await seedDocument(models.notifications, 'notification', `traveler:${index}`, {
      _id: deterministicId('notification', `traveler:${index}`), userId: user.id.toString(), type,
      category: type === NotificationType.BookingConfirmation ? NotificationCategory.Booking : NotificationCategory.Flight,
      title: type === NotificationType.BookingConfirmation ? 'Booking confirmed' : 'Flight schedule updated',
      message: type === NotificationType.BookingConfirmation ? 'Your sample booking has been confirmed.' : 'A sample schedule update is available to review.',
      eventId: `seed-event-${index}`, ...(relatedBooking ? { bookingId: relatedBooking.id.toString() } : {}), readAt: index % 3 === 0 ? new Date(input.referenceDate.getTime() - 60_000) : null,
      createdAt: new Date(input.referenceDate.getTime() - index * 60_000), updatedAt: new Date(input.referenceDate.getTime() - index * 60_000),
    }));
  }
}

async function seedReports(models: DemoSeedModels, input: { registered: { email: string; id: Types.ObjectId; spec: SeedAccountSpec }[]; itineraryIds: Types.ObjectId[]; increment: (collection: string, didInsert: boolean) => void }) {
  const posts = await models.blogPosts.find({}).select('_id').sort({ _id: 1 }).limit(4).lean().exec();
  const types = ['post', 'itinerary', 'comment', 'review'] as const;
  for (let index = 0; index < 4; index += 1) {
    const contentId = index === 0 ? posts[0]?._id.toString() : index === 1 ? input.itineraryIds[1].toString() : index === 2
      ? (await models.blogComments.findOne({}).select('_id').lean().exec())?._id.toString()
      : (await models.hotelReviews.findOne({}).select('_id').lean().exec())?._id.toString();
    if (!contentId) continue;
    const reporter = input.registered[90 + index];
    input.increment('content_reports', await seedDocument(models.reports, 'content-report', `${reporter.id}:${types[index]}:${contentId}`, {
      _id: deterministicId('content-report', `${reporter.id}:${types[index]}:${contentId}`), reporterId: reporter.id.toString(),
      contentType: types[index], contentId, reason: `Sample report ${index + 1}: please review this item for the local moderation workflow.`,
      status: index === 3 ? ReportStatus.Resolved : ReportStatus.Open,
      resolvedAt: index === 3 ? new Date(Date.UTC(2026, 10, 1)) : null,
      resolvedBy: index === 3 ? deterministicId('user', 'admin@example.com').toString() : null,
      resolutionAction: index === 3 ? 'dismissed' : null,
      createdAt: new Date(Date.UTC(2026, 10, 10 + index)), updatedAt: new Date(Date.UTC(2026, 10, 10 + index)),
    }));
  }
}

function dateInZone(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '00';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function addDays(date: Date, days: number): Date { return new Date(date.getTime() + days * DAYS_MS); }
function isoDate(date: Date): string { return date.toISOString().slice(0, 10); }
function referenceCode(namespace: string, number: number): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const digest = createHash('sha256').update(`${namespace}:${number}`).digest();
  return Array.from({ length: 8 }, (_, index) => alphabet[digest[index] % alphabet.length]).join('');
}
function collectionName(modelName: string): string {
  const overrides: Record<string, string> = {
    countries: 'countries', cities: 'cities', airports: 'airports', attractions: 'attractions', users: 'users',
    authSessions: 'auth_sessions', airlines: 'airlines', flights: 'flights', flightSeatAssignments: 'flight_seat_assignments',
    flightBookings: 'flight_bookings', hotels: 'hotels', hotelRooms: 'hotel_rooms', hotelReservations: 'hotel_reservations',
    hotelReviews: 'reviews', payments: 'payments', policyAcceptances: 'booking_policy_acceptances', refunds: 'refunds',
    blogPosts: 'blog_posts', blogComments: 'blog_comments', blogLikes: 'blog_likes', itineraries: 'itineraries',
    favourites: 'favourites', notifications: 'notifications', reports: 'content_reports', mediaAssets: 'media_assets', auditLogs: 'admin_audit_logs',
  };
  return overrides[modelName] ?? modelName;
}
function allBookingsForVerify(flights: { _id: Types.ObjectId; userId: Types.ObjectId; totalAmount: { value: number; currency: string } }[], hotels: { _id: Types.ObjectId; userId: Types.ObjectId; totalAmount: { value: number; currency: string } }[]) {
  return [...flights.map((item) => ({ id: item._id, userId: item.userId, total: item.totalAmount.value, currency: item.totalAmount.currency, type: 'flight' as const })),
    ...hotels.map((item) => ({ id: item._id, userId: item.userId, total: item.totalAmount.value, currency: item.totalAmount.currency, type: 'hotel' as const }))];
}
function itineraryIdsFrom(items: { _id: Types.ObjectId }[]) { return new Set(items.map((item) => item._id.toString())); }
function reviewRowsExpected(hotels: { _id: Types.ObjectId }[]): number { return Math.min(20, Math.max(0, hotels.length)); }
