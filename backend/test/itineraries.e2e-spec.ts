import { INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import request from 'supertest';
import { App } from 'supertest/types';
import { ItinerariesController } from '../src/itineraries/itineraries.controller';
import { ItinerariesService } from '../src/itineraries/itineraries.service';
import { Itinerary } from '../src/itineraries/schemas/itinerary.schema';
import { AccessTokenGuard } from '../src/modules/auth/access-token.guard';
import { AuthSessionService } from '../src/modules/auth/auth-session.service';
import { UserRole } from '../src/modules/auth/schemas/user.schema';
import { AuthorizationModule } from '../src/modules/authorization/authorization.module';
import { Country } from '../src/common/reference/country.schema';
import { City } from '../src/common/reference/city.schema';

// Exercise the real controller, guards, service and ownership policy without Atlas.
describe('Itinerary authorization (HTTP)', () => {
  let app: INestApplication<App>;
  const ownerId = new Types.ObjectId();
  const otherId = new Types.ObjectId();
  const itineraryId = new Types.ObjectId();
  const input = { title: 'Egypt trip', countries: ['EG'], startDate: '2026-12-01' };
  let itinerary: { _id: Types.ObjectId; ownerId: Types.ObjectId; title: string; save: jest.Mock };
  let model: { create: jest.Mock; findById: jest.Mock; findByIdAndDelete: jest.Mock; find: jest.Mock; findOne: jest.Mock; countDocuments: jest.Mock; findOneAndUpdate: jest.Mock };

  beforeEach(async () => {
    itinerary = { _id: itineraryId, ownerId, title: input.title, save: jest.fn() };
    itinerary.save.mockResolvedValue(itinerary);
    model = {
      create: jest.fn(async (value) => ({ _id: itineraryId, ...value })),
      findById: jest.fn(() => ({ exec: jest.fn().mockResolvedValue(itinerary) })),
      findByIdAndDelete: jest.fn(() => ({ exec: jest.fn().mockResolvedValue(itinerary) })),
      find: jest.fn(), findOne: jest.fn(), countDocuments: jest.fn(),
      findOneAndUpdate: jest.fn(),
    };
    const fixture = await Test.createTestingModule({
      imports: [AuthorizationModule],
      controllers: [ItinerariesController],
      providers: [
        ItinerariesService,
        AccessTokenGuard,
        { provide: getModelToken(Itinerary.name), useValue: model },
        { provide: getModelToken(Country.name), useValue: {
          find: jest.fn(() => ({ lean: () => ({ exec: async () => [{ code: 'EG', name: 'Seeded Egypt' }] }) })),
          findOne: jest.fn(() => ({ lean: () => ({ exec: async () => ({ code: 'EG', name: 'Seeded Egypt' }) }) })),
        } },
        { provide: getModelToken(City.name), useValue: {
          findOne: jest.fn((filter: { city_id: string }) => ({ lean: () => ({ exec: async () => filter.city_id === 'cairo' ? { city_id: 'cairo', name: 'Cairo', country_code: 'EG' } : null }) })),
          find: jest.fn(() => ({ lean: () => ({ exec: async () => [{ city_id: 'cairo', name: 'Cairo', country_code: 'EG' }] }) })),
        } },
        { provide: AuthSessionService, useValue: {
          authenticateAccessToken: jest.fn(async (token: string) => {
            const [roleIndex, identity] = token.split(':');
            const role = Object.values(UserRole)[Number(roleIndex)];
            if (!role || token === 'invalid') throw new UnauthorizedException();
            return {
              id: (identity === 'other' ? otherId : ownerId).toString(),
              role, name: 'Test', email: 'test@example.com',
              mustChangePassword: identity === 'forced',
            };
          }),
        } },
      ],
    }).compile();
    app = fixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true, transformOptions: { enableImplicitConversion: true } }));
    await app.init();
  });

  afterEach(async () => app.close());

  it('Registered Users can create, edit and delete their own itinerary', async () => {
    const cookie = `access_token=${Object.values(UserRole).indexOf(UserRole.RegisteredUser)}:owner`;
    const created = await request(app.getHttpServer()).post('/api/itineraries')
      .set('Cookie', cookie).send(input).expect(201);
    expect(created.body.ownerId).toBe(ownerId.toString());
    expect(model.create).toHaveBeenCalledWith({ ...input, ownerId });
    await request(app.getHttpServer()).patch(`/api/itineraries/${itineraryId}`)
      .set('Cookie', cookie).send({ title: 'Updated' }).expect(200);
    expect(itinerary.save).toHaveBeenCalledTimes(1);
    await request(app.getHttpServer()).delete(`/api/itineraries/${itineraryId}`)
      .set('Cookie', cookie).expect(200, { deleted: true });
    expect(model.findByIdAndDelete).toHaveBeenCalledWith(itineraryId);
  });

  it.each([UserRole.Administrator, UserRole.HotelModerator, UserRole.AirlineModerator])(
    '%s cannot create an itinerary',
    async (role) => {
      const cookie = `access_token=${Object.values(UserRole).indexOf(role)}:owner`;
      await request(app.getHttpServer()).post('/api/itineraries')
        .set('Cookie', cookie).send(input).expect(403);
      expect(model.create).not.toHaveBeenCalled();
    },
  );

  it.each(Object.values(UserRole))('%s cannot edit or delete another owner\'s itinerary', async (role) => {
    const cookie = `access_token=${Object.values(UserRole).indexOf(role)}:other`;
    await request(app.getHttpServer()).patch(`/api/itineraries/${itineraryId}`)
      .set('Cookie', cookie).send({ title: 'Denied' }).expect(404);
    await request(app.getHttpServer()).delete(`/api/itineraries/${itineraryId}`)
      .set('Cookie', cookie).expect(404);
    expect(itinerary.save).not.toHaveBeenCalled();
    expect(model.findByIdAndDelete).not.toHaveBeenCalled();
  });

  it.each(['', 'access_token=invalid'])('rejects missing or invalid authentication (%s)', async (cookie) => {
    await request(app.getHttpServer()).post('/api/itineraries').set('Cookie', cookie).send(input).expect(401);
    await request(app.getHttpServer()).patch(`/api/itineraries/${itineraryId}`)
      .set('Cookie', cookie).send({ title: 'Denied' }).expect(401);
    await request(app.getHttpServer()).delete(`/api/itineraries/${itineraryId}`)
      .set('Cookie', cookie).expect(401);
    expect(model.create).not.toHaveBeenCalled();
    expect(model.findById).not.toHaveBeenCalled();
  });

  it('rejects client-supplied ownership on creation and update', async () => {
    await request(app.getHttpServer()).post('/api/itineraries')
      .set('Cookie', 'access_token=0:owner').send({ ...input, ownerId: otherId.toString() }).expect(400);
    await request(app.getHttpServer()).patch(`/api/itineraries/${itineraryId}`)
      .set('Cookie', 'access_token=1:owner').send({ ownerId: otherId.toString() }).expect(400);
    expect(model.create).not.toHaveBeenCalled();
    expect(model.findById).not.toHaveBeenCalled();
  });

  it('keeps forced-password-change restrictions', async () => {
    await request(app.getHttpServer()).post('/api/itineraries')
      .set('Cookie', 'access_token=0:forced').send(input).expect(403);
    expect(model.create).not.toHaveBeenCalled();
  });

  it('requires authentication for listing and details', async () => {
    await request(app.getHttpServer()).get('/api/itineraries').expect(401);
    await request(app.getHttpServer()).get(`/api/itineraries/${itineraryId}`).expect(401);
  });

  it('requires authentication for day creation and editing', async () => {
    await request(app.getHttpServer()).post(`/api/itineraries/${itineraryId}/days`).send({ cityId: 'cairo' }).expect(401);
    await request(app.getHttpServer()).patch(`/api/itineraries/${itineraryId}/days/${new Types.ObjectId()}`).send({ notes: 'no' }).expect(401);
  });

  it('requires authentication for deleting a day', async () => {
    await request(app.getHttpServer()).delete(`/api/itineraries/${itineraryId}/days/${new Types.ObjectId()}`).send({ confirm: true }).expect(401);
  });

  it.each([{}, { confirm: false }, { confirm: 'true' }, { confirm: 1 }, { confirm: null }, { confirm: true, ownerId: 'spoofed' }])('rejects invalid day deletion confirmation %j', async (body) => {
    await request(app.getHttpServer()).delete(`/api/itineraries/${itineraryId}/days/${new Types.ObjectId()}`)
      .set('Cookie', 'access_token=1:owner').send(body).expect(400);
    expect(model.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it.each(Object.values(UserRole))('%s may delete own days but cannot delete another owner\'s days', async (role) => {
    const dayId = new Types.ObjectId();
    const row = { ...input, _id: itineraryId, ownerId, days: [{ _id: dayId, cityId: 'cairo', notes: '' }] };
    model.findOne.mockImplementation((filter: { ownerId: Types.ObjectId }) => ({ lean: () => ({ exec: async () => filter.ownerId.equals(ownerId) ? row : null }) }));
    model.findOneAndUpdate.mockReturnValue({ lean: () => ({ exec: async () => ({ ...row, days: [], cityIds: [], numberOfDays: 0 }) }) });
    await request(app.getHttpServer()).delete(`/api/itineraries/${itineraryId}/days/${dayId}`)
      .set('Cookie', `access_token=${Object.values(UserRole).indexOf(role)}:owner`).send({ confirm: true }).expect(200);
    model.findOneAndUpdate.mockClear();
    await request(app.getHttpServer()).delete(`/api/itineraries/${itineraryId}/days/${dayId}`)
      .set('Cookie', `access_token=${Object.values(UserRole).indexOf(role)}:other`).send({ confirm: true }).expect(404);
    expect(model.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it.each([{ cityId: 'cairo', dayNumber: 8 }, { cityId: 'cairo', date: '2026-12-20' }, { cityId: 5 }, { cityId: '' }, { cityId: null }, { cityId: 'cairo', notes: 42 }, { cityId: 'cairo', notes: null }])('rejects invalid day creation payload %j', async (body) => {
    await request(app.getHttpServer()).post(`/api/itineraries/${itineraryId}/days`)
      .set('Cookie', 'access_token=1:owner').send(body).expect(400);
    expect(model.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it.each([{ cityId: null }, { notes: null }, { cityId: 5 }, { notes: true }, { dayNumber: 4 }])('rejects invalid day editing payload %j', async (body) => {
    await request(app.getHttpServer()).patch(`/api/itineraries/${itineraryId}/days/${new Types.ObjectId()}`)
      .set('Cookie', 'access_token=1:owner').send(body).expect(400);
    expect(model.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('rejects a missing city identifier on day creation', async () => {
    await request(app.getHttpServer()).post(`/api/itineraries/${itineraryId}/days`)
      .set('Cookie', 'access_token=1:owner').send({ notes: 'Missing city' }).expect(400);
    expect(model.findOne).not.toHaveBeenCalled();
    expect(model.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('returns HTTP 400 when attempting to append day 61', async () => {
    const row = { ...input, _id: itineraryId, ownerId, days: Array.from({ length: 60 }, () => ({ _id: new Types.ObjectId(), cityId: 'cairo', notes: '' })) };
    model.findOne.mockReturnValue({ lean: () => ({ exec: async () => row }) });
    const result = await request(app.getHttpServer()).post(`/api/itineraries/${itineraryId}/days`)
      .set('Cookie', 'access_token=1:owner').send({ cityId: 'cairo' }).expect(400);
    expect(result.body.message).toContain('60 days');
    expect(model.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it.each(['not-seeded', 'Cairo'])('returns HTTP 400 for unknown canonical city %s on creation and editing', async (cityId) => {
    const dayId = new Types.ObjectId();
    const row = { ...input, _id: itineraryId, ownerId, days: [{ _id: dayId, cityId: 'cairo', notes: '' }] };
    model.findOne.mockReturnValue({ lean: () => ({ exec: async () => row }) });
    await request(app.getHttpServer()).post(`/api/itineraries/${itineraryId}/days`)
      .set('Cookie', 'access_token=1:owner').send({ cityId }).expect(400);
    await request(app.getHttpServer()).patch(`/api/itineraries/${itineraryId}/days/${dayId}`)
      .set('Cookie', 'access_token=1:owner').send({ cityId, notes: 'Rejected' }).expect(400);
    expect(model.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it.each(Object.values(UserRole))('%s can manage owned days and cannot modify another owner\'s days', async (role) => {
    const dayId = new Types.ObjectId();
    const row = { ...input, _id: itineraryId, ownerId, days: [{ _id: dayId, cityId: 'cairo', notes: '' }] };
    model.findOne.mockImplementation((filter: { ownerId: Types.ObjectId }) => ({ lean: () => ({ exec: async () => filter.ownerId.equals(ownerId) ? row : null }) }));
    model.findOneAndUpdate.mockReturnValue({ lean: () => ({ exec: async () => row }) });
    const cookie = `access_token=${Object.values(UserRole).indexOf(role)}:owner`;
    const response = await request(app.getHttpServer()).post(`/api/itineraries/${itineraryId}/days`)
      .set('Cookie', cookie).send({ cityId: 'cairo' }).expect(201);
    expect(response.body.days[0]).toMatchObject({ cityId: 'cairo', dayNumber: 1, date: '2026-12-01', city: { name: 'Cairo' } });
    await request(app.getHttpServer()).patch(`/api/itineraries/${itineraryId}/days/${dayId}`)
      .set('Cookie', cookie).send({ notes: 'Museum' }).expect(200);
    await request(app.getHttpServer()).post(`/api/itineraries/${itineraryId}/days`)
      .set('Cookie', `access_token=${Object.values(UserRole).indexOf(role)}:other`).send({ cityId: 'cairo' }).expect(404);
    await request(app.getHttpServer()).patch(`/api/itineraries/${itineraryId}/days/${dayId}`)
      .set('Cookie', `access_token=${Object.values(UserRole).indexOf(role)}:other`).send({ notes: 'Denied' }).expect(404);
  });

  it.each(Object.values(UserRole))('%s can list and open owned itineraries but cannot guess another owner\'s ID', async (role) => {
    const cookie = `access_token=${Object.values(UserRole).indexOf(role)}:owner`;
    const row = { ...input, _id: itineraryId, ownerId, updatedAt: new Date() };
    const chain = { sort: jest.fn(), skip: jest.fn(), limit: jest.fn(), lean: jest.fn(), exec: jest.fn().mockResolvedValue([row]) };
    for (const key of ['sort', 'skip', 'limit', 'lean'] as const) chain[key].mockReturnValue(chain);
    model.find.mockReturnValue(chain);
    model.countDocuments.mockReturnValue({ exec: async () => 1 });
    model.findOne.mockImplementation((filter: { ownerId: Types.ObjectId }) => ({ lean: () => ({ exec: async () => filter.ownerId.equals(ownerId) ? row : null }) }));
    const result = await request(app.getHttpServer()).get('/api/itineraries').set('Cookie', cookie).expect(200);
    expect(result.body).toMatchObject({ total: 1, page: 1, limit: 10, totalPages: 1 });
    expect(result.body.items[0]).toMatchObject({
      title: input.title,
      countries: [{ code: 'EG', name: 'Seeded Egypt' }],
      startDate: input.startDate,
      days: [],
      numberOfDays: 0,
      visibility: 'Private',
    });
    expect(model.find).toHaveBeenCalledWith({ ownerId });
    expect(chain.sort).toHaveBeenCalledWith({ updatedAt: -1, _id: -1 });
    await request(app.getHttpServer()).get(`/api/itineraries/${itineraryId}`).set('Cookie', cookie).expect(200);
    await request(app.getHttpServer()).get(`/api/itineraries/${itineraryId}`)
      .set('Cookie', `access_token=${Object.values(UserRole).indexOf(role)}:other`).expect(404);
  });

  it.each(['page=0', 'page=1.5', 'limit=51', 'limit=-1', 'ownerId=someone-else'])('rejects invalid or unauthorized list parameters: %s', async (parameters) => {
    await request(app.getHttpServer()).get(`/api/itineraries?${parameters}`)
      .set('Cookie', 'access_token=1:owner').expect(400);
  });
});
