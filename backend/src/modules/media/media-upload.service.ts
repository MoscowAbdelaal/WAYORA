import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ConfigService } from '@nestjs/config';
import { HydratedDocument, Model, Types } from 'mongoose';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { basename, isAbsolute, join, resolve } from 'node:path';
import type { AuthenticatedUser } from '../auth/auth-session.service';
import { UserRole } from '../auth/schemas/user.schema';
import { BlogPost } from '../blog/schemas/blog-post.schema';
import { MediaEntityType, MEDIA_ENTITY_LIMITS, MAX_IMAGE_SIZE_BYTES, UploadedMediaFile, ValidatedMediaFile } from './media.constants';
import { MediaAsset, MediaAssetStatus } from './schemas/media-asset.schema';
import { Itinerary } from '../../itineraries/schemas/itinerary.schema';

export interface UploadedMediaAsset {
  id: string;
  entityType: MediaEntityType;
  entityId: string;
  mimeType: string;
  size: number;
  url: string;
}

export interface MediaFileContents {
  buffer: Buffer;
  mimeType: string;
}

@Injectable()
export class MediaUploadService {
  constructor(
    private readonly config: ConfigService,
    @Optional() @InjectModel(MediaAsset.name) private readonly assets?: Model<MediaAsset>,
    @Optional() @InjectModel(Itinerary.name) private readonly itineraries?: Model<Itinerary>,
    @Optional() @InjectModel(BlogPost.name) private readonly posts?: Model<BlogPost>,
  ) {}

  /**
   * Entry point used by the generic authenticated upload endpoint. Feature services may call
   * upload() directly only after their own resource authorization has succeeded.
   */
  async uploadForActor(
    entityType: MediaEntityType,
    entityId: string,
    actor: AuthenticatedUser,
    files: UploadedMediaFile[],
  ): Promise<{ images: UploadedMediaAsset[] }> {
    const normalizedEntityId = this.normalizeEntityId(entityType, entityId);
    switch (entityType) {
      case MediaEntityType.Hotel:
        if (actor.role !== UserRole.Administrator &&
            (actor.role !== UserRole.HotelModerator || actor.assignedProviderId !== normalizedEntityId)) {
          throw new ForbiddenException('Only administrators or the assigned hotel moderator may upload hotel images');
        }
        break;
      case MediaEntityType.AirlineLogo:
        if (actor.role !== UserRole.Administrator &&
            (actor.role !== UserRole.AirlineModerator || actor.assignedProviderId !== normalizedEntityId)) {
          throw new ForbiddenException('Only administrators or the assigned airline moderator may upload airline logos');
        }
        break;
      case MediaEntityType.BlogPost:
        if (actor.role !== UserRole.RegisteredUser) {
          throw new ForbiddenException('Only registered users may upload blog post images');
        }
        if (!Types.ObjectId.isValid(normalizedEntityId)) throw new NotFoundException('Post not found');
        if (!this.posts) throw new ServiceUnavailableException('Blog post ownership persistence is unavailable');
        if (!await this.posts.exists({
          _id: new Types.ObjectId(normalizedEntityId),
          authorId: actor.id,
          deletedAt: null,
        }).exec()) {
          throw new NotFoundException('Post not found or not owned by the authenticated user');
        }
        break;
      case MediaEntityType.ItineraryActivity:
        // upload() verifies persisted activity and itinerary ownership before reserving a slot.
        break;
    }
    return this.upload(entityType, normalizedEntityId, actor.id, files);
  }

  async upload(
    entityType: MediaEntityType,
    entityId: string,
    ownerId: string,
    files: UploadedMediaFile[],
  ): Promise<{ images: UploadedMediaAsset[] }> {
    const assets = this.requireAssets();
    const normalizedEntityId = this.normalizeEntityId(entityType, entityId);
    if (!normalizedEntityId) this.invalid('entityId', 'entityId must not be empty');
    await this.assertActivityOwner(entityType, normalizedEntityId, ownerId);
    if (!files?.length) this.invalid('files', 'At least one image file is required');

    const entityLimit = MEDIA_ENTITY_LIMITS[entityType];
    if (!entityLimit || files.length > entityLimit) {
      this.invalid('files', `This entity accepts at most ${entityLimit || 0} image file(s)`);
    }
    const validatedFiles = files.map((file) => validateImage(file));

    const directory = this.storageDirectory();
    const reservations: Array<{ asset: HydratedDocument<MediaAsset>; path: string }> = [];

    try {
      await mkdir(directory, { recursive: true });
      for (const file of validatedFiles) {
        const reservation = await this.reserveSlot(
          entityType,
          normalizedEntityId,
          ownerId,
          file,
          entityLimit,
        );
        reservations.push(reservation);
      }

      for (let index = 0; index < validatedFiles.length; index += 1) {
        const file = validatedFiles[index];
        const reservation = reservations[index];
        await writeFile(reservation.path, file.buffer, { flag: 'wx' });
        const update = await assets.updateOne(
          { _id: reservation.asset._id, status: MediaAssetStatus.Pending },
          {
            $set: { status: MediaAssetStatus.Ready },
            $unset: { pendingUntil: 1 },
          },
        );
        if (update.matchedCount === 0) {
          throw new ServiceUnavailableException('Image metadata could not be finalized');
        }
      }

      // Do not leave files attached to a day/activity deleted while bytes were being written.
      await this.assertActivityOwner(entityType, normalizedEntityId, ownerId);
      return {
        images: reservations.map(({ asset }) => ({
          id: asset._id.toString(),
          entityType: asset.entityType,
          entityId: asset.entityId,
          mimeType: asset.mimeType,
          size: asset.size,
          url: asset.url,
        })),
      };
    } catch (error) {
      await Promise.all(reservations.map(async ({ asset, path }) => {
        await unlink(path).catch(() => undefined);
        await assets.deleteOne({ _id: asset._id }).catch(() => undefined);
      }));
      if (error instanceof BadRequestException || error instanceof ServiceUnavailableException || error instanceof NotFoundException) {
        throw error;
      }
      throw new ServiceUnavailableException('Images could not be stored. Please try again.');
    }
  }

  /**
   * Replaces every image associated with an entity (e.g. an airline's single logo).
   * New files are fully validated before any existing image is removed, so an invalid replacement
   * never leaves the entity without its current images. Owning feature modules call this only after
   * their own entity authorization succeeds.
   */
  async replaceEntityImages(
    entityType: MediaEntityType,
    entityId: string,
    ownerId: string,
    files: UploadedMediaFile[],
  ): Promise<{ images: UploadedMediaAsset[] }> {
    const assets = this.requireAssets();
    const normalizedEntityId = this.normalizeEntityId(entityType, entityId);
    if (!normalizedEntityId) this.invalid('entityId', 'entityId must not be empty');
    await this.assertActivityOwner(entityType, normalizedEntityId, ownerId);
    if (!files?.length) this.invalid('files', 'At least one image file is required');
    const entityLimit = MEDIA_ENTITY_LIMITS[entityType];
    if (!entityLimit || files.length > entityLimit) {
      this.invalid('files', `This entity accepts at most ${entityLimit || 0} image file(s)`);
    }
    files.forEach((file) => validateImage(file));

    const existing = await assets.find({ entityType, entityId: normalizedEntityId });
    for (const asset of existing) await this.removeAsset(asset);
    return this.upload(entityType, normalizedEntityId, ownerId, files);
  }

  async remove(assetId: string, ownerId: string): Promise<{ message: string }> {
    const assets = this.requireAssets();
    if (!Types.ObjectId.isValid(assetId)) this.invalid('assetId', 'assetId must be a valid media ID');
    const asset = await assets.findById(assetId);
    if (!asset) throw new NotFoundException('Image not found');
    await this.assertActivityOwner(asset.entityType, asset.entityId, ownerId);
    if (asset.ownerId !== ownerId) throw new ForbiddenException('You cannot remove this image');

    await this.removeAsset(asset);
    return { message: 'Image removed successfully' };
  }

  /** Owning feature modules call this only after their own entity authorization succeeds. */
  async removeForEntity(
    assetId: string,
    entityType: MediaEntityType,
    entityId: string,
    ownerId?: string,
  ): Promise<{ message: string }> {
    const assets = this.requireAssets();
    entityId = this.normalizeEntityId(entityType, entityId);
    await this.assertActivityOwner(entityType, entityId, ownerId);
    if (!Types.ObjectId.isValid(assetId)) this.invalid('assetId', 'assetId must be a valid media ID');
    const asset = await assets.findById(assetId);
    if (!asset || asset.entityType !== entityType || asset.entityId !== entityId) {
      throw new NotFoundException('Image not found for this entity');
    }

    await this.removeAsset(asset);
    return { message: 'Image removed successfully' };
  }

  async listForEntity(entityType: MediaEntityType, entityId: string, ownerId: string): Promise<{ images: UploadedMediaAsset[] }> {
    entityId = this.normalizeEntityId(entityType, entityId);
    await this.assertActivityOwner(entityType, entityId, ownerId);
    const assets = await this.requireAssets().find({ entityType, entityId, status: MediaAssetStatus.Ready }).sort({ slot: 1 }).lean().exec();
    return { images: assets.map((asset) => ({ id: asset._id.toString(), entityType: asset.entityType,
      entityId: asset.entityId, mimeType: asset.mimeType, size: asset.size, url: asset.url })) };
  }

  private async assertActivityOwner(entityType: MediaEntityType, entityId: string, ownerId?: string): Promise<void> {
    if (entityType !== MediaEntityType.ItineraryActivity) return;
    if (!Types.ObjectId.isValid(entityId) || !ownerId || !Types.ObjectId.isValid(ownerId)) {
      throw new NotFoundException('Activity not found');
    }
    if (!this.itineraries) throw new ServiceUnavailableException('Activity ownership persistence is unavailable');
    const record = await this.itineraries.exists({ ownerId: new Types.ObjectId(ownerId),
      'days.activities._id': new Types.ObjectId(entityId) });
    if (!record) throw new NotFoundException('Activity not found');
  }

  private normalizeEntityId(entityType: MediaEntityType, entityId: string): string {
    const id = entityId.trim();
    return [MediaEntityType.ItineraryActivity, MediaEntityType.Hotel, MediaEntityType.AirlineLogo, MediaEntityType.BlogPost]
      .includes(entityType) && Types.ObjectId.isValid(id)
      ? new Types.ObjectId(id).toHexString() : id;
  }

  private async removeAsset(asset: HydratedDocument<MediaAsset>): Promise<void> {
    const assets = this.requireAssets();

    const path = this.filePath(asset.storageName);
    // Normally storageName is unique; retain bytes if legacy/shared metadata still references them.
    const sharedReference = await assets.exists({ storageName: asset.storageName, _id: { $ne: asset._id } });
    if (!sharedReference) {
      await unlink(path).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw new ServiceUnavailableException('The image could not be removed');
      });
    }
    await assets.deleteOne({ _id: asset._id });
  }

  async read(storageName: string): Promise<MediaFileContents> {
    const assets = this.requireAssets();
    if (!isSafeStorageName(storageName)) throw new NotFoundException('Image not found');
    const asset = await assets.findOne({ storageName, status: MediaAssetStatus.Ready });
    if (!asset) throw new NotFoundException('Image not found');
    try {
      return { buffer: await readFile(this.filePath(asset.storageName)), mimeType: asset.mimeType };
    } catch {
      throw new NotFoundException('Image not found');
    }
  }

  private async reserveSlot(
    entityType: MediaEntityType,
    entityId: string,
    ownerId: string,
    file: ValidatedMediaFile,
    limit: number,
  ): Promise<{ asset: HydratedDocument<MediaAsset>; path: string }> {
    const assets = this.requireAssets();
    const storageName = `${randomUUID()}.${file.extension}`;
    const baseUrl = this.config.get<string>('media.publicBaseUrl') ?? 'http://localhost:4000';
    const url = `${baseUrl.replace(/\/$/, '')}/api/media/files/${storageName}`;

    for (let slot = 0; slot < limit; slot += 1) {
      try {
        const asset = await assets.create({
          entityType,
          entityId,
          ownerId,
          storageName,
          mimeType: file.mimeType,
          size: file.buffer.byteLength,
          url,
          slot,
          status: MediaAssetStatus.Pending,
          pendingUntil: new Date(Date.now() + 10 * 60 * 1000),
        });
        return { asset, path: this.filePath(storageName) };
      } catch (error) {
        if (isDuplicateKeyError(error)) continue;
        throw error;
      }
    }

    this.invalid('files', `This entity already has the maximum of ${limit} image file(s)`);
  }

  private storageDirectory(): string {
    const configured = this.config.get<string>('media.storageDir') ?? 'uploads';
    return isAbsolute(configured) ? configured : resolve(process.cwd(), configured);
  }

  private filePath(storageName: string): string {
    if (!isSafeStorageName(storageName)) throw new NotFoundException('Image not found');
    return join(this.storageDirectory(), basename(storageName));
  }

  private requireAssets(): Model<MediaAsset> {
    if (!this.assets) {
      throw new ServiceUnavailableException('Media uploads require a configured database');
    }
    return this.assets;
  }

  private invalid(field: string, message: string): never {
    throw new BadRequestException({
      message: [message],
      errors: [{ field, messages: [message] }],
    });
  }
}

function validateImage(file: UploadedMediaFile): ValidatedMediaFile {
  if (!file || !Buffer.isBuffer(file.buffer)) {
    return validationError('files', 'Each uploaded image must contain file data');
  }
  if (file.buffer.byteLength > MAX_IMAGE_SIZE_BYTES) {
    return validationError('files', 'Each image must be 5 MB or smaller');
  }

  const mimeType = detectImageMimeType(file.buffer);
  if (!mimeType) {
    return validationError('files', 'Only valid JPG and PNG image files are accepted');
  }
  if (file.mimetype !== mimeType) {
    return validationError('files', 'The declared image type does not match the file content');
  }

  return {
    ...file,
    mimeType,
    extension: mimeType === 'image/jpeg' ? 'jpg' : 'png',
  };
}

function detectImageMimeType(buffer: Buffer): ValidatedMediaFile['mimeType'] | undefined {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'image/png';
  }
  return undefined;
}

function validationError(field: string, message: string): never {
  throw new BadRequestException({
    message: [message],
    errors: [{ field, messages: [message] }],
  });
}

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 11000;
}

function isSafeStorageName(storageName: string): boolean {
  return /^[0-9a-f-]{36}\.(jpg|png)$/.test(storageName);
}
