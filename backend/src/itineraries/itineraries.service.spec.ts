import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Model, Types } from 'mongoose';
import type { AuthenticatedUser } from '../modules/auth/auth-session.service';
import { UserRole } from '../modules/auth/schemas/user.schema';
import { ResourceAccessPolicy } from '../modules/authorization/resource-access.policy';
import { CreateItineraryDto } from './dto/create-itinerary.dto';
import { UpdateItineraryDto } from './dto/update-itinerary.dto';
import { ItinerariesService } from './itineraries.service';
import { ItineraryDocument } from './schemas/itinerary.schema';

describe('ItinerariesService (ITN-01)', () => {
  const ownerId = new Types.ObjectId().toString();
  const otherUserId = new Types.ObjectId().toString();
  const actor = authenticatedUser(ownerId);
  const createInput: CreateItineraryDto = {
    title: 'Egypt trip',
    countries: ['EG'],
    startDate: '2026-12-01',
  };

  let model: {
    create: jest.Mock;
    findById: jest.Mock;
    findByIdAndDelete: jest.Mock;
  };
  let countries: { find: jest.Mock };
  let service: ItinerariesService;

  beforeEach(() => {
    model = {
      create: jest.fn(),
      findById: jest.fn(),
      findByIdAndDelete: jest.fn(),
    };
    countries = {
      find: jest.fn(() => ({
        lean: () => ({ exec: jest.fn().mockResolvedValue([{ code: 'EG' }, { code: 'AE' }]) }),
      })),
    };
    service = new ItinerariesService(
      model as unknown as Model<ItineraryDocument>,
      new ResourceAccessPolicy(),
      countries as never,
    );
  });

  it('creates an itinerary owned by the authenticated user without adding days', async () => {
    const created = { _id: new Types.ObjectId(), ...createInput };
    model.create.mockResolvedValue(created);

    await expect(service.create(actor, createInput)).resolves.toBe(created);
    expect(model.create).toHaveBeenCalledWith({
      ...createInput,
      ownerId: new Types.ObjectId(ownerId),
    });
  });

  it('rejects country codes missing from the predefined country catalog on create', async () => {
    countries.find.mockReturnValue({
      lean: () => ({ exec: jest.fn().mockResolvedValue([]) }),
    });

    await expect(service.create(actor, createInput)).rejects.toBeInstanceOf(BadRequestException);
    expect(model.create).not.toHaveBeenCalled();
  });

  it('updates an itinerary belonging to the authenticated user', async () => {
    const itinerary = ownedItinerary(ownerId);
    itinerary.save = jest.fn().mockResolvedValue(itinerary);
    model.findById.mockReturnValue(query(itinerary));

    const input: UpdateItineraryDto = { title: 'Updated trip' };
    await expect(
      service.update(itinerary._id.toString(), actor, input),
    ).resolves.toBe(itinerary);
    expect(itinerary.title).toBe(input.title);
    expect(itinerary.save).toHaveBeenCalledTimes(1);
  });

  it('rejects country codes missing from the predefined country catalog on update', async () => {
    countries.find.mockReturnValue({
      lean: () => ({ exec: jest.fn().mockResolvedValue([]) }),
    });
    const itinerary = ownedItinerary(ownerId);
    itinerary.save = jest.fn();
    model.findById.mockReturnValue(query(itinerary));

    await expect(service.update(itinerary._id.toString(), actor, { countries: ['ZZ'] })).rejects.toBeInstanceOf(BadRequestException);
    expect(itinerary.save).not.toHaveBeenCalled();
  });

  it('rejects empty updates', async () => {
    await expect(
      service.update(new Types.ObjectId().toString(), actor, {}),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(model.findById).not.toHaveBeenCalled();
  });

  it('does not allow another user to update the itinerary', async () => {
    const itinerary = ownedItinerary(ownerId);
    model.findById.mockReturnValue(query(itinerary));

    await expect(
      service.update(itinerary._id.toString(), authenticatedUser(otherUserId), {
        title: 'No access',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('deletes an itinerary belonging to the authenticated user', async () => {
    const itinerary = ownedItinerary(ownerId);
    model.findById.mockReturnValue(query(itinerary));
    model.findByIdAndDelete.mockReturnValue(query(itinerary));

    await expect(
      service.remove(itinerary._id.toString(), actor),
    ).resolves.toEqual({ deleted: true });
    expect(model.findByIdAndDelete).toHaveBeenCalledWith(itinerary._id);
  });

  it('returns not found for malformed or missing itinerary IDs', async () => {
    await expect(
      service.update('invalid-id', actor, { title: 'New title' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    model.findById.mockReturnValue(query(null));
    await expect(
      service.remove(new Types.ObjectId().toString(), actor),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

function authenticatedUser(id: string): AuthenticatedUser {
  return {
    id,
    name: 'Itinerary owner',
    email: 'owner@example.com',
    role: UserRole.RegisteredUser,
    mustChangePassword: false,
  };
}

function ownedItinerary(ownerId: string): ItineraryDocument {
  return {
    _id: new Types.ObjectId(),
    ownerId: new Types.ObjectId(ownerId),
    title: 'Egypt trip',
    countries: ['EG'],
    startDate: new Date('2026-12-01T00:00:00.000Z'),
    save: jest.fn(),
  } as unknown as ItineraryDocument;
}

function query<T>(result: T) {
  return { exec: jest.fn().mockResolvedValue(result) };
}
