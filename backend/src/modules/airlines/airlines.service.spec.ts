import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Connection, Model, Types } from 'mongoose';
import type { AuthenticatedUser } from '../auth/auth-session.service';
import { User, UserRole, UserSchema } from '../auth/schemas/user.schema';
import { ResourceAccessPolicy } from '../authorization/resource-access.policy';
import { MediaEntityType, UploadedMediaFile } from '../media/media.constants';
import { MediaUploadService } from '../media/media-upload.service';
import { AirlinesService } from './airlines.service';
import { Airline, AirlineSchema } from './schemas/airline.schema';

jest.setTimeout(120_000);

describe('AirlinesService (FLT-01)', () => {
  let mongo: MongoMemoryServer;
  let connection: Connection;
  let airlines: Model<Airline>;
  let users: Model<User>;
  let media: { upload: jest.Mock; replaceEntityImages: jest.Mock; removeForEntity: jest.Mock };
  let service: AirlinesService;
  let admin: AuthenticatedUser;
  const logo: UploadedMediaFile = { buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47]), mimetype: 'image/png', size: 4 };

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-airlines-test' }).asPromise();
    airlines = connection.model(Airline.name, AirlineSchema) as Model<Airline>;
    users = connection.model(User.name, UserSchema) as Model<User>;
  });

  beforeEach(async () => {
    await connection.dropDatabase();
    await airlines.createIndexes();
    let assetCounter = 0;
    const asset = (entityId: string) => {
      assetCounter += 1;
      return { images: [{ id: `asset-${assetCounter}`, entityId, url: `http://localhost:4000/api/media/files/logo-${assetCounter}.png` }] };
    };
    media = {
      upload: jest.fn(async (_type: MediaEntityType, entityId: string) => asset(entityId)),
      replaceEntityImages: jest.fn(async (_type: MediaEntityType, entityId: string) => asset(entityId)),
      removeForEntity: jest.fn().mockResolvedValue({ message: 'Image removed successfully' }),
    };
    service = new AirlinesService(
      media as unknown as MediaUploadService,
      new ResourceAccessPolicy(),
      airlines,
      users,
    );
    admin = await account(UserRole.Administrator);
  });

  afterAll(async () => {
    await connection?.close();
    await mongo?.stop();
  });

  async function account(role: UserRole, assignedProviderId: Types.ObjectId | null = null): Promise<AuthenticatedUser> {
    const user = await users.create({
      name: `${role} user`,
      email: `${new Types.ObjectId()}@example.com`,
      passwordHash: 'hash',
      role,
      termsAndPrivacyConsent: true,
      assignedProviderId,
    });
    return { id: user.id, name: user.name, email: user.email, role, mustChangePassword: false };
  }

  async function createAirline(code = 'MS', name = 'EgyptAir') {
    return service.create(admin, { name, code }, [logo]);
  }

  describe('create', () => {
    it('stores a valid profile with its GEN-08 logo reference', async () => {
      const created = await createAirline();

      expect(media.upload).toHaveBeenCalledWith(MediaEntityType.AirlineLogo, created.id, admin.id, [logo]);
      expect(created).toEqual({
        id: expect.any(String),
        name: 'EgyptAir',
        code: 'MS',
        logo: { assetId: 'asset-1', url: 'http://localhost:4000/api/media/files/logo-1.png' },
      });
      expect(await airlines.findById(created.id).lean()).toMatchObject({
        name: 'EgyptAir',
        code: 'MS',
        logo: { assetId: 'asset-1', url: expect.stringContaining('/api/media/files/') },
      });
    });

    it('requires a logo and uploads nothing without one', async () => {
      await expect(service.create(admin, { name: 'EgyptAir', code: 'MS' }, undefined)).rejects.toMatchObject({
        response: { errors: [{ field: 'files', messages: ['An airline logo image is required'] }] },
      });
      await expect(service.create(admin, { name: 'EgyptAir', code: 'MS' }, [])).rejects.toBeInstanceOf(BadRequestException);
      expect(media.upload).not.toHaveBeenCalled();
      expect(await airlines.countDocuments()).toBe(0);
    });

    it('propagates GEN-08 logo validation errors without storing a profile', async () => {
      media.upload.mockRejectedValueOnce(new BadRequestException('Only valid JPG and PNG image files are accepted'));
      await expect(createAirline()).rejects.toBeInstanceOf(BadRequestException);
      expect(await airlines.countDocuments()).toBe(0);
    });

    it('rejects a duplicate airline code before uploading the logo', async () => {
      await createAirline('MS');
      media.upload.mockClear();

      await expect(createAirline('MS', 'Another Airline')).rejects.toMatchObject({
        response: { errors: [{ field: 'code' }] },
      });
      expect(media.upload).not.toHaveBeenCalled();
      expect(await airlines.countDocuments()).toBe(1);
    });

    it('removes the uploaded logo if a concurrent create wins the unique code', async () => {
      jest.spyOn(airlines, 'exists').mockResolvedValueOnce(null);
      await airlines.create({ name: 'Existing', code: 'MS', logo: { assetId: 'existing', url: 'http://x/y.png' } });

      await expect(createAirline('MS')).rejects.toBeInstanceOf(ConflictException);
      expect(media.removeForEntity).toHaveBeenCalledWith('asset-1', MediaEntityType.AirlineLogo, expect.any(String));
      expect(await airlines.countDocuments()).toBe(1);
    });
  });

  describe('findById', () => {
    it('returns an existing profile and 404s for unknown or malformed IDs', async () => {
      const created = await createAirline();
      await expect(service.findById(created.id)).resolves.toEqual(created);
      await expect(service.findById(new Types.ObjectId().toString())).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.findById('not-an-id')).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('update', () => {
    it('lets the assigned moderator update name and code', async () => {
      const airline = await createAirline();
      const moderator = await account(UserRole.AirlineModerator, new Types.ObjectId(airline.id));

      const updated = await service.update(moderator, airline.id, { name: 'Egypt Air', code: 'MX' }, undefined);

      expect(updated).toMatchObject({ id: airline.id, name: 'Egypt Air', code: 'MX', logo: airline.logo });
      expect(media.replaceEntityImages).not.toHaveBeenCalled();
    });

    it('replaces the logo through GEN-08 for the assigned moderator', async () => {
      const airline = await createAirline();
      const moderator = await account(UserRole.AirlineModerator, new Types.ObjectId(airline.id));

      const updated = await service.update(moderator, airline.id, {}, [logo]);

      expect(media.replaceEntityImages).toHaveBeenCalledWith(MediaEntityType.AirlineLogo, airline.id, moderator.id, [logo]);
      expect(updated.logo).toEqual({ assetId: 'asset-2', url: 'http://localhost:4000/api/media/files/logo-2.png' });
      expect((await airlines.findById(airline.id).lean())?.logo.assetId).toBe('asset-2');
    });

    it("forbids a moderator from editing another airline's profile", async () => {
      const own = await createAirline('MS');
      const other = await createAirline('EK', 'Emirates');
      const moderator = await account(UserRole.AirlineModerator, new Types.ObjectId(own.id));

      await expect(service.update(moderator, other.id, { name: 'Hijacked' }, [logo]))
        .rejects.toBeInstanceOf(ForbiddenException);
      expect(media.replaceEntityImages).not.toHaveBeenCalled();
      expect((await airlines.findById(other.id).lean())?.name).toBe('Emirates');
    });

    it('forbids a moderator with no airline assignment', async () => {
      const airline = await createAirline();
      const unassigned = await account(UserRole.AirlineModerator);
      await expect(service.update(unassigned, airline.id, { name: 'X' }, undefined))
        .rejects.toBeInstanceOf(ForbiddenException);
    });

    it('ignores client-supplied assignment data and uses the persisted assignment only', async () => {
      const own = await createAirline('MS');
      const other = await createAirline('EK', 'Emirates');
      const moderator = await account(UserRole.AirlineModerator, new Types.ObjectId(own.id));
      const spoofed = { ...moderator, assignedProviderId: other.id } as AuthenticatedUser;

      await expect(service.update(spoofed, other.id, { name: 'Hijacked' }, undefined))
        .rejects.toBeInstanceOf(ForbiddenException);
    });

    it('forbids administrators from editing airline profiles', async () => {
      const airline = await createAirline();
      await expect(service.update(admin, airline.id, { name: 'X' }, undefined)).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('returns 404 when the assigned airline does not exist or the ID is malformed', async () => {
      const missingId = new Types.ObjectId();
      const moderator = await account(UserRole.AirlineModerator, missingId);
      await expect(service.update(moderator, missingId.toString(), { name: 'X' }, undefined))
        .rejects.toBeInstanceOf(NotFoundException);
      await expect(service.update(moderator, 'bad-id', { name: 'X' }, undefined)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('rejects an empty edit', async () => {
      const airline = await createAirline();
      const moderator = await account(UserRole.AirlineModerator, new Types.ObjectId(airline.id));
      await expect(service.update(moderator, airline.id, {}, undefined)).rejects.toMatchObject({
        response: { errors: [{ field: 'body' }] },
      });
    });

    it("rejects changing the code to another airline's code before replacing the logo", async () => {
      const airline = await createAirline('MS');
      await createAirline('EK', 'Emirates');
      const moderator = await account(UserRole.AirlineModerator, new Types.ObjectId(airline.id));

      await expect(service.update(moderator, airline.id, { code: 'EK' }, [logo])).rejects.toBeInstanceOf(ConflictException);
      expect(media.replaceEntityImages).not.toHaveBeenCalled();
      expect((await airlines.findById(airline.id).lean())?.code).toBe('MS');
    });

    it('allows resubmitting the airline\'s own current code', async () => {
      const airline = await createAirline('MS');
      const moderator = await account(UserRole.AirlineModerator, new Types.ObjectId(airline.id));
      await expect(service.update(moderator, airline.id, { code: 'MS', name: 'EgyptAir Updated' }, undefined))
        .resolves.toMatchObject({ code: 'MS', name: 'EgyptAir Updated' });
    });

    it('keeps the current logo when the replacement fails GEN-08 validation', async () => {
      const airline = await createAirline();
      const moderator = await account(UserRole.AirlineModerator, new Types.ObjectId(airline.id));
      media.replaceEntityImages.mockRejectedValueOnce(new BadRequestException('Only valid JPG and PNG image files are accepted'));

      await expect(service.update(moderator, airline.id, { name: 'New Name' }, [logo])).rejects.toBeInstanceOf(BadRequestException);
      expect(await airlines.findById(airline.id).lean()).toMatchObject({ name: 'EgyptAir', logo: airline.logo });
    });
  });

  it('fails safely when the database is not configured', async () => {
    const unavailable = new AirlinesService(media as unknown as MediaUploadService, new ResourceAccessPolicy());
    await expect(unavailable.create(admin, { name: 'EgyptAir', code: 'MS' }, [logo])).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(unavailable.findById(new Types.ObjectId().toString())).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
