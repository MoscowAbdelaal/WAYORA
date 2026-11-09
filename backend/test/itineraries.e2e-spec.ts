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

// Exercise the real controller, guards, service and ownership policy without Atlas.
describe('Itinerary authorization (HTTP)', () => {
  let app: INestApplication<App>;
  const ownerId = new Types.ObjectId();
  const otherId = new Types.ObjectId();
  const itineraryId = new Types.ObjectId();
  const input = { title: 'Egypt trip', countries: ['EG'], startDate: '2026-12-01' };
  let itinerary: { _id: Types.ObjectId; ownerId: Types.ObjectId; title: string; save: jest.Mock };
  let model: { create: jest.Mock; findById: jest.Mock; findByIdAndDelete: jest.Mock };

  beforeEach(async () => {
    itinerary = { _id: itineraryId, ownerId, title: input.title, save: jest.fn() };
    itinerary.save.mockResolvedValue(itinerary);
    model = {
      create: jest.fn(async (value) => ({ _id: itineraryId, ...value })),
      findById: jest.fn(() => ({ exec: jest.fn().mockResolvedValue(itinerary) })),
      findByIdAndDelete: jest.fn(() => ({ exec: jest.fn().mockResolvedValue(itinerary) })),
    };
    const fixture = await Test.createTestingModule({
      imports: [AuthorizationModule],
      controllers: [ItinerariesController],
      providers: [
        ItinerariesService,
        AccessTokenGuard,
        { provide: getModelToken(Itinerary.name), useValue: model },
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
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
    await app.init();
  });

  afterEach(async () => app.close());

  it.each(Object.values(UserRole))('%s can create, edit and delete their own itinerary', async (role) => {
    const cookie = `access_token=${Object.values(UserRole).indexOf(role)}:owner`;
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
      .set('Cookie', 'access_token=1:owner').send({ ...input, ownerId: otherId.toString() }).expect(400);
    await request(app.getHttpServer()).patch(`/api/itineraries/${itineraryId}`)
      .set('Cookie', 'access_token=1:owner').send({ ownerId: otherId.toString() }).expect(400);
    expect(model.create).not.toHaveBeenCalled();
    expect(model.findById).not.toHaveBeenCalled();
  });

  it('keeps forced-password-change restrictions', async () => {
    await request(app.getHttpServer()).post('/api/itineraries')
      .set('Cookie', 'access_token=1:forced').send(input).expect(403);
    expect(model.create).not.toHaveBeenCalled();
  });
});
