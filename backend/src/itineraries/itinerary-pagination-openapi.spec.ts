import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { PublicItinerariesController } from './public-itineraries.controller';
import { ItinerariesService } from './itineraries.service';
import { ListItinerariesQueryDto } from './dto/list-itineraries-query.dto';

describe('Itinerary pagination OpenAPI and validation', () => {
  let app: INestApplication;
  beforeAll(async () => {
    const fixture = await Test.createTestingModule({
      controllers: [PublicItinerariesController],
      providers: [{ provide: ItinerariesService, useValue: {} }],
    }).compile();
    app = fixture.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
  });
  afterAll(async () => app.close());

  it('generates optional integer query schemas with the existing defaults and bounds', () => {
    const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
    expect(document.paths['/api/itineraries/public/search'].get!.parameters).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: 'page', in: 'query', required: false, schema: expect.objectContaining({ type: 'integer', default: 1, minimum: 1 }) }),
      expect.objectContaining({ name: 'limit', in: 'query', required: false, schema: expect.objectContaining({ type: 'integer', default: 10, minimum: 1, maximum: 50 }) }),
    ]));
  });

  it('retains default pagination and converts valid query strings into numbers', async () => {
    expect(plainToInstance(ListItinerariesQueryDto, {})).toMatchObject({ page: 1, limit: 10 });
    const query = plainToInstance(ListItinerariesQueryDto, { page: '2', limit: '50' }, { enableImplicitConversion: true });
    expect(query).toMatchObject({ page: 2, limit: 50 });
    expect(await validate(query)).toHaveLength(0);
  });

  it.each([{ page: '0' }, { page: '1.5' }, { page: 'abc' }, { limit: '0' }, { limit: '51' }, { limit: '2.5' }])('preserves rejection of invalid pagination %j', async (input) => {
    expect((await validate(plainToInstance(ListItinerariesQueryDto, input, { enableImplicitConversion: true }))).length).toBeGreaterThan(0);
  });
});
