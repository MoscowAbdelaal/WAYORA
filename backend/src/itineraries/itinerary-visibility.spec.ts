import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import mongoose, { Types } from 'mongoose';
import { UpdateItineraryDto } from './dto/update-itinerary.dto';
import { ItinerarySchema } from './schemas/itinerary.schema';

describe('ITN-20 visibility validation and defaults', () => {
  it.each(['Public', 'Private'])('accepts exactly %s', async (visibility) => {
    expect(await validate(plainToInstance(UpdateItineraryDto, { visibility }, { enableImplicitConversion: true }))).toHaveLength(0);
  });

  it.each(['public', 'private', '', 'Friends', null, 1, true, ['Public']])('rejects invalid visibility %j with production transformation', async (visibility) => {
    const errors = await validate(plainToInstance(UpdateItineraryDto, { visibility }, { enableImplicitConversion: true }));
    expect(errors.some((error) => error.property === 'visibility')).toBe(true);
  });

  it('defaults newly created model documents to Private', async () => {
    const connection = mongoose.createConnection();
    const Model = connection.model('VisibilityDefaultTest', ItinerarySchema);
    const trip = new Model({ title: 'Trip', countries: ['EG'], startDate: '2026-12-31', ownerId: new Types.ObjectId() });
    expect(trip.visibility).toBe('Private');
    await expect(trip.validate()).resolves.toBeUndefined();
    await connection.destroy();
  });
});
