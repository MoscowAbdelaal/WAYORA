import { ServiceUnavailableException, BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Model, Types } from 'mongoose';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MediaEntityType, MAX_IMAGE_SIZE_BYTES, UploadedMediaFile } from './media.constants';
import { MediaUploadService } from './media-upload.service';
import { MediaAsset } from './schemas/media-asset.schema';
import { UserRole } from '../auth/schemas/user.schema';
import type { AuthenticatedUser } from '../auth/auth-session.service';
import type { BlogPost } from '../blog/schemas/blog-post.schema';

describe('MediaUploadService', () => {
  let service: MediaUploadService;
  let assets: Record<string, jest.Mock>;
  let stored: Array<Record<string, unknown>>;
  let storageDir: string;

  beforeEach(async () => {
    storageDir = await mkdtemp(join(tmpdir(), 'wayora-media-test-'));
    stored = [];
    assets = {
      create: jest.fn(async (data: Record<string, unknown>) => {
        const duplicateSlot = stored.some((item) =>
          item.entityType === data.entityType && item.entityId === data.entityId && item.slot === data.slot,
        );
        if (duplicateSlot) throw { code: 11000 };
        const asset = { ...data, _id: new Types.ObjectId() };
        stored.push(asset);
        return asset;
      }),
      updateOne: jest.fn(async (filter: Record<string, unknown>, update: Record<string, any>) => {
        const asset = stored.find((item) => item._id === filter._id);
        if (!asset) return { matchedCount: 0 };
        Object.assign(asset, update.$set);
        for (const key of Object.keys(update.$unset ?? {})) delete asset[key];
        return { matchedCount: 1 };
      }),
      deleteOne: jest.fn(async (filter: Record<string, unknown>) => {
        stored = stored.filter((item) => item._id !== filter._id);
        return { deletedCount: 1 };
      }),
      findById: jest.fn(async (id: string) => stored.find((item) => String(item._id) === id) ?? null),
      exists: jest.fn(async (filter: Record<string, any>) => stored.some((item) =>
        item.storageName === filter.storageName && String(item._id) !== String(filter._id.$ne),
      ) ? { _id: new Types.ObjectId() } : null),
      find: jest.fn(async (filter: Record<string, unknown>) => stored.filter((item) =>
        item.entityType === filter.entityType && item.entityId === filter.entityId,
      )),
      findOne: jest.fn(async (filter: Record<string, unknown>) => stored.find((item) =>
        item.storageName === filter.storageName && item.status === filter.status,
      ) ?? null),
    };
    const config = {
      get: jest.fn((key: string) => key === 'media.storageDir' ? storageDir : 'http://localhost:4000'),
    };
    service = new MediaUploadService(config as unknown as ConfigService, assets as unknown as Model<MediaAsset>);
  });

  afterEach(async () => rm(storageDir, { recursive: true, force: true }));

  it('stores verified PNG content, associates it to the requested entity, and returns a usable URL', async () => {
    const result = await service.upload(MediaEntityType.Hotel, 'hotel-1', 'owner-1', [pngFile()]);
    const [image] = result.images;

    expect(image).toEqual(expect.objectContaining({
      entityType: MediaEntityType.Hotel,
      entityId: 'hotel-1',
      mimeType: 'image/png',
      url: expect.stringMatching(/^http:\/\/localhost:4000\/api\/media\/files\/[0-9a-f-]{36}\.png$/),
    }));
    expect(stored[0]).toEqual(expect.objectContaining({ ownerId: 'owner-1', slot: 0, status: 'ready' }));
    const storageName = image.url.split('/').at(-1)!;
    expect((await service.read(storageName)).mimeType).toBe('image/png');
    expect(await readFile(join(storageDir, storageName))).toEqual(pngFile().buffer);
  });

  it('rejects a registered user from associating uploads with a hotel before reserving media', async () => {
    const actor: AuthenticatedUser = {
      id: 'traveler-1', name: 'Traveler', email: 'traveler@example.com',
      role: UserRole.RegisteredUser, mustChangePassword: false,
    };

    await expect(service.uploadForActor(MediaEntityType.Hotel, 'hotel-1', actor, [pngFile()]))
      .rejects.toBeInstanceOf(ForbiddenException);

    expect(assets.create).not.toHaveBeenCalled();
  });

  it('allows only the assigned hotel moderator to use the generic hotel upload route', async () => {
    const actor: AuthenticatedUser = {
      id: 'moderator-1', name: 'Hotel Moderator', email: 'moderator@example.com',
      role: UserRole.HotelModerator, mustChangePassword: false, assignedProviderId: 'hotel-1',
    };
    const result = await service.uploadForActor(MediaEntityType.Hotel, 'hotel-1', actor, [pngFile()]);

    expect(result.images).toHaveLength(1);
    expect(stored[0]).toEqual(expect.objectContaining({ ownerId: 'moderator-1', entityId: 'hotel-1' }));
    await expect(service.uploadForActor(MediaEntityType.Hotel, 'another-hotel', actor, [pngFile()]))
      .rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.uploadForActor(MediaEntityType.Hotel, 'hotel-1', {
      id: 'airline-moderator-1', name: 'Airline Moderator', email: 'airline@example.com',
      role: UserRole.AirlineModerator, mustChangePassword: false, assignedProviderId: 'hotel-1',
    }, [pngFile()])).rejects.toBeInstanceOf(ForbiddenException);
    expect(assets.create).toHaveBeenCalledTimes(1);
  });

  it('requires a registered user to own a blog post before generic image upload', async () => {
    const postExists = jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(null) });
    const posts = { exists: postExists } as unknown as Model<BlogPost>;
    const guardedService = new MediaUploadService(
      { get: jest.fn((key: string) => key === 'media.storageDir' ? storageDir : 'http://localhost:4000') } as unknown as ConfigService,
      assets as unknown as Model<MediaAsset>,
      undefined,
      posts,
    );
    const actor: AuthenticatedUser = {
      id: 'traveler-1', name: 'Traveler', email: 'traveler@example.com',
      role: UserRole.RegisteredUser, mustChangePassword: false,
    };

    await expect(guardedService.uploadForActor(MediaEntityType.BlogPost, new Types.ObjectId().toString(), actor, [pngFile()]))
      .rejects.toBeInstanceOf(NotFoundException);

    expect(postExists).toHaveBeenCalledWith(expect.objectContaining({ authorId: actor.id, deletedAt: null }));
    expect(assets.create).not.toHaveBeenCalled();
  });

  it('accepts JPEG signature data and stores it with a server-selected JPG extension', async () => {
    const jpeg: UploadedMediaFile = {
      buffer: Buffer.from([0xff, 0xd8, 0xff, 0x00]),
      mimetype: 'image/jpeg',
      size: 4,
    };
    const result = await service.upload(MediaEntityType.AirlineLogo, 'airline-1', 'admin-1', [jpeg]);

    expect(result.images[0].mimeType).toBe('image/jpeg');
    expect(result.images[0].url).toMatch(/\.jpg$/);
    expect(stored[0]).toEqual(expect.objectContaining({ slot: 0, entityType: MediaEntityType.AirlineLogo }));
  });

  it('validates actual file signatures and declared MIME type rather than filename extensions', async () => {
    const invalidSignature = { ...pngFile(), buffer: Buffer.from('not an image'), size: 12 };
    await expect(service.upload(MediaEntityType.BlogPost, 'post-1', 'owner-1', [invalidSignature]))
      .rejects.toBeInstanceOf(BadRequestException);
    await expect(service.upload(MediaEntityType.BlogPost, 'post-1', 'owner-1', [{
      ...pngFile(), mimetype: 'image/jpeg',
    }])).rejects.toBeInstanceOf(BadRequestException);
    expect(assets.create).not.toHaveBeenCalled();
  });

  it('validates all files before reserving any entity slots', async () => {
    const invalid = { ...pngFile(), buffer: Buffer.from('not an image'), size: 12 };
    await expect(service.upload(MediaEntityType.Hotel, 'hotel-1', 'owner-1', [pngFile(), invalid]))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(assets.create).not.toHaveBeenCalled();
  });

  it('rejects images larger than 5 MB', async () => {
    const oversized = { ...pngFile(), buffer: Buffer.alloc(MAX_IMAGE_SIZE_BYTES + 1), size: MAX_IMAGE_SIZE_BYTES + 1 };
    await expect(service.upload(MediaEntityType.Hotel, 'hotel-1', 'owner-1', [oversized]))
      .rejects.toMatchObject({ response: { errors: [{ field: 'files' }] } });
    expect(assets.create).not.toHaveBeenCalled();
  });

  it('enforces the single airline-logo limit', async () => {
    await expect(service.upload(MediaEntityType.AirlineLogo, 'airline-1', 'owner-1', [pngFile(), pngFile()]))
      .rejects.toMatchObject({ response: { errors: [{ field: 'files' }] } });
    expect(assets.create).not.toHaveBeenCalled();
  });

  it('enforces the five-image entity limit under concurrent slot conflicts', async () => {
    for (let index = 0; index < 5; index += 1) {
      await service.upload(MediaEntityType.BlogPost, 'post-1', 'owner-1', [pngFile()]);
    }
    await expect(service.upload(MediaEntityType.BlogPost, 'post-1', 'owner-1', [pngFile()]))
      .rejects.toMatchObject({ response: { errors: [{ field: 'files' }] } });
    expect(stored).toHaveLength(5);
  });

  it('rolls back earlier reservations when a multi-image request exceeds the remaining entity slots', async () => {
    for (let index = 0; index < 4; index += 1) {
      await service.upload(MediaEntityType.Hotel, 'hotel-1', 'owner-1', [pngFile()]);
    }
    await expect(service.upload(MediaEntityType.Hotel, 'hotel-1', 'owner-1', [pngFile(), pngFile()]))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(stored).toHaveLength(4);
  });

  it('removes an image only for its uploader', async () => {
    // Activity ownership now requires real itinerary persistence; this generic uploader test uses a hotel.
    const [{ id }] = (await service.upload(MediaEntityType.Hotel, 'hotel-1', 'owner-1', [pngFile()])).images;
    await expect(service.remove(id, 'other-user')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.remove(id, 'owner-1')).resolves.toEqual({ message: 'Image removed successfully' });
    expect(stored).toHaveLength(0);
  });

  it('allows an owning feature to remove an associated image after its own authorization check', async () => {
    const [{ id }] = (await service.upload(MediaEntityType.Hotel, 'hotel-1', 'admin-1', [pngFile()])).images;
    await expect(service.removeForEntity(id, MediaEntityType.Hotel, 'hotel-1')).resolves.toEqual({
      message: 'Image removed successfully',
    });
    expect(stored).toHaveLength(0);
  });

  it('does not let an owning feature removal call cross entity associations', async () => {
    const [{ id }] = (await service.upload(MediaEntityType.Hotel, 'hotel-1', 'admin-1', [pngFile()])).images;
    await expect(service.removeForEntity(id, MediaEntityType.Hotel, 'hotel-2'))
      .rejects.toBeInstanceOf(NotFoundException);
    expect(stored).toHaveLength(1);
  });

  it('replaces an entity image, removing the previous file and metadata', async () => {
    const [previous] = (await service.upload(MediaEntityType.AirlineLogo, 'airline-1', 'admin-1', [pngFile()])).images;
    const jpeg: UploadedMediaFile = { buffer: Buffer.from([0xff, 0xd8, 0xff, 0x00]), mimetype: 'image/jpeg', size: 4 };

    const [replacement] = (await service.replaceEntityImages(
      MediaEntityType.AirlineLogo,
      'airline-1',
      'moderator-1',
      [jpeg],
    )).images;

    expect(replacement.id).not.toBe(previous.id);
    expect(replacement.url).toMatch(/\.jpg$/);
    expect(stored).toEqual([expect.objectContaining({ ownerId: 'moderator-1', slot: 0, status: 'ready' })]);
    await expect(readFile(join(storageDir, previous.url.split('/').at(-1)!))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('keeps the existing entity image when the replacement is invalid', async () => {
    await service.upload(MediaEntityType.AirlineLogo, 'airline-1', 'admin-1', [pngFile()]);
    const invalid = { ...pngFile(), buffer: Buffer.from('not an image'), size: 12 };

    await expect(service.replaceEntityImages(MediaEntityType.AirlineLogo, 'airline-1', 'moderator-1', [invalid]))
      .rejects.toBeInstanceOf(BadRequestException);
    await expect(service.replaceEntityImages(MediaEntityType.AirlineLogo, 'airline-1', 'moderator-1', [pngFile(), pngFile()]))
      .rejects.toMatchObject({ response: { errors: [{ field: 'files' }] } });
    expect(assets.deleteOne).not.toHaveBeenCalled();
    expect(stored).toEqual([expect.objectContaining({ ownerId: 'admin-1' })]);
  });

  it('returns not found for malformed or unknown image filenames', async () => {
    await expect(service.read('../secret.png')).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.read(`${new Types.ObjectId()}.png`)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('fails safely if database persistence is not configured', async () => {
    const unavailable = new MediaUploadService({ get: jest.fn() } as unknown as ConfigService);
    await expect(unavailable.upload(MediaEntityType.Hotel, 'hotel-1', 'owner-1', [pngFile()]))
      .rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});

function pngFile(): UploadedMediaFile {
  return {
    buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]),
    mimetype: 'image/png',
    size: 9,
  };
}
