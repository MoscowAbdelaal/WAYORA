import { INestApplication, ServiceUnavailableException, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { AirportReferenceService } from '../src/modules/flights/airport-reference.service';
import { AirportsController } from '../src/modules/flights/airports.controller';

describe('Airport reference endpoints (e2e)', () => {
  let app: INestApplication<App>;
  let airports: Record<string, jest.Mock>;
  const list = {
    airports: [{
      iata_code: 'CAI',
      name: 'Cairo International Airport',
      city_id: 'cairo',
      country_code: 'EG',
      time_zone: 'Africa/Cairo',
      city: { city_id: 'cairo', name: 'Cairo' },
      country: { code: 'EG', name: 'Egypt' },
    }],
  };

  beforeEach(async () => {
    airports = { listAirports: jest.fn().mockResolvedValue(list) };
    const moduleFixture = await Test.createTestingModule({
      controllers: [AirportsController],
      providers: [{ provide: AirportReferenceService, useValue: airports }],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }),
    );
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
  });

  afterEach(async () => app.close());

  it('lists the predefined airports publicly without authentication', async () => {
    const response = await request(app.getHttpServer()).get('/api/airports').expect(200);

    expect(response.body).toEqual(list);
    expect(airports.listAirports).toHaveBeenCalledTimes(1);
  });

  it('returns 503 when airport reference data is unavailable', async () => {
    airports.listAirports.mockRejectedValueOnce(
      new ServiceUnavailableException('Airport reference data has not been seeded; run the reference-data seed during setup'),
    );
    const response = await request(app.getHttpServer()).get('/api/airports').expect(503);
    expect(response.body).toMatchObject({ statusCode: 503, path: '/api/airports' });
  });

  it.each([
    ['post', '/api/airports'],
    ['put', '/api/airports'],
    ['patch', '/api/airports'],
    ['delete', '/api/airports'],
    ['put', '/api/airports/CAI'],
    ['patch', '/api/airports/CAI'],
    ['delete', '/api/airports/CAI'],
  ] as const)('exposes no %s route at %s', async (method, path) => {
    await request(app.getHttpServer())[method](path)
      .set('Cookie', 'access_token=access.jwt.token')
      .send({ iata_code: 'XXX', name: 'Invented Airport' })
      .expect(404);
    expect(airports.listAirports).not.toHaveBeenCalled();
  });
});
